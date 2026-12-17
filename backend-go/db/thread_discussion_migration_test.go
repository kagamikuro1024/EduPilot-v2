package db_test

import (
	"context"
	"database/sql"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/pressly/goose/v3"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/db"
	"github.com/edupilot/backend-go/internal/testutil"
)

// G4 (SRS §5.14, S07, TLR-15): 00033 trên bản sao lược đồ cũ — Up, thêm hai lý do mới, Down kiểm ánh xạ, Up lại; ca riêng: Down từ chối khi đã có dữ liệu tính năng mới.

type tdEnv struct {
	prov *goose.Provider
	conn *pgx.Conn
	ctx  context.Context
}

func newTDEnv(t *testing.T) *tdEnv {
	t.Helper()
	url := testutil.PostgresURL(t)
	ctx := t.Context()
	sqlDB, err := sql.Open("pgx", url)
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })
	prov, err := goose.NewProvider(goose.DialectPostgres, sqlDB, db.FS(), goose.WithAllowOutofOrder(true))
	require.NoError(t, err)
	conn, err := pgx.Connect(ctx, url)
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close(context.WithoutCancel(ctx)) })
	return &tdEnv{prov: prov, conn: conn, ctx: ctx}
}

func (e *tdEnv) exec(t *testing.T, q string, args ...any) {
	t.Helper()
	_, err := e.conn.Exec(e.ctx, q, args...)
	require.NoError(t, err)
}

func (e *tdEnv) str(t *testing.T, q string, args ...any) string {
	t.Helper()
	var s string
	require.NoError(t, e.conn.QueryRow(e.ctx, q, args...).Scan(&s))
	return s
}

// seed tạo lớp, hai thành viên và một câu hỏi có hai bài người + câu AI đầu; trả id.
func (e *tdEnv) seed(t *testing.T) (course, thread, root, user string) {
	t.Helper()
	user = e.str(t, `insert into users (email, full_name, role) values ('td@example.test', 'Người Một', 'TEACHER') returning id::text`)
	course = e.str(t, `insert into courses (subject_code, class_code, name, semester, join_code, created_by) values ('INT1006', 'TD01', 'Lớp', '2026-2027-HK1', 'ABCDEFG', $1) returning id::text`, user)
	e.exec(t, `insert into enrollments (course_id, user_id, role_in_course, status, joined_via) values ($1, $2, 'TEACHER', 'ACTIVE', 'ADMIN')`, course, user)
	thread = e.str(t, `insert into forum_threads (course_id, author_id, title, body, ai_state) values ($1, $2, 't', 'b', 'ANSWERED') returning id::text`, course, user)
	root = e.str(t, `insert into forum_posts (course_id, thread_id, author_id, kind, body) values ($1, $2, $3, 'HUMAN', 'gốc') returning id::text`, course, thread, user)
	return
}

