package agent

import (
	"encoding/json"
	"regexp"
	"strings"

	"github.com/shopspring/decimal"
)

// Viết tắt thường gặp khi hỏi điểm → dạng đầy đủ đã bỏ dấu. Chỉ dùng để đọc câu hỏi về điểm, không đổi chữ của người dùng.
var scoreAbbrev = map[string]string{ //nolint:gochecknoglobals // bảng tra cứu bất biến
	"ck": "cuoi ky", "dck": "diem cuoi ky", "gk": "giua ky", "dgk": "diem giua ky", "qt": "qua trinh", "dqt": "diem qua trinh", "tk": "tong ket", "dtk": "diem tong ket",
	"ki": "ky", "dc": "duoc", "đc": "duoc", "bn": "bao nhieu", "bnh": "bao nhieu", "ktra": "kiem tra", "e": "em", "mk": "minh", "m": "minh",
}

var reShortScore = regexp.MustCompile(`\bmay d\b`)

// scoreText = keyText + mở viết tắt; giữ dấu thập phân của số («8,5» → «8.5»).
func scoreText(text string) string {
	text = reDecimal.ReplaceAllString(text, "${1}dotx${2}")
	words := strings.Fields(keyText(text))
	for i, w := range words {
		if full, ok := scoreAbbrev[w]; ok {
			w = full
		}
		words[i] = reDotx.ReplaceAllString(w, "$1.$2")
	}
	return reShortScore.ReplaceAllString(strings.Join(words, " "), "may diem")
}

var (
	reDecimal = regexp.MustCompile(`(\d)[.,](\d)`)
	reDotx    = regexp.MustCompile(`(\d)dotx(\d)`)

	// Một lượt quét: tên thành phần hoặc con số. Số đứng sau «tuần / bài / buổi…» là số thứ tự, không phải điểm.
	reScoreTok = regexp.MustCompile(`\b(?:(?:tuan|bai|buoi|chuong|khoa|nam|thang|ngay|thu|lan|so|phan|quiz|bai tap|bt) (?:so )?\d+(?:\.\d+)?|(cuoi ky)|(giua ky)|(qua trinh)|(hang tuan)|(bai tap)|(chuyen can)|(\d+(?:\.\d+)?)(?: (?:%|phan tram|buoi|lan|tin chi|ngay|tuan|bai|nam))?)\b`)
	reUnitNum  = regexp.MustCompile(` (phan tram|buoi|lan|tin chi|ngay|tuan|bai|nam)$`)
	scoreComps = []string{"final", "midterm", "process", "weekly", "assignment", "attendance"} //nolint:gochecknoglobals // bảng bất biến, thứ tự nhóm của reScoreTok
)

// assumedScores đọc các cặp (thành phần, điểm) người dùng tự nêu: «cuối kỳ được 8», «7 giữa kỳ, 8 cuối kỳ». bare = các số không gắn được thành phần nào.
func assumedScores(s string) (got map[string]decimal.Decimal, bare []decimal.Decimal) {
	type tok struct {
		comp string
		num  *decimal.Decimal
	}
	var toks []tok
	for _, m := range reScoreTok.FindAllStringSubmatch(s, -1) {
		for i, c := range scoreComps {
			if m[i+1] != "" {
				toks = append(toks, tok{comp: c})
			}
		}
		if n := m[len(scoreComps)+1]; n != "" && !reUnitNum.MatchString(m[0]) {
			if d, err := decimal.NewFromString(n); err == nil && d.LessThanOrEqual(decimal.NewFromInt(10)) {
				toks = append(toks, tok{num: &d})
			}
		}
	}
	got = map[string]decimal.Decimal{}
	numFirst := len(toks) > 0 && toks[0].num != nil
	for i := 0; i < len(toks); i++ {
		if i+1 < len(toks) && (toks[i].num != nil) != (toks[i+1].num != nil) && (toks[i].num != nil) == numFirst {
			c, n := toks[i], toks[i+1]
			if numFirst {
				c, n = n, c
			}
			if _, dup := got[c.comp]; !dup {
				got[c.comp] = *n.num
			}
			i++
			continue
		}
		if toks[i].num != nil {
			bare = append(bare, *toks[i].num)
		}
	}
	return got, bare
}

var (
	reTotalAsk = regexp.MustCompile(`\b(tong ket|tong|hoc phan|qua mon|truot mon|xep loai|diem chu|ca mon)\b`)
	reHowMuch  = regexp.MustCompile(`\b(bao nhieu|may|the nao|ra sao|khong|chu gi|loai gi|sao)\b`)
	reIfWord   = regexp.MustCompile(`\b(neu|gia su|gia du|gia dinh|gia nhu|thu)\b`)
	reLetter   = regexp.MustCompile(`(?i)(?:được|đạt|lấy|lên|để|duoc|dat|lay|len|de|dc|đc)\s+(?:điểm\s+|diem\s+)?(?:chữ\s+|chu\s+)?([A-DF]\+?)(?:$|[^\p{L}\d+])`)
	reNeedWord = regexp.MustCompile(`\b(can|phai|toi thieu|it nhat|bao nhieu|may diem|muon)\b`)
)

// targetLetter: «cần thi cuối kỳ mấy điểm để được B?» → "B"; không phải câu như vậy → "".
func targetLetter(text, s string) string {
	if !reNeedWord.MatchString(s) || !strings.Contains(s, "diem") && !strings.Contains(s, "cuoi ky") {
		return ""
	}
	if m := reLetter.FindStringSubmatch(text); m != nil {
		return strings.ToUpper(m[1])
	}
	return ""
}

// asksWhatIf: câu cần hàm tính của hệ thống: giả định một thành phần, tự nêu điểm rồi hỏi tổng kết, hoặc hỏi điểm tối thiểu cho một điểm chữ.
func asksWhatIf(text string) bool {
	s := scoreText(text)
	got, bare := assumedScores(s)
	switch {
	case targetLetter(text, s) != "":
		return true
	case len(got) == 0:
		return len(bare) > 0 && reIfWord.MatchString(s) && reTotalAsk.MatchString(s) && asksScore(s)
	case reIfWord.MatchString(s):
		return true
	}
	return reTotalAsk.MatchString(s) && reHowMuch.MatchString(s)
}

// whatIfArgs: Go đọc giả định, không LLM. Số không gắn thành phần («nếu được 9 thì sao») là điểm cuối kỳ.
func whatIfArgs(text string) json.RawMessage {
	s := scoreText(text)
	got, bare := assumedScores(s)
	if len(got) == 0 && len(bare) == 1 {
		got["final"] = bare[0]
	}
	letter := ""
	if len(got) == 0 {
		letter = targetLetter(text, s)
	}
	b, _ := json.Marshal(WhatIfArgs{Assumed: got, TargetLetter: letter})
	return b
}
