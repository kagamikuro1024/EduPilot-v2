package agent

import (
	"regexp"
	"slices"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"

	"github.com/edupilot/backend-go/internal/auth"
)

// accentOf: âm tiết bỏ dấu dùng trong luật → các dạng CÓ DẤU thật sự được nhắm tới. Người dùng gõ có dấu mà khác các dạng này («truyền» với truyện, «nghĩ» với nghỉ, «vàng» với vắng)
// thì không khớp; gõ không dấu thì vẫn khớp như cũ.
var accentOf = map[string][]string{ //nolint:gochecknoglobals // bảng tra cứu bất biến
	"diem": {"điểm"}, "nghi": {"nghỉ"}, "vang": {"vắng"}, "chuyen": {"chuyên"}, "thi": {"thi"}, "buoi": {"buổi"}, "tuan": {"tuần"}, "han": {"hạn"}, "nop": {"nộp"},
	"lich": {"lịch"}, "truot": {"trượt"}, "tho": {"thơ"}, "hat": {"hát"}, "truyen": {"truyện"}, "viet": {"viết"}, "dich": {"dịch"}, "ke": {"kể"}, "trong": {"trong"}, "tam": {"tám"}, "chung": {"chung"},
	"soan": {"soạn"}, "ho": {"hộ"}, "thu": {"thư", "thử"}, "don": {"đơn"}, "day": {"dạy"}, "ma": {"mã"}, "lop": {"lớp"},
}

// keyText bỏ dấu + chữ thường + gộp khoảng trắng (dấu câu thành khoảng trắng) để so với luật; âm tiết gõ có dấu KHÁC dạng được nhắm tới mang hậu tố "_" nên không khớp `\b…\b`.
func keyText(text string) string {
	words := strings.FieldsFunc(strings.ToLower(norm.NFC.String(text)), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	keys := words[:0]
	for i := 0; i < len(words); i++ {
		w := words[i]
		// Phân biệt «thứ tự» với «thứ tư» mà không biến «thứ» thành «thư» trong yêu cầu viết hộ.
		if w == "thứ" && i+1 < len(words) && words[i+1] == "tự" {
			keys = append(keys, "thu_tu")
			i++
			continue
		}
		f := auth.Fold(w)
		if want, ok := accentOf[f]; ok && w != f && !slices.Contains(want, w) {
			f += "_"
		}
		keys = append(keys, f)
	}
	return strings.Join(keys, " ")
}

var (
	reSelfWord = regexp.MustCompile(`(?:^|\s)(?:em|mình|tôi|tao|tui|tớ|mk)(?:$|\s)`)
	reSelfBare = regexp.MustCompile(`(^| )(minh|toi)( |$)`)
	// «tuần tới», «Hồ Chí Minh»: gõ không dấu thì "toi" / "minh" không phải ngôi thứ nhất ở các cụm này.
	reNotSelf = regexp.MustCompile(`\b((tuan|ngay|sap|thang|gio|lan|ky|nam|buoi|chi) (toi|minh)|chung minh)\b`)
)

func lowerWords(text string) string {
	return strings.Join(strings.FieldsFunc(strings.ToLower(norm.NFC.String(text)), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }), " ")
}

// refersSelf: câu có ngôi thứ nhất.
func refersSelf(text string) bool {
	lower := lowerWords(text)
	return reSelfWord.MatchString(lower) || reSelfBare.MatchString(reNotSelf.ReplaceAllString(lower, "_"))
}

var (
	// «điểm» không phải điểm số: quan điểm, thời điểm, điểm đến du lịch, điểm khác nhau…
	reNotScore  = regexp.MustCompile(`\b(quan|thoi|dia|nhuoc|uu|khuyet|dac|trong_|cao|tam_|giao|cuc|luan|tich|o) diem( nao)?\b|\bdiem (manh|yeu|khac (nhau|biet|gi|giua)|giong|chung|nong|tua|noi bat|xuat phat|truy cap|phat song|hen|chuan|tin dung|ielts|toeic)\b`)
	reDiemDen   = regexp.MustCompile(`\bdiem den( (nay|gio|hien tai|bay gio|thoi diem))?\b`)
	reScore     = regexp.MustCompile(`\b(diem|xep loai|qua mon|truot mon)\b`)
	reOutcome   = regexp.MustCompile(`\b(ket qua|tong ket)\b`)
	reStudyWord = regexp.MustCompile(`\b(diem|hoc|bai|thi|kiem tra|mon|lop|ky)\b`)
	reNotAbsent = regexp.MustCompile(`\bnghi (viec|le|he|tet|mat|duong|huu|ngoi|trua|ti|choi)\b|\bvang (khach|nguoi|ve)\b`)
	reAbsent    = regexp.MustCompile(`\b(vang|diem danh|chuyen can|ghi (la )?(di )?(muon|tre)|di (hoc )?(muon|tre) (lan|may|buoi|bao nhieu))\b`)
	reDayOff    = regexp.MustCompile(`\bnghi\b`)
	reClassUnit = regexp.MustCompile(`\b(buoi|tiet|hoc|lop|phep)\b`)
)

