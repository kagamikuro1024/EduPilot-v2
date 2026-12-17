package ingest_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/jobs"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/testutil"
)

func TestThreadAnswerStream(t *testing.T) {
	t.Parallel()
	for in, want := range map[string]string{"": ingest.StreamThreadAI, "thread_ai": ingest.StreamThreadAI, " ingest ": ingest.StreamName, "ingest": "ep:ingest"} {
		got, err := ingest.ThreadAnswerStream(in)
		require.NoError(t, err, in)
		require.Equal(t, want, got, in)
	}
	for _, bad := range []string{"ep:thread_ai", "INGEST", "both"} {
		_, err := ingest.ThreadAnswerStream(bad)
		require.Error(t, err, bad)
	}
	require.Equal(t, "ep:thread_ai", ingest.StreamThreadAI)
	require.Equal(t, 2, ingest.ThreadAIWorkers)
}

type qfx struct {
	rdb    *appredis.Client
	pool   *pgxpool.Pool
	stream string
	group  string
}

// newQfx: hàng và nhóm riêng của test (tên ngẫu nhiên), nhóm đọc từ cuối: không nuốt tin của test khác trên Redis dùng chung.
func newQfx(t *testing.T) *qfx {
	t.Helper()
	testutil.RequireContainers(t)
	ctx := t.Context()
	pool, err := pgxpool.New(ctx, testutil.MigratedPostgresURL(t))
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	rdb, err := appredis.New(ctx, testutil.RedisURL(t))
	require.NoError(t, err)
	t.Cleanup(func() { _ = rdb.Close() })
	f := &qfx{rdb: rdb, pool: pool, stream: "ep:test_thread_ai:" + uuid.NewString(), group: "g-" + uuid.NewString()[:8]}
	require.NoError(t, rdb.XGroupCreateMkStream(ctx, f.stream, f.group, "$").Err())
	t.Cleanup(func() { _ = rdb.Del(context.Background(), f.stream).Err() })
	return f
}

func (f *qfx) queue(workers int, reclaim time.Duration, extra map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error) *ingest.Queue {
	return &ingest.Queue{Redis: f.rdb, Consumer: "t-" + uuid.NewString()[:6], Log: slog.New(slog.NewJSONHandler(io.Discard, nil)), Group: f.group,
		Stream: f.stream, Workers: workers, Reclaim: reclaim, Extra: extra}
}

func (f *qfx) run(t *testing.T, q *ingest.Queue) {
	t.Helper()
	ctx, stop := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() { defer close(done); _ = q.Run(ctx) }()
	t.Cleanup(func() { stop(); <-done })
}

// TestThreadAIQueueRunsTwoJobsInParallel: hàng riêng có đúng 2 consumer, không cần *Processor (không nạp tài liệu), và hai việc chạy cùng lúc.
func TestThreadAIQueueRunsTwoJobsInParallel(t *testing.T) {
	t.Parallel()
	f := newQfx(t)
	var running, peak atomic.Int32
	release := make(chan struct{})
	h := func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error {
		n := running.Add(1)
		for {
			p := peak.Load()
			if n <= p || peak.CompareAndSwap(p, n) {
				break
			}
		}
		<-release
		running.Add(-1)
		return nil
	}
	q := f.queue(ingest.ThreadAIWorkers, time.Minute, map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error{"t.parallel": h})
	f.run(t, q)
	for range 3 {
		require.NoError(t, ingest.EnqueueTo(t.Context(), f.rdb, f.stream, uuid.New(), uuid.New(), "t.parallel", uuid.New()))
	}
	require.Eventually(t, func() bool { return running.Load() == 2 }, 10*time.Second, 20*time.Millisecond, "đúng 2 việc chạy cùng lúc")
	time.Sleep(300 * time.Millisecond)
	require.EqualValues(t, 2, peak.Load(), "không quá 2 consumer")
	close(release)
	require.Eventually(t, func() bool {
		und, fl, err := ingest.StreamBacklog(t.Context(), f.rdb, f.stream, f.group)
		return err == nil && und == 0 && fl == 0
	}, 10*time.Second, 50*time.Millisecond, "ACK hết sau khi xong")
}

// TestThreadAIQueueNotBlockedByLongIngestJob: TLR-14. Hàng ingest có một việc dài treo (1 worker) mà hàng thread_ai vẫn xử lý việc mới ngay.
func TestThreadAIQueueNotBlockedByLongIngestJob(t *testing.T) {
	t.Parallel()
	ing := newQfx(t)
	ai := newQfx(t)
	block := make(chan struct{})
	started := make(chan struct{})
	var once atomic.Bool
	ing.run(t, ing.queue(1, time.Minute, map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error{"t.pdf": func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error {
		if once.CompareAndSwap(false, true) {
			close(started)
		}
		<-block
		return nil
	}}))
	t.Cleanup(func() { close(block) })
	var done atomic.Int32
	ai.run(t, ai.queue(ingest.ThreadAIWorkers, time.Minute, map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error{"t.ask": func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error {
		done.Add(1)
		return nil
	}}))
	require.NoError(t, ingest.EnqueueTo(t.Context(), ing.rdb, ing.stream, uuid.New(), uuid.New(), "t.pdf", uuid.New()))
	<-started
	start := time.Now()
	require.NoError(t, ingest.EnqueueTo(t.Context(), ai.rdb, ai.stream, uuid.New(), uuid.New(), "t.ask", uuid.New()))
	require.Eventually(t, func() bool { return done.Load() == 1 }, 5*time.Second, 20*time.Millisecond)
	require.Less(t, time.Since(start), 5*time.Second)
}

