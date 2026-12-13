package privacy

import (
	"context"
	"strings"
	"unicode"

	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

// RoutingNames dùng cùng chỉ mục với bộ che, cho cả câu này và câu trước.
type RoutingNames struct{ idx *rosterIndex }

func (d *Detector) RoutingNames(ctx context.Context, course uuid.UUID) (RoutingNames, error) {
	idx, err := d.rosterIndex(ctx, course)
	return RoutingNames{idx: idx}, err
}

// Check trả thực thể đã nhận diện và dấu hiệu tên CHƯA che được. Dấu hiệu chỉ
// quyết định có gọi Jev, không phải bằng chứng từ chối người hỏi.
func (n RoutingNames) Check(text string, personal bool) ([]Entity, bool) {
	ms := detectIn(text, n.idx)
	runes := []rune(text)
	person, connector, sinh, first := false, false, false, true
	j := 0
	for i := 0; i < len(runes); {
		if !isWordRune(runes[i]) {
			if !unicode.IsSpace(runes[i]) {
				person, connector, sinh = false, false, false
			}
			i++
			continue
		}
		start := i
		for i++; i < len(runes) && isWordRune(runes[i]); i++ {
		}
		for j < len(ms) && ms[j].End <= start {
			j++
		}
		if j < len(ms) && ms[j].Start <= start && i <= ms[j].End {
			person, connector, sinh, first = false, false, false, false
			continue
		}
		word := norm.NFC.String(strings.ToLower(string(runes[start:i])))
		upper := unicode.IsUpper(runes[start])
		if n.idx != nil {
			// idx.last có cả dạng nguyên dấu và dạng bỏ dấu: từ có dấu chỉ khớp đúng dạng nguyên dấu.
			_, last := n.idx.last[word]
			if last && (upper && (!first || personal) || !upper && (person || connector)) {
				return nil, true
			}
		}
		if person && upper {
			return nil, true
		}
		switch word {
		case "bạn", "ban", "anh", "chị", "chi", "cậu", "cau", "thằng", "thang", "đứa", "dua", "sv":
			person = true
		case "viên", "vien":
			person = sinh
		default:
			person = false
		}
		connector = word == "của" || word == "cua" || word == "cho" || word == "với" || word == "voi"
		sinh, first = word == "sinh", false
	}
	return entities(ms, n.idx), false
}
