package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/edupilot/backend-go/internal/grade"
)

// Câu trả lời về điểm, chuyên cần, điểm cộng, công thức: Go dựng từ kết quả của tool. Model không thấy và không tính con số nào (luật 5).

func decodeFacts(f Facts, v any) error {
	raw, err := json.Marshal(f)
	if err != nil {
		return fmt.Errorf("agent: mã hoá dữ liệu: %w", err)
	}
	if err := json.Unmarshal(raw, v); err != nil {
		return fmt.Errorf("agent: đọc dữ liệu: %w", err)
	}
	return nil
}

// vi: dấu thập phân tiếng Việt cho chuỗi số do Go tính.
func vi(s string) string { return strings.Replace(trimZeros(s), ".", ",", 1) }

func trimZeros(s string) string {
	if !strings.Contains(s, ".") {
		return s
	}
	return strings.TrimRight(strings.TrimRight(s, "0"), ".")
}

func viDate(s string) string {
	if t, err := time.Parse(time.DateOnly, s); err == nil {
		return t.Format("02/01/2006")
	}
	return s
}

var (
	reAskFinal      = regexp.MustCompile(`\bcuoi ky\b`)
	reAskMid        = regexp.MustCompile(`\bgiua ky\b`)
	reAskWeekly     = regexp.MustCompile(`\b(hang tuan|kiem tra tuan|chuyen can|bai tap)\b`)
	reAskQT         = regexp.MustCompile(`\bqua trinh\b`)
	reAskTotal      = regexp.MustCompile(`\b(tong ket|hoc phan|xep loai|diem chu|chu gi|qua mon|truot mon|gpa)\b`)
	reAskAll        = regexp.MustCompile(`\b(tung|cac|het|tat ca|liet ke|bang diem|thanh phan)\b`)
	reAskWhy        = regexp.MustCompile(`\b(sao|vi sao|tai sao|cach tinh|tinh the nao|thap)\b`)
	reCompareScores = regexp.MustCompile(`\b(so (sanh|giup)|cao hon|thap hon|bang nhau|tien bo|chenh)\b`)
)

var (
	reColProc    = regexp.MustCompile(`\b(?:(?:phan|diem|cot) truoc (?:khi )?(?:thi )?cuoi(?: ky)?|truoc (?:khi )?thi cuoi(?: ky)?)\b`)
	reColMid     = regexp.MustCompile(`\b(?:giua|nua) hoc ky\b|\bnua ky\b|\bmidterm\b`)
	reColFinal   = regexp.MustCompile(`\bcuoi hoc ky\b`)
	reColWeek    = regexp.MustCompile(`\bmoi tuan\b`)
	reColQuiz    = regexp.MustCompile(`\bkiem tra tuan(?: [0-9]+)?\b`)
	reAskHet     = regexp.MustCompile(`\bhet\b`)
	reWeightCue  = regexp.MustCompile(`\b(chiem|ty le|ti le|trong so|he so)\b`)
	rePercentRaw = regexp.MustCompile(`(\d+(?:[.,]\d+)?)\s*%`)
	rePercentVi  = regexp.MustCompile(`\b(\d+(?:\.\d+)?) phan tram\b`)
)

// colText đưa các cách gọi khác của cột điểm về tên chuẩn («nửa học kỳ» → «giữa kỳ», «phần trước thi cuối» → «quá trình»). s = scoreText.
func colText(s string) string {
	s = reColProc.ReplaceAllString(s, "qua trinh")
	s = reColMid.ReplaceAllString(s, "giua ky")
	s = reColFinal.ReplaceAllString(s, "cuoi ky")
	s = reColWeek.ReplaceAllString(s, "hang tuan")
	return reColQuiz.ReplaceAllStringFunc(s, func(m string) string {
		if strings.ContainsAny(m, "0123456789") {
			return m // «kiểm tra tuần 9» là một bài cụ thể, không phải cột
		}
		return "hang tuan"
	})
}

