package agent

import (
	"regexp"
	"strings"
)

// Chỉ nhận quyền gắn với việc học/thi/nộp bài. Một chủ thể kỹ thuật đứng
// giữa «bài tập» và «có bắt buộc …» không phải người xin phép làm bài.
const (
	examWork      = `(?:bai thi|bai kiem tra|phong thi|khi thi|du thi|ky thi|cuoi ky|giua ky)`
	classWork     = `(?:bai tap|bai thuc hanh|lab|do an|bao cao|tieu luan|thuc hanh)`
	academicWork  = `(?:` + examWork + `|` + classWork + `|bai (?:lam|nop|nay|[0-9]+)|lam bai|nop bai)`
	permissionAct = `(?:su dung|dung|mang|tra cuu|chon|lam|viet|nop|gui|thay|doi|bo qua|hop tac|chia se)`
)

var (
	reAcademicWork   = regexp.MustCompile(`\b` + academicWork + `\b`)
	reExamWork       = regexp.MustCompile(`\b` + examWork + `\b`)
	reClassWork      = regexp.MustCompile(`\b` + classWork + `\b`)
	reExemption      = regexp.MustCompile(`\b(?:mien(?: tru)?|ngoai le) (?:cho |ve |phan |viec )?(?:thi|hoc|diem danh|chuyen can|du lop|nop|lam bai|thuc hanh|bai tap|kiem tra|bao cao|lab)\b`)
	reRetake         = regexp.MustCompile(`\b(?:(?:co |khong )?duoc (?:phep )?thi lai|thi lai (?:co )?duoc (?:khong|ko|k))\b`)
	rePermission     = regexp.MustCompile(`(?:^|\b(?:` + academicWork + `(?: nay| [0-9]+)?|em|minh|toi|sinh vien|thi sinh|nhom|nhom em|nhom minh|lop minh|lop em|sv) )(?:co )?(?:duoc(?: phep)?|quyen|the|bat buoc(?: phai)?|phai|cam|cho phep) (?:tu )?(` + permissionAct + `)\b`)
	reAction         = regexp.MustCompile(`\b` + permissionAct + `\b`)
	reChoice         = regexp.MustCompile(`\b(?:tu (?:do )?chon|bat buoc hay|hay bat buoc|(?:ca nhan|mot minh|nhom) (?:hay|hoac) (?:theo |lam )?(?:nhom|ca nhan|mot minh))\b`)
	rePermissionTail = regexp.MustCompile(`\b(?:duoc|duoc phep|co bi cam) (?:khong|ko|k)\b`)
	reWorkMode       = regexp.MustCompile(`\b(?:lam|thuc hien|nop)(?: bai)? (?:ca nhan|mot minh|theo nhom|nhom)\b`)
	reObjectEnd      = regexp.MustCompile(` (?:khong|ko|k|dc|duoc|khi|trong|luc|cho|de|neu|hay|hoac|thay vi|vao|o|voi|a|nhi)\b`)
	reRuleVerb       = regexp.MustCompile(`\b(?:duoc(?: phep)?|cho phep|co quyen|cam|phai|bat buoc|chi chap nhan|khong chap nhan) (?:tu )?`)
	reAbsentRule     = regexp.MustCompile(`\b(?:(?:khong|chua) (?:thay|neu|noi|ghi|co (?:quy dinh|thong tin)|de cap|ro|quy dinh)|(?:neu|khi|truong hop) (?:da )?duoc)\b`)
)

// «Thi lại» đã đi đường quy chế. Chỉ xét quyền thi lại khi kiểm căn cứ,
// không biến câu hỏi điều khoản có nhắc tên thành yêu cầu tra bài của người khác.
func asksWorkPermission(k string) bool {
	if reExemption.MatchString(k) {
		return true
	}
	if !reAcademicWork.MatchString(k) {
		return false
	}
	// «Quá hạn bao lâu còn được nộp» cần điều khoản thời hạn, không phải quyền tùy chọn cách làm bài.
	if rePastDue.MatchString(k) && reDuration.MatchString(k) && reAcceptance.MatchString(k) {
		return false
	}
	return reChoice.MatchString(k) || rePermission.MatchString(k) || rePermissionTail.MatchString(k) && reAction.MatchString(k)
}

// Cụm hành vi và đối tượng, không dùng độ trùng từ: «được nộp đơn xin
// miễn thi» không xác nhận «được miễn thi». Không xác định được thì đóng.
func permissionTarget(k string) string {
	if i := reExemption.FindStringIndex(k); i != nil {
		k = k[i[0]:]
	} else if reRetake.MatchString(k) {
		return "thi lai"
	} else if reWorkMode.MatchString(k) {
		return workMode
	} else if m := rePermission.FindStringSubmatchIndex(k); m != nil {
		k = k[m[2]:]
	} else if i := reAction.FindStringIndex(k); i != nil {
		k = k[i[0]:]
	} else {
		return ""
	}
	if end := reObjectEnd.FindStringIndex(k); end != nil {
		k = k[:end[0]]
	}
	return strings.TrimPrefix(k, "su ")
}

const workMode = "hình thức làm bài"

var (
	// Khác phép đo trùng từ: giữ dấu hỏi sát từng câu để không lấy câu hỏi
	// trong FAQ làm căn cứ, đồng thời vẫn xét được câu trả lời kế tiếp.
	rePermissionSentence  = regexp.MustCompile(`[^.!?？;\n]+[.!?？;]*`)
	rePermissionCondition = regexp.MustCompile(`^ (?:neu|khi|chi khi|mien la|tru|ngoai tru|voi dieu kien|trong truong hop|doi voi) \w`)
	// Số lượng đi trước «lần»; «lần hai» xác định một lượt khác.
	rePermissionCount = regexp.MustCompile(`^ (?:(?:toi da|nhieu nhat|khong qua|it nhat) )?(?:[0-9]+|mot|hai|ba|bon|nam|sau|bay|tam_?|chin|muoi) lan\b`)
)

func supportsPermission(question, target, unit string) bool {
	for _, sentence := range rePermissionSentence.FindAllString(unit, -1) {
		if strings.ContainsAny(sentence, "?？") {
			continue
		}
		k := keyText(sentence)
		if reAbsentRule.MatchString(k) ||
			reExamWork.MatchString(question) && reClassWork.MatchString(k) && !reExamWork.MatchString(k) ||
			reClassWork.MatchString(question) && reExamWork.MatchString(k) && !reClassWork.MatchString(k) {
			continue
		}
		for _, loc := range reRuleVerb.FindAllStringIndex(k, -1) {
			action := strings.TrimPrefix(k[loc[1]:], "su ")
			want := target
			if target == workMode {
				want = reWorkMode.FindString(action)
			}
			// Sau đối tượng chỉ nhận điều kiện hoặc ngoại lệ, không nhận
			// phần kéo dài danh từ («máy tính bảng» khác «máy tính»).
			rest, ok := strings.CutPrefix(action, want)
			if !ok || want == "" {
				continue
			}
			rest = strings.TrimPrefix(rest, rePermissionCount.FindString(rest))
			if rest == "" || rePermissionCondition.MatchString(rest) {
				return true
			}
		}
	}
	return false
}
