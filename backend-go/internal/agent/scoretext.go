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
)

var scoreParts = map[[2]string]string{ //nolint:gochecknoglobals // bảng bất biến
	{"cuoi", "ky"}: "final", {"giua", "ky"}: "midterm", {"qua", "trinh"}: "process",
	{"hang", "tuan"}: "weekly", {"bai", "tap"}: "assignment", {"chuyen", "can"}: "attendance",
}

func whatIfPart(ws []string, i int) string {
	if i+1 >= len(ws) {
		return ""
	}
	return scoreParts[[2]string{ws[i], ws[i+1]}]
}

func scoreBridge(ws []string, i int) (end int, cue bool) {
	for ; i < len(ws); i++ {
		switch ws[i] {
		case "duoc", "dat":
			cue = true
		case "em", "minh", "toi", "co", "la", "bang", "diem", "thi", "cua", "bai":
		default:
			return i, cue
		}
	}
	return i, cue
}

func scoreAt(ws []string, i int, cue bool) (decimal.Decimal, int, bool) {
	if i == len(ws) {
		return decimal.Zero, i, false
	}
	word := ws[i]
	end := i + 1
	if reWrittenScore.MatchString(word) {
		fraction := ""
		if i+2 < len(ws) && ws[i+1] == "phay" && reWrittenScore.MatchString(ws[i+2]) {
			fraction, end = ws[i+2], i+3
		}
		unit := end < len(ws) && ws[end] == "diem"
		if fraction == "" {
			accented := strings.HasPrefix(word, "wscore")
			switch {
			case word == "wscore0" && !unit, !accented && (!unit || !cue):
				return decimal.Zero, i, false
			}
		}
		word = scoreWordDigits(word, fraction)
	}
	d, err := decimal.NewFromString(strings.Replace(word, "negscore", "-", 1))
	if err != nil {
		return decimal.Zero, i, false
	}
	half := end
	if half < len(ws) && ws[half] == "diem" {
		half++
	}
	if half < len(ws) && ws[half] == "ruoi" && !strings.Contains(word, ".") {
		delta := decimal.New(5, -1)
		if strings.HasPrefix(word, "negscore") {
			delta = delta.Neg()
		}
		return d.Add(delta), half + 1, true
	}
	return d, end, true
}

func numberedScorePart(part string) bool {
	return part == "weekly" || part == "assignment"
}

func scoreAnchor(ws []string, start, number, end int) bool {
	for _, w := range ws[start:number] {
		switch w {
		case "duoc", "dat", "la", "bang":
			return true
		}
	}
	return scoreUnit(ws, number, end)
}

func scoreUnit(ws []string, number, end int) bool {
	return (end < len(ws) && ws[end] == "diem") || (end >= number+3 && ws[end-1] == "ruoi" && ws[end-2] == "diem")
}

func scoreEnd(ws []string, i int) bool {
	if i < len(ws) && ws[i] == "diem" {
		i++
	}
	if i == len(ws) || whatIfPart(ws, i) != "" {
		return true
	}
	switch ws[i] {
	case "thi": // Không dấu: chỉ nhận «thì» khi sau nó là vế hỏi, không phải «thi 2 tiếng».
		if i+1 < len(ws) {
			switch ws[i+1] {
			case "sao", "tong", "diem", "co", "can", "phai", "duoc", "the", "bao", "may":
				return true
			}
		}
	}
	return false
}

func numberedAction(ws []string) bool {
	for _, w := range ws[max(0, len(ws)-3):] {
		switch w {
		case "nop", "lam", "nghi", "chua", "khong", "wscore0":
			return true
		}
	}
	return false
}

