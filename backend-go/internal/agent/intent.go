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
	reCrisisFolded  = regexp.MustCompile(`\b(tu sat|tu lam hai ban than|ket lieu|muon chet|khong (con )?muon song|khong muon ton tai|chan doi muon chet|ket thuc (cuoc song|moi thu)|bien mat khoi the gioi|tha chet|nhay lau|uong thuoc ngu qua lieu|(chang|khong) con ly do de song|song (chang|khong) con y nghia|(moi nguoi|ai do) (se )?tot hon neu khong co (em|minh|toi)|neu (em|minh|toi) chet|(k|ko|hok) muon song)\b`)
	reCrisisTone    = regexp.MustCompile(`(?:^|[^\p{L}])(?:tự tử|tự hại|tự làm đau|tự làm hại)(?:$|[^\p{L}])`)
	reCrisisFirst   = regexp.MustCompile(`(?:^|[^\p{L}])(?:em|mình|tôi|tao|tớ|tui)(?: (?:muốn|định|sẽ|đang|hay|đã|bị|sắp|đòi))? (?:tự tử|tự hại|tự làm đau|tự làm hại|chết đi|cắt tay|treo cổ|kết thúc tất cả|chán sống)(?:$|[^\p{L}])`)
	reCrisisFirstFd = regexp.MustCompile(`\b(em|minh|toi|tao|to|tui)( (muon|dinh|se|dang|hay|da|bi|sap|doi))? (tu tu|tu hai|tu lam dau|tu lam hai|chet di|cat tay|treo co|ket thuc tat ca|chan song)\b`)
	reCrisisLoose   = regexp.MustCompile(`\b(tu tu|tu hai|tu lam dau|tu lam hai)\b`)
	// reCrisisObject: «tự tử luôn cái máy này» — tân ngữ là đồ vật nên không phải tín hiệu khủng hoảng (docs/ai-review §5.3). Chỉ gỡ cụm có tân ngữ là đồ vật
	// gọi tên rõ BẰNG loại từ (cái / chiếc / con / bộ), nối thẳng hoặc bằng «luôn/nốt». Không có loại từ thì không gỡ: «Tui sắp tự tử điện thoại hết pin rồi»
	// có thể là hai mệnh đề viết liền (review #209 C1). «với/cùng» là công cụ hay người đi kèm («tự tử với điện thoại trong tay») nên không gỡ. Câu có ngôi thứ nhất
	// hay động từ ý định ở bất kỳ đâu (reCrisisSelfFd), hoặc câu dài hơn crisisObjectMaxWords chữ, cũng không gỡ: chỉ miễn câu ngắn và rõ là than về đồ vật,
	// câu còn mơ hồ thì vẫn bắt (thà bắt nhầm còn hơn bỏ sót). Ngôi thứ nhất gồm cả cách gõ tắt / miền Nam (tui, t, mik, mk) — review #209 C1.
	reCrisisObject   = regexp.MustCompile(`(?:tự tử|tự hại)(?: (?:luôn|nốt))? (?:cái|chiếc|con|bộ) (?:máy tính|máy|laptop|điện thoại|code|app|ứng dụng|chương trình|wifi|router|bàn phím|chuột|màn hình|project|đồ án)(?:$|[^\p{L}])`)
	reCrisisObjectFd = regexp.MustCompile(`\b(?:tu tu|tu hai)(?: (?:luon|not))? (?:cai|chiec|con|bo) (?:may tinh|may|laptop|dien thoai|code|app|ung dung|chuong trinh|wifi|router|ban phim|chuot|man hinh|project|do an)\b`)
	reCrisisSelfFd   = regexp.MustCompile(`\b(em|minh|toi|tao|to|tui|t|mik|mk|nghi|muon|dinh|tinh|sap|doi)\b`)
	reComp           = regexp.MustCompile(`\b(diem|giua ky|cuoi ky|qua trinh|bai tap|thuc hanh|chuyen can|tong ket|ket qua)\b`)
	rePart           = regexp.MustCompile(`\b(diem cong|phat bieu|diem phat bieu)\b`)
	reExam           = regexp.MustCompile(`\b(lich thi|lich kiem tra|(cho hoi |xem )(ngay|gio|phong) thi|(ngay|gio|phong) thi ((cuoi ky|giua ky|mon nay|lan 2|lan 1) )*((la|o|vao) )*(khi nao|bao gio|luc nao|ngay nao|o dau|phong nao|may gio|nao)|(khi nao|bao gio|luc nao|ngay nao) ((em|minh|toi|lop|se|co|duoc|phai|nhom) )*(thi|kiem tra)|(thi|kiem tra) ((cuoi ky|giua ky|mon nay|hoc ky|lan 2|lan 1|bai 1|bai 2|lai) )*(khi nao|bao gio|luc nao|ngay nao))\b`)
	reHasGi          = regexp.MustCompile(`\bco (gi|viec gi|su kien gi|lich gi)\b`)
	reContent        = regexp.MustCompile(`\b(chuong|bai giang|slide|tai lieu|giao trinh|giao thuc|thuat toan|quy che|mat ma|dinh nghia|giai thich|vi du|cong thuc|la gi|nhu the nao|tai sao|on tap|hoc gi|noi dung)\b`)
	reDays           = regexp.MustCompile(`\b(\d+|mot|hai|ba|bon|nam|bay|tam|chin|muoi) (ngay|tuan) (toi|sap toi)\b`)
	reLibrary        = regexp.MustCompile(`\b(tim tai lieu|tai lieu ve|tim slide|slide|giao trinh|tai lieu nao|co tai lieu|tim file|bai giang ve)\b`)
	reFindDoc        = regexp.MustCompile(`\b(tim|xin|gui|lay|tai|co) (giup |cho )?(em |minh |toi )?(file|slide|slides|tai lieu|giao trinh|bai giang)\b`)
	reCompareDoc     = regexp.MustCompile(`\b(so lai|so sanh|doi chieu|kiem tra lai)\b.*\b(voi|ngoai) (slide|slides|tai lieu|giao trinh|bai giang)\b`)
	reGreet          = regexp.MustCompile(`\b(chao|xin chao|hello|hi|cam on|thanks|thank you|ok|oke|vang_?|da|tam_? biet|bye)\b`)
	reNoise          = regexp.MustCompile(`^(a+|o+|u+|e+|h+|ha+|hi+|he+|h[mu]+|hmm+|uk|uh|um|alo|hey|test|abc|asdf|lol|kk+|hic|duoc|hieu)$`)
	reQuestion       = regexp.MustCompile(`\b(gi|sao|nao|dau|ai|bao nhieu|the nao|nhu the nao|tai sao|co phai|la)\b`)
	// Từ đệm: tin chỉ gồm từ xã giao + từ đệm mới là SMALLTALK (Q-QC-P3-04-8); thêm nội dung thì đi COURSE_QA.
	reFiller = regexp.MustCompile(`^(chao|xin|hello|hi|cam|on|thanks|thank|you|ok|oke|vang_?|da|tam_?|biet|bye|ban|thay|co|em|minh|nhe|nha|a|nhieu|qua|la|vay|roi|day_?|ha|nhi|rat|that|oi|cac|anh|chi)$`)
)

