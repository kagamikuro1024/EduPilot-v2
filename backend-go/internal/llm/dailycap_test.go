package llm_test

import (
	"context"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/provider"
)

// capGate ghi mạch ngắt và đếm permit đã nhả.
type capGate struct {
	mu       sync.Mutex
	reports  []provider.Kind
	admitted atomic.Int64
	released atomic.Int64
}

type capPermit struct{ g *capGate }

func (p capPermit) Wait() time.Duration { return 0 }
func (p capPermit) Done(int)            { p.g.released.Add(1) }

func (g *capGate) Admit(context.Context, llm.Work) (llm.Permit, error) {
	g.admitted.Add(1)
	return capPermit{g}, nil
}
func (*capGate) BreakerAllow(context.Context, string) bool { return true }
func (g *capGate) BreakerReport(_ context.Context, _ string, k provider.Kind) {
	g.mu.Lock()
	g.reports = append(g.reports, k)
	g.mu.Unlock()
}
func (*capGate) BudgetState(context.Context, *uuid.UUID) llm.BudgetState   { return llm.BudgetOK }
func (*capGate) BudgetCharge(context.Context, *uuid.UUID, decimal.Decimal) {}

// capGW dựng Gateway có trần; now cố định ở 2237-12-14 10:00 giờ VN.
func capGW(t *testing.T, l llm.CapLimits, cc llm.CallCap, ps ...*stub) (*llm.Gateway, *capGate) {
	t.Helper()
	gate := &capGate{}
	targets := make([]llm.Target, 0, len(ps))
	for _, p := range ps {
		targets = append(targets, llm.Target{ProviderID: p.name, ProviderName: p.name, Type: "fake", Model: "m-" + p.name, RPM: 60, TPM: 100000, P: p})
	}
	reg := llm.NewStaticRegistry(map[llm.Task]llm.Route{})
	for _, task := range append(llm.ChatTasks(), llm.TaskEmbedding) {
		reg.SetRoute(task, llm.Route{Targets: targets})
	}
	g := llm.New(llm.Options{NoMask: true, Registry: reg, Gate: gate, Log: newDiscardLog(), DailyCap: l, CallCap: cc,
		Now:   func() time.Time { return time.Date(2237, 12, 14, 3, 0, 0, 0, time.UTC) },
		Sleep: func(ctx context.Context, _ time.Duration) error { return ctx.Err() },
		Rand:  func() float64 { return 0 }})
	return g, gate
}

func chatReq() llm.Request { return llm.Request{Task: llm.TaskChat, Messages: userMsg("xin chào")} }

func embedN(n int) llm.EmbedRequest {
	in := make([]string, n)
	for i := range in {
		in[i] = strings.Repeat("a", i%7+1)
	}
	return llm.EmbedRequest{Inputs: in}
}

// downCap: kho đếm hỏng (Redis chết).
type downCap struct{ calls atomic.Int64 }

func (d *downCap) Take(context.Context, string, llm.CallGroup, llm.CapLimits, bool) (bool, error) {
	d.calls.Add(1)
	return false, errors.New("redis: down")
}
func (d *downCap) Usage(context.Context, string) (int64, int64, error) {
	d.calls.Add(1)
	return 0, 0, errors.New("redis: down")
}