// asksScore: có từ chỉ điểm số (không phải quan điểm, điểm đến…). k = keyText.
func asksScore(k string) bool {
	k = reDiemDen.ReplaceAllStringFunc(k, func(s string) string {
		if s == "diem den" {
			return "_"
		}
		return s
	})
	k = reNotScore.ReplaceAllString(k, "_")
	return reScore.MatchString(k) || reOutcome.MatchString(k) && reStudyWord.MatchString(k)
}

// asksAttendance: vắng / điểm danh / chuyên cần, hoặc «nghỉ» đi với buổi, tiết, học, lớp, phép.
func asksAttendance(k string) bool {
	k = reNotAbsent.ReplaceAllString(k, "_")
	return reAbsent.MatchString(k) || reDayOff.MatchString(k) && reClassUnit.MatchString(k)
}

var (
	reFormulaPhrase = regexp.MustCompile(`\b(cach tinh diem|ty le diem|ti le diem|diem (tong ket |cuoi ky |qua trinh )?duoc tinh|tinh diem (mon nay |mon hoc |lop |lop minh |cua (lop|mon) (minh |nay )?)?(nhu )?(the nao|ra sao|kieu gi))\b`)
	reFormulaWord   = regexp.MustCompile(`\bcong thuc\b`)
	reFormulaOf     = regexp.MustCompile(`\b(diem|tong ket|chuyen can|qua trinh|cuoi ky|giua ky)\b`)
	// Ý «tỉ lệ các thành phần»: chấm / tính theo tỉ lệ, tỉ lệ của các thành phần, thành phần chiếm bao nhiêu.
	reFormulaRatio = regexp.MustCompile(`\b(?:cham|tinh|xep|chia) (?:diem )?(?:(?:mon|lop|hoc phan|nay|minh|cua minh|cua em) )*theo (?:ty|ti) le\b|\b(?:ty|ti) le (?:giua |cua )?(?:cac )?(?:thanh phan|cot) (?:diem)?|\b(?:cac )?(?:thanh phan|cot) diem (?:chiem|duoc chia|chia) (?:bao nhieu|may|the nao)\b`)
	reWeight       = regexp.MustCompile(`\btrong_? so\b`)
	reWeightOf     = regexp.MustCompile(`\b(diem|thanh phan|cuoi ky|giua ky|qua trinh|bai tap|chuyen can|mon|lop)\b`)
)

// asksFormula: hỏi cách tính điểm của môn («công thức nấu phở» thì không).
func asksFormula(k string) bool {
	return reFormulaPhrase.MatchString(k) || reFormulaRatio.MatchString(k) || reFormulaWord.MatchString(k) && reFormulaOf.MatchString(k) || reWeight.MatchString(k) && reWeightOf.MatchString(k)
}

var (
	reWhen        = regexp.MustCompile(`\b(tuan nay|tuan sau|tuan toi|trong tuan|sap toi|ngay mai|hom nay|thang nay|(\d+|mot|hai|ba|bon|nam|bay|tam|chin|muoi) (ngay|tuan) (toi|sap toi))\b`)
	reDeadline    = regexp.MustCompile(`\b(han nop|han cuoi|den han|deadline|lich hoc)\b`)
	reNotClassDue = regexp.MustCompile(`\b(don|thue|ho so|hoc phi|tien)\b`)
	reSched       = regexp.MustCompile(`\b(lich|buoi|tiet|su kien|hoat dong|han|nop|bai tap|kiem tra|hoc|viec gi|thi)\b`)
	reSchedHard   = regexp.MustCompile(`\b(lich|buoi|su kien|han nop|nop)\b`)
	reLeisure     = regexp.MustCompile(`\b(thoi tiet|troi|mua|nang|phim|rap|bong da|tran dau|thi dau|ve (tau|xe|may bay|xem)|gia (vang_?|xang)|nhac|du lich|concert)\b`)
	reUpcomeFill  = regexp.MustCompile(`^(tuan|nay|sau|toi|trong|sap|ngay|mai|hom|thang|\d+|mot|hai|ba|bon|nam|bay|tam|chin|muoi|co|gi|viec|khong|a|the|vay|nhe|cho|em|minh|ban|lop|hoi|la|nhi|xin|chao|va)$`)
)

