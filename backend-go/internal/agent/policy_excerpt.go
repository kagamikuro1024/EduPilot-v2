package agent

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/rag"
)

// PolicyInstructions thay cách trình bày khi hỏi quy chế, không cho model quyết định phạm vi áp dụng.
const PolicyInstructions = `
Riêng lượt quy chế này: thay vì tự diễn giải, chỉ chọn các mã [n]:k in trước điều khoản trả lời trực tiếp. Chọn cả điều kiện chi phối, ngoại lệ và phần tiếp theo nếu có. Phân biệt các hình thức xử lý khác nhau. Không suy ra kết luận cá nhân. Không nói đến một việc không có nghĩa là cho phép, cấm hay miễn. Quyền xin xét không phải quyền được hưởng. Chỉ chọn điều khoản nêu rõ đúng hành vi, đối tượng và phạm vi được hỏi. Viết các mã cách nhau bằng khoảng trắng, không thêm chữ, rồi xuống dòng ghi <nguon>tai_lieu</nguon>. Nếu thiếu căn cứ hoặc danh sách bị cắt, chỉ trả "` + ReplyNoContext + `".`

// PolicyContext dùng cùng cách đánh số cho câu hỏi quy chế công khai và chat riêng.
func PolicyContext(hits []rag.Hit) string { return contextFrom(hits, 1, true) }

var (
	policySection   = regexp.MustCompile(`^\d+(?:\.\d+)+\.?\s+\p{Lu}`)
	policyItem      = regexp.MustCompile(`^(?:[-•] )?(?:[a-zđ][.)]\s|[0-9]+[.)]\s|\+)`)
	policyOpen      = regexp.MustCompile(`(?:^|\n)[+•-]$|[:,;]$`)
	policyDependent = regexp.MustCompile(`(?i)^(?:trừ|ngoại trừ|ngoại lệ|riêng|tuy nhiên|nhưng|với điều kiện|chỉ khi|except|unless)(?:\s|[:,])`)
	policyScope     = regexp.MustCompile(`^Riêng [^,.:;]+, (?:không (?:làm )?thay(?: đổi)?|không ảnh hưởng đến|giữ nguyên) [^.:;]+\.$`)
	policyExclusion = regexp.MustCompile(`(?i)^không áp dụng (?:với|cho|đối với)\s`)
	policyID        = regexp.MustCompile(`^\[([1-9][0-9]{0,2})\]:([1-9][0-9]{0,2})$`)
	policyCondition = regexp.MustCompile(`(?i)(?:^|[^\pL])(?:không|chưa|ngoại lệ|trừ|miễn|nếu|khi|hoặc|và|chỉ|thuộc|điều kiện|trường hợp|áp dụng|phải|có thể|ngoại trừ|ít nhất|tối đa|dưới|trên|vượt|trừ phi|unless|except|if|not)(?:$|[^\pL])|[<>≤≥]`)
)

// Không tách theo dấu chấm: số thập phân, số mục và số thứ tự OCR nằm ngay trong danh sách.
// Chỉ tách các gạch đầu dòng độc lập. Giữ lời dẫn và mọi mục con của một danh sách cùng nhau.
func policyUnits(text string) []string {
	var units []string
	var lines []string
	flush := func() {
		if len(lines) > 0 {
			units = append(units, strings.Join(lines, "\n"))
			lines = nil
		}
	}
	bullets := false
	for line := range strings.SplitSeq(text, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if policySection.MatchString(line) {
			flush()
		}
		bullet := strings.HasPrefix(line, "- ") || strings.HasPrefix(line, "• ")
		if len(lines) == 0 {
			bullets = bullet && !policyItem.MatchString(line)
		}
		if bullet && (policyItem.MatchString(line) || len(lines) > 0 && policyOpen.MatchString(lines[len(lines)-1])) {
			bullets = false
		}
		if bullets && bullet {
			_, n := utf8.DecodeRuneInString(line)
			body := strings.TrimSpace(line[n:])
			// «Không áp dụng với…» có thể tự mở một điều khoản, nhưng sau gạch khác là giới hạn của gạch đó.
			if len(lines) == 0 || !policyDependent.MatchString(body) && !policyExclusion.MatchString(body) {
				flush()
				line = body
			}
		}
		lines = append(lines, line)
	}
	flush()
	return units
}

