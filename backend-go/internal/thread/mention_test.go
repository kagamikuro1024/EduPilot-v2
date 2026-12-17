package thread_test

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/httpapi/httpx"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/thread"
)

// Bài tích hợp US-TH-04 (go test -tags integration ./internal/thread -run 'TestMention'): cần Docker, chạy ở CI.

// mentionMember thêm một thành viên vào lớp của rig với trạng thái cho trước và trả (user_id, member_id = enrollments.id).
func (r *rig) mentionMember(name, role, status string) (uuid.UUID, uuid.UUID) {
	r.t.Helper()
	u := r.user(name, role, "")
	var m uuid.UUID
	removed := "null"
	if status == "REMOVED" {
		removed = "now()"
	}
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into enrollments (course_id, user_id, role_in_course, status, joined_via, removed_at) values ($1, $2, $3::enrollment_role, $4::enrollment_status, 'ADMIN', `+removed+`) returning id`,
		r.course, u, role, status).Scan(&m))
	return u, m
}

func (r *rig) memberID(user uuid.UUID) uuid.UUID {
	r.t.Helper()
	var m uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `select id from enrollments where course_id = $1 and user_id = $2`, r.course, user).Scan(&m))
	return m
}

// mentionThread ghi thẳng một câu hỏi (độc lập với đường đăng) và trả id.
func (r *rig) mentionThread(author uuid.UUID, body string, escaped *bool) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_threads (course_id, author_id, title, body, body_escaped) values ($1, $2, 'Tiêu đề', $3, $4) returning id`, r.course, author, body, escaped).Scan(&id))
	return id
}

