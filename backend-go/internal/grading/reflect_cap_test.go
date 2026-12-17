package grading_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/httpapi/sse"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/testutil"
)

// T0C-03 (hàng `ep:grading.reflect`): hết lượt AI → ZADD `ep:defer:reflect` TRƯỚC khi XACK; không dead-letter, không tính lần thử, không FAILED;
// tới hạn thì Release đưa về Stream gốc kèm mốc hoãn đầu. Postgres + Redis thật, bỏ qua với -short.
func TestDailyCapDeferReflectZAddThenAck(t *testing.T) {
	g := newGradeEnv(t, nil)
	g.tenReviewed("x")
	opt, err := goredis.ParseURL(testutil.RedisURL(t))
	require.NoError(t, err)
	rdb := goredis.NewClient(opt)
	t.Cleanup(func() { _ = rdb.Close() })

	var calls atomic.Int32
	capped := llmFunc(func(context.Context, llm.Request, json.RawMessage) (json.RawMessage, error) {
		calls.Add(1)
		return nil, &llm.DailyCapError{ResetAt: time.Now().Add(3 * time.Hour)}
	})
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	stream := "ep:test:reflect:" + uuid.NewString()
	set := jobs.DeferSet{Redis: rdb, Key: "ep:test:defer:reflect:" + uuid.NewString(), Stream: stream, MaxLen: 100}
	runner := jobs.NewRunner(g.pool, sse.NewPublisher(rdb, 100, time.Hour), clock.Real{}, log)
	q := &grading.ReflectQueue{
		R:      &grading.Reflector{Pool: g.pool, Flags: guidanceFlagsOn(g, true), Cfg: grading.DefaultGuidanceConfig(), LLM: capped},
		Runner: runner, Redis: rdb, Consumer: "c1", Log: log, Group: "g-" + uuid.NewString()[:6], Stream: stream, Defer: &set, Retry: time.Millisecond,
	}
	job, err := jobs.NewService(g.pool).Enqueue(t.Context(), g.teacher, grading.KindReflect, grading.ReflectPayload{CourseID: g.course, AssignmentID: g.asg})
	require.NoError(t, err)
	payload, _ := json.Marshal(grading.ReflectPayload{CourseID: g.course, AssignmentID: g.asg})
	require.NoError(t, rdb.XAdd(t.Context(), &goredis.XAddArgs{Stream: stream, Values: map[string]any{"job_id": job.ID.String(), "owner": g.teacher.String(), "payload": string(payload)}}).Err())
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go func() { _ = q.Run(ctx) }()

	require.Eventually(t, func() bool {
		p, err := set.Pending(t.Context(), "job_id")
		_, ok := p[job.ID.String()]
		return err == nil && ok
	}, 20*time.Second, 50*time.Millisecond, "việc vào tập hoãn")
	require.Eventually(t, func() bool {
		pend, err := rdb.XPending(t.Context(), stream, q.Group).Result()
		return err == nil && pend.Count == 0
	}, 10*time.Second, 50*time.Millisecond, "đã XACK sau ZADD")
	require.EqualValues(t, 1, calls.Load(), "không thử lại 3 lần: hết lượt thì dừng")
	var st string
	g.one(&st, `select status::text from jobs where id = $1`, job.ID)
	require.NotEqual(t, "FAILED", st)

	n, err := set.Release(t.Context(), time.Now(), 10)
	require.NoError(t, err)
	require.Zero(t, n, "chưa tới hạn thì không chạy sớm")
	n, err = set.Release(t.Context(), time.Now().Add(4*time.Hour), 10)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	msgs, err := rdb.XRange(t.Context(), stream, "-", "+").Result()
	require.NoError(t, err)
	require.False(t, jobs.SinceOf(msgs[len(msgs)-1]).IsZero(), "mốc hoãn đầu đi theo tin")
}
