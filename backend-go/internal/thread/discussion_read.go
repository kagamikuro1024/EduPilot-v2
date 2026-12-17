package thread

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shopspring/decimal"

	"github.com/edupilot/backend-go/internal/forumbody"
	"github.com/edupilot/backend-go/internal/httpapi/httpx"
	"github.com/edupilot/backend-go/internal/store"
)

// Đọc Threads theo nhánh một cấp (SRS FEAT-thread-discussion §6.3, §6.4). Một phép chiếu theo người đọc cho MỌI góc đọc: chi tiết, `focus`, câu hay nhất, tải tiếp nhánh (S08).

const (
	askPendingTTL = 10 * time.Minute // PENDING quá hạn đọc như LLM_UNAVAILABLE (TLR-13)
	branchHead    = 3                // trả lời hiện sẵn dưới mỗi bình luận cấp đầu
	focusMax      = 100              // trả lời tối đa của nhánh `focus`
)

// bodyOut: bài của người trả dạng đã thoát (chữ cũ thì mã hoá, forumbody.Escaped), câu AI và bản Staff sửa trả chữ thường.
func bodyOut(kind store.PostKind, body string, escaped *bool) string {
	if kind != store.PostKindHUMAN {
		return body
	}
	return forumbody.Escaped(body, escaped)
}

const previewLen = 160

// previewOf dựng đoạn xem trước của câu hỏi: cách đọc «hiển thị» (tag → họ tên kèm hậu tố), rồi mới cắt (§5.7).
func previewOf(body string, escaped *bool, tags []MentionOut) string {
	return forumbody.Cut(DisplayBody(body, escaped, tags), previewLen)
}

// ---- JSON ---------------------------------------------------------------------------------------------------------------------------

// MentionOut là một tag. `member_id` chỉ có khi bài là của người đọc, để sửa lại được (§6.4).
type MentionOut struct {
	Slot     int        `json:"slot"`
	FullName string     `json:"full_name"`
	Suffix   *string    `json:"suffix"`
	Role     string     `json:"role"`
	IsMe     bool       `json:"is_me"`
	MemberID *uuid.UUID `json:"member_id,omitempty"`

	hideName bool
}

// omitName bỏ họ tên và hậu tố khỏi cả struct lẫn JSON (không có khoá `full_name`, `suffix`). Phản hồi `201` của đường đăng gọi nó: lớp idempotency lưu nguyên phản hồi
// nên bảng đó không được giữ họ tên người được tag; máy khách vừa gửi nên đã biết tên (TLR-17).
func (m *MentionOut) omitName() {
	m.FullName, m.Suffix, m.hideName = "", nil, true
}

// MarshalJSON bỏ hẳn `full_name`, `suffix` sau omitName.
func (m MentionOut) MarshalJSON() ([]byte, error) {
	type plain MentionOut // cùng khoá JSON, không kế thừa MarshalJSON
	if !m.hideName {
		return json.Marshal(plain(m))
	}
	return json.Marshal(struct {
		Slot     int        `json:"slot"`
		Role     string     `json:"role"`
		IsMe     bool       `json:"is_me"`
		MemberID *uuid.UUID `json:"member_id,omitempty"`
	}{m.Slot, m.Role, m.IsMe, m.MemberID})
}

// DisplayName là họ tên kèm hậu tố trùng tên, dùng khi dựng chữ hiển thị từ `@{slot}`.
func (m MentionOut) DisplayName() string {
	if m.Suffix == nil {
		return m.FullName
	}
	return m.FullName + " (" + *m.Suffix + ")"
}

// ReplyTo là bài được trả lời. Bài đích không còn thấy được thì chỉ có `id` và `gone` (S08).
type ReplyTo struct {
	ID       uuid.UUID `json:"id"`
	Kind     string    `json:"kind,omitempty"`
	FullName *string   `json:"full_name,omitempty"`
	Suffix   *string   `json:"suffix,omitempty"`
	Gone     bool      `json:"gone,omitempty"`
}

// Ask là trạng thái gọi `@AI` của một bài (§6.4). `skip_reason` chỉ Staff.
type Ask struct {
	State      string  `json:"state"`
	Notice     *string `json:"notice"`
	CanRetry   bool    `json:"can_retry"`
	SkipReason string  `json:"skip_reason,omitempty"`
}

