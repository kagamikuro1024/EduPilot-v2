package httpapi

import (
	"context"
	"strconv"
	"sync/atomic"
	"time"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/course"
	"github.com/edupilot/backend-go/internal/escalation"
	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/library"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/thread"
)

// aiStack là phần dùng chung của chat riêng và Threads: bộ phát hiện PII, bộ phân loại, hàm nhúng, cổng LLM.
type aiStack struct {
	det   *privacy.Detector
	cl    *privacy.Classifier
	embed func(ctx context.Context, text string) ([]float32, error) // đã nạp mẫu câu cá nhân muộn (warm) trước khi nhúng
	raw   func(ctx context.Context, text string) ([]float32, error)
	gw    *llm.Gateway
}

// newAI dựng phần dùng chung; nil nếu thiếu DB / Redis / LLM (khi đó không có route chat / Threads).
func newAI(d Deps) *aiStack {
	if d.DB == nil || d.Redis == nil || d.LLM == nil {
		return nil
	}
	det := &privacy.Detector{Roster: &privacy.Roster{Src: privacy.StoreRoster{Pool: d.DB}, Redis: d.Redis, Log: d.Log}}
	cl := &privacy.Classifier{Detector: det, Log: d.Log}
	gw := d.LLM.Gateway
	raw := agent.NewEmbedder(gw, d.Redis)
	var lastTry atomic.Int64
	warm := func(ctx context.Context) { // mẫu câu cá nhân nạp muộn: nhà cung cấp nhúng có thể chưa cấu hình lúc khởi động; thử lại ≤ 1 lần / 60 s
		if cl.HasPrototypes() || time.Now().Unix()-lastTry.Load() < 60 {
			return
		}
		lastTry.Store(time.Now().Unix())
		wctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		p, err := privacy.NewPrototypes(wctx, func(c context.Context, in []string) ([][]float32, error) {
			return gw.Embed(c, llm.EmbedRequest{Inputs: in, System: true})
		})
		if err != nil {
			d.Log.WarnContext(ctx, "chat: nạp mẫu câu cá nhân lỗi, chỉ dùng luật", "error", err)
			return
		}
		cl.SetPrototypes(p)
	}
	return &aiStack{det: det, cl: cl, gw: gw, raw: raw, embed: func(ctx context.Context, text string) ([]float32, error) { warm(ctx); return raw(ctx, text) }}
}

func (a *aiStack) locker(d Deps) *exam.Locker {
	return &exam.Locker{Pool: d.DB, Redis: d.Redis, Clock: d.Clock, Grace: time.Duration(d.Cfg.ExamGraceSeconds) * time.Second}
}

// threadService dựng thread.Service cho gateway (đăng / đọc / quyết định); việc AI trả lời chạy ở worker.
func threadService(d Deps, a *aiStack) *thread.Service {
	if a == nil || d.Jobs == nil {
		return nil
	}
	return &thread.Service{Pool: d.DB, Redis: d.Redis, FW: &thread.Firewall{Detector: a.det, Classifier: a.cl, Embed: a.embed, Decider: a.gw, StructuredTimeout: d.Cfg.ThreadsStructuredTimeout}, Lock: a.locker(d), Jobs: d.Jobs,
		Rag: &rag.Service{DB: d.DB}, LLM: a.gw, Embed: a.raw, Clock: d.Clock, Log: d.Log, Notify: notify.New(d.DB, d.Publisher, d.Log),
		AskAIEnabled: d.Cfg.ThreadAskAIEnabled, AskAIPerThreadDaily: int32(d.Cfg.ThreadAskAIPerThreadDaily), //nolint:gosec // config.Load giới hạn 0–100000
		Support: d.Cfg.SupportResourcesVI, Suggest: suggestConfig(d), Regress: regressGate(d), Limits: thread.Limits{ReportPerHour: d.Cfg.ReportRatePerHour, AutoHideAt: d.Cfg.ReportAutoHideThreshold, PinMax: d.Cfg.ThreadPinMax, PostPerMin: d.Cfg.ThreadPostPerMin, CommentPerMin: d.Cfg.ThreadCommentPerMin, AIDaily: d.Cfg.ThreadAIDailyPerUser}}
}

// fullCacheTag đi cùng khoá cache câu trả lời: câu đã cache ở chế độ toàn bộ tài liệu (đợt 3) không phát lại khi tắt cờ và ngược lại,
// và đổi CHAT_FULL_CONTEXT_MAX_CHARS làm lớp chuyển giữa toàn bộ tài liệu / truy xuất ở chỗ khác nên cũng đổi khoá.
func fullCacheTag(on bool, maxChars int) string {
	if !on {
		return ""
	}
	return "|full" + strconv.Itoa(maxChars)
}

