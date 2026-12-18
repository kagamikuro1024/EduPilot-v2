package agent

import (
	"regexp"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/rag"
)

// Hướng dẫn dùng EduPilot (đợt 1, docs/ai-review §5.2): câu hỏi về cách dùng ứng dụng («nộp bài ở đâu», «xem điểm ở đâu», «trợ lý làm được gì») không có trong tài liệu
// lớp nào nên trước đây luôn bị từ chối. Bộ đoạn cố định dưới đây được ghép vào kết quả truy xuất của MỌI lớp khi câu hỏi khớp luật, như một tài liệu hệ thống:
// model thấy nó trong <ngữ_cảnh> và dẫn nguồn [n] như mọi đoạn khác. Chỉ ghi điều đã kiểm trên giao diện sinh viên (frontend/src/shared/shell/nav.ts và các màn tương ứng);
// đổi giao diện thì sửa ở đây và tăng answerRev.

// GuideTitle là tên nguồn hiện ở thẻ trích dẫn.
const GuideTitle = "Hướng dẫn dùng EduPilot"

// guideCosine: đoạn hướng dẫn được chọn bằng luật, không bằng vectơ; coi như nguồn khớp rõ để điểm truy xuất không kéo câu trả lời xuống "chưa chắc".
const guideCosine = 0.9

// Khác với guideHits (tìm nguồn), chỉ chọn đường hướng dẫn khi có yêu cầu thao tác rõ.
// «Xem điểm của mình» không có từ hỏi vị trí nên vẫn tra dữ liệu của chính người hỏi.
const resultLocation = `(?:o dau|cho nao|(?:o |vao |mo )?(?:muc|trang|tab) nao)`
const attendanceHow = `diem danh (?:o dau|the nao|nhu the nao|bang gi|kieu gi|sao)`

var (
	reResultGuide     = regexp.MustCompile(`\b(?:xem (?:bang diem|diem|ket qua)(?: (?:cua )?(?:minh|em|toi|tui|to|mk|e))? ` + resultLocation + `|` + resultLocation + ` (?:de )?xem (?:bang diem|diem|ket qua))\b`)
	reAttendanceGuide = regexp.MustCompile(`\b` + attendanceHow + `\b`)
)

type guideSection struct {
	heading string
	match   *regexp.Regexp // khớp trên chữ đã bỏ dấu, chữ thường
	text    string
}

