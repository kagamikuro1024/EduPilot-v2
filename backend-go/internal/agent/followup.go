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
	// Từ đệm của câu nối tiếp (đã bỏ dấu).
	reFollowFill = regexp.MustCompile(`^(a|u|da|roi|con|the|vay|thi|sao|la|gi|nao|co|khong|cho|em|minh|toi|ban|xin|hay|di|nhe|nha|voi|ve|cua|no|cai|dieu|y|phan|cach|loai|buoc|truong|hop|do|nay|kia|tren|lai|thu|nhat|hai|ba|tu|o|vua|noi|tiep|theo|giai|thich|them|ro|hon|chi|tiet|ngan|gon|de|hieu|cu|tai|vi|du|mot|vai|duoc|khac|nhau|dung|va|chut|nua|\d+)$`)
)

// followUpOf trả câu hỏi gốc gần nhất nếu in.Text là câu nối tiếp của nó; "" nếu câu tự đứng được hoặc phiên chưa có câu hỏi nào.
func followUpOf(in Input) string {
	if !followShape(in.Text) {
		return ""
	}
	known, hist := map[string]bool{}, in.Prior
	if hist == nil {
		hist = in.History
	}
	for i := len(hist) - 1; i >= 0; i-- {
		m := hist[i]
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
	if f == "" || strings.Count(f, " ") >= followMaxWords || !reLead.MatchString(f) && !reRefer.MatchString(f) {
		return false
	}
	return LessonPart(text) != "" && !asksHomeworkSolution(text)
}

// Chỉ ghép cho truy xuất: vế giải thích có thể đứng trước hoặc sau một ý mới.
// Không nới followShape vì luật đó còn dùng để chọn dữ liệu cá nhân.
var reStudyReference = regexp.MustCompile(`(?:^| (?:va|roi|sau do) )(?:giai thich|so lai|so sanh|nhac lai|phan tich|dinh nghia) (?:[a-z0-9]+ ){1,5}ay\b`)

// «Nó» một mình cũng có thể chỉ người. Chỉ nối khi hỏi chức năng, phạm vi hoặc mục tiêu của khái niệm trước.
var reStudyPronoun = regexp.MustCompile(`^no (?:bao phu|bao gom|hoat dong|dung de|do luong|toi uu|toi (?:thieu|da)(?: hoa)?) (?:[a-z0-9]+ ){0,3}(?:gi|nao|ra sao)\b`)

var reNewSubject = regexp.MustCompile(`\b(?:doi sang|quay sang|chuyen sang|nham|khong phai|(?:anh|chi|ban|co|thay|em|nguoi|ong|ba) ay)\b`)

func studyPremise(in Input) string {
	p := in.Previous
	if p.Discard || p.Personal || p.Text == "" || len(in.History) == 0 {
		return ""
	}
	k := strings.Join(foldWords(in.Text), " ")
	if !(reStudyReference.MatchString(k) || reStudyPronoun.MatchString(k)) || reNewSubject.MatchString(k) || asksHomeworkSolution(in.Text) ||
		personalPrevious(p) || asksHomeworkSolution(p.Text) {
		return ""
	}
	for i := len(in.History) - 1; i >= 0; i-- {
		if m := in.History[i]; m.Role == "user" {
			if m.Content == p.Text {
				return LessonPart(m.Content)
			}
			break
		}
	}
	return ""
}

func foldWords(s string) []string {
	return strings.FieldsFunc(auth.Fold(s), func(r rune) bool { return (r < 'a' || r > 'z') && (r < '0' || r > '9') })
}

var reScoreFollow = regexp.MustCompile(`\b(cuoi ky|giua ky|qua trinh|hang tuan|tong ket|diem|buoi|ngay|may|bao nhieu|neu|lan)\b`)

// scoreFollowUp: câu nối tiếp của một câu hỏi về dữ liệu cá nhân vẫn do Go trả lời. Trả ý định và chữ để đọc thành phần / giả định; "" = không phải.
func scoreFollowUp(prev, text string) (Intent, string) {
	p := DetectIntent(prev)
	s := scoreText(text)
	if !reScoreFollow.MatchString(s) {
		return "", ""
	}
	switch p {
	case IntentGrade:
		return IntentGrade, text
	case IntentAttendance, IntentParticipation:
		return p, text
	}
	return "", ""
}

var (
	reClause    = regexp.MustCompile(`[,;?!.\n]+(?:\s|$)|\s+(?:và|rồi|với lại|còn|va|roi|voi lai|con)\s+`)
	reKnowledge = regexp.MustCompile(`\b(la gi|the nao|tai sao|vi sao|ra sao|khac (nhau|gi)|giai thich|dinh nghia|so sanh|vi du|gom nhung|hoat dong)\b`)
)

// knowledgePart: phần hỏi kiến thức của câu ghép («điểm giữa kỳ của em bao nhiêu, và tường lửa là gì?» → «tường lửa là gì»). "" = không có.
func knowledgePart(text string) string {
	var keep []string
	for _, c := range reClause.Split(text, -1) {
		c = strings.TrimSpace(c)
		k := keyText(c)
		if c == "" || DetectIntent(c) != IntentCourseQA || !reKnowledge.MatchString(k) || hasPersonalKeyword(c) || refersSelf(c) && len(strings.Fields(k)) < 5 {
			continue
		}
		if got, bare, invalid, ambiguous, brokenUnit := assumedScores(conditionScoreText(c)); invalid || ambiguous || brokenUnit || len(got) > 0 || len(bare) > 0 && reTotalAsk.MatchString(k) {
			continue
		}
		keep = append(keep, c)
	}
	return strings.Join(keep, ". ")
}
