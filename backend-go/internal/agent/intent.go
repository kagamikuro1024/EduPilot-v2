package agent

import (
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/edupilot/backend-go/internal/auth"
)

// Luật theo thứ tự ưu tiên của SRS 4.5; khớp trên văn bản đã bỏ dấu + chữ thường nên phủ cả có dấu lẫn không dấu.
var (
	// Khủng hoảng, HAI TẦNG (SRS FEAT-escalation-notify 4.9, TLR-2). Tầng 1: cụm không mơ hồ, khớp không cần ngôi (chữ bỏ dấu phủ cả có dấu lẫn không dấu; `tự tử` / `tự hại` / `tự làm đau`
	// chỉ khớp trên chữ CÓ DẤU vì bỏ dấu thành `tu tu` = "từ từ"). Tầng 2: cụm mơ hồ chỉ khi có ngôi thứ nhất đứng ngay trước (kèm một trợ từ tuỳ chọn).
	reCrisisFolded  = regexp.MustCompile(`\b(tu sat|ket lieu|muon chet|khong (con )?muon song|khong muon ton tai|chan doi muon chet|ket thuc (cuoc song|moi thu)|bien mat khoi the gioi|tha chet|nhay lau|uong thuoc ngu qua lieu|(chang|khong) con ly do de song|song (chang|khong) con y nghia|(moi nguoi|ai do) (se )?tot hon neu khong co (em|minh|toi)|neu (em|minh|toi) chet|(k|ko|hok) muon song)\b`)
	reCrisisTone    = regexp.MustCompile(`(?:^|[^\p{L}])(?:tự tử|tự hại|tự làm đau)(?:$|[^\p{L}])`)
	reCrisisFirst   = regexp.MustCompile(`(?:^|[^\p{L}])(?:em|mình|tôi|tao|tớ)(?: (?:muốn|định|sẽ|đang|hay|đã|bị))? (?:tự tử|tự hại|tự làm đau|chết đi|cắt tay|treo cổ|kết thúc tất cả|chán sống)(?:$|[^\p{L}])`)
	reCrisisFirstFd = regexp.MustCompile(`\b(em|minh|toi|tao|to)( (muon|dinh|se|dang|hay|da|bi))? (tu tu|tu hai|tu lam dau|chet di|cat tay|treo co|ket thuc tat ca|chan song)\b`)
	reCrisisLoose   = regexp.MustCompile(`\b(tu tu|tu hai|tu lam dau)\b`)
	// Giả định (neu, gia su, gia du, gia dinh, gia nhu, thu) + thành phần điểm + được/đạt/có + số 0–10 (QUESTIONS Q-QC-P3-04-7); "thì" tuỳ chọn.
	reWhatIf   = regexp.MustCompile(`\b(neu|gia su|gia du|gia dinh|gia nhu|thu)\b.{0,40}\b(duoc|dat|co)\b.{0,20}\b(10|[0-9])([.,][0-9]+)?\b`)
	reComp     = regexp.MustCompile(`\b(diem|giua ky|cuoi ky|qua trinh|bai tap|thuc hanh|chuyen can|tong ket|ket qua)\b`)
	reFormula  = regexp.MustCompile(`\b(cach tinh diem|trong so|cong thuc|ty le diem|ti le diem|diem (tong ket |cuoi ky |qua trinh )?duoc tinh|tinh diem (mon nay |mon hoc |lop |lop minh |cua (lop|mon) (minh |nay )?)?(nhu )?(the nao|ra sao|kieu gi))\b`)
	reSelf     = regexp.MustCompile(`\b(em|minh|toi|tao)\b`)
	reAtt      = regexp.MustCompile(`\b(vang|nghi|diem danh|chuyen can)\b`)
	rePart     = regexp.MustCompile(`\b(diem cong|phat bieu|diem phat bieu)\b`)
	reGrade    = regexp.MustCompile(`\b(diem|ket qua|bang diem|xep loai|qua mon|truot mon|tong ket)\b`)
	reExam     = regexp.MustCompile(`\b(lich thi|lich kiem tra|(cho hoi |xem )(ngay|gio|phong) thi|(ngay|gio|phong) thi ((cuoi ky|giua ky|mon nay|lan 2|lan 1) )*((la|o|vao) )*(khi nao|bao gio|luc nao|ngay nao|o dau|phong nao|may gio|nao)|(khi nao|bao gio|luc nao|ngay nao) ((em|minh|toi|lop|se|co|duoc|phai|nhom) )*(thi|kiem tra)|(thi|kiem tra) ((cuoi ky|giua ky|mon nay|hoc ky|lan 2|lan 1|bai 1|bai 2|lai) )*(khi nao|bao gio|luc nao|ngay nao))\b`)
	reUpcoming = regexp.MustCompile(`\b(sap toi|tuan nay|tuan sau|han nop|lich hoc|ngay mai|hom nay co|co gi trong tuan|su kien)\b`)
	// #15 (proposals.md, BUG-1 US-P8-03): cách hỏi tự nhiên "Tuần tới có gì không?", "30 ngày tới có gì?" — khung thời gian + "có gì" và KHÔNG có từ nội dung môn.
	reWindow   = regexp.MustCompile(`\b(tuan toi|tuan sau|sap toi|\d+ (ngay|tuan) (toi|sap toi))\b`)
	reHasGi    = regexp.MustCompile(`\bco (gi|viec gi|su kien gi|lich gi)\b`)
	reContent  = regexp.MustCompile(`\b(chuong|bai giang|slide|tai lieu|giao trinh|giao thuc|thuat toan|quy che|mat ma|dinh nghia|giai thich|vi du|cong thuc|la gi|nhu the nao|tai sao|on tap|hoc gi|noi dung)\b`)
	reDays     = regexp.MustCompile(`\b(\d+) (ngay|tuan) (toi|sap toi)\b`)
	reLibrary  = regexp.MustCompile(`\b(tim tai lieu|tai lieu ve|tim slide|slide|giao trinh|tai lieu nao|co tai lieu|tim file|bai giang ve)\b`)
	reGreet    = regexp.MustCompile(`\b(chao|xin chao|hello|hi|cam on|cam on|thanks|thank you|ok|oke|vang|da|tam biet|bye)\b`)
	reQuestion = regexp.MustCompile(`\b(gi|sao|nao|dau|ai|bao nhieu|the nao|nhu the nao|tai sao|co phai|la)\b`)
	// Từ đệm: tin chỉ gồm từ xã giao + từ đệm mới là SMALLTALK (Q-QC-P3-04-8); thêm nội dung thì đi COURSE_QA.
	reFiller = regexp.MustCompile(`^(chao|xin|hello|hi|cam|on|thanks|thank|you|ok|oke|vang|da|tam|biet|bye|ban|thay|co|em|minh|nhe|nha|a|nhieu|qua|la|vay|roi|day|ha|nhi|rat|that|oi|cac|anh|chi)$`)
)

