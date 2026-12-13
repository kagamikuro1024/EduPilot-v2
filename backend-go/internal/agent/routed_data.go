package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
)

var (
	reAppealAsk     = regexp.MustCompile(`\b(phuc khao|xem lai diem|khieu nai)\b`)
	reWhereSubmit   = regexp.MustCompile(`\b(nop(?: bai(?: tap)?(?: [0-9]+)?)? (?:o dau|cho nao|the nao|nhu the nao)|cho nop)\b`)
	reUnsubmitted   = regexp.MustCompile(`\b(bai nao chua nop|bai chua nop|con bai nao|nhung bai nao chua)\b`)
	reScheduleExam  = regexp.MustCompile(`\b(thi|kiem tra)\b`)
	reScheduleNext  = regexp.MustCompile(`\b(tiep theo|sap toi nhat|buoi toi|gan nhat)\b`)
	reScheduleRange = regexp.MustCompile(`\b([0-9]+ ngay|tuan nay|tuan toi|tuan sau|hai tuan|thang nay)\b`)
	reScheduleClass = regexp.MustCompile(`\b(lich hoc|buoi hoc|buoi toi|buoi tiep theo)\b`)
	reScheduleCount = regexp.MustCompile(`\b(bao nhieu|may) buoi (hoc|nua|truoc)\b`)
	reScheduleMid   = regexp.MustCompile(`\b(giua ky|midterm)\b`)
	reScheduleEnd   = regexp.MustCompile(`\b(cuoi ky|final exam)\b`)
	reAskScore      = regexp.MustCompile(`\b(diem|may diem|nhan xet|ket qua)\b`)
	reAskSentAt     = regexp.MustCompile(`\b(nop|gui|(?:he thong|trang web) (?:da )?nhan|duoc nhan)\b.{0,50}\b(luc nao|khi nao|ngay nao|hom nao|may gio)\b|\bngay (nop|gui|nhan ban nop)\b`)
	reAskDeadline   = regexp.MustCompile(`\b(han|deadline)\b`)
	reLeadZeros     = regexp.MustCompile(`\b0+([0-9])`)
)

// zeroless đưa số thứ tự về dạng chuẩn («03» → «3») để so cả token, không so chuỗi con.
func zeroless(s string) string { return reLeadZeros.ReplaceAllString(s, "$1") }

// AssignmentFact chỉ có trạng thái nộp và kết quả được công bố. Không có trạng thái chấm nháp.
type AssignmentFact struct {
	ID                 uuid.UUID
	Title              string
	DueAt, PublishedAt time.Time
	ReceivedAt         time.Time // received_at của bản MATCHED mới nhất; chỉ có nghĩa khi Submitted
	Submitted, Graded  bool
	Score, Max         decimal.Decimal
	AppealDays         int
	Feedback           string
}

// Các nhãn dữ liệu được Jev chấp nhận đi thẳng tới dữ liệu; không kiểm phạm vi, không sinh chữ.
func (a *Agent) routedData(ctx context.Context, tc TrustedContext, in Input, out Outcome) (Outcome, error) {
	var err error
	prior := ""
	if !in.Previous.Discard && followShape(in.Text) {
		prior = in.Previous.Text // chỉ dùng trong Go để tìm tên/số bài, không trả lại provider
	}
	weighted := false
	if out.Class.Intent == IntentGrade || out.Class.Intent == IntentExamScore {
		if name := a.weightComponent(ctx, tc, in.Text); name != "" { // gọi cột bằng tỉ trọng của công thức đã xác nhận
			in.Text, weighted = in.Text+" "+name, true
		}
	}
	switch out.Class.Intent {
	case IntentGrade, IntentAttendance, IntentParticipation:
		k := scoreText(in.Text)
		if out.Class.Intent == IntentGrade && a.Dir != nil && examComparison(k) {
			out.Canned, _, err = a.publishedExamScore(ctx, tc, k, "", true)
			return out, err
		}
		if prior != "" && !reCourseEnd.MatchString(k) && !reAskWeekly.MatchString(k) && !reAskAll.MatchString(k) && targetComponent(k) == "" {
			in.Text = prior + "\n" + in.Text
		}
		return a.personal(ctx, tc, in, out)
	case IntentExamScore:
		k := scoreText(in.Text)
		if weighted || targetComponent(k) != "" { // cột điểm đi sổ điểm trước, không truy tên bài thi
			out.Class.Intent, out.Plan = IntentGrade, IntentGrade
			return a.personal(ctx, tc, in, out)
		}
		var ok bool
		out.Canned, ok, err = a.publishedExamScore(ctx, tc, k, scoreText(prior), true)
		if err == nil && !ok {
			if !reCourseEnd.MatchString(k) {
				in.Text = prior + "\n" + in.Text
			}
			out.Class.Intent, out.Plan = IntentGrade, IntentGrade
			return a.personal(ctx, tc, in, out)
		}
	case IntentAssignment:
		out.Canned, err = a.assignmentReply(ctx, tc, in.Text, prior)
	case IntentUpcoming:
		out.Canned, err = a.scheduleReply(ctx, tc, scheduleQuery(in.Text, prior))
	case IntentProfile:
		out.Canned, err = a.routingProfile(ctx, tc, in)
	case IntentLibrary:
		out, err = a.routingDocuments(ctx, tc, in, out, prior)
	}
	return out, err
}