// Dòng giới hạn phạm vi không sửa quy tắc chung phải đi cùng các câu
// hoàn chỉnh bên dưới. Giữ nguyên cả đơn vị, không cấp mã riêng cho từng dòng.
func scopedRules(unit string) bool {
	lead, rules, ok := strings.Cut(unit, "\n")
	if !ok || !policyScope.MatchString(lead) {
		return false
	}
	for line := range strings.SplitSeq(rules, "\n") {
		first, _ := utf8.DecodeRuneInString(line)
		if !unicode.IsUpper(first) || !strings.HasSuffix(line, ".") || policyDependent.MatchString(line) {
			return false
		}
	}
	return true
}

// Cách dẫn cũ chỉ dùng cho một mệnh đề nguyên vẹn. So cả chữ và số, không tìm
// chuỗi con: «được thi lại» không phải là căn cứ nếu câu viết «không được thi lại».
func plainPolicyFact(text string, hits []rag.Hit) bool {
	groups := markerGroups(text)
	if len(groups) != 1 {
		return false
	}
	nums := markerNums(groups[0])
	if len(nums) != 1 || nums[0] < 1 || nums[0] > len(hits) {
		return false
	}
	h := hits[nums[0]-1]
	if policyCondition.MatchString(h.Text) || h.Heading != nil && policyCondition.MatchString(*h.Heading) {
		return false
	}
	if next, _ := nextException(hits, nums[0]); next != 0 {
		return false
	}
	fact := func(s string) string {
		s = strings.ToLower(strings.Join(strings.Fields(s), " "))
		s = strings.TrimPrefix(s, "theo quy chế, ")
		s = strings.TrimPrefix(s, "sinh viên ")
		return strings.TrimSuffix(s, ".")
	}
	claim := fact(stripMarkers(text))
	if claim == "" {
		return false
	}
	for sentence := range strings.SplitSeq(h.Text, ". ") {
		if claim == fact(sentence) {
			return true
		}
	}
	return false
}

