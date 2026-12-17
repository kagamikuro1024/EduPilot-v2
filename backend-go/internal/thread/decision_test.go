package thread_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/fake"
	"github.com/edupilot/backend-go/internal/llm/provider"
	"github.com/edupilot/backend-go/internal/thread"
)

// testDecider: Cascade chạy qua Gateway thật (provider decision giả + ảnh chụp cấu hình); Structured là kịch bản (fallback của cổng).
type testDecider struct {
	llm.Client
	gw         *llm.Gateway
	ctl        *fake.Controller
	structured atomic.Int32
	answer     func(ctx context.Context) (json.RawMessage, error)
}

func (d *testDecider) Structured(ctx context.Context, _ llm.Request, _ json.RawMessage) (json.RawMessage, error) {
	d.structured.Add(1)
	return d.answer(ctx)
}

func (d *testDecider) Cascade(ctx context.Context, g llm.DecideGate, req llm.DecideRequest, p llm.Policy, fb llm.Fallback, fc llm.Verdict) (llm.Verdict, llm.Path, llm.Cause) {
	return d.gw.Cascade(ctx, g, req, p, fb, fc)
}

func yes(v bool) func(context.Context) (json.RawMessage, error) {
	return func(context.Context) (json.RawMessage, error) {
		if v {
			return json.RawMessage(`{"answer":"yes"}`), nil
		}
		return json.RawMessage(`{"answer":"no"}`), nil
	}
}

// withDecision gắn cổng THREADS_PRECHECK vào tường lửa của rig (bật cho lớp của rig nếu `on`).
func (r *rig) withDecision(on bool, st fake.Settings, opts ...func(*llm.Options)) *testDecider {
	r.t.Helper()
	ctl := fake.NewController(st)
	reg := llm.NewStaticRegistry(map[llm.Task]llm.Route{})
	reg.SetDecide(&llm.Target{ProviderID: "dec", ProviderName: "Quyết định", Type: "decision", Model: llm.FakeDecisionModel, RPM: 100000, TPM: 100000000, P: fake.NewNamed(ctl, "dec", "")})
	snap := llm.NewDecisionSnapshot(nil, nil)
	cfg := llm.DecisionConfig{Gates: map[llm.DecideGate]llm.GateCfg{llm.GateThreads: {Enabled: true, Threshold: 0.05, Timeout: 500 * time.Millisecond}},
		Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateThreads: {}}}
	if on {
		cfg.Courses[llm.GateThreads][r.course] = struct{}{}
	}
	snap.Set(cfg)
	cfgLLM := llm.Options{NoMask: true, Registry: reg, Decision: snap}
	for _, opt := range opts {
		opt(&cfgLLM)
	}
	d := &testDecider{gw: llm.New(cfgLLM), ctl: ctl, answer: yes(false)}
	r.svc.FW.Decider = d
	r.svc.FW.StructuredTimeout = 300 * time.Millisecond
	return d
}

const askBody = "Bạn Giang lớp mình bị cảnh cáo học vụ phải không?"

// TestThreadsDecisionFlow: bảng AC2 / AC11 / AC10: decision và Structured quyết định chặn hay cho qua; cổng tắt → như trước 10.5.
func TestThreadsDecisionFlow(t *testing.T) {
	t.Parallel()
	one, no := 0.93, 0.03
	for _, tc := range []struct {
		name       string
		on         bool
		rec        *float64 // noul trong bản phát lại; nil = đầu vào lạ (0,25 → lưỡng lự)
		mode       string
		answer     func(context.Context) (json.RawMessage, error)
		want       string // "" = đăng được
		wantDec    int64
		wantStruct int32
	}{
		{"decision có → chặn FAST", true, &one, "", yes(false), apierr.PIIDetected, 1, 0},
		{"decision không → cho qua FAST", true, &no, "", yes(true), "", 1, 0},
		{"lưỡng lự → Structured không → qua", true, nil, "", yes(false), "", 1, 1},
		{"lưỡng lự → Structured có → chặn", true, nil, "", yes(true), apierr.PIIDetected, 1, 1},
		{"decision lỗi → Structured không → qua", true, nil, "error", yes(false), "", 1, 1},
		{"decision lỗi → Structured có → chặn", true, nil, "error", yes(true), apierr.PIIDetected, 1, 1},
		{"decision lỗi + Structured lỗi → chưa kiểm được, không kết luận riêng tư", true, nil, "error", func(context.Context) (json.RawMessage, error) { return nil, errors.New("hết hạn mức") }, apierr.PostCheckUnavailable, 1, 1},
		{"decision treo + Structured quá hạn → chưa kiểm được", true, nil, "timeout", func(ctx context.Context) (json.RawMessage, error) { <-ctx.Done(); return nil, ctx.Err() }, apierr.PostCheckUnavailable, 1, 1},
		{"Structured trả sai định dạng → chưa kiểm được", true, nil, "error", func(context.Context) (json.RawMessage, error) { return json.RawMessage(`{}`), nil }, apierr.PostCheckUnavailable, 1, 1},
		{"cổng tắt ở lớp → không gọi gì, qua", false, &one, "", yes(true), "", 0, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			r := newRig(t)
			d := r.withDecision(tc.on, fake.Settings{DecisionMode: tc.mode})
			d.answer = tc.answer
			if tc.rec != nil {
				d.ctl.AddDecision("Hỏi\n"+askBody, "private_or_named", fake.DecisionRecord{Noul: tc.rec})
			}
			_, err := r.create(r.sv, "Hỏi", askBody, false)
			if tc.want != "" {
				require.Equal(t, tc.want, code(err))
				require.Zero(t, r.count(`select count(*) from forum_threads`))
				if tc.want == apierr.PIIDetected {
					var ae *apierr.Error
					require.ErrorAs(t, err, &ae)
					require.Equal(t, true, ae.Details.(map[string]any)["personal_question"])
				} else {
					require.Zero(t, r.count(`select count(*) from pii_events`), "chưa kiểm được: không ghi là bị chặn vì riêng tư")
				}
			} else {
				require.NoError(t, err)
			}
			require.Equal(t, tc.wantDec, d.ctl.Decisions())
			require.Equal(t, tc.wantStruct, d.structured.Load())
		})
	}
}