func TestMigrationThreadDiscussionRoundTrip(t *testing.T) {
	t.Parallel()
	e := newTDEnv(t)
	_, err := e.prov.UpTo(e.ctx, 32)
	require.NoError(t, err)
	course, thread, root, user := e.seed(t)
	// Bài cũ: reply_count sai (chỉ cộng dồn) và đã có một bài người chưa ẩn; 00033 tính lại một lần.
	e.exec(t, `update forum_threads set reply_count = 7 where id = $1`, thread)
	e.exec(t, `insert into forum_posts (course_id, thread_id, kind, body, verification_state) values ($1, $2, 'AI', 'ai', 'PENDING')`, course, thread)

	_, err = e.prov.UpTo(e.ctx, 33)
	require.NoError(t, err)
	require.Equal(t, "2", e.str(t, `select reply_count::text from forum_threads where id = $1`, thread), "00033 đếm lại reply_count (gốc + câu AI)")
	require.Equal(t, "", e.str(t, `select coalesce(parent_id::text, '') from forum_posts where id = $1`, root), "bài cũ là bài cấp đầu")

	// Hai lý do mới được nhận ở cả hai nơi; lý do lạ vẫn bị từ chối.
	for _, reason := range []string{"QUOTA", "OUT_OF_SCOPE"} {
		e.exec(t, `insert into forum_threads (course_id, author_id, title, body, ai_state, ai_skip_reason) values ($1, $2, $3, 'b', 'SKIPPED', $3)`, course, user, reason)
	}
	_, err = e.conn.Exec(e.ctx, `insert into forum_threads (course_id, author_id, title, body, ai_state, ai_skip_reason) values ($1, $2, 'x', 'b', 'SKIPPED', 'LẠ')`, course, user)
	require.Error(t, err)

	// Down: chưa có dữ liệu tính năng mới (hai câu hỏi SKIPPED không đụng tới nhánh, tag, câu hay nhất) nên lùi được; ánh xạ lý do.
	_, err = e.prov.DownTo(e.ctx, 32)
	require.NoError(t, err)
	require.Equal(t, "LLM_UNAVAILABLE", e.str(t, `select ai_skip_reason from forum_threads where title = 'QUOTA'`))
	require.Equal(t, "LOW_SCORE", e.str(t, `select ai_skip_reason from forum_threads where title = 'OUT_OF_SCOPE'`))
	require.Equal(t, "false", e.str(t, `select (to_regclass('public.forum_mentions') is not null)::text`))
	_, err = e.conn.Exec(e.ctx, `insert into forum_threads (course_id, author_id, title, body, ai_state, ai_skip_reason) values ($1, $2, 'y', 'b', 'SKIPPED', 'QUOTA')`, course, user)
	require.Error(t, err, "ràng buộc cũ trở lại")
	require.Equal(t, "1", e.str(t, `select count(*)::text from forum_posts where id = $1`, root), "dữ liệu cũ còn nguyên")

	// Up lại.
	_, err = e.prov.UpTo(e.ctx, 33)
	require.NoError(t, err)
	e.exec(t, `insert into forum_threads (course_id, author_id, title, body, ai_state, ai_skip_reason) values ($1, $2, 'z', 'b', 'SKIPPED', 'QUOTA')`, course, user)
}

// TestMigrationThreadDiscussionDownRefuses — mỗi loại dữ liệu mới làm Down dừng với lỗi rõ ràng và để nguyên dữ liệu (S07).
func TestMigrationThreadDiscussionDownRefuses(t *testing.T) {
	t.Parallel()
	type feature struct {
		q    string
		args []string // tên giá trị seed theo thứ tự $1, $2, …
	}
	for name, f := range map[string]feature{
		"bài trong nhánh":  {`insert into forum_posts (course_id, thread_id, author_id, kind, body, parent_id, reply_to_id) values ($1, $2, $3, 'HUMAN', 'tl', $4, $4)`, []string{"course", "thread", "user", "root"}},
		"bài có ask_state": {`insert into forum_posts (course_id, thread_id, author_id, kind, body, ask_state, ask_at, ask_attempt_id) values ($1, $2, $3, 'HUMAN', 'ai', 'PENDING', now(), uuidv7())`, []string{"course", "thread", "user"}},
		"tag":              {`insert into forum_mentions (course_id, thread_id, post_id, user_id, slot) values ($1, $2, $3, $4, 1)`, []string{"course", "thread", "root", "user"}},
		"câu hay nhất":     {`update forum_threads set best_post_id = $3, best_by = $4, best_at = now() where id = $2 and course_id = $1`, []string{"course", "thread", "root", "user"}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			e := newTDEnv(t)
			_, err := e.prov.UpTo(e.ctx, 33)
			require.NoError(t, err)
			course, thread, root, user := e.seed(t)
			vals := map[string]string{"course": course, "thread": thread, "root": root, "user": user}
			args := make([]any, len(f.args))
			for i, k := range f.args {
				args[i] = vals[k]
			}
			e.exec(t, f.q, args...)

			_, err = e.prov.DownTo(e.ctx, 32)
			require.ErrorContains(t, err, "không lùi được")
			require.Equal(t, "true", e.str(t, `select (to_regclass('public.forum_mentions') is not null)::text`), "Down dừng: lược đồ còn nguyên")
			require.Equal(t, root, e.str(t, `select id::text from forum_posts where id = $1`, root))
		})
	}
}

