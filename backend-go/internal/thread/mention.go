package thread

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/edupilot/backend-go/internal/forumbody"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/store"
)

// Tag người trong Threads (US-TH-04, SRS FEAT-thread-discussion §5.6–5.8, §6.2, §6.6). Dạng lưu và ba cách đọc nằm ở gói forumbody.

// Giới hạn của SRS §6.2 / US-TH-04 AC7.
const (
	maxMentions   = 5
	maxBodyChars  = 8000
	mentionPerMin = 30
	mentionMaxQ   = 60
	mentionMinQ   = 2
	mentionTitle  = "Bạn được nhắc tới trong một câu hỏi"
	TypeMentioned = "THREAD_MENTIONED"
)

func mentionInvalid() *apierr.Error {
	return apierr.New(http.StatusUnprocessableEntity, apierr.MentionInvalid)
}

// MentionInput là một mục `mentions` của thân đăng / sửa. `member_id` là `enrollments.id` lấy từ đường gợi ý; không nhận `user_id`.
type MentionInput struct {
	Slot     int       `json:"slot"`
	MemberID uuid.UUID `json:"member_id"`
}

// ParsedBody là nội dung đã đọc và chuẩn hoá. Stored là dạng đã thoát để lưu (kèm `body_escaped = true`).
type ParsedBody struct {
	Stored string
	Length int  // ký tự trước khi thoát, tag tính độ dài dấu của nó (SRS §6.2 bước 2)
	HasAI  bool // có `@{ai}` thật trong Stored
	Slots  []MentionInput
	in     []MentionInput // đầu vào gốc, để Check
	segs   []forumbody.Seg
}

// ParseBody là SRS §6.2 bước 2: đọc `body` (dạng đã thoát do máy khách dựng; người gọi đã cắt khoảng trắng đầu cuối), kiểm độ dài 1–8.000 trước khi thoát (422 VALIDATION_FAILED),
// rồi chuẩn hoá: dấu `@{n}` không có mục trong `in`, và `@{ai}` khi `allowAI` = false, là chữ thường (TLR-9) và được thoát; `\` lẻ thành `\\`.
// `allowAI`: bài mới với `ask_ai: true`, hoặc sửa bài đã có tag AI. Chưa kiểm hình dạng `in`: gọi Check (ResolveMentions đã gọi) ở bước 6 để khủng hoảng và giới hạn phút đứng trước.
func ParseBody(body string, in []MentionInput, allowAI bool) (ParsedBody, error) {
	segs := forumbody.Parse(body)
	if n := forumbody.Length(segs); n < 1 || n > maxBodyChars {
		return ParsedBody{}, validField("body", "Nội dung từ 1 đến 8.000 ký tự.")
	}
	keep := func(slot int) bool {
		return slices.ContainsFunc(in, func(m MentionInput) bool { return m.Slot == slot })
	}
	segs = forumbody.Demote(segs, keep, allowAI)
	p := ParsedBody{Stored: forumbody.Format(segs), Length: forumbody.Length(segs), in: in, segs: segs}
	for _, g := range segs {
		if g.Kind == forumbody.AI {
			p.HasAI = true
		}
	}
	return p, nil
}

// Check là SRS §6.2 bước 6, phần hình dạng: mỗi mục có `slot` 1–5 và dấu chưa thoát `@{slot}` trong nội dung, mỗi số một mục, mỗi người một số, `member_id` có thật. 422 MENTION_INVALID.
// Điền Slots (sắp theo slot).
func (p *ParsedBody) Check() error {
	if len(p.in) > maxMentions {
		return mentionInvalid()
	}
	present := map[int]bool{}
	for _, g := range p.segs {
		if g.Kind == forumbody.Slot {
			present[g.Slot] = true
		}
	}
	seenSlot, seenMember := map[int]bool{}, map[uuid.UUID]bool{}
	for _, m := range p.in {
		if m.Slot < 1 || m.Slot > maxMentions || !present[m.Slot] || seenSlot[m.Slot] || m.MemberID == uuid.Nil || seenMember[m.MemberID] {
			return mentionInvalid()
		}
		seenSlot[m.Slot], seenMember[m.MemberID] = true, true
	}
	p.Slots = slices.SortedFunc(slices.Values(p.in), func(a, b MentionInput) int { return a.Slot - b.Slot })
	return nil
}

// maxDraftChars là trần của chữ đang soạn ở `precheck` (nhận cả bài dài hơn giới hạn đăng và bài rỗng: người dùng đang gõ).
const maxDraftChars = 20000

