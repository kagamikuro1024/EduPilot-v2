// Package llmrt dựng và chạy cổng LLM của một tiến trình gateway: cấu hình, Registry, Scheduler, ngân sách, llm_audit.
package llmrt

import (
	"context"
	"log/slog"

	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/budget"
	"github.com/edupilot/backend-go/internal/llm/fake"
	"github.com/edupilot/backend-go/internal/llm/scheduler"
	"github.com/edupilot/backend-go/internal/llmconfig"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/platform/config"
	"github.com/edupilot/backend-go/internal/platform/crypto"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/privacy"
)

// Runtime gom mọi thành phần cổng LLM của một tiến trình.
type Runtime struct {
	Registry  *llm.Registry
	Scheduler *scheduler.Scheduler
	Budget    *budget.Manager
	Gateway   *llm.Gateway
	Auditor   *llm.Auditor
	Config    *llmconfig.Service
	Resolver  *llmconfig.Resolver
	Decision  *llm.DecisionSnapshot
	Guidance  *grading.GuidanceFlags // cờ «học từ lần giảng viên sửa» theo lớp (10.6); dùng chung gateway và worker
	cancel    context.CancelFunc
}

// EnvFrom đổi cấu hình tiến trình thành EnvConfig của Registry.
func EnvFrom(cfg config.Config) llm.EnvConfig {
	return llm.EnvConfig{
		Provider: cfg.LLMProvider, OpenAIKey: cfg.OpenAIKey, AnthropicKey: cfg.AnthropicKey, GeminiKey: cfg.GeminiKey,
		DefaultRPM: cfg.LLMDefaultRPM, DefaultTPM: cfg.LLMDefaultTPM,
		Fake: fake.Settings{LatencyMin: cfg.FakeLatencyMin, LatencyMax: cfg.FakeLatencyMax, ErrorRate: cfg.FakeErrorRate,
			ValidKey: cfg.FakeValidKey, ReplayDir: cfg.LLMReplayDir, DemoFile: cfg.LLMDemoFile,
			DecisionP50: cfg.FakeDecisionP50, DecisionP95: cfg.FakeDecisionP95, DecisionErrorRate: cfg.FakeDecisionErrorRate,
			DecisionMode: cfg.FakeDecisionMode, DecisionProb: cfg.FakeDecisionProb},
		DecisionAllowReal: cfg.LLMDecisionAllowReal, DecisionRPM: cfg.LLMDecisionRPM, DecisionBaseURL: cfg.LLMDecisionBaseURL,
	}
}

// SchedulerFrom đổi cấu hình tiến trình thành Config của Scheduler.
func SchedulerFrom(cfg config.Config) scheduler.Config {
	return scheduler.Config{MaxConcurrency: cfg.LLMMaxConcurrency, BatchShare: cfg.LLMBatchShare, QueueMax: cfg.LLMQueueMax,
		QueueWaitMax: cfg.LLMQueueWaitMax, BreakerFails: cfg.LLMBreakerFails, BreakerOpen: cfg.LLMBreakerOpen}
}

// capFrom đổi ba biến LLM_DAILY_CALLS_* thành trần và kho đếm dùng chung (Redis) của gateway và worker. MAX = 0 → trần tắt hoàn toàn: không kho đếm, không Redis.
func capFrom(cfg config.Config, rdb *goredis.Client) (llm.CapLimits, llm.CallCap) {
	if cfg.LLMDailyCallsMax <= 0 {
		return llm.CapLimits{}, nil
	}
	l := llm.CapLimits{Max: cfg.LLMDailyCallsMax, StudentMax: cfg.LLMDailyCallsStudentMax, StaffReserve: cfg.LLMDailyCallsStaffReserve}
	if rdb == nil {
		return l, nil // dev không Redis: Gateway dùng bộ đếm trong tiến trình
	}
	return l, llm.NewRedisCallCap(rdb)
}

// New dựng và chạy cổng LLM: nạp cấu hình, nghe thông báo nạp lại (pub/sub + thăm dò 60 s), ghi llm_audit bất đồng bộ.
// Nạp lần đầu lỗi → log error và chạy tiếp với cấu hình rỗng (mọi lời gọi trả ErrNotConfigured tới khi nạp lại thành công).
func New(ctx context.Context, cfg config.Config, pool *pgxpool.Pool, rdb *goredis.Client, log *slog.Logger) (*Runtime, error) {
	return NewWithMasker(ctx, cfg, pool, rdb, log, DefaultMasker(cfg, pool, rdb, log))
}

// DefaultMasker dựng privacy.Masker thật: roster từ Postgres (cache Redis), ánh xạ ở Redis, hạn PRIVACY_MASK_TIMEOUT_MS.
func DefaultMasker(cfg config.Config, pool *pgxpool.Pool, rdb *goredis.Client, log *slog.Logger) llm.Masker {
	var rc *appredis.Client
	if rdb != nil {
		rc = &appredis.Client{Client: rdb}
	}
	det := &privacy.Detector{Roster: &privacy.Roster{Src: privacy.StoreRoster{Pool: pool}, Redis: rc, Log: log}}
	return &privacy.Masker{Detector: det, Redis: rc, Log: log, Timeout: cfg.PrivacyMaskTimeout}
}