func (a *Agent) routingProfile(ctx context.Context, tc TrustedContext, in Input) (string, error) {
	k := keyText(in.Text)
	wantSelf := rePersonalInfo.MatchString(k) || asksProfile(k)
	wantCourse := strings.Contains(k, "lop") || strings.Contains(k, "si so") || strings.Contains(k, "giang vien") || strings.Contains(k, "tro giang")
	if wantCourse && !wantSelf && asksCourse(k) {
		return a.course(ctx, tc, in)
	}
	p, err := a.Dir.Profile(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: hồ sơ: %w", err)
	}
	if wantSelf && !wantCourse {
		switch {
		case strings.Contains(k, "email"):
			return "Email của bạn: " + p.Email + ".", nil
		case strings.Contains(k, "mssv") || strings.Contains(k, "msv") || strings.Contains(k, "ma sinh vien"):
			if p.StudentCode == "" {
				return ReplyNoData("MSSV"), nil
			}
			return "MSSV của bạn: " + p.StudentCode + ".", nil
		}
	}
	c, err := a.Dir.Course(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: lớp: %w", err)
	}
	var b strings.Builder
	b.WriteString("Thông tin lớp và của bạn:\n")
	fmt.Fprintf(&b, "\n- Lớp: %s (%s), học kỳ %s", c.Name, c.Code, c.Semester)
	for _, names := range []struct {
		label  string
		people []string
	}{{"Giảng viên", c.Teachers}, {"Trợ giảng", c.TAs}} {
		if len(names.people) > 0 {
			fmt.Fprintf(&b, "\n- %s: %s", names.label, joinNames(names.people))
		}
	}
	if a.StudentCount != nil {
		n, err := a.StudentCount(ctx, tc.CourseID)
		if err != nil {
			return "", fmt.Errorf("agent: sĩ số lớp: %w", err)
		}
		fmt.Fprintf(&b, "\n- Sĩ số: %d", n)
	}
	if p.FullName != "" {
		b.WriteString("\n- Họ tên: " + p.FullName)
	}
	if p.StudentCode != "" {
		b.WriteString("\n- MSSV: " + p.StudentCode)
	}
	if p.Email != "" {
		b.WriteString("\n- Email: " + p.Email)
	}
	return b.String(), nil
}

func (a *Agent) routingDocuments(ctx context.Context, tc TrustedContext, in Input, out Outcome, prior string) (Outcome, error) {
	text := in.Text
	if prior != "" && onlyLibraryReference(text) {
		text = prior
	}
	if !listsDocuments(keyText(text)) {
		args, _ := json.Marshal(LibraryArgs{Query: libraryTopic(text)})
		res, err := a.Private.Run(ctx, "search_library", tc, args)
		if err != nil {
			return out, fmt.Errorf("agent: tìm tài liệu: %w", err)
		}
		if rows, _ := res.Facts["results"].([]map[string]any); len(rows) > 0 {
			var b strings.Builder
			b.WriteString("Tài liệu tìm được:\n")
			for _, r := range rows {
				title, _ := r["title"].(string)
				b.WriteString("\n- " + title)
			}
			out.Sources, out.Canned = res.Sources, b.String()
			if res.Block != nil {
				out.Blocks = append(out.Blocks, *res.Block)
			}
			return out, nil
		}
	}
	var err error
	out.Canned, err = a.documents(ctx, tc)
	return out, err
}