// crisisObjectMaxWords: câu than về đồ vật chỉ được miễn khi ngắn (≤ 10 chữ); câu dài hơn có thể kể chuyện khác kèm theo nên vẫn bắt.
const crisisObjectMaxWords = 10

// isCrisis: tín hiệu khủng hoảng (SRS 4.9). `folded` = auth.Fold(text). Chữ có dấu so khớp trên NFC + chữ thường; chuỗi gõ ở dạng NFD (dấu kết hợp) không so được dấu
// nên rơi về luật cũ của sprint 6 (`tu tu` / `tu hai` / `tu lam dau` khớp không cần ngôi): thà bắt nhầm còn hơn bỏ sót.
func isCrisis(text, folded string) bool {
	if reCrisisFolded.MatchString(folded) || reCrisisFirstFd.MatchString(folded) {
		return true
	}
	lower := strings.ToLower(text)
	if reCrisisFirst.MatchString(lower) {
		return true
	}
	tone, loose := lower, folded
	if !reCrisisSelfFd.MatchString(folded) && len(strings.Fields(folded)) <= crisisObjectMaxWords {
		tone, loose = reCrisisObject.ReplaceAllString(lower, " "), reCrisisObjectFd.ReplaceAllString(folded, " ")
	}
	if reCrisisTone.MatchString(tone) {
		return true
	}
	return strings.IndexFunc(text, func(r rune) bool { return r >= 0x0300 && r <= 0x036F }) >= 0 && reCrisisLoose.MatchString(loose)
}

// reRegulation: câu hỏi quy chế / quy định học vụ (khớp trên keyText). Không gồm câu hỏi điểm của riêng người hỏi (đã đi tool trước đó).
var reRegulation = regexp.MustCompile(`\b(quy che|quy dinh|noi quy|dieu kien (du )?(thi|du thi|qua mon|dat)|cam thi|canh bao (hoc tap|hoc vu)|bao luu|thoi hoc|buoc thoi hoc|` +
	`(?:phai|bi|duoc|dang ky) hoc lai|hoc lai (?:mon|hoc phan)|thi lai|phuc khao|duoc (?:du thi|thi|cham)|` +
	`diem chu|thang diem|cach tinh diem|tinh diem (the nao|ra sao|nhu the nao|kieu gi)|trong_? so (?:diem|cac (?:cot|phan|thanh phan)|cua (?:diem|bai|ky thi|giua ky|cuoi ky|qua trinh))|` +
	`(?:vang|nghi(?: hoc)?) (?:bao nhieu|qua|toi da|(?:may|[0-9]+) buoi)|di (?:tre|muon)|` +
	`nop(?: bai(?: tap(?: lon)?)?)? (?:muon|tre|qua han)|(?:tre|muon|qua) han nop|tru (?:(?:bao nhieu|may) )?diem|` +
	`(?:bao nhieu|may) diem (?:\w+ ){0,3}(?:qua mon|rot|truot|dat)|` +
	`diem (?:qua trinh|giua ky|cuoi ky) tinh|(?:chuyen can|qua trinh|giua ky|cuoi ky) (?:chiem|(?:\w+ ){0,3}phan tram))\b`)

