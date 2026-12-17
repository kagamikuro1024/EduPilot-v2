package seedtool_test

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/seedtool"
)

// workTotals: số dòng việc nền / thông báo; dữ liệu mẫu ghi thẳng DB không được làm tăng (không worker, không lời gọi AI, kể cả khi THREAD_ASK_AI_ENABLED tắt).
func workTotals(t *testing.T, w world) int {
	t.Helper()
	var n int
	require.NoError(t, w.pool.QueryRow(t.Context(), `select (select count(*) from jobs) + (select count(*) from outbox) + (select count(*) from notifications)`).Scan(&n))
	return n
}

// threadOffsets: khoảng (giây) từ lúc đăng câu hỏi tới từng bài, theo id bài.
func threadOffsets(t *testing.T, w world) map[string]float64 {
	t.Helper()
	rs, err := w.pool.Query(t.Context(), `select p.id::text, extract(epoch from p.created_at - t.created_at)::float8 from forum_posts p join forum_threads t on t.course_id = p.course_id and t.id = p.thread_id where t.course_id = $1`, w.course)
	require.NoError(t, err)
	defer rs.Close()
	out := map[string]float64{}
	for rs.Next() {
		var id string
		var sec float64
		require.NoError(t, rs.Scan(&id, &sec))
		out[id] = sec
	}
	require.NoError(t, rs.Err())
	return out
}

// noReplyBeforeParent: số bài trong nhánh có created_at sớm hơn bài cha hoặc bài được trả lời.
func noReplyBeforeParent(t *testing.T, w world) int {
	t.Helper()
	return count(t, w, `select count(*) from forum_posts c join forum_posts p on p.course_id = c.course_id and p.thread_id = c.thread_id and p.id in (c.parent_id, c.reply_to_id)
		where c.course_id = $1 and c.created_at < p.created_at`)
}

// threadDemoWorld: lớp demo đúng mã / tên / mã tham gia, có thêm hai tài khoản giả trùng họ tên (seed.mjs tạo chúng bằng API đăng ký).
func threadDemoWorld(t *testing.T) world {
	t.Helper()
	var p plan
	readJSON(t, "../../../seed/crm_plan.json", &p)
	w := newWorld(t, p)
	_, err := w.pool.Exec(t.Context(), `update courses set class_code = $2, name = $3, join_code = $4 where id = $1`, w.course, seedtool.ThreadDemoClass, seedtool.ThreadDemoCourseName, seedtool.ThreadDemoJoinCode)
	require.NoError(t, err)
	for _, k := range seedtool.ThreadDemoPair {
		var id uuid.UUID
		require.NoError(t, w.pool.QueryRow(t.Context(), `insert into users (email, full_name, role) values ($1, $2, 'STUDENT') returning id`, k+"@edupilot.local", seedtool.ThreadDemoSameName).Scan(&id))
		_, err := w.pool.Exec(t.Context(), `insert into enrollments (course_id, user_id, role_in_course, status, joined_via) values ($1, $2, 'STUDENT', 'ACTIVE', 'CODE')`, w.course, id)
		require.NoError(t, err)
	}
	return w
}

