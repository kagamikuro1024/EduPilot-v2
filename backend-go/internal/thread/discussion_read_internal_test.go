package thread

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/httpapi/httpx"
	"github.com/edupilot/backend-go/internal/store"
)

// Đọc Threads theo nhánh (SRS §5.7, §6.3, §6.4): phần thuần Go của phép chiếu theo người đọc. Phần SQL chạy ở discussion_read_test.go (cần container).

func TestBodyOut(t *testing.T) {
	t.Parallel()
	yes := true
	// Chữ cũ (body_escaped NULL) của người: mã hoá như chữ thường để giao diện không dựng tag từ dấu có sẵn.
	require.Equal(t, `\@{1} x`, bodyOut(store.PostKindHUMAN, "@{1} x", nil))
	require.Equal(t, `\@{1} x`, bodyOut(store.PostKindHUMAN, `\@{1} x`, &yes))
	require.Equal(t, `@{1} x`, bodyOut(store.PostKindHUMAN, "@{1} x", &yes), "đã thoát từ lúc lưu: giữ nguyên, kể cả dấu tag thật")
	// Câu AI và bản Staff sửa: chữ thường, không dịch dấu.
	require.Equal(t, "@{1} \\ x", bodyOut(store.PostKindAI, "@{1} \\ x", nil))
}

func TestAskView(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	at := now.Add(-time.Minute)
	old := now.Add(-11 * time.Minute)
	pending, answered, skipped := store.ThreadAiStatePENDING, store.ThreadAiStateANSWERED, store.ThreadAiStateSKIPPED
	str := func(s string) *string { return &s }
	view := func(state *store.ThreadAiState, reason *string, askAt time.Time, author, staff, enabled bool) *Ask {
		return askView(state, reason, &askAt, now, author, staff, enabled)
	}

	require.Nil(t, askView(nil, nil, nil, now, true, true, true), "bài không gọi AI")
	require.Equal(t, &Ask{State: "PENDING"}, view(&pending, nil, at, false, false, true), "mọi người thấy PENDING")
	require.Equal(t, &Ask{State: "ANSWERED"}, view(&answered, nil, at, false, false, true))

	// SKIPPED: chỉ người đã tag và Staff; người khác nhận null.
	require.Nil(t, view(&skipped, str("LLM_UNAVAILABLE"), at, false, false, true))
	require.Equal(t, &Ask{State: "SKIPPED", Notice: str("UNAVAILABLE"), CanRetry: true}, view(&skipped, str("LLM_UNAVAILABLE"), at, true, false, true))
	require.Equal(t, &Ask{State: "SKIPPED", Notice: str("UNAVAILABLE"), CanRetry: false}, view(&skipped, str("LLM_UNAVAILABLE"), at, true, false, false), "công tắc tắt: không Thử lại (S16)")
	for reason, notice := range map[string]string{"QUOTA": "OUT_OF_TURNS", "THREAD_CAP": "OUT_OF_TURNS", "OUT_OF_SCOPE": "NOT_FOUND", "NO_CONTEXT": "NOT_FOUND", "LOW_SCORE": "NOT_FOUND", "SYSTEM_CAP": "UNAVAILABLE"} {
		got := view(&skipped, str(reason), at, true, false, true)
		require.Equal(t, notice, *got.Notice, reason)
		require.Equal(t, reason == "SYSTEM_CAP", got.CanRetry, reason)
		require.Empty(t, got.SkipReason, "sinh viên không thấy lý do nội bộ")
	}
	// Staff thấy lý do nội bộ, nhưng chỉ Thử lại được bài mình tag.
	got := view(&skipped, str("QUOTA"), at, false, true, true)
	require.Equal(t, "QUOTA", got.SkipReason)
	require.False(t, got.CanRetry)

	// PENDING quá 10 phút đọc ra như LLM_UNAVAILABLE và cho Thử lại (TLR-13).
	stuck := view(&pending, nil, old, true, false, true)
	require.Equal(t, &Ask{State: "SKIPPED", Notice: str("UNAVAILABLE"), CanRetry: true}, stuck)
	require.Nil(t, view(&pending, nil, old, false, false, true), "quá hạn đọc như SKIPPED: người khác không thấy")
}