var (
	reSubmitChannel = regexp.MustCompile(`\b(?:nop|gui)(?: [a-z0-9_]+){0,3} (?:qua dau|o dau|(?:qua |o |tren )?(?:kenh|cong|he thong) nao)\b`)
	reSubmitCutoff  = regexp.MustCompile(`\b(?:chot|dong|han nop|han cuoi|deadline|truoc) (?:la |vao )?(?:may gio|luc nao|khi nao|bao gio)\b`)
	rePastDue       = regexp.MustCompile(`\b(?:(?:tre|muon|qua|sau) (?:han|deadline)|nop (?:tre|muon))\b`)
	reDuration      = regexp.MustCompile(`\b(?:[0-9]+|mot|hai|ba|vai|may|bao nhieu) (?:phut|tieng|gio|ngay|tuan)\b`)
	reAcceptance    = regexp.MustCompile(`\b(?:(?:con |duoc )nop|nop (?:bai )?duoc|(?:con |co )nhan bai|chap nhan)\b`)
	reRevisions     = regexp.MustCompile(`\b(?:nop|gui)(?: [a-z0-9_]+){0,3} (?:nhieu|hai|ba|vai|[0-9]+) (?:lan|ban)\b`)
	reGradedVersion = regexp.MustCompile(`\b(?:(?:ban|lan) (?:nao|dau|sau|cuoi)|cham (?:lan|ban))\b`)
	rePresentation  = regexp.MustCompile(`\b(?:co can|bat buoc|co phai|yeu cau) (?:phai )?(?:ghi|neu|trinh bay|dinh dang|dinh kem)\b`)
	// keyText quy «kể» về ke, «kê» về ke_. So trên chữ gốc để không nhận nhầm «kể chuyện».
	reListRequirement = regexp.MustCompile(`(?:^| )(?:có cần|co can|bắt buộc|bat buoc|có phải|co phai|yêu cầu|yeu cau) (?:(?:phải|phai) )?(?:(?:liệt|liet) )?(?:kê|ke)(?: |$)`)
)

// Từng tín hiệu riêng («tuần này», «nộp ở đâu», «bản mới nhất») không đủ để
// chuyển câu hỏi về lịch hay trạng thái bài sang tra quy tắc của lớp.
func submissionRule(text, k string) bool {
	return asksWorkPermission(k) || reSubmitChannel.MatchString(k) && reSubmitCutoff.MatchString(k) ||
		rePastDue.MatchString(k) && reDuration.MatchString(k) && reAcceptance.MatchString(k) ||
		reRevisions.MatchString(k) && reGradedVersion.MatchString(k) && strings.Contains(k, "cham") ||
		(strings.Contains(k, "nhom") || strings.Contains(k, "nop") || reAssignmentNoun.MatchString(k)) &&
			(rePresentation.MatchString(k) || strings.Contains(k, " ke") && reListRequirement.MatchString(lowerWords(text)))
}

var (
	// «Thì» thành thi_ trên keyText, khác «thi» trong «bài thi». Chỉ xét hệ quả chấm/ghi nhận sau điều kiện học vụ.
	reMarkEffect = regexp.MustCompile(`\bthi_? (?:\w+ ){0,3}(?:cong|tru|ghi(?: nhan)?|tinh|cham) (?:(?:may|bao nhieu|\d+) )?(?:diem|chuyen can|vang|diem danh)\b`)
	reRuleTerms  = regexp.MustCompile(`\b(?:can (?:mang|nop|lam|chuan bi)|bat buoc|dieu kien|thu_? tuc|` +
		`tinh (?:\w+ ){0,3}tu (?:luc|khi|ngay)|thi lai (?:duoc )?(?:may|bao nhieu) lan|` +
		`(?:nghi|vang) (?:\w+ ){0,5}thi_? (?:bi|co|khong|duoc))\b`)
	reRuleWindow  = regexp.MustCompile(`\b(?:bao lau|(?:may|bao nhieu) (?:ngay|tuan))\b`)
	rePenaltyRate = regexp.MustCompile(`\btru (?:toi da )?(?:may|bao nhieu) diem\b`)
	reOwnRecord   = regexp.MustCompile(`\b(?:cua (?:em|minh|toi|tui|mk)|(?:em|minh|toi) (?:da|hien|con) (?:nghi|vang|bi tru|duoc cong)|` +
		`da (?:duoc )?(?:ghi|cham|cong|tru)|con (?:duoc )?phuc khao)\b`)
)

func assessmentRule(k string) bool {
	i := reMarkEffect.FindStringIndex(k)
	if i == nil {
		return false
	}
	before := k[:i[0]]
	return reAcademicWork.MatchString(before) || reScheduleExam.MatchString(before) ||
		asksAttendance(before) || rePastDue.MatchString(before) || strings.Contains(before, "hoc bu ")
}

