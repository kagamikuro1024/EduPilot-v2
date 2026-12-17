package main

import (
	"context"
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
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
