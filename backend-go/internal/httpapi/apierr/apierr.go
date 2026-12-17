// Package apierr: định dạng lỗi HTTP thống nhất {code, message, details?, retry_after?, trace_id} (SRS 6.1).
// Mọi middleware/handler (httpapi, auth, sse, jobs, testroutes) trả lỗi qua gói này — không tự viết JSON lỗi.
package apierr

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"go.opentelemetry.io/otel/trace"
)

// Mã lỗi (cột `code` ở SRS 6.1). Chuỗi này là khoá để frontend dịch lời văn.
const (
	BadRequest           = "BAD_REQUEST"
	Unauthenticated      = "UNAUTHENTICATED"
	TokenExpired         = "TOKEN_EXPIRED"
	TokenInvalid         = "TOKEN_INVALID"
	Forbidden            = "FORBIDDEN"
	NotFound             = "NOT_FOUND"
	MethodNotAllowed     = "METHOD_NOT_ALLOWED"
	Conflict             = "CONFLICT"
	VersionConflict      = "VERSION_CONFLICT"
	IdempotencyInProg    = "IDEMPOTENCY_IN_PROGRESS"
	PayloadTooLarge      = "PAYLOAD_TOO_LARGE"
	UnsupportedMediaType = "UNSUPPORTED_MEDIA_TYPE"
	ValidationFailed     = "VALIDATION_FAILED"
	InvalidCursor        = "INVALID_CURSOR"
	IdempotencyReused    = "IDEMPOTENCY_KEY_REUSED"
	IdempotencyRequired  = "IDEMPOTENCY_KEY_REQUIRED"
	RateLimited          = "RATE_LIMITED"
	SSELimitReached      = "SSE_LIMIT_REACHED"
	DailyLimitReached    = "DAILY_LIMIT_REACHED"
	AIDailyLimit         = "AI_DAILY_LIMIT" // trần lời gọi AI toàn hệ thống đã hết (khác hạn mức riêng của người dùng)
	Internal             = "INTERNAL"
	ServiceUnavailable   = "SERVICE_UNAVAILABLE"
	NotReady             = "NOT_READY"
	DeadlineExceeded     = "DEADLINE_EXCEEDED"

	// Cổng LLM (FEAT-llm-gateway SRS 6.1): 6 mã mới, tổng 28.
	Overloaded        = "OVERLOADED"
	LLMNotConfigured  = "LLM_NOT_CONFIGURED"
	LLMUnavailable    = "LLM_UNAVAILABLE"
	ProviderInUse     = "PROVIDER_IN_USE"
	ModelDimsMismatch = "MODEL_DIMS_MISMATCH"
	RouteInvalid      = "ROUTE_INVALID"

	// Tài khoản an toàn (FEAT-account-security SRS 6.1): 6 mã mới.
	InvalidCredentials = "INVALID_CREDENTIALS"
	LoginThrottled     = "LOGIN_THROTTLED"
	AccountDisabled    = "ACCOUNT_DISABLED"
	SessionRevoked     = "SESSION_REVOKED"
	LinkInvalid        = "LINK_INVALID"
	EmailNotVerified   = "EMAIL_NOT_VERIFIED"

	// Nền lớp học (FEAT-course-foundation SRS 6.1): 3 mã mới, tổng 37.
	JoinCodeInvalid = "JOIN_CODE_INVALID"
	CourseFull      = "COURSE_FULL"
	CourseArchived  = "COURSE_ARCHIVED"

	// Thi hằng tuần (FEAT-weekly-exam SRS 6.1): 12 mã mới.
	ExamNotOpen            = "EXAM_NOT_OPEN"
	AttemptAlreadySubmit   = "ATTEMPT_ALREADY_SUBMITTED"
	AttemptClosed          = "ATTEMPT_CLOSED"
	AttemptOtherTab        = "ATTEMPT_OTHER_TAB"
	DraftConflict          = "DRAFT_CONFLICT"
	ExamLocked             = "EXAM_LOCKED"
	QuestionInUse          = "QUESTION_IN_USE"
	ResultNotPublished     = "RESULT_NOT_PUBLISHED"
	SubmissionLimitReached = "SUBMISSION_LIMIT_REACHED"
	JudgeUnavailable       = "JUDGE_UNAVAILABLE"
	AppealWindowClosed     = "APPEAL_WINDOW_CLOSED"
	AppealExists           = "APPEAL_EXISTS"

	// Tài liệu (FEAT-docs-calendar SRS 6.1, US-P8-01): tải lên và nạp nền.
	FileTypeNotAllowed         = "FILE_TYPE_NOT_ALLOWED"
	FileTooLarge               = "FILE_TOO_LARGE"
	FileTypeMismatch           = "FILE_TYPE_MISMATCH"
	UploadIncomplete           = "UPLOAD_INCOMPLETE"
	UploadNotFound             = "UPLOAD_NOT_FOUND"
	DocumentDuplicate          = "DOCUMENT_DUPLICATE"
	DocumentDuplicateElsewhere = "DOCUMENT_DUPLICATE_ELSEWHERE"
	DocumentNotFailed          = "DOCUMENT_NOT_FAILED"
	DocumentNotReady           = "DOCUMENT_NOT_READY"
	DocumentSharedReadonly     = "DOCUMENT_SHARED_READONLY"
	AnswerKeyNotVisible        = "ANSWER_KEY_NOT_VISIBLE"
	FileGone                   = "FILE_GONE"
	RangeTooLarge              = "RANGE_TOO_LARGE"
	EventTimeInvalid           = "EVENT_TIME_INVALID"

	// Chat riêng (FEAT-private-chat-pii SRS 6.1, US-P3-05).
	ExamInProgress      = "EXAM_IN_PROGRESS"
	ChatBusy            = "CHAT_BUSY"
	MessageTooLong      = "MESSAGE_TOO_LONG"
	ChatUnavailable     = "CHAT_UNAVAILABLE"
	MessageNotRetryable = "MESSAGE_NOT_RETRYABLE"
	PIIDetected         = "PII_DETECTED"
	PostStateConflict   = "POST_STATE_CONFLICT"
	// PostCheckUnavailable: cổng kiểm bài công khai không kết luận được (decision và model dự phòng đều lỗi). Không lưu, không coi là bài riêng tư.
	PostCheckUnavailable = "POST_CHECK_UNAVAILABLE"
	// MentionInvalid: tag người không hợp lệ (SRS FEAT-thread-discussion E10); một câu cho mọi trường hợp để không dò được ai thuộc lớp nào.
	MentionInvalid = "MENTION_INVALID"

	// Escalation, kiểm duyệt Threads (FEAT-escalation-notify SRS 6.5).
	TicketAlreadyClaimed  = "TICKET_ALREADY_CLAIMED"
	TicketStateInvalid    = "TICKET_STATE_INVALID"
	TicketLimitReached    = "TICKET_LIMIT_REACHED"
	TicketReopenExpired   = "TICKET_REOPEN_EXPIRED"
	MessageNotEscalatable = "MESSAGE_NOT_ESCALATABLE"
	MessageNotRateable    = "MESSAGE_NOT_RATEABLE"
	PIIInAnswer           = "PII_IN_ANSWER"
	KnowledgePersonal     = "KNOWLEDGE_PERSONAL"
	AlreadyReported       = "ALREADY_REPORTED"
	CannotReportOwn       = "CANNOT_REPORT_OWN"
	EditLockedVerified    = "EDIT_LOCKED_VERIFIED"
	EditLockedBest        = "EDIT_LOCKED_BEST"
	ReplyTargetGone       = "REPLY_TARGET_GONE"
	PinLimit              = "PIN_LIMIT"
	CrisisSupport         = "CRISIS_SUPPORT"
	CourseHasStudents     = "COURSE_HAS_STUDENTS"

	// Lịch buổi học, điểm danh (FEAT-crm-360 SRS 6.5).
	SessionDuplicate     = "SESSION_DUPLICATE"
	SessionHasAttendance = "SESSION_HAS_ATTENDANCE"
	StudentNotInCourse   = "STUDENT_NOT_IN_COURSE"
	// Hồ sơ 360 (FEAT-crm-360 SRS 6.5).
	NotEnoughData    = "NOT_ENOUGH_DATA"
	OutreachLimit    = "OUTREACH_LIMIT"
	StudentNotActive = "STUDENT_NOT_ACTIVE"

	// Sổ điểm, công thức điểm (FEAT-gradebook SRS 6.4).
	SchemeNotConfirmed = "SCHEME_NOT_CONFIRMED"
	SchemeHasUnclear   = "SCHEME_HAS_UNCLEAR"
	SchemeNotDraft     = "SCHEME_NOT_DRAFT"
	NoDraft            = "NO_DRAFT"
	DraftExists        = "DRAFT_EXISTS"
	DocumentNotPolicy  = "DOCUMENT_NOT_POLICY"
	PolicyTooLong      = "POLICY_TOO_LONG"
	GradebookLocked    = "GRADEBOOK_LOCKED"
	GradesIncomplete   = "GRADES_INCOMPLETE"
	NotLocked          = "NOT_LOCKED"
	ItemNotEditable    = "ITEM_NOT_EDITABLE"
	ItemNotPublishable = "ITEM_NOT_PUBLISHABLE"
	ScoreOutOfRange    = "SCORE_OUT_OF_RANGE"
	ScorePrecision     = "SCORE_PRECISION"
	ImportHasErrors    = "IMPORT_HAS_ERRORS"
	FileInvalid        = "FILE_INVALID"
	TooManyRows        = "TOO_MANY_ROWS"
	NotEnoughGrades    = "NOT_ENOUGH_GRADES"
	FinalAlreadyLocked = "FINAL_ALREADY_LOCKED"
	ExtractionInvalid  = "EXTRACTION_INVALID"
)