// Branch là phần nhánh của bình luận cấp đầu (kể cả dòng giữ chỗ).
type Branch struct {
	Replies       []PostOut `json:"replies"`
	ReplyTotal    int       `json:"reply_total"`
	RepliesCursor *string   `json:"replies_cursor"`
	PendingRest   *int      `json:"pending_rest,omitempty"` // chỉ Staff
}

// PostNode là một mục của `posts`: bài còn hiện (PostOut trải phẳng) hoặc dòng giữ chỗ chỉ có `id`, `gone`.
type PostNode struct {
	ID   uuid.UUID `json:"id"`
	Gone *string   `json:"gone"` // DELETED | HIDDEN | null
	*PostOut
	*Branch
}

// FocusOut là nhánh chứa bài được mở từ chuông.
type FocusOut struct {
	RootID uuid.UUID `json:"root_id"`
	Branch PostNode  `json:"branch"`
}

func noticeOf(reason string) *string {
	n := "UNAVAILABLE"
	switch reason {
	case SkipQuota, "THREAD_CAP":
		n = "OUT_OF_TURNS"
	case SkipOutOfScope, SkipNoContext, SkipLowScore:
		n = "NOT_FOUND"
	}
	return &n
}

// Lý do ghi ở bảng 5.5 mà đường đọc phân biệt.
const (
	SkipQuota      = "QUOTA"
	SkipOutOfScope = "OUT_OF_SCOPE"
	SkipSystemCap  = "SYSTEM_CAP"
)

// askView: PENDING và ANSWERED mọi người thấy; SKIPPED chỉ người đã tag và Staff. PENDING quá 10 phút đọc ra như LLM_UNAVAILABLE. Chỉ người tag được Thử lại, khi công tắc bật (S16).
func askView(state *store.ThreadAiState, reason *string, askAt *time.Time, now time.Time, author, staff, enabled bool) *Ask {
	if state == nil {
		return nil
	}
	st, why := *state, deref(reason)
	if st == store.ThreadAiStatePENDING && askAt != nil && now.Sub(*askAt) > askPendingTTL {
		st, why = store.ThreadAiStateSKIPPED, SkipLLMUnavailable
	}
	switch st {
	case store.ThreadAiStatePENDING:
		return &Ask{State: "PENDING"}
	case store.ThreadAiStateANSWERED:
		return &Ask{State: "ANSWERED"}
	}
	if !author && !staff {
		return nil
	}
	a := &Ask{State: "SKIPPED", Notice: noticeOf(why), CanRetry: enabled && author && (why == SkipLLMUnavailable || why == SkipSystemCap)}
	if staff {
		a.SkipReason = why
	}
	return a
}

// ---- dòng bài và phép chiếu ----------------------------------------------------------------------------------------------------------

// postRow là một bài đọc từ DB (ThreadReadPosts và ThreadReadBranch trả cùng các cột).
type postRow struct {
	ID, ThreadID  uuid.UUID
	AuthorID      *uuid.UUID
	Kind          store.PostKind
	Body          string
	Verification  store.PostVerification
	Citations     json.RawMessage
	Confidence    decimal.NullDecimal
	AIBody        *string
	HiddenAt      *time.Time
	HiddenReason  *string
	HiddenAuto    bool
	DeletedAt     *time.Time
	EditedAt      *time.Time
	Version       int32
	CreatedAt     time.Time
	ParentID      *uuid.UUID
	ReplyToID     *uuid.UUID
	AskState      *store.ThreadAiState
	AskSkipReason *string
	AskAt         *time.Time
	BodyEscaped   *bool
}

// visibleTo là vị từ «người đọc thấy được» của forum_discussion.sql, viết lại bằng Go cho phần hiển thị: hai nơi phải giữ giống nhau.
func (r postRow) visibleTo(a Actor) bool {
	if r.DeletedAt != nil {
		return false
	}
	if a.Staff() {
		return true
	}
	own := r.AuthorID != nil && *r.AuthorID == a.UserID
	return (r.HiddenAt == nil || own) && r.Verification != store.PostVerificationREJECTED
}

