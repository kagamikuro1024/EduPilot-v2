package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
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
	reAskScore      = regexp.MustCompile(`\b(diem|may diem|nhan xet)\b`)
)

// AssignmentFact chỉ có trạng thái nộp và kết quả được công bố. Không có trạng thái chấm nháp.
type AssignmentFact struct {
	ID                 uuid.UUID
	Title              string
	DueAt, PublishedAt time.Time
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
	switch out.Class.Intent {
	case IntentGrade, IntentAttendance, IntentParticipation:
		k := scoreText(in.Text)
		if out.Class.Intent == IntentGrade && a.Dir != nil && examComparison(k) {
			out.Canned, _, err = a.publishedExamScore(ctx, tc, k, "", true)
			return out, err
		}
		if prior != "" && !reCourseEnd.MatchString(k) && !reAskWeekly.MatchString(k) && !reAskAll.MatchString(k) {
			in.Text = prior + "\n" + in.Text
		}
		return a.personal(ctx, tc, in, out)
	case IntentExamScore:
		k := scoreText(in.Text)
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
		out.Canned, err = a.scheduleReply(ctx, tc, in.Text, prior)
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

func (a *Agent) scheduleReply(ctx context.Context, tc TrustedContext, text, prior string) (string, error) {
	k := keyText(text)
	days := 14
	if reScheduleRange.MatchString(k) {
		days = UpcomingDays(text)
	} else if reScheduleRange.MatchString(keyText(prior)) {
		days = UpcomingDays(prior)
	}
	exams := reScheduleExam.MatchString(k) || !strings.Contains(k, "hoc") && reScheduleExam.MatchString(keyText(prior))
	if a.RoutedSchedule == nil {
		return ReplyNoData("lịch"), nil
	}
	f, ok, err := a.RoutedSchedule(ctx, tc, days, exams)
	if err != nil {
		return "", fmt.Errorf("agent: lịch lớp: %w", err)
	}
	if !ok {
		return "Chưa có lịch sắp tới của lớp.", nil
	}
	rows, _ := f["events"].([]map[string]any)
	if reScheduleNext.MatchString(k) {
		rows = rows[:min(1, len(rows))]
	}
	var b strings.Builder
	b.WriteString("Lịch sắp tới:\n")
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
	all, err := a.Assignments(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: bài tập: %w", err)
	}
	if len(all) == 0 {
		return "Lớp chưa có bài tập đã công bố.", nil
	}
	k := scoreText(text)
	candidates := make([]ExamScore, len(all))
	for i, r := range all {
		candidates[i].Title = r.Title
	}
	got, specific := matchExams(k, candidates, true)
	if !specific && prior != "" {
		got, specific = matchExams(scoreText(prior), candidates, true)
	}
	if specific && len(got) == 0 {
		return "Mình chưa tìm thấy bài bạn hỏi. Bạn cho mình tên bài tập nhé.", nil
	}
	if len(got) == 1 {
		for _, r := range all {
			if r.Title == got[0].Title {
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
				matched = matched || e.Title == r.Title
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
