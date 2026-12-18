package agent

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
)

// laneEmbedder ghi làn của lời gọi nhúng.
type laneEmbedder struct {
	llm.Client
	lane *llm.Lane
}

func (s *laneEmbedder) Embed(_ context.Context, r llm.EmbedRequest) ([][]float32, error) {
	s.lane = r.Lane
	return [][]float32{make([]float32, llm.EmbedDims)}, nil
}

// Review #211, mục 4: worker Threads truyền làn NEAR_REALTIME, chat riêng giữ INTERACTIVE.
func TestEmbedderAndRewriterTakeLane(t *testing.T) {
	t.Parallel()
	gw := &laneEmbedder{}
	_, err := NewEmbedderLane(gw, nil, llm.LaneNearRealtime)(t.Context(), "TCP là gì")
	require.NoError(t, err)
	require.NotNil(t, gw.lane)
	require.Equal(t, llm.LaneNearRealtime, *gw.lane)
	_, err = NewEmbedder(gw, nil)(t.Context(), "TCP là gì")
	require.NoError(t, err)
	require.Equal(t, llm.LaneInteractive, *gw.lane, "chat riêng: làn INTERACTIVE như cũ")

	st := &structStub{out: `{"query_vi":"giao thức TCP","query_en":"TCP protocol"}`}
	lane := llm.LaneNearRealtime
	_, err = NewRewriterLane(st, &lane)(t.Context(), "TCP là gì", "")
	require.NoError(t, err)
	require.NotNil(t, st.req.Lane)
	require.Equal(t, llm.LaneNearRealtime, *st.req.Lane)
	_, err = NewRewriter(st)(t.Context(), "TCP là gì", "")
	require.NoError(t, err)
	require.Nil(t, st.req.Lane, "chat riêng: làn mặc định của tác vụ")
}