// TestThreadAIQueueRedeliversFailedJob: lỗi hạ tầng giữ tin (không ACK) và hàng giao lại sau Reclaim; tin không có P vẫn được xử lý.
func TestThreadAIQueueRedeliversFailedJob(t *testing.T) {
	t.Parallel()
	f := newQfx(t)
	var calls atomic.Int32
	f.run(t, f.queue(ingest.ThreadAIWorkers, 100*time.Millisecond, map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error{"t.flaky": func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error {
		if calls.Add(1) == 1 {
			return io.ErrUnexpectedEOF
		}
		return nil
	}}))
	require.NoError(t, ingest.EnqueueTo(t.Context(), f.rdb, f.stream, uuid.New(), uuid.New(), "t.flaky", uuid.New()))
	require.Eventually(t, func() bool {
		und, fl, _ := ingest.StreamBacklog(t.Context(), f.rdb, f.stream, f.group)
		return calls.Load() >= 2 && und == 0 && fl == 0
	}, 10*time.Second, 50*time.Millisecond)
}

// TestThreadAIQueueIngestKindWithoutProcessorIsDropped: việc nạp tài liệu lạc vào hàng thread_ai (không có Processor) không làm consumer panic và bị ACK bỏ.
func TestThreadAIQueueIngestKindWithoutProcessorIsDropped(t *testing.T) {
	t.Parallel()
	f := newQfx(t)
	f.run(t, f.queue(ingest.ThreadAIWorkers, time.Minute, nil))
	require.NoError(t, ingest.EnqueueTo(t.Context(), f.rdb, f.stream, uuid.New(), uuid.New(), ingest.KindIngest, uuid.New()))
	require.Eventually(t, func() bool {
		und, fl, _ := ingest.StreamBacklog(t.Context(), f.rdb, f.stream, f.group)
		return und == 0 && fl == 0
	}, 10*time.Second, 50*time.Millisecond)
}

// TestStreamBacklog: chưa giao / đang bay / xong; cùng với outbox chưa chuyển thì mới "rỗng" (SRS 5.14 bước 3).
func TestStreamBacklogAndOutbox(t *testing.T) {
	t.Parallel()
	f := newQfx(t)
	ctx := t.Context()
	und, fl, err := ingest.StreamBacklog(ctx, f.rdb, "ep:test_none:"+uuid.NewString(), f.group)
	require.NoError(t, err)
	require.Zero(t, und+fl, "Stream chưa có = rỗng")

	for range 3 {
		require.NoError(t, ingest.EnqueueTo(ctx, f.rdb, f.stream, uuid.New(), uuid.New(), "t.x", uuid.New()))
	}
	und, fl, err = ingest.StreamBacklog(ctx, f.rdb, f.stream, f.group)
	require.NoError(t, err)
	require.EqualValues(t, []int64{3, 0}, []int64{und, fl})

	res, err := f.rdb.XReadGroup(ctx, &goredis.XReadGroupArgs{Group: f.group, Consumer: "c", Streams: []string{f.stream, ">"}, Count: 2}).Result()
	require.NoError(t, err)
	und, fl, _ = ingest.StreamBacklog(ctx, f.rdb, f.stream, f.group)
	require.EqualValues(t, []int64{1, 2}, []int64{und, fl}, "đang bay không được coi là rỗng")
	for _, m := range res[0].Messages {
		require.NoError(t, f.rdb.XAck(ctx, f.stream, f.group, m.ID).Err())
	}

	// outbox: chỉ dòng job.enqueue chưa chuyển, chưa chết, đúng loại việc
	ins := func(topic, kind string, dispatched, dead bool) {
		p, _ := json.Marshal(map[string]any{"job_id": uuid.New(), "kind": kind, "payload": map[string]any{}})
		_, err := f.pool.Exec(ctx, `insert into outbox (topic, payload, dispatched_at, dead_at) values ($1, $2, case when $3 then now() end, case when $4 then now() end)`, topic, p, dispatched, dead)
		require.NoError(t, err)
	}
	before, err := ingest.CheckThreadAIBacklog(ctx, f.pool, f.rdb, f.stream, f.group, "t.ask-kind")
	require.NoError(t, err)
	ins(jobs.TopicEnqueue, "t.ask-kind", false, false)
	ins(jobs.TopicEnqueue, "t.ask-kind", true, false)
	ins(jobs.TopicEnqueue, "t.ask-kind", false, true)
	ins(jobs.TopicEnqueue, "t.other-kind", false, false)
	ins("other.topic", "t.ask-kind", false, false)
	b, err := ingest.CheckThreadAIBacklog(ctx, f.pool, f.rdb, f.stream, f.group, "t.ask-kind")
	require.NoError(t, err)
	require.Equal(t, before.Outbox+1, b.Outbox)
	require.EqualValues(t, 1, b.Undelivered)
	require.False(t, b.Drained())
	require.True(t, ingest.ThreadAIBacklog{}.Drained())
	require.False(t, ingest.ThreadAIBacklog{InFlight: 1}.Drained())
}