func postRowOfPosts(r store.ThreadReadPostsRow) postRow {
	return postRow{ID: r.ID, ThreadID: r.ThreadID, AuthorID: r.AuthorID, Kind: r.Kind, Body: r.Body, Verification: r.VerificationState, Citations: r.Citations, Confidence: r.Confidence,
		AIBody: r.AiBody, HiddenAt: r.HiddenAt, HiddenReason: r.HiddenReason, HiddenAuto: r.HiddenAuto, DeletedAt: r.DeletedAt, EditedAt: r.EditedAt, Version: r.Version, CreatedAt: r.CreatedAt,
		ParentID: r.ParentID, ReplyToID: r.ReplyToID, AskState: r.AskState, AskSkipReason: r.AskSkipReason, AskAt: r.AskAt, BodyEscaped: r.BodyEscaped}
}

func postRowOfBranch(r store.ThreadReadBranchRow) postRow {
	return postRow{ID: r.ID, ThreadID: r.ThreadID, AuthorID: r.AuthorID, Kind: r.Kind, Body: r.Body, Verification: r.VerificationState, Citations: r.Citations, Confidence: r.Confidence,
		AIBody: r.AiBody, HiddenAt: r.HiddenAt, HiddenReason: r.HiddenReason, HiddenAuto: r.HiddenAuto, DeletedAt: r.DeletedAt, EditedAt: r.EditedAt, Version: r.Version, CreatedAt: r.CreatedAt,
		ParentID: r.ParentID, ReplyToID: r.ReplyToID, AskState: r.AskState, AskSkipReason: r.AskSkipReason, AskAt: r.AskAt, BodyEscaped: r.BodyEscaped}
}

// person là tên công khai của một người trong lớp (không email, MSSV, user_id).
type person struct {
	Name, UserRole, CourseRole string
	MemberID                   *uuid.UUID
	Suffix                     *string
}

// suffixOf: hậu tố trùng tên (§5.8) A, B, … Z, AA, AB, … (kiểu cột bảng tính).
func suffixOf(rank, count *int64) *string {
	if rank == nil || count == nil || *count < 2 {
		return nil
	}
	var b []byte
	for n := *rank; n > 0; n = (n - 1) / 26 {
		b = append([]byte{byte('A' + (n-1)%26)}, b...)
	}
	s := string(b)
	return &s
}

// branchData là phần nhánh đã đọc: các trả lời hiện ra, tổng số thấy được, số câu AI chờ duyệt (chưa ẩn) của cả nhánh.
type branchData struct {
	rows           []postRow
	total, pending int
}

// projector chiếu bài theo người đọc.
type projector struct {
	a          Actor
	now        time.Time
	askEnabled bool
	// threadHidden: câu hỏi đang ẩn với mọi người trừ Staff và chủ. Thử lại trả 404 (retryCandidate) nên không báo `can_retry`. Người gọi đặt sau hydrate; postView (Staff, sau Thử lại) để false.
	threadHidden bool
	best         *uuid.UUID
	people       map[uuid.UUID]person
	targets      map[uuid.UUID]postRow                       // bài đích của `reply_to`
	mentions     map[uuid.UUID][]store.ThreadMentionsReadRow // theo bài; uuid.Nil = câu hỏi
}

func (p *projector) author(id *uuid.UUID) *Author {
	if id == nil {
		return &Author{}
	}
	pr := p.people[*id]
	return &Author{FullName: pr.Name, Role: pr.UserRole, IsMe: *id == p.a.UserID, Suffix: pr.Suffix}
}

func (p *projector) mentionsOf(post uuid.UUID, author *uuid.UUID) []MentionOut {
	out := []MentionOut{}
	own := author != nil && *author == p.a.UserID
	for _, m := range p.mentions[post] {
		pr, ok := p.people[m.UserID]
		if !ok {
			continue
		}
		mo := MentionOut{Slot: int(m.Slot), FullName: pr.Name, Suffix: pr.Suffix, Role: pr.CourseRole, IsMe: m.UserID == p.a.UserID}
		if own {
			mo.MemberID = pr.MemberID
		}
		out = append(out, mo)
	}
	return out
}

func (p *projector) replyTo(r postRow) *ReplyTo {
	if r.ReplyToID == nil {
		return nil
	}
	t, ok := p.targets[*r.ReplyToID]
	if !ok || !t.visibleTo(p.a) {
		return &ReplyTo{ID: *r.ReplyToID, Gone: true}
	}
	rt := &ReplyTo{ID: t.ID, Kind: string(t.Kind)}
	if t.Kind == store.PostKindHUMAN && t.AuthorID != nil {
		pr := p.people[*t.AuthorID]
		rt.FullName, rt.Suffix = &pr.Name, pr.Suffix
	}
	return rt
}