// TestSeedThreadDemo — US-TH-07 AC1: đủ tám tình huống; chạy hai lần không nhân đôi; không tạo việc nền; rồi `AgeActivity` dời cả câu hỏi và mọi bài của nó cùng một khoảng (TLR-25).
func TestSeedThreadDemo(t *testing.T) {
	w := threadDemoWorld(t)
	ctx := t.Context()
	baseline := workTotals(t, w)
	n, err := seedtool.SeedThreadDemo(ctx, w.pool, w.course, today)
	require.NoError(t, err)
	require.Positive(t, n)
	posts, threads, mentions := count(t, w, `select count(*) from forum_posts where course_id = $1`), count(t, w, `select count(*) from forum_threads where course_id = $1`), count(t, w, `select count(*) from forum_mentions where course_id = $1`)

	// 1. một nhánh đúng 8 trả lời còn hiện
	require.Equal(t, 1, count(t, w, `select count(*) from (select parent_id from forum_posts where course_id = $1 and parent_id is not null and deleted_at is null and kind = 'HUMAN' group by parent_id having count(*) = 8) x`))
	// 2. câu hay nhất của sinh viên; 3. câu hay nhất của AI
	require.Equal(t, 1, count(t, w, `select count(*) from forum_threads t join forum_posts p on p.course_id = t.course_id and p.thread_id = t.id and p.id = t.best_post_id where t.course_id = $1 and p.kind = 'HUMAN' and t.best_by is not null`))
	require.Equal(t, 1, count(t, w, `select count(*) from forum_threads t join forum_posts p on p.course_id = t.course_id and p.thread_id = t.id and p.id = t.best_post_id where t.course_id = $1 and p.kind = 'AI' and p.verification_state = 'VERIFIED'`))
	// 4. bài có tag người: dấu @{1} trong bài và đúng một hàng forum_mentions cho bài đó
	require.Equal(t, 1, count(t, w, `select count(*) from forum_mentions m join forum_posts p on p.id = m.post_id where m.course_id = $1 and m.slot = 1 and p.body like '%@{1}%'`))
	// 5. nhánh `@AI` đã trả lời: câu AI trong nhánh trỏ vào bài gọi AI
	require.Equal(t, 1, count(t, w, `select count(*) from forum_posts q join forum_posts a on a.reply_to_id = q.id and a.kind = 'AI' and a.parent_id = q.parent_id
		where q.course_id = $1 and q.ask_state = 'ANSWERED' and q.body like '%@{ai}%'`))
	// 6. nhánh `@AI` chưa trả lời được: có lý do, không có câu AI
	require.Equal(t, 1, count(t, w, `select count(*) from forum_posts q where q.course_id = $1 and q.ask_state = 'SKIPPED' and q.ask_skip_reason = 'LLM_UNAVAILABLE'
		and not exists (select 1 from forum_posts a where a.reply_to_id = q.id)`))
	// 7. bình luận cha đã xoá còn trả lời hiện
	require.Equal(t, 1, count(t, w, `select count(*) from forum_posts r where r.course_id = $1 and r.parent_id is null and r.kind = 'HUMAN' and r.deleted_at is not null
		and exists (select 1 from forum_posts c where c.parent_id = r.id and c.deleted_at is null)`))
	// 8. đúng hai thành viên ACTIVE trùng họ tên, tên mô phỏng; không nhóm trùng nào khác
	require.Equal(t, 1, count(t, w, `select count(*) from (select u.full_name from users u join enrollments e on e.user_id = u.id where e.course_id = $1 and e.status = 'ACTIVE' and e.role_in_course = 'STUDENT'
		group by u.full_name having count(*) > 1) x`))
	require.Equal(t, 2, count(t, w, `select count(*) from users u join enrollments e on e.user_id = u.id where e.course_id = $1 and e.status = 'ACTIVE' and u.full_name = $2`, w.course, seedtool.ThreadDemoSameName))

	// tài khoản sẵn có không bị đổi tên (hai người trùng họ tên là tài khoản giả riêng của lớp demo)
	require.Equal(t, 30, count(t, w, `select count(*) from users u join enrollments e on e.user_id = u.id where e.course_id = $1 and e.role_in_course = 'STUDENT' and u.full_name = split_part(u.email, '@', 1)`))

	// không việc nền, không PENDING (worker không có gì để nhận); đếm lại khớp; không chữ nhận dạng được
	require.Equal(t, baseline, workTotals(t, w), "ghi thẳng DB: không job, outbox, thông báo")
	require.Zero(t, count(t, w, `select (select count(*) from forum_threads where course_id = $1 and ai_state = 'PENDING') + (select count(*) from forum_posts where course_id = $1 and ask_state = 'PENDING')`))
	require.Zero(t, count(t, w, `select count(*) from forum_threads t where t.course_id = $1 and t.reply_count <> (select count(*) from forum_posts p where p.thread_id = t.id and p.deleted_at is null and p.hidden_at is null and p.verification_state <> 'REJECTED')`))
	require.Zero(t, count(t, w, `select count(*) from forum_posts where course_id = $1 and (body ~ '[0-9]{8}' or body ~ '[[:alnum:]._]+@[[:alnum:].]+' or body like '%' || $2 || '%')`, w.course, seedtool.ThreadDemoSameName))
	require.Zero(t, noReplyBeforeParent(t, w))

	// chạy lần hai: không thêm, không đổi
	before := threadOffsets(t, w)
	again, err := seedtool.SeedThreadDemo(ctx, w.pool, w.course, today.Add(48*time.Hour))
	require.NoError(t, err)
	require.Zero(t, again)
	require.Equal(t, posts, count(t, w, `select count(*) from forum_posts where course_id = $1`))
	require.Equal(t, threads, count(t, w, `select count(*) from forum_threads where course_id = $1`))
	require.Equal(t, mentions, count(t, w, `select count(*) from forum_mentions where course_id = $1`))
	require.Equal(t, before, threadOffsets(t, w))

	// `seed-age`: mọi thread rời tuần hiện tại, nhưng từng nhánh dời nguyên khối
	moved, err := seedtool.AgeActivity(ctx, w.pool, w.course, 10, today)
	require.NoError(t, err)
	require.Positive(t, moved)
	require.Zero(t, count(t, w, `select count(*) from forum_threads where course_id = $1 and created_at >= $2`, w.course, time.Date(2026, 10, 26, 0, 0, 0, 0, ict)))
	require.Equal(t, before, threadOffsets(t, w), "khoảng cách từng bài tới câu hỏi không đổi")
	require.Zero(t, noReplyBeforeParent(t, w))
	// chạy lại seed sau khi dời: vẫn không thêm gì
	again, err = seedtool.SeedThreadDemo(ctx, w.pool, w.course, today)
	require.NoError(t, err)
	require.Zero(t, again)
	require.Equal(t, before, threadOffsets(t, w))
}