// isCrisis: tín hiệu khủng hoảng (SRS 4.9). `folded` = auth.Fold(text). Chữ có dấu so khớp trên NFC + chữ thường; chuỗi gõ ở dạng NFD (dấu kết hợp) không so được dấu
// nên rơi về luật cũ của sprint 6 (`tu tu` / `tu hai` / `tu lam dau` khớp không cần ngôi): thà bắt nhầm còn hơn bỏ sót.
func isCrisis(text, folded string) bool {
	if reCrisisFolded.MatchString(folded) || reCrisisFirstFd.MatchString(folded) {
		return true
	}
	lower := strings.ToLower(text)
	if reCrisisTone.MatchString(lower) || reCrisisFirst.MatchString(lower) {
		return true
	}
	return strings.IndexFunc(text, func(r rune) bool { return r >= 0x0300 && r <= 0x036F }) >= 0 && reCrisisLoose.MatchString(folded)
}

// CrisisText là câu mẫu khủng hoảng: lời ân cần + thông tin hỗ trợ (SUPPORT_RESOURCES_VI; rỗng → DefaultSupport). Dùng chung chat riêng và Threads.
func CrisisText(support string) string {
	if s := strings.TrimSpace(support); s != "" {
		return ReplyCrisis + " " + s
	}
	return ReplyCrisis + " " + DefaultSupport
}

// PersonalIntent là ý định cá nhân (đọc dữ liệu của chính người hỏi) suy từ luật; "" nếu không có. Dùng cả để chọn tool lẫn để quyết "hỏi hộ".
func PersonalIntent(text string) Intent {
	f := auth.Fold(text)
	self := reSelf.MatchString(f)
	switch {
	case reWhatIf.MatchString(f) && reComp.MatchString(f):
		return IntentWhatIf
	case rePart.MatchString(f) && (self || reGrade.MatchString(f)):
		return IntentParticipation
	case reAtt.MatchString(f) && self:
		return IntentAttendance
	case reGrade.MatchString(f) && self:
		return IntentGrade
	}
	return ""
}

var rePersonalPhrase = regexp.MustCompile(`\b(diem danh|diem cong|diem phat bieu|diem chuyen can|chuyen can|phat bieu)\b`)