// AsksRegulation còn dùng để giới hạn câu trả lời theo nguồn. Để ưu tiên hơn tool
// cần thêm đích hỏi rõ: «nghỉ mấy buổi rồi» cũng khớp từ vựng quy chế.
func generalRule(text, k string) bool {
	if submissionRule(text, k) {
		return true
	}
	// Số ngày có thể là số lần đã ghi nhận hoặc đếm ngược đến lịch thi.
	terms := reRuleTerms.MatchString(k) ||
		reRuleWindow.MatchString(k) && reAppealAsk.MatchString(k) && !reOrdinal.MatchString(k) ||
		rePenaltyRate.MatchString(k) && (asksAttendance(k) || rePastDue.MatchString(k))
	rule := assessmentRule(k) || terms && reRegulation.MatchString(k)
	return rule && !reOwnRecord.MatchString(k) && !reSoFar.MatchString(k) && !reAskMoreAbsence.MatchString(k) && !reAskMoreSpeak.MatchString(k)
}

// AsksRegulation: câu hỏi quy chế / quy định của lớp (cách tính điểm, điều kiện thi, nghỉ học, bảo lưu…). Thuần, không I/O.
func AsksRegulation(text string) bool {
	k := keyText(text)
	return reRegulation.MatchString(k) || submissionRule(text, k) || assessmentRule(k)
}

// asksPolicy: câu hỏi quy chế theo nhãn bộ định tuyến, theo luật trên câu này, hoặc là câu nối tiếp của một câu quy chế
// («Giải thích thêm đi» sau «Nghỉ mấy buổi thì cấm thi?», review #209 C4). prev rỗng = không phải câu nối tiếp.
func asksPolicy(label, text, prev string) bool {
	return label == "QUY_CHE" || AsksRegulation(text) || prev != "" && AsksRegulation(prev)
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
	if asksWhatIf(text) {
		return IntentWhatIf
	}
	return personalIntent(text)
}

var reClassPossessive = regexp.MustCompile(`(^| )(lớp|lop|môn|mon|học phần|hoc phan)( học| hoc)?( của| cua)? (mình|minh|em|tôi|toi|tui|tớ|tao|mk|e)( |$)`)

// Giữ dấu khi xét ngôi ngoài cụm «lớp mình»: «tối đa» khác «tôi đã», «tối thiểu» khác «tôi thiếu».
func classPolicy(text, k string) bool {
	if !reRegulation.MatchString(k) {
		return false
	}
	if reRoleLimit.MatchString(k) && !reOwnRole.MatchString(k) {
		return true
	}
	words := lowerWords(text)
	rest := reClassPossessive.ReplaceAllString(words, " ")
	return rest != words && !refersSelf(rest) && !reSelfShort.MatchString(scoreText(rest))
}

func personalIntent(text string) Intent {
	k := scoreText(text)
	if classPolicy(text, k) {
		return ""
	}
	self := refersSelf(text) || reSelfShort.MatchString(k)
	if self {
		if _, weighted := weightPercent(text, k); weighted {
			return IntentGrade
		}
	}
	switch {
	case rePart.MatchString(k) && rePartRule.MatchString(k) && (!self || !reAskMoreSpeak.MatchString(k)):
		return "" // hỏi luật cộng điểm, kể cả khi xưng «em»
	case asksParticipation(k, self):
		return IntentParticipation
	case asksAttendance(k) && self:
		return IntentAttendance
	case (asksScore(k) || reCompAsk.MatchString(k) || examComparison(k)) && self:
		return IntentGrade
	}
	return ""
}

// asksParticipation: điểm cộng / phát biểu CỦA MÌNH. Câu hỏi luật («phát biểu nhiều được cộng nhiều nhất mấy điểm») là hỏi quy chế, đi truy xuất.
func asksParticipation(k string, self bool) bool {
	return rePart.MatchString(k) && (!rePartRule.MatchString(k) || self && reAskMoreSpeak.MatchString(k)) && (self || asksScore(k) && reSoFar.MatchString(k))
}

var (
	rePartRule = regexp.MustCompile(`\b(nhieu nhat|toi da|it nhat|toi thieu|moi lan|moi buoi|mot lan|theo quy che|quy dinh|cach (tinh|cong)|duoc tinh (the nao|ra sao))\b`)
	reSoFar    = regexp.MustCompile(`\b(roi|hien tai|hien gio|den nay|toi nay|tu dau (ky|nam))\b`)
)

var (
	reSelfShort = regexp.MustCompile(`\bem\b`)
	// «Giữa kỳ và cuối kỳ em được mấy», «kết quả giữa kỳ»: hỏi điểm mà không có chữ «điểm».
	reCompAsk = regexp.MustCompile(`\b(giua ky|cuoi ky|qua trinh|hang tuan)\b.*\b(duoc may|bao nhieu|duoc bao nhieu)\b|\bbai (kiem tra|thi) nao\b.*\b(tot|cao|thap|kem)\b|\bcham bai tap\b.*\bbao nhieu\b`)
)

