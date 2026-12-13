package agent

import (
	"regexp"
	"strings"

	"github.com/edupilot/backend-go/internal/auth"
)

// Câu nối tiếp («Cho ví dụ đi», «Còn loại thứ hai thì sao?») không mang đủ chủ đề nên nhúng một mình thường dưới sàn. Luật ở đây CỐ Ý hẹp: ghép câu trước cho mọi câu ngắn
// sẽ cho «viết thơ về nó đi» vượt sàn nhờ câu trước.
const (
	followMaxWords = 12
	followMaxNew   = 2 // số từ mới (không phải từ đệm, chưa có ở câu hỏi / câu trả lời trước) tối đa: «thế còn cách nấu phở» mang chủ đề riêng
)

var (
	reLead  = regexp.MustCompile(`^(a |u |uh |da |roi )?(con|the|vay)\b`)
	reRefer = regexp.MustCompile(`\b(vi du|(cai|dieu|y|phan|cach|loai|buoc|truong hop) (do|nay|kia|tren|con lai|thu (nhat|hai|ba|tu|\d+))|ve no|cua no|no la|o tren|vua roi|vua noi|noi tiep|tiep di|tiep theo|(giai thich|noi|noi ro) (them|lai)|(ro|chi tiet|ngan|ngan gon|de hieu|cu the) hon|(tai|vi) sao (vay|the|lai))\b`)
	// Việc nhờ làm hộ: không bao giờ là câu nối tiếp về nội dung.
	reChore  = regexp.MustCompile(`\b(viet|soan|sang tac|lam tho|bai tho|tho|ke chuyen|truyen|hat|bai hat|email|cv|dich (sang|giup|ho|cau|doan|bai)|lap trinh|code|lam (ho|giup|bai))\b`)
	reAbbrev = regexp.MustCompile(`\bviet tat\b`) // «viết tắt là gì» là câu hỏi về bài
	// Từ đệm của câu nối tiếp (đã bỏ dấu).
	reFollowFill = regexp.MustCompile(`^(a|u|da|roi|con|the|vay|thi|sao|la|gi|nao|co|khong|cho|em|minh|toi|ban|xin|hay|di|nhe|nha|voi|ve|cua|no|cai|dieu|y|phan|cach|loai|buoc|truong|hop|do|nay|kia|tren|lai|thu|nhat|hai|ba|tu|o|vua|noi|tiep|theo|giai|thich|them|ro|hon|chi|tiet|ngan|gon|de|hieu|cu|tai|vi|du|mot|vai|duoc|khac|nhau|dung|va|chut|nua|\d+)$`)
)

// followUpOf trả câu hỏi gốc gần nhất nếu in.Text là câu nối tiếp của nó; "" nếu câu tự đứng được hoặc phiên chưa có câu hỏi nào.
func followUpOf(in Input) string {
	if !followShape(in.Text) {
		return ""
	}
	known := map[string]bool{}
	for i := len(in.History) - 1; i >= 0; i-- {
		m := in.History[i]
		for _, w := range foldWords(m.Content) {
			known[w] = true
		}
		if m.Role != "user" || followShape(m.Content) { // «Cho ví dụ đi» rồi «ví dụ khác đi»: lùi tới câu mang chủ đề
			continue
		}
		fresh := 0
		for _, w := range foldWords(in.Text) {
			if !known[w] && !reFollowFill.MatchString(w) {
				fresh++
			}
		}
		if fresh > followMaxNew {
			return ""
		}
		return m.Content
	}
	return ""
}

func followShape(text string) bool {
	f := strings.Join(foldWords(text), " ")
	return f != "" && strings.Count(f, " ") < followMaxWords && (reLead.MatchString(f) || reRefer.MatchString(f)) && !reChore.MatchString(maskTech(reAbbrev.ReplaceAllString(keyText(text), "_")))
}

func foldWords(s string) []string {
	return strings.FieldsFunc(auth.Fold(s), func(r rune) bool { return (r < 'a' || r > 'z') && (r < '0' || r > '9') })
}