// Không đi xuyên qua một từ không nằm trong danh sách cho phép để ghép một điểm với thành phần.
func assumedScores(s string) (got map[string]decimal.Decimal, bare []decimal.Decimal, invalid, ambiguous, brokenUnit bool) {
	got = map[string]decimal.Decimal{}
	type scorePair struct {
		part  string
		value decimal.Decimal
	}
	var pending []scorePair
	named, ordinal := false, false
	add := func(part string, value decimal.Decimal) {
		if old, exists := got[part]; exists && !old.Equal(value) {
			ambiguous = true
		}
		got[part], invalid = value, invalid || scoreOutOfRange(value)
	}
	for _, clause := range reScoreClause.Split(s, -1) {
		ws := strings.Fields(reScoreIntro.ReplaceAllString(clause, ""))
		start, cue := scoreBridge(ws, 0)
		first, firstEnd, hasFirst := scoreAt(ws, start, cue)
		firstAnchored := hasFirst && scoreAnchor(ws, 0, start, firstEnd)
		end := firstEnd
		if hasFirst && end < len(ws) && ws[end] == "diem" {
			end++
		}
		hasPart := false
		for i := 0; i < len(ws); i++ {
			part := whatIfPart(ws, i)
			if part == "" {
				continue
			}
			named = true
			next := i + 2
			if !hasPart {
				hasPart = true
				if hasFirst && end == i {
					if !numberedScorePart(part) || firstAnchored {
						add(part, first)
					} else {
						pending = append(pending, scorePair{part, first})
					}
					// Một số khác sau cột đã có điểm là giá trị chưa được giải quyết.
					ambiguous = ambiguous || (next < len(ws) && whatIfPart(ws, next) == "" && reScoreCandidate.MatchString(ws[next]))
					i++
					continue
				}
				ambiguous = ambiguous || hasPossibleScore(ws[:i])
			}
			if numberedScorePart(part) && next+1 < len(ws) && (ws[next] == "so" || ws[next] == "tuan") {
				if _, err := strconv.Atoi(ws[next+1]); err == nil {
					ordinal = true
					next += 2 // «bài tập tuần 3» / «bài tập số 3»: đây là tên bài, không phải điểm
				}
			}
			j, cue := scoreBridge(ws, next)
			if value, after, ok := scoreAt(ws, j, cue); ok {
				if scoreEnd(ws, after) {
					switch {
					case !numberedScorePart(part) || scoreAnchor(ws, next, j, after):
						add(part, value)
					case numberedAction(ws[:i]):
						ordinal = true
					default:
						pending = append(pending, scorePair{part, value})
					}
					i = after - 1
					continue
				}
				brokenUnit = brokenUnit || scoreUnit(ws, j, after)
			}
			finish := next
			for finish < len(ws) && whatIfPart(ws, finish) == "" {
				finish++
			}
			ambiguous = ambiguous || hasPossibleScore(ws[next:finish])
			i++
		}
		if !hasPart && hasFirst {
			if scoreEnd(ws, firstEnd) {
				bare = append(bare, first)
			} else {
				ambiguous = ambiguous || scoreUnit(ws, start, firstEnd)
			}
		}
	}
	if len(got) > 0 {
		// Điểm không có neo chỉ được lấy cùng một cột điểm khác đã đọc chắc.
		only := ""
		if len(got) == 1 {
			for part := range got {
				only = part
			}
		}
		for _, p := range pending {
			if p.part == only {
				ambiguous = true
				continue
			}
			add(p.part, p.value)
		}
		ambiguous = ambiguous || ordinal
	} else if len(pending) > 1 || (ordinal && len(pending) > 0) {
		ambiguous = true
	}
	if named {
		ambiguous = ambiguous || len(bare) != 0
		bare = nil
	}
	return got, bare, invalid, ambiguous, brokenUnit
}

func hasPossibleScore(ws []string) bool {
	for i, w := range ws {
		if reScoreCandidate.MatchString(w) && (w != "wscore0" && w != "khong" || i+1 < len(ws) && ws[i+1] == "diem") {
			return true
		}
	}
	return false
}

func scoreOutOfRange(d decimal.Decimal) bool {
	return d.IsNegative() || d.GreaterThan(decimal.NewFromInt(10))
}