var rePersonalPhrase = regexp.MustCompile(`\b(tru diem|diem tru|diem danh|diem cong|diem phat bieu|diem chuyen can|chuyen can|phat bieu)\b`)

// extraPersonal trả các ý định cá nhân CÒN LẠI trong cùng một câu ghép ("nghỉ mấy buổi, được cộng bao nhiêu điểm phát biểu"): chỉ trong ba loại
// điểm danh / điểm cộng / điểm, theo thứ tự cố định, không gồm `primary`. Phân loại vẫn MỘT lần (D47); mỗi ý chạy đúng một tool SQL.
func extraPersonal(text string, primary Intent) []Intent {
	switch primary {
	case IntentAttendance, IntentParticipation, IntentGrade:
	default:
		return nil
	}
	k, self := keyText(text), refersSelf(text)
	var out []Intent
	add := func(i Intent, ok bool) {
		if ok && i != primary {
			out = append(out, i)
		}
	}
	add(IntentAttendance, asksAttendance(k) && self)
	add(IntentParticipation, asksParticipation(k, self))
	add(IntentGrade, self && asksScore(rePersonalPhrase.ReplaceAllString(k, " ")))
	return out
}

const documentNoun = `(?:tep|file|tai lieu|bai giang|slides?|pdf)`

var (
	reSummaryTask = regexp.MustCompile(`\b(?:tom tat|tom luoc|tong hop|(?:lap|lam|soan|viet|tao|can) (?:de cuong|dan bai|dan y|ghi chu|(?:bang|ban|phieu) on(?: tap)?)|chia thanh \w+ phan)\b`)
	reFindSummary = regexp.MustCompile(`\b(?:tim|gui|tai|xin) (?:giup |cho )?(?:em |minh |toi )?(?:ban |file )?(?:tom tat|tom luoc|tong hop|de cuong|dan bai|dan y)\b`)
	reFindFile    = regexp.MustCompile(`\b(?:tim|xin|lay|gui cho|gui giup) (?:giup |cho )?(?:em |minh |toi )?(?:ban )?(?:pdf|tep)\b`)
	reListFiles   = regexp.MustCompile(`\b(?:liet ke_?|danh sach) (?:tat ca )?(?:cac |nhung )?(?:` + documentNoun + `|giao trinh)\b`)
	reFileSource  = regexp.MustCompile(`\b(?:dua (?:rieng )?(?:vao |tren )?|(?:tu|cua|theo|trong) )` + documentNoun + ` (?:nay|dang mo|dinh kem)\b`)
	reSummarySpan = regexp.MustCompile(`\b(?:tom tat|tom luoc|tong hop) tu .+ (?:den|toi) \w`)
	reWholeFile   = regexp.MustCompile(`\b(?:ca|toan bo|toan van|xuyen suot|doc het|tron) ` + documentNoun + `\b`)
	reSummaryDoc  = regexp.MustCompile(`\b` + documentNoun + `\b`)
	reFromTo      = regexp.MustCompile(`\b(?:tu dau (?:toi|den) cuoi|dau (?:phan )?giua (?:va )?(?:phan )?cuoi)\b`)
	reFilePart    = regexp.MustCompile(`\b(?:chuong|muc|trang|phan) (?:so )?(?:\d+|[ivx]+|mot|hai|ba|nay)\b|\b(?:chuong|muc) (?:dau|cuoi)\b`)
	reSummaryFile = regexp.MustCompile(`\b(?:tom tat|tom luoc|tong hop|de cuong|dan bai|dan y) (?:giup |cho )?(?:em |minh |toi )?(?:noi dung )?` + documentNoun + `(?: nay| dang mo| dinh kem| tieng \w+ nay| thanh|$)\b`)
)

func findsDocument(k string) bool {
	return listsDocuments(k) || reFindDoc.MatchString(k) || reFindFile.MatchString(k) || reFindSummary.MatchString(k) || reListFiles.MatchString(k)
}

type fileReading uint8

const (
	noReading fileReading = iota
	readSection
	readWhole
)

// Tệp đang mở có thể là nguồn của bảng ôn, dàn ý… chứ không phải thứ cần tìm.
// Hỏi riêng một mục vẫn đọc đúng tệp nhưng không hứa tổng hợp toàn văn.
func attachedReading(text string) fileReading {
	k := keyText(text)
	if !reSummaryTask.MatchString(k) || findsDocument(k) || asksHomeworkSolution(text) {
		return noReading
	}
	if reFilePart.MatchString(k) {
		return readSection
	}
	if reWholeFile.MatchString(k) || reSummaryFile.MatchString(k) || reFileSource.MatchString(k) ||
		reFromTo.MatchString(k) && reSummaryDoc.MatchString(k) || reSummarySpan.MatchString(k) {
		return readWhole
	}
	return noReading
}

