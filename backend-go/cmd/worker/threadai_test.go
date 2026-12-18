package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/config"
)

type fakeExpirer struct {
	batches []int // số lượt chốt mỗi lần gọi
	err     error
	calls   []int32
}

func (f *fakeExpirer) ExpireAsks(_ context.Context, batch int32) (int, error) {
	f.calls = append(f.calls, batch)
	n := f.batches[len(f.calls)-1]
	if len(f.calls) == len(f.batches) { // lỗi đi cùng lô cuối
		return n, f.err
	}
	return n, nil
}

// Bộ quét hết hạn: lặp từng lô tới khi lô không đầy; backlog 250 lượt thất lạc được chốt trong một lần quét.
func TestExpireAsksDrainsBacklogInBatches(t *testing.T) {
	t.Parallel()
	f := &fakeExpirer{batches: []int{askExpireBatch, askExpireBatch, 50}}
	n, err := expireAsks(t.Context(), f)
	require.NoError(t, err)
	require.EqualValues(t, 250, n)
	require.Equal(t, []int32{askExpireBatch, askExpireBatch, askExpireBatch}, f.calls)

	f = &fakeExpirer{batches: []int{0}}
	n, err = expireAsks(t.Context(), f)
	require.NoError(t, err)
	require.Zero(t, n)
	require.Len(t, f.calls, 1, "không có gì quá hạn: một lần gọi")
}

func TestExpireAsksErrorKeepsCountAndStops(t *testing.T) {
	t.Parallel()
	boom := errors.New("db")
	f := &fakeExpirer{batches: []int{askExpireBatch, 3}, err: boom}
	n, err := expireAsks(t.Context(), f)
	require.ErrorIs(t, err, boom)
	require.EqualValues(t, askExpireBatch+3, n, "đã chốt thì vẫn tính")
	require.Len(t, f.calls, 2, "lỗi thì dừng lô đang dở")
}

func TestExpireAsksStopsOnCancel(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	f := &fakeExpirer{batches: []int{askExpireBatch}}
	_, err := expireAsks(ctx, f)
	require.ErrorIs(t, err, context.Canceled)
	require.Empty(t, f.calls)
}

type laneEmbed struct {
	llm.Client
	lanes []llm.Lane
}

func (f *laneEmbed) Embed(_ context.Context, r llm.EmbedRequest) ([][]float32, error) {
	if r.Lane != nil {
		f.lanes = append(f.lanes, *r.Lane)
	}
	return [][]float32{make([]float32, llm.EmbedDims)}, nil
}

// Đường chung của worker: bật RAG_QUERY_REWRITE thì phải nối cả Rewrite lẫn AuxEmbed (agent.rewriteOn đòi cả hai), và nhúng câu viết lại đi làn NEAR_REALTIME.
func TestSharedPipelineWiresRewriteWithNearRealtimeEmbed(t *testing.T) {
	t.Parallel()
	f := &laneEmbed{}
	sp := sharedPipeline(Deps{Cfg: config.Config{RagQueryRewrite: true, RagRewriteTimeout: time.Second}, LLM: f})
	require.NotNil(t, sp.Rewrite)
	require.NotNil(t, sp.AuxEmbed, "thiếu AuxEmbed: bản viết lại không bao giờ chạy")
	_, err := sp.AuxEmbed(t.Context(), "tcp là gì")
	require.NoError(t, err)
	_, err = sp.An.Embed(t.Context(), "tcp là gì")
	require.NoError(t, err)
	require.Equal(t, []llm.Lane{llm.LaneNearRealtime, llm.LaneNearRealtime}, f.lanes, "không tranh làn INTERACTIVE của chat riêng")

	off := sharedPipeline(Deps{LLM: f})
	require.Nil(t, off.Rewrite)
	require.Nil(t, off.AuxEmbed)
}