// NewWithMasker như New nhưng nhận Masker tường minh. Masker nil → lỗi cấu hình, tiến trình không khởi động (US-P3-03 AC7).
func NewWithMasker(ctx context.Context, cfg config.Config, pool *pgxpool.Pool, rdb *goredis.Client, log *slog.Logger, masker llm.Masker) (*Runtime, error) {
	if masker == nil {
		return nil, llm.Options{}.Validate()
	}
	cipher, err := crypto.ParseKey(cfg.AppEncryptionKey)
	if err != nil {
		return nil, err
	}
	rt := &Runtime{}
	rt.Resolver = llmconfig.NewResolver(pool, cipher)
	rt.Config = llmconfig.New(pool, cipher, llmconfig.WithDecisionAllowReal(cfg.LLMDecisionAllowReal), llmconfig.WithDecisionBaseURL(cfg.LLMDecisionBaseURL), llmconfig.WithOnChange(func(c context.Context) {
		if rdb != nil {
			err := llm.PublishReload(context.WithoutCancel(c), rdb)
			if err == nil {
				return
			}
			log.WarnContext(c, "không báo được nạp lại cấu hình LLM qua Redis", "error", err.Error()) // vẫn nạp lại cục bộ
		}
		_ = rt.Registry.Reload(c)
	}))
	rt.Registry = llm.NewRegistry(rt.Resolver, EnvFrom(cfg), nil, log)
	if err := rt.Registry.Load(ctx); err != nil {
		log.ErrorContext(ctx, "nạp cấu hình LLM lần đầu thất bại", "error", err.Error())
	}
	rt.Budget = budget.New(rdb, rt.Resolver, pool, clock.Real{}, log)
	rt.Registry.OnReload(rt.Budget.Invalidate)
	rt.Scheduler = scheduler.New(SchedulerFrom(cfg), rdb, log, scheduler.WithBudget(rt.Budget))
	rt.Scheduler.OnRedisRecover(func(c context.Context) {
		if err := rt.Budget.Reconcile(c); err != nil {
			log.ErrorContext(c, "đối soát ngân sách LLM thất bại", "error", err.Error())
		}
	})
	rt.Auditor = llm.NewAuditor(ctx, llm.PGWriter(pool), log)
	rt.Decision = llm.NewDecisionSnapshot(llm.PGDecisionSource(pool), log)
	if err := rt.Decision.Load(ctx); err != nil { // chưa nạp được: mọi cổng coi là tắt (đường cũ), Watch nạp lại sau
		log.ErrorContext(ctx, "nạp cấu hình decision lần đầu thất bại, coi mọi cổng là tắt", "error", err.Error())
	}
	opts := llm.Options{Registry: rt.Registry, Gate: rt.Scheduler, Auditor: rt.Auditor, Log: log, RequestTimeout: cfg.LLMRequestTimeout, Masker: masker,
		Decision: rt.Decision, DecisionTimeout: cfg.LLMDecisionTimeout, RealDailyCap: cfg.LLMDecisionRealCap, DecisionRedis: rdb}
	opts.DailyCap, opts.CallCap = capFrom(cfg, rdb)
	rt.Gateway = llm.New(opts)
	wctx, cancel := context.WithCancel(context.WithoutCancel(ctx))
	rt.cancel = cancel
	go rt.Registry.Watch(wctx, rdb)
	go rt.Decision.Watch(wctx, rdb)
	rt.Guidance = grading.NewGuidanceFlags(pool, log)
	if err := rt.Guidance.Load(ctx); err != nil { // chưa nạp được: mọi cờ tắt (đường cũ), Watch nạp lại sau
		log.ErrorContext(ctx, "nạp cờ guidance lần đầu thất bại, coi mọi cờ là tắt", "error", err.Error())
	}
	go rt.Guidance.Watch(wctx, rdb)
	return rt, nil
}

// Close dừng nghe nạp lại và đẩy hết llm_audit còn đệm.
func (r *Runtime) Close(ctx context.Context) {
	if r == nil {
		return
	}
	r.cancel()
	r.Auditor.Close(ctx)
}

// Stats trả chỉ số đếm cho route thử `_test/llm/stats` đúng SRS 6.4: KHÔNG có nội dung prompt hay câu trả lời.
// lanes=true thêm `inflight_batch` (công cụ đo `cmd/llmload`).
func (r *Runtime) Stats(ctx context.Context, lanes bool) map[string]any {
	st := r.Scheduler.Stats(ctx)
	out := map[string]any{
		"queue_depth":       st.QueueDepth,
		"inflight":          st.Inflight,
		"provider_inflight": st.ProviderInflight,
		"circuit":           st.Circuit,
		"fake_calls":        r.Registry.Fake().CallsByProvider(),
		"fake_decisions":    r.Registry.Fake().Decisions(),
		"audit":             map[string]int64{"buffer_len": int64(r.Auditor.Pending()), "flushed": r.Auditor.Flushed(), "dropped": r.Auditor.Dropped()},
	}
	if lanes {
		out["inflight_batch"] = st.InflightBatch
	}
	return out
}
