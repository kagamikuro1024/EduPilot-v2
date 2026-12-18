package main

import (
	"context"
	"fmt"
	"io"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/library"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/observability"
	"github.com/edupilot/backend-go/internal/platform/clock"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/thread"
)

// askExpireBatch: số lượt `@AI` quá 10 phút chốt mỗi lần gọi (SRS 5.11: quét theo lô).
const askExpireBatch = 100

// askExpirer là phần của thread.Service mà bộ quét hết hạn dùng.
type askExpirer interface {
	ExpireAsks(ctx context.Context, batch int32) (int, error)
}

// expireAsks chốt hết các lượt `@AI` quá hạn, từng lô, tới khi lô không đầy. Lỗi giữa chừng trả số đã chốt; lần quét sau làm tiếp.
func expireAsks(ctx context.Context, s askExpirer) (int64, error) {
	var total int64
	for ctx.Err() == nil {
		n, err := s.ExpireAsks(ctx, askExpireBatch)
		total += int64(n)
		if err != nil || n < askExpireBatch {
			return total, err
		}
	}
	return total, ctx.Err()
}

// threadAITask chạy consumer hàng ep:thread_ai, tách khỏi ep:ingest để một PDF lớn không làm câu hỏi AI đứng chờ.
type threadAITask struct{ q *ingest.Queue }

func (threadAITask) Name() string                    { return "thread_ai.consumer" }
func (t threadAITask) Run(ctx context.Context) error { return t.q.Run(ctx) }

// threadAIDrainCheck là lần kiểm rỗng của đường lùi (SRS 5.14 bước 3, `worker -thread-ai-drained`): exit 0 chỉ khi không còn việc `thread.ask_ai` nào trong outbox,
// tin chờ hay tin đang chạy ở hàng. Chạy SAU khi đã đặt THREAD_ANSWER_QUEUE=ingest và khởi động lại mọi worker; lặp lại tới khi đạt 0 rồi mới hạ worker.
func threadAIDrainCheck(ctx context.Context, db *pgxpool.Pool, rdb *appredis.Client, w io.Writer, stream, group string) int {
	b, err := ingest.CheckThreadAIBacklog(ctx, db, rdb, stream, group, thread.KindAsk)
	if err != nil {
		_, _ = fmt.Fprintf(w, "thread_ai backlog: lỗi: %v\n", err)
		return 2
	}
	_, _ = fmt.Fprintf(w, "thread_ai backlog: outbox=%d chua_giao=%d dang_chay=%d\n", b.Outbox, b.Undelivered, b.InFlight)
	if !b.Drained() {
		return 1
	}
	return 0
}

// newThreadService dựng thread.Service của worker: AI trả lời (`thread.answer`, `thread.ask_ai`) và bộ quét hết hạn. Không cần Blob; thiếu LLM thì chỉ bộ quét chạy.
func newThreadService(d Deps, nt *notify.Service, run *jobs.Runner) *thread.Service {
	lib := &library.Service{Pool: d.DB, Log: d.Log, ScopeCache: agent.NewRedisKV(d.Redis)}
	ts := &thread.Service{Pool: d.DB, Redis: d.Redis, Rag: &rag.Service{DB: d.DB}, LLM: d.LLM, Embed: agent.NewEmbedderLane(d.LLM, d.Redis, llm.LaneNearRealtime), Run: run, Sim: agent.Sim{Floor: d.Cfg.RagSimFloor, Ceil: d.Cfg.RagSimCeil},
		Clock: clock.Real{}, Log: d.Log, Notify: nt, Public: agent.NewPublicRegistry(agent.NewLibraryTool(lib)),
		AskAIEnabled: d.Cfg.ThreadAskAIEnabled, AskAIPerThreadDaily: int32(d.Cfg.ThreadAskAIPerThreadDaily)} //nolint:gosec // config.Load giới hạn 0–100000
	if d.llmRT != nil && d.llmRT.Gateway != nil {
		det := &privacy.Detector{Roster: &privacy.Roster{Src: privacy.StoreRoster{Pool: d.DB}, Redis: d.Redis, Log: d.Log}}
		ts.Scope = &thread.ScopeGate{Decider: d.llmRT.Gateway, Detector: det, Meta: lib.RoutingScope}
	}
	if d.Cfg.ThreadAISharedPipeline && d.LLM != nil {
		ts.Shared = sharedPipeline(d)
	}
	return ts
}