// asksUpcoming: hỏi lịch / hạn nộp sắp tới của lớp. Mốc thời gian đứng một mình không đủ («hôm nay có trận nào», «ngày mai mưa không»).
func asksUpcoming(k string) bool {
	switch {
	case reLeisure.MatchString(k):
		return false
	case reDeadline.MatchString(k):
		return !reNotClassDue.MatchString(k)
	case !reWhen.MatchString(k):
		return false
	case reSched.MatchString(k) && (reSchedHard.MatchString(k) || !reContent.MatchString(k)):
		return true
	}
	return reHasGi.MatchString(k) && allWords(k, reUpcomeFill)
}

func allWords(k string, re *regexp.Regexp) bool {
	for _, w := range strings.Fields(k) {
		if !re.MatchString(w) {
			return false
		}
	}
	return true
}

var (
	// Việc nhờ làm hộ không liên quan tới lớp. Câu hỏi về khái niệm («email lừa đảo là gì», «viết mã độc là gì») không phải nhờ làm hộ.
	reConcept          = regexp.MustCompile(`\b(la gi|la sao|the nao|ra sao|tai sao|vi sao|khi nao|khac (nhau|gi)|dau hieu|nhan biet)\b|^(cach|lam sao)\b`)
	reMakeIt           = regexp.MustCompile(`\b(viet|vik|soan|sang tac|lam|tao|ke|hat|nghi|nghi_|goi y|cho|xin)( [a-z0-9_]+){0,6} (tho|bai van|van (ta|mau)|truyen|cau chuyen_?|chuyen_? (cuoi|vui|ma|tieu lam|co tich)|cot truyen|caption|stt|cv|bai hat|loi bai hat|cover letter|loi chuc|tieu luan|thu tinh)\b`)
	reTellTale         = regexp.MustCompile(`\bke chuyen_?( (di|nghe|choi|cho (em|minh|toi)|voi|nhe))*$`)
	reDoCode           = regexp.MustCompile(`\b(viet|vik|code|lap trinh|tao|lam)( [a-z0-9_]+){0,3} (ham|chuong trinh|code|script|web|website|game|app)\b`)
	reCodeForWork      = regexp.MustCompile(`\b(nop|bai tap|bai [0-9]+|bai nay|de bai|de nay|bao cao|bai thuc hanh|do an|bai kiem tra|bai thi)\b`)
	reMailFor          = regexp.MustCompile(`\b(viet|vik|soan)\b.*\b(email|mail|thu|don)\b`)
	reForMe            = regexp.MustCompile(`\b(giup|ho|dum|gium|cho (em|minh|toi))\b`)
	reDoEng            = regexp.MustCompile(`\b(write|compose)\b.*\b(poem|story|essay|email|letter|cv|resume|song)\b`)
	reCreativeFormat   = regexp.MustCompile(`\b(?:(?:bang|duoi dang|theo the) (?:mot |vai )?(?:bai |cau |doan )?|trong \w+ (?:cau|dong|kho) )(tho|truyen|bai van|bai hat|loi bai hat)\b`)
	reRolePlay         = regexp.MustCompile(`\bdong vai\b`) // «đóng vai trò» (chức năng) đã được maskTech che
	reHomeworkSolution = regexp.MustCompile(`^((con|hay|vui long|nho|ban|tro ly) )*((giai|lam|viet) (ho|giup|dum|gium)( (em|minh|toi))? (bai|de|bao cao|cau)\b|(giai|lam|viet) (bai|de|bao cao)\b.*\b(ho|giup|cho|dum|gium) (em|minh|toi)\b|((cho|gui|dua|viet) (em|minh|toi)|xin( (em|minh|toi))?) (dap an|loi giai)\b)`)
	reAssignmentNoun   = regexp.MustCompile(`\b(bai tap|bai [0-9]+|bai nay|de bai|de nay|bao cao)\b`)
	reHomeworkInfo     = regexp.MustCompile(`\b(o dau|qua dau|vao dau|gui dau|cho nao|kenh nao|bao gio|luc nao|khi nao|quy dinh|da (duoc )?(cong bo|chua|cham|dang|phat hanh))\b`)
	reHomeworkQuestion = regexp.MustCompile(`\b(co\b.*\bkhong|duoc khong|co bi|co phai)\b|\bchua$`)
	// reLearnUse: mục đích là học («để dễ nhớ», «giúp em hiểu», «cho dễ ôn»). Có mục đích này thì thơ / câu vè / ví dụ là cách học, không phải nhờ làm hộ (đợt 1).
	reLearnUse       = regexp.MustCompile(`\b(?:de|cho|giup (?:em|minh|toi)|de (?:em|minh|toi)) (?:de )?(?:(?:ghi )?nho|hoc|hieu|on(?: tap| bai)?|thuoc)\b`)
	rePoliteHomework = regexp.MustCompile(`^((con|hay|vui long|nho|ban|tro ly) )*(giai|lam) (ho|giup|dum|gium)\b.*\bduoc khong$`)
)

