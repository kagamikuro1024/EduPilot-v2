package thread_test

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/httpx"
	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/thread"
)

// US-TH-01a: đọc theo nhánh (SRS §5.3, §6.3, §6.4). Dữ liệu dựng thẳng bằng SQL: đường ghi không phải đối tượng kiểm của file này.

var drBase = time.Date(2026, 12, 20, 8, 0, 0, 0, time.UTC)

func (r *rig) drThread(a thread.Actor, title string) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_threads (course_id, author_id, title, body, ai_state) values ($1, $2, $3, 'nội dung', 'ANSWERED') returning id`, r.course, a.UserID, title).Scan(&id))
	return id
}

// drPost chèn một bài người; created_at = drBase + sec giây để thứ tự không phụ thuộc đồng hồ.
func (r *rig) drPost(a thread.Actor, tid uuid.UUID, parent *uuid.UUID, replyTo *uuid.UUID, body string, sec int) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_posts (course_id, thread_id, author_id, kind, body, parent_id, reply_to_id, created_at) values ($1, $2, $3, 'HUMAN', $4, $5, $6, $7) returning id`,
		r.course, tid, a.UserID, body, parent, replyTo, drBase.Add(time.Duration(sec)*time.Second)).Scan(&id))
	return id
}

func (r *rig) drAI(tid uuid.UUID, state string, parent, replyTo *uuid.UUID, sec int) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_posts (course_id, thread_id, kind, body, verification_state, parent_id, reply_to_id, created_at) values ($1, $2, 'AI', 'Câu AI', $3::post_verification, $4, $5, $6) returning id`,
		r.course, tid, state, parent, replyTo, drBase.Add(time.Duration(sec)*time.Second)).Scan(&id))
	return id
}

func (r *rig) drExec(q string, args ...any) {
	r.t.Helper()
	_, err := r.pool.Exec(r.t.Context(), q, args...)
	require.NoError(r.t, err)
}

func (r *rig) drGet(a thread.Actor, tid uuid.UUID, limit int) thread.ThreadView {
	r.t.Helper()
	v, err := r.svc.Get(r.t.Context(), a, r.course, tid, httpx.PageParams{Limit: limit})
	require.NoError(r.t, err)
	return v
}

func nodeIDs(ns []thread.PostNode) []uuid.UUID {
	out := make([]uuid.UUID, len(ns))
	for i, n := range ns {
		out[i] = n.ID
	}
	return out
}

func replyIDs(ps []thread.PostOut) []uuid.UUID {
	out := make([]uuid.UUID, len(ps))
	for i, p := range ps {
		out[i] = p.ID
	}
	return out
}

// TestReplyBranchGuard — US-TH-01 AC9: DB từ chối cấp thứ ba, bài cha khác câu hỏi, bài đích ngoài nhánh, và đổi cha / đích sau khi chèn.
func TestReplyBranchGuard(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid, other := r.drThread(r.sv, "A"), r.drThread(r.sv, "B")
	root := r.drPost(r.sv, tid, nil, nil, "gốc", 0)
	reply := r.drPost(r.other, tid, &root, &root, "trả lời", 1)
	reply2 := r.drPost(r.sv, tid, &root, &reply, "trả lời trả lời", 2) // cùng cấp, đích là con của nhánh
	otherRoot := r.drPost(r.sv, other, nil, nil, "gốc khác", 0)

	insert := func(parent, replyTo *uuid.UUID, tid uuid.UUID) error {
		_, err := r.pool.Exec(t.Context(), `insert into forum_posts (course_id, thread_id, author_id, kind, body, parent_id, reply_to_id) values ($1, $2, $3, 'HUMAN', 'x', $4, $5)`, r.course, tid, r.sv.UserID, parent, replyTo)
		return err
	}
	for name, c := range map[string]struct{ parent, replyTo *uuid.UUID }{
		"cấp ba (cha là một trả lời)": {&reply, &reply},
		"cha thuộc câu hỏi khác":      {&otherRoot, &otherRoot},
		"đích ngoài nhánh":            {&root, &otherRoot},
		"có cha mà không có bài đích": {&root, nil},
		"có bài đích mà không có cha": {nil, &root},
	} {
		require.Error(t, insert(c.parent, c.replyTo, tid), name)
	}
	require.NoError(t, insert(&root, &reply2, tid), "đích là một trả lời cùng nhánh")
	var pe *pgconn.PgError
	require.ErrorAs(t, insert(&reply, &reply, tid), &pe)
	require.Equal(t, "23514", pe.Code)

	_, err := r.pool.Exec(t.Context(), `update forum_posts set parent_id = $2, reply_to_id = $2 where id = $1`, reply, otherRoot)
	require.Error(t, err, "đổi cha sau khi chèn")
	_, err = r.pool.Exec(t.Context(), `update forum_posts set reply_to_id = $2 where id = $1`, reply2, root)
	require.Error(t, err, "đổi bài đích sau khi chèn")
	_, err = r.pool.Exec(t.Context(), `update forum_posts set body = 'sửa chữ' where id = $1`, reply)
	require.NoError(t, err, "sửa các cột khác vẫn được")
}

// TestReplyBranchHeadAndPaging — US-TH-01 AC3, AC4: nhánh 8 trả lời hiện 3 và đọc tiếp không trùng, không sót; 200 bình luận cấp đầu đi hết bằng con trỏ.
func TestReplyBranchHeadAndPaging(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Nhánh dài")
	root := r.drPost(r.sv, tid, nil, nil, "gốc", 0)
	var kids []uuid.UUID
	for i := range 8 {
		kids = append(kids, r.drPost(r.other, tid, &root, &root, fmt.Sprintf("tl %d", i), 10+i))
	}
	empty := r.drPost(r.sv, tid, nil, nil, "bình luận không ai trả lời", 5)

	v := r.drGet(r.other, tid, 30)
	require.Equal(t, []uuid.UUID{root, empty}, nodeIDs(v.Posts))
	n := v.Posts[0]
	require.Equal(t, kids[:3], replyIDs(n.Replies))
	require.Equal(t, 8, n.ReplyTotal)
	require.NotNil(t, n.RepliesCursor)
	require.Empty(t, v.Posts[1].Replies, "bình luận không có trả lời: mảng rỗng, không null")
	require.NotNil(t, v.Posts[1].Replies)
	require.Nil(t, v.Posts[1].RepliesCursor)
	require.Nil(t, n.PendingRest, "sinh viên không thấy số chờ duyệt")

	cur, err := httpx.ParseCursor(*n.RepliesCursor)
	require.NoError(t, err)
	var got []uuid.UUID
	for page := 0; ; page++ {
		pg, err := r.svc.Replies(t.Context(), r.other, r.course, root, httpx.PageParams{Limit: 3, Cursor: &cur})
		require.NoError(t, err)
		got = append(got, replyIDs(pg.Items)...)
		// Có trả lời mới đăng giữa chừng: đọc tiếp không bỏ sót, không trùng.
		if page == 0 {
			kids = append(kids, r.drPost(r.sv, tid, &root, &root, "mới", 30))
		}
		if pg.NextCursor == nil {
			break
		}
		cur, err = httpx.ParseCursor(*pg.NextCursor)
		require.NoError(t, err)
	}
	require.Equal(t, kids[3:], got)

	// AC4: 200 bình luận cấp đầu.
	tid2 := r.drThread(r.sv, "200 bình luận")
	for i := range 200 {
		r.drPost(r.other, tid2, nil, nil, fmt.Sprintf("c%d", i), i)
	}
	seen := map[uuid.UUID]bool{}
	var cursor *httpx.Cursor
	for {
		pg := httpx.PageParams{Limit: 100, Cursor: cursor}
		vw, err := r.svc.Get(t.Context(), r.sv, r.course, tid2, pg)
		require.NoError(t, err)
		for _, p := range vw.Posts {
			require.False(t, seen[p.ID], "trùng bài")
			seen[p.ID] = true
		}
		if vw.NextCursor == nil {
			break
		}
		c, err := httpx.ParseCursor(*vw.NextCursor)
		require.NoError(t, err)
		cursor = &c
	}
	require.Len(t, seen, 200)
}

// TestReplyPlaceholderProjection — US-TH-01 AC6, AC7, S08: bài cha xoá / ẩn / loại × còn hoặc hết trả lời, ở chi tiết, đọc tiếp và câu hay nhất; Staff, chủ bài, người khác.
func TestReplyPlaceholderProjection(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Giữ chỗ")
	author := r.other
	root := r.drPost(author, tid, nil, nil, "BÀI GỐC BÍ MẬT", 0)
	kid := r.drPost(r.sv, tid, &root, &root, "trả lời còn hiện", 1)
	alone := r.drPost(author, tid, nil, nil, "gốc không ai trả lời", 2)
	aiRoot := r.drAI(tid, "PENDING", nil, nil, 3)
	r.drPost(r.sv, tid, &aiRoot, &aiRoot, "trả lời câu AI", 4)

	gone := func(v thread.ThreadView, id uuid.UUID) (thread.PostNode, bool) {
		for _, p := range v.Posts {
			if p.ID == id {
				return p, true
			}
		}
		return thread.PostNode{}, false
	}

	// Xoá: dòng giữ chỗ khi còn trả lời, biến mất khi không còn.
	r.drExec(`update forum_posts set deleted_at = now() where id in ($1, $2)`, root, alone)
	for _, viewer := range []thread.Actor{r.sv, r.other, r.ta, r.teacher} {
		v := r.drGet(viewer, tid, 30)
		n, ok := gone(v, root)
		require.True(t, ok)
		require.Equal(t, "DELETED", *n.Gone)
		require.Nil(t, n.PostOut)
		require.Equal(t, []uuid.UUID{kid}, replyIDs(n.Replies))
		_, ok = gone(v, alone)
		require.False(t, ok, "không còn trả lời nào: biến mất")
		raw, _ := json.Marshal(v)
		require.NotContains(t, string(raw), "BÀI GỐC BÍ MẬT")
	}
	r.drExec(`update forum_posts set deleted_at = null where id in ($1, $2)`, root, alone)

	// Ẩn: Staff và chủ bài vẫn đọc được; người khác chỉ thấy dòng giữ chỗ.
	r.drExec(`update forum_posts set hidden_at = now(), hidden_reason = 'spam' where id = $1`, root)
	n, _ := gone(r.drGet(r.sv, tid, 30), root)
	require.Equal(t, "HIDDEN", *n.Gone)
	require.Nil(t, n.PostOut)
	n, _ = gone(r.drGet(author, tid, 30), root)
	require.Nil(t, n.Gone)
	require.Equal(t, "BÀI GỐC BÍ MẬT", n.Body)
	require.Equal(t, "spam", n.Hidden.Reason)
	n, _ = gone(r.drGet(r.ta, tid, 30), root)
	require.Nil(t, n.Gone)
	// Đọc tiếp nhánh có đầu đã ẩn vẫn được (TLR-7).
	pg, err := r.svc.Replies(t.Context(), r.sv, r.course, root, httpx.PageParams{Limit: 10})
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{kid}, replyIDs(pg.Items))
	r.drExec(`update forum_posts set hidden_at = null, hidden_reason = null where id = $1`, root)

	// Câu AI đã loại: sinh viên thấy «đã ẩn», Staff thấy bài và nhãn loại.
	r.drExec(`update forum_posts set verification_state = 'REJECTED' where id = $1`, aiRoot)
	n, _ = gone(r.drGet(r.sv, tid, 30), aiRoot)
	require.Equal(t, "HIDDEN", *n.Gone)
	n, _ = gone(r.drGet(r.ta, tid, 30), aiRoot)
	require.Nil(t, n.Gone)
	require.True(t, *n.Rejected)
	require.Equal(t, 1, n.ReplyTotal)

	// Hết trả lời còn hiện (người đọc không thấy): dòng giữ chỗ biến mất, Staff vẫn thấy bài.
	r.drExec(`update forum_posts set hidden_at = now(), hidden_reason = 'x', author_id = $2 where thread_id = $1 and parent_id = $3`, tid, r.teacher.UserID, aiRoot)
	_, ok := gone(r.drGet(r.sv, tid, 30), aiRoot)
	require.False(t, ok)
	_, ok = gone(r.drGet(r.ta, tid, 30), aiRoot)
	require.True(t, ok)
	_, err = r.svc.Replies(t.Context(), r.sv, r.course, aiRoot, httpx.PageParams{Limit: 10})
	require.Equal(t, 404, status(err), "nhánh không còn trả lời nào người đọc thấy được")
}

// TestReplyReadErrors — đường đọc tiếp: bài không phải cấp đầu, bài lớp khác, câu hỏi ẩn.
func TestReplyReadErrors(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Lỗi")
	root := r.drPost(r.sv, tid, nil, nil, "gốc", 0)
	kid := r.drPost(r.other, tid, &root, &root, "tl", 1)
	read := func(a thread.Actor, id uuid.UUID) error {
		_, err := r.svc.Replies(t.Context(), a, r.course, id, httpx.PageParams{Limit: 10})
		return err
	}
	require.NoError(t, read(r.other, root))
	require.Equal(t, 404, status(read(r.other, kid)), "pid không phải bài cấp đầu")
	require.Equal(t, 404, status(read(r.other, uuid.New())))
	r.drExec(`update forum_threads set hidden_at = now(), hidden_reason = 'x', hidden_by = $2 where id = $1`, tid, r.ta.UserID)
	require.Equal(t, 404, status(read(r.other, root)), "câu hỏi ẩn: người khác 404")
	require.NoError(t, read(r.sv, root), "chủ câu hỏi đọc được")
	require.NoError(t, read(r.ta, root))
}

// TestThreadPagingNoGap — S15, TLR-5: `focus` con 8/12, đầu nhánh ở trang 2, bài đích mất quyền xem; kết quả ghép theo ID không trùng.
func TestThreadPagingNoGap(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Focus")
	first := r.drPost(r.sv, tid, nil, nil, "gốc 1", 0)
	root := r.drPost(r.sv, tid, nil, nil, "gốc 2 (trang 2)", 10)
	var kids []uuid.UUID
	for i := range 12 {
		kids = append(kids, r.drPost(r.other, tid, &root, &root, fmt.Sprintf("tl %d", i), 20+i))
	}
	focus := func(a thread.Actor, id uuid.UUID, limit int) thread.ThreadView {
		v, err := r.svc.GetFocus(t.Context(), a, r.course, tid, httpx.PageParams{Limit: limit}, id)
		require.NoError(t, err)
		return v
	}

	// Con 8/12; đầu nhánh nằm ở trang 2 nên không có trong `posts` của trang đầu.
	v := focus(r.sv, kids[7], 1)
	require.Equal(t, []uuid.UUID{first}, nodeIDs(v.Posts))
	require.NotNil(t, v.NextCursor)
	require.NotNil(t, v.Focus)
	require.Equal(t, root, v.Focus.RootID)
	require.Equal(t, kids[:8], replyIDs(v.Focus.Branch.Replies), "từ đầu nhánh tới bài đích")
	require.Equal(t, 12, v.Focus.Branch.ReplyTotal)
	require.NotNil(t, v.Focus.Branch.RepliesCursor, "đọc tiếp từ đoạn đã đọc liên tục")
	cur, err := httpx.ParseCursor(*v.Focus.Branch.RepliesCursor)
	require.NoError(t, err)
	rest, err := r.svc.Replies(t.Context(), r.sv, r.course, root, httpx.PageParams{Limit: 10, Cursor: &cur})
	require.NoError(t, err)
	require.Equal(t, kids[8:], replyIDs(rest.Items))
	require.Nil(t, rest.NextCursor)

	// Trang 2 của `posts` có đầu nhánh: ghép theo ID, không nhân đôi.
	pg2, err := httpx.ParseCursor(*v.NextCursor)
	require.NoError(t, err)
	v2, err := r.svc.GetFocus(t.Context(), r.sv, r.course, tid, httpx.PageParams{Limit: 1, Cursor: &pg2}, kids[7])
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{root}, nodeIDs(v2.Posts))
	require.Equal(t, v2.Posts[0].ID, v2.Focus.RootID)

	// Bài đích là đầu nhánh, hoặc con cuối (không còn trang sau).
	require.Equal(t, root, focus(r.sv, root, 30).Focus.RootID)
	last := focus(r.sv, kids[11], 30)
	require.Equal(t, kids, replyIDs(last.Focus.Branch.Replies))
	require.Nil(t, last.Focus.Branch.RepliesCursor)

	// Bài đích mất quyền xem giữa chừng: focus null, vẫn 200. Staff vẫn thấy.
	r.drExec(`update forum_posts set hidden_at = now(), hidden_reason = 'x' where id = $1`, kids[7])
	require.Nil(t, focus(r.sv, kids[7], 30).Focus)
	require.NotNil(t, focus(r.ta, kids[7], 30).Focus)
	require.Nil(t, focus(r.sv, uuid.New(), 30).Focus, "mã không có")
	other := r.drThread(r.sv, "Câu hỏi khác")
	foreign := r.drPost(r.sv, other, nil, nil, "x", 0)
	require.Nil(t, focus(r.sv, foreign, 30).Focus, "bài của câu hỏi khác")
}

// TestThreadPagingNoGapTail — TLR-5: bài chèn sau cùng một giao dịch nhưng đặt created_at theo clock_timestamp() nằm SAU con trỏ đang giữ.
func TestThreadPagingNoGapTail(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Chờ khoá")
	q := store.New(r.pool)
	ins := func() uuid.UUID {
		p, err := q.InsertForumPost(t.Context(), store.InsertForumPostParams{CourseID: r.course, ThreadID: tid, AuthorID: &r.sv.UserID, Kind: store.PostKindHUMAN, Body: "x", VerificationState: store.PostVerificationNONE, Citations: json.RawMessage("[]")})
		require.NoError(t, err)
		return p.ID
	}
	first := ins()
	// Giao dịch mở trước, chèn sau khi giao dịch khác đã commit: created_at lấy lúc chèn, không phải lúc mở.
	tx, err := r.pool.Begin(t.Context())
	require.NoError(t, err)
	time.Sleep(20 * time.Millisecond)
	second := ins()
	var at time.Time
	require.NoError(t, tx.QueryRow(t.Context(), `select now() - interval '1 microsecond'`).Scan(&at))
	require.NoError(t, tx.Commit(t.Context()))
	v := r.drGet(r.sv, tid, 1)
	require.Equal(t, []uuid.UUID{first}, nodeIDs(v.Posts))
	cur, err := httpx.ParseCursor(*v.NextCursor)
	require.NoError(t, err)
	v, err = r.svc.Get(t.Context(), r.sv, r.course, tid, httpx.PageParams{Limit: 5, Cursor: &cur})
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{second}, nodeIDs(v.Posts))
}

// TestThreadReadBestAndMentions — câu hay nhất theo cùng phép chiếu; tag, họ tên, hậu tố trùng tên; member_id chỉ ở bài của mình; chữ cũ được mã hoá.
func TestThreadReadBestAndMentions(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	twin := r.user(svName, "STUDENT", "") // trùng tên với r.sv
	r.enroll(twin, "STUDENT", "")
	tid := r.drThread(r.sv, "Tag")
	root := r.drPost(r.sv, tid, nil, nil, "@{1} xem giúp, \\ lẻ", 0)
	kid := r.drPost(r.other, tid, &root, &root, "đáp án", 1)

	var memberID uuid.UUID
	require.NoError(t, r.pool.QueryRow(t.Context(), `select id from enrollments where course_id=$1 and user_id=$2`, r.course, twin).Scan(&memberID))
	r.drExec(`insert into forum_mentions (course_id, thread_id, post_id, user_id, slot) values ($1, $2, $3, $4, 1)`, r.course, tid, root, twin)
	r.drExec(`update forum_posts set body = '@{1} đã thoát \@{ai}', body_escaped = true where id = $1`, kid)
	r.drExec(`insert into forum_mentions (course_id, thread_id, post_id, user_id, slot) values ($1, $2, $3, $4, 1)`, r.course, tid, kid, twin)
	r.drExec(`update forum_threads set best_post_id = $2, best_by = $3, best_at = now() where id = $1`, tid, kid, r.ta.UserID)

	v := r.drGet(r.sv, tid, 30)
	require.Equal(t, `\@{1} xem giúp, \\ lẻ`, v.Posts[0].Body, "chữ cũ được mã hoá")
	require.Equal(t, "@{1} đã thoát \\@{ai}", v.Posts[0].Replies[0].Body)
	m := v.Posts[0].Mentions[0]
	require.Equal(t, svName, m.FullName)
	require.NotNil(t, m.Suffix, "hai người trùng tên có hậu tố")
	require.Equal(t, &memberID, m.MemberID, "tác giả nhận đúng mã ghi danh của người được tag")
	require.False(t, m.IsMe)
	require.Equal(t, "STUDENT", m.Role)
	require.NotEqual(t, *v.Posts[0].Author.Suffix, *m.Suffix, "hậu tố khác nhau")
	require.NotNil(t, v.BestAnswer)
	require.Equal(t, kid, v.BestAnswer.ID)
	require.Nil(t, v.BestAnswer.Mentions[0].MemberID, "bản sao câu hay nhất của người khác không lộ mã ghi danh")
	require.Equal(t, root, *v.BestAnswer.RootID, "best_answer luôn có root_id")
	require.Equal(t, &kid, v.Thread.BestPostID)
	require.True(t, v.BestAnswer.IsBest)
	require.True(t, v.Posts[0].Replies[0].IsBest)

	require.Nil(t, r.drGet(r.other, tid, 30).Posts[0].Mentions[0].MemberID, "người đọc cùng lớp không viết bài và không được tag")

	// Người được tag không phải tác giả bài gốc; chỉ nhận member_id ở bài mình viết.
	authorView := r.drGet(thread.Actor{UserID: twin, Role: r.sv.Role}, tid, 30)
	require.Nil(t, authorView.Posts[0].Mentions[0].MemberID, "bài gốc là của người khác")
	own := r.drPost(thread.Actor{UserID: twin, Role: r.sv.Role}, tid, &root, &root, "của tôi", 5)
	r.drExec(`insert into forum_mentions (course_id, thread_id, post_id, user_id, slot) values ($1, $2, $3, $4, 1)`, r.course, tid, own, r.other.UserID)
	authorView = r.drGet(thread.Actor{UserID: twin, Role: r.sv.Role}, tid, 30)
	var ownOut *thread.PostOut
	for i := range authorView.Posts[0].Replies {
		if authorView.Posts[0].Replies[i].ID == own {
			ownOut = &authorView.Posts[0].Replies[i]
		}
	}
	require.NotNil(t, ownOut.Mentions[0].MemberID)

	// Câu đã chọn bị ẩn: sinh viên best_answer = null, Staff vẫn thấy.
	r.drExec(`update forum_posts set hidden_at = now(), hidden_reason = 'x' where id = $1`, kid)
	require.Nil(t, r.drGet(r.sv, tid, 30).BestAnswer)
	require.NotNil(t, r.drGet(r.ta, tid, 30).BestAnswer)
}

// TestReplyNameSuffix — §5.8: trùng tên (bỏ khoảng trắng thừa, không phân biệt hoa thường, có phân biệt dấu) tính cả REMOVED, không tính PENDING; xếp theo enrollments.created_at.
func TestReplyNameSuffix(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	a := r.student("Trần  Bình")
	b := r.student("trần bình")
	c := r.student("Trần Bính") // khác dấu: không trùng
	d := r.student("Trần Bình")
	r.drExec(`update enrollments set status = 'REMOVED', removed_at = now() where course_id = $1 and user_id = $2`, r.course, d.UserID)
	pendingUser := r.user("Trần Bình", "STUDENT", "")
	r.drExec(`insert into enrollments (course_id, user_id, role_in_course, status, joined_via) values ($1, $2, 'STUDENT', 'PENDING', 'CODE')`, r.course, pendingUser)
	tid := r.drThread(a, "Trùng tên")
	pa := r.drPost(a, tid, nil, nil, "a", 0)
	pb := r.drPost(b, tid, nil, nil, "b", 1)
	pc := r.drPost(c, tid, nil, nil, "c", 2)
	pd := r.drPost(d, tid, nil, nil, "d", 3)
	got := map[uuid.UUID]*string{}
	for _, p := range r.drGet(r.sv, tid, 30).Posts {
		got[p.ID] = p.Author.Suffix
	}
	require.Equal(t, "A", *got[pa])
	require.Equal(t, "B", *got[pb])
	require.Nil(t, got[pc])
	require.Equal(t, "C", *got[pd], "thành viên đã rời lớp vẫn giữ hậu tố")
}

// TestReplyAskVisibility — §6.4: SKIPPED chỉ người đã tag và Staff; Staff thêm lý do nội bộ; công tắc tắt thì không Thử lại.
func TestReplyAskVisibility(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Hỏi AI")
	root := r.drPost(r.sv, tid, nil, nil, "gốc", 0)
	asked := r.drPost(r.other, tid, &root, &root, "@AI giúp", 1)
	r.drExec(`update forum_posts set ask_state = 'SKIPPED', ask_skip_reason = 'LLM_UNAVAILABLE', ask_at = now(), ask_attempt_id = uuidv7() where id = $1`, asked)

	ask := func(a thread.Actor) *thread.Ask {
		return r.drGet(a, tid, 30).Posts[0].Replies[0].Ask
	}
	require.Nil(t, ask(r.sv), "người khác không thấy bài bị bỏ qua")
	got := ask(r.other)
	require.Equal(t, "UNAVAILABLE", *got.Notice)
	require.Empty(t, got.SkipReason)
	require.False(t, got.CanRetry, "THREAD_ASK_AI_ENABLED mặc định tắt")
	require.Equal(t, "LLM_UNAVAILABLE", ask(r.ta).SkipReason)

	r.svc.AskAIEnabled = true
	require.True(t, ask(r.other).CanRetry)
	require.False(t, ask(r.ta).CanRetry, "Staff chỉ thử lại bài mình tag")

	// PENDING quá 10 phút đọc ra như LLM_UNAVAILABLE (TLR-13).
	r.drExec(`update forum_posts set ask_state = 'PENDING', ask_skip_reason = null, ask_at = now() - interval '11 minutes' where id = $1`, asked)
	require.Equal(t, "SKIPPED", ask(r.other).State)
	r.drExec(`update forum_posts set ask_at = now() where id = $1`, asked)
	require.Equal(t, "PENDING", ask(r.sv).State, "còn hiệu lực: mọi người thấy")
}

// TestReplyCountRecountBump — TLR-6, B-3: BumpForumThread và ThreadRecountReplies đếm lại, không cộng dồn: ẩn rồi xoá cùng một bài không trừ hai lần.
func TestReplyCountRecountBump(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Đếm")
	q := store.New(r.pool)
	count := func() int { return r.count(`select reply_count from forum_threads where id=$1`, tid) }
	root := r.drPost(r.sv, tid, nil, nil, "gốc", 0)
	k1 := r.drPost(r.other, tid, &root, &root, "1", 1)
	r.drPost(r.other, tid, &root, &root, "2", 2)
	ai := r.drAI(tid, "PENDING", nil, nil, 3)
	require.NoError(t, q.BumpForumThread(t.Context(), store.BumpForumThreadParams{CourseID: r.course, ID: tid}))
	require.Equal(t, 4, count(), "tính cả trong nhánh")

	recount := func() {
		require.NoError(t, q.ThreadRecountReplies(t.Context(), store.ThreadRecountRepliesParams{CourseID: r.course, ID: tid}))
	}
	r.drExec(`update forum_posts set hidden_at = now(), hidden_reason = 'x' where id = $1`, k1)
	r.drExec(`update forum_posts set deleted_at = now() where id = $1`, k1) // ẩn rồi xoá
	recount()
	require.Equal(t, 3, count())
	r.drExec(`update forum_posts set verification_state = 'REJECTED' where id = $1`, ai) // loại
	r.drExec(`update forum_posts set hidden_at = now(), hidden_reason = 'x' where id = $1`, ai)
	recount()
	require.Equal(t, 2, count(), "loại rồi ẩn không trừ hai lần")
	r.drExec(`update forum_posts set hidden_at = null, hidden_reason = null where id = $1`, ai)
	recount()
	require.Equal(t, 2, count(), "bỏ ẩn câu AI đã loại: vẫn không tính")
	recount()
	require.Equal(t, 2, count(), "chạy lại cho cùng kết quả")
}

// TestPostViewByID — B-4: duyệt câu AI ở câu hỏi có hơn 500 bài không còn báo «không tìm thấy».
func TestPostViewByID(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.drThread(r.sv, "Nhiều bài")
	r.drExec(`insert into forum_posts (course_id, thread_id, author_id, kind, body, created_at)
	          select $1, $2, $3, 'HUMAN', 'b' || g, $4::timestamptz + g * interval '1 second' from generate_series(1, 520) g`, r.course, tid, r.sv.UserID, drBase)
	ai := r.drAI(tid, "PENDING", nil, nil, 600)
	out, err := r.svc.Decide(t.Context(), r.ta, r.course, ai, thread.Verify, "", 0)
	require.NoError(t, err)
	require.Equal(t, ai, out.ID)
	require.Equal(t, "VERIFIED", *out.Verification)
}

// TestThreadListFlags — §6.6: answer_state theo câu AI ĐẦU, has_best_answer, awaiting_staff (không tính OUT_OF_SCOPE), ai_pending_count chỉ Staff, bộ lọc state.
func TestThreadListFlags(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	list := func(a thread.Actor, state string) map[uuid.UUID]thread.ThreadRow {
		pg, err := r.svc.List(t.Context(), a, r.course, thread.Filter{State: state}, httpx.PageParams{Limit: 50})
		require.NoError(t, err)
		out := map[uuid.UUID]thread.ThreadRow{}
		for _, row := range pg.Items {
			out[row.ID] = row
		}
		return out
	}
	// A: câu AI đầu đã xác nhận, câu AI trong nhánh đang chờ. B: không có câu AI đầu còn hiệu lực, có câu hay nhất. C: bị bỏ qua (QUOTA). D: bị bỏ qua (OUT_OF_SCOPE). E: câu AI đầu bị loại, chỉ có câu AI chờ trong nhánh.
	a, b, c, d, e := r.drThread(r.sv, "A"), r.drThread(r.sv, "B"), r.drThread(r.sv, "C"), r.drThread(r.sv, "D"), r.drThread(r.sv, "E")
	ra := r.drPost(r.sv, a, nil, nil, "gốc", 0)
	r.drAI(a, "VERIFIED", nil, nil, 1)
	r.drAI(a, "PENDING", &ra, &ra, 2)
	rb := r.drPost(r.other, b, nil, nil, "hay", 0)
	r.drExec(`update forum_threads set ai_state = 'SKIPPED', ai_skip_reason = 'NO_CONTEXT', best_post_id = $2, best_by = $3, best_at = now() where id = $1`, b, rb, r.ta.UserID)
	r.drExec(`update forum_threads set ai_state = 'SKIPPED', ai_skip_reason = 'QUOTA' where id = $1`, c)
	r.drExec(`update forum_threads set ai_state = 'SKIPPED', ai_skip_reason = 'OUT_OF_SCOPE' where id = $1`, d)
	re := r.drPost(r.sv, e, nil, nil, "gốc", 0)
	r.drAI(e, "REJECTED", nil, nil, 1)
	r.drAI(e, "PENDING", &re, &re, 2)

	sv := list(r.other, "")
	require.Equal(t, "VERIFIED", *sv[a].AnswerState)
	require.True(t, sv[b].HasBestAnswer)
	require.False(t, sv[a].HasBestAnswer)
	require.True(t, sv[b].AwaitingStaff, "NO_CONTEXT cũng chờ giảng viên")
	require.True(t, sv[c].AwaitingStaff)
	require.False(t, sv[d].AwaitingStaff, "OUT_OF_SCOPE không thành việc của Staff (T-8)")
	require.Nil(t, sv[e].AnswerState, "câu AI đầu đã loại (sinh viên không thấy) và câu AI trong nhánh không tính")
	require.Nil(t, sv[a].AIPendingCount, "sinh viên không thấy số chờ duyệt")

	st := list(r.ta, "")
	require.Equal(t, int32(1), *st[a].AIPendingCount, "câu AI trong nhánh được đếm")
	require.Equal(t, int32(1), *st[e].AIPendingCount)
	require.Equal(t, "REJECTED", *st[e].AnswerState)

	ids := func(m map[uuid.UUID]thread.ThreadRow) []uuid.UUID {
		var out []uuid.UUID
		for id := range m {
			out = append(out, id)
		}
		return out
	}
	require.ElementsMatch(t, []uuid.UUID{a, e}, ids(list(r.ta, "pending")), "pending: có câu AI nào chờ, kể cả trong nhánh")
	require.ElementsMatch(t, []uuid.UUID{a, b}, ids(list(r.ta, "verified")), "verified: câu AI đầu đã xác nhận hoặc có câu hay nhất")
	require.ElementsMatch(t, []uuid.UUID{c, d, e}, ids(list(r.ta, "none")), "none: không có câu AI đầu còn hiệu lực và chưa có câu hay nhất")
}

// TestReplyAskCanRetryHidden — G1, US-TH-05 AC25: bài hoặc câu hỏi đang ẩn thì `can_retry` false ở cả đường Get và Replies (Thử lại sẽ trả 404).
func TestReplyAskCanRetryHidden(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	r.svc.AskAIEnabled = true
	tid := r.drThread(r.sv, "Hỏi AI")
	root := r.drPost(r.other, tid, nil, nil, "gốc", 0)
	asked := r.drPost(r.sv, tid, &root, &root, "@AI giúp", 1)
	r.drExec(`update forum_posts set ask_state = 'SKIPPED', ask_skip_reason = 'LLM_UNAVAILABLE', ask_at = now(), ask_attempt_id = uuidv7() where id = $1`, asked)

	canRetry := func() (get, replies bool) {
		pg, err := r.svc.Replies(t.Context(), r.sv, r.course, root, httpx.PageParams{Limit: 10})
		require.NoError(t, err)
		require.Len(t, pg.Items, 1)
		return r.drGet(r.sv, tid, 30).Posts[0].Replies[0].Ask.CanRetry, pg.Items[0].Ask.CanRetry
	}
	g, p := canRetry()
	require.True(t, g && p, "bài hiện")

	r.drExec(`update forum_posts set hidden_at = now(), hidden_reason = 'x' where id = $1`, asked)
	g, p = canRetry()
	require.False(t, g || p, "bài ẩn")

	r.drExec(`update forum_posts set hidden_at = null, hidden_reason = null where id = $1`, asked)
	r.drExec(`update forum_threads set hidden_at = now(), hidden_reason = 'x' where id = $1`, tid)
	g, p = canRetry()
	require.False(t, g || p, "câu hỏi ẩn")
}
