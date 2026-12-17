package thread_test

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/thread"
)

// SRS FEAT-thread-discussion §5.9, §5.10, §5.11, §5.15 (US-TH-03 AC9, US-TH-05 AC17): đếm lại, tự bỏ chọn, chốt lượt khi xoá và thứ tự khoá của đường kiểm duyệt.

func (r *rig) modHuman(a thread.Actor, tid uuid.UUID, parent *uuid.UUID) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_posts (course_id, thread_id, author_id, kind, body, verification_state, parent_id, reply_to_id, created_at)
		values ($1, $2, $3, 'HUMAN', 'Bình luận thử', 'NONE', $4, $4, clock_timestamp()) returning id`, r.course, tid, a.UserID, parent).Scan(&id))
	r.modRecount(tid)
	return id
}

func (r *rig) modAI(tid uuid.UUID, state string) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_posts (course_id, thread_id, kind, body, verification_state, created_at)
		values ($1, $2, 'AI', 'Theo quy chế, được thi lại một lần.', $3::post_verification, clock_timestamp()) returning id`, r.course, tid, state).Scan(&id))
	r.modRecount(tid)
	return id
}

// modRecount đếm lại như đường đăng bài thật (§5.10): bài chèn thẳng bằng SQL không qua đường đó nên số đếm phải được dựng cùng lúc.
func (r *rig) modRecount(tid uuid.UUID) {
	r.t.Helper()
	_, err := r.pool.Exec(r.t.Context(), `update forum_threads t set reply_count = (select count(*) from forum_posts p where p.thread_id=t.id and p.deleted_at is null and p.hidden_at is null and p.verification_state<>'REJECTED') where t.id=$1`, tid)
	require.NoError(r.t, err)
}

func (r *rig) modV(kind string, id uuid.UUID) int32 {
	r.t.Helper()
	tbl := map[string]string{thread.KindThread: "forum_threads", thread.KindPost: "forum_posts"}[kind]
	var v int32
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `select version from `+tbl+` where id=$1`, id).Scan(&v))
	return v
}

func (r *rig) modHide(kind string, id uuid.UUID) error {
	_, err := r.svc.Hide(r.t.Context(), r.teacher, r.course, kind, id, "Vi phạm", r.modV(kind, id))
	return err
}

func (r *rig) modUnhide(kind string, id uuid.UUID) error {
	_, err := r.svc.Unhide(r.t.Context(), r.teacher, r.course, kind, id, r.modV(kind, id))
	return err
}

func (r *rig) modSetBest(tid, post uuid.UUID) {
	r.t.Helper()
	_, err := r.pool.Exec(r.t.Context(), `update forum_threads set best_post_id=$2, best_by=$3, best_at=now(), version=version+1 where id=$1`, tid, post, r.teacher.UserID)
	require.NoError(r.t, err)
}

func (r *rig) modReplyCount(tid uuid.UUID) int {
	return r.count(`select reply_count from forum_threads where id=$1`, tid)
}

// modInvariants: số đếm đúng bằng số bài thấy được và câu hay nhất (nếu có) là một bài đang hiện.
func (r *rig) modInvariants(tid uuid.UUID) {
	r.t.Helper()
	require.Equal(r.t, r.count(`select count(*) from forum_posts where thread_id=$1 and deleted_at is null and hidden_at is null and verification_state<>'REJECTED'`, tid), r.modReplyCount(tid), "reply_count")
	require.Zero(r.t, r.count(`select count(*) from forum_threads t join forum_posts p on p.id=t.best_post_id
		where t.id=$1 and (p.deleted_at is not null or p.hidden_at is not null or p.verification_state='REJECTED')`, tid), "câu hay nhất không còn hiện")
}

// ===== đếm lại (TLR-6) =====

func TestReplyCountRecount(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Hỏi", clean)
	a := r.modHuman(r.other, tid, nil)
	b := r.modHuman(r.sv, tid, &a)
	r.modAI(tid, "PENDING")

	require.NoError(t, r.modHide(thread.KindPost, b))
	require.Equal(t, 2, r.modReplyCount(tid))
	// Ẩn rồi xoá cùng một bài: chỉ trừ một lần (không xuống âm, không lệch).
	require.NoError(t, r.svc.DeletePost(t.Context(), r.sv, r.course, b))
	require.Equal(t, 2, r.modReplyCount(tid))
	r.modInvariants(tid)

	// Ẩn rồi bỏ ẩn đầu nhánh: về đúng số cũ.
	require.NoError(t, r.modHide(thread.KindPost, a))
	require.Equal(t, 1, r.modReplyCount(tid))
	require.NoError(t, r.modUnhide(thread.KindPost, a))
	require.Equal(t, 2, r.modReplyCount(tid))
	r.modInvariants(tid)
}