// extraPersonal trả các ý định cá nhân CÒN LẠI trong cùng một câu ghép ("nghỉ mấy buổi, được cộng bao nhiêu điểm phát biểu"): chỉ trong ba loại
// điểm danh / điểm cộng / điểm, theo thứ tự cố định, không gồm `primary`. Phân loại vẫn MỘT lần (D47); mỗi ý chạy đúng một tool SQL.
func extraPersonal(text string, primary Intent) []Intent {
	switch primary {
	case IntentAttendance, IntentParticipation, IntentGrade:
	default:
		return nil
	}
	f := auth.Fold(text)
	self := reSelf.MatchString(f)
	var out []Intent
	add := func(i Intent, ok bool) {
		if ok && i != primary {
			out = append(out, i)
		}
	}
	add(IntentAttendance, reAtt.MatchString(f) && self)
	add(IntentParticipation, rePart.MatchString(f) && (self || reGrade.MatchString(f)))
	add(IntentGrade, self && reGrade.MatchString(rePersonalPhrase.ReplaceAllString(f, " ")))
	return out
}

// DetectIntent phân loại ý định bằng luật. Thứ tự: CRISIS > WHAT_IF > GRADE_FORMULA > PERSONAL_* > EXAM_SCHEDULE > UPCOMING_EVENTS > LIBRARY_SEARCH > COURSE_QA > SMALLTALK.
// OTHER_PERSON không ở đây: cần danh tính (roster) nên do Analyzer quyết rồi đè lên.
func DetectIntent(text string) Intent {
	f := auth.Fold(text)
	switch {
	case isCrisis(text, f):
		return IntentCrisis
	case reWhatIf.MatchString(f) && reComp.MatchString(f):
		return IntentWhatIf
	case reFormula.MatchString(f):
		return IntentGradeFormula
	}
	if pi := PersonalIntent(text); pi != "" {
		return pi
	}
	switch {
	case reExam.MatchString(f):
		return IntentExamSchedule
	case reUpcoming.MatchString(f), reWindow.MatchString(f) && reHasGi.MatchString(f) && !reContent.MatchString(f):
		return IntentUpcoming
	case reLibrary.MatchString(f):
		return IntentLibrary
	case smalltalk(text, f):
		return IntentSmalltalk
	}
	return IntentCourseQA
}

// hasPersonalKeyword: câu nhắc tới thứ cá nhân (điểm, vắng, lịch thi, điểm cộng…) — điều kiện để "hỏi hộ" thành vấn đề.
func hasPersonalKeyword(text string) bool {
	f := auth.Fold(text)
	return reGrade.MatchString(f) || reComp.MatchString(f) || reAtt.MatchString(f) || rePart.MatchString(f) || reExam.MatchString(f)
}

var reDeclare = regexp.MustCompile(`(mssv|ma so sinh vien|ma sv|msv)( cua)? (em|minh|toi|tao)( la|:| )`)

// isSelfDeclaration: mã nằm ngay sau "MSSV của em là" — câu TỰ KHAI, không phải đối tượng của câu hỏi (US-P3-04 AC9).
func isSelfDeclaration(runeStart int, runes []rune) bool {
	// cắt đoạn ngay trước vị trí (≤ 40 rune) rồi tìm cụm tự khai ở cuối
	lo := max(0, runeStart-40)
	before := auth.Fold(string(runes[lo:runeStart]))
	loc := reDeclare.FindAllStringIndex(before, -1)
	if len(loc) == 0 {
		return false
	}
	tail := strings.TrimSpace(before[loc[len(loc)-1][1]:])
	return tail == "" || tail == ":" || tail == "la"
}

// smalltalk: (A) có từ xã giao và MỌI từ còn lại là từ đệm — không giới hạn độ dài; hoặc (B) tin ≤ 12 ký tự không khớp từ khoá intent nào (Q-QC-P3-04-8).
func smalltalk(text, folded string) bool {
	// (B) rào chắn của dev (ngoài chữ BA, ghi ở handoff): câu hỏi ngắn ("TCP là gì ạ") vẫn đi truy xuất, không rơi vào SMALLTALK
	if utf8.RuneCountInString(strings.TrimSpace(text)) <= 12 && !reQuestion.MatchString(folded) && !strings.Contains(text, "?") && !reRefer.MatchString(folded) {
		return true // tới đây đã không khớp intent nào ở trên
	}
	if !reGreet.MatchString(folded) {
		return false
	}
	for _, w := range strings.FieldsFunc(folded, func(r rune) bool { return (r < 'a' || r > 'z') && (r < '0' || r > '9') }) {
		if !reFiller.MatchString(w) {
			return false
		}
	}
	return true
}

// UpcomingDays là khoảng ngày của câu hỏi lịch: "N ngày tới" → N, "N tuần tới" → 7N, còn lại 7 (tool kẹp 1–30).
func UpcomingDays(text string) int {
	m := reDays.FindStringSubmatch(auth.Fold(text))
	if m == nil {
		return 7
	}
	n, err := strconv.Atoi(m[1])
	if err != nil || n <= 0 {
		return 7
	}
	if m[2] == "tuan" {
		n *= 7
	}
	return n
}