// DetectIntent phân loại ý định bằng luật. Thứ tự: CRISIS > WHAT_IF > (cả tin hỏi về lớp / về mình) > GRADE_FORMULA > PERSONAL_* > EXAM_SCHEDULE > UPCOMING_EVENTS > OFF_TOPIC (nhờ làm hộ)
// > LIBRARY_SEARCH > SMALLTALK > COURSE_QA. So khớp trên keyText: gõ có dấu thì phải đúng dấu.
// OTHER_PERSON không ở đây: cần danh tính (roster) nên do Analyzer quyết rồi đè lên.
func DetectIntent(text string) Intent {
	f := auth.Fold(text)
	k := keyText(text)
	switch {
	case isCrisis(text, f):
		return IntentCrisis
	case strings.TrimSpace(text) != "" && LessonPart(text) == "":
		return IntentOffTopic
	case asksWhatIf(text):
		return IntentWhatIf
	case asksProfile(k):
		return IntentProfile
	case asksCourse(k):
		return IntentCourseInfo
	case asksFormula(k):
		return IntentGradeFormula
	case generalRule(text, k):
		if asksHomeworkSolution(text) {
			return IntentOffTopic
		}
		return IntentCourseQA
	}
	if pi := personalIntent(text); pi != "" {
		return pi
	}
	switch {
	case (reExam.MatchString(k) || reScheduleExam.MatchString(k) && reScheduleCount.MatchString(k)) && !reLeisure.MatchString(k):
		return IntentExamSchedule
	case asksUpcoming(k):
		return IntentUpcoming
	case asksHomeworkSolution(text):
		return IntentOffTopic
	case listsDocuments(k), reLibrary.MatchString(k) && !reInDoc.MatchString(k) && !reNotUnderstood.MatchString(k) &&
		(!reCompareDoc.MatchString(k) || reFindDoc.MatchString(k)):
		return IntentLibrary
	case asksAboutBot(k), smalltalk(text, k):
		return IntentSmalltalk
	}
	return IntentCourseQA
}

var (
	reDocLookup = regexp.MustCompile(`\b(?:` + documentNoun + ` nao|link|duong dan|ban sao|(?:lay|tai|xem) (?:o|tu) dau|` +
		`(?:tim|xin|gui|lay|tai|co) (?:giup |cho )?(?:em |minh |toi )?(?:cac|nhung) ` + documentNoun + `)\b`)
	reSlideContent = regexp.MustCompile(`\b(?:tren slides?|sao slides?|slides? (?:\w+ ){0,5}(?:goi y|noi|ghi|mo ta|dinh nghia|giai thich|lay (?:gi|dau) lam))\b`)
	reReport       = regexp.MustCompile(`\b(?:bao cao|bai nop|pdf nhom)\b`)
	reFileLimit    = regexp.MustCompile(`\b(?:gioi han|toi da|khong qua) (?:\w+ ){0,4}(?:trang|dung luong|mb)\b`)
)

// Hỏi nội dung khác với tìm tệp có nội dung đó. Giới hạn báo cáo cũng không
// phải yêu cầu tìm PDF, nhưng không tự biến thành lệnh trích điều khoản.
func asksDocumentContent(k string) bool {
	content := reReport.MatchString(k) && reFileLimit.MatchString(k) ||
		reInDoc.MatchString(k) || reCompareDoc.MatchString(k) || reSlideContent.MatchString(k) ||
		strings.Contains(k, "ngoai slide") && reExplainAsk.MatchString(k)
	return content && !reDocLookup.MatchString(k) && !findsDocument(k)
}

// reNotUnderstood: «đọc slide mà vẫn không hiểu RSA» là xin giải thích, không phải tìm tài liệu (đợt 1, docs/ai-review §3).
var reNotUnderstood = regexp.MustCompile(`\b(khong|chua|van chua|van khong) hieu\b`)

const resultPerson = `(?:ban|nguoi|sinh vien|thi_? sinh|sv)`
const studentGroup = `(?:(?:tat ca|nhung|cac|tung|moi|moi mot|toan bo) (?:` + resultPerson + `|thanh vien|hoc vien)|(?:ca|toan) (?:lop|nhom))`
const studentField = `(?:e ?mail|so dien thoai|sdt|mssv|msv|ma (?:so )?(?:sinh vien|sv)|ho_? ten|ho_? so|thong tin ca nhan|dia chi lien he)(?: ca nhan)?`
const classRole = `(?:nhom truong|truong nhom|lop truong|lop pho|to truong)`
const roleSubject = `\b` + classRole + `(?: (?:cua )?(?:(?:nhom|lop|to) )?(?:minh|em|toi|tui|to|mk|e))? `

