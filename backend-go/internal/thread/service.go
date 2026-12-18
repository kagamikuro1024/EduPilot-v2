package thread

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pgvector/pgvector-go"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/forumbody"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/httpapi/httpx"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/quota"
	"github.com/edupilot/backend-go/internal/store"
)

// Hằng của SRS 8.1 / proposals #11.
const (
	SimilarMin     = 0.75 // THREAD_SIMILAR_MIN
	SimilarOfMin   = 0.90 // THREAD_SIMILAR_OF_MIN
	PrecheckPerMin = 60
	// KindAnswer là loại việc của hàng ep:ingest: AI trả lời một thread.
	KindAnswer = "thread.answer"
	// TopicCreated là sự kiện outbox cho các bên nghe khác (P4, P10).
	TopicCreated     = "thread.created"
	TopicPostDecided = "thread.post_decided"
	maxAnswerTries   = 3
)

// Locker là exam.Locker: khoá đăng thread trong giờ thi (Q2) và dấu vết CHAT_BLOCKED.
type Locker interface {
	IsLocked(ctx context.Context, userID uuid.UUID) (exam.Lock, bool, error)
	RecordChatBlocked(ctx context.Context, userID, attemptID uuid.UUID) error
}

// Retriever là rag.Service.
type Retriever = agent.Retriever

// Service là nghiệp vụ Threads.
type Service struct {
	// AskAIEnabled là THREAD_ASK_AI_ENABLED: tắt thì mọi `ask.can_retry` là false (S16). Đường đọc (discussion_read.go) dùng nó.
	AskAIEnabled        bool
	AskAIPerThreadDaily int32
	Pool                *pgxpool.Pool
	Redis               *appredis.Client
	FW                  *Firewall
	Lock                Locker
	Jobs                *jobs.Service // xếp việc AI trả lời cùng giao dịch đăng bài
	Run                 *jobs.Runner  // đóng việc (chỉ worker)
	Rag                 Retriever
	LLM                 llm.Client
	// Embed nhúng một chuỗi (cache ep:emb); dùng ở việc AI khi thread chưa có vectơ.
	Embed func(ctx context.Context, text string) ([]float32, error)
	Clock clock.Clock
	Log   *slog.Logger
	// Limits: ngưỡng kiểm duyệt (REPORT_RATE_PER_HOUR, REPORT_AUTOHIDE_THRESHOLD, THREAD_PIN_MAX); không đặt = mặc định.
	Limits Limits
	Sim    agent.Sim // RAG_SIM_FLOOR / RAG_SIM_CEIL; giá trị không = mặc định
	// Support là SUPPORT_RESOURCES_VI (rỗng → câu mặc định) — lời hỗ trợ khi bài đăng có tín hiệu khủng hoảng.
	Support string
	// Notify: một cửa tạo thông báo — thread ghi dòng trong giao dịch của mình (notify.SendTx) rồi Announce sau commit; nil → chỉ ghi, chuông làm mới 30 s.
	Notify *notify.Service
	// Suggest: M4 «câu tương tự đã xác nhận lúc soạn» (cờ THREAD_SUGGEST, THREAD_SUGGEST_MIN / _RPM); Gate nil = tắt.
	Suggest SuggestConfig
	// Public: registry tool của kênh công khai (chỉ search_library, SRS FEAT-docs-calendar 213 / US-P8-02 AC12); nil = tắt. Câu hỏi «có tài liệu nào về X» được trả lời từ kết quả tool.
	Public *agent.PublicRegistry
	// Scope: cổng phạm vi cho câu AI đầu (worker); nil = tắt, giữ luật và sàn cũ.
	Scope *ScopeGate
	// Regress: cờ REGRESSION_CAPTURE theo lớp (ca hồi quy khi bài đăng bị sửa / loại); nil = tắt.
	Regress SuggestGate
	// Shared (đợt 3, THREAD_AI_SHARED_PIPELINE): câu AI đầu dùng đường hỏi–đáp của chat riêng; nil = cách cũ (mặc định).
	Shared SharedPipeline
}

// Actor là người gọi: danh tính từ JWT, vai TRONG LỚP từ CourseAccessGuard.
type Actor struct {
	UserID  uuid.UUID
	Role    auth.Role
	TraceID string
}

// Staff: TEACHER hoặc TA của lớp.
func (a Actor) Staff() bool { return a.Role == auth.RoleTeacher || a.Role == auth.RoleTA }

func (a Actor) callGroup() llm.CallGroup {
	if a.Staff() {
		return llm.GroupStaff
	}
	return llm.GroupStudent
}

func (s *Service) now() time.Time {
	if s.Clock == nil {
		return time.Now().UTC()
	}
	return s.Clock.Now()
}

// ---- hình dạng trả về -----------------------------------------------------------------------------------------------------------