// S01: mỗi lần thực gửi (Chat, thử lại, dự phòng, từng lô Embed) tăng đúng một; hết trần nhả permit, không thử lại, không fallback, không báo mạch.
func TestDailyCapCounts(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	day := "22371214"

	t.Run("còn 1 lượt, 2 lô: chỉ lô đầu gửi", func(t *testing.T) {
		cc := llm.NewMemCallCap()
		a := &stub{name: "A"}
		g, gate := capGW(t, llm.CapLimits{Max: 1}, cc, a)
		_, err := g.Embed(ctx, embedN(llm.EmbedBatch+1))
		require.ErrorIs(t, err, llm.ErrDailyCap)
		var ce *llm.DailyCapError
		require.ErrorAs(t, err, &ce)
		require.Equal(t, time.Date(2237, 12, 14, 17, 0, 0, 0, time.UTC), ce.ResetAt, "00:00 giờ VN ngày kế")
		require.EqualValues(t, 1, a.calls.Load())
		require.Empty(t, gate.reports, "không báo mạch")
		require.Equal(t, gate.admitted.Load(), gate.released.Load(), "nhả permit")
		total, _, _ := cc.Usage(ctx, day)
		require.EqualValues(t, 1, total)
	})
	t.Run("lô sau lỗi rồi thử lại: mỗi lần gửi đều tính", func(t *testing.T) {
		cc := llm.NewMemCallCap()
		a := &stub{name: "A", embed: func(n int, o provider.EmbedOpts) ([][]float32, int, error) {
			if n == 2 {
				return nil, 0, perr(provider.KindServer, 500)
			}
			out := make([][]float32, len(o.Inputs))
			for i := range out {
				out[i] = make([]float32, llm.EmbedDims)
			}
			return out, len(o.Inputs), nil
		}}
		g, _ := capGW(t, llm.CapLimits{Max: 100}, cc, a)
		_, err := g.Embed(ctx, embedN(llm.EmbedBatch+1))
		require.NoError(t, err)
		require.EqualValues(t, 4, a.calls.Load(), "lô1, lô2 lỗi, thử lại lô1, lô2")
		total, _, _ := cc.Usage(ctx, day)
		require.EqualValues(t, 4, total)
	})
	t.Run("retry và fallback đều tính; hết trần ngắt chuỗi", func(t *testing.T) {
		cc := llm.NewMemCallCap()
		a := &stub{name: "A", chat: func(int, provider.ChatOpts) (provider.Result, error) {
			return provider.Result{}, perr(provider.KindServer, 500)
		}}
		b := &stub{name: "B"}
		g, gate := capGW(t, llm.CapLimits{Max: 2}, cc, a, b)
		req := chatReq()
		lane := llm.LaneNearRealtime
		req.Lane = &lane
		_, err := g.Chat(ctx, req) // A lỗi (1), thử lại A (2), trần chặn trước B
		require.ErrorIs(t, err, llm.ErrDailyCap)
		require.EqualValues(t, 2, a.calls.Load())
		require.EqualValues(t, 0, b.calls.Load(), "không fallback")
		require.Empty(t, gate.reports, "ErrDailyCap không tính vào mạch")
		total, _, _ := cc.Usage(ctx, day)
		require.EqualValues(t, 2, total)
	})
	t.Run("Stream mở một lần tính một lượt", func(t *testing.T) {
		cc := llm.NewMemCallCap()
		g, _ := capGW(t, llm.CapLimits{Max: 5}, cc, &stub{name: "A"})
		ch, err := g.Stream(ctx, chatReq())
		require.NoError(t, err)
		for range ch {
		}
		total, _, _ := cc.Usage(ctx, day)
		require.EqualValues(t, 1, total)
		_, err = g.Stream(llm.WithCallGroup(ctx, llm.GroupStaff), llm.Request{Task: llm.TaskChat, Messages: userMsg("x")})
		require.NoError(t, err)
	})
}

// Ba nhóm, ba mức (SRS §3.2): SV < StudentMax và tổng < Max-Reserve; nền tổng < Max-Reserve; Staff tổng < Max.
func TestDailyCapGroups(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	l := llm.CapLimits{Max: 10, StudentMax: 6, StaffReserve: 3}
	cc := llm.NewMemCallCap()
	take := func(g llm.CallGroup) bool {
		ok, err := cc.Take(ctx, "d", g, l, true)
		require.NoError(t, err)
		return ok
	}
	for range 6 {
		require.True(t, take(llm.GroupStudent))
	}
	require.False(t, take(llm.GroupStudent), "SV chạm 1.200 (ở đây 6)")
	ok, _ := cc.Take(ctx, "d", llm.GroupStudent, l, false)
	require.False(t, ok)
	require.True(t, take(llm.GroupBackground), "nền còn tới Max-Reserve=7")
	require.False(t, take(llm.GroupBackground), "nền không dùng phần giữ cho giảng viên")
	for range 3 {
		require.True(t, take(llm.GroupStaff))
	}
	require.False(t, take(llm.GroupStaff), "không ai vượt Max")
	total, student, _ := cc.Usage(ctx, "d")
	require.EqualValues(t, 10, total)
	require.EqualValues(t, 6, student, "phần SV là phần con của tổng")

	// Chỉ kiểm: không tiêu lượt.
	cc2 := llm.NewMemCallCap()
	for range 5 {
		ok, _ := cc2.Take(ctx, "d", llm.GroupStaff, l, false)
		require.True(t, ok)
	}
	total, _, _ = cc2.Usage(ctx, "d")
	require.EqualValues(t, 0, total)
}