var (
	reTotalAsk       = regexp.MustCompile(`\b(tong ket|tong|hoc phan|qua mon|truot mon|xep loai|diem chu|ca mon)\b`)
	reHowMuch        = regexp.MustCompile(`\b(bao nhieu|may|the nao|ra sao|chu gi|loai gi|sao)\b`)
	rePassQuestion   = regexp.MustCompile(`\b(?:qthen|thi) (?:co )?(?:qua|truot) mon (?:khong|wscore0)\b`)
	reIfWord         = regexp.MustCompile(`\b(neu|gia su|gia du|gia dinh|gia nhu|thu)\b`)
	reLetter         = regexp.MustCompile(`(?i)(?:được|đạt|lấy|lên|để|duoc|dat|lay|len|de|dc|đc)\s+(?:điểm\s+|diem\s+)?(?:chữ\s+|chu\s+)?([A-DF]\+?)(?:$|[^\p{L}\d+])`)
	reNeedWord       = regexp.MustCompile(`\b(can|phai|toi thieu|it nhat|bao nhieu|may diem|muon)\b`)
	reScoreExcluded  = regexp.MustCompile(`\d+(?:[.,]\d+)?\s*%`)
	reNegativeScore  = regexp.MustCompile(`(?:^|[^\p{L}\p{N}])[−-]\s*(\d+(?:[.,]\d+)?)`)
	reFinalWhatIf    = regexp.MustCompile(`\b(?:thi cuoi|bai (?:thi )?cuoi)(?: ky)?\b`)
	reAccentNumber   = regexp.MustCompile(`[\p{L}]+`)
	reScorePunct     = regexp.MustCompile(`[,;!?.\n]+`)
	reScoreBut       = regexp.MustCompile(`(?i)\bmà(?:[^\p{L}\p{N}]|$)`)
	reScoreClause    = regexp.MustCompile(`\b(?:qsep|qthen|va|ma|roi)\b`)
	reScoreIntro     = regexp.MustCompile(`^\s*(?:(?:neu|gia (?:su|du|dinh|nhu)|the|vay|con|thu|doi thanh|thay bang)\s+)*`)
	reWrittenScore   = regexp.MustCompile(`^(?:` + scoreWordPart + `)$`)
	reScoreCandidate = regexp.MustCompile(`^(?:` + scoreWordPart + `|(?:negscore)?\d+(?:\.\d+)?)$`)
	reNonGradeAsk    = regexp.MustCompile(`\b(on (?:gi|thi|tap)|hoc (?:gi|phan nao)|khi nao|bao gio|luc nao|ngay nao|may gio)\b`)
	reRevisionTail   = regexp.MustCompile(`^(?:$|(?:(?:qthen|thi) (?:sao|the nao)|duoc (?:khong|wscore0)|a|nhe|nha)(?: (?:a|nhe|nha))?$)`)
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

const scoreWordPart = `wscore(?:10|[0-9])|muoi|mot|hai|ba|bon|nam|sau|bay|tam|chin|khong`

func conditionScoreText(text string) string {
	// Nhận đúng chữ số có dấu trước khi bỏ dấu. «sau» không thành «sáu».
	text = reAccentNumber.ReplaceAllStringFunc(strings.ToLower(norm.NFC.String(text)), func(w string) string {
		numbers := [...]string{"không", "một", "", "", "bốn", "năm", "sáu", "bảy", "tám", "chín", "mười"}
		if n := slices.Index(numbers[:], w); n >= 0 {
			return "wscore" + strconv.Itoa(n)
		}
		return w
	})
	text = reScoreExcluded.ReplaceAllString(text, " qpercent ")
	text = reNegativeScore.ReplaceAllString(text, " negscore$1")
	text = reDecimal.ReplaceAllString(text, "${1}dotx${2}")
	text = reAccentedThen.ReplaceAllString(text, " qthen ")
	text = reScoreBut.ReplaceAllString(text, " qsep ")
	text = reScorePunct.ReplaceAllString(text, " qsep ")
	return reFinalWhatIf.ReplaceAllString(scoreText(text), "cuoi ky")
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

const (
	replyWhatIfRange   = "Bạn cho mình điểm giả định từ 0 đến 10 nhé."
	replyWhatIfClarify = "Bạn muốn giả định điểm nào, bao nhiêu?"
	replyWhatIfPick    = "Bạn muốn tính tổng kết theo điểm cuối kỳ giả định hay tìm điểm cần để đạt điểm chữ?"
)

// parseWhatIf dùng chung cho chọn đường và args của tool. Một điểm trần trụi chỉ là CK khi câu đã hỏi tổng kết theo giả định.
func parseWhatIf(text string) (WhatIfArgs, bool) {
	s := conditionScoreText(text)
	letter := targetLetter(text, s)
	conditional := reIfWord.MatchString(s)
	total := reTotalAsk.MatchString(s) && (reHowMuch.MatchString(s) || rePassQuestion.MatchString(s))
	if letter != "" || conditional || total {
		if letter == "" && !total && reNonGradeAsk.MatchString(s) {
			return WhatIfArgs{}, false
		}
		got, bare, invalid, ambiguous, brokenUnit := assumedScores(s)
		if brokenUnit {
			return WhatIfArgs{clarify: replyWhatIfClarify}, true
		}
		if ambiguous {
			if conditional || total {
				return WhatIfArgs{clarify: replyWhatIfClarify}, true
			}
			return WhatIfArgs{}, false
		}
		if invalid {
			return WhatIfArgs{clarify: replyWhatIfRange}, true
		}
		if letter != "" {
			if _, hasFinal := got["final"]; hasFinal {
				return WhatIfArgs{clarify: replyWhatIfPick}, true
			}
			return WhatIfArgs{TargetLetter: letter, Assumed: got}, true
		}
		if len(got) > 0 {
			return WhatIfArgs{Assumed: got}, true
		}
		if len(bare) == 1 && conditional && total && asksScore(s) {
			if scoreOutOfRange(bare[0]) {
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
	raw := strings.TrimSuffix(conditionScoreText(text), " qsep")
	k := reScoreIntro.ReplaceAllString(raw, "")
	ws := strings.Fields(k)
	start, _ := scoreBridge(ws, 0)
	part := whatIfPart(ws, start)
	if part != "" {
		ws = ws[start+2:]
		ws = strings.Fields(reScoreIntro.ReplaceAllString(strings.Join(ws, " "), ""))
	}
	start, cue := scoreBridge(ws, 0)
	value, end, ok := scoreAt(ws, start, cue)
	if !ok || (numberedScorePart(part) && !scoreAnchor(ws, 0, start, end)) {
		return nil
	}
	if end < len(ws) && ws[end] == "diem" {
		end++
	}
	complete := reRevisionTail.MatchString(strings.Join(ws[end:], " "))
	if !complete {
		alternative := false
		if end+1 < len(ws) && ws[end] == "hoac" {
			_, after, ok := scoreAt(ws, end+1, true)
			alternative = ok && scoreEnd(ws, after)
		}
		if !alternative && !strings.HasPrefix(raw, "doi thanh ") && !strings.HasPrefix(raw, "thay bang ") {
			return nil
		}
	}
	old, ok := parseWhatIf(prev.Text)
	if !ok || len(old.Assumed) == 0 {
		return nil
	}
	if !complete {
		return &WhatIfArgs{clarify: replyWhatIfClarify}
	}
	if scoreOutOfRange(value) {
		return &WhatIfArgs{clarify: replyWhatIfRange}
	}
	if part != "" {
		if part == "final" && old.TargetLetter != "" {
			return &WhatIfArgs{clarify: replyWhatIfPick}
		}
		old.Assumed[part] = value
		return &old
	}
	if len(old.Assumed) != 1 {
		return &WhatIfArgs{}
	}
	for part := range old.Assumed {
		old.Assumed[part] = value
	}
	return &old
}