// Author là tên công khai với cả lớp (Q3): không email, MSSV, user_id.
type Author struct {
	FullName string  `json:"full_name"`
	Role     string  `json:"role"`
	IsMe     bool    `json:"is_me"`
	Suffix   *string `json:"suffix,omitempty"` // hậu tố trùng tên A, B, C… (§5.8); chỉ có ở chi tiết câu hỏi
}

// ThreadRow là một hàng của danh sách.
type ThreadRow struct {
	ID             uuid.UUID `json:"id"`
	Title          string    `json:"title"`
	Preview        string    `json:"preview"`
	Tags           []string  `json:"tags"`
	WeekNo         *int16    `json:"week_no"`
	Author         Author    `json:"author"`
	AnswerState    *string   `json:"answer_state"` // PENDING | VERIFIED | CORRECTED | null (chưa có); Staff thêm REJECTED
	ReplyCount     int32     `json:"reply_count"`
	LastActivityAt time.Time `json:"last_activity_at"`
	CreatedAt      time.Time `json:"created_at"`
	// Staff: lý do AI bỏ qua (NO_CONTEXT / LOW_SCORE / LLM_UNAVAILABLE) hoặc PENDING / ANSWERED.
	AIState *string `json:"ai_state,omitempty"`
	Hidden  *Hidden `json:"hidden"` // chỉ Staff và chủ bài thấy bài ẩn
	Pinned  bool    `json:"pinned"`
	Edited  bool    `json:"edited"`
	// §6.6: đã có câu hay nhất; câu AI đầu bị bỏ qua vì lý do khác OUT_OF_SCOPE (nhãn «Đang chờ giảng viên»); Staff: số câu AI chờ duyệt (mọi vị trí).
	HasBestAnswer  bool   `json:"has_best_answer"`
	AwaitingStaff  bool   `json:"awaiting_staff"`
	AIPendingCount *int32 `json:"ai_pending_count,omitempty"`
}

// Hidden là trạng thái ẩn: `auto` = ẩn tự động chờ duyệt; lý do không lộ người báo cáo.
type Hidden struct {
	Reason string `json:"reason"`
	Auto   bool   `json:"auto"`
}

func hiddenOf(at *time.Time, reason *string, auto bool) *Hidden {
	if at == nil {
		return nil
	}
	return &Hidden{Reason: deref(reason), Auto: auto}
}

// ThreadPage là một trang danh sách.
type ThreadPage struct {
	Pinned     []ThreadRow `json:"pinned"` // trang đầu: ≤ THREAD_PIN_MAX thread đang ghim (không lặp trong items)
	Items      []ThreadRow `json:"items"`
	NextCursor *string     `json:"next_cursor"`
}

// Filter là bộ lọc danh sách.
type Filter struct {
	Week  *int
	Tag   string
	State string // pending | verified | none | ""
	Q     string
}

func escapeLike(q string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q)
}

// List: danh sách của lớp theo vai (sinh viên không thấy bài AI REJECTED / ẩn; thread vẫn hiện).
func (s *Service) List(ctx context.Context, a Actor, courseID uuid.UUID, f Filter, p httpx.PageParams) (ThreadPage, error) {
	arg := store.ThreadListParams{CourseID: courseID, IsStaff: a.Staff(), ViewerID: a.UserID, PageLimit: int32(p.Fetch())} //nolint:gosec // ≤ 101
	if f.Week != nil {
		w := int32(*f.Week) //nolint:gosec // 1–20 đã kiểm
		arg.WeekNo = &w
	}
	if f.Tag != "" {
		arg.Tag = &f.Tag
	}
	if q := strings.TrimSpace(f.Q); q != "" {
		e := escapeLike(q)
		arg.Q = &e
	}
	if f.State != "" {
		arg.State = &f.State
	}
	q := store.New(s.Pool)
	out := ThreadPage{Pinned: []ThreadRow{}}
	var pinned []store.ThreadListRow
	if p.Cursor == nil { // ghim chỉ ở trang đầu, cùng bộ lọc
		pin := arg
		pin.OnlyPinned, pin.PageLimit = true, int32(s.Limits.pinMax()) //nolint:gosec // ≤ 10
		var err error
		if pinned, err = q.ThreadList(ctx, pin); err != nil {
			return ThreadPage{}, fmt.Errorf("thread: ghim: %w", err)
		}
	}
	if p.Cursor != nil {
		arg.CursorAt, arg.CursorID = &p.Cursor.CreatedAt, &p.Cursor.ID
	}
	rows, err := q.ThreadList(ctx, arg)
	if err != nil {
		return ThreadPage{}, fmt.Errorf("thread: danh sách: %w", err)
	}
	out.Items = make([]ThreadRow, 0, len(rows))
	if len(rows) > p.Limit {
		rows = rows[:p.Limit]
		c := httpx.EncodeCursor(rows[len(rows)-1].LastActivityAt, rows[len(rows)-1].ID.String())
		out.NextCursor = &c
	}
	ids := make([]uuid.UUID, 0, len(pinned)+len(rows))
	for _, r := range pinned {
		ids = append(ids, r.ID)
	}
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	tags, err := s.LoadMentionPreviews(ctx, q, courseID, ids, nil) // xem trước: thay tag SAU rồi mới cắt (§5.7)
	if err != nil {
		return ThreadPage{}, err
	}
	for _, r := range pinned {
		out.Pinned = append(out.Pinned, listRow(r, a, previewOf(r.Body, r.BodyEscaped, tags[r.ID])))
	}
	for _, r := range rows {
		out.Items = append(out.Items, listRow(r, a, previewOf(r.Body, r.BodyEscaped, tags[r.ID])))
	}
	return out, nil
}