// targetComponent: cột điểm của sổ điểm mà câu hỏi nêu rõ («giữa kỳ», «cuối kỳ», «quá trình», «hằng tuần»): "midterm" | "final" | "process" | "weekly" | "".
// Câu nêu số tuần / số thứ tự của một bài thì là bài cụ thể, không phải cột.
func targetComponent(s string) string {
	if len(ordinals(s)) > 0 {
		return ""
	}
	switch s = colText(s); {
	case strings.Contains(s, "qua trinh"):
		return "process"
	case reAskMid.MatchString(s):
		return "midterm"
	case reAskFinal.MatchString(s):
		return "final"
	case strings.Contains(s, "hang tuan"):
		return "weekly"
	}
	return ""
}

func weightPercent(text, k string) (decimal.Decimal, bool) {
	if !reWeightCue.MatchString(k) {
		return decimal.Zero, false
	}
	raw, words := rePercentRaw.FindAllStringSubmatch(text, 2), rePercentVi.FindAllStringSubmatch(k, 2)
	if len(raw)+len(words) != 1 {
		return decimal.Zero, false
	}
	if len(raw) == 0 {
		raw = words
	}
	d, err := decimal.NewFromString(strings.Replace(raw[0][1], ",", ".", 1))
	return d, err == nil
}

// weightReply chỉ định danh cột từ công thức đã xác nhận. Số điểm vẫn lấy từ bảng điểm đã công bố.
func (a *Agent) weightReply(ctx context.Context, tc TrustedContext, grades Facts, pct decimal.Decimal) (string, bool, error) {
	if a.Schemes == nil {
		return "", false, nil
	}
	f, ok, err := a.Schemes.Scheme(ctx, tc)
	if err != nil || !ok {
		return "", false, err
	}
	var s struct {
		Components []struct {
			Name   string `json:"name"`
			Weight string `json:"weight_percent"`
			Group  string `json:"group"`
		} `json:"components"`
	}
	if err := decodeFacts(f, &s); err != nil {
		return "", false, err
	}
	var names, matching []string
	qtTotal, qtCount := decimal.Zero, 0
	for _, c := range s.Components {
		names = append(names, c.Name)
		if w, err := decimal.NewFromString(c.Weight); err == nil {
			if w.Equal(pct) {
				matching = append(matching, c.Name)
			}
			if c.Group == string(grade.GroupQT) {
				qtTotal, qtCount = qtTotal.Add(w), qtCount+1
			}
		}
	}
	aggregate := qtCount > 1 && qtTotal.Equal(pct)
	if aggregate && len(matching) == 0 {
		text, err := gradeReply(grades, "quá trình")
		return text, true, err
	}
	if !aggregate && len(matching) == 1 {
		var m grade.MeGrades
		if err := decodeFacts(grades, &m); err != nil {
			return "", false, err
		}
		for _, c := range m.Components {
			if c.Name == matching[0] {
				return singleGradeReply(c), true, nil
			}
		}
	}
	if aggregate {
		names = append(names, "Điểm quá trình")
	}
	return "Điểm của bạn:\n\nBạn muốn xem cột nào: " + strings.Join(names, ", ") + "?", true, nil
}

func singleGradeReply(c grade.MeComponent) string {
	switch {
	case c.Score != "":
		return fmt.Sprintf("Điểm %s của bạn là %s.", lowerFirst(c.Name), vi(c.Score))
	case c.Status == "PUBLISHED":
		return fmt.Sprintf("Bạn không có điểm %s.", lowerFirst(c.Name))
	default:
		return fmt.Sprintf("Điểm %s chưa được công bố.", lowerFirst(c.Name))
	}
}

// componentAsked: thành phần có được nêu tên trong câu không (so tên của lớp và các cách gọi chung).
func componentAsked(s string, c grade.MeComponent) bool {
	n := scoreText(c.Name)
	switch {
	case strings.Contains(s, n):
		return true
	case reAskFinal.MatchString(n):
		return reAskFinal.MatchString(s)
	case reAskMid.MatchString(n):
		return reAskMid.MatchString(s)
	}
	m := reAskWeekly.FindString(s)
	return m != "" && strings.Contains(n, m)
}

func componentLine(c grade.MeComponent) string {
	switch {
	case c.Score != "":
		return c.Name + ": " + vi(c.Score)
	case c.Status == "PUBLISHED":
		return c.Name + ": bạn không có điểm"
	}
	return c.Name + ": chưa công bố"
}

