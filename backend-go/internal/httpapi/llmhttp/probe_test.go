package llmhttp

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/llmrt"
	"github.com/edupilot/backend-go/internal/llm/provider"
	"github.com/edupilot/backend-go/internal/platform/clock"
)

// slowChat trả lời sau d (tôn trọng ctx).
type slowChat struct{ d time.Duration }

func (s slowChat) Chat(ctx context.Context, _ provider.ChatOpts) (provider.Result, error) {
	select {
	case <-time.After(s.d):
		return provider.Result{Text: "ok"}, nil
	case <-ctx.Done():
		return provider.Result{}, ctx.Err()
	}
}
func (slowChat) Stream(context.Context, provider.ChatOpts) (<-chan provider.Delta, error) {
	return nil, nil
}
func (slowChat) Embed(context.Context, provider.EmbedOpts) ([][]float32, int, error) {
	return nil, 0, nil
}

// P-11-108: hạn của một lần Test là probeTimeout (30 s), KHÔNG bị cắt sớm bởi REQUEST_TIMEOUT (cũng 30 s, đã chạy từ trước lúc probe bắt đầu):
// nếu thừa kế hạn của request thì nhà cung cấp chậm 29 s vẫn bị báo TIMEOUT / 504.
func TestProbeNotCutByRequestDeadline(t *testing.T) {
	t.Parallel()
	reg := llm.NewRegistry(nil, llm.EnvConfig{}, func(llm.ProviderSpec) (provider.Provider, error) { return slowChat{d: 300 * time.Millisecond}, nil }, nil)
	a := &Admin{RT: &llmrt.Runtime{Registry: reg, Gateway: llm.New(llm.Options{Registry: reg, NoMask: true})}, Clock: clock.Real{}}
	reqCtx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond) // hạn của request ngắn hơn lúc nhà cung cấp trả lời
	defer cancel()
	out := a.probe(reqCtx, "openai_compatible", nil, "k", candidate{model: "m", kind: "chat"})
	if !out.OK {
		t.Fatalf("probe bị cắt theo hạn của request: %+v", out)
	}
}

// countChat đếm lời gọi tới nhà cung cấp.
type countChat struct{ n *atomic.Int64 }

func (c countChat) Chat(context.Context, provider.ChatOpts) (provider.Result, error) {
	c.n.Add(1)
	return provider.Result{Text: "ok"}, nil
}
func (countChat) Stream(context.Context, provider.ChatOpts) (<-chan provider.Delta, error) {
	return nil, nil
}
func (c countChat) Embed(_ context.Context, o provider.EmbedOpts) ([][]float32, int, error) {
	c.n.Add(1)
	out := make([][]float32, len(o.Inputs))
	for i := range out {
		out[i] = make([]float32, llm.EmbedDims)
	}
	return out, 0, nil
}

// US-TH-09 S01: probe sinh chữ/nhúng là một lần thực gửi, tính vào nhóm giảng viên/quản trị (dùng được tới Max, qua phần giữ); hết trần thì không gửi.
func TestDailyCapProbe(t *testing.T) {
	t.Parallel()
	var n atomic.Int64
	reg := llm.NewRegistry(nil, llm.EnvConfig{}, func(llm.ProviderSpec) (provider.Provider, error) { return countChat{&n}, nil }, nil)
	gw := llm.New(llm.Options{Registry: reg, NoMask: true, DailyCap: llm.CapLimits{Max: 2, StaffReserve: 2}, CallCap: llm.NewMemCallCap()})
	a := &Admin{RT: &llmrt.Runtime{Registry: reg, Gateway: gw}, Clock: clock.Real{}}

	require.True(t, a.probe(t.Context(), "openai_compatible", nil, "k", candidate{model: "m", kind: "chat"}).OK, "Staff dùng được cả phần giữ")
	require.True(t, a.probe(t.Context(), "openai_compatible", nil, "k", candidate{model: "m", kind: "embedding"}).OK)
	require.EqualValues(t, 2, n.Load())
	for _, kind := range []string{"chat", "embedding"} {
		out := a.probe(t.Context(), "openai_compatible", nil, "k", candidate{model: "m", kind: kind})
		require.False(t, out.OK)
		require.ErrorIs(t, out.Err, llm.ErrDailyCap)
	}
	require.EqualValues(t, 2, n.Load(), "hết trần: 0 lần gửi")
}