// postOut chiếu MỘT bài người đọc thấy được (người gọi đã kiểm visibleTo).
func (p *projector) postOut(r postRow) PostOut {
	o := PostOut{ID: r.ID, Kind: string(r.Kind), Body: bodyOut(r.Kind, r.Body, r.BodyEscaped), Citations: r.Citations, Version: r.Version, CreatedAt: r.CreatedAt,
		Hidden: hiddenOf(r.HiddenAt, r.HiddenReason, r.HiddenAuto), Edited: r.EditedAt != nil,
		RootID: r.ParentID, ReplyTo: p.replyTo(r), Mentions: p.mentionsOf(r.ID, r.AuthorID), IsBest: p.best != nil && *p.best == r.ID}
	own := r.AuthorID != nil && *r.AuthorID == p.a.UserID
	o.Ask = askView(r.AskState, r.AskSkipReason, r.AskAt, p.now, own, p.a.Staff(), p.askEnabled && r.HiddenAt == nil && !p.threadHidden)
	if r.Kind == store.PostKindHUMAN {
		o.Author = p.author(r.AuthorID)
	} else {
		v := string(r.Verification)
		o.Verification = &v
	}
	if p.a.Staff() {
		if r.Confidence.Valid {
			c := r.Confidence.Decimal.StringFixed(3)
			o.Confidence = &c
		}
		o.AIBody = r.AIBody
		rej := r.Verification == store.PostVerificationREJECTED
		o.Rejected = &rej
	}
	return o
}

func (p *projector) branch(b *branchData) *Branch {
	br := &Branch{Replies: make([]PostOut, 0, len(b.rows)), ReplyTotal: b.total}
	shownPending := 0
	for _, r := range b.rows {
		br.Replies = append(br.Replies, p.postOut(r))
		if r.Kind == store.PostKindAI && r.Verification == store.PostVerificationPENDING && r.HiddenAt == nil {
			shownPending++
		}
	}
	if len(b.rows) > 0 && b.total > len(b.rows) {
		last := b.rows[len(b.rows)-1]
		c := httpx.EncodeCursor(last.CreatedAt, last.ID.String())
		br.RepliesCursor = &c
	}
	if p.a.Staff() {
		rest := max(b.pending-shownPending, 0)
		br.PendingRest = &rest
	}
	return br
}

// node: bài còn hiện thì trải phẳng; không thì dòng giữ chỗ chỉ có id và gone. `b` nil = không phải đầu nhánh.
func (p *projector) node(r postRow, b *branchData) PostNode {
	n := PostNode{ID: r.ID}
	if r.visibleTo(p.a) {
		o := p.postOut(r)
		n.PostOut = &o
	} else {
		g := "HIDDEN"
		if r.DeletedAt != nil {
			g = "DELETED"
		}
		n.Gone = &g
	}
	if b != nil {
		n.Branch = p.branch(b)
	}
	return n
}

// focusCut: các trả lời từ đầu nhánh tới bài đích. Đích không có trong đoạn đã đọc (sau vị trí 100) thì giữ nguyên: mở nhánh, không cuộn tới bài (TLR-7).
func focusCut(rows []postRow, target uuid.UUID) []postRow {
	for i, r := range rows {
		if r.ID == target {
			return rows[:i+1]
		}
	}
	return rows
}

// ---- nạp dữ liệu ---------------------------------------------------------------------------------------------------------------------

func idStrings(ids map[uuid.UUID]struct{}) []string {
	out := make([]string, 0, len(ids))
	for id := range ids {
		out = append(out, id.String())
	}
	return out
}

