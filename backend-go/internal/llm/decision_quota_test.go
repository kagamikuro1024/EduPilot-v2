package llm_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/provider"
	"github.com/edupilot/backend-go/internal/testutil"
)

func TestCascadeCause(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name      string
		prepare   decOpt
		firstCall bool
	}{
		{"BUDGET", func(o *llm.Options) { o.Gate = &exhausted{} }, false},
		{"REAL_DAILY_CAP", func(o *llm.Options) { o.RealDailyCap = 1 }, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			d := &dstub{}
			g, cap, ctx := decideGW(t, d, "jev-fixture", tc.prepare)
			r := req(llm.GateThreads, noulQ)
			if tc.firstCall {
				_, err := g.Decide(ctx, r)
				require.NoError(t, err)
			}
			before := d.calls.Load()
			_, path, cause := g.Cascade(ctx, llm.GateThreads, r, llm.AddOnly{QID: "q"},
				func(_ context.Context, observed llm.Cause) (llm.Verdict, error) {
					require.Equal(t, llm.CauseQuota, observed)
					return llm.Verdict{}, nil
				}, llm.Verdict{})
			require.Equal(t, llm.PathFallback, path)
			require.Equal(t, llm.CauseQuota, cause)
			require.Equal(t, before, d.calls.Load(), "hết lượt chặn trước dispatch")
			rows := decRows(t, g, cap)
			require.Equal(t, tc.name, rows[len(rows)-1].ErrorKind)
		})
	}
}

func TestProcessClockJumpDoesNotConfirm429(t *testing.T) {
	opts, err := goredis.ParseURL(testutil.RedisURL(t))
	require.NoError(t, err)
	rdb := goredis.NewClient(opts)
	t.Cleanup(func() { _ = rdb.Close() })
	id := uuid.NewString()
	now := time.Date(2137, 1, 3, 0, 0, 0, 0, time.UTC)
	d := &dstub{fn: func(context.Context, provider.DecideOpts) (provider.DecideResult, error) {
		return noulRes(0.03), &provider.Error{Kind: provider.KindRateLimit, Status: 429}
	}}
	g, _, ctx := decideGW(t, d, "jev-test", func(o *llm.Options) {
		o.DecisionRedis = rdb
		o.Now = func() time.Time { return now }
		target, _ := o.Registry.DecideTarget()
		target.ProviderID = id
		o.Registry.SetDecide(&target)
	})
	t.Cleanup(func() {
		key := "ep:decision:429:" + id + ":jev-test"
		_ = rdb.Del(context.Background(), key, key+":issued", key+":pending").Err()
	})
	for range 2 {
		_, _, cause := g.Cascade(ctx, llm.GateThreads, req(llm.GateThreads, noulQ), llm.AddOnly{QID: "q"},
			func(context.Context, llm.Cause) (llm.Verdict, error) { return llm.Verdict{}, nil }, llm.Verdict{})
		require.Equal(t, llm.CauseError, cause)
		now = now.Add(11 * time.Minute)
	}
	require.EqualValues(t, 2, d.calls.Load())
	q, err := g.DecisionQuota(ctx, now)
	require.NoError(t, err)
	require.True(t, q.RateLimitedSince.IsZero())
}

