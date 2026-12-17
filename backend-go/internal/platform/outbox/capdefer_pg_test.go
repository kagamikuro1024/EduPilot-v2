package outbox_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/platform/outbox"
	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/testutil"
)

// Hoãn do hết lượt AI trong ngày (US-TH-09 AC9, S04) ở consumer outbox: Postgres + Redis thật, bỏ qua với -short.

// Handler tự dời dòng (Defer) rồi trả ErrRescheduled: không tính lỗi, không tăng attempts, không dispatched/dead-letter, tin Stream được XACK + XDEL;
// relay không xếp lại trước giờ hẹn; tới giờ thì chạy lại và mốc hoãn đầu đi theo tin.
func TestDailyCapDeferOutboxRescheduledIsNotFailure(t *testing.T) {
	testutil.RequireContainers(t)
	t.Parallel()
	e := newEnv(t)
	var mu sync.Mutex
	var seen []time.Time // DeferSince của từng lần chạy
	reg := outbox.NewRegistry()
	reg.Register("test.cap", func(ctx context.Context, m outbox.Message) error {
		mu.Lock()
		seen = append(seen, m.DeferSince)
		n := len(seen)
		mu.Unlock()
		if n == 1 {
			since := time.Now().Add(-time.Hour).Truncate(time.Second)
			require.NoError(t, outbox.Defer(ctx, e.pool, m.ID, time.Now().Add(time.Hour), since))
			return outbox.ErrRescheduled
		}
		return nil
	})
	id := e.insert("test.cap", `{"a":1}`)
	e.start(outbox.NewRelay(e.deps("")), outbox.NewConsumer(e.deps(""), reg))

	require.Eventually(t, func() bool { mu.Lock(); defer mu.Unlock(); return len(seen) == 1 }, wait, beat)
	require.Eventually(t, func() bool { return e.pending() == 0 && e.xlen(e.names.Dispatch) == 0 }, wait, beat, "tin gốc XACK + XDEL sau commit")
	row, err := e.q.GetOutbox(e.ctx, id)
	require.NoError(t, err)
	require.Nil(t, row.DispatchedAt)
	require.Nil(t, row.DeadAt)
	require.Nil(t, row.EnqueuedAt, "bỏ dấu đã đưa vào hàng")
	require.EqualValues(t, 0, row.Attempts)
	require.True(t, row.NextAttemptAt.After(time.Now().Add(30*time.Minute)))
	first := outbox.CapSince(row.LastError)
	require.False(t, first.IsZero())

	time.Sleep(10 * beat)
	mu.Lock()
	require.Len(t, seen, 1, "không chạy sớm")
	mu.Unlock()

	_, err = e.pool.Exec(e.ctx, `update outbox set next_attempt_at = now() where id = $1`, id)
	require.NoError(t, err)
	row = e.waitDispatched(id)
	require.EqualValues(t, 0, row.Attempts)
	mu.Lock()
	defer mu.Unlock()
	require.Len(t, seen, 2)
	require.True(t, first.Equal(seen[1]), "mốc hoãn đầu đi theo tin: %v ≠ %v", first, seen[1])
}

func TestDailyCapRetryKeepsFirstDeferral(t *testing.T) {
	testutil.RequireContainers(t)
	e := newEnv(t)
	first := time.Now().UTC().Add(-48 * time.Hour).Truncate(time.Second)
	id := e.insert("test.interrupted", `{}`)
	require.NoError(t, outbox.Defer(e.ctx, e.pool, id, time.Now().Add(-time.Minute), first))
	reg := outbox.NewRegistry()
	seen := make(chan time.Time, 1)
	reg.Register("test.interrupted", func(_ context.Context, m outbox.Message) error {
		if m.Attempts == 0 {
			return context.DeadlineExceeded
		}
		seen <- m.DeferSince
		return nil
	})
	e.start(outbox.NewRelay(e.deps("")), outbox.NewConsumer(e.deps(""), reg))
	row := e.waitDispatched(id)
	require.EqualValues(t, 1, row.Attempts)
	require.True(t, first.Equal(<-seen))
}

// Tin Stream cũ của dòng đã dời (consumer chết giữa commit và XACK) giao lại TRƯỚC giờ hẹn: không chạy handler, không đánh dấu dispatched, chỉ XACK.
func TestDailyCapDeferStaleRedeliveryIsSkipped(t *testing.T) {
	testutil.RequireContainers(t)
	t.Parallel()
	e := newEnv(t)
	calls := newCounter()
	reg := outbox.NewRegistry()
	reg.Register("test.cap", func(_ context.Context, m outbox.Message) error { calls.hit(m.ID); return nil })
	id := e.insert("test.cap", `{"a":1}`)
	require.NoError(t, outbox.Defer(e.ctx, e.pool, id, time.Now().Add(time.Hour), time.Now()))
	require.NoError(t, e.rdb.XAdd(e.ctx, &goredis.XAddArgs{Stream: e.names.Dispatch, Values: []any{"outbox_id", id.String(), "topic", "test.cap"}}).Err())
	e.start(outbox.NewConsumer(e.deps(""), reg))

	require.Eventually(t, func() bool { return e.pending() == 0 && e.xlen(e.names.Dispatch) == 0 }, wait, beat, "tin cũ được XACK + XDEL")
	require.Zero(t, calls.get(id))
	row, err := e.q.GetOutbox(e.ctx, id)
	require.NoError(t, err)
	require.Nil(t, row.DispatchedAt)
}

func (e *env) waitDispatched(id uuid.UUID) store.Outbox {
	e.t.Helper()
	var row store.Outbox
	require.Eventually(e.t, func() bool {
		var err error
		row, err = e.q.GetOutbox(e.ctx, id)
		return err == nil && row.DispatchedAt != nil
	}, wait, beat, "dòng phải dispatched sau giờ hẹn")
	return row
}
