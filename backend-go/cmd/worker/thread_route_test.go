package main

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	"github.com/edupilot/backend-go/internal/testutil"
	"github.com/edupilot/backend-go/internal/thread"
)

type routeFx struct {
	d     Deps
	pool  *pgxpool.Pool
	owner uuid.UUID
}

func newRouteFx(t *testing.T, queueSource string) *routeFx {
	t.Helper()
	testutil.RequireContainers(t)
	d, _ := workerDeps(t)
	d.Cfg.DatabaseURL = testutil.MigratedPostgresURL(t)
	d.Cfg.ThreadAnswerQueue = queueSource
	pool, err := pgxpool.New(t.Context(), d.Cfg.DatabaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	d.DB = pool
	f := &routeFx{d: d, pool: pool}
	require.NoError(t, pool.QueryRow(t.Context(), `insert into users (email, full_name, role) values ($1, 'SV', 'STUDENT') returning id`, uuid.NewString()+"@example.test").Scan(&f.owner))
	return f
}

// relay đưa MỘT dòng outbox `job.enqueue` của việc qua ĐÚNG bảng handler của worker (như relay thật) và trả tin xuất hiện ở từng hàng.
func (f *routeFx) relay(t *testing.T, kind string, payload any) map[string]map[string]any {
	t.Helper()
	ctx := t.Context()
	job, err := jobs.NewService(f.pool).Enqueue(ctx, f.owner, kind, payload)
	require.NoError(t, err)
	var msg outbox.Message
	require.NoError(t, f.pool.QueryRow(ctx, `select id, topic, payload from outbox where topic=$1 and payload->>'job_id'=$2`, jobs.TopicEnqueue, job.ID.String()).Scan(&msg.ID, &msg.Topic, &msg.Payload))
	last := map[string]string{}
	for _, s := range []string{ingest.StreamName, ingest.StreamThreadAI} {
		last[s] = "0-0"
		if r, _ := f.d.Redis.XRevRangeN(ctx, s, "+", "-", 1).Result(); len(r) == 1 {
			last[s] = r[0].ID
		}
	}
	h, ok := newRegistry(f.d).Lookup(jobs.TopicEnqueue)
	require.True(t, ok)
	require.NoError(t, h(ctx, msg))
	got := map[string]map[string]any{}
	for s, id := range last {
		xs, err := f.d.Redis.XRange(ctx, s, "("+id, "+").Result()
		require.NoError(t, err)
		for _, m := range xs {
			if m.Values["job_id"] == job.ID.String() {
				require.Nil(t, got[s], "một việc, một tin mỗi hàng")
				got[s] = m.Values
			}
		}
	}
	return got
}

// SRS 5.12 / 5.14 bước 2: `thread.answer` mới đi ep:thread_ai (mặc định), chỉ về ep:ingest khi THREAD_ANSWER_QUEUE=ingest; quyết định lúc relay xử lý nên cũng áp cho
// dòng outbox đã ghi từ trước khi đổi cấu hình. Không bao giờ vào cả hai hàng.
func TestThreadAnswerRelayFollowsSource(t *testing.T) {
	for src, want := range map[string]string{"": ingest.StreamThreadAI, "thread_ai": ingest.StreamThreadAI, "ingest": ingest.StreamName} {
		t.Run("source="+src, func(t *testing.T) {
			t.Parallel()
			f := newRouteFx(t, src)
			th := uuid.New()
			got := f.relay(t, thread.KindAnswer, map[string]any{"thread_id": th, "course_id": uuid.New()})
			require.Len(t, got, 1, "đúng một hàng nhận")
			require.Equal(t, thread.KindAnswer, got[want]["kind"])
			require.Equal(t, th.String(), got[want]["id"])
		})
	}
}

// `thread.ask_ai` KHÔNG theo công tắc lùi và KHÔNG tắt theo THREAD_ASK_AI_ENABLED: việc đã nhận luôn đi ep:thread_ai, kèm nhóm trần và id = ask_attempt_id.
func TestAskRelayAlwaysThreadAIQueue(t *testing.T) {
	for _, src := range []string{"", "ingest"} {
		for _, g := range []llm.CallGroup{llm.GroupStudent, llm.GroupStaff} {
			t.Run("source="+src+"/"+string(g), func(t *testing.T) {
				t.Parallel()
				f := newRouteFx(t, src)
				f.d.Cfg.ThreadAskAIEnabled = false // đã tắt: việc đã nhận vẫn chạy (S16)
				attempt := uuid.New()
				got := f.relay(t, thread.KindAsk, map[string]any{"post_id": uuid.New(), "course_id": uuid.New(), "ask_attempt_id": attempt, "quota_group": string(g)})
				require.Len(t, got, 1)
				m := got[ingest.StreamThreadAI]
				require.NotNil(t, m, "ask_ai chỉ vào ep:thread_ai")
				require.Equal(t, thread.AskStreamKind(g), m["kind"])
				require.Equal(t, attempt.String(), m["id"])
			})
		}
	}
}

// Lần kiểm rỗng của đường lùi: còn việc `thread.ask_ai` trong outbox, tin chờ hay tin đang chạy thì exit 1; xong hết mới 0. Chỉ việc `thread.ask_ai` tính
// (thread.answer đã đi ep:ingest khi lùi).
func TestThreadAIDrainCheck(t *testing.T) {
	t.Parallel()
	f := newRouteFx(t, "ingest")
	ctx := t.Context()
	stream, group := "ep:test_drain:"+uuid.NewString(), "g"
	require.NoError(t, f.d.Redis.XGroupCreateMkStream(ctx, stream, group, "$").Err())
	t.Cleanup(func() { _ = f.d.Redis.Del(context.Background(), stream).Err() })
	check := func() (int, string) {
		var out strings.Builder
		code := threadAIDrainCheck(ctx, f.pool, f.d.Redis, &out, stream, group)
		return code, out.String()
	}
	// outbox của loại việc khác không tính; mốc đầu là số dòng ask_ai chưa chuyển của các test song song
	_, err := jobs.NewService(f.pool).Enqueue(ctx, f.owner, thread.KindAnswer, map[string]any{"thread_id": uuid.New()})
	require.NoError(t, err)
	job, err := jobs.NewService(f.pool).Enqueue(ctx, f.owner, thread.KindAsk, map[string]any{"post_id": uuid.New(), "ask_attempt_id": uuid.New(), "quota_group": "student"})
	require.NoError(t, err)
	code, out := check()
	require.Equal(t, 1, code, out)
	_, err = f.pool.Exec(ctx, `update outbox set dispatched_at = now() where topic = $1 and payload->>'kind' = $2`, jobs.TopicEnqueue, thread.KindAsk)
	require.NoError(t, err)
	_ = job

	code, out = check()
	require.Zero(t, code, out)
	require.NoError(t, ingest.EnqueueTo(ctx, f.d.Redis, stream, uuid.New(), f.owner, thread.AskStreamKind(llm.GroupStudent), uuid.New()))
	code, out = check()
	require.Equal(t, 1, code, "tin chờ chưa giao: "+out)
	res, err := f.d.Redis.XReadGroup(ctx, &goredis.XReadGroupArgs{Group: group, Consumer: "c", Streams: []string{stream, ">"}, Count: 1}).Result()
	require.NoError(t, err)
	code, out = check()
	require.Equal(t, 1, code, "tin đang chạy chưa ACK: "+out)
	require.NoError(t, f.d.Redis.XAck(ctx, stream, group, res[0].Messages[0].ID).Err())
	code, out = check()
	require.Zero(t, code, out)
}

// TLR-14 / SRS §8 «AI»: đăng câu hỏi → relay (bảng handler thật) → ep:thread_ai → consumer dựng bằng đúng hàm của worker → bài AI, KHÔNG chờ việc nạp tệp đang treo ở ep:ingest.
func TestThreadAnswerNotBlockedByStuckIngest(t *testing.T) {
	t.Parallel()
	f := newRouteFx(t, "")
	d, ctx := f.d, t.Context()
	var teacher, course, author uuid.UUID
	scan := func(dst *uuid.UUID, q string, args ...any) {
		t.Helper()
		require.NoError(t, f.pool.QueryRow(ctx, q, args...).Scan(dst))
	}
	scan(&teacher, `insert into users (email, full_name, role) values ($1, 'GV', 'TEACHER') returning id`, uuid.NewString()+"@example.test")
	scan(&author, `insert into users (email, full_name, role) values ($1, 'SV', 'STUDENT') returning id`, uuid.NewString()+"@example.test")
	id := uuid.New()
	scan(&course, `insert into courses (subject_code, class_code, name, semester, join_code, created_by) values ('INT1006', $1, 'Lớp', '2026-2027-HK1', $2, $3) returning id`, "TQ"+id.String()[:8], "ABCDEFG", teacher)
	var threadID uuid.UUID
	scan(&threadID, `insert into forum_threads (course_id, author_id, title, body) values ($1, $2, 'Hỏi', 'Quy chế thi lại ở Điều 5 nói gì về số lần thi?') returning id`, course, author)

	// hàng ep:ingest: một việc nạp tệp treo, 1 consumer
	stuck, release := make(chan struct{}), make(chan struct{})
	igroup := "t-" + uuid.NewString()
	require.NoError(t, d.Redis.XGroupCreateMkStream(ctx, ingest.StreamName, igroup, "$").Err())
	iq := &ingest.Queue{P: &ingest.Processor{Set: ingest.Settings{Workers: 1, Reclaim: time.Minute}}, Redis: d.Redis, Consumer: "t", Log: d.Log, Group: igroup,
		Extra: map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error{"t.pdf": func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error {
			close(stuck)
			<-release
			return nil
		}}}
	// hàng ep:thread_ai: đúng consumer của worker (2 consumer), nhóm riêng đọc từ cuối để không nuốt tin của test khác
	ts := &thread.Service{Pool: f.pool, Redis: d.Redis, Rag: oneHit{}, LLM: fakeAnswerLLM{}, Embed: func(context.Context, string) ([]float32, error) { return make([]float32, llm.EmbedDims), nil }, Log: d.Log}
	tq := newThreadAIQueue(d, ts)
	require.Equal(t, ingest.StreamThreadAI, tq.Stream)
	require.Equal(t, ingest.ThreadAIWorkers, tq.Workers)
	tq.Group = "t-" + uuid.NewString()
	require.NoError(t, d.Redis.XGroupCreateMkStream(ctx, ingest.StreamThreadAI, tq.Group, "$").Err())
	qctx, stop := context.WithCancel(ctx)
	var wg sync.WaitGroup
	for _, q := range []*ingest.Queue{iq, tq} {
		wg.Add(1)
		go func() { defer wg.Done(); _ = q.Run(qctx) }()
	}
	t.Cleanup(func() { close(release); stop(); wg.Wait() })
	require.NoError(t, ingest.EnqueueTo(ctx, d.Redis, ingest.StreamName, uuid.New(), teacher, "t.pdf", uuid.New()))
	select {
	case <-stuck:
	case <-time.After(15 * time.Second):
		t.Fatal("việc nạp tệp không bắt đầu")
	}

	got := f.relay(t, thread.KindAnswer, map[string]any{"thread_id": threadID, "course_id": course})
	require.NotNil(t, got[ingest.StreamThreadAI], "thread.answer mới vào ep:thread_ai")
	require.Eventually(t, func() bool {
		var n int
		_ = f.pool.QueryRow(ctx, `select count(*) from forum_posts where thread_id=$1 and kind='AI'`, threadID).Scan(&n)
		return n == 1
	}, 5*time.Second, 50*time.Millisecond, "bài AI trong 5 giây dù ep:ingest đang kẹt")
}