// TestPlaceActivityMovesThreadTogether (TLR-25): sinh viên «0» ở tuần 9 → mọi thread có bài của họ trong tuần dời cả khối 28 ngày; thread khác đứng yên.
func TestPlaceActivityMovesThreadTogether(t *testing.T) {
	w := threadDemoWorld(t)
	ctx := t.Context()
	cw := time.Date(2026, 10, 26, 0, 0, 0, 0, ict)
	w9 := cw.AddDate(0, 0, -7).Add(60 * time.Hour) // giữa tuần 9
	_, err := seedtool.SeedThreadDemo(ctx, w.pool, w.course, w9)
	require.NoError(t, err)
	_, err = w.pool.Exec(ctx, `update enrollments set student_code_snapshot = '20220111' where course_id = $1 and user_id = $2`, w.course, w.ids["sv08"])
	require.NoError(t, err)
	before := threadOffsets(t, w)
	inW9 := func() int {
		return count(t, w, `select count(*) from forum_threads where course_id = $1 and created_at >= $2 and created_at < $3`, w.course, cw.AddDate(0, 0, -7), cw)
	}
	require.Equal(t, 4, inW9())
	// sv08 đăng câu hỏi «ask-ai» và bình luận ở hai thread khác: ba thread dời, «ai-best» (không có bài của sv08) ở lại
	_, err = seedtool.PlaceActivity(ctx, w.pool, w.course, []seedtool.ActivityWant{{StudentCode: "20220111", Week9: "0"}}, today)
	require.NoError(t, err)
	require.Equal(t, 1, inW9())
	require.Equal(t, before, threadOffsets(t, w))
	require.Zero(t, noReplyBeforeParent(t, w))
	again, err := seedtool.PlaceActivity(ctx, w.pool, w.course, []seedtool.ActivityWant{{StudentCode: "20220111", Week9: "0"}}, today)
	require.NoError(t, err)
	require.Zero(t, again)
}

// TestSeedThreadDemoRefusesWrongCourse: trùng mã lớp mà không đúng lớp demo (tên, mã tham gia) thì dừng, không ghi gì; thiếu tài khoản giả thì dừng, không tự tạo.
func TestSeedThreadDemoRefusesWrongCourse(t *testing.T) {
	ctx := t.Context()
	for _, c := range []struct{ name, mutate string }{
		{"lớp khác (761987)", `update courses set class_code = '761987' where id = $1`},
		{"mã lớp đúng, tên khác", `update courses set name = 'Lớp khác' where id = $1`},
		{"mã lớp đúng, mã vào khác", `update courses set join_code = 'AN7K2MQ' where id = $1`},
		{"thiếu tài khoản giả", `delete from enrollments where course_id = $1 and user_id = (select id from users where email = 'sv.trung2@edupilot.local')`},
	} {
		t.Run(c.name, func(t *testing.T) {
			w := threadDemoWorld(t)
			_, err := w.pool.Exec(ctx, c.mutate, w.course)
			require.NoError(t, err)
			_, err = seedtool.SeedThreadDemo(ctx, w.pool, w.course, today)
			require.Error(t, err)
			var n int
			require.NoError(t, w.pool.QueryRow(ctx, `select count(*) from forum_posts`).Scan(&n))
			require.Zero(t, n)
		})
	}
}