// ===== tự bỏ chọn (US-TH-03 AC9) =====

func TestModAutoDeselect(t *testing.T) {
	t.Parallel()
	const act = "thread.best.auto_clear"
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Hỏi", clean)
	p := r.modHuman(r.other, tid, nil)
	other := r.modHuman(r.other, tid, nil)

	// Ẩn bài khác không đụng tới câu đang chọn.
	r.modSetBest(tid, p)
	require.NoError(t, r.modHide(thread.KindPost, other))
	require.NotNil(t, r.baBest(tid))

	// Ẩn câu đang chọn: bỏ chọn cùng giao dịch, có nhật ký, tăng version câu hỏi; bỏ ẩn không chọn lại.
	v := r.modV(thread.KindThread, tid)
	require.NoError(t, r.modHide(thread.KindPost, p))
	require.Nil(t, r.baBest(tid))
	require.Greater(t, r.modV(thread.KindThread, tid), v)
	require.Equal(t, 1, r.count(`select count(*) from audit_log where entity='forum_thread' and entity_id=$1 and action=$2`, tid.String(), act))
	require.NoError(t, r.modUnhide(thread.KindPost, p))
	require.Nil(t, r.baBest(tid))

	// Chủ bài xoá câu đang chọn.
	r.modSetBest(tid, p)
	require.NoError(t, r.svc.DeletePost(t.Context(), r.other, r.course, p))
	require.Nil(t, r.baBest(tid))

	// Tự ẩn vì báo cáo.
	q := r.modHuman(r.sv, tid, nil) // người báo cáo (r.reporters) không được là tác giả
	r.modSetBest(tid, q)
	for _, a := range r.reporters(3) {
		require.NoError(t, r.report(a, thread.KindPost, q))
	}
	require.Nil(t, r.baBest(tid))

	// Ẩn câu hỏi giữ nguyên câu được chọn.
	keep := r.modHuman(r.other, tid, nil)
	r.modSetBest(tid, keep)
	require.NoError(t, r.modHide(thread.KindThread, tid))
	require.NotNil(t, r.baBest(tid))
	r.modInvariants(tid)
}

// ===== xoá: chốt lượt @AI (§5.11, T-7) =====

func (r *rig) modAsk(tid uuid.UUID, author thread.Actor, age time.Duration, started bool) uuid.UUID {
	r.t.Helper()
	id := r.modHuman(author, tid, nil)
	var startedAt *time.Time
	if started {
		n := time.Now().Add(-age + time.Minute)
		startedAt = &n
	}
	_, err := r.pool.Exec(r.t.Context(), `update forum_posts set ask_state='PENDING', ask_at=now()-$2::interval, ask_attempt_id=gen_random_uuid(), ai_quota_day='2026-12-17', ai_started_at=$3 where id=$1`,
		id, fmt.Sprintf("%d seconds", int(age.Seconds())), startedAt)
	require.NoError(r.t, err)
	return id
}

func (r *rig) modQuotaKey(uid uuid.UUID) string {
	return "ep:quota:thread_ai:20261217:" + uid.String()
}