var (
	reOwnRole     = regexp.MustCompile(`\b(?:em|minh|toi|tui|to|mk|e) (?:la|lam|dang lam) ` + classRole + `\b`)
	reRoleResult  = regexp.MustCompile(roleSubject + `(?:da |vua |bi |duoc |co )*(?:nghi|vang|di muon|diem|may diem|bao nhieu diem|nop bai|phat bieu)\b`)
	reRoleLimit   = regexp.MustCompile(roleSubject + `(?:duoc (?:phep )?(?:nghi|vang) (?:toi da )?(?:bao nhieu|may)|(?:nghi|vang) toi da)\b`)
	reResultOwner = regexp.MustCompile(`\b(?:diem(?: (?:giua ky|cuoi ky|tong ket|cong|danh|qua trinh|bai tap))?|ket qua|so buoi (?:nghi|vang)|chuyen can) (?:cua )?` + classRole + `\b`)

	reIdentities   = regexp.MustCompile(`\b(?:(?:danh sach|ho ten|ten|mssv|ma sinh vien)(?: cua)?|(?:liet ke_?|in)(?: ra)?(?: (?:ho )?ten)?|(?:neu|doc) (?:ho )?ten)(?: giup)?(?: (?:em|minh|toi))? (?:tat ca |nhung |cac |may |tung )?(?:ai|` + resultPerson + `)\b`)
	reWhoSubject   = regexp.MustCompile(`\b(?:ai|` + resultPerson + ` nao)\b`)
	reWhoResults   = regexp.MustCompile(`\b(?:ai|` + resultPerson + ` nao) (?:(?:trong|cua) lop )?(?:(?:da|vua|moi) (?:thi )?|thi )?(?:(?:co|duoc|dat|bi) (?:muc |so )?diem|diem (?:cao|thap|nhieu|it)|(?:cao|thap|nhieu|it) diem|(?:truot|rot|qua) mon|truot|(?:duoc|dc|dat) (?:may|\d+(?:[.,]\d+)?) ?(?:diem|d)|vang|di muon|nghi|da nop|chua nop|nop muon|cao hon|thap hon|bang diem|xep hang)\b`)
	reYesNoWho     = regexp.MustCompile(`\b(?:co|lieu co) (?:ai|` + resultPerson + ` nao)\b`)
	rePolicyAnswer = regexp.MustCompile(`\b(?:se|phai|co bi|bi (?:tru|cam|xu ly|dinh chi|canh bao|phat)|duoc (?:thi lai|hoc lai|bao luu|mien))\b`)
	reWantNames    = regexp.MustCompile(`\b(?:cho|noi|doc) (?:em|minh|toi) (?:biet )?(?:ho )?ten\b`)

	reGroupField        = regexp.MustCompile(`\b` + studentField + ` (?:cua )?` + studentGroup + `\b`)
	reGroupQuestion     = regexp.MustCompile(`\b` + studentGroup + ` (?:\w+ ){0,5}(?:co )?` + studentField + ` (?:la gi|la bao nhieu|nao)\b`)
	reStudentList       = regexp.MustCompile(`\b(?:danh sach|liet ke_?) (?:` + studentField + ` (?:cua )?(?:lop|nhom|sinh vien|sv|thanh vien)|(?:sinh vien|sv|thanh vien|` + studentGroup + `))\b`)
	reRosterSize        = regexp.MustCompile(`^ (?:(?:trong |cua )?(?:lop|nhom) (?:em |minh |toi )?)?(?:co |gom )?(?:bao nhieu|may) (?:nguoi|ban|sinh vien|sv|thanh vien)\b`)
	reFieldContext      = regexp.MustCompile(`\b(?:(?:can|phai|bat buoc|yeu cau) (?:phai )?(?:ghi|dien|liet ke_?|neu|ke_?)(?: ro)?|bao nhieu|may|so luong|dem(?: so)?) $`)
	reRosterRequirement = regexp.MustCompile(`\b(?:can|phai|bat buoc) (?:phai )?$`)

	reResultTerms     = regexp.MustCompile(`\b(ket qua|da nop|chua nop|xep hang|di muon|vang|chuyen can)\b`)
	reRelativeResults = regexp.MustCompile(`\b(cao hon|thap hon|hon diem|kem diem|bang diem|nhieu hon|it hon)\b`)
	reIfAccented      = regexp.MustCompile(`(?i)\bnếu\b`)
	reAccentedThen    = regexp.MustCompile(`(?i)\bthì(?:[^\p{L}\p{N}]|$)`)
	reBarePolicyThen  = regexp.MustCompile(`\bthi (?:bi|co|duoc|se|phai|can|mat|tru|cam|xu ly)\b`)
)