func rowOf(a Actor, mod func(*postRow)) postRow {
	r := postRow{ID: uuid.New(), ThreadID: uuid.New(), AuthorID: &a.UserID, Kind: store.PostKindHUMAN, Body: "nội dung", Verification: store.PostVerificationNONE,
		Version: 1, CreatedAt: time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC)}
	if mod != nil {
		mod(&r)
	}
	return r
}

func TestPostVisible(t *testing.T) {
	t.Parallel()
	owner := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	other := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	ta := Actor{UserID: uuid.New(), Role: auth.RoleTA}
	now := time.Now()
	for name, c := range map[string]struct {
		mod                 func(*postRow)
		owner, other, staff bool
	}{
		"bình thường": {nil, true, true, true},
		"đã xoá":      {func(r *postRow) { r.DeletedAt = &now }, false, false, false},
		"đang ẩn":     {func(r *postRow) { r.HiddenAt = &now }, true, false, true},
		"câu AI đã loại": {func(r *postRow) {
			r.Kind, r.AuthorID, r.Verification = store.PostKindAI, nil, store.PostVerificationREJECTED
		}, false, false, true},
		"câu AI đang chờ": {func(r *postRow) {
			r.Kind, r.AuthorID, r.Verification = store.PostKindAI, nil, store.PostVerificationPENDING
		}, true, true, true},
		"AI loại và đã ẩn": {func(r *postRow) {
			r.Kind, r.AuthorID, r.Verification, r.HiddenAt = store.PostKindAI, nil, store.PostVerificationREJECTED, &now
		}, false, false, true},
	} {
		r := rowOf(owner, c.mod)
		require.Equal(t, c.owner, r.visibleTo(owner), name+" / chủ")
		require.Equal(t, c.other, r.visibleTo(other), name+" / người khác")
		require.Equal(t, c.staff, r.visibleTo(ta), name+" / Staff")
	}
}

func projectorOf(a Actor, people map[uuid.UUID]person) *projector {
	return &projector{a: a, now: time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC), askEnabled: true, people: people, targets: map[uuid.UUID]postRow{}, mentions: map[uuid.UUID][]store.ThreadMentionsReadRow{}}
}

func keys(t *testing.T, v any) map[string]json.RawMessage {
	t.Helper()
	raw, err := json.Marshal(v)
	require.NoError(t, err)
	var m map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(raw, &m))
	return m
}

// TestPlaceholderShape — S08: dòng giữ chỗ chỉ có id, gone; đầu nhánh thêm replies, reply_total, replies_cursor (và pending_rest cho Staff). Không tên, nội dung, tag, đích, trạng thái AI, lý do ẩn.
func TestPlaceholderShape(t *testing.T) {
	t.Parallel()
	author := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	viewer := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	staff := Actor{UserID: uuid.New(), Role: auth.RoleTeacher}
	now := time.Now()
	people := map[uuid.UUID]person{author.UserID: {Name: "Lê Chi", UserRole: "STUDENT"}, viewer.UserID: {Name: "An", UserRole: "STUDENT"}}
	reply := rowOf(viewer, func(r *postRow) { r.ParentID = new(uuid.UUID) })
	for name, mod := range map[string]func(*postRow){
		"xoá": func(r *postRow) { r.DeletedAt = &now },
		"ẩn":  func(r *postRow) { r.HiddenAt, r.HiddenReason = &now, new("spam") },
	} {
		root := rowOf(author, mod)
		root.Body = "BÍ MẬT @{1}"
		b := &branchData{rows: []postRow{reply}, total: 1}

		got := projectorOf(viewer, people).node(root, b)
		k := keys(t, got)
		require.ElementsMatch(t, []string{"id", "gone", "replies", "reply_total", "replies_cursor"}, mapKeys(k), name)
		require.JSONEq(t, map[string]string{"xoá": `"DELETED"`, "ẩn": `"HIDDEN"`}[name], string(k["gone"]))
		require.Equal(t, "null", string(k["replies_cursor"]))

		raw, _ := json.Marshal(got)
		require.NotContains(t, string(raw), "BÍ MẬT")
		require.NotContains(t, string(raw), "Lê Chi", "tên người viết bài đã mất chỉ còn ở trả lời")

		// Staff: bài ẩn vẫn đọc được, bài xoá vẫn là dòng giữ chỗ và có pending_rest.
		sk := keys(t, projectorOf(staff, people).node(root, b))
		if name == "xoá" {
			require.ElementsMatch(t, []string{"id", "gone", "replies", "reply_total", "replies_cursor", "pending_rest"}, mapKeys(sk))
		} else {
			require.Contains(t, sk, "body")
			require.JSONEq(t, "null", string(sk["gone"]))
		}
	}
}