func TestModDeleteSettlesAsk(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.other, "Hỏi", clean)
	key := r.modQuotaKey(r.sv.UserID)
	row := func(id uuid.UUID) (state string, started, day bool) {
		require.NoError(t, r.pool.QueryRow(r.t.Context(), `select ask_state::text, ai_started_at is not null, ai_quota_day is not null from forum_posts where id=$1`, id).Scan(&state, &started, &day))
		return
	}
	counter := func() string {
		v, err := r.rdb.Get(r.t.Context(), key).Result()
		require.NoError(t, err)
		return v
	}

	t.Run("quá hạn: chốt SKIPPED, bỏ dấu sinh chữ, hoàn", func(t *testing.T) {
		require.NoError(t, r.rdb.Set(r.t.Context(), key, "3", time.Minute).Err())
		id := r.modAsk(tid, r.sv, 11*time.Minute, true)
		require.NoError(t, r.svc.DeletePost(r.t.Context(), r.sv, r.course, id))
		st, started, day := row(id)
		require.Equal(t, "SKIPPED", st)
		require.False(t, started)
		require.False(t, day)
		require.Equal(t, "2", counter())
	})
	t.Run("còn hiệu lực, chưa sinh chữ: hoàn (E15)", func(t *testing.T) {
		require.NoError(t, r.rdb.Set(r.t.Context(), key, "3", time.Minute).Err())
		id := r.modAsk(tid, r.sv, time.Minute, false)
		require.NoError(t, r.svc.DeletePost(r.t.Context(), r.sv, r.course, id))
		st, _, day := row(id)
		require.Equal(t, "SKIPPED", st)
		require.False(t, day)
		require.Equal(t, "2", counter())
	})
	t.Run("còn hiệu lực, đã sinh chữ: giữ chỗ, không hoàn (T-7)", func(t *testing.T) {
		require.NoError(t, r.rdb.Set(r.t.Context(), key, "3", time.Minute).Err())
		id := r.modAsk(tid, r.sv, 2*time.Minute, true)
		require.NoError(t, r.svc.DeletePost(r.t.Context(), r.sv, r.course, id))
		st, started, day := row(id)
		require.Equal(t, "PENDING", st)
		require.True(t, started)
		require.True(t, day)
		require.Equal(t, "3", counter())
	})
}

func TestModDeleteThreadRefundsFirstAnswerBeforeGeneration(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	key := r.modQuotaKey(r.sv.UserID)
	for _, c := range []struct {
		name    string
		started bool
		want    string
	}{{"chưa sinh chữ: hoàn", false, "2"}, {"đã sinh chữ: không hoàn (T-7)", true, "3"}} {
		t.Run(c.name, func(t *testing.T) {
			tid := r.mustCreate(r.sv, "Hỏi "+c.name, clean)
			_, err := r.pool.Exec(r.t.Context(), `update forum_threads set ai_quota_day='2026-12-17', ai_started_at=case when $2::bool then now() end where id=$1`, tid, c.started)
			require.NoError(t, err)
			require.NoError(t, r.rdb.Set(r.t.Context(), key, "3", time.Minute).Err())
			require.NoError(t, r.svc.DeleteThread(r.t.Context(), r.sv, r.course, tid))
			v, err := r.rdb.Get(r.t.Context(), key).Result()
			require.NoError(t, err)
			require.Equal(t, c.want, v)
		})
	}
}

// ===== thứ tự khoá (TLR-1) =====

func isDeadlock(err error) bool {
	var pg *pgconn.PgError
	return (errors.As(err, &pg) && pg.Code == "40P01") || (err != nil && strings.Contains(err.Error(), "deadlock"))
}

type lockFix struct {
	tid, head, reply, ai, hidden uuid.UUID
}

// Mỗi đường ghi của Staff / chủ bài; lỗi nghiệp vụ (404, 409…) khi hai đường đụng nhau là bình thường, chỉ 40P01 và lỗi 5xx là hỏng.
func (r *rig) lockPaths() map[string]func(f lockFix) error {
	return map[string]func(f lockFix) error{
		"hide-head":     func(f lockFix) error { return r.modHide(thread.KindPost, f.head) },
		"hide-reply":    func(f lockFix) error { return r.modHide(thread.KindPost, f.reply) },
		"hide-thread":   func(f lockFix) error { return r.modHide(thread.KindThread, f.tid) },
		"unhide":        func(f lockFix) error { return r.modUnhide(thread.KindPost, f.hidden) },
		"delete-reply":  func(f lockFix) error { return r.svc.DeletePost(r.t.Context(), r.sv, r.course, f.reply) },
		"delete-thread": func(f lockFix) error { return r.svc.DeleteThread(r.t.Context(), r.sv, r.course, f.tid) },
		"edit-thread": func(f lockFix) error {
			_, err := r.edit(r.sv, f.tid, "Hỏi lại", "Điều 6 quy chế?", r.modV(thread.KindThread, f.tid), false)
			return err
		},
		"edit-post": func(f lockFix) error {
			_, err := r.svc.EditPost(r.t.Context(), r.sv, r.course, f.reply, thread.EditPostIn{Body: "Sửa lại", Version: r.modV(thread.KindPost, f.reply)})
			return err
		},
		"reject-ai": func(f lockFix) error {
			_, err := r.svc.Decide(r.t.Context(), r.teacher, r.course, f.ai, thread.Reject, "", 0)
			return err
		},
		"select-best": func(f lockFix) error { _, err := r.pick(r.teacher, f.tid, f.reply); return err },
		"comment": func(f lockFix) error {
			_, err := r.svc.Comment(r.t.Context(), r.other, r.course, f.tid, thread.CommentIn{Body: "Bình luận mới"})
			return err
		},
		"pin":          func(f lockFix) error { return r.svc.Pin(r.t.Context(), r.teacher, r.course, f.tid, true) },
		"report-reply": func(f lockFix) error { return r.report(r.ta, thread.KindPost, f.reply) },
		"dismiss-head": func(f lockFix) error {
			_, err := r.svc.DismissReports(r.t.Context(), r.teacher, r.course, thread.KindPost, f.head, r.modV(thread.KindPost, f.head))
			return err
		},
	}
}