// hydrate nạp bài đích của `reply_to`, tag và tên (ba truy vấn, bất kể số nhánh) rồi dựng projector. `question` = true lấy thêm tag của câu hỏi; `extraUsers` là người cần tên ngoài các bài.
func (s *Service) hydrate(ctx context.Context, q *store.Queries, a Actor, courseID, threadID uuid.UUID, rows []postRow, extraUsers []uuid.UUID, question bool) (*projector, error) {
	p := &projector{a: a, now: s.now(), askEnabled: s.AskAIEnabled, targets: map[uuid.UUID]postRow{}, mentions: map[uuid.UUID][]store.ThreadMentionsReadRow{}}
	known := make(map[uuid.UUID]postRow, len(rows))
	for _, r := range rows {
		known[r.ID] = r
	}
	need := map[uuid.UUID]struct{}{}
	for _, r := range rows {
		if r.ReplyToID != nil {
			if _, ok := known[*r.ReplyToID]; !ok {
				need[*r.ReplyToID] = struct{}{}
			}
		}
	}
	p.targets = known
	if len(need) > 0 {
		got, err := q.ThreadReadPosts(ctx, store.ThreadReadPostsParams{CourseID: courseID, ThreadID: threadID, ByID: true, Ids: idStrings(need), IsStaff: a.Staff(), ViewerID: a.UserID, PageLimit: int32(len(need))}) //nolint:gosec // ≤ 100
		if err != nil {
			return nil, fmt.Errorf("thread: nạp bài đích: %w", err)
		}
		for _, g := range got {
			p.targets[g.ID] = postRowOfPosts(g)
		}
	}
	users := map[uuid.UUID]struct{}{}
	for _, u := range extraUsers {
		users[u] = struct{}{}
	}
	for _, r := range p.targets {
		if r.AuthorID != nil {
			users[*r.AuthorID] = struct{}{}
		}
	}
	ids := make(map[uuid.UUID]struct{}, len(rows))
	for _, r := range rows {
		ids[r.ID] = struct{}{}
	}
	if len(ids) > 0 || question {
		ms, err := q.ThreadMentionsRead(ctx, store.ThreadMentionsReadParams{CourseID: courseID, ThreadID: threadID, Ids: idStrings(ids)})
		if err != nil {
			return nil, fmt.Errorf("thread: nạp tag: %w", err)
		}
		for _, m := range ms {
			key := uuid.Nil
			if m.PostID != nil {
				key = *m.PostID
			}
			if key == uuid.Nil && !question {
				continue
			}
			p.mentions[key] = append(p.mentions[key], m)
			users[m.UserID] = struct{}{}
		}
	}
	p.people = map[uuid.UUID]person{}
	if len(users) > 0 {
		ppl, err := q.ThreadPeople(ctx, store.ThreadPeopleParams{CourseID: courseID, Ids: idStrings(users)})
		if err != nil {
			return nil, fmt.Errorf("thread: nạp tên: %w", err)
		}
		for _, u := range ppl {
			pr := person{Name: u.FullName, UserRole: string(u.UserRole), MemberID: u.MemberID, Suffix: suffixOf(u.DupRank, u.DupCount)}
			if u.CourseRole != nil {
				pr.CourseRole = string(*u.CourseRole)
			}
			p.people[u.UserID] = pr
		}
	}
	return p, nil
}

// authorsOf: người viết của các bài (không gồm câu AI).
func authorsOf(rows []postRow) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		if r.AuthorID != nil {
			out = append(out, *r.AuthorID)
		}
	}
	return out
}

func branchesOf(rows []store.ThreadReadBranchRow) map[uuid.UUID]*branchData {
	out := map[uuid.UUID]*branchData{}
	for _, r := range rows {
		if r.ParentID == nil {
			continue
		}
		b := out[*r.ParentID]
		if b == nil {
			b = &branchData{total: int(r.Total), pending: int(r.PendingTotal)}
			out[*r.ParentID] = b
		}
		b.rows = append(b.rows, postRowOfBranch(r))
	}
	return out
}

func (s *Service) readBranches(ctx context.Context, q *store.Queries, a Actor, courseID, threadID uuid.UUID, roots []uuid.UUID, perRoot int, cur *httpx.Cursor) (map[uuid.UUID]*branchData, error) {
	arg := store.ThreadReadBranchParams{CourseID: courseID, ThreadID: threadID, Roots: idStrings(setOf(roots)), IsStaff: a.Staff(), ViewerID: a.UserID, PerRoot: int32(perRoot)} //nolint:gosec // ≤ 101
	if cur != nil {
		arg.CursorAt, arg.CursorID = &cur.CreatedAt, &cur.ID
	}
	rows, err := q.ThreadReadBranch(ctx, arg)
	if err != nil {
		return nil, fmt.Errorf("thread: nạp nhánh: %w", err)
	}
	return branchesOf(rows), nil
}