func mapKeys(m map[string]json.RawMessage) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

// TestNodeProjection — bài còn hiện: chữ cũ được mã hoá, đầu nhánh có replies, trả lời không có trường nhánh, member_id chỉ ở bài của mình.
func TestNodeProjection(t *testing.T) {
	t.Parallel()
	me := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	chi := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	memberID, chiMember := uuid.New(), uuid.New()
	people := map[uuid.UUID]person{
		me.UserID:  {Name: "An", UserRole: "STUDENT", CourseRole: "STUDENT", MemberID: &memberID},
		chi.UserID: {Name: "Chi", UserRole: "STUDENT", CourseRole: "STUDENT", MemberID: &chiMember, Suffix: new("B")},
	}
	root := rowOf(chi, func(r *postRow) { r.Body = "dùng @{1} là chữ" })
	mine := rowOf(me, func(r *postRow) {
		r.ParentID, r.ReplyToID = &root.ID, &root.ID
		r.Body = "@{1}"
		r.BodyEscaped = new(true)
	})
	other := rowOf(chi, func(r *postRow) { r.ParentID, r.ReplyToID = &root.ID, &mine.ID })
	p := projectorOf(me, people)
	p.targets[root.ID], p.targets[mine.ID] = root, mine
	p.mentions[mine.ID] = []store.ThreadMentionsReadRow{{PostID: &mine.ID, Slot: 1, UserID: chi.UserID}}

	n := p.node(root, &branchData{rows: []postRow{mine, other}, total: 2})
	require.Equal(t, `dùng \@{1} là chữ`, n.Body, "chữ cũ mã hoá")
	require.Nil(t, n.RootID, "bài cấp đầu: root_id null")
	nk := keys(t, n)
	require.ElementsMatch(t, []string{"id", "gone", "kind", "author", "body", "verification_state", "citations", "version", "created_at", "hidden", "edited", "root_id", "reply_to", "mentions", "ask", "is_best",
		"replies", "reply_total", "replies_cursor"}, mapKeys(nk), "bài còn hiện: PostOut trải phẳng, mỗi khoá một lần")
	require.JSONEq(t, `"`+root.ID.String()+`"`, string(nk["id"]))
	require.Equal(t, "null", string(nk["gone"]))
	require.Len(t, n.Replies, 2)
	require.Equal(t, 2, n.ReplyTotal)
	require.Nil(t, n.RepliesCursor)

	r1, r2 := n.Replies[0], n.Replies[1]
	require.Equal(t, root.ID, *r1.RootID)
	require.Equal(t, "@{1}", r1.Body, "đã thoát từ lúc lưu: giữ nguyên")
	// r1 là bài của người đọc: có member_id của người được tag, để sửa lại được.
	require.Equal(t, []MentionOut{{Slot: 1, FullName: "Chi", Suffix: new("B"), Role: "STUDENT", IsMe: false, MemberID: &chiMember}}, r1.Mentions)
	// Cùng bài đó nhìn từ người khác: không có member_id.
	pc := projectorOf(chi, people)
	pc.mentions = p.mentions
	pc.targets = p.targets
	require.Nil(t, pc.postOut(mine).Mentions[0].MemberID)
	require.Equal(t, &ReplyTo{ID: root.ID, Kind: "HUMAN", FullName: new("Chi"), Suffix: new("B")}, r1.ReplyTo)
	require.Equal(t, &ReplyTo{ID: mine.ID, Kind: "HUMAN", FullName: new("An")}, r2.ReplyTo)

	// member_id chỉ có khi bài là của người đọc, để sửa lại được.
	self := rowOf(me, nil)
	require.Empty(t, p.postOut(self).Mentions)
	p.mentions[self.ID] = []store.ThreadMentionsReadRow{{PostID: &self.ID, Slot: 1, UserID: me.UserID}}
	got := p.postOut(self)
	require.Equal(t, &memberID, got.Mentions[0].MemberID)
	require.True(t, got.Mentions[0].IsMe)
}