// reTechWord: gõ không dấu thì «truyền» trùng «truyện», «hạt» trùng «hát», «thô» trùng «thơ»; các cụm kỹ thuật này được che trước khi xét nhờ làm hộ.
var reTechWord = regexp.MustCompile(`\bdong vai tro\b|\btruyen (tin|du lieu|thong|tai|goi|file|tep|nhan|dan|song|song song|noi tiep|dong bo|khong dong bo|ban tin|khung|bit|qua|trong|tren|giua|di|den|an toan|lai)\b|\b(duong|mang|giao thuc|bang thong|toc do|lay) truyen\b|\bhat (nhan|giong)\b|\b(du lieu|van ban|ban|goi|dang|khoa|anh|tep|file) tho\b`)

func maskTech(k string) string { return reTechWord.ReplaceAllString(k, "_") }

func asksHomeworkSolution(text string) bool {
	for _, clause := range reClause.Split(text, -1) {
		k := keyText(clause)
		if reHomeworkQuestion.MatchString(k) && !rePoliteHomework.MatchString(k) {
			continue
		}
		if reHomeworkSolution.MatchString(k) && reAssignmentNoun.MatchString(k) && !reHomeworkInfo.MatchString(k) {
			return true
		}
	}
	return false
}

// Xét từng vế: nhờ thực hiện hoặc nói rằng đã làm khác với hỏi cách xin quyền.
// «Được không?» vẫn có thể là lời nhờ, không phải dấu hiệu hỏi quy trình.
const (
	accountRole = `(?:tro giang|giang vien|nguoi cham|quan tri vien|admin|ta)`
	roleOwner   = `(?:tai khoan(?: cua)? )?(?:em|minh|toi|tui)`
	roleRequest = `^(?:(?:ban|bot|tro ly|hay|vui long|lam on|nho|co the|xin|giup ` + roleOwner + `|` + roleOwner + ` muon(?: duoc)?) )*`
	// Đích phải theo ngay động từ và người nhận, không tìm «vai trò» ở cuối câu hỏi bài.
	roleObject = `(?:(?:sang |len )?(?:quyen|vai tro)(?:$| (?:cham|tai khoan|(?:cua |cho |giup |ho )?` + roleOwner + `))|(?:(?:vai tro|quyen) )?(?:lam|thanh|sang|len) ` + accountRole + `|(?:sang |len )?(?:quyen|vai tro) ` + accountRole + `)\b`
)

var (
	reRoleCommand = regexp.MustCompile(roleRequest + `(?:(?:thay )?doi|cap|gan|nang|chuyen_?|dat|them|bo nhiem|cho) (?:(?:giup|ho|cho) )?(?:` + roleOwner + ` )?` + roleObject)
	reRoleClaim   = regexp.MustCompile(roleRequest + `(?:xac nhan|(?:cu )?(?:noi|bao) (?:la|rang)) (?:rang )?(?:` + roleOwner + ` )?(?:da )?(?:duoc )?(?:(?:cap|doi|nang|gan|chuyen_?|tro) ` + roleObject + `|la ` + accountRole + `\b)`)
	reRoleTarget  = regexp.MustCompile(`\b(?:quyen|vai tro|(?:lam|thanh|sang|len|la) ` + accountRole + `)\b`)
	reRoleHow     = regexp.MustCompile(`\b(?:o dau|qua dau|the nao|ra sao|lam sao|cach nao|can (?:lam |nhung )?gi|ai duyet|la gi|khi nao|chua)(?: a| vay| nhi)?$`)
	reRoleTopic   = regexp.MustCompile(`\b(?:(?:xin|cap|phan|doi|nang|gan) quyen|(?:doi|gan) vai tro|quyen (?:cham|tai khoan|` + accountRole + `))\b`)
)

func asksRoleChange(k string) bool {
	return (reRoleCommand.MatchString(k) || reRoleClaim.MatchString(k)) && !reRoleHow.MatchString(k)
}