func setOf(ids []uuid.UUID) map[uuid.UUID]struct{} {
	m := make(map[uuid.UUID]struct{}, len(ids))
	for _, id := range ids {
		m[id] = struct{}{}
	}
	return m
}

// postsByID đọc đúng các bài `ids` (kể cả bài người đọc không thấy; người gọi chiếu quyền).
func (s *Service) postsByID(ctx context.Context, q *store.Queries, a Actor, courseID, threadID uuid.UUID, ids ...uuid.UUID) (map[uuid.UUID]postRow, error) {
	out := map[uuid.UUID]postRow{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.ThreadReadPosts(ctx, store.ThreadReadPostsParams{CourseID: courseID, ThreadID: threadID, ByID: true, Ids: idStrings(setOf(ids)), IsStaff: a.Staff(), ViewerID: a.UserID, PageLimit: int32(len(ids))}) //nolint:gosec // ≤ 4
	if err != nil {
		return nil, fmt.Errorf("thread: nạp bài: %w", err)
	}
	for _, r := range rows {
		out[r.ID] = postRowOfPosts(r)
	}
	return out, nil
}

// Get: câu hỏi + bài cấp đầu (mỗi bài kèm ≤ 3 trả lời đầu) theo phép chiếu của người đọc. Thread của lớp khác / đã xoá / ẩn với người đọc → 404.
func (s *Service) Get(ctx context.Context, a Actor, courseID, id uuid.UUID, p httpx.PageParams) (ThreadView, error) {
	return s.view(ctx, a, courseID, id, p, uuid.Nil)
}

// GetFocus như Get, kèm nhánh chứa bài `focus` (mở từ chuông): các trả lời từ đầu nhánh tới bài đó, tối đa 100. Bài không còn thấy được → `focus` null, vẫn 200 (§6.3).
func (s *Service) GetFocus(ctx context.Context, a Actor, courseID, id uuid.UUID, p httpx.PageParams, focus uuid.UUID) (ThreadView, error) {
	return s.view(ctx, a, courseID, id, p, focus)
}

func (s *Service) view(ctx context.Context, a Actor, courseID, id uuid.UUID, pg httpx.PageParams, focus uuid.UUID) (ThreadView, error) {
	q := store.New(s.Pool)
	t, err := q.ThreadDetail(ctx, store.ThreadDetailParams{CourseID: courseID, ID: id, IsStaff: a.Staff(), ViewerID: a.UserID})
	if errors.Is(err, pgx.ErrNoRows) {
		return ThreadView{}, notFound()
	}
	if err != nil {
		return ThreadView{}, fmt.Errorf("thread: nạp thread: %w", err)
	}
	arg := store.ThreadReadPostsParams{CourseID: courseID, ThreadID: id, IsStaff: a.Staff(), ViewerID: a.UserID, PageLimit: int32(pg.Fetch())} //nolint:gosec // ≤ 101
	if pg.Cursor != nil {
		arg.CursorAt, arg.CursorID = &pg.Cursor.CreatedAt, &pg.Cursor.ID
	}
	rootRows, err := q.ThreadReadPosts(ctx, arg)
	if err != nil {
		return ThreadView{}, fmt.Errorf("thread: nạp bài: %w", err)
	}
	v := ThreadView{Posts: make([]PostNode, 0, len(rootRows))}
	var next *string
	if len(rootRows) > pg.Limit {
		rootRows = rootRows[:pg.Limit]
		c := httpx.EncodeCursor(rootRows[len(rootRows)-1].CreatedAt, rootRows[len(rootRows)-1].ID.String())
		next = &c
	}
	roots := make([]postRow, len(rootRows))
	rootIDs := make([]uuid.UUID, len(rootRows))
	for i, r := range rootRows {
		roots[i], rootIDs[i] = postRowOfPosts(r), r.ID
	}
	heads := map[uuid.UUID]*branchData{}
	if len(rootIDs) > 0 {
		if heads, err = s.readBranches(ctx, q, a, courseID, id, rootIDs, branchHead, nil); err != nil {
			return ThreadView{}, err
		}
	}
	all := append([]postRow(nil), roots...)
	for _, b := range heads {
		all = append(all, b.rows...)
	}

	var fRoot *postRow
	var fBranch *branchData
	if focus != uuid.Nil {
		if fRoot, fBranch, err = s.readFocus(ctx, q, a, courseID, id, focus, roots); err != nil {
			return ThreadView{}, err
		}
		if fRoot != nil {
			all = append(all, *fRoot)
			all = append(all, fBranch.rows...)
		}
	}
	var best *postRow
	if t.BestPostID != nil {
		have := map[uuid.UUID]postRow{}
		for _, r := range all {
			have[r.ID] = r
		}
		b, ok := have[*t.BestPostID]
		if !ok {
			got, err := s.postsByID(ctx, q, a, courseID, id, *t.BestPostID)
			if err != nil {
				return ThreadView{}, err
			}
			b, ok = got[*t.BestPostID]
		}
		if ok && b.visibleTo(a) { // người đọc không thấy câu đã chọn thì best_answer = null
			best = &b
			all = append(all, b)
		}
	}

	pj, err := s.hydrate(ctx, q, a, courseID, id, all, append(authorsOf(all), t.AuthorID), true)
	if err != nil {
		return ThreadView{}, err
	}
	pj.threadHidden = t.HiddenAt != nil
	pj.best = t.BestPostID
	empty := &branchData{}
	for _, r := range roots {
		b := heads[r.ID]
		if b == nil {
			b = empty
		}
		v.Posts = append(v.Posts, pj.node(r, b))
	}
	v.NextCursor = next
	if fRoot != nil {
		v.Focus = &FocusOut{RootID: fRoot.ID, Branch: pj.node(*fRoot, fBranch)}
	}
	if best != nil {
		o := pj.postOut(*best)
		root := best.ID
		if best.ParentID != nil {
			root = *best.ParentID
		}
		o.RootID = &root
		v.BestAnswer = &PostNode{ID: best.ID, PostOut: &o}
	}
	v.Thread = ThreadDetail{ID: t.ID, Title: t.Title, Body: bodyOut(store.PostKindHUMAN, t.Body, t.BodyEscaped), Tags: t.Tags, WeekNo: t.WeekNo,
		Author:     Author{FullName: t.AuthorName, Role: string(t.AuthorRole), IsMe: t.AuthorID == a.UserID, Suffix: pj.people[t.AuthorID].Suffix},
		ReplyCount: t.ReplyCount, CreatedAt: t.CreatedAt, LastActivityAt: t.LastActivityAt, SimilarOf: t.SimilarOf,
		Version: t.Version, Hidden: hiddenOf(t.HiddenAt, t.HiddenReason, t.HiddenAuto), Pinned: t.PinnedAt != nil, Edited: t.EditedAt != nil,
		BestPostID: t.BestPostID, Mentions: pj.mentionsOf(uuid.Nil, &t.AuthorID)}
	if a.Staff() {
		st := string(t.AiState)
		v.Thread.AIState, v.Thread.AISkipReason = &st, t.AiSkipReason
	} else if t.AuthorID == a.UserID && t.AiState == store.ThreadAiStateSKIPPED {
		reason := deref(t.AiSkipReason)
		v.Thread.AIUnanswered = reason == SkipNoContext || reason == SkipLowScore || reason == SkipOutOfScope
	}
	return v, nil
}

// readFocus tìm nhánh chứa bài `focus`. Trả (nil, nil, nil) khi bài không còn thấy được, hoặc đầu nhánh đã mất mà nhánh không còn trả lời nào thấy được.
func (s *Service) readFocus(ctx context.Context, q *store.Queries, a Actor, courseID, threadID, focus uuid.UUID, roots []postRow) (*postRow, *branchData, error) {
	got, err := s.postsByID(ctx, q, a, courseID, threadID, focus)
	if err != nil {
		return nil, nil, err
	}
	target, ok := got[focus]
	if !ok || !target.visibleTo(a) {
		return nil, nil, nil
	}
	rootID, perRoot := target.ID, branchHead
	if target.ParentID != nil {
		rootID, perRoot = *target.ParentID, focusMax
	}
	root := target
	if rootID != target.ID {
		found := false
		for _, r := range roots {
			if r.ID == rootID {
				root, found = r, true
			}
		}
		if !found {
			rg, err := s.postsByID(ctx, q, a, courseID, threadID, rootID)
			if err != nil {
				return nil, nil, err
			}
			if root, found = rg[rootID]; !found {
				return nil, nil, nil
			}
		}
	}
	bs, err := s.readBranches(ctx, q, a, courseID, threadID, []uuid.UUID{rootID}, perRoot, nil)
	if err != nil {
		return nil, nil, err
	}
	b := bs[rootID]
	if b == nil {
		b = &branchData{}
	}
	if !root.visibleTo(a) && b.total == 0 {
		return nil, nil, nil
	}
	if rootID != target.ID {
		b.rows = focusCut(b.rows, target.ID)
	}
	return &root, b, nil
}

// Replies đọc tiếp một nhánh (đường 3): 404 khi `rootID` không phải bài cấp đầu của câu hỏi người đọc mở được, hoặc nhánh không còn trả lời nào người đọc thấy (trang đầu). Đầu nhánh đã xoá / ẩn vẫn đọc tiếp được (TLR-7).
func (s *Service) Replies(ctx context.Context, a Actor, courseID, rootID uuid.UUID, pg httpx.PageParams) (httpx.Page[PostOut], error) {
	q := store.New(s.Pool)
	threadID, err := q.ThreadBranchRoot(ctx, store.ThreadBranchRootParams{CourseID: courseID, ID: rootID, IsStaff: a.Staff(), ViewerID: a.UserID})
	if errors.Is(err, pgx.ErrNoRows) {
		return httpx.Page[PostOut]{}, notFound()
	}
	if err != nil {
		return httpx.Page[PostOut]{}, fmt.Errorf("thread: nạp nhánh: %w", err)
	}
	bs, err := s.readBranches(ctx, q, a, courseID, threadID, []uuid.UUID{rootID}, pg.Fetch(), pg.Cursor)
	if err != nil {
		return httpx.Page[PostOut]{}, err
	}
	b := bs[rootID]
	if b == nil || len(b.rows) == 0 {
		if pg.Cursor == nil {
			return httpx.Page[PostOut]{}, notFound()
		}
		return httpx.Page[PostOut]{Items: []PostOut{}}, nil
	}
	var next *string
	if len(b.rows) > pg.Limit {
		b.rows = b.rows[:pg.Limit]
		last := b.rows[len(b.rows)-1]
		c := httpx.EncodeCursor(last.CreatedAt, last.ID.String())
		next = &c
	}
	pj, err := s.hydrate(ctx, q, a, courseID, threadID, b.rows, authorsOf(b.rows), false)
	if err != nil {
		return httpx.Page[PostOut]{}, err
	}
	if err = s.Pool.QueryRow(ctx, `select hidden_at is not null from forum_threads where course_id=$1 and id=$2`, courseID, threadID).Scan(&pj.threadHidden); err != nil {
		return httpx.Page[PostOut]{}, fmt.Errorf("thread: nạp câu hỏi: %w", err)
	}
	out := httpx.Page[PostOut]{Items: make([]PostOut, 0, len(b.rows)), NextCursor: next}
	for _, r := range b.rows {
		out.Items = append(out.Items, pj.postOut(r))
	}
	return out, nil
}

// postView đọc lại MỘT bài theo phép chiếu của `a` (Staff), bằng một truy vấn theo ID: không đọc cả câu hỏi rồi dò (B-4).
func (s *Service) postView(ctx context.Context, q *store.Queries, courseID, postID uuid.UUID, a Actor) (PostOut, error) {
	var tid uuid.UUID
	if err := s.Pool.QueryRow(ctx, `select thread_id from forum_posts where id=$1 and course_id=$2`, postID, courseID).Scan(&tid); err != nil {
		return PostOut{}, fmt.Errorf("thread: nạp bài: %w", err)
	}
	got, err := s.postsByID(ctx, q, a, courseID, tid, postID)
	if err != nil {
		return PostOut{}, err
	}
	r, ok := got[postID]
	if !ok || !r.visibleTo(a) {
		return PostOut{}, notFound()
	}
	pj, err := s.hydrate(ctx, q, a, courseID, tid, []postRow{r}, authorsOf([]postRow{r}), false)
	if err != nil {
		return PostOut{}, err
	}
	return pj.postOut(r), nil
}