func (r *rig) mentionPost(threadID, author uuid.UUID, body string, escaped *bool, hidden bool) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_posts (course_id, thread_id, author_id, kind, body, body_escaped, verification_state, citations, hidden_at, hidden_reason)
		values ($1, $2, $3, 'HUMAN', $4, $5, 'NONE', '[]', case when $6::bool then now() end, case when $6::bool then 'Staff' end) returning id`, r.course, threadID, author, body, escaped, hidden).Scan(&id))
	return id
}

func trueP() *bool { t := true; return &t }

func mentionNames(items []thread.MentionableItem) []string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.FullName
	}
	return out
}

// AC1, AC2, AC3, AC17: gợi ý.
func TestMentionMentionableSearch(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	cam2, _ := r.mentionMember("Ngô Ngọc Cẩm", "STUDENT", "ACTIVE") // trùng họ tên với r.other
	_, _ = r.mentionMember("Trần Người Chờ Duyệt", "STUDENT", "PENDING")
	_, _ = r.mentionMember("Lê Người Đã Rời", "STUDENT", "REMOVED")
	th := r.mentionThread(r.sv.UserID, "câu hỏi", trueP())
	r.mentionPost(th, r.other.UserID, "bình luận", trueP(), false)

	// dưới 2 ký tự: chỉ người có mặt trong câu hỏi và Staff; không có chính mình.
	out, err := r.svc.Mentionable(ctx, r.sv, r.course, thread.MentionableIn{Q: "c", ThreadID: &th, AI: true})
	require.NoError(t, err)
	require.True(t, out.AI)
	require.ElementsMatch(t, []string{"Ngô Ngọc Cẩm", "Phạm Quang Huy", "Lý Thu Trang"}, mentionNames(out.Items))
	require.True(t, out.Items[0].InThread, "người có mặt trong câu hỏi đứng đầu")
	require.Equal(t, "Ngô Ngọc Cẩm", out.Items[0].FullName)
	require.NotNil(t, out.Items[0].Suffix, "hai người trùng họ tên có hậu tố")
	for _, it := range out.Items {
		require.NotEqual(t, r.memberID(r.sv.UserID), it.MemberID, "không có chính mình")
	}

	// từ 2 ký tự tìm cả lớp, không phân biệt dấu; hậu tố theo thứ tự vào lớp; không PENDING/REMOVED.
	out, err = r.svc.Mentionable(ctx, r.sv, r.course, thread.MentionableIn{Q: "cam"})
	require.NoError(t, err)
	require.Len(t, out.Items, 2)
	var sfx []string
	for _, it := range out.Items {
		require.Equal(t, "STUDENT", it.Role)
		sfx = append(sfx, *it.Suffix)
	}
	require.ElementsMatch(t, []string{"A", "B"}, sfx)
	for _, q := range []string{"Chờ Duyệt", "Đã Rời"} {
		out, err = r.svc.Mentionable(ctx, r.sv, r.course, thread.MentionableIn{Q: q})
		require.NoError(t, err)
		require.Empty(t, out.Items, q)
	}
	_ = cam2

	// AC2: không MSSV, email, user_id trong phản hồi.
	out, err = r.svc.Mentionable(ctx, r.teacher, r.course, thread.MentionableIn{Q: "giang"})
	require.NoError(t, err)
	raw, _ := json.Marshal(out)
	for _, leak := range []string{svCode, svEmail, r.sv.UserID.String(), "user_id", "email"} {
		require.NotContains(t, string(raw), leak)
	}
	require.Len(t, out.Items, 1)
	require.Equal(t, r.memberID(r.sv.UserID), out.Items[0].MemberID)
}

func TestMentionMentionableLimits(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	for i := range 10 {
		r.mentionMember("Hà Gợi Ý "+string(rune('A'+i)), "STUDENT", "ACTIVE")
	}
	out, err := r.svc.Mentionable(ctx, r.sv, r.course, thread.MentionableIn{Q: "gợi ý"})
	require.NoError(t, err)
	require.Len(t, out.Items, 8, "tối đa 8 người")

	_, err = r.svc.Mentionable(ctx, r.sv, r.course, thread.MentionableIn{Q: strings.Repeat("a", 61)})
	require.Equal(t, apierr.ValidationFailed, code(err))

	// AC17: câu hỏi đang ẩn với người gọi → 404; Staff và chủ bài vẫn thấy.
	hidden := r.mentionThread(r.sv.UserID, "ẩn", trueP())
	_, err = r.pool.Exec(ctx, `update forum_threads set hidden_at = now(), hidden_reason = 'Staff' where id = $1`, hidden)
	require.NoError(t, err)
	_, err = r.svc.Mentionable(ctx, r.other, r.course, thread.MentionableIn{ThreadID: &hidden})
	require.Equal(t, 404, status(err))
	_, err = r.svc.Mentionable(ctx, r.sv, r.course, thread.MentionableIn{ThreadID: &hidden})
	require.NoError(t, err)
	_, err = r.svc.Mentionable(ctx, r.teacher, r.course, thread.MentionableIn{ThreadID: &hidden})
	require.NoError(t, err)
	missing := uuid.New()
	_, err = r.svc.Mentionable(ctx, r.sv, r.course, thread.MentionableIn{ThreadID: &missing})
	require.Equal(t, 404, status(err))
}

// AC18: hơn 30 lần tìm trong một phút → 429. Đồng hồ giả để không lệch phút.
func TestMentionMentionableRateLimit(t *testing.T) {
	r := newRig(t)
	r.svc.Clock = clock.NewFake(time.Date(2026, 12, 20, 10, 0, 5, 0, time.UTC))
	for i := range 30 {
		_, err := r.svc.Mentionable(t.Context(), r.other, r.course, thread.MentionableIn{Q: "gi"})
		require.NoError(t, err, i)
	}
	_, err := r.svc.Mentionable(t.Context(), r.other, r.course, thread.MentionableIn{Q: "gi"})
	require.Equal(t, 429, status(err))
	require.Equal(t, apierr.RateLimited, code(err))
	_, err = r.svc.Mentionable(t.Context(), r.sv, r.course, thread.MentionableIn{Q: "gi"})
	require.NoError(t, err, "hạn mức theo từng người")
}

// AC6, AC7, AC8, AC9: kiểm, lưu, sửa.
func TestMentionResolveAndSave(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	otherCourseOwner := r.user("Chủ Lớp Khác", "TEACHER", "")
	var foreign uuid.UUID
	require.NoError(t, r.pool.QueryRow(ctx, `insert into courses (subject_code, class_code, name, semester, join_code, created_by) values ('INT9999', 'TH' || substr(md5(random()::text), 1, 8), 'Lớp khác', '2026-2027-HK1', 'ABCDEFG', $1) returning id`, otherCourseOwner).Scan(&foreign))
	foreignUser := r.user("Người Lớp Khác", "STUDENT", "")
	var foreignMember uuid.UUID
	require.NoError(t, r.pool.QueryRow(ctx, `insert into enrollments (course_id, user_id, role_in_course, status, joined_via) values ($1, $2, 'STUDENT', 'ACTIVE', 'ADMIN') returning id`, foreign, foreignUser).Scan(&foreignMember))
	_, pending := r.mentionMember("Người Chờ", "STUDENT", "PENDING")
	_, removed := r.mentionMember("Người Rời", "STUDENT", "REMOVED")
	th := r.mentionThread(r.sv.UserID, "Tiêu đề @{1}", trueP())
	q := r.svc

	// AC8: lớp khác, chưa duyệt, đã rời, mã bịa → cùng MỘT lỗi.
	for name, id := range map[string]uuid.UUID{"lớp khác": foreignMember, "chưa duyệt": pending, "đã rời": removed, "mã bịa": uuid.New(), "user_id": r.other.UserID} {
		p, err := thread.ParseBody(`@{1} giúp mình`, []thread.MentionInput{{Slot: 1, MemberID: id}}, false)
		require.NoError(t, err, name)
		_, err = q.ResolveMentions(ctx, store.New(r.pool), r.course, th, nil, p)
		require.Equal(t, apierr.MentionInvalid, code(err), name)
		require.Equal(t, 422, status(err), name)
	}

	// hợp lệ: lưu chỉ có số và người, không họ tên (AC6).
	cam, tra := r.memberID(r.other.UserID), r.memberID(r.ta.UserID)
	in := []thread.MentionInput{{Slot: 1, MemberID: cam}, {Slot: 2, MemberID: tra}}
	p, err := thread.ParseBody(`@{1} và @{2} xem giúp, @{1} nữa nhé`, in, false)
	require.NoError(t, err)
	ms, err := q.ResolveMentions(ctx, store.New(r.pool), r.course, th, nil, p)
	require.NoError(t, err)
	require.Equal(t, []thread.ResolvedMention{{Slot: 1, UserID: r.other.UserID}, {Slot: 2, UserID: r.ta.UserID}}, ms)
	require.NoError(t, thread.SaveMentions(ctx, store.New(r.pool), r.course, th, nil, ms))
	require.Equal(t, 2, r.count(`select count(*) from forum_mentions where thread_id = $1 and post_id is null`, th))
	require.Equal(t, 0, r.count(`select count(*) from forum_mentions m where row_to_json(m)::text ilike any (array['%Cẩm%', '%Trang%', '%Giang%', '%@sv.edu.vn%'])`))

	// sửa: xoá rồi chèn lại; người đã được tag mà rời lớp sau đó vẫn giữ được khi sửa (AC9), người mới rời thì không.
	_, err = r.pool.Exec(ctx, `update enrollments set status = 'REMOVED', removed_at = now() where course_id = $1 and user_id = $2`, r.course, r.other.UserID)
	require.NoError(t, err)
	p, err = thread.ParseBody(`@{1} còn đó`, []thread.MentionInput{{Slot: 1, MemberID: cam}}, false)
	require.NoError(t, err)
	ms, err = q.ResolveMentions(ctx, store.New(r.pool), r.course, th, nil, p)
	require.NoError(t, err, "đã được tag sẵn trong bài đang sửa")
	require.NoError(t, thread.SaveMentions(ctx, store.New(r.pool), r.course, th, nil, ms))
	require.Equal(t, 1, r.count(`select count(*) from forum_mentions where thread_id = $1 and post_id is null`, th))
	other, err := q.ResolveMentions(ctx, store.New(r.pool), r.course, uuid.New(), nil, p)
	require.Equal(t, apierr.MentionInvalid, code(err), "bài khác: người đã rời không tag mới được")
	_ = other

	// bỏ hết tag.
	require.NoError(t, thread.SaveMentions(ctx, store.New(r.pool), r.course, th, nil, nil))
	require.Equal(t, 0, r.count(`select count(*) from forum_mentions where thread_id = $1`, th))
}

// AC7: tối đa 5 người; DB giữ cả trần 5 và một người một số.
func TestMentionLimitFivePeople(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	var in []thread.MentionInput
	body := ""
	for i := 1; i <= 6; i++ {
		_, m := r.mentionMember("Thành Viên "+string(rune('A'+i)), "STUDENT", "ACTIVE")
		in = append(in, thread.MentionInput{Slot: i, MemberID: m})
		body += "@{" + string(rune('0'+i)) + "} "
	}
	th := r.mentionThread(r.sv.UserID, "x", trueP())
	p, err := thread.ParseBody(body, in, false) // `@{6}` không phải dấu hợp lệ: mục slot 6 sai
	require.NoError(t, err)
	_, err = r.svc.ResolveMentions(ctx, store.New(r.pool), r.course, th, nil, p)
	require.Equal(t, apierr.MentionInvalid, code(err))
	p, err = thread.ParseBody(body, in[:5], false)
	require.NoError(t, err)
	ms, err := r.svc.ResolveMentions(ctx, store.New(r.pool), r.course, th, nil, p)
	require.NoError(t, err)
	require.NoError(t, thread.SaveMentions(ctx, store.New(r.pool), r.course, th, nil, ms))
	require.Equal(t, 5, r.count(`select count(*) from forum_mentions where thread_id = $1`, th))
	_, err = r.pool.Exec(ctx, `insert into forum_mentions (course_id, thread_id, user_id, slot) values ($1, $2, $3, 6)`, r.course, th, r.sv.UserID)
	require.Error(t, err, "CHECK slot 1–5")
}

// AC14, AC15, AC16, §7.7: một người một chuông cho một bài; không báo chính mình; không báo người đã rời; lỗi không làm hỏng giao dịch.
func TestMentionNotify(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	left, _ := r.mentionMember("Người Đã Rời", "STUDENT", "REMOVED")
	th := r.mentionThread(r.sv.UserID, "câu hỏi", trueP())
	post := r.mentionPost(th, r.sv.UserID, "bình luận", trueP(), false)
	ms := []thread.ResolvedMention{{Slot: 1, UserID: r.other.UserID}, {Slot: 2, UserID: r.sv.UserID}, {Slot: 3, UserID: left}, {Slot: 4, UserID: r.ta.UserID}}

	send := func(postID *uuid.UUID, ms []thread.ResolvedMention) int {
		tx, err := r.pool.Begin(ctx)
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(ctx) }()
		rows := r.svc.NotifyMentioned(ctx, tx, r.sv, r.course, th, postID, ms)
		require.NoError(t, tx.Commit(ctx))
		return len(rows)
	}
	require.Equal(t, 2, send(&post, ms), "người được tag ACTIVE, không phải chính mình, không phải người đã rời")
	require.Equal(t, 0, send(&post, ms), "gửi lại không báo lần hai (cùng khoá reply:{post})")
	require.Equal(t, 1, r.count(`select count(*) from notifications where user_id = $1 and type = 'THREAD_MENTIONED' and dedupe_key = $2`, r.other.UserID, "reply:"+post.String()))
	require.Equal(t, 0, r.count(`select count(*) from notifications where user_id = any($1)`, []uuid.UUID{r.sv.UserID, left}))
	var title, link string
	require.NoError(t, r.pool.QueryRow(ctx, `select title, link from notifications where user_id = $1`, r.other.UserID).Scan(&title, &link))
	require.Equal(t, "Bạn được nhắc tới trong một câu hỏi", title)
	require.Equal(t, "/threads/"+th.String()+"?post="+post.String(), link)
	require.NotContains(t, title, "Cẩm", "tiêu đề không có tên người")

	// tag trong nội dung câu hỏi dùng khoá thread_new:{thread}.
	require.Equal(t, 1, send(nil, []thread.ResolvedMention{{Slot: 1, UserID: r.teacher.UserID}}))
	require.Equal(t, 1, r.count(`select count(*) from notifications where user_id = $1 and dedupe_key = $2`, r.teacher.UserID, "thread_new:"+th.String()))

	// người đã nhận chuông của bài này vì loại khác (cùng khoá reply:{post}) không nhận thêm khi được tag lúc sửa (TLR-8).
	post2 := r.mentionPost(th, r.sv.UserID, "bình luận hai", trueP(), false)
	_, err := r.pool.Exec(ctx, `insert into notifications (user_id, course_id, type, title, dedupe_key) values ($1, $2, 'THREAD_REPLY', 'x', $3)`, r.ta.UserID, r.course, "reply:"+post2.String())
	require.NoError(t, err)
	require.Equal(t, 1, send(&post2, ms), "chỉ người chưa được báo về bài này (r.other); r.ta đã có chuông cùng khoá")
}

// Lỗi ghi thông báo chỉ lùi savepoint, bài (giao dịch của người gọi) vẫn lưu (TLR-16).
func TestMentionNotifyFailureKeepsTransaction(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	th := r.mentionThread(r.sv.UserID, "câu hỏi", trueP())
	tx, err := r.pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	var postID uuid.UUID
	require.NoError(t, tx.QueryRow(ctx, `insert into forum_posts (course_id, thread_id, author_id, kind, body, body_escaped, verification_state, citations) values ($1, $2, $3, 'HUMAN', 'x', true, 'NONE', '[]') returning id`, r.course, th, r.sv.UserID).Scan(&postID))
	// ép lỗi ghi thông báo ngay trong giao dịch (hoàn tác cùng giao dịch ở cuối).
	for _, ddl := range []string{
		`create function mention_test_boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$`,
		`create trigger mention_test_boom before insert on notifications for each row execute function mention_test_boom()`} {
		_, err = tx.Exec(ctx, ddl)
		require.NoError(t, err)
	}
	rows := r.svc.NotifyMentioned(ctx, tx, r.sv, r.course, th, &postID, []thread.ResolvedMention{{Slot: 1, UserID: r.other.UserID}})
	require.Empty(t, rows)
	for _, ddl := range []string{`drop trigger mention_test_boom on notifications`, `drop function mention_test_boom()`} {
		_, err = tx.Exec(ctx, ddl)
		require.NoError(t, err, "giao dịch không bị đánh dấu hỏng")
	}
	require.NoError(t, tx.Commit(ctx))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where id = $1`, postID))
	require.Equal(t, 0, r.count(`select count(*) from notifications where user_id = $1`, r.other.UserID))
}