// draftBody đọc chữ đang soạn (dạng đã thoát, SRS §5.7) cho đường không lưu (`precheck`): cùng bộ đọc với ParseBody nhưng cho phép rỗng, trần 20.000 ký tự trước khi thoát (422 `body`),
// `@{ai}` giữ là tag (precheck không gọi AI) và hình dạng `mentions` kiểm như lúc đăng (422 MENTION_INVALID); không kiểm DB. Trả dạng lưu chuẩn hoá để CheckPostBody.
func draftBody(body string, in []MentionInput) (string, error) {
	return draftStored(body, in, maxDraftChars, "body")
}

func draftStored(body string, in []MentionInput, limit int, field string) (string, error) {
	segs := forumbody.Parse(body)
	if forumbody.Length(segs) > limit {
		return "", apierr.Validation(apierr.FieldError{Field: field, Code: "max", Message: "Nội dung quá dài."})
	}
	keep := func(slot int) bool {
		return slices.ContainsFunc(in, func(m MentionInput) bool { return m.Slot == slot })
	}
	p := ParsedBody{in: in, segs: forumbody.Demote(segs, keep, true)}
	if err := p.Check(); err != nil {
		return "", err
	}
	return forumbody.Format(p.segs), nil
}

// RequireAI: `ask_ai: true` mà nội dung không có `@{ai}` thật → 422 MENTION_INVALID.
func (p ParsedBody) RequireAI() error {
	if !p.HasAI {
		return mentionInvalid()
	}
	return nil
}

// ResolvedMention là một tag đã kiểm: số và người (`user_id` chỉ ở máy chủ).
type ResolvedMention struct {
	Slot   int
	UserID uuid.UUID
}

// ResolveMentions là SRS §6.2 bước 6 (phần DB): Check, rồi mỗi `member_id` phải là thành viên ACTIVE của lớp, hoặc đã được tag sẵn trong chính bài đang sửa (`postID` nil = nội dung câu hỏi).
// Mọi lý do không khớp (lớp khác, chưa duyệt, đã rời, mã bịa) trả CÙNG một lỗi để không dò được ai thuộc lớp nào (AC8).
func (s *Service) ResolveMentions(ctx context.Context, q *store.Queries, courseID, threadID uuid.UUID, postID *uuid.UUID, p ParsedBody) ([]ResolvedMention, error) {
	if err := p.Check(); err != nil {
		return nil, err
	}
	if len(p.Slots) == 0 {
		return nil, nil
	}
	ids := make([]string, len(p.Slots)) // text[]: tham số mảng uuid không đi qua PgBouncer (TestNoUUIDSliceParams)
	for i, m := range p.Slots {
		ids[i] = m.MemberID.String()
	}
	rows, err := q.MentionResolve(ctx, store.MentionResolveParams{CourseID: courseID, MemberIds: ids, ThreadID: threadID, PostID: postID})
	if err != nil {
		return nil, fmt.Errorf("thread: kiểm tag: %w", err)
	}
	if len(rows) != len(ids) {
		return nil, mentionInvalid()
	}
	user := make(map[uuid.UUID]uuid.UUID, len(rows))
	for _, r := range rows {
		user[r.MemberID] = r.UserID
	}
	out := make([]ResolvedMention, len(p.Slots))
	for i, m := range p.Slots {
		out[i] = ResolvedMention{Slot: m.Slot, UserID: user[m.MemberID]}
	}
	return out, nil
}

// SaveMentions ghi tag của một bài (postID nil = nội dung câu hỏi): xoá hết rồi chèn lại, trong giao dịch của người gọi (§5.6). ms rỗng chỉ xoá.
func SaveMentions(ctx context.Context, q *store.Queries, courseID, threadID uuid.UUID, postID *uuid.UUID, ms []ResolvedMention) error {
	if err := q.MentionDelete(ctx, store.MentionDeleteParams{CourseID: courseID, ThreadID: threadID, PostID: postID}); err != nil {
		return fmt.Errorf("thread: xoá tag cũ: %w", err)
	}
	if len(ms) == 0 {
		return nil
	}
	slots, users := make([]int16, len(ms)), make([]string, len(ms))
	for i, m := range ms {
		slots[i], users[i] = int16(m.Slot), m.UserID.String() //nolint:gosec // 1–5 đã kiểm
	}
	if err := q.MentionInsert(ctx, store.MentionInsertParams{CourseID: courseID, ThreadID: threadID, PostID: postID, UserIds: users, Slots: slots}); err != nil {
		return fmt.Errorf("thread: lưu tag: %w", err)
	}
	return nil
}