// Error là một lỗi API. Status + Code + Message bắt buộc; Details/RetryAfter tuỳ chọn.
type Error struct {
	Status     int
	Code       string
	Message    string
	Details    any
	RetryAfter int // giây; > 0 thì đặt cả header Retry-After và trường retry_after
}

// Error cho phép dùng *Error như error thường.
func (e *Error) Error() string { return e.Code + ": " + e.Message }

// FieldError là một lỗi validation (`details[]` của 422 VALIDATION_FAILED).
type FieldError struct {
	Field   string `json:"field"`
	Code    string `json:"code"`
	Message string `json:"message"`
}

// New dựng lỗi với message mặc định (tiếng Việt) của code.
func New(status int, code string) *Error {
	return &Error{Status: status, Code: code, Message: DefaultMessage(code)}
}

// Validation dựng 422 VALIDATION_FAILED với danh sách lỗi trường.
func Validation(fields ...FieldError) *Error {
	e := New(http.StatusUnprocessableEntity, ValidationFailed)
	e.Details = fields
	return e
}

// WithDetails trả bản sao có details.
func (e *Error) WithDetails(d any) *Error { c := *e; c.Details = d; return &c }

// WithRetryAfter trả bản sao có retry_after (giây).
func (e *Error) WithRetryAfter(sec int) *Error { c := *e; c.RetryAfter = sec; return &c }