// gradeReply: điểm học phần của chính người hỏi. Số nào hệ thống chưa tính thì nói chưa có, không suy ra.
func gradeReply(f Facts, text string) (string, error) {
	var m struct {
		grade.MeGrades
		Provisional    *grade.MeProvisional `json:"provisional"`
		FinalFailed    string               `json:"final_failed"`
		FinalExamScore string               `json:"final_exam_score"`
	}
	if err := decodeFacts(f, &m); err != nil {
		return "", err
	}
	s := colText(scoreText(text))
	qt, total, all := reAskQT.MatchString(s), reAskTotal.MatchString(s), reAskAll.MatchString(s)
	if targetComponent(s) != "" { // «bỏ kiểm tra hết» nói về cột đã nêu, không phải «xem hết»
		all = reAskAll.MatchString(reAskHet.ReplaceAllString(s, " "))
	}
	var asked []grade.MeComponent
	for _, c := range m.Components {
		if componentAsked(s, c) {
			asked = append(asked, c)
		}
	}
	var out []string
	if len(asked) == 2 && reCompareScores.MatchString(s) {
		a, errA := decimal.NewFromString(asked[0].Score)
		b, errB := decimal.NewFromString(asked[1].Score)
		if asked[0].Status != "PUBLISHED" || asked[1].Status != "PUBLISHED" || errA != nil || errB != nil {
			out = append(out, "Chưa đủ điểm đã công bố để so sánh.")
		} else {
			out = append(out, compareSameScale(lowerFirst(asked[0].Name), lowerFirst(asked[1].Name), a, b))
		}
	}
	if all || !qt && !total && len(asked) == 0 {
		asked, qt, total = m.Components, true, true
	}
	if len(asked) == 1 && !qt && !total {
		out = append(out, singleGradeReply(asked[0]))
	} else {
		lines := make([]string, 0, len(asked)+2)
		for _, c := range asked {
			lines = append(lines, componentLine(c))
		}
		if len(lines) > 0 {
			out = append(out, "Điểm của bạn:\n\n- "+strings.Join(lines, "\n- "))
		}
	}
	if qt {
		if m.QT != "" {
			out = append(out, "Điểm quá trình: "+vi(m.QT)+".")
			if reAskWhy.MatchString(s) {
				out = append(out, calcLines(m.Calculation))
			}
		} else {
			out = append(out, "Chưa đủ điểm để có điểm quá trình.")
		}
	}
	if total {
		if m.Final != nil {
			t := fmt.Sprintf("Tổng kết: %s (%s).", vi(m.Final.NumericGrade), m.Final.Letter)
			if m.Final.FailedReason != nil {
				t += " " + failureWithScore(*m.Final.FailedReason, m.FinalExamScore) + "."
			}
			out = append(out, t)
		} else {
			out = append(out, openTotal(m.Provisional, m.FinalFailed, m.FinalExamScore))
		}
	}
	return joinParts(out), nil
}

func compareSameScale(left, right string, a, b decimal.Decimal) string {
	delta := a.Sub(b)
	if delta.IsZero() {
		return "Hai điểm bằng nhau."
	}
	if delta.IsNegative() {
		left, right = right, left
	}
	return fmt.Sprintf("Điểm %s cao hơn %s là %s điểm.", left, right, viNum(delta.Abs()))
}

func failureWithScore(reason, score string) string {
	const prefix = "Điểm thi cuối kỳ dưới "
	if threshold, ok := strings.CutPrefix(reason, prefix); ok && score != "" {
		return "Điểm thi cuối kỳ " + vi(score) + ", dưới " + threshold
	}
	return reason
}

// openTotal: câu về tổng kết khi lớp chưa chốt; chỉ dựa trên điểm đã công bố.
func openTotal(p *grade.MeProvisional, failed, score string) string {
	switch {
	case p != nil && p.Failed != "":
		return fmt.Sprintf("Tính theo điểm đã công bố, tổng kết là %s (%s): không đạt. %s. Giảng viên chưa chốt.", vi(p.HP), p.Letter, failureWithScore(p.Failed, score))
	case p != nil:
		return fmt.Sprintf("Tính theo điểm đã công bố, tổng kết là %s (%s). Giảng viên chưa chốt.", vi(p.HP), p.Letter)
	case failed != "":
		return failureWithScore(failed, score) + " nên học phần không đạt. Lớp chưa chốt điểm tổng kết."
	}
	return "Lớp chưa chốt điểm tổng kết."
}