// §5.7 / TLR-10: hàng chờ kiểm duyệt hiện tên, cắt sau khi thay, bài cũ giữ nguyên chữ.
func TestMentionModerationQueueExcerpt(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	cam2, _ := r.mentionMember("Ngô Ngọc Cẩm", "STUDENT", "ACTIVE") // trùng tên với r.other → hậu tố
	_ = cam2
	th := r.mentionThread(r.sv.UserID, "câu hỏi", trueP())
	tagged := r.mentionPost(th, r.sv.UserID, `@{1} xem \@{1} và \\ nhé @{ai}`, trueP(), true)
	legacy := r.mentionPost(th, r.sv.UserID, `chữ cũ @{1} và \n giữ nguyên`, nil, true)
	long := r.mentionPost(th, r.sv.UserID, `@{1} `+strings.Repeat("x", 300), trueP(), true)
	for _, p := range []uuid.UUID{tagged, long} {
		require.NoError(t, thread.SaveMentions(ctx, store.New(r.pool), r.course, th, &p, []thread.ResolvedMention{{Slot: 1, UserID: r.other.UserID}}))
	}
	page, err := r.svc.Queue(ctx, r.course, "HIDDEN", httpx.PageParams{Limit: 50})
	require.NoError(t, err)
	got := map[uuid.UUID]string{}
	for _, it := range page.Items {
		if it.PostID != nil {
			got[*it.PostID] = it.Title
		}
	}
	require.Contains(t, got[tagged], " xem @{1} và \\ nhé AI")
	require.True(t, strings.HasPrefix(got[tagged], "Ngô Ngọc Cẩm"), got[tagged])
	require.Equal(t, `chữ cũ @{1} và \n giữ nguyên`, got[legacy])
	require.LessOrEqual(t, len([]rune(got[long])), 140)
	require.NotContains(t, got[long], "@{")
	require.Greater(t, len([]rune(got[long])), 100, "cắt SAU khi thay tag, không cắt dạng đã thoát")
}

