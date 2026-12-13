package agent

import (
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/shopspring/decimal"
	"golang.org/x/text/unicode/norm"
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
	reScoreTok = regexp.MustCompile(`\b(?:(?:tuan|bai|buoi|chuong|khoa|nam|thang|ngay|thu|lan|so|phan|quiz|bai tap|bt) (?:so )?\d+(?:\.\d+)?|(cuoi ky)|(giua ky)|(qua trinh)|(hang tuan)|(bai tap)|(chuyen can)|((?:negscore)?\d+(?:\.\d+)?)(?: (?:%|phan tram|buoi|lan|tin chi|ngay|tuan|bai|nam))?)\b`)
	reUnitNum  = regexp.MustCompile(` (phan tram|buoi|lan|tin chi|ngay|tuan|bai|nam)$`)
	scoreComps = []string{"final", "midterm", "process", "weekly", "assignment", "attendance"} //nolint:gochecknoglobals // bảng bất biến, thứ tự nhóm của reScoreTok
)

// assumedScores đọc các cặp (thành phần, điểm) người dùng tự nêu: «cuối kỳ được 8», «7 giữa kỳ, 8 cuối kỳ». bare = các số không gắn được thành phần nào.
func assumedScores(s string) (got map[string]decimal.Decimal, bare []decimal.Decimal, invalid bool) {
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
			if d, err := decimal.NewFromString(strings.Replace(n, "negscore", "-", 1)); err == nil {
				toks = append(toks, tok{num: &d})
			}
		}
	}
	got = map[string]decimal.Decimal{}
	for i := 0; i < len(toks); i++ {
		if i+1 < len(toks) && (toks[i].num != nil) != (toks[i+1].num != nil) {
			c, n := toks[i], toks[i+1]
			if c.num != nil {
				c, n = n, c
			}
			if n.num.IsNegative() || n.num.GreaterThan(decimal.NewFromInt(10)) {
				invalid = true
			} else if _, dup := got[c.comp]; !dup {
				got[c.comp] = *n.num
			}
			i++
			continue
		}
		if toks[i].num != nil {
			bare = append(bare, *toks[i].num)
		}
	}
	return got, bare, invalid
}