// WithMessage trả bản sao có message khác (vẫn phải tiếng Việt, không lộ nội bộ).
func (e *Error) WithMessage(m string) *Error { c := *e; c.Message = m; return &c }

type body struct {
	Code       string `json:"code"`
	Message    string `json:"message"`
	TraceID    string `json:"trace_id"`
	Details    any    `json:"details,omitempty"`
	RetryAfter int    `json:"retry_after,omitempty"`
}

// StatusClientClosed: client đóng kết nối trước khi có phản hồi (quy ước nginx); chỉ để nhật ký / số đo không đếm là lỗi 5xx.
const StatusClientClosed = 499

// Write ghi lỗi dạng JSON. trace_id lấy từ span trong ctx của request (otelhttp tạo ở middleware đầu tiên).
func Write(w http.ResponseWriter, r *http.Request, e *Error) {
	if e.Status == http.StatusInternalServerError {
		// Chỗ ghi lỗi CHUNG của mọi h.fail (DEF-R2-02, SRS 3.4): lỗi do ctx của request hết hạn / bị huỷ (DB, Redis, LLM trả context.DeadlineExceeded / Canceled)
		// rơi vào nhánh `default` của h.fail thành 500 INTERNAL. Hết hạn → 504 DEADLINE_EXCEEDED; client đã đi → không ghi 500 (499, không thân).
		ctx := r.Context()
		if dl, ok := ctx.Deadline(); ctx.Err() == context.DeadlineExceeded || (ok && ctx.Err() == nil && !time.Now().Before(dl)) {
			e = New(http.StatusGatewayTimeout, DeadlineExceeded)
		} else if ctx.Err() == context.Canceled {
			w.WriteHeader(StatusClientClosed)
			return
		}
	}
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	if e.RetryAfter > 0 {
		h.Set("Retry-After", strconv.Itoa(e.RetryAfter))
	}
	if e.Status == http.StatusMethodNotAllowed && h.Get("Allow") == "" {
		h.Set("Allow", http.MethodGet)
	}
	w.WriteHeader(e.Status)
	_ = json.NewEncoder(w).Encode(body{
		Code: e.Code, Message: e.Message, TraceID: trace.SpanContextFromContext(r.Context()).TraceID().String(),
		Details: e.Details, RetryAfter: e.RetryAfter,
	})
}