// PolicyExcerpt chỉ phát nguyên đơn vị từ chính tập hits đã gửi. Với câu đơn không có
// điều kiện (chẳng hạn một tỷ trọng), vẫn nhận cách dẫn [n] thông thường.
func PolicyExcerpt(question, text string, hits []rag.Hit) (string, bool) {
	q := keyText(question)
	target := ""
	if asksWorkPermission(q) || reRetake.MatchString(q) {
		target = permissionTarget(q)
		if target == "" {
			return "", false
		}
	}
	if !strings.Contains(text, "]:") {
		if target != "" || !plainPolicyFact(text, hits) {
			return "", false
		}
		return text, true
	}
	var b strings.Builder
	seen := make(map[string]bool)
	for _, code := range strings.Fields(text) {
		m := policyID.FindStringSubmatch(code)
		if m == nil {
			return "", false
		}
		n, _ := strconv.Atoi(m[1]) // 1–3 chữ số
		k, _ := strconv.Atoi(m[2])
		if n > len(hits) {
			return "", false
		}
		units := policyUnits(hits[n-1].Text)
		if k > len(units) {
			return "", false
		}
		unit := units[k-1]
		// Có thể chọn cả hai mã theo bất kỳ thứ tự nào. Luôn bắt đầu từ
		// mệnh đề chính rồi phát ngoại lệ một lần, theo thứ tự tài liệu.
		for k == 1 && dependentException(unit) {
			prev := policyAdjacent(hits, n, -1)
			if prev == 0 {
				break
			}
			units = policyUnits(hits[prev-1].Text)
			if len(units) == 0 {
				return "", false
			}
			n, k = prev, len(units)
			unit = units[k-1]
		}
		// Nếu chọn phần tiếp thì phải tìm được cả lời dẫn, không dùng riêng ngưỡng trong danh sách.
		if policyItem.MatchString(unit) {
			prev := policyAdjacent(hits, n, -1)
			if prev == 0 || k != 1 {
				return "", false
			}
			units = policyUnits(hits[prev-1].Text)
			if len(units) == 0 || !policyOpen.MatchString(units[len(units)-1]) {
				return "", false
			}
			n, k = prev, len(units)
			unit = units[k-1]
		}
		key := fmt.Sprintf("[%d]:%d", n, k)
		if policyItem.MatchString(unit) || policyDependent.MatchString(unit) && !scopedRules(unit) {
			return "", false
		}
		if seen[key] {
			continue
		}
		seen[key] = true
		if target != "" && !supportsPermission(q, target, unit) {
			return "", false
		}
		if policyOpen.MatchString(unit) {
			if k != len(units) {
				return "", false
			}
			next := policyAdjacent(hits, n, 1)
			if next == 0 {
				return "", false
			}
			rest := policyUnits(hits[next-1].Text)
			if len(rest) == 0 || !policyItem.MatchString(rest[0]) || policyOpen.MatchString(rest[0]) || !writePolicyUnit(&b, unit, n) || !writePolicyUnit(&b, rest[0], next) {
				return "", false
			}
			n, k, units = next, 1, rest
		} else if !writePolicyUnit(&b, unit, n) {
			return "", false
		}
		for k == len(units) {
			next, rest := nextException(hits, n)
			if next == 0 {
				break
			}
			if rest == nil || policyOpen.MatchString(rest[0]) || !writePolicyUnit(&b, rest[0], next) {
				return "", false
			}
			n, k, units = next, 1, rest
		}
	}
	// Bài công khai tối đa 8.000 ký tự, không cắt giữa điều kiện để đăng cho vừa.
	if b.Len() == 0 || utf8.RuneCountInString(b.String()) > 8000 {
		return "", false
	}
	return b.String(), true
}

func dependentException(unit string) bool {
	return policyExclusion.MatchString(unit) || policyDependent.MatchString(unit) && !scopedRules(unit)
}

// Dấu chấm ở cuối đoạn trước không đóng phạm vi của «Trừ trường hợp…».
// Có ngoại lệ nhưng không rõ đầu mục: trả vị trí và nil để từ chối, không tự nối.
func nextException(hits []rag.Hit, n int) (int, []string) {
	h := hits[n-1]
	if h.DocumentID == uuid.Nil {
		return 0, nil
	}
	for i, other := range hits {
		if other.DocumentID != h.DocumentID || other.Ord != h.Ord+1 {
			continue
		}
		if h.Heading != nil && other.Heading != nil && *h.Heading != *other.Heading {
			break
		}
		units := policyUnits(other.Text)
		if len(units) == 0 || !dependentException(units[0]) {
			break
		}
		if h.Heading == nil || other.Heading == nil || strings.TrimSpace(*h.Heading) == "" {
			return i + 1, nil
		}
		return i + 1, units
	}
	return 0, nil
}

// Không nạp thêm tài liệu. Thứ tự RRF không phải thứ tự đọc; hai đoạn phải cùng tài liệu và mục.
func policyAdjacent(hits []rag.Hit, n int, delta int32) int {
	h := hits[n-1]
	if h.DocumentID == uuid.Nil || h.Heading == nil || strings.TrimSpace(*h.Heading) == "" {
		return 0
	}
	for i, other := range hits {
		if other.DocumentID == h.DocumentID && other.Ord == h.Ord+delta && other.Heading != nil && *other.Heading == *h.Heading {
			return i + 1
		}
	}
	return 0
}

func writePolicyUnit(b *strings.Builder, unit string, n int) bool {
	first, _ := utf8.DecodeRuneInString(unit)
	if unicode.IsLower(first) || hasMarker(unit) || strings.Contains(unit, srcOpen) || StripReplyMarkers(unit) != unit || quote(unit) != unit {
		return false
	}
	if b.Len() > 0 {
		b.WriteString("\n\n")
	}
	fmt.Fprintf(b, "«%s» [%d]", unit, n)
	return true
}