func onlyLibraryReference(text string) bool {
	for _, w := range foldWords(text) {
		if _, err := strconv.Atoi(w); err == nil || !reDocFill.MatchString(w) && !reFollowFill.MatchString(w) {
			return false
		}
	}
	return true
}

// ScheduleQuery chỉ có loại/mốc từ luật Go, không chuyển nguyên văn qua nguồn lịch.
type ScheduleQuery struct {
	Days                  int
	Kind, ExamPeriod      string
	Next, CountBeforeExam bool
}

func scheduleQuery(text, prior string) ScheduleQuery {
	k, p := scoreText(text), scoreText(prior)
	q := ScheduleQuery{Days: 14, Next: reScheduleNext.MatchString(k)}
	if reScheduleRange.MatchString(k) {
		q.Days = UpcomingDays(text)
	} else if reScheduleRange.MatchString(p) {
		q.Days = UpcomingDays(prior)
	}
	switch {
	case reScheduleExam.MatchString(k):
		q.Kind = "EXAM"
	case reScheduleClass.MatchString(k):
		q.Kind = "CLASS_SESSION"
	case reScheduleExam.MatchString(p):
		q.Kind = "EXAM"
	case reScheduleClass.MatchString(p):
		q.Kind = "CLASS_SESSION"
	}
	if q.Kind == "EXAM" {
		switch {
		case reScheduleEnd.MatchString(k):
			q.ExamPeriod = "FINAL"
		case reScheduleMid.MatchString(k):
			q.ExamPeriod = "MIDTERM"
		case !reScheduleExam.MatchString(k) && reScheduleEnd.MatchString(p):
			q.ExamPeriod = "FINAL"
		case !reScheduleExam.MatchString(k) && reScheduleMid.MatchString(p):
			q.ExamPeriod = "MIDTERM"
		}
		q.CountBeforeExam = reScheduleCount.MatchString(k)
	}
	return q
}

func (a *Agent) scheduleReply(ctx context.Context, tc TrustedContext, q ScheduleQuery) (string, error) {
	if a.RoutedSchedule == nil {
		return ReplyNoData("lịch"), nil
	}
	f, ok, err := a.RoutedSchedule(ctx, tc, q)
	if err != nil {
		return "", fmt.Errorf("agent: lịch lớp: %w", err)
	}
	if !ok {
		return "Chưa có lịch sắp tới của lớp.", nil
	}
	rows, _ := f["events"].([]map[string]any)
	var b strings.Builder
	if n, ok := f["sessions_before_exam"].(int32); ok {
		fmt.Fprintf(&b, "Còn %d buổi học trước buổi thi.\n", n)
	} else {
		b.WriteString("Lịch sắp tới:\n")
	}
	for _, r := range rows {
		title, _ := r["title"].(string)
		starts, _ := r["starts"].(string)
		fmt.Fprintf(&b, "\n- %s: %s", title, starts)
		if s, _ := r["ends"].(string); s != "" {
			b.WriteString(" → " + s)
		}
		if s, _ := r["location"].(string); s != "" {
			b.WriteString(" · " + s)
		}
	}
	return b.String(), nil
}