func (r *rig) lockFixture(i int) lockFix {
	r.t.Helper()
	f := lockFix{tid: r.mustCreate(r.sv, fmt.Sprintf("Hỏi %d %s", i, uuid.NewString()[:8]), clean)}
	f.head = r.modHuman(r.other, f.tid, nil)
	f.reply = r.modHuman(r.sv, f.tid, &f.head)
	f.ai = r.modAI(f.tid, "PENDING")
	f.hidden = r.modHuman(r.other, f.tid, nil)
	require.NoError(r.t, r.modHide(thread.KindPost, f.hidden))
	return f
}

// TestThreadLockOrder: từng cặp đường ghi chạy song song trên cùng một câu hỏi; không cặp nào bị Postgres huỷ vì khoá vòng (SRS §5.15).
func TestThreadLockOrder(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	paths := r.lockPaths()
	names := make([]string, 0, len(paths))
	for n := range paths {
		names = append(names, n)
	}
	n := 0
	for i := range names {
		for j := i; j < len(names); j++ {
			n++
			f := r.lockFixture(n)
			errs := make([]error, 2)
			var wg sync.WaitGroup
			start := make(chan struct{})
			for k, name := range []string{names[i], names[j]} {
				wg.Add(1)
				go func() {
					defer wg.Done()
					<-start
					errs[k] = paths[name](f)
				}()
			}
			close(start)
			wg.Wait()
			for k, err := range errs {
				require.False(t, isDeadlock(err), "%s ∥ %s: %v", names[i], names[j], err)
				require.NotEqual(t, -1, status(err), "%s ∥ %s (%d): lỗi ngoài nghiệp vụ: %v", names[i], names[j], k, err)
			}
			r.modInvariants(f.tid)
		}
	}
}

// Nhiều Staff ẩn / bỏ ẩn / xử lý cùng một bài và chủ bài xoá: không khoá vòng, số đếm và câu hay nhất luôn khớp.
func TestModConcurrent(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Hỏi", clean)
	p := r.modHuman(r.other, tid, nil)
	r.modSetBest(tid, p)
	ops := []func() error{
		func() error { return r.modHide(thread.KindPost, p) },
		func() error { return r.modUnhide(thread.KindPost, p) },
		func() error {
			_, err := r.svc.DismissReports(r.t.Context(), r.ta, r.course, thread.KindPost, p, r.modV(thread.KindPost, p))
			return err
		},
		func() error { return r.svc.DeletePost(r.t.Context(), r.other, r.course, p) },
		func() error { return r.report(r.ta, thread.KindPost, p) },
		func() error { return r.modHide(thread.KindThread, tid) },
	}
	var wg sync.WaitGroup
	errs := make([]error, 12)
	for i := range errs {
		wg.Add(1)
		go func() { defer wg.Done(); errs[i] = ops[i%len(ops)]() }()
	}
	wg.Wait()
	for _, err := range errs {
		require.False(t, isDeadlock(err), "%v", err)
		require.NotEqual(t, -1, status(err), "lỗi ngoài nghiệp vụ: %v", err)
	}
	r.modInvariants(tid)
}