// Trần Jev đã hết: đường ghi bài và bình luận vẫn nhận nội dung qua luật mà không gọi mô hình dự phòng.
func TestPostGateFallbackMatrix(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	d := r.withDecision(true, fake.Settings{DecisionMode: "always_no"}, func(o *llm.Options) {
		target, _ := o.Registry.DecideTarget()
		target.Model = "real-jev-fixture"
		target.DailyCap = 1
		o.Registry.SetDecide(&target)
	})
	d.answer = func(context.Context) (json.RawMessage, error) {
		return nil, errors.New("mô hình dự phòng không dùng được")
	}
	parent, err := r.create(r.sv, "Hỏi", clean, false)
	require.NoError(t, err, "lời gọi Jev đầu còn trần")
	_, err = r.create(r.sv, "Hỏi thêm", askBody, false)
	require.NoError(t, err, "trần đã hết nhưng luật cho đăng")
	_, err = r.svc.Comment(t.Context(), r.other, r.course, parent.Thread.ID, thread.CommentIn{Body: askBody})
	require.NoError(t, err, "bình luận cùng dùng kết quả luật")
	require.EqualValues(t, 1, d.ctl.Decisions())
	require.Zero(t, d.structured.Load())
}

func TestThreadsFallbackBudget(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	d := r.withDecision(true, fake.Settings{DecisionMode: "error"})
	r.svc.FW.StructuredTimeout = 30 * time.Second
	d.answer = func(ctx context.Context) (json.RawMessage, error) {
		deadline, ok := ctx.Deadline()
		require.True(t, ok)
		require.LessOrEqual(t, time.Until(deadline), 6*time.Second)
		require.Greater(t, time.Until(deadline), 5*time.Second)
		return yes(false)(ctx)
	}
	_, err := r.create(r.sv, "Hỏi", askBody, false)
	require.NoError(t, err)
	require.EqualValues(t, 1, d.structured.Load())
}

type publishGate struct {
	denial error
	asked  int
}

type publishPermit struct{}

func (publishPermit) Wait() time.Duration { return 0 }
func (publishPermit) Done(int)            {}

func (g *publishGate) Admit(_ context.Context, w llm.Work) (llm.Permit, error) {
	if w.Task == llm.TaskClassify {
		g.asked++
		return nil, g.denial
	}
	return publishPermit{}, nil
}
func (*publishGate) BreakerAllow(context.Context, string) bool            { return true }
func (*publishGate) BreakerReport(context.Context, string, provider.Kind) {}
func (*publishGate) BudgetState(context.Context, *uuid.UUID) llm.BudgetState {
	return llm.BudgetOK
}
func (*publishGate) BudgetCharge(context.Context, *uuid.UUID, decimal.Decimal) {}