// TestMigrationThreadDiscussionDownUnescapes — chữ đã thoát (không có tag) trở về dạng thường khi Down, trong giới hạn 8.000 ký tự cũ.
func TestMigrationThreadDiscussionDownUnescapes(t *testing.T) {
	t.Parallel()
	e := newTDEnv(t)
	_, err := e.prov.UpTo(e.ctx, 33)
	require.NoError(t, err)
	course, thread, root, _ := e.seed(t)
	e.exec(t, `update forum_posts set body = $2, body_escaped = true where id = $1`, root, `a \\ b \@{1} \@{ai} @ \x`)
	e.exec(t, `update forum_threads set body = $2, body_escaped = true where id = $1`, thread, `\\\@{2}`)
	// Chữ gốc 8.000 dấu `\` lưu thành 16.000 ký tự đã thoát: nhận được khi body_escaped = true; chữ cũ thì không.
	long := strings.Repeat(`\\`, 8000)
	_, err = e.conn.Exec(e.ctx, `insert into forum_threads (course_id, author_id, title, body) select $1, author_id, 'dài', $2 from forum_threads where id = $3`, course, long, thread)
	require.Error(t, err, "chữ cũ vượt 8.000")
	e.exec(t, `insert into forum_threads (course_id, author_id, title, body, body_escaped) select $1, author_id, 'dài', $2, true from forum_threads where id = $3`, course, long, thread)

	_, err = e.prov.DownTo(e.ctx, 32)
	require.NoError(t, err)
	require.Equal(t, `a \ b @{1} @{ai} @ \x`, e.str(t, `select body from forum_posts where id = $1`, root))
	require.Equal(t, `\@{2}`, e.str(t, `select body from forum_threads where id = $1`, thread))
	require.Equal(t, "8000", e.str(t, `select max(char_length(body))::text from forum_threads where title = 'dài'`), "về đúng giới hạn cũ")
}

// TestMigrationThreadDiscussionAskIndexes — N1: AskLoad (theo mã lượt) và bộ quét ExpireAsks (theo ask_at) có chỉ mục từng phần; mã lượt là duy nhất; Down gỡ cả hai.
func TestMigrationThreadDiscussionAskIndexes(t *testing.T) {
	t.Parallel()
	e := newTDEnv(t)
	_, err := e.prov.UpTo(e.ctx, 33)
	require.NoError(t, err)
	course, thread, root, user := e.seed(t)
	def := func(name string) string {
		return e.str(t, `select coalesce((select indexdef from pg_indexes where schemaname = 'public' and indexname = $1), '')`, name)
	}
	require.Contains(t, def("forum_posts_ask_attempt_key"), "UNIQUE INDEX")
	require.Contains(t, def("forum_posts_ask_attempt_key"), "(ask_attempt_id)")
	require.Contains(t, def("forum_posts_ask_pending_idx"), "(ask_at, id)")

	// Mã lượt duy nhất: hai bài không dùng chung một mã.
	e.exec(t, `update forum_posts set ask_state = 'PENDING', ask_at = now(), ask_attempt_id = '0198a000-0000-7000-8000-000000000001' where id = $1`, root)
	other := e.str(t, `insert into forum_posts (course_id, thread_id, author_id, kind, body) values ($1, $2, $3, 'HUMAN', 'hai') returning id::text`, course, thread, user)
	_, err = e.conn.Exec(e.ctx, `update forum_posts set ask_state = 'PENDING', ask_at = now(), ask_attempt_id = '0198a000-0000-7000-8000-000000000001' where id = $1`, other)
	require.Error(t, err, "mã lượt trùng")

	// Hai truy vấn dùng đúng chỉ mục (ép bỏ quét tuần tự để plan không phụ thuộc kích thước bảng thử).
	e.exec(t, `set enable_seqscan = off`)
	plan := func(q string) string {
		rows, err := e.conn.Query(e.ctx, "explain "+q)
		require.NoError(t, err)
		lines, err := pgx.CollectRows(rows, pgx.RowTo[string])
		require.NoError(t, err)
		return strings.Join(lines, "\n")
	}
	require.Contains(t, plan(`select id from forum_posts where ask_attempt_id = '0198a000-0000-7000-8000-000000000001' and kind = 'HUMAN'`), "forum_posts_ask_attempt_key")
	require.Contains(t, plan(`select id from forum_posts where kind = 'HUMAN' and ask_state = 'PENDING' and deleted_at is null and ask_at < now() order by ask_at, id limit 10`), "forum_posts_ask_pending_idx")

	e.exec(t, `update forum_posts set ask_state = null, ask_at = null, ask_attempt_id = null where id = $1`, root)
	_, err = e.prov.DownTo(e.ctx, 32)
	require.NoError(t, err)
	require.Equal(t, "", def("forum_posts_ask_attempt_key"))
	require.Equal(t, "", def("forum_posts_ask_pending_idx"))
}