// TestReplyToGone — bài đích không còn thấy được thì chỉ giữ ID đích và gone, không mang tên hay tag (S08).
func TestReplyToGone(t *testing.T) {
	t.Parallel()
	viewer := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	author := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	now := time.Now()
	root := rowOf(author, nil)
	target := rowOf(author, func(r *postRow) { r.ParentID, r.ReplyToID = &root.ID, &root.ID; r.HiddenAt = &now })
	reply := rowOf(viewer, func(r *postRow) { r.ParentID, r.ReplyToID = &root.ID, &target.ID })
	p := projectorOf(viewer, map[uuid.UUID]person{author.UserID: {Name: "Chi"}, viewer.UserID: {Name: "An"}})
	p.targets[target.ID] = target
	got := p.postOut(reply)
	require.Equal(t, &ReplyTo{ID: target.ID, Gone: true}, got.ReplyTo)
	raw, _ := json.Marshal(got.ReplyTo)
	require.JSONEq(t, `{"id":"`+target.ID.String()+`","gone":true}`, string(raw))

	// Đích là câu AI: không tên.
	ai := rowOf(author, func(r *postRow) {
		r.Kind, r.AuthorID, r.Verification, r.ParentID, r.ReplyToID = store.PostKindAI, nil, store.PostVerificationPENDING, &root.ID, &root.ID
	})
	p.targets[ai.ID] = ai
	reply.ReplyToID = &ai.ID
	require.Equal(t, &ReplyTo{ID: ai.ID, Kind: "AI"}, p.postOut(reply).ReplyTo)
}

// TestBranchCursor — con trỏ nhánh đi từ đoạn đã đọc liên tục (S15): sau trả lời cuối đã hiện; hết thì null. pending_rest chỉ Staff, chỉ tính câu AI chờ NGOÀI phần đã hiện.
func TestBranchCursor(t *testing.T) {
	t.Parallel()
	author := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	staff := Actor{UserID: uuid.New(), Role: auth.RoleTA}
	root := rowOf(author, nil)
	var shown []postRow
	for i := range 3 {
		shown = append(shown, rowOf(author, func(r *postRow) {
			r.ParentID, r.ReplyToID = &root.ID, &root.ID
			r.CreatedAt = r.CreatedAt.Add(time.Duration(i) * time.Second)
		}))
	}
	shownAI := rowOf(author, func(r *postRow) {
		r.Kind, r.AuthorID, r.Verification = store.PostKindAI, nil, store.PostVerificationPENDING
		r.ParentID, r.ReplyToID = &root.ID, &root.ID
	})
	shown[1] = shownAI
	people := map[uuid.UUID]person{author.UserID: {Name: "Chi"}}

	sn := projectorOf(staff, people).node(root, &branchData{rows: shown, total: 8, pending: 3})
	require.Equal(t, 8, sn.ReplyTotal)
	require.Equal(t, httpx.EncodeCursor(shown[2].CreatedAt, shown[2].ID.String()), *sn.RepliesCursor)
	require.Equal(t, 2, *sn.PendingRest, "3 câu chờ, 1 đã hiện")

	st := projectorOf(author, people).node(root, &branchData{rows: shown, total: 8, pending: 3})
	require.NotNil(t, st.RepliesCursor)
	require.Nil(t, st.PendingRest, "sinh viên không thấy số chờ duyệt")
	require.NotContains(t, keys(t, st), "pending_rest")

	full := projectorOf(staff, people).node(root, &branchData{rows: shown, total: 3, pending: 1})
	require.Nil(t, full.RepliesCursor)
	require.Equal(t, 0, *full.PendingRest)
}