// joinParts ghép các câu; phần có danh sách đứng thành đoạn riêng.
func joinParts(parts []string) string {
	var b strings.Builder
	for i, p := range parts {
		if p == "" {
			continue
		}
		if i > 0 && b.Len() > 0 {
			if strings.Contains(p, "\n") || strings.Contains(parts[i-1], "\n") {
				b.WriteString("\n\n")
			} else {
				b.WriteString(" ")
			}
		}
		b.WriteString(p)
	}
	return b.String()
}

func lowerFirst(s string) string {
	r := []rune(s)
	if len(r) == 0 {
		return s
	}
	return strings.ToLower(string(r[:1])) + string(r[1:])
}

// calcLines: giải trình do hàm tính trả ra, giữ nguyên chữ.
func calcLines(ls []grade.MeLine) string {
	var t []string
	for _, l := range ls {
		if l.Text != "" {
			t = append(t, l.Text)
		}
	}
	if len(t) == 0 {
		return ""
	}
	return "Cách tính:\n\n- " + strings.Join(t, "\n- ")
}

// whatIfReply: kết quả tính thử của grade engine; lớp đã chốt sổ thì tool trả điểm đã chốt.
func whatIfReply(f Facts, args WhatIfArgs) (string, error) {
	if _, locked := f["status"]; locked {
		s, err := gradeReply(f, "tổng kết")
		return "Điểm đã chốt nên không tính thử được nữa. " + s, err
	}
	var w grade.WhatIfOut
	if err := decodeFacts(f, &w); err != nil {
		return "", err
	}
	letter := args.TargetLetter
	switch {
	case w.Reachable != nil && !*w.Reachable:
		prefix := "Với điểm quá trình hiện tại"
		if len(args.Assumed) > 0 {
			prefix = "Với điểm bạn giả định"
		}
		return fmt.Sprintf("%s, cuối kỳ được 10 cũng chưa tới %s.", prefix, letter), nil
	case w.MinFinalExam != nil:
		prefix := "Bạn"
		if len(args.Assumed) > 0 {
			prefix = "Với điểm bạn giả định, bạn"
		}
		return fmt.Sprintf("%s cần thi cuối kỳ ít nhất %s để được %s.", prefix, vi(*w.MinFinalExam), letter), nil
	case w.HP == "":
		return ReplyNoData("điểm"), nil
	}
	out := []string{fmt.Sprintf("Tổng kết sẽ là %s (%s).", vi(w.HP), w.Letter)}
	if w.Failed != nil {
		out = append(out, *w.Failed+".")
	}
	return joinParts(append(out, calcLines(w.Calculation))), nil
}

var (
	reAskLate        = regexp.MustCompile(`(?i)\bmuộn\b`)
	reAskLateBare    = regexp.MustCompile(`\b(?:di (?:hoc )?|den |vao |ghi (?:di )?)(?:muon|tre)\b`)
	reAskPenalty     = regexp.MustCompile(`\b(tru|cam thi|mien)\b`)
	reAskMoreAbsence = regexp.MustCompile(`\b(con (?:(?:duoc|co the) )?(nghi|vang)|con (?:may|bao nhieu) (?:lan|buoi) (?:nghi|vang)|nghi them|vang them)\b`)
	reAskMoreSpeak   = regexp.MustCompile(`\b(them|con)\b.*\b(tran|toi da)\b`)
)

func asksPenalty(s string) bool {
	return reAskPenalty.MatchString(s) || reAskMoreAbsence.MatchString(s)
}

// attDay: một buổi điểm danh đã quy ra ngày giờ VN (crm đổi múi giờ trước khi đưa vào Facts).
type attDay struct {
	No   int    `json:"session_no"`
	Date string `json:"date"`
}