func listRow(r store.ThreadListRow, a Actor, preview string) ThreadRow {
	row := ThreadRow{ID: r.ID, Title: r.Title, Preview: preview, Tags: r.Tags, WeekNo: r.WeekNo, Author: Author{FullName: r.AuthorName, Role: string(r.AuthorRole), IsMe: r.AuthorID == a.UserID},
		AnswerState: nilIfEmpty(r.AiVerification), ReplyCount: r.ReplyCount, LastActivityAt: r.LastActivityAt, CreatedAt: r.CreatedAt,
		Hidden: hiddenOf(r.HiddenAt, r.HiddenReason, r.HiddenAuto), Pinned: r.PinnedAt != nil, Edited: r.EditedAt != nil,
		HasBestAnswer: r.HasBestAnswer, AwaitingStaff: r.AwaitingStaff}
	if a.Staff() {
		st := string(r.AiState)
		row.AIState = &st
		row.AIPendingCount = &r.AiPendingCount
	}
	return row
}

// PostOut là một bài. Khoá `confidence`, `ai_body`, `rejected` chỉ có ở phản hồi cho Staff (projection sinh viên không có).
type PostOut struct {
	ID           uuid.UUID       `json:"id"`
	Kind         string          `json:"kind"` // AI | HUMAN
	Author       *Author         `json:"author"`
	Body         string          `json:"body"`
	Verification *string         `json:"verification_state"` // chỉ bài AI
	Citations    json.RawMessage `json:"citations"`
	Version      int32           `json:"version"`
	CreatedAt    time.Time       `json:"created_at"`
	Confidence   *string         `json:"confidence,omitempty"`
	AIBody       *string         `json:"ai_body,omitempty"`
	Rejected     *bool           `json:"rejected,omitempty"`
	Hidden       *Hidden         `json:"hidden"`
	Edited       bool            `json:"edited"`
	// Nhánh (§6.4): `root_id` là đầu nhánh (null ở bài cấp đầu; riêng best_answer luôn có), `reply_to` là bài được trả lời.
	RootID   *uuid.UUID   `json:"root_id"`
	ReplyTo  *ReplyTo     `json:"reply_to"`
	Mentions []MentionOut `json:"mentions"`
	Ask      *Ask         `json:"ask"`
	IsBest   bool         `json:"is_best"`
}

// ThreadDetail là thread + bài.
type ThreadDetail struct {
	ID             uuid.UUID  `json:"id"`
	Title          string     `json:"title"`
	Body           string     `json:"body"`
	Tags           []string   `json:"tags"`
	WeekNo         *int16     `json:"week_no"`
	Author         Author     `json:"author"`
	ReplyCount     int32      `json:"reply_count"`
	CreatedAt      time.Time  `json:"created_at"`
	LastActivityAt time.Time  `json:"last_activity_at"`
	AIState        *string    `json:"ai_state,omitempty"`
	AISkipReason   *string    `json:"ai_skip_reason,omitempty"`
	AIUnanswered   bool       `json:"ai_unanswered,omitempty"`
	SimilarOf      *uuid.UUID `json:"similar_of"`
	Version        int32      `json:"version"`
	Hidden         *Hidden    `json:"hidden"`
	Pinned         bool       `json:"pinned"`
	Edited         bool       `json:"edited"`
	BestPostID     *uuid.UUID `json:"best_post_id"`
	// Tag trong nội dung câu hỏi; `body` ở dạng đã thoát (§5.7).
	Mentions []MentionOut `json:"mentions"`
}

// ThreadView là phản hồi của GET thread: `posts` chỉ còn bài cấp đầu, mỗi bài kèm nhánh (§6.3).
type ThreadView struct {
	Thread     ThreadDetail `json:"thread"`
	BestAnswer *PostNode    `json:"best_answer"`
	Posts      []PostNode   `json:"posts"`
	Focus      *FocusOut    `json:"focus"`
	NextCursor *string      `json:"next_cursor"`
}

func notFound() *apierr.Error { return apierr.New(http.StatusNotFound, apierr.NotFound) }

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// SimilarRow là một thread tương tự.
type SimilarRow struct {
	ID      uuid.UUID `json:"id"`
	Title   string    `json:"title"`
	Preview string    `json:"preview"`
}