func TestFocusCut(t *testing.T) {
	t.Parallel()
	a := Actor{UserID: uuid.New()}
	mk := func(n int) []postRow {
		var rows []postRow
		for range n {
			rows = append(rows, rowOf(a, nil))
		}
		return rows
	}
	rows := mk(12)
	require.Equal(t, rows[:8], focusCut(rows, rows[7].ID), "con 8/12: từ đầu nhánh tới bài đích")
	require.Equal(t, rows, focusCut(rows, rows[11].ID))
	require.Equal(t, rows, focusCut(rows, uuid.New()), "đích sau vị trí 100 hoặc không có: mở nhánh, không cắt")
	require.Equal(t, rows[:1], focusCut(rows, rows[0].ID))
}

// TestMentionOmitName — TLR-17: sau omitName JSON không còn khoá full_name, suffix (không chỉ null); khoá khác giữ nguyên.
func TestMentionOmitName(t *testing.T) {
	t.Parallel()
	id := uuid.New()
	m := MentionOut{Slot: 2, FullName: "Trần Bình", Suffix: new("A"), Role: "STUDENT", IsMe: true, MemberID: &id}
	full := keys(t, m)
	require.ElementsMatch(t, []string{"slot", "full_name", "suffix", "role", "is_me", "member_id"}, mapKeys(full))

	m.omitName()
	require.Empty(t, m.FullName)
	require.Nil(t, m.Suffix)
	raw, err := json.Marshal(PostOut{Mentions: []MentionOut{m}})
	require.NoError(t, err)
	require.NotContains(t, string(raw), "full_name")
	require.NotContains(t, string(raw), "suffix")
	require.NotContains(t, string(raw), "Trần Bình")
	require.ElementsMatch(t, []string{"slot", "role", "is_me", "member_id"}, mapKeys(keys(t, m)))
}

func TestPersonSuffix(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		rank, count int64
		want        string
	}{{1, 1, ""}, {1, 2, "A"}, {2, 2, "B"}, {26, 30, "Z"}, {27, 30, "AA"}, {52, 60, "AZ"}, {53, 60, "BA"}} {
		got := suffixOf(&c.rank, &c.count)
		if c.want == "" {
			require.Nil(t, got)
			continue
		}
		require.Equal(t, c.want, *got)
	}
	require.Nil(t, suffixOf(nil, nil), "không có enrollment")
}

// TestPostOutCanRetryHidden — G1: bài hoặc câu hỏi đang ẩn thì Thử lại trả 404 (retryCandidate), nên đường đọc không được báo `can_retry`.
func TestPostOutCanRetryHidden(t *testing.T) {
	t.Parallel()
	owner := Actor{UserID: uuid.New(), Role: auth.RoleStudent}
	now := time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC)
	skipped := store.ThreadAiStateSKIPPED
	reason := "LLM_UNAVAILABLE"
	row := func(hidden bool) postRow {
		return rowOf(owner, func(r *postRow) {
			r.AskState, r.AskSkipReason, r.AskAt = &skipped, &reason, &now
			if hidden {
				r.HiddenAt = &now
			}
		})
	}
	for name, c := range map[string]struct {
		postHidden, threadHidden, want bool
	}{
		"hiện":          {false, false, true},
		"bài ẩn":        {true, false, false},
		"câu hỏi ẩn":    {false, true, false},
		"cả hai đều ẩn": {true, true, false},
	} {
		p := projectorOf(owner, map[uuid.UUID]person{})
		p.threadHidden = c.threadHidden
		got := p.postOut(row(c.postHidden))
		require.NotNil(t, got.Ask, name)
		require.Equal(t, c.want, got.Ask.CanRetry, name)
		require.Equal(t, "SKIPPED", got.Ask.State, name)
	}
}
