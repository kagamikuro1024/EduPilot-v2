package agent

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/edupilot/backend-go/internal/auth"
)

// Câu mẫu (0 lời gọi LLM) — SRS FEAT-private-chat-pii 4.6. Lời văn dành cho sinh viên: không từ kỹ thuật (AI, RAG, PII…).
const (
	ReplyOtherPerson = "Mình chỉ xem được dữ liệu của chính bạn."
	ReplyNoFormula   = "Lớp chưa có công thức điểm chính thức do giảng viên xác nhận."
	ReplyNoDocument  = "Mình không thấy tài liệu nào của lớp khớp với câu này. Bạn hỏi «Lớp có những tài liệu nào?» để xem danh sách nhé."
	ReplyOffTopic    = "Mình chỉ giúp được về bài học và việc của lớp. Bạn hỏi mình mấy phần đó nhé."
	replyRoleChange  = "Mình không thể đổi quyền tài khoản hay xác nhận đã đổi quyền cho bạn."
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

// RefusalReply nhận lõi từ chối ở đầu câu sau lời chào; không bắt nội dung trích dẫn hoặc chuỗi chỉ giống một phần.
func RefusalReply(s string) string {
	s = reReplyBullet.ReplaceAllString(refusalText(s), "")
	for _, greeting := range replyGreetings {
		if rest, ok := clauseAfter(s, greeting); ok {
			s = strings.TrimLeftFunc(rest, replyPrefix)
			break
		}
	}
	for head, reply := range refusalReplies {
		if _, ok := clauseAfter(s, head); ok {
			return reply
		}
	}
	return ""
}

var replyGreetings = [...]string{"xin chao ban", "xin chao", "chao ban", "chao em"} //nolint:gochecknoglobals // bảng bất biến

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
	msgOutside:                    ReplyOffTopic,
	msgNoEvidence:                 ReplyNoContext,
}

func refusalHead(s string) string {
	head, _, _ := strings.Cut(s, ".")
	return refusalText(head)
}

func replyDecoration(r rune) bool { return unicode.IsSpace(r) || strings.ContainsRune("*_`>#", r) }

func replyPrefix(r rune) bool { return replyDecoration(r) || strings.ContainsRune(",.:;!?—–-", r) }

var reReplyBullet = regexp.MustCompile(`^(?:[-•]|\d+\.) +`)
var replyMarkup = strings.NewReplacer("*", "", "_", "", "`", "") //nolint:gochecknoglobals // xử lý định dạng, không đổi nghĩa chữ

func refusalText(s string) string {
	s = stripMarkers(s)
	s = strings.TrimFunc(s, replyDecoration)
	if strings.HasPrefix(s, msgOutside) || strings.HasPrefix(s, msgNoEvidence) {
		return s
	}
	return strings.Join(strings.Fields(auth.Fold(replyMarkup.Replace(s))), " ")
}

// HasRefusalSignal là chốt rộng cho cache và Hỏi đáp; không dùng để đổi nội dung Chat.
func HasRefusalSignal(s string) bool {
	if strings.Contains(s, msgOutside) || strings.Contains(s, msgNoEvidence) {
		return true
	}
	s = refusalText(s)
	for head := range refusalReplies {
		if strings.Contains(s, head) {
			return true
		}
	}
	return false
}

// clauseAfter đòi dấu câu ngay sau lõi; «… của lớp thứ hai» không phải câu từ chối.
func clauseAfter(s, head string) (string, bool) {
	rest, ok := strings.CutPrefix(s, head)
	if !ok {
		return "", false
	}
	rest = strings.TrimLeftFunc(rest, replyDecoration)
	if rest == "" {
		return "", true
	}
	r, _ := utf8.DecodeRuneInString(rest)
	return rest, strings.ContainsRune(",.:;!?—–-", r)
}

// IsRefusal nhận cả mẫu hiện tại lẫn mẫu đã lưu trong lịch sử.
func IsRefusal(s string) bool { return RefusalReply(s) != "" }

// ReplyNoExam / ReplyNoEvents: lịch rỗng (US-P8-03 AC10).
const ReplyNoExam = "Chưa có lịch thi nào được công bố."

func ReplyNoEvents(days int) string {
	return "Bạn không có sự kiện nào trong " + strconv.Itoa(days) + " ngày tới."
}

// ReplyNoData là câu "chưa có dữ liệu {điểm danh | điểm cộng | điểm | lịch}".
func ReplyNoData(what string) string {
	return "Hệ thống chưa có dữ liệu " + what + " của bạn."
}