// attDays: " (buổi 5 ngày 08/11/2026, ...)"; thêm "gần nhất: " khi danh sách ngắn hơn tổng số buổi; rỗng khi không có buổi nào.
func attDays(rs []attDay, total int) string {
	if len(rs) == 0 {
		return ""
	}
	ds := make([]string, len(rs))
	for i, r := range rs {
		ds[i] = fmt.Sprintf("buổi %d ngày %s", r.No, viDate(r.Date))
	}
	lead := ""
	if len(rs) < total {
		lead = "gần nhất: "
	}
	return " (" + lead + strings.Join(ds, ", ") + ")"
}

// attendanceReply: số buổi đã điểm danh của chính người hỏi; penalty ≠ nil khi câu hỏi nhắc tới việc trừ điểm.
func attendanceReply(f Facts, text string, penalty *grade.MePenalty) (string, error) {
	askLate := reAskLate.MatchString(text) || reAskLateBare.MatchString(keyText(text))
	var a struct {
		Recorded   int      `json:"recorded"`
		Present    int      `json:"present"`
		Late       int      `json:"late"`
		Excused    int      `json:"excused"`
		Absent     int      `json:"absent"`
		Recent     []attDay `json:"recent_absent"`
		RecentLate []attDay `json:"recent_late"`
	}
	if err := decodeFacts(f, &a); err != nil {
		return "", err
	}
	s := scoreText(text)
	var parts []string
	if a.Absent == 0 {
		parts = append(parts, "Bạn chưa vắng buổi nào")
	} else {
		p := fmt.Sprintf("Bạn vắng %d buổi", a.Absent) + attDays(a.Recent, a.Absent)
		parts = append(parts, p)
	}
	if a.Late > 0 {
		p := fmt.Sprintf("đi muộn %d buổi", a.Late)
		if askLate { // ngày muộn chỉ nêu khi người hỏi nhắc tới muộn; vắng và muộn đếm riêng
			p += attDays(a.RecentLate, a.Late)
		}
		parts = append(parts, p)
	} else if askLate {
		parts = append(parts, "chưa đi muộn buổi nào")
	}
	if a.Excused > 0 {
		parts = append(parts, fmt.Sprintf("nghỉ có phép %d buổi", a.Excused))
	}
	out := strings.Join(parts, ", ") + "."
	if a.Recorded > 0 {
		out += fmt.Sprintf(" Lớp đã điểm danh %d buổi.", a.Recorded)
	}
	if penalty == nil || penalty.Per == "" || !asksPenalty(s) {
		return out, nil
	}
	per, err := decimal.NewFromString(penalty.Per)
	if err != nil || !per.IsPositive() {
		return out, nil
	}
	var lead, tail string
	remaining := penalty.Free - penalty.Absent
	absences := grade.AbsencePenalty(penalty.Absent, penalty.Free, per)
	switch {
	case reAskMoreAbsence.MatchString(s):
		if remaining > 0 {
			lead = fmt.Sprintf("Bạn còn được vắng không phép %d buổi trước khi bị trừ điểm.", remaining)
			tail = fmt.Sprintf(" Lớp miễn %d buổi, bạn đã vắng %d; từ lần vắng thứ %d mỗi buổi trừ %s điểm.", penalty.Free, penalty.Absent, penalty.Free+1, vi(penalty.Per))
		} else {
			lead = "Bạn không còn buổi vắng không phép nào được miễn trừ điểm."
			tail = fmt.Sprintf(" Lớp miễn %d buổi, bạn đã vắng %d; lần vắng không phép kế tiếp bị trừ %s điểm.", penalty.Free, penalty.Absent, vi(penalty.Per))
		}
	case absences.IsPositive():
		lead = "Hiện bạn bị trừ " + viNum(absences) + " điểm do vắng không phép."
	default:
		lead = "Hiện bạn chưa bị trừ điểm do vắng không phép."
	}
	if total, err := decimal.NewFromString(penalty.Value); err == nil && !total.Equal(absences) {
		lead += " Tổng điểm trừ đang ghi là " + viNum(total) + "."
	}
	if tail == "" {
		tail = fmt.Sprintf(" Vắng không phép quá %d buổi thì mỗi buổi trừ %s điểm.", penalty.Free, vi(penalty.Per))
	}
	out += tail
	if reAskMoreAbsence.MatchString(s) || askLate {
		out += " Đi muộn được ghi riêng, không tính vào số buổi vắng."
	}
	if strings.Contains(s, "cam thi") {
		out += " Dữ liệu điểm danh không xác định bạn có bị cấm thi hay không."
	}
	return joinParts([]string{lead, out}), nil
}