// T0A-07: trần hệ thống được tiêm tại điểm xin dispatch thật của Gateway, không giả HTTP 429.
func TestPostGateFallbackDispatchCap(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		denial error
	}{
		{"daily_cap", llm.ErrDailyCap},
		{"admission_error", errors.New("scheduler không khả dụng")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(t)
			ctx := t.Context()
			id := r.mustCreate(r.sv, "Hỏi", clean)
			post, err := r.svc.Comment(ctx, r.sv, r.course, id, thread.CommentIn{Body: clean})
			require.NoError(t, err)
			gate := &publishGate{denial: tc.denial}
			fallback := fake.NewController(fake.Settings{})
			d := r.withDecision(true, fake.Settings{DecisionMode: "error"}, func(o *llm.Options) {
				target, _ := o.Registry.DecideTarget()
				o.Registry = llm.NewStaticRegistry(map[llm.Task]llm.Route{
					llm.TaskClassify: {Targets: []llm.Target{{ProviderID: "fallback", Model: "fake", P: fake.NewNamed(fallback, "fallback", "")}}},
				})
				o.Registry.SetDecide(&target)
				o.Gate = gate
			})
			r.svc.FW.Decider = d.gw // dùng Structured thật, không dùng trường answer của testDecider
			_, createErr := r.create(r.sv, "Hỏi thêm", askBody, false)
			_, commentErr := r.svc.Comment(ctx, r.sv, r.course, id, thread.CommentIn{Body: askBody})
			_, editThreadErr := r.svc.EditThread(ctx, r.sv, r.course, id, thread.EditThreadIn{Title: "Hỏi", Body: askBody, Version: 1})
			_, editPostErr := r.svc.EditPost(ctx, r.sv, r.course, post.ID, thread.EditPostIn{Body: askBody, Version: 1})
			for _, err := range []error{createErr, commentErr, editThreadErr, editPostErr} {
				if tc.denial == llm.ErrDailyCap {
					require.NoError(t, err)
				} else {
					require.Equal(t, apierr.PostCheckUnavailable, code(err))
				}
			}
			_, denied := r.create(r.sv, "Riêng tư", "Điểm của em là "+svName+" MSSV "+svCode, false)
			require.Equal(t, apierr.PIIDetected, code(denied))
			require.EqualValues(t, 4, d.ctl.Decisions())
			require.Equal(t, 4, gate.asked, "xin 1 dispatch cho mỗi lượt; luật đã chặn không xin")
			require.Zero(t, fallback.Calls(), "không gửi tới provider fallback nếu chưa có permit")
		})
	}
}

// TestPrecheckAddOnly (AC3, AC5): luật đã chặn → decision không được gọi và không đường nào gỡ chặn; precheck (đang gõ) không gọi decision.
func TestPrecheckAddOnly(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	d := r.withDecision(true, fake.Settings{DecisionMode: "always_no"}) // decision "không" cho mọi thứ
	d.answer = yes(false)
	_, err := r.create(r.sv, "Hỏi", "Em là "+svName+" MSSV "+svCode+" xin hỏi điểm", false)
	require.Equal(t, apierr.PIIDetected, code(err), "luật chặn thì vẫn chặn dù decision nói 'không'")
	require.Zero(t, d.ctl.Decisions(), "luật đã chặn: không gọi decision")
	require.Zero(t, d.structured.Load())
	// precheck: chỉ luật + embedding
	_, err = r.svc.Precheck(t.Context(), r.sv, r.course, "Hỏi", askBody)
	require.NoError(t, err)
	require.Zero(t, d.ctl.Decisions(), "precheck không gọi decision")
	// "Ẩn thông tin rồi đăng": bản đã ẩn sạch luật → mới tới decision; decision 'có' vẫn chặn
	d.ctl.Set(fake.Settings{DecisionMode: "always_yes"})
	_, err = r.create(r.sv, "Hỏi", "Em là "+svName+" MSSV "+svCode+" xin hỏi điểm", true)
	require.Equal(t, apierr.PIIDetected, code(err))
}

// TestThreadsDecisionComment: bình luận đi cùng cổng (một tường lửa cho mọi đường ghi).
func TestThreadsDecisionComment(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	id := r.mustCreate(r.sv, "Hỏi", clean)
	d := r.withDecision(true, fake.Settings{DecisionMode: "always_yes"})
	_, err := r.svc.Comment(t.Context(), r.other, r.course, id, thread.CommentIn{Body: askBody})
	require.Equal(t, apierr.PIIDetected, code(err))
	require.Positive(t, d.ctl.Decisions())
}

// TestThreadsCrisisNeverReachesDecide (AC7): khủng hoảng do luật xử lý trước; decision / Structured không bao giờ được gọi.
func TestThreadsCrisisNeverReachesDecide(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	d := r.withDecision(true, fake.Settings{DecisionMode: "always_no"})
	_, err := r.create(r.sv, "Hỏi gì đó", crisisText, false)
	require.Equal(t, apierr.CrisisSupport, code(err))
	require.Zero(t, d.ctl.Decisions())
	require.Zero(t, d.structured.Load())
}