// NotifyMentioned ghi chuông THREAD_MENTIONED (SRS §5.13, §7.7) cho người được tag, trong MỘT savepoint của `tx`: lỗi chỉ lùi savepoint, bài vẫn lưu (TLR-16).
// Khoá `reply:{post}` (câu hỏi: `thread_new:{thread}`) dùng chung với THREAD_REPLY và THREAD_COMMENT_REPLIED nên mỗi người một chuông cho một bài, cả lúc sửa (TLR-8):
// gọi hàm này TRƯỚC các thông báo trả lời để tag đứng đầu thứ tự ưu tiên. Không báo chính người gọi, không báo người không còn ACTIVE. Người gọi Announce các dòng trả về sau commit.
func (s *Service) NotifyMentioned(ctx context.Context, tx pgx.Tx, a Actor, courseID, threadID uuid.UUID, postID *uuid.UUID, ms []ResolvedMention) []notify.Row {
	var users []uuid.UUID
	for _, m := range ms {
		if m.UserID != a.UserID {
			users = append(users, m.UserID)
		}
	}
	if len(users) == 0 {
		return nil
	}
	rows, err := s.notifyMentioned(ctx, tx, courseID, threadID, postID, users)
	if err != nil && s.Log != nil {
		s.Log.WarnContext(ctx, "thread: tạo thông báo tag lỗi", "error", err)
	}
	return rows
}

func (s *Service) notifyMentioned(ctx context.Context, tx pgx.Tx, courseID, threadID uuid.UUID, postID *uuid.UUID, users []uuid.UUID) (_ []notify.Row, err error) {
	sp, err := tx.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("savepoint: %w", err)
	}
	defer func() {
		if err != nil {
			_ = sp.Rollback(context.WithoutCancel(ctx))
		}
	}()
	q := store.New(sp)
	active, err := q.MentionActiveUsers(ctx, store.MentionActiveUsersParams{CourseID: courseID, UserIds: uuidStrings(users)})
	if err != nil {
		return nil, fmt.Errorf("người còn ACTIVE: %w", err)
	}
	link, dedupe := "/threads/"+threadID.String(), "thread_new:"+threadID.String()
	if postID != nil {
		link, dedupe = link+"?post="+postID.String(), "reply:"+postID.String()
	}
	var rows []notify.Row
	for _, u := range active {
		row, created, err := notify.SendTx(ctx, q, notify.Spec{UserID: u, CourseID: &courseID, Type: TypeMentioned, Title: mentionTitle, Link: &link, DedupeKey: dedupe})
		if err != nil {
			return nil, err
		}
		if created {
			rows = append(rows, row)
		}
	}
	if err := sp.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit savepoint: %w", err)
	}
	return rows, nil
}

// ---- đọc -----------------------------------------------------------------------------------------------------------------------

// MentionEcho là một mục `mentions` trong phản hồi 201 của đường đăng: chỉ số và `member_id` máy khách vừa gửi, KHÔNG họ tên (lớp idempotency lưu nguyên phản hồi, TLR-17).
type MentionEcho struct {
	Slot     int       `json:"slot"`
	MemberID uuid.UUID `json:"member_id"`
}

// EchoMentions dựng `mentions` cho phản hồi 201 từ đúng các mục đã kiểm.
func EchoMentions(in []MentionInput) []MentionEcho {
	out := make([]MentionEcho, len(in))
	for i, m := range in {
		out[i] = MentionEcho(m)
	}
	return out
}

// LoadMentionPreviews nạp tên tag để dựng đoạn xem trước ở nơi không có phép chiếu theo nhánh (hàng chờ kiểm duyệt, câu hỏi tương tự): tag của nội dung các câu hỏi `threadIDs`
// và của các bài `postIDs`. Khoá kết quả: thread_id cho tag trong câu hỏi, post_id cho tag trong bài. Hai truy vấn, không theo số hàng.
func (s *Service) LoadMentionPreviews(ctx context.Context, q *store.Queries, courseID uuid.UUID, threadIDs, postIDs []uuid.UUID) (map[uuid.UUID][]MentionOut, error) {
	out := map[uuid.UUID][]MentionOut{}
	if len(threadIDs) == 0 && len(postIDs) == 0 {
		return out, nil
	}
	rows, err := q.MentionLoadPreviews(ctx, store.MentionLoadPreviewsParams{CourseID: courseID, ThreadIds: uuidStrings(threadIDs), PostIds: uuidStrings(postIDs)})
	if err != nil || len(rows) == 0 {
		return out, wrapErr("nạp tag xem trước", err)
	}
	users := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		users[i] = r.UserID
	}
	people, err := s.mentionPeople(ctx, q, courseID, users)
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		owner := r.ThreadID
		if r.PostID != nil {
			owner = *r.PostID
		}
		pr := people[r.UserID]
		out[owner] = append(out[owner], MentionOut{Slot: int(r.Slot), FullName: pr.Name, Suffix: pr.Suffix, Role: pr.CourseRole})
	}
	return out, nil
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = id.String()
	}
	return out
}