func (a *Agent) assignmentReply(ctx context.Context, tc TrustedContext, text, prior string) (string, error) {
	if a.Assignments == nil {
		return ReplyNoData("bài tập"), nil
	}
	k := scoreText(text)
	one := asksOneResult(k)
	p := scoreText(prior)
	var target itemTarget
	if one {
		target = scoreTarget(k, p)
	}
	if one && a.Dir != nil && target.kind == "exam" { // nêu rõ bài kiểm tra: không đọc bài tập
		if s, ok, err := a.publishedExamScore(ctx, tc, k, p, true); ok || err != nil {
			return s, err
		}
	}
	all, err := a.Assignments(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: bài tập: %w", err)
	}
	if one {
		srcs := []*scoreSource{{items: assignmentItems(a, k, all), done: true}}
		if a.Dir != nil && target.kind == "" { // nguồn kia chỉ đọc khi nguồn này không chọn được bài
			srcs = append(srcs, &scoreSource{load: func() ([]scoreItem, error) {
				exams, err := a.Dir.ExamScores(ctx, tc)
				return examItems(exams), err
			}})
		}
		if s, ok, err := pickOneScore(target, srcs...); ok || err != nil {
			return s, err
		}
	}
	if len(all) == 0 {
		return "Lớp chưa có bài tập đã công bố.", nil
	}
	candidates := make([]ExamScore, len(all))
	for i, r := range all {
		candidates[i].Title = zeroless(r.Title)
	}
	mk := zeroless(k)
	if one { // hỏi điểm một bài: một từ chung trùng tên không đủ chọn bài
		mk = digitTokens(mk)
	}
	got, specific := matchExams(mk, candidates, true)
	if !specific && prior != "" && !one {
		got, specific = matchExams(zeroless(scoreText(prior)), candidates, true)
	}
	if specific && len(got) == 0 {
		return "Mình chưa tìm thấy bài bạn hỏi. Bạn cho mình tên bài tập nhé.", nil
	}
	if len(got) == 1 {
		for _, r := range all {
			if zeroless(r.Title) == got[0].Title {
				return a.oneAssignment(k, r), nil
			}
		}
	}
	if reWhereSubmit.MatchString(k) {
		return "Vào mục Bài tập, mở bài cần nộp rồi chọn Nộp bài.", nil
	}
	if reAppealAsk.MatchString(k) && !specific {
		return "Bạn muốn xem lại điểm bài tập nào?", nil
	}
	var b strings.Builder
	if reUnsubmitted.MatchString(k) {
		b.WriteString("Bài tập chưa nộp:\n")
	} else {
		b.WriteString("Bài tập của lớp:\n")
	}
	n := 0
	for _, r := range all {
		if reUnsubmitted.MatchString(k) && r.Submitted {
			continue
		}
		if specific {
			matched := false
			for _, e := range got {
				matched = matched || e.Title == zeroless(r.Title)
			}
			if !matched {
				continue
			}
		}
		b.WriteString("\n- " + assignmentLine(r))
		n++
		if n == 10 {
			break
		}
	}
	if n == 0 {
		return "Bạn đã nộp tất cả bài tập đã công bố trong danh sách.", nil
	}
	return b.String(), nil
}

var (
	// Số thứ tự của bài: chỉ số đứng sau «tuần / số / bài / lần / đợt / quiz / kiểm tra»; điểm, phần trăm không tính.
	reOrdinal      = regexp.MustCompile(`\b(tuan|so|bai(?: tap| thi| kiem tra)?|lan|dot|quiz|bt|kiem tra|de)(?: so)? ([0-9]+)\b`)
	reAskResult    = regexp.MustCompile(`\b(diem|ket qua|nhan xet|nhieu|nhiu|may|cham|sao|the nao|ra sao)\b`)
	reKindHomework = regexp.MustCompile(`\b(bai tap|bt)\b`)
	reScoreFluff   = regexp.MustCompile(`^(hom|truoc|vua|ra|sao|cham|nhieu|nhiu|dang|ghi|moi|tung|that|an|tot|xau|kem|thap|cao|roi|nay|do|kia)$`)
	reTitleType    = regexp.MustCompile(`^(?:bai (?:tap|thi|kiem tra)|bai|kiem tra|quiz|bt|thi|de)?(?: (?:giua|cuoi) ky)?(?: (?:tuan|so|lan|dot))?(?: [0-9]+)?`)
)

type ordinal struct {
	num  string
	week bool
}

func ordinals(k string) (out []ordinal) {
	for _, m := range reOrdinal.FindAllStringSubmatch(zeroless(k), -1) {
		out = append(out, ordinal{m[2], m[1] == "tuan"})
	}
	return out
}