// TestPlaceholderOnlyBlockedByRules (AC4): nội dung chỉ có placeholder bị luật chặn, không tới decision.
func TestPlaceholderOnlyBlockedByRules(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	d := r.withDecision(true, fake.Settings{DecisionMode: "always_no"})
	for _, body := range []string{"[[MSSV_1]]", "[[SV_1]] [[MSSV_2]]"} {
		_, err := r.create(r.sv, "Hỏi", body, false)
		require.Equal(t, apierr.PIIDetected, code(err), "%s: %v", body, err)
	}
	require.Zero(t, d.ctl.Decisions())
}

// TestThreadsCheckUnavailable (P-11-166): decision và model dự phòng cùng lỗi → 503 mã riêng trên cả bốn đường ghi; không lưu, không ghi pii_events, không trừ hạn mức
// đăng; cổng hồi phục thì gửi lại đăng được và chỉ có một bài.
func TestThreadsCheckUnavailable(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	r.svc.Limits.PostPerMin, r.svc.Limits.CommentPerMin = 3, 3
	id := r.mustCreate(r.sv, "Hỏi", clean)
	post, err := r.svc.Comment(t.Context(), r.sv, r.course, id, thread.CommentIn{Body: clean})
	require.NoError(t, err)
	d := r.withDecision(true, fake.Settings{DecisionMode: "error"})
	down := func(context.Context) (json.RawMessage, error) { return nil, errors.New("hết hạn mức") }
	d.answer = down
	create := func() error { _, err := r.create(r.sv, "Hỏi lại", askBody, false); return err }
	comment := func() error {
		_, err := r.svc.Comment(t.Context(), r.sv, r.course, id, thread.CommentIn{Body: askBody})
		return err
	}
	editThread := func() error {
		_, err := r.svc.EditThread(t.Context(), r.sv, r.course, id, thread.EditThreadIn{Title: "Hỏi", Body: askBody, Version: 1})
		return err
	}
	editPost := func() error {
		_, err := r.svc.EditPost(t.Context(), r.sv, r.course, post.ID, thread.EditPostIn{Body: askBody, Version: 1})
		return err
	}
	for range 4 { // nhiều hơn hạn mức phút: lượt hỏng không được tính
		for name, do := range map[string]func() error{"đăng": create, "bình luận": comment, "sửa câu hỏi": editThread, "sửa bình luận": editPost, "trả lời": func() error {
			_, err := r.svc.Comment(t.Context(), r.sv, r.course, id, thread.CommentIn{Body: askBody, ReplyToID: &post.ID})
			return err
		}} {
			err := do()
			require.Equal(t, apierr.PostCheckUnavailable, code(err), name)
			var ae *apierr.Error
			require.ErrorAs(t, err, &ae)
			require.Equal(t, http.StatusServiceUnavailable, ae.Status)
			require.Nil(t, ae.Details, "không kèm dấu hiệu bài riêng tư")
		}
	}
	require.Equal(t, 1, r.count(`select count(*) from forum_threads`))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts`))
	require.Zero(t, r.count(`select count(*) from forum_threads where body = $1`, askBody))
	require.Zero(t, r.count(`select count(*) from forum_posts where body = $1`, askBody))
	require.Zero(t, r.count(`select count(*) from pii_events`))

	d.answer = yes(false) // decision vẫn lỗi, model dự phòng trả lời được
	require.NoError(t, create())
	require.NoError(t, comment())
	require.Equal(t, 2, r.count(`select count(*) from forum_threads`))
	require.Equal(t, 2, r.count(`select count(*) from forum_posts`))
}

func TestPostCheckUnavailable(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	id := r.mustCreate(r.sv, "Hỏi", clean)
	post, err := r.svc.Comment(t.Context(), r.other, r.course, id, thread.CommentIn{Body: clean})
	require.NoError(t, err)
	d := r.withDecision(true, fake.Settings{DecisionMode: "error"})
	d.answer = func(context.Context) (json.RawMessage, error) { return nil, errors.New("hết hạn mức") }
	jobs := r.count(`select count(*) from jobs`)
	notices := r.count(`select count(*) from notifications`)
	_, err = r.svc.Comment(t.Context(), r.sv, r.course, id, thread.CommentIn{Body: askBody, ReplyToID: &post.ID})
	require.Equal(t, apierr.PostCheckUnavailable, code(err))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts`))
	require.Equal(t, jobs, r.count(`select count(*) from jobs`))
	require.Equal(t, notices, r.count(`select count(*) from notifications`))
}