func TestDailyCapGroupFromCtx(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	require.Equal(t, llm.GroupBackground, llm.CallGroupFrom(ctx), "mặc định là việc nền")
	require.Equal(t, llm.GroupStaff, llm.CallGroupFrom(llm.WithCallGroup(ctx, llm.GroupStaff)))
	require.Equal(t, llm.GroupBackground, llm.CallGroupFrom(llm.WithCallGroup(ctx, llm.CallGroup("lạ"))))

	l := llm.CapLimits{Max: 4, StudentMax: 1, StaffReserve: 2}
	g, _ := capGW(t, l, llm.NewMemCallCap(), &stub{name: "A"})
	stu, staff := llm.WithCallGroup(ctx, llm.GroupStudent), llm.WithCallGroup(ctx, llm.GroupStaff)
	_, err := g.Chat(stu, chatReq())
	require.NoError(t, err)
	_, err = g.Chat(stu, chatReq())
	require.ErrorIs(t, err, llm.ErrDailyCap, "SV hết phần riêng")
	require.ErrorIs(t, g.CheckDailyCap(stu), llm.ErrDailyCap)
	require.NoError(t, g.CheckDailyCap(staff), "giảng viên vẫn còn")
	_, err = g.Chat(staff, chatReq())
	require.NoError(t, err)
}

// 50 lời gọi song song, còn 10 lượt: đúng 10 thực gửi.
func TestDailyCapConcurrent(t *testing.T) {
	t.Parallel()
	a := &stub{name: "A"}
	g, _ := capGW(t, llm.CapLimits{Max: 10}, llm.NewMemCallCap(), a)
	var wg sync.WaitGroup
	var denied atomic.Int64
	for range 50 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := g.Chat(t.Context(), chatReq()); errors.Is(err, llm.ErrDailyCap) {
				denied.Add(1)
			}
		}()
	}
	wg.Wait()
	require.EqualValues(t, 10, a.calls.Load())
	require.EqualValues(t, 40, denied.Load())
}

// AC8: Redis hỏng → không gọi ra ngoài, và KHÔNG phải ErrDailyCap.
func TestDailyCapRedisDown(t *testing.T) {
	t.Parallel()
	a := &stub{name: "A"}
	dc := &downCap{}
	g, gate := capGW(t, llm.CapLimits{Max: 10}, dc, a)
	lane := llm.LaneNearRealtime
	req := chatReq()
	req.Lane = &lane
	_, err := g.Chat(t.Context(), req)
	require.Error(t, err)
	require.NotErrorIs(t, err, llm.ErrDailyCap)
	require.True(t, llm.IsOutage(err), "như nhà cung cấp lỗi: việc nền thử lại theo lỗi thường")
	require.EqualValues(t, 0, a.calls.Load())
	require.Equal(t, gate.admitted.Load(), gate.released.Load())

	err = g.CheckDailyCap(t.Context())
	require.Error(t, err)
	require.NotErrorIs(t, err, llm.ErrDailyCap)
	var un *llm.ErrUnavailable
	require.ErrorAs(t, err, &un)
	require.True(t, un.Outage)
}

// AC11: Max = 0 (kể cả biến phụ còn dương): không đụng kho đếm, hành vi như cũ.
func TestDailyCapOff(t *testing.T) {
	t.Parallel()
	for _, l := range []llm.CapLimits{{}, {StudentMax: 1200, StaffReserve: 150}} {
		a := &stub{name: "A"}
		dc := &downCap{}
		g, _ := capGW(t, l, dc, a)
		ctx := llm.WithCallGroup(t.Context(), llm.GroupStudent)
		_, err := g.Chat(ctx, chatReq())
		require.NoError(t, err)
		_, err = g.Embed(ctx, embedN(3))
		require.NoError(t, err)
		require.NoError(t, g.CheckDailyCap(ctx))
		require.NoError(t, g.ChargeCall(ctx))
		u, err := g.DailyCapUsage(ctx, time.Now())
		require.NoError(t, err)
		require.Zero(t, u.Limit)
		require.EqualValues(t, 0, dc.calls.Load(), "0 lần gọi kho đếm")
		require.EqualValues(t, 2, a.calls.Load())
	}
}

func TestDailyCapUsage(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	g, _ := capGW(t, llm.CapLimits{Max: 3}, llm.NewMemCallCap(), &stub{name: "A"})
	for range 3 {
		require.NoError(t, g.ChargeCall(ctx))
	}
	require.ErrorIs(t, g.ChargeCall(ctx), llm.ErrDailyCap)
	u, err := g.DailyCapUsage(ctx, time.Date(2237, 12, 14, 3, 0, 0, 0, time.UTC))
	require.NoError(t, err)
	require.Equal(t, llm.CapUsage{Day: "22371214", Used: 3, Limit: 3}, u)
}