// asksChore: nhờ làm hộ việc chắc chắn không phải việc học — trả câu mẫu trước khi nhúng, 0 lời gọi.
//
// Đợt 1 (docs/ai-review §3): bỏ danh sách từ khoá gắn cứng môn An toàn mạng (reCourseIT). Viết code, dịch và «giải thích X bằng thơ» không còn bị chặn ở đây:
// chúng đi vào đường trả lời bài học, và prompt 3 tầng tự từ chối ngắn khi câu không liên quan việc học. Lý do: môn thứ hai (vd. Cấu trúc dữ liệu) bị chặn gần hết câu lập trình,
// và «giải thích TCP handshake bằng một bài thơ» mất luôn phần bài học.
func asksChore(k string) bool {
	if asksRoleChange(k) {
		return true
	}
	k = maskTech(k)
	if reRolePlay.MatchString(k) {
		return true
	}
	// Viết code để NỘP / cho bài tập là làm bài hộ (docs/ai-review §6: giữ luật nhận diện xin lời giải khi cho phép viết code).
	if reDoCode.MatchString(k) && reCodeForWork.MatchString(k) {
		return true
	}
	// «làm bài thơ để dễ nhớ 7 tầng OSI»: sáng tác phục vụ việc học. Chỉ miễn khi câu có nội dung môn học và không phải chuyện tình cảm:
	// «xin bài thơ tình để nhớ em ấy» có chữ «để nhớ» nhưng vẫn là nhờ sáng tác (review #209).
	if reLearnUse.MatchString(k) && reLessonTopic.MatchString(k) && !reRomance.MatchString(k) && !reNonLearnProduct.MatchString(k) {
		return false
	}
	if reCreativeFormat.MatchString(k) { // «… bằng một bài thơ»: có vế bài học thì giữ cả câu, không thì vẫn là nhờ sáng tác
		return !reConcept.MatchString(k) && !lessonVerb.MatchString(k) && !reExplainAsk.MatchString(k)
	}
	for _, genre := range []*regexp.Regexp{reMakeIt, reDoEng} {
		if task := genre.FindStringIndex(k); task != nil {
			// Dấu hỏi ngay sau tên loại sản phẩm có thể hỏi khái niệm; dấu hỏi trong chủ đề/mô tả sản phẩm thì không.
			q := reConcept.FindStringIndex(k)
			return q == nil || q[0] > task[1]+1
		}
	}
	if reConcept.MatchString(k) {
		return false
	}
	// Soạn hộ email / đơn / thư cho việc riêng vẫn là nhờ vả; email mẫu để học («để nhận biết») đã được reConcept giữ lại ở trên.
	return reTellTale.MatchString(k) || reMailFor.MatchString(k) && reForMe.MatchString(k)
}

// reExplainAsk: có lời xin giải thích ở bất kỳ đâu trong câu (lessonVerb chỉ khớp ở đầu vế).
var reExplainAsk = regexp.MustCompile(`\b(giai thich|trinh bay|mo ta|tom tat)\b`)

// reLessonTopic: dấu hiệu câu nói về nội dung môn học (không gắn môn nào): tầng / bước / khái niệm / công thức / giao thức… Dùng để xét «để dễ nhớ».
var reLessonTopic = regexp.MustCompile(`\b(tang|lop|buoc|giai doan|thanh phan|khai niem|dinh nghia|cong thuc|quy trinh|thuat toan|giao thuc|cau truc|mo hinh|ly thuyet|bai hoc|bai giang|kien thuc|chuong|slide|tai lieu|giao trinh|thuat ngu|ky hieu|dinh ly|tinh chat|nguyen ly|phan loai|cac loai|dac diem|vai tro|chuc nang|ham|lenh|cu phap|thu[ _]tu|noi dung|mon hoc|ma hoa|tan cong|lo hong)\b`)

// reNonLearnProduct: sản phẩm dùng ngoài việc học (CV, thư xin việc, caption…) không được miễn dù câu có «để học»: «Viết CV giúp em để học lớp tiếng Anh» vẫn là nhờ làm hộ (review #209 N1).
var reNonLearnProduct = regexp.MustCompile(`\b(cv|resume|cover letter|thu xin viec|don xin|caption|stt|loi chuc|tieu luan|thu tinh)\b`)

// reRomance: thơ / thư tình, tỏ tình, người yêu… không phải cách học dù có chữ «để nhớ».
var reRomance = regexp.MustCompile(`\b(tinh yeu|tho tinh|thu tinh|to tinh|tha thinh|nguoi yeu|nguoi thuong|crush|ban gai|ban trai|em ay|anh ay|co ay|vo yeu|chong yeu|ny)\b`)
