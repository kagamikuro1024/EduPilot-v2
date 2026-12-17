package jobs

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/testutil"
)

// Test cần Postgres + Redis thật (bỏ qua với -short): hoãn việc nền do hết lượt AI, hàng `jobs` + `outbox` (SRS đợt 0 §3.6, S04, AC9).

// redelivered dựng lại tin như consumer giao lần sau: mốc hoãn đầu lấy từ dấu ở `last_error`.
func (e env) redelivered(t *testing.T, jobID uuid.UUID) outbox.Message {
	t.Helper()
	m := e.message(t, jobID)
	row, err := store.New(e.pool).GetOutbox(t.Context(), m.ID)
	require.NoError(t, err)
	m.Attempts, m.DeferSince = int(row.Attempts), outbox.CapSince(row.LastError)
	return m
}

func (e env) outboxRow(t *testing.T, id uuid.UUID) store.Outbox {
	t.Helper()
	row, err := store.New(e.pool).GetOutbox(t.Context(), id)
	require.NoError(t, err)
	return row
}

func TestDailyCapDeferJobAndOutboxMoveTogether(t *testing.T) {
	testutil.RequireContainers(t)
	e := newEnv(t)
	r := e.runner(nil)
	reset := time.Now().Add(6 * time.Hour).Truncate(time.Second)
	calls := 0
	r.Register("test.cap", func(context.Context, JobCtx) (any, error) {
		calls++
		return nil, &llm.DailyCapError{ResetAt: reset}
	})
	j, err := e.svc.Enqueue(t.Context(), uuid.New(), "test.cap", map[string]any{})
	require.NoError(t, err)
	m := e.message(t, j.ID)
	// Relay đã đưa dòng vào hàng.
	_, err = e.pool.Exec(t.Context(), `update outbox set enqueued_at = now() where id = $1`, m.ID)
	require.NoError(t, err)

	require.ErrorIs(t, r.HandleMessage(t.Context(), m), outbox.ErrRescheduled)

	got := e.job(t, j.ID)
	require.Equal(t, store.JobStatusQUEUED, got.Status, "việc về QUEUED, không FAILED")
	require.Nil(t, got.FinishedAt)
	row := e.outboxRow(t, m.ID)
	require.Nil(t, row.EnqueuedAt, "bỏ dấu đã đưa vào hàng để relay xếp lại đúng giờ")
	require.Nil(t, row.DispatchedAt)
	require.Nil(t, row.DeadAt)
	require.EqualValues(t, 0, row.Attempts, "không tính lần thử")
	require.False(t, row.NextAttemptAt.Before(reset), "không chạy trước 00:00")
	require.True(t, row.NextAttemptAt.Before(reset.Add(DeferSpread)), "rải trong 30 phút đầu")
	since := outbox.CapSince(row.LastError)
	require.False(t, since.IsZero())
	require.Equal(t, 1, calls, "hàm của việc chỉ chạy một lần")
}

func TestDailyCapDeferKeepsFirstMarkAcrossRedelivery(t *testing.T) {
	testutil.RequireContainers(t)
	e := newEnv(t)
	r := e.runner(nil)
	reset := time.Now().Add(time.Hour)
	r.Register("test.cap", func(context.Context, JobCtx) (any, error) { return nil, &llm.DailyCapError{ResetAt: reset} })
	j, err := e.svc.Enqueue(t.Context(), uuid.New(), "test.cap", map[string]any{})
	require.NoError(t, err)
	require.ErrorIs(t, r.HandleMessage(t.Context(), e.message(t, j.ID)), outbox.ErrRescheduled)
	first := outbox.CapSince(e.outboxRow(t, e.message(t, j.ID).ID).LastError)

	time.Sleep(1100 * time.Millisecond)
	require.ErrorIs(t, r.HandleMessage(t.Context(), e.redelivered(t, j.ID)), outbox.ErrRescheduled, "hôm sau vẫn hết thì hoãn tiếp")
	second := outbox.CapSince(e.outboxRow(t, e.message(t, j.ID).ID).LastError)
	require.True(t, first.Equal(second), "mốc hoãn đầu giữ nguyên: %v ≠ %v", first, second)
	require.EqualValues(t, 0, e.outboxRow(t, e.message(t, j.ID).ID).Attempts)
}