func TestDecisionSustained429(t *testing.T) {
	t.Parallel()
	opts, err := goredis.ParseURL(testutil.RedisURL(t))
	require.NoError(t, err)
	opts.MaxRetries = -1
	rdb := goredis.NewClient(opts)
	t.Cleanup(func() { _ = rdb.Close() })

	// Chỉ thay mốc mẫu 429; deadline, first_wall và cleanup vẫn theo TIME của Redis.
	start := time.Date(2070, 1, 1, 3, 20, 0, 0, time.UTC)
	now := start
	rdb.AddHook(llm.SampleClockForTest{Now: func() time.Time { return now }})
	var responseErr error
	d := &dstub{fn: func(context.Context, provider.DecideOpts) (provider.DecideResult, error) {
		return noulRes(0.03), responseErr
	}}
	id := uuid.NewString()
	g, cap, ctx := decideGW(t, d, "jev-test", func(o *llm.Options) {
		o.DecisionRedis = rdb
		o.Now = func() time.Time { return now }
		target, _ := o.Registry.DecideTarget()
		target.ProviderID = id
		o.Registry.SetDecide(&target)
	})
	t.Cleanup(func() {
		_ = rdb.Del(context.Background(), "ep:decision:429:"+id+":jev-test").Err()
	})
	limit := &provider.Error{Kind: provider.KindRateLimit, Status: 429}
	fault := &provider.Error{Kind: provider.KindServer, Status: 503}
	attempt := func(at time.Duration, failure error, want llm.Cause) {
		t.Helper()
		now, responseErr = start.Add(at), failure
		before := d.calls.Load()
		_, path, cause := g.Cascade(ctx, llm.GateThreads, req(llm.GateThreads, noulQ), llm.AddOnly{QID: "q"},
			func(_ context.Context, observed llm.Cause) (llm.Verdict, error) {
				require.Equal(t, want, observed)
				return llm.Verdict{}, nil
			}, llm.Verdict{})
		require.Equal(t, want, cause, "at %v", at)
		require.Equal(t, before+1, d.calls.Load(), "vẫn phải gọi Jev để biết lúc hồi phục")
		if failure == nil {
			require.Equal(t, llm.PathFast, path)
		} else {
			require.Equal(t, llm.PathFallback, path)
		}
	}
	attempt(0, limit, llm.CauseError)
	q, err := g.DecisionQuota(ctx, start.Add(10*time.Minute))
	require.NoError(t, err)
	require.True(t, q.RateLimitedSince.IsZero(), "im lặng không xác nhận chuỗi")
	attempt(9*time.Minute+59*time.Second, limit, llm.CauseError)
	attempt(10*time.Minute, limit, llm.CauseQuota)
	attempt(59*time.Minute, fault, llm.CauseError)
	attempt(61*time.Minute, limit, llm.CauseQuota)
	q, err = g.DecisionQuota(ctx, now)
	require.NoError(t, err)
	require.True(t, start.Equal(q.RateLimitedSince))
	attempt(62*time.Minute, nil, llm.CauseNone)
	attempt(63*time.Minute, limit, llm.CauseError)
	attempt(124*time.Minute, limit, llm.CauseQuota) // hai mẫu cách hơn 60 phút, không có mẫu xen giữa
	rows := decRows(t, g, cap)
	require.Len(t, rows, 8)
	for _, i := range []int{2, 4, 7} {
		require.Equal(t, "RATE_LIMIT_SUSTAINED", rows[i].ErrorKind)
		require.Equal(t, "rate_limited", rows[i].Status)
	}

	dead := goredis.NewClient(opts)
	require.NoError(t, dead.Close())
	g2, _, ctx2 := decideGW(t, d, "jev-test", func(o *llm.Options) { o.DecisionRedis = dead })
	_, _, cause := g2.Cascade(ctx2, llm.GateThreads, req(llm.GateThreads, noulQ), llm.AddOnly{QID: "q"}, nil, llm.Verdict{})
	require.Equal(t, llm.CauseError, cause)
}

type admissionSpy struct {
	breakerGate
	seen []llm.Work
	wait bool
}

func (s *admissionSpy) Admit(ctx context.Context, w llm.Work) (llm.Permit, error) {
	s.seen = append(s.seen, w)
	if s.wait && !w.NoWait {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	if s.wait {
		return nil, &llm.ErrOverloaded{RetryAfter: time.Second}
	}
	return breakerPermit{}, nil
}

func TestDecideLaneNearRealtime(t *testing.T) {
	t.Parallel()
	for _, lane := range []llm.Lane{llm.LaneInteractive, llm.LaneNearRealtime} {
		t.Run(lane.String(), func(t *testing.T) {
			spy := &admissionSpy{}
			d := &dstub{}
			g, cap, ctx := decideGW(t, d, llm.FakeDecisionModel, func(o *llm.Options) { o.Gate = spy })
			r := req(llm.GateRouting, noulQ)
			r.Lane = lane
			pol := llm.OrFlag{QID: "q", Tau: 0.5}
			_, got, _ := g.Cascade(ctx, llm.GateRouting, r, pol, nil, llm.Verdict{})
			require.Equal(t, llm.PathFast, got)
			require.Len(t, spy.seen, 1)
			require.Equal(t, llm.TaskDecide, spy.seen[0].Task)
			require.Equal(t, "dec", spy.seen[0].ProviderID)
			require.Equal(t, lane, spy.seen[0].Lane)
			require.Equal(t, lane == llm.LaneInteractive, spy.seen[0].NoWait)
			spy.wait = true
			_, got, cause := g.Cascade(ctx, llm.GateRouting, r, pol, nil, llm.Verdict{})
			require.Equal(t, llm.PathFailClosed, got)
			require.Equal(t, llm.CauseError, cause)
			require.EqualValues(t, 1, d.calls.Load(), "không dispatch nếu không có permit")
			status := "overloaded"
			if lane == llm.LaneNearRealtime {
				status = "timeout"
			}
			rows := decRows(t, g, cap)
			require.Len(t, rows, 2)
			require.Equal(t, lane.String(), rows[0].Lane)
			require.Equal(t, lane.String(), rows[1].Lane)
			require.Equal(t, status, rows[1].Status)
		})
	}
}