// sharedPipeline (đợt 3, THREAD_AI_SHARED_PIPELINE): phần truy xuất của agent chat riêng, cùng cờ RAG_GATE_FLOOR / RAG_QUERY_REWRITE / RAG_RERANK_*.
func sharedPipeline(d Deps) *agent.Agent {
	lane := llm.LaneNearRealtime                       // Threads không tranh làn INTERACTIVE của chat riêng (luật 11)
	emb := agent.NewEmbedderLane(d.LLM, d.Redis, lane) // một bộ nhúng NEAR_REALTIME cho câu hỏi và các câu viết lại
	sp := &agent.Agent{Rag: &rag.Service{DB: d.DB}, Gate: d.Cfg.RagGateFloor, An: &agent.Analyzer{Embed: emb}, Log: d.Log}
	if d.Cfg.RagQueryRewrite {
		// rewriteOn() đòi cả Rewrite lẫn AuxEmbed: thiếu AuxEmbed thì bản viết lại không bao giờ chạy.
		sp.Rewrite, sp.RewriteTimeout, sp.AuxEmbed = agent.NewRewriterLane(d.LLM, &lane), d.Cfg.RagRewriteTimeout, emb
	}
	// Rerank bị chặn trong mã như chat riêng (review #210): đặt RAG_RERANK_URL lúc này chỉ ghi cảnh báo.
	if d.Cfg.RagRerankURL != "" {
		if llm.RerankAllowed() {
			rc := &llm.RerankClient{URL: d.Cfg.RagRerankURL, APIKey: d.Cfg.RagRerankAPIKey, Model: d.Cfg.RagRerankModel}
			sp.Rerank, sp.RerankTimeout = rc.Rerank, d.Cfg.RagRerankTimeout
		} else if d.Log != nil {
			d.Log.Warn("RAG_RERANK_URL bị bỏ qua ở Threads: rerank chưa được phép bật")
		}
	}
	return sp
}

// newThreadAIQueue dựng consumer hàng ep:thread_ai (TLR-14): 2 consumer, không Processor nạp tài liệu; chạy cả `thread.ask_ai` lẫn `thread.answer`.
func newThreadAIQueue(d Deps, ts *thread.Service) *ingest.Queue {
	extra := map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error{thread.KindAnswer: ts.AnswerHandler}
	for kind, h := range ts.AskHandlers() {
		extra[kind] = h
	}
	return &ingest.Queue{Redis: d.Redis, Consumer: d.Cfg.InstanceID, Log: d.Log, Extra: extra,
		Stream: ingest.StreamThreadAI, Group: ingest.GroupThreadAI, Workers: ingest.ThreadAIWorkers, Reclaim: ingest.ThreadAIReclaim}
}

// threadAITasks: consumer ep:thread_ai (cần LLM) và bộ quét lượt `@AI` quá hạn (một bản nhờ khoá leader, mỗi phút; chỉ cần DB + Redis).
func threadAITasks(d Deps, ts *thread.Service, holder string) []Task {
	var tasks []Task
	if d.LLM != nil {
		tasks = append(tasks, threadAITask{newThreadAIQueue(d, ts)})
	}
	return append(tasks, obsTask{name: "thread.ask_expire", j: &observability.Job{Name: "thread.ask_expire", Holder: holder, Redis: d.Redis, Every: time.Minute, Log: d.Log,
		Fn: func(ctx context.Context) (int64, error) { return expireAsks(ctx, ts) }}})
}