// AC10, AC11: tag không bị chặn nhầm kể cả khi tên người được tag nằm trong từ điển; tên gõ tay vẫn chặn.
func TestMentionFirewallWithRoster(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	v, err := r.svc.FW.CheckPublishBody(ctx, r.course, "Hỏi", `bạn @{1} giải thích giúp mình điểm khác nhau giữa TCP và UDP`)
	require.NoError(t, err)
	require.True(t, v.Allowed, "%v", v.Reasons)
	v, err = r.svc.FW.CheckPublishBody(ctx, r.course, "Hỏi", `quan điểm của @{1} về mô hình OSI`)
	require.NoError(t, err)
	require.True(t, v.Allowed, "%v", v.Reasons)
	for _, typed := range []string{`bạn Ngô Ngọc Cẩm giải thích giúp mình`, `bạn @Ngô Ngọc Cẩm giải thích giúp mình`} {
		v, err = r.svc.FW.CheckPublishBody(ctx, r.course, "Hỏi", typed)
		require.NoError(t, err)
		require.False(t, v.Allowed, typed)
		require.Equal(t, "NAME", v.Reasons[0].Type, typed)
	}
	v, err = r.svc.FW.CheckPublishBody(ctx, r.course, "Hỏi", `cô Lý Thu Trang trả lời giúp @{1}`)
	require.NoError(t, err)
	require.True(t, v.Allowed, "tên giảng viên và trợ giảng không bị chặn (Q8)")
	v, err = r.svc.FW.CheckPublishBody(ctx, r.course, "Điểm", `@{1} được mấy điểm giữa kỳ?`)
	require.NoError(t, err)
	require.True(t, v.Personal, "luật riêng cho tag chặn như câu hỏi riêng tư, cổng tắt vẫn chặn")
}