// asksOneResult: hỏi kết quả của một bài. Hỏi danh sách, nộp ở đâu / lúc nào, hạn, xem lại điểm thì không (giữ luồng cũ).
func asksOneResult(k string) bool {
	return reAskResult.MatchString(k) && !reAskAll.MatchString(k) && !reUnsubmitted.MatchString(k) && !reWhereSubmit.MatchString(k) &&
		!reAskSentAt.MatchString(k) && !reAskDeadline.MatchString(k) && !reAppealAsk.MatchString(k)
}

func digitTokens(k string) string {
	var d []string
	for _, w := range strings.Fields(k) {
		if _, err := strconv.Atoi(w); err == nil {
			d = append(d, w)
		}
	}
	return strings.Join(d, " ")
}

// itemTarget: bài mà câu hỏi nhắm tới. kind rỗng = câu không nêu loại bài.
type itemTarget struct {
	kind  string // "assignment" | "exam"
	ords  []ordinal
	words map[string]bool
	named bool // có từ riêng ngoài từ chung của câu hỏi điểm
}

func targetOf(k string) itemTarget {
	t := itemTarget{ords: ordinals(k), words: map[string]bool{}}
	hw, he := reKindHomework.MatchString(k), reExamWord.MatchString(k)
	switch {
	case hw && !he:
		t.kind = "assignment"
	case he && !hw:
		t.kind = "exam"
	}
	for _, w := range strings.Fields(zeroless(k)) {
		t.words[w] = true
		if _, err := strconv.Atoi(w); err != nil && !reExamCommon.MatchString(w) && !reRoutedExamCommon.MatchString(w) && !reScoreFluff.MatchString(w) {
			t.named = true
		}
	}
	return t
}

func (t itemTarget) signal() bool { return len(t.ords) > 0 || t.named }

func scoreTarget(k, prior string) itemTarget {
	t := targetOf(k)
	if prior != "" && !t.signal() {
		p := targetOf(prior)
		if t.kind == "" {
			return p
		}
		if p.kind == "" || p.kind == t.kind {
			p.kind = t.kind
			return p
		}
	}
	return t
}

// titleName: phần tên phân biệt của tiêu đề («Kiểm tra tuần 9 — Mật mã» → «mat ma»), bỏ loại bài, số tuần, số thứ tự.
func titleName(title string) []string {
	var name []string
	for _, w := range strings.Fields(reTitleType.ReplaceAllString(zeroless(keyText(title)), "")) {
		if _, err := strconv.Atoi(w); err != nil && w != "tuan" {
			name = append(name, w)
		}
	}
	return name
}

// match trả chỉ số các bài khớp: có số thì mọi số phải có trong tiêu đề (strict: số của «tuần N» phải đứng ngay sau chữ «tuần»); không có số thì phải khớp trọn tên phân biệt, tên dài nhất thắng.
func (t itemTarget) match(titles []string, strict bool) (out []int) {
	best := 0
	for i, title := range titles {
		toks := strings.Fields(zeroless(keyText(title)))
		if len(t.ords) > 0 {
			ok := true
			for _, o := range t.ords {
				if strict && o.week {
					ok = ok && weekAt(toks, o.num)
				} else {
					ok = ok && slices.Contains(toks, o.num)
				}
			}
			if ok {
				out = append(out, i)
			}
			continue
		}
		name := titleName(title)
		if len(name) == 0 || slices.ContainsFunc(name, func(w string) bool { return !t.words[w] }) {
			continue
		}
		switch {
		case len(name) > best:
			best, out = len(name), []int{i}
		case len(name) == best:
			out = append(out, i)
		}
	}
	return out
}

func weekAt(toks []string, n string) bool {
	for i := 0; i+1 < len(toks); i++ {
		if toks[i] == "tuan" && toks[i+1] == n {
			return true
		}
	}
	return false
}

type scoreItem struct {
	title string
	reply func() string
}

// scoreSource: một nguồn điểm bài; load chỉ chạy khi cần tới nguồn này.
type scoreSource struct {
	load  func() ([]scoreItem, error)
	items []scoreItem
	done  bool
}

func assignmentItems(a *Agent, k string, all []AssignmentFact) []scoreItem {
	out := make([]scoreItem, len(all))
	for i, r := range all {
		out[i] = scoreItem{r.Title, func() string { return a.oneAssignment(k, r) }}
	}
	return out
}