func TestDailyCapDeferThirdDayBecomesFailure(t *testing.T) {
	testutil.RequireContainers(t)
	e := newEnv(t)
	r := e.runner(nil)
	r.Register("test.cap", func(context.Context, JobCtx) (any, error) { return nil, llm.ErrDailyCap })
	j, err := e.svc.Enqueue(t.Context(), uuid.New(), "test.cap", map[string]any{})
	require.NoError(t, err)
	m := e.message(t, j.ID)

	m.DeferSince = time.Now().Add(-DeferMaxAge + time.Hour)
	require.ErrorIs(t, r.HandleMessage(t.Context(), m), outbox.ErrRescheduled, "chưa quá 3 ngày")

	m.DeferSince = time.Now().Add(-DeferMaxAge - time.Hour)
	require.NoError(t, r.HandleMessage(t.Context(), m), "quá 3 ngày: xử lý như lỗi thường")
	got := e.job(t, j.ID)
	require.Equal(t, store.JobStatusFAILED, got.Status)
	require.Contains(t, string(got.Error), CodeDailyLimit)
}

func TestDailyCapDeferNonCapErrorIsStillFailure(t *testing.T) {
	testutil.RequireContainers(t)
	e := newEnv(t)
	r := e.runner(nil)
	r.Register("test.boom", func(context.Context, JobCtx) (any, error) { return nil, errors.New("hỏng thật") })
	j, err := e.svc.Enqueue(t.Context(), uuid.New(), "test.boom", map[string]any{})
	require.NoError(t, err)
	require.NoError(t, r.HandleMessage(t.Context(), e.message(t, j.ID)))
	require.Equal(t, store.JobStatusFAILED, e.job(t, j.ID).Status)
}

func TestDailyCapDeferSetOrderAndRelease(t *testing.T) {
	testutil.RequireContainers(t)
	e := newEnv(t)
	stream := "ep:test:defer:" + uuid.NewString()
	set := DeferSet{Redis: e.rdb, Key: "ep:test:deferset:" + uuid.NewString(), Stream: stream, MaxLen: 100}
	ctx := t.Context()
	now := time.Now()
	msg := goredis.XMessage{ID: "1-0", Values: map[string]any{"job_id": "j1", "id": "doc1", "kind": "document.ingest"}}

	require.NoError(t, set.Add(ctx, msg, now.Add(time.Hour), now))
	pending, err := set.Pending(ctx, "id")
	require.NoError(t, err)
	require.Contains(t, pending, "doc1")

	n, err := set.Release(ctx, now, 10)
	require.NoError(t, err)
	require.Zero(t, n, "chưa tới hạn thì không chạy sớm")
	require.Zero(t, e.rdb.XLen(ctx, stream).Val())

	n, err = set.Release(ctx, now.Add(2*time.Hour), 10)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	msgs, err := e.rdb.XRange(ctx, stream, "-", "+").Result()
	require.NoError(t, err)
	require.Len(t, msgs, 1)
	require.Equal(t, "doc1", msgs[0].Values["id"])
	require.Equal(t, now.Unix(), SinceOf(msgs[0]).Unix(), "mốc hoãn đầu đi theo tin về hàng gốc")
	require.Zero(t, e.rdb.ZCard(ctx, set.Key).Val(), "ZREM sau khi XADD")

	// Hoãn lần hai: giữ NGUYÊN mốc đầu.
	later := now.Add(26 * time.Hour)
	require.NoError(t, set.Add(ctx, msgs[0], later.Add(time.Hour), later))
	require.NoError(t, e.rdb.XTrimMaxLen(ctx, stream, 0).Err())
	_, err = set.Release(ctx, later.Add(2*time.Hour), 10)
	require.NoError(t, err)
	again, err := e.rdb.XRange(ctx, stream, "-", "+").Result()
	require.NoError(t, err)
	require.Equal(t, now.Unix(), SinceOf(again[0]).Unix())
}

func TestDailyCapDeferSweeperSingleLeader(t *testing.T) {
	testutil.RequireContainers(t)
	e := newEnv(t)
	stream := "ep:test:defer:" + uuid.NewString()
	set := DeferSet{Redis: e.rdb, Key: "ep:test:deferset:" + uuid.NewString(), Stream: stream, MaxLen: 100}
	now := time.Now()
	require.NoError(t, set.Add(t.Context(), goredis.XMessage{ID: "1-0", Values: map[string]any{"id": "a"}}, now.Add(-time.Minute), now.Add(-time.Hour)))

	a := &DeferSweeper{Sets: []DeferSet{set}, Redis: e.rdb, Name: "w-a", Every: time.Minute}
	b := &DeferSweeper{Sets: []DeferSet{set}, Redis: e.rdb, Name: "w-b", Every: time.Minute}
	_ = e.rdb.Del(t.Context(), DeferLeaderKey).Err()
	na, leaderA, err := a.Once(t.Context())
	require.NoError(t, err)
	nb, leaderB, err := b.Once(t.Context())
	require.NoError(t, err)
	require.True(t, leaderA)
	require.False(t, leaderB, "chỉ một worker dời việc đến giờ")
	require.Equal(t, 1, na)
	require.Zero(t, nb)
	require.EqualValues(t, 1, e.rdb.XLen(t.Context(), stream).Val(), "đúng một bản về hàng gốc")
}