// chatService dựng chat.Service thật từ Deps (nil nếu thiếu DB / Redis / LLM → route chat không được gắn).
func chatService(d Deps, a *aiStack) *chat.Service {
	if a == nil {
		return nil
	}
	lib := &library.Service{Pool: d.DB, Log: d.Log, Lock: a.locker(d), ScopeCache: agent.NewRedisKV(d.Redis)}
	an := &agent.Analyzer{Classifier: a.cl, Detector: a.det, Self: agent.StoreSelf{Pool: d.DB}, Log: d.Log, Embed: a.embed, Decider: a.gw, RoutingScope: lib.RoutingScope}
	dir := agent.StoreDirectory{Pool: d.DB, Docs: lib}
	cal := calendarService(d)
	version := func(ctx context.Context, c uuid.UUID) (int64, error) { return rag.Version(ctx, d.Redis, c) }
	full := fullCacheTag(d.Cfg.ChatFullContext, d.Cfg.ChatFullContextMaxChars)
	ag := &agent.Agent{
		Dir: dir, Assignments: dir.Assignments, Brief: dir.Brief, RoutedSchedule: cal.RoutedUpcoming, StudentCount: store.New(d.DB).CountActiveStudents,
		An: an, Private: agent.DefaultPrivateRegistry(crmService(d), crmService(d), agent.GradeAdapter{Grade: gradeService(d)}, cal, lib), Schemes: agent.GradeAdapter{Grade: gradeService(d)}, Rag: &rag.Service{DB: d.DB}, Gen: a.gw, Events: agent.StoreEvents{Pool: d.DB}, Log: d.Log, SupportResources: d.Cfg.SupportResourcesVI,
		Sim:   agent.Sim{Floor: d.Cfg.RagSimFloor, Ceil: d.Cfg.RagSimCeil},
		Gate:  d.Cfg.RagGateFloor,
		Cache: &agent.AnswerCache{Redis: agent.NewRedisKV(d.Redis), Version: version, Route: func() string { return answerRoute(a.gw, d.Cfg.RagQueryRewrite) + full }},
	}
	if d.Clock != nil {
		ag.Now = d.Clock.Now
	}
	// Đợt 2: viết lại câu hỏi mặc định bật; rerank bị chặn. Xem .env.example. Nhúng câu viết lại dùng a.raw (đã che, có hạn theo ctx), không dùng a.embed vì warm của nó chạy WithoutCancel.
	if d.Cfg.RagQueryRewrite {
		ag.Rewrite, ag.RewriteTimeout, ag.AuxEmbed = agent.NewRewriter(a.gw), d.Cfg.RagRewriteTimeout, a.raw
	}
	// Rerank bị chặn trong mã cho tới khi che danh tính, qua Scheduler và có llm_audit (review #210): đặt RAG_RERANK_URL lúc này chỉ ghi cảnh báo, không nối dây.
	if d.Cfg.RagRerankURL != "" {
		if llm.RerankAllowed() {
			rc := &llm.RerankClient{URL: d.Cfg.RagRerankURL, APIKey: d.Cfg.RagRerankAPIKey, Model: d.Cfg.RagRerankModel}
			ag.Rerank, ag.RerankTimeout = rc.Rerank, d.Cfg.RagRerankTimeout
		} else if d.Log != nil {
			d.Log.Warn("RAG_RERANK_URL bị bỏ qua: rerank chưa được phép bật (chưa che danh tính, chưa qua Scheduler, chưa ghi vết)")
		}
	}
	// Đợt 3: hai cờ đều mặc định tắt, xem .env.example.
	if d.Cfg.ChatFullContext {
		ag.Full = agent.NewStoreFullContext(d.DB, version, agent.NewRedisKV(d.Redis), d.Cfg.ChatFullContextMaxChars)
	}
	var post *agent.PostChecker
	if d.Cfg.ChatPostCheck {
		post = &agent.PostChecker{Judge: agent.NewGroundednessJudge(a.gw), Log: d.Log, Threshold: d.Cfg.ChatPostCheckThreshold, Sample: d.Cfg.ChatPostCheckSample}
	}
	members := course.Resolver{Pool: d.DB}
	return &chat.Service{
		Pool: d.DB, Redis: d.Redis, Agent: ag, RoutingEnabled: an.RoutingEnabled, PII: a.det, Clock: d.Clock, Log: d.Log, Drain: drainC(d),
		Cap:       a.gw,
		Lock:      a.locker(d),
		Members:   members,
		Tickets:   &escalation.Service{Pool: d.DB, Members: members, Lock: a.locker(d), Log: d.Log, PII: a.det, Clock: d.Clock, Cfg: escalation.ConfigFrom(d.Cfg)},
		Cfg:       chat.Config{MaxInput: d.Cfg.ChatMaxInputChars, RatePerMin: d.Cfg.ChatRatePerMin, DailyPerUser: d.Cfg.ChatDailyPerUser, StreamMax: d.Cfg.ChatStreamMax},
		PostCheck: post,
	}
}

// answerRoute là chữ ký tuyến của khoá cache câu trả lời: CHAT + EMBEDDING, và khi viết lại câu hỏi bật thì thêm tuyến CLASSIFY (model viết lại quyết định các câu tìm thêm, nên đổi tuyến thì khoá cũ không trúng).
func answerRoute(gw *llm.Gateway, rewrite bool) string {
	if rewrite {
		return gw.RouteSignature(llm.TaskChat, llm.TaskEmbedding, llm.TaskClassify) + "+rw"
	}
	return gw.RouteSignature(llm.TaskChat, llm.TaskEmbedding)
}

// suggestConfig: cờ «câu tương tự lúc soạn» dùng ảnh chụp cờ của llmrt (nil → tắt).
func suggestConfig(d Deps) thread.SuggestConfig {
	c := thread.SuggestConfig{Min: d.Cfg.ThreadSuggestMin, RPM: d.Cfg.ThreadSuggestRPM}
	if d.LLM != nil && d.LLM.Guidance != nil {
		c.Gate = d.LLM.Guidance
	}
	return c
}

func regressGate(d Deps) thread.SuggestGate {
	if d.LLM != nil && d.LLM.Guidance != nil {
		return d.LLM.Guidance
	}
	return nil
}