//nolint:gochecknoglobals // bảng tra cứu bất biến
var guideSections = []guideSection{
	{
		heading: "Nộp bài tập",
		match:   regexp.MustCompile(`\b(nop (bai|file|tep)|nop o dau|nop cho nao|nop the nao|nop nhu the nao|tai (bai|file|tep) len|upload|han nop|bai tap (o|nam o) dau|xem (de )?bai tap)\b`),
		text: "Bài tập của lớp nằm ở mục «Bài tập» trên thanh bên. Mở bài cần nộp, bấm «Chọn tệp» để chọn tệp bài làm, rồi bấm «Nộp bài» và xác nhận. " +
			"Hạn nộp hiện trên từng bài. Bài giảng viên cho nộp muộn vẫn nhận trong số ngày cho phép sau hạn và có thể bị trừ điểm theo ngày; ngoài khoảng đó, hoặc bài không cho nộp muộn, " +
			"hệ thống báo «Đã hết hạn nộp bài.». Yêu cầu chi tiết của từng bài nằm trong trang của bài đó.",
	},
	{
		heading: "Xem điểm và kết quả",
		match:   regexp.MustCompile(`\b(xem (diem|ket qua)|diem (o|nam o|xem o) dau|ket qua (o|xem o) dau|ket qua cua toi|bang diem)\b`),
		text: "Điểm và kết quả của bạn nằm ở mục «Kết quả của tôi» trên thanh bên. Điểm chỉ hiện khi giảng viên đã công bố. " +
			"Bạn cũng có thể hỏi trợ lý trong Chat riêng, ví dụ «điểm giữa kỳ của em bao nhiêu», trợ lý đọc thẳng từ hệ thống và chỉ cho bạn xem điểm của chính bạn.",
	},
	{
		heading: "Điểm danh",
		match:   regexp.MustCompile(`\b(` + attendanceHow + `|cach diem danh|quet (ma|qr)|ma diem danh|check ?in)\b`),
		text: "Điểm danh ở mục «Điểm danh» trên thanh bên. Khi giảng viên mở điểm danh, bạn bấm «Quét mã điểm danh» để quét mã QR trên màn chiếu, " +
			"hoặc bấm «Nhập mã» rồi gõ mã ngắn đang hiện trên màn chiếu. Mã chỉ dùng được trong thời gian giảng viên mở.",
	},
	{
		heading: "Hỏi giảng viên và hỏi đáp công khai",
		match:   regexp.MustCompile(`\b(hoi (giang vien|thay|co)|lien he (giang vien|thay|co)|nho giang vien|hoi dap cong khai|dang cau hoi|dat cau hoi|threads?)\b`),
		text: "Dưới mỗi câu trả lời của trợ lý trong Chat riêng có nút «Nhờ giảng viên hỗ trợ»: bấm vào thì giảng viên đọc câu hỏi và câu trả lời của trợ lý. " +
			"Muốn hỏi cả lớp, vào mục «Hỏi đáp công khai» và bấm «Đặt câu hỏi»; trợ lý có thể trả lời ở đó nếu tài liệu lớp có câu trả lời.",
	},
	{
		heading: "Tài liệu, lịch, luyện đề và bài thi",
		match:   regexp.MustCompile(`\b(thu vien (o|nam o) dau|tai lieu (o|nam o|xem o) dau|xem (slide|tai lieu|lich)|lich (o|xem o) dau|luyen de|bai thi (o|nam o|lam o) dau|vao thi)\b`),
		text: "Tài liệu giảng viên đã chia sẻ nằm ở mục «Thư viện». Lịch học, lịch thi và hạn nộp nằm ở mục «Lịch». " +
			"Đề luyện tập nằm ở mục «Luyện đề», còn bài kiểm tra chính thức nằm ở mục «Bài thi» và chỉ mở trong thời gian giảng viên đặt.",
	},
	{
		heading: "Trợ lý làm được gì",
		match:   regexp.MustCompile(`\b((tro ly|ban|ai|bot) (lam duoc|co the lam|giup duoc|ho tro duoc) (gi|nhung gi)|(tro ly|ban) (co the|co) (giup|lam)|edupilot (la gi|lam duoc gi|dung the nao)|cach dung (edupilot|ung dung|app|tro ly))\b`),
		text: "Trợ lý trả lời câu hỏi về nội dung môn dựa trên tài liệu của lớp và ghi nguồn [n]; giải thích lại, cho ví dụ, viết code minh hoạ, dịch thuật ngữ, đặt câu thơ cho dễ nhớ. " +
			"Trợ lý đọc được điểm, điểm danh, lịch và hạn nộp của chính bạn. Trợ lý không làm bài tập hay bài thi hộ, không xem được điểm của bạn khác, " +
			"và khi tài liệu không có câu trả lời thì sẽ nói rõ là kiến thức chung hoặc chuyển giảng viên.",
	},
}

// guideHits trả các đoạn hướng dẫn khớp câu hỏi (tối đa 2), dạng một nguồn tri thức hệ thống (không liên kết tới trang tài liệu). nil = câu không hỏi cách dùng app.
func guideHits(text string) []rag.Hit {
	k := auth.Fold(text)
	var out []rag.Hit
	for _, s := range guideSections {
		if !s.match.MatchString(k) {
			continue
		}
		heading := s.heading
		out = append(out, rag.Hit{Title: GuideTitle, Heading: &heading, Knowledge: true, Text: heading + ". " + s.text, Cosine: guideCosine, Score: guideCosine})
		if len(out) == 2 {
			break
		}
	}
	return out
}