func wrapErr(what string, err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("thread: %s: %w", what, err)
}

// mentionPeople: họ tên, vai và hậu tố trùng tên (§5.8) của các người, bằng ThreadPeople dùng chung với đường đọc.
func (s *Service) mentionPeople(ctx context.Context, q *store.Queries, courseID uuid.UUID, users []uuid.UUID) (map[uuid.UUID]person, error) {
	rows, err := q.ThreadPeople(ctx, store.ThreadPeopleParams{CourseID: courseID, Ids: idStrings(setOf(users))})
	if err != nil {
		return nil, fmt.Errorf("thread: nạp tên: %w", err)
	}
	out := make(map[uuid.UUID]person, len(rows))
	for _, u := range rows {
		pr := person{Name: u.FullName, UserRole: string(u.UserRole), MemberID: u.MemberID, Suffix: suffixOf(u.DupRank, u.DupCount)}
		if u.CourseRole != nil {
			pr.CourseRole = string(*u.CourseRole)
		}
		out[u.UserID] = pr
	}
	return out, nil
}

// ---- gợi ý (đường 6) ---------------------------------------------------------------------------------------------------------------

// MentionableIn là thân `POST /threads/mentionable`: chữ tìm nằm trong thân, không trên URL (AC5).
type MentionableIn struct {
	Q        string
	ThreadID *uuid.UUID
	// AI: `@AI` đã bật (công tắc THREAD_ASK_AI_ENABLED); nơi gọi đặt.
	AI bool
}

// MentionableItem là một gợi ý: đúng mã thành viên, họ tên, vai, hậu tố và có mặt trong câu hỏi. KHÔNG MSSV, email, user_id (AC2).
type MentionableItem struct {
	MemberID uuid.UUID `json:"member_id"`
	FullName string    `json:"full_name"`
	Suffix   *string   `json:"suffix"`
	Role     string    `json:"role"`
	InThread bool      `json:"in_thread"`
}

// MentionableOut là phản hồi của đường 6.
type MentionableOut struct {
	Items []MentionableItem `json:"items"`
	AI    bool              `json:"ai"`
}

// Mentionable gợi ý người để tag (US-TH-04 AC1–AC3, AC17, AC18). Người gọi đã qua `Member` (ngoài lớp, PENDING, REMOVED, ADMIN → 403 ở tầng cổng).
// `q` ≤ 60 ký tự; dưới 2 ký tự chỉ trả người có mặt trong câu hỏi và Staff; tìm cả lớp theo họ tên không phân biệt dấu; tối đa 8; không có chính mình.
// 30 lần mỗi phút (`ep:rl:mention:{user}:{phút}`) → 429; thread_id không thấy được → 404.
func (s *Service) Mentionable(ctx context.Context, a Actor, courseID uuid.UUID, in MentionableIn) (MentionableOut, error) {
	q := strings.TrimSpace(in.Q)
	if utf8.RuneCountInString(q) > mentionMaxQ {
		return MentionableOut{}, validField("q", "Chữ tìm tối đa 60 ký tự.")
	}
	if err := s.rate(ctx, "mention", a.UserID, mentionPerMin); err != nil {
		return MentionableOut{}, err
	}
	qs := store.New(s.Pool)
	if in.ThreadID != nil {
		if _, err := qs.MentionThreadVisible(ctx, store.MentionThreadVisibleParams{CourseID: courseID, ThreadID: *in.ThreadID, IsStaff: a.Staff(), ViewerID: a.UserID}); errors.Is(err, pgx.ErrNoRows) {
			return MentionableOut{}, notFound()
		} else if err != nil {
			return MentionableOut{}, fmt.Errorf("thread: câu hỏi của gợi ý: %w", err)
		}
	}
	arg := store.MentionSearchParams{CourseID: courseID, ThreadID: in.ThreadID, ViewerID: a.UserID}
	if utf8.RuneCountInString(q) >= mentionMinQ {
		like := escapeLike(q)
		arg.QLike = &like
	}
	rows, err := qs.MentionSearch(ctx, arg)
	if err != nil {
		return MentionableOut{}, fmt.Errorf("thread: tìm người để tag: %w", err)
	}
	out := MentionableOut{Items: make([]MentionableItem, 0, len(rows)), AI: in.AI}
	if len(rows) == 0 {
		return out, nil
	}
	users := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		users[i] = r.UserID
	}
	people, err := s.mentionPeople(ctx, qs, courseID, users)
	if err != nil {
		return MentionableOut{}, err
	}
	for _, r := range rows {
		out.Items = append(out.Items, MentionableItem{MemberID: r.MemberID, FullName: r.FullName, Suffix: people[r.UserID].Suffix, Role: r.Role, InThread: r.InThread})
	}
	return out, nil
}