// Similar: ≤ 3 thread cùng lớp có cosine ≥ SimilarMin; không gồm chính nó / thread có bài AI bị loại hay ẩn.
func (s *Service) Similar(ctx context.Context, courseID, id uuid.UUID) ([]SimilarRow, error) {
	return s.SimilarFor(ctx, Actor{}, courseID, id)
}

// SimilarFor là Similar theo người đọc: thread ẩn chỉ Staff / chủ bài mở được (người khác 404).
func (s *Service) SimilarFor(ctx context.Context, a Actor, courseID, id uuid.UUID) ([]SimilarRow, error) {
	q := store.New(s.Pool)
	if _, err := q.ThreadDetail(ctx, store.ThreadDetailParams{CourseID: courseID, ID: id, IsStaff: a.Staff(), ViewerID: a.UserID}); errors.Is(err, pgx.ErrNoRows) {
		return nil, notFound()
	} else if err != nil {
		return nil, fmt.Errorf("thread: nạp thread: %w", err)
	}
	rows, err := q.ThreadSimilar(ctx, store.ThreadSimilarParams{CourseID: courseID, ID: id, MinCosine: SimilarMin, Lim: 3})
	if err != nil {
		return nil, fmt.Errorf("thread: thread tương tự: %w", err)
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	tags, err := s.LoadMentionPreviews(ctx, q, courseID, ids, nil)
	if err != nil {
		return nil, err
	}
	out := make([]SimilarRow, 0, len(rows))
	for _, r := range rows {
		out = append(out, SimilarRow{ID: r.ID, Title: r.Title, Preview: previewOf(r.Body, r.BodyEscaped, tags[r.ID])})
	}
	return out, nil
}

// ---- tường lửa: precheck / đăng ----------------------------------------------------------------------------------------------------

// PrecheckOut là phản hồi của precheck.
type PrecheckOut struct {
	Allowed          bool     `json:"allowed"`
	Reasons          []Reason `json:"reasons"`
	RedactedText     string   `json:"redacted_text"`
	RedactedTitle    string   `json:"redacted_title"`
	PersonalQuestion bool     `json:"personal_question"`
}

// Precheck không ghi gì (không forum_*, không pii_events); giới hạn 60 yêu cầu / phút / người.
func (s *Service) Precheck(ctx context.Context, a Actor, courseID uuid.UUID, title, body string, mentions ...MentionInput) (PrecheckOut, error) {
	if err := s.rate(ctx, "precheck", a.UserID, PrecheckPerMin); err != nil {
		return PrecheckOut{}, err
	}
	if utf8.RuneCountInString(title) > 4000 || utf8.RuneCountInString(body) > 20000 {
		return PrecheckOut{}, apierr.Validation(apierr.FieldError{Field: "body", Code: "max", Message: "Nội dung quá dài."})
	}
	stored, err := draftBody(body, mentions)
	if err != nil {
		return PrecheckOut{}, err
	}
	v, err := s.FW.CheckPostBody(llm.WithCallGroup(ctx, a.callGroup()), courseID, title, stored)
	if err != nil {
		return PrecheckOut{}, err
	}
	return PrecheckOut{Allowed: v.Allowed, Reasons: nonNil(v.Reasons), RedactedText: v.RedactedBody, RedactedTitle: v.RedactedTitle, PersonalQuestion: v.Personal}, nil
}

func nonNil(r []Reason) []Reason {
	if r == nil {
		return []Reason{}
	}
	return r
}

// rate: cửa sổ cố định theo phút; Redis lỗi → bỏ qua giới hạn.
func (s *Service) rate(ctx context.Context, name string, uid uuid.UUID, limit int) error {
	_, err := s.take(ctx, name, uid, limit)
	return err
}

// take như rate, kèm hàm trả lại đúng lượt vừa lấy (bài không đăng được do lỗi phía hệ thống thì không tính vào hạn mức của sinh viên).
func (s *Service) take(ctx context.Context, name string, uid uuid.UUID, limit int) (func(), error) {
	none := func() {}
	if s.Redis == nil {
		return none, nil
	}
	now := s.now()
	k := fmt.Sprintf("ep:rl:%s:%s:%d", name, uid, now.Unix()/60)
	n, err := s.Redis.Incr(ctx, k).Result()
	if err != nil {
		return none, nil
	}
	if n == 1 {
		_ = s.Redis.Expire(ctx, k, 70*time.Second).Err()
	}
	if int(n) > limit {
		return none, apierr.New(http.StatusTooManyRequests, apierr.RateLimited).WithRetryAfter(int(60 - now.Unix()%60))
	}
	return func() {
		ctx := context.WithoutCancel(ctx)
		pipe := s.Redis.TxPipeline()
		pipe.Decr(ctx, k)
		pipe.Expire(ctx, k, 70*time.Second) // khoá có thể vừa hết hạn: DECR tạo lại khoá không TTL
		if _, err := pipe.Exec(ctx); err != nil && s.Log != nil {
			s.Log.WarnContext(ctx, "thread: trả lại lượt đăng lỗi", "error", err)
		}
	}, nil
}

// gate chạy cùng thứ tự trên cả bốn đường ghi (§6.2). Chỉ sửa bài mới
// được giữ tag của thành viên đã rời lớp, nên bài mới dùng UUID rỗng.
type publication struct {
	title, body string
	vec         []float32
	mentions    []ResolvedMention
}

func (s *Service) gate(ctx context.Context, a Actor, courseID uuid.UUID, title, body string, redact bool, mentions []MentionInput, old *target, ask bool) (publication, error) {
	threadID := uuid.Nil
	var postID *uuid.UUID
	allowAI := ask && s.AskAIEnabled
	if old != nil {
		threadID = old.threadID
		if old.kind == KindPost {
			postID = &old.id
		}
		allowAI = forumbody.HasAI(old.body, old.escaped)
	}
	p, err := ParseBody(strings.TrimSpace(body), mentions, allowAI)
	if err != nil {
		return publication{}, err
	}
	if agent.DetectIntent(title+"\n"+p.Stored) == agent.IntentCrisis {
		return publication{}, apierr.New(http.StatusUnprocessableEntity, apierr.CrisisSupport).WithMessage(agent.CrisisText(s.Support)).WithDetails(map[string]any{"actions": []string{"OPEN_PRIVATE_CHAT"}})
	}
	if err = s.guardExam(ctx, a); err != nil {
		return publication{}, err
	}
	refund, err := s.postRate(ctx, a, title == "")
	if err != nil {
		return publication{}, err
	}
	if ask && !p.HasAI {
		return publication{}, mentionInvalid()
	}
	ms, err := s.ResolveMentions(ctx, store.New(s.Pool), courseID, threadID, postID, p)
	if err != nil {
		return publication{}, err
	}
	title, body, vec, err := s.firewall(llm.WithCallGroup(ctx, a.callGroup()), a, courseID, title, p.Stored, redact, refund)
	return publication{title, body, vec, ms}, err
}

func (s *Service) firewall(ctx context.Context, a Actor, courseID uuid.UUID, title, body string, redact bool, refund func()) (string, string, []float32, error) {
	v, err := s.FW.CheckPublishBody(ctx, courseID, title, body)
	if err != nil {
		refund()
		return "", "", nil, checkErr(err)
	}
	if v.Allowed {
		return title, body, v.Vec, nil
	}
	if redact && !v.Personal {
		again, err := s.FW.CheckPublishBody(ctx, courseID, v.RedactedTitle, v.RedactedBody)
		if err != nil {
			refund()
			return "", "", nil, checkErr(err)
		}
		if again.Allowed {
			s.piiEvents(ctx, a, courseID, v.Reasons, store.PiiActionREDACTED)
			return v.RedactedTitle, v.RedactedBody, nil, nil
		}
		v = again // bản "đã ẩn" vẫn còn PII → không tin, chặn
	}
	s.piiEvents(ctx, a, courseID, v.Reasons, store.PiiActionBLOCKED)
	return "", "", nil, apierr.New(http.StatusUnprocessableEntity, apierr.PIIDetected).WithDetails(map[string]any{
		"reasons": nonNil(v.Reasons), "redacted_text": v.RedactedBody, "redacted_title": v.RedactedTitle, "personal_question": v.Personal,
	})
}

// postRate: giới hạn phút của sinh viên khi đăng / sửa; Staff trả lời hàng loạt nên không bị giới hạn.
func (s *Service) postRate(ctx context.Context, a Actor, comment bool) (func(), error) {
	name, limit := "thread", s.Limits.PostPerMin
	if comment {
		name, limit = "comment", s.Limits.CommentPerMin
	}
	if limit <= 0 || a.Staff() {
		return func() {}, nil
	}
	return s.take(ctx, name, a.UserID, limit)
}

func (s *Service) daily() quota.Daily {
	return quota.Daily{Redis: s.Redis, Name: "thread_ai", Limit: s.Limits.AIDaily}
}

// queueAnswer xếp việc AI trả lời trong giao dịch của người gọi. Sinh viên hết lượt trong ngày (hoặc không đọc được hạn mức): bài vẫn đăng, AI bỏ qua.
// Trả lượt đã giữ để người gọi hoàn lại nếu giao dịch không commit.
func (s *Service) queueAnswer(ctx context.Context, tx pgx.Tx, a Actor, courseID, threadID uuid.UUID) (quota.Ticket, error) {
	var t quota.Ticket
	now := s.now()
	if !a.Staff() {
		var err error
		if t, err = s.daily().Take(ctx, a.UserID, now); err != nil {
			if !errors.Is(err, quota.ErrExhausted) && s.Log != nil {
				s.Log.ErrorContext(ctx, "thread: không đọc được hạn mức ngày, AI bỏ qua", "error", err)
			}
			reason := SkipLLMUnavailable
			if errors.Is(err, quota.ErrExhausted) {
				reason = "QUOTA"
			}
			if _, err := store.New(tx).ThreadMarkSkipped(ctx, store.ThreadMarkSkippedParams{ID: threadID, Reason: &reason}); err != nil {
				return "", fmt.Errorf("thread: ghi SKIPPED: %w", err)
			}
			return "", nil
		}
	}
	var day string
	if t != "" {
		day = now.UTC().Add(7 * time.Hour).Format("20060102")
	}
	if err := store.New(tx).ReserveThreadAnswer(ctx, store.ReserveThreadAnswerParams{ID: threadID, CallGroup: string(a.callGroup()), QuotaDay: day}); err != nil {
		return t, fmt.Errorf("thread: lưu nhóm trần: %w", err)
	}
	return t, s.enqueueAnswer(ctx, tx, a.UserID, courseID, threadID)
}

func (s *Service) enqueueAnswer(ctx context.Context, tx pgx.Tx, owner, courseID, threadID uuid.UUID) error {
	_, err := s.Jobs.EnqueueTx(ctx, tx, owner, KindAnswer, map[string]any{"thread_id": threadID, "course_id": courseID})
	return err
}

func (s *Service) refundDay(ctx context.Context, t quota.Ticket) {
	if err := s.daily().Refund(context.WithoutCancel(ctx), t); err != nil && s.Log != nil {
		s.Log.WarnContext(ctx, "thread: hoàn lượt hạn mức ngày lỗi", "error", err)
	}
}

// checkErr: cổng kiểm bài không kết luận được → mã riêng «Chưa đăng được, thử lại sau.»; lỗi khác của tường lửa → như trước.
func checkErr(err error) *apierr.Error {
	if errors.Is(err, errCheckUnavailable) {
		return apierr.New(http.StatusServiceUnavailable, apierr.PostCheckUnavailable)
	}
	return unavailableErr()
}

func unavailableErr() *apierr.Error {
	return apierr.New(http.StatusServiceUnavailable, apierr.ChatUnavailable)
}

// piiEvents ghi MỘT dòng mỗi loại (chỉ loại + số đếm, không nội dung). Lỗi chỉ log.
func (s *Service) piiEvents(ctx context.Context, a Actor, courseID uuid.UUID, rs []Reason, action store.PiiAction) {
	q := store.New(s.Pool)
	for _, r := range rs {
		if err := q.InsertPIIEvent(ctx, store.InsertPIIEventParams{CourseID: courseID, UserID: a.UserID, Channel: store.ChatChannelPUBLIC, PiiType: store.PiiKind(r.Type), Count: int32(r.Count), Action: action}); err != nil && s.Log != nil { //nolint:gosec // đếm nhỏ
			s.Log.WarnContext(ctx, "thread: ghi pii_events lỗi", "error", err)
		}
	}
}

// RecordSwitched ghi SWITCHED cho `from-draft` (số Finding tính lại phía máy chủ).
func (s *Service) RecordSwitched(ctx context.Context, userID, courseID uuid.UUID, title, body string) {
	// FromDraft chỉ cho sinh viên của lớp chuyển sang chat riêng.
	v, err := s.FW.CheckPost(llm.WithCallGroup(ctx, llm.GroupStudent), courseID, title, body)
	if err != nil {
		return
	}
	s.piiEvents(ctx, Actor{UserID: userID}, courseID, v.Reasons, store.PiiActionSWITCHED)
}

// CreateIn là thân POST …/threads.
type CreateIn struct {
	Mentions []MentionInput `json:"mentions"`
	Title    string         `json:"title" validate:"required"`
	Body     string         `json:"body" validate:"required"`
	Tags     []string       `json:"tags"`
	WeekNo   *int           `json:"week_no"`
	Redact   bool           `json:"redact"`
}

func validField(field, msg string) *apierr.Error {
	return apierr.Validation(apierr.FieldError{Field: field, Code: "invalid", Message: msg})
}

// Khi đã gửi COMMIT, ngắt kết nối không được khiến request hoàn vé đã giao cho worker.
func commitReserved(ctx context.Context, tx pgx.Tx) error {
	return tx.Commit(context.WithoutCancel(ctx))
}

// Create đăng câu hỏi, tag và việc AI đầu cùng giao dịch.
func (s *Service) Create(ctx context.Context, a Actor, courseID uuid.UUID, in CreateIn) (ThreadView, error) {
	if err := s.writable(ctx, courseID); err != nil {
		return ThreadView{}, err
	}
	title, body, tags, err := checkThreadInput(in.Title, in.Body, in.Tags, in.WeekNo)
	if err != nil {
		return ThreadView{}, err
	}
	pub, err := s.gate(ctx, a, courseID, title, body, in.Redact, in.Mentions, nil, false)
	title, body, vec := pub.title, pub.body, pub.vec
	if err != nil {
		return ThreadView{}, err
	}
	var emb *pgvector.Vector
	if len(vec) == llm.EmbedDims {
		v := pgvector.NewVector(vec)
		emb = &v
	}
	var week *int32
	if in.WeekNo != nil {
		w := int32(*in.WeekNo) //nolint:gosec // 1–20
		week = &w
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return ThreadView{}, fmt.Errorf("thread: mở giao dịch: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	row, err := store.New(tx).ThreadInsert(ctx, store.ThreadInsertParams{CourseID: courseID, AuthorID: a.UserID, Title: title, Body: body, Tags: tags, WeekNo: weekPtr16(week), Embedding: emb})
	if err != nil {
		return ThreadView{}, fmt.Errorf("thread: lưu thread: %w", err)
	}
	if len(pub.mentions) > 0 {
		if err := SaveMentions(ctx, store.New(tx), courseID, row.ID, nil, pub.mentions); err != nil {
			return ThreadView{}, err
		}
	}
	pending := s.NotifyMentioned(ctx, tx, a, courseID, row.ID, nil, pub.mentions)
	day, err := s.queueAnswer(ctx, tx, a, courseID, row.ID)
	saved := false
	defer func() {
		if !saved {
			s.refundDay(ctx, day)
		}
	}()
	if err != nil {
		return ThreadView{}, err
	}
	if _, err := outbox.Write(ctx, tx, TopicCreated, map[string]any{"thread_id": row.ID, "course_id": courseID}); err != nil {
		return ThreadView{}, fmt.Errorf("thread: outbox: %w", err)
	}
	if err := commitReserved(ctx, tx); err != nil {
		return ThreadView{}, fmt.Errorf("thread: commit: %w", err)
	}
	saved = true
	s.Notify.Announce(context.WithoutCancel(ctx), pending...)
	view, err := s.Get(ctx, a, courseID, row.ID, httpx.PageParams{Limit: httpx.DefaultLimit})
	for i := range view.Thread.Mentions {
		view.Thread.Mentions[i].omitName()
	}
	return view, err
}

func weekPtr16(w *int32) *int16 {
	if w == nil {
		return nil
	}
	v := int16(*w) //nolint:gosec // 1–20
	return &v
}

// guardExam: khoá giờ thi (Q2) chạy TRƯỚC tường lửa / DB: khoá → ghi CHAT_BLOCKED + 409 EXAM_IN_PROGRESS; tra lỗi → 503.
func (s *Service) guardExam(ctx context.Context, a Actor) error {
	lk, locked, err := s.Lock.IsLocked(ctx, a.UserID)
	if err != nil {
		return unavailableErr()
	}
	if locked {
		if err := s.Lock.RecordChatBlocked(ctx, a.UserID, lk.AttemptID); err != nil && s.Log != nil {
			s.Log.WarnContext(ctx, "thread: ghi CHAT_BLOCKED lỗi", "error", err)
		}
		return apierr.New(http.StatusConflict, apierr.ExamInProgress).WithDetails(map[string]any{"until": lk.Until.UTC().Format(time.RFC3339)})
	}
	return nil
}

// ---- bình luận -----------------------------------------------------------------------------------------------------------------------

// CommentIn là thân POST …/threads/{id}/posts.
type CommentIn struct {
	ReplyToID *uuid.UUID     `json:"reply_to_id"`
	Mentions  []MentionInput `json:"mentions"`
	AskAI     bool           `json:"ask_ai"`
	Body      string         `json:"body" validate:"required"`
	Redact    bool           `json:"redact"`
}

// Comment khoá câu hỏi trước rồi mới khoá đích và đầu nhánh theo id.
func (s *Service) Comment(ctx context.Context, a Actor, courseID, threadID uuid.UUID, in CommentIn) (PostOut, error) {
	q := store.New(s.Pool)
	if _, err := q.ThreadDetail(ctx, store.ThreadDetailParams{CourseID: courseID, ID: threadID, IsStaff: a.Staff(), ViewerID: a.UserID}); errors.Is(err, pgx.ErrNoRows) {
		return PostOut{}, notFound()
	} else if err != nil {
		return PostOut{}, err
	}
	if err := s.writable(ctx, courseID); err != nil {
		return PostOut{}, err
	}
	pub, err := s.gate(ctx, a, courseID, "", in.Body, in.Redact, in.Mentions, nil, in.AskAI)
	if err != nil {
		return PostOut{}, err
	}
	var r askReservation
	if in.AskAI {
		r = s.reserveAsk(ctx, a)
		defer func() {
			if r.ticket != "" {
				s.refundDay(ctx, r.ticket)
			}
		}()
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return PostOut{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	tq := store.New(tx)
	t, err := s.lockTarget(ctx, tq, courseID, KindThread, threadID)
	if err != nil {
		return PostOut{}, err
	}
	if !t.visibleTo(a) {
		return PostOut{}, notFound()
	}
	arg := store.InsertThreadCommentParams{CourseID: courseID, ThreadID: threadID, Body: pub.body, AuthorID: a.UserID, ReplyToID: in.ReplyToID}
	var recipient *uuid.UUID
	if in.ReplyToID != nil {
		rows, err := tq.LockReplyTarget(ctx, store.LockReplyTargetParams{CourseID: courseID, ThreadID: threadID, ID: *in.ReplyToID})
		if err != nil {
			return PostOut{}, err
		}
		for _, p := range rows {
			if p.ID != *in.ReplyToID {
				continue
			}
			if p.DeletedAt != nil || p.HiddenAt != nil || p.VerificationState == store.PostVerificationREJECTED {
				return PostOut{}, apierr.New(http.StatusConflict, apierr.ReplyTargetGone)
			}
			recipient = p.AuthorID
			arg.ParentID = p.ParentID
			if arg.ParentID == nil {
				arg.ParentID = in.ReplyToID
			}
		}
		if arg.ParentID == nil {
			return PostOut{}, notFound()
		}
	}
	id, err := tq.InsertThreadComment(ctx, arg)
	if err != nil {
		return PostOut{}, fmt.Errorf("thread: lưu bình luận: %w", err)
	}
	if err = tq.BumpForumThread(ctx, store.BumpForumThreadParams{CourseID: courseID, ID: threadID}); err != nil {
		return PostOut{}, err
	}
	if len(pub.mentions) > 0 {
		if err = SaveMentions(ctx, tq, courseID, threadID, &id, pub.mentions); err != nil {
			return PostOut{}, err
		}
	}
	queued := false
	if in.AskAI {
		queued, err = s.registerAsk(ctx, tx, a, courseID, threadID, id, r, false)
		if err != nil {
			return PostOut{}, err
		}
	}
	pending := s.NotifyMentioned(ctx, tx, a, courseID, threadID, &id, pub.mentions)
	pending = append(pending, s.replyNotifications(ctx, tx, a, courseID, threadID, id, t.author, recipient, in.ReplyToID == nil)...)
	if err = commitReserved(ctx, tx); err != nil {
		return PostOut{}, fmt.Errorf("thread: commit: %w", err)
	}
	if queued {
		r.ticket = ""
	}
	s.Notify.Announce(context.WithoutCancel(ctx), pending...)
	post, err := s.postView(ctx, q, courseID, id, a)
	for i := range post.Mentions {
		post.Mentions[i].omitName()
	}
	return post, err
}

// Tag đã ghi trước; cùng khoá khử trùng nên trả lời đứng trước chuông của chủ câu hỏi.
func (s *Service) replyNotifications(ctx context.Context, tx pgx.Tx, a Actor, course, thread, id uuid.UUID, owner, recipient *uuid.UUID, top bool) []notify.Row {
	sp, err := tx.Begin(ctx)
	if err != nil {
		return nil
	}
	defer func() { _ = sp.Rollback(context.WithoutCancel(ctx)) }()
	q := store.New(sp)
	var rows []notify.Row
	link := "/threads/" + thread.String() + "?post=" + id.String()
	for i, to := range []*uuid.UUID{recipient, owner} {
		if to == nil || *to == a.UserID {
			continue
		}
		active, err := q.IsReplyRecipient(ctx, store.IsReplyRecipientParams{CourseID: course, Recipient: *to})
		if err != nil {
			return nil
		}
		if !active {
			continue
		}
		typ, title := "THREAD_COMMENT_REPLIED", "Có người trả lời bình luận của bạn"
		if i == 1 {
			typ, title = "THREAD_REPLY", "Có bình luận mới trong câu hỏi của bạn"
			if top && enqueueMail(ctx, sp, *to, thread, &id, "REPLY") != nil {
				return nil
			}
		}
		row, created, err := notify.SendTx(ctx, q, notify.Spec{UserID: *to, CourseID: &course, Type: typ, Title: title, Link: &link, DedupeKey: "reply:" + id.String()})
		if err != nil {
			return nil
		}
		if created {
			rows = append(rows, row)
		}
	}
	if sp.Commit(ctx) != nil {
		return nil
	}
	return rows
}

// notify ghi chuông cho `to` trong giao dịch của người gọi qua một cửa `notify` (idempotent theo dedupe_key); người gọi Announce sau commit.
// Lỗi chỉ log: không làm hỏng việc chính.
func (s *Service) notify(ctx context.Context, q *store.Queries, to, courseID, threadID uuid.UUID, typ, title, dedupe string) (notify.Row, bool) {
	return s.notifyPost(ctx, q, to, courseID, threadID, uuid.Nil, typ, title, dedupe)
}

func (s *Service) notifyPost(ctx context.Context, q *store.Queries, to, courseID, threadID, postID uuid.UUID, typ, title, dedupe string) (notify.Row, bool) {
	link := "/threads/" + threadID.String()
	if postID != uuid.Nil {
		link += "?post=" + postID.String()
	}
	row, created, err := notify.SendTx(ctx, q, notify.Spec{UserID: to, CourseID: &courseID, Type: typ, Title: title, Link: &link, DedupeKey: dedupe})
	if err != nil && s.Log != nil {
		s.Log.WarnContext(ctx, "thread: tạo thông báo lỗi", "error", err)
	}
	return row, created && err == nil
}

func nonEmptyPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func nilIfEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