func examItems(all []ExamScore) []scoreItem {
	out := make([]scoreItem, len(all))
	for i, e := range all {
		out[i] = scoreItem{e.Title, func() string { return examLine(e) }}
	}
	return out
}

// pickOneScore chọn DUY NHẤT một bài theo loại + số tuần / số thứ tự hoặc nguyên tên phân biệt. Nguồn đầu quyết định nếu có bài khớp (kể cả bài chưa công bố: không sang nguồn kia);
// chỉ khi nguồn đầu không có bài khớp và câu có số hoặc từ riêng mới đọc tiếp nguồn sau. Số «tuần N» khớp đúng chữ «tuần N» được ưu tiên ở mọi nguồn trước khớp lỏng theo số.
// Nhiều bài khớp → hỏi lại. ok = false: không chọn được bài nào, người gọi giữ luồng cũ.
func pickOneScore(t itemTarget, srcs ...*scoreSource) (string, bool, error) {
	if !t.signal() {
		return "", false, nil
	}
	passes := []bool{false}
	if slices.ContainsFunc(t.ords, func(o ordinal) bool { return o.week }) {
		passes = []bool{true, false}
	}
	for _, strict := range passes {
		for _, s := range srcs {
			if !s.done {
				items, err := s.load()
				if err != nil {
					return "", false, err
				}
				s.items, s.done = items, true
			}
			titles := make([]string, len(s.items))
			for i, it := range s.items {
				titles[i] = it.title
			}
			switch idx := t.match(titles, strict); len(idx) {
			case 0:
			case 1:
				return s.items[idx[0]].reply(), true, nil
			default:
				names := make([]string, 0, 5)
				for _, i := range idx[:min(5, len(idx))] {
					names = append(names, "«"+titles[i]+"»")
				}
				return "Có nhiều bài khớp: " + strings.Join(names, ", ") + ". Bạn muốn hỏi bài nào?", true, nil
			}
		}
	}
	return "", false, nil
}

func assignmentLine(r AssignmentFact) string {
	state := "chưa nộp"
	if r.Submitted {
		state = "đã nộp"
	}
	if r.Graded {
		state += ", điểm " + viNum(r.Score) + "/" + viNum(r.Max)
	}
	return fmt.Sprintf("%s · hạn nộp %s · %s", r.Title, chatDate(r.DueAt), state)
}

func (a *Agent) oneAssignment(k string, r AssignmentFact) string {
	if reWhereSubmit.MatchString(k) {
		return fmt.Sprintf("Vào mục Bài tập, mở «%s» rồi chọn Nộp bài.", r.Title)
	}
	if reAskSentAt.MatchString(k) && !reAskDeadline.MatchString(k) {
		if !r.Submitted {
			return fmt.Sprintf("Bạn chưa nộp «%s».", r.Title)
		}
		return fmt.Sprintf("Bạn đã nộp «%s» lúc %s.", r.Title, chatDate(r.ReceivedAt))
	}
	if !r.Graded && (reAskScore.MatchString(k) || reAppealAsk.MatchString(k)) {
		return "Điểm bài này chưa được công bố."
	}
	if reAppealAsk.MatchString(k) {
		if r.AppealDays == 0 {
			return "Bài này không mở yêu cầu xem lại điểm."
		}
		deadline := r.PublishedAt.AddDate(0, 0, r.AppealDays)
		now := time.Now
		if a.Now != nil {
			now = a.Now
		}
		if !now().Before(deadline) {
			return "Yêu cầu xem lại điểm đã hết hạn ngày " + chatDate(deadline) + "."
		}
		return fmt.Sprintf("Bạn có thể yêu cầu xem lại điểm ở mục Bài tập → %s trước %s.", r.Title, chatDate(deadline))
	}
	s := assignmentLine(r) + "."
	if r.Graded && r.Feedback != "" && strings.Contains(k, "nhan xet") {
		s += "\n\nNhận xét: " + r.Feedback
	}
	return s
}

func chatDate(t time.Time) string { return t.In(ictZone).Format("15:04 02/01/2006") }