var (
	reTotalAsk       = regexp.MustCompile(`\b(tong ket|tong|hoc phan|qua mon|truot mon|xep loai|diem chu|ca mon)\b`)
	reHowMuch        = regexp.MustCompile(`\b(bao nhieu|may|the nao|ra sao|khong|wscore0|chu gi|loai gi|sao)\b`)
	reIfWord         = regexp.MustCompile(`\b(neu|gia su|gia du|gia dinh|gia nhu|thu)\b`)
	reLetter         = regexp.MustCompile(`(?i)(?:được|đạt|lấy|lên|để|duoc|dat|lay|len|de|dc|đc)\s+(?:điểm\s+|diem\s+)?(?:chữ\s+|chu\s+)?([A-DF]\+?)(?:$|[^\p{L}\d+])`)
	reNeedWord       = regexp.MustCompile(`\b(can|phai|toi thieu|it nhat|bao nhieu|may diem|muon)\b`)
	reScoreExcluded  = regexp.MustCompile(`\d+(?:[.,]\d+)?\s*%`)
	reNegativeScore  = regexp.MustCompile(`(?:^|[^\p{L}\p{N}])[−-]\s*(\d+(?:[.,]\d+)?)`)
	reFinalWhatIf    = regexp.MustCompile(`\b(?:thi cuoi|bai (?:thi )?cuoi)(?: ky)?\b`)
	reAccentNumber   = regexp.MustCompile(`[\p{L}]+`)
	reWordScore      = regexp.MustCompile(`\b((?:cuoi ky|giua ky|qua trinh|hang tuan|bai tap|chuyen can)(?: (?:em|minh|toi|duoc|dat|co|bang|la|diem))*) ` + scoreWordNumber + `( (?:diem|hoc|tuan|buoi|ngay|thang|lan|bai|nam))?\b`)
	reWordScoreFirst = regexp.MustCompile(`\b((?:duoc|dat|co|bang) )` + scoreWordNumber + `( diem)?( (?:cuoi ky|giua ky|qua trinh|hang tuan|bai tap|chuyen can))\b`)
	reScoreWordCue   = regexp.MustCompile(`\b(?:duoc|dat)\b`)
	reScoreNegated   = regexp.MustCompile(`\b(?:khong|wscore0) (?:phai |(?:(?:the|he|con|phai) )*(?:duoc|dat|co|bang|la) )(?:diem )?(?:\d|(?:` + scoreWordPart + `)\b)`)
	reWordRevision   = regexp.MustCompile(`\b((?:duoc|dat) )` + scoreWordNumber + `( diem)?\b`)
	reIfThen         = regexp.MustCompile(`\bthi_\b`)
	reRevisedScore   = regexp.MustCompile(`^(?:(?:the|vay|con|roi|neu) )*(?:(?:diem )?(?:cuoi ky|giua ky|qua trinh|hang tuan|bai tap|chuyen can) )?(?:(?:em|minh|toi|duoc|dat|la|bang|doi thanh|thay bang) )*(?:[0-9]+(?:\.[0-9]+)?)(?: diem)?(?: (?:thi sao|thi the nao|duoc khong|a|nhe|nha))*$`)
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

const (
	scoreWordPart   = `wscore(?:10|[0-9])|muoi|mot|hai|ba|bon|nam|sau|bay|tam|chin|khong`
	scoreWordNumber = `(` + scoreWordPart + `)(?: phay (` + scoreWordPart + `))?`
)

func conditionScoreText(text string) string {
	// Nhận đúng chữ số có dấu trước khi bỏ dấu. «sau» không thành «sáu».
	text = reAccentNumber.ReplaceAllStringFunc(strings.ToLower(norm.NFC.String(text)), func(w string) string {
		numbers := [...]string{"không", "một", "", "", "bốn", "năm", "sáu", "bảy", "tám", "chín", "mười"}
		if n := slices.Index(numbers[:], w); n >= 0 {
			return "wscore" + strconv.Itoa(n)
		}
		return w
	})
	text = reScoreExcluded.ReplaceAllString(text, " _ ")
	s := scoreText(reNegativeScore.ReplaceAllString(text, " negscore$1"))
	if reScoreNegated.MatchString(s) {
		return ""
	}
	s = reFinalWhatIf.ReplaceAllString(s, "cuoi ky")
	s = reIfThen.ReplaceAllString(s, "thi")
	s = reWordScoreFirst.ReplaceAllStringFunc(s, func(m string) string {
		p := reWordScoreFirst.FindStringSubmatch(m)
		if !isWordScore(p[1], p[2], p[3], p[4]) {
			return m
		}
		return p[1] + scoreWordDigits(p[2], p[3]) + p[4] + p[5]
	})
	return reWordScore.ReplaceAllStringFunc(s, func(m string) string {
		p := reWordScore.FindStringSubmatch(m)
		if !isWordScore(p[1], p[2], p[3], p[4]) {
			return m
		}
		return p[1] + " " + scoreWordDigits(p[2], p[3]) + p[4]
	})
}

func isWordScore(prefix, whole, fraction, unit string) bool {
	if unit != "" && unit != " diem" {
		return false
	}
	if fraction != "" {
		return true
	}
	if whole == "wscore0" || whole == "khong" {
		return unit == " diem"
	}
	return strings.HasPrefix(whole, "wscore") || unit == " diem" && reScoreWordCue.MatchString(prefix)
}

func scoreWordDigits(whole, fraction string) string {
	digit := func(word string) string {
		if n, ok := strings.CutPrefix(word, "wscore"); ok {
			return n
		}
		words := [...]string{"khong", "mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"}
		return strconv.Itoa(slices.Index(words[:], word))
	}
	if fraction != "" {
		return digit(whole) + "." + digit(fraction)
	}
	return digit(whole)
}

func asksWhatIf(text string) bool {
	_, ok := parseWhatIf(text)
	return ok
}

const replyWhatIfRange = "Bạn cho mình điểm giả định từ 0 đến 10 nhé."

// parseWhatIf dùng chung cho chọn đường và args của tool. Một điểm trần trụi chỉ là CK khi câu đã hỏi tổng kết theo giả định.
func parseWhatIf(text string) (WhatIfArgs, bool) {
	s := conditionScoreText(text)
	got, bare, invalid := assumedScores(s)
	letter := targetLetter(text, s)
	if letter != "" || reIfWord.MatchString(s) || reTotalAsk.MatchString(s) && reHowMuch.MatchString(s) {
		if invalid {
			return WhatIfArgs{clarify: replyWhatIfRange}, true
		}
		if letter != "" {
			if _, hasFinal := got["final"]; hasFinal {
				return WhatIfArgs{clarify: "Bạn muốn tính tổng kết theo điểm cuối kỳ giả định hay tìm điểm cần để đạt điểm chữ?"}, true
			}
			return WhatIfArgs{TargetLetter: letter, Assumed: got}, true
		}
		if len(got) > 0 {
			return WhatIfArgs{Assumed: got}, true
		}
		if len(bare) == 1 && reIfWord.MatchString(s) && reTotalAsk.MatchString(s) && asksScore(s) {
			if bare[0].IsNegative() || bare[0].GreaterThan(decimal.NewFromInt(10)) {
				return WhatIfArgs{clarify: replyWhatIfRange}, true
			}
			got["final"] = bare[0]
			return WhatIfArgs{Assumed: got}, true
		}
	}
	return WhatIfArgs{}, false
}

// reviseWhatIf chỉ dùng tin ngay trước đã qua kiểm lịch sử. nil = không phải sửa số; args rỗng = chưa rõ sửa thành phần nào.
func reviseWhatIf(prev PreviousTurn, text string) *WhatIfArgs {
	if prev.Discard || !prev.Personal || prev.Text == "" {
		return nil
	}
	k := reWordRevision.ReplaceAllStringFunc(conditionScoreText(text), func(m string) string {
		p := reWordRevision.FindStringSubmatch(m)
		if !isWordScore(p[1], p[2], p[3], p[4]) {
			return m
		}
		return p[1] + scoreWordDigits(p[2], p[3]) + p[4]
	})
	if !reRevisedScore.MatchString(k) {
		return nil
	}
	old, ok := parseWhatIf(prev.Text)
	if !ok || len(old.Assumed) == 0 {
		return nil
	}
	got, bare, invalid := assumedScores(k)
	if invalid || len(bare) == 1 && (bare[0].IsNegative() || bare[0].GreaterThan(decimal.NewFromInt(10))) {
		return &WhatIfArgs{clarify: replyWhatIfRange}
	}
	if len(got) == 1 {
		for part, n := range got {
			if part == "final" && old.TargetLetter != "" {
				return &WhatIfArgs{clarify: "Bạn muốn tính tổng kết theo điểm cuối kỳ giả định hay tìm điểm cần để đạt điểm chữ?"}
			}
			old.Assumed[part] = n
		}
		return &old
	}
	if len(bare) != 1 {
		return nil
	}
	if len(old.Assumed) != 1 {
		return &WhatIfArgs{}
	}
	for part := range old.Assumed {
		old.Assumed[part] = bare[0]
	}
	return &old
}