// participationReply: số lần phát biểu và tổng điểm cộng đã ghi.
func participationReply(f Facts, bonus *grade.MeBonus, askMore bool, perSpeak string) (string, error) {
	var p struct {
		Speak  int    `json:"speak_count"`
		Points string `json:"points_total"`
	}
	if err := decodeFacts(f, &p); err != nil {
		return "", err
	}
	if askMore && bonus != nil && bonus.Raw != "" {
		p.Points = bonus.Raw // chỉ SPEAK + BONUS; tổng CRM còn có thể gồm điểm trừ
	}
	if p.Points == "" {
		p.Points = "0"
	}
	out := fmt.Sprintf("Bạn đã phát biểu %d lần, điểm cộng là %s.", p.Speak, vi(p.Points))
	if bonus != nil && bonus.Cap != "" {
		out += " Điểm cộng tối đa của lớp là " + vi(bonus.Cap) + "."
	}
	if !askMore {
		return out, nil
	}
	lead := "Chưa đủ thông tin để tính số lần phát biểu còn lại."
	if bonus != nil {
		cap, errCap := decimal.NewFromString(bonus.Cap)
		points, errPoints := decimal.NewFromString(bonus.Raw)
		per, errPer := decimal.NewFromString(perSpeak)
		if errCap == nil && cap.IsPositive() && errPoints == nil {
			left := cap.Sub(points)
			switch {
			case !left.IsPositive():
				lead = "Bạn đã đạt mức điểm cộng tối đa."
			case errPer == nil && per.IsPositive():
				count, rest := left.QuoRem(per, 0)
				if !rest.IsZero() {
					count = count.Add(decimal.NewFromInt(1))
				}
				lead = fmt.Sprintf("Bạn cần phát biểu thêm %s lần để đạt mức điểm cộng tối đa, nếu mỗi lần được cộng %s điểm.", count, viNum(per))
			}
		}
	}
	return lead + " " + out, nil
}

// schemeReply: công thức điểm giảng viên ĐÃ xác nhận.
func schemeReply(f Facts) (string, error) {
	var s struct {
		Components []struct {
			Name   string `json:"name"`
			Weight string `json:"weight_percent"`
		} `json:"components"`
		Bonus *struct {
			Per string `json:"per_speak"`
			Cap string `json:"cap"`
		} `json:"bonus"`
		Penalty *struct {
			Free int    `json:"free_absences"`
			Per  string `json:"per_absence"`
		} `json:"penalty"`
		Rounding *struct {
			Step string `json:"step"`
		} `json:"rounding"`
		Letters []struct {
			Min    string `json:"min"`
			Letter string `json:"letter"`
		} `json:"letter_scale"`
		Source string `json:"source"`
	}
	if err := decodeFacts(f, &s); err != nil {
		return "", err
	}
	if len(s.Components) == 0 {
		return ReplyNoFormula, nil
	}
	var ls []string
	for _, c := range s.Components {
		ls = append(ls, c.Name+": "+vi(c.Weight)+"%")
	}
	if b := s.Bonus; b != nil {
		ls = append(ls, fmt.Sprintf("Điểm cộng: mỗi lần phát biểu %s, tối đa %s", vi(b.Per), vi(b.Cap)))
	}
	if p := s.Penalty; p != nil {
		ls = append(ls, fmt.Sprintf("Điểm trừ: vắng quá %d buổi thì mỗi buổi trừ %s", p.Free, vi(p.Per)))
	}
	if s.Rounding != nil {
		ls = append(ls, "Làm tròn điểm tổng kết đến "+vi(s.Rounding.Step))
	}
	if len(s.Letters) > 0 {
		var bands []string
		for _, b := range s.Letters {
			bands = append(bands, b.Letter+" từ "+vi(b.Min))
		}
		ls = append(ls, "Điểm chữ: "+strings.Join(bands, ", "))
	}
	out := "Điểm môn này tính như sau:\n\n- " + strings.Join(ls, "\n- ")
	if s.Source != "" {
		out += "\n\nTheo " + s.Source + "."
	}
	return out, nil
}