// DefaultMessage là lời văn tiếng Việt mặc định của từng mã; không lộ chi tiết nội bộ.
func DefaultMessage(code string) string {
	switch code {
	case BadRequest:
		return "Yêu cầu không đọc được."
	case Unauthenticated:
		return "Bạn cần đăng nhập để tiếp tục."
	case TokenExpired:
		return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
	case TokenInvalid:
		return "Phiên đăng nhập không hợp lệ."
	case Forbidden:
		return "Bạn không có quyền thực hiện thao tác này."
	case NotFound:
		return "Không tìm thấy."
	case MethodNotAllowed:
		return "Phương thức không được hỗ trợ."
	case Conflict:
		return "Xung đột trạng thái."
	case VersionConflict:
		return "Dữ liệu đã được người khác thay đổi. Hãy tải lại rồi thử lại."
	case IdempotencyInProg:
		return "Yêu cầu giống hệt đang được xử lý. Hãy thử lại sau giây lát."
	case PayloadTooLarge:
		return "Nội dung gửi lên quá lớn."
	case UnsupportedMediaType:
		return "Định dạng nội dung không được hỗ trợ."
	case ValidationFailed:
		return "Dữ liệu chưa hợp lệ."
	case InvalidCursor:
		return "Con trỏ phân trang không hợp lệ."
	case IdempotencyReused:
		return "Khoá Idempotency-Key đã dùng cho yêu cầu khác."
	case IdempotencyRequired:
		return "Thiếu tiêu đề Idempotency-Key."
	case RateLimited:
		return "Bạn thao tác quá nhanh. Hãy thử lại sau giây lát."
	case DailyLimitReached:
		return "Bạn đã dùng hết lượt hôm nay."
	case AIDailyLimit:
		return "Trợ lý AI đã dừng trả lời hôm nay. Thử lại vào ngày mai."
	case SSELimitReached:
		return "Đã đạt số kết nối thời gian thực tối đa."
	case ServiceUnavailable:
		return "Dịch vụ tạm thời không khả dụng. Hãy thử lại sau."
	case NotReady:
		return "Hệ thống chưa sẵn sàng."
	case DeadlineExceeded:
		return "Xử lý quá thời hạn."
	case Overloaded:
		return "Hệ thống đang rất đông. Vui lòng thử lại sau ít giây."
	case LLMNotConfigured:
		return "Chưa cấu hình nhà cung cấp AI. Hãy liên hệ quản trị viên."
	case LLMUnavailable:
		return "AI tạm thời không khả dụng. Hãy thử lại sau."
	case ProviderInUse:
		return "Nhà cung cấp đang được dùng cho một tác vụ. Hãy đổi tác vụ đó sang nhà khác trước."
	case ModelDimsMismatch:
		return "Mô hình này không dùng được cho tìm kiếm tài liệu."
	case RouteInvalid:
		return "Cấu hình mô hình cho tác vụ chưa hợp lệ."
	case InvalidCredentials:
		return "Email hoặc mật khẩu không đúng."
	case LoginThrottled:
		return "Bạn đã thử quá nhiều lần. Hãy thử lại sau ít phút."
	case AccountDisabled:
		return "Tài khoản đã bị khoá. Hãy liên hệ quản trị viên."
	case SessionRevoked:
		return "Bạn đã bị đăng xuất. Hãy đăng nhập lại."
	case LinkInvalid:
		return "Liên kết đã hết hạn hoặc đã được dùng."
	case EmailNotVerified:
		return "Hãy xác minh email trước khi vào lớp."
	case JoinCodeInvalid:
		return "Mã không hợp lệ hoặc đã hết hạn. Kiểm tra lại với giảng viên."
	case CourseFull:
		return "Lớp đã đủ sĩ số."
	case CourseArchived:
		return "Lớp này đã được lưu trữ."
	case ExamNotOpen:
		return "Bài thi hiện chưa mở hoặc đã đóng."
	case AttemptAlreadySubmit:
		return "Bạn đã nộp bài này rồi."
	case AttemptClosed:
		return "Đã hết thời gian làm bài."
	case AttemptOtherTab:
		return "Bài này đang được làm ở một tab khác."
	case DraftConflict:
		return "Bản nháp mã đã được lưu ở nơi khác. Hãy tải lại bản mới nhất."
	case ExamLocked:
		return "Bài thi đang bị khoá, chưa sửa được."
	case QuestionInUse:
		return "Câu hỏi đang được dùng trong bài thi nên chưa sửa được."
	case ResultNotPublished:
		return "Kết quả chưa được công bố."
	case SubmissionLimitReached:
		return "Bạn đã dùng hết số lần nộp cho bài này."
	case JudgeUnavailable:
		return "Máy chấm tạm thời chưa phản hồi. Hãy thử lại sau ít giây."
	case AppealWindowClosed:
		return "Đã hết hạn phúc khảo."
	case AppealExists:
		return "Bạn đã gửi yêu cầu phúc khảo cho bài này."
	case FileTypeNotAllowed:
		return "Chỉ nhận tệp PDF, DOCX hoặc PPTX."
	case FileTooLarge:
		return "Tệp quá lớn (tối đa 50 MB)."
	case FileTypeMismatch:
		return "Tệp không đọc được. Dùng PDF, DOCX hoặc PPTX."
	case UploadIncomplete:
		return "Tệp chưa tải lên đủ. Hãy tải lại."
	case UploadNotFound:
		return "Không tìm thấy lượt tải lên. Hãy tải lại."
	case DocumentDuplicate:
		return "Tệp này đã có trong lớp."
	case DocumentDuplicateElsewhere:
		return "Tệp này đã có ở một lớp khác của bạn."
	case DocumentNotFailed:
		return "Chỉ thử lại được tài liệu bị lỗi."
	case DocumentNotReady:
		return "Tài liệu chưa sẵn sàng."
	case DocumentSharedReadonly:
		return "Tài liệu này được chia sẻ từ lớp khác nên chỉ lớp gốc mới sửa được."
	case AnswerKeyNotVisible:
		return "Đáp án không được hiện cho sinh viên."
	case FileGone:
		return "Tệp này không còn nữa."
	case RangeTooLarge:
		return "Khoảng thời gian tối đa 62 ngày."
	case EventTimeInvalid:
		return "Giờ sự kiện không hợp lệ: giờ kết thúc phải sau giờ bắt đầu, giờ bắt đầu trong vòng 2 năm."
	case ExamInProgress:
		return "Chat tạm khóa trong lúc bạn làm bài thi."
	case ChatBusy:
		return "AI đang trả lời câu trước. Chờ một chút rồi gửi tiếp."
	case MessageTooLong:
		return "Tin nhắn quá dài."
	case ChatUnavailable:
		return "Chat tạm thời không khả dụng. Hãy thử lại sau."
	case PIIDetected:
		return "Bài viết có thông tin cá nhân. Chuyển sang chat riêng hoặc ẩn thông tin rồi đăng."
	case PostCheckUnavailable:
		return "Chưa đăng được, thử lại sau."
	case MentionInvalid:
		return "Không tag được người này."
	case PostStateConflict:
		return "Câu trả lời đã được xử lý theo cách khác. Hãy tải lại."
	case MessageNotRetryable:
		return "Chỉ thử lại được câu trả lời bị lỗi hoặc đã dừng."
	case TicketAlreadyClaimed:
		return "Câu hỏi này đã có người nhận."
	case TicketStateInvalid:
		return "Câu hỏi đã đổi trạng thái. Hãy tải lại."
	case TicketLimitReached:
		return "Bạn đang có 5 câu hỏi chờ giảng viên."
	case TicketReopenExpired:
		return "Câu hỏi đã đóng quá lâu, hãy đặt câu hỏi mới."
	case MessageNotEscalatable:
		return "Câu trả lời này không nhờ giảng viên được."
	case MessageNotRateable:
		return "Tin này không đánh giá được."
	case PIIInAnswer:
		return "Câu trả lời có thông tin của sinh viên khác. Hãy xoá hoặc sửa rồi gửi lại."
	case KnowledgePersonal:
		return "Nội dung còn thông tin cá nhân, không lưu thành tri thức được."
	case AlreadyReported:
		return "Bạn đã báo cáo bài này."
	case CannotReportOwn:
		return "Không báo cáo được bài của chính mình."
	case EditLockedBest:
		return "Câu trả lời đang được chọn nên không sửa được."
	case ReplyTargetGone:
		return "Bình luận này không còn nữa."
	case EditLockedVerified:
		return "Bài đã được xác nhận nên không sửa được."
	case PinLimit:
		return "Lớp đã ghim đủ số bài tối đa."
	case CrisisSupport:
		return "Bạn không phải đi qua chuyện này một mình."
	case CourseHasStudents:
		return "Lớp đã có sinh viên."
	case SessionDuplicate:
		return "Lớp đã có một buổi bắt đầu đúng giờ này."
	case SessionHasAttendance:
		return "Buổi này đã có điểm danh nên không xoá được."
	case StudentNotInCourse:
		return "Có sinh viên không còn trong lớp."
	case NotEnoughData:
		return "Sinh viên này chưa có đủ dữ liệu để nhận xét."
	case OutreachLimit:
		return "Đã nhắn sinh viên này đủ số tin tối đa hôm nay."
	case StudentNotActive:
		return "Sinh viên không còn trong lớp."
	case SchemeNotConfirmed:
		return "Lớp chưa có công thức điểm đã xác nhận."
	case SchemeHasUnclear:
		return "Công thức còn mục chưa rõ."
	case SchemeNotDraft:
		return "Chỉ sửa được bản nháp của công thức."
	case NoDraft:
		return "Lớp chưa có bản nháp công thức."
	case DraftExists:
		return "Đã có bản nháp công thức do người dùng chỉnh sửa."
	case DocumentNotPolicy:
		return "Tài liệu này không phải quy chế môn học."
	case PolicyTooLong:
		return "Quy chế quá dài để trích công thức."
	case GradebookLocked:
		return "Sổ điểm đã chốt."
	case GradesIncomplete:
		return "Còn sinh viên thiếu điểm."
	case NotLocked:
		return "Sổ điểm chưa chốt."
	case ItemNotEditable:
		return "Điểm lấy từ bài thi, sửa ở bài thi."
	case ItemNotPublishable:
		return "Cột này không công bố riêng được."
	case ScoreOutOfRange:
		return "Điểm ngoài thang của cột."
	case ScorePrecision:
		return "Điểm có quá 2 chữ số thập phân."
	case ImportHasErrors:
		return "Tệp còn dòng lỗi."
	case FileInvalid:
		return "Tệp không đọc được."
	case TooManyRows:
		return "Tệp có quá nhiều dòng."
	case NotEnoughGrades:
		return "Chưa đủ điểm thành phần để tính thử."
	case FinalAlreadyLocked:
		return "Điểm học phần đã chốt."
	case ExtractionInvalid:
		return "Không đọc được công thức từ quy chế."
	default:
		if m, ok := assignmentMessage(code); ok {
			return m
		}
		if m, ok := practiceMessage(code); ok {
			return m
		}
		if m, ok := decisionMessage(code); ok {
			return m
		}
		if m, ok := guidanceMessage(code); ok {
			return m
		}
		if m, ok := observabilityMessage(code); ok {
			return m
		}
		if m, ok := attendanceMessage(code); ok {
			return m
		}
		return "Đã xảy ra lỗi. Hãy thử lại sau."
	}
}

// ByStatus trả lỗi mặc định của một status (dùng cho 404/405 của router và `GET /_test/error/{status}`).
// Status ngoài bảng → nil.
func ByStatus(status int) *Error {
	codes := map[int]string{
		400: BadRequest, 401: Unauthenticated, 403: Forbidden, 404: NotFound, 405: MethodNotAllowed, 409: Conflict,
		413: PayloadTooLarge, 415: UnsupportedMediaType, 422: ValidationFailed, 429: RateLimited, 500: Internal,
		503: ServiceUnavailable, 504: DeadlineExceeded,
	}
	c, ok := codes[status]
	if !ok {
		return nil
	}
	return New(status, c)
}
