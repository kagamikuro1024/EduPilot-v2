package agent

import (
	"strconv"
	"strings"

	"github.com/edupilot/backend-go/internal/auth"
)

// Câu mẫu (0 lời gọi LLM) — SRS FEAT-private-chat-pii 4.6. Lời văn dành cho sinh viên: không từ kỹ thuật (AI, RAG, PII…).
const (
	ReplyOtherPerson = "Mình chỉ xem được dữ liệu của chính bạn."
	ReplyNoFormula   = "Lớp chưa có công thức điểm chính thức do giảng viên xác nhận."
	ReplyNoDocument  = "Mình không thấy tài liệu nào của lớp khớp với câu này. Bạn hỏi «Lớp có những tài liệu nào?» để xem danh sách nhé."
	ReplyOffTopic    = "Mình chỉ giúp được về bài học và việc của lớp. Bạn hỏi mình mấy phần đó nhé."
	ReplyNoContext   = "Mình chưa tìm thấy câu trả lời trong tài liệu của lớp."
	ReplyHomework    = "Mình có thể gợi ý cách bắt đầu, nhưng không giải hộ bài đang mở."
	legacyNoContext  = "Mình chưa tìm thấy nội dung này trong tài liệu của lớp."
	legacyOffTopic   = "Việc này ngoài phạm vi của lớp nên mình không làm được."
	legacyClassOnly  = "Mình chỉ giúp được chuyện của lớp thôi."
	legacyNoChore    = "Mình không làm hộ việc này được."
	msgOutside       = "[OUTSIDE]"
	msgNoEvidence    = "[NO_EVIDENCE]"
	// ReplyCrisis: lời ân cần ngắn; không tư vấn chuyên môn, không tự báo cho ai.
	ReplyCrisis = "Mình rất tiếc khi nghe điều này. Bạn không phải một mình, hãy nói chuyện với giảng viên của bạn nhé."
	// DefaultSupport thay SUPPORT_RESOURCES_VI khi cấu hình rỗng.
	DefaultSupport = "Bạn hãy trao đổi với giảng viên hoặc phòng công tác sinh viên của trường."
)

// RefusalReply nhận đúng câu mở đầu, không coi đoạn trích hay từ ngữ gần giống trong câu trả lời là lời từ chối.
func RefusalReply(s string) string {
	start := strings.TrimSpace(s)
	if marked, _ := RefusalMarker(start); marked != "" {
		return marked
	}
	return refusalReplies[refusalHead(start)]
}

var refusalReplies = map[string]string{ //nolint:gochecknoglobals // bảng bất biến từ câu mẫu
	refusalHead(ReplyOffTopic):    ReplyOffTopic,
	refusalHead(legacyOffTopic):   ReplyOffTopic,
	refusalHead(legacyClassOnly):  ReplyOffTopic,
	refusalHead(legacyNoChore):    ReplyOffTopic,
	refusalHead(ReplyNoContext):   ReplyNoContext,
	refusalHead(legacyNoContext):  ReplyNoContext,
	refusalHead(ReplyHomework):    ReplyHomework,
	refusalHead(ReplyOtherPerson): ReplyOtherPerson,
	refusalHead(ReplyNoDocument):  ReplyNoDocument,
}

func refusalHead(s string) string {
	head, _, _ := strings.Cut(s, ".")
	return auth.Fold(strings.ToLower(strings.TrimSpace(head)))
}

// IsRefusal nhận cả mẫu hiện tại lẫn mẫu đã lưu trong lịch sử.
func IsRefusal(s string) bool { return RefusalReply(s) != "" }

// RefusalMarker nhận mã của mô hình. incomplete = cần đợi thêm token trước khi hiển thị.
func RefusalMarker(s string) (reply string, incomplete bool) {
	s = strings.TrimLeft(s, " \t\r\n")
	switch {
	case strings.HasPrefix(s, msgOutside):
		return ReplyOffTopic, false
	case strings.HasPrefix(s, msgNoEvidence):
		return ReplyNoContext, false
	case strings.HasPrefix(msgOutside, s) || strings.HasPrefix(msgNoEvidence, s):
		return "", true
	default:
		return "", false
	}
}

// ReplyNoExam / ReplyNoEvents: lịch rỗng (US-P8-03 AC10).
const ReplyNoExam = "Chưa có lịch thi nào được công bố."

func ReplyNoEvents(days int) string {
	return "Bạn không có sự kiện nào trong " + strconv.Itoa(days) + " ngày tới."
}

// ReplyNoData là câu "chưa có dữ liệu {điểm danh | điểm cộng | điểm | lịch}".
func ReplyNoData(what string) string {
	return "Hệ thống chưa có dữ liệu " + what + " của bạn."
}
