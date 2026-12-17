package thread

import (
	"regexp"

	"github.com/edupilot/backend-go/internal/auth"
)

// Luật riêng tư cho bài CÓ TAG người (SRS §5.7, TLR-3; US-TH-04 AC12). Luật sẵn có chỉ dò ngôi thứ nhất nên không bắt «@bạn được mấy điểm»; thay tag bằng «mình» thì chặn nhầm
// câu học tập («quan điểm của @bạn»). Luật này bắt buộc có danh từ dữ liệu (điểm, vắng, chuyên cần…). Chạy trên văn bản bỏ dấu, chữ thường, tag giữ dạng `@{n}`.
var (
	// «quan điểm», «đặc điểm»… và «điểm khác / giống nhau» không phải điểm số: che trước khi dò.
	notScoreRe = regexp.MustCompile(`\b(?:quan|dac|uu|nhuoc|khuyet|thoi) diem\b|\bdiem (?:khac|giong) nhau\b`)
	tagScoreRe = regexp.MustCompile(`\bdiem (?:so )?cua @\{[1-5]\}`)
	countRe    = regexp.MustCompile(`\b(?:may|bao nhieu|so) diem\b`)
	examRe     = regexp.MustCompile(`\bdiem(?: \S+){0,2} (?:thi|giua k[yi]|cuoi k[yi]|qua trinh|hoc phan|chuyen can)\b`)
	absentRe   = regexp.MustCompile(`\b(?:vang|nghi)(?: \S+){0,2} \d+ (?:buoi|tiet)\b|\b\d+ (?:buoi|tiet)(?: \S+){0,2} (?:vang|nghi)\b`)
	recordRe   = regexp.MustCompile(`\b(?:chuyen can|phuc khao)\b`)
)

// personalAboutTag: văn bản (cách đọc «nhận diện», có tag) hỏi chuyện điểm / vắng mặt của người khác. Bị chặn thì là PERSONAL_QUESTION, không có lối «Ẩn rồi đăng».
// Câu mơ hồ («@bạn trượt môn rồi») để cổng THREADS_PRECHECK bắt.
func personalAboutTag(identify string) bool {
	f := notScoreRe.ReplaceAllString(auth.Fold(identify), "_")
	for _, re := range []*regexp.Regexp{tagScoreRe, countRe, examRe, absentRe, recordRe} {
		if re.MatchString(f) {
			return true
		}
	}
	return false
}