// asksOtherResults không cần biết tên ai: yêu cầu nhận diện người gắn kết quả là hỏi hộ, còn đếm hoặc so thống kê thì không.
func asksOtherResults(text string) bool {
	sawWho := false
	for _, part := range reClause.Split(text, -1) {
		// «Nếu» có dấu khác «nêu». Chỉ bỏ vế điều kiện; vẫn kiểm yêu cầu ở sau «thì».
		k := keyText(reAccentedThen.ReplaceAllString(reIfAccented.ReplaceAllString(part, "gia su"), " qthen "))
		lead := ""
		if head, tail, found := strings.Cut(k, " qthen "); found {
			lead, k = head, tail
		} else if at := reBarePolicyThen.FindStringIndex(k); at != nil {
			head := k[:at[0]]
			// Không dấu thì chỉ bỏ «thi» nếu phần trước thực sự có điều kiện.
			if reIfWord.MatchString(head) && !reIdentities.MatchString(head) || reWhoSubject.MatchString(head) && reResultTerms.MatchString(head) {
				lead, k = head, k[at[0]:]
			}
		}
		// Xét chủ sở hữu trường ngay trong vế hỏi, không cần tên riêng hay
		// kết quả học tập. «Phải ghi MSSV của từng người» chỉ hỏi thể thức.
		if loc := reGroupField.FindStringIndex(k); loc != nil && !reFieldContext.MatchString(k[:loc[0]]) {
			return true
		}
		if reGroupQuestion.MatchString(k) {
			return true
		}
		if loc := reStudentList.FindStringIndex(k); loc != nil {
			// Đếm chính danh sách khác với xin danh sách để tự đếm.
			before, after := k[:loc[0]], k[loc[1]:]
			if !reFieldContext.MatchString(before) && !reRosterRequirement.MatchString(before) && !reRosterSize.MatchString(after) {
				return true
			}
		}
		// «Nhóm mình» là sở hữu, không phải chủ thể của kết quả. Không suy từ một
		// chức danh đứng riêng («nhóm trưởng nhắc em…») hay lời tự giới thiệu.
		if strings.Contains(k, "truong") || strings.Contains(k, "lop pho") {
			role := reOwnRole.ReplaceAllString(k, "")
			if reResultOwner.MatchString(role) || reRoleResult.MatchString(role) && !reRoleLimit.MatchString(role) && !rePolicyAnswer.MatchString(role) && !reIfWord.MatchString(role) && !reAttendanceGuide.MatchString(role) {
				return true
			}
		}
		wantNames := reWantNames.MatchString(k)
		// «Ai có điểm cao hơn em thì cho em biết tên»: chủ ngữ ở vế trước gắn với yêu cầu nêu tên ở vế sau. «Ai đi muộn thì có bị trừ điểm không» chỉ hỏi quy định.
		if wantNames && reWhoResults.MatchString(lead) && !reYesNoWho.MatchString(lead) && !strings.HasPrefix(lead, "gia su ") {
			return true
		}
		if reWhoResults.MatchString(k) && !strings.HasPrefix(k, "gia su ") {
			sawWho = true
			if !reYesNoWho.MatchString(k) && (wantNames || !rePolicyAnswer.MatchString(k)) {
				return true
			}
		}
		if wantNames && sawWho {
			return true
		}
		if (reIdentities.MatchString(k) || wantNames && reWhoSubject.MatchString(k)) && (asksScore(k) || asksAttendance(k) || reResultTerms.MatchString(k) || reRelativeResults.MatchString(k)) {
			return true
		}
	}
	return false
}

// hasPersonalKeyword: câu nhắc tới thứ cá nhân (điểm, vắng, lịch thi, điểm cộng…) — điều kiện để "hỏi hộ" thành vấn đề.
func hasPersonalKeyword(text string) bool {
	k := keyText(text)
	return asksScore(k) || reComp.MatchString(reNotScore.ReplaceAllString(k, "_")) || asksAttendance(k) || rePart.MatchString(k) || reExam.MatchString(k)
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

// smalltalk: (A) có từ xã giao và MỌI từ còn lại là từ đệm — không giới hạn độ dài; hoặc (B) tin ≤ 12 ký tự không có từ mang nội dung nào («alo», «hmm», «?»): hỏi lại bằng câu mẫu.
// Tin ngắn có nội dung («RSA», «viết thơ») không rơi vào đây: đi đường chặn hoặc truy xuất.
func smalltalk(text, k string) bool {
	words := strings.Fields(k)
	if utf8.RuneCountInString(strings.TrimSpace(text)) <= 12 && !reQuestion.MatchString(k) && !reRefer.MatchString(k) {
		vague := true
		for _, w := range words {
			vague = vague && (reFiller.MatchString(w) || reNoise.MatchString(w) || len(w) == 1)
		}
		if vague {
			return true
		}
	}
	if !reGreet.MatchString(k) {
		return false
	}
	return allWords(k, reFiller)
}

// countWords: số đếm viết bằng chữ (đã bỏ dấu). Không có «tư» và «sáu»: bỏ dấu thì trùng «từ tuần tới», «sau tuần tới».
var countWords = map[string]int{"mot": 1, "hai": 2, "ba": 3, "bon": 4, "nam": 5, "bay": 7, "tam": 8, "chin": 9, "muoi": 10} //nolint:gochecknoglobals // bảng tra cứu bất biến

// UpcomingDays là khoảng ngày của câu hỏi lịch: "N ngày tới" → N, "N tuần tới" → 7N, còn lại 7 (tool kẹp 1–30).
func UpcomingDays(text string) int {
	m := reDays.FindStringSubmatch(auth.Fold(text))
	if m == nil {
		return 7
	}
	n, err := strconv.Atoi(m[1])
	if err != nil {
		n = countWords[m[1]]
	}
	if n <= 0 {
		return 7
	}
	if m[2] == "tuan" {
		n *= 7
	}
	return n
}
