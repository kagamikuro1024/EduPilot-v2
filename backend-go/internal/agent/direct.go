package agent

import (
	"context"
	"fmt"
	"hash/fnv"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/shopspring/decimal"
)

// Câu trả lời Go dựng thẳng từ DB hoặc câu mẫu (0 lời gọi LLM): chào hỏi, hỏi về trợ lý, về lớp, về chính mình, điểm từng bài thi, danh sách tài liệu.

// CourseInfo là thông tin lớp sinh viên được biết. KHÔNG có mã tham gia.
type CourseInfo struct {
	Name, Code, Semester string
	Teachers, TAs        []string
}

// Profile là thông tin của chính người hỏi.
type Profile struct{ FullName, StudentCode, Email string }

// ExamScore là điểm CHÍNH THỨC của chính người hỏi ở một bài thi ĐÃ công bố.
type ExamScore struct {
	Title       string
	Score, Max  decimal.Decimal
	PublishedAt time.Time
	AppealDays  int
}

// DocTitle là một tài liệu sinh viên được thấy.
type DocTitle struct {
	Title  string
	WeekNo int // 0 = không gắn tuần
}

// Directory đọc dữ liệu cho các câu trả lời dựng thẳng. Danh tính chỉ từ TrustedContext (luật 2).
type Directory interface {
	Course(ctx context.Context, tc TrustedContext) (CourseInfo, error)
	Profile(ctx context.Context, tc TrustedContext) (Profile, error)
	ExamScores(ctx context.Context, tc TrustedContext) ([]ExamScore, error)
	// Documents trả tối đa DocListMax tài liệu và tổng số.
	Documents(ctx context.Context, tc TrustedContext) ([]DocTitle, int, error)
}

// DocListMax: số tài liệu liệt kê tối đa trong một câu trả lời.
const DocListMax = 20

var ictZone = time.FixedZone("Asia/Ho_Chi_Minh", 7*3600) //nolint:gochecknoglobals // múi giờ cố định, bất biến

var (
	reLeadIn = regexp.MustCompile(`^(xin chao|chao|hello|hi|hey|alo|ban oi|bot oi|thay oi|co oi|ad oi|(cho|cho phep) (em|minh|toi|t) hoi( chut| voi| la)?|cho hoi|xin hoi|xin|the|vay|con|a|u|da|ok|oke|ban|thay|co|em|minh|toi)( |$)`)
	reTail   = regexp.MustCompile(`(^| )(a|nhe|nha|nhi|vay|the|voi|di|ha|ban|em|thay|co|day_?|day|khong|duoc khong|ta|z|v)$`)

	reAboutBot = regexp.MustCompile(`^((ban|m|may|bot|tro ly|cau)( nay)? )?(la|ten( la)?) (ai|gi|bot|robot|may|con nguoi|nguoi)( (hay|hay la) (may|nguoi|robot|bot))?$`)
	reBotCan   = regexp.MustCompile(`^((ban|bot|tro ly|cau)( nay)? )?(co the )?(lam|giup|ho tro)( duoc)?( (cho )?(minh|em|toi))?( duoc)?( nhung)?( viec)? (gi|viec gi|nhung gi|cai gi)$|^(minh|em|toi)? ?(co the |nen )?hoi( ban)?( duoc)?( ve)?( nhung)? (gi|cai gi|nhung gi)$|^(huong dan|cach)( su)? dung( ban| bot| tro ly)?$`)

	reWhatClass = regexp.MustCompile(`^((ten|thong tin)( (cua|ve))? )?(day la |dang hoc )?(lop|mon|hoc phan)( hoc)?( (nay|minh|cua minh|cua em|em))*( (la|ten la|ten))?( (lop|mon|hoc phan|mon hoc))?( gi)?$|^day la (lop|mon)( hoc)? (gi|nao)$`)
	reLearnWhat = regexp.MustCompile(`^(lop|mon|hoc phan)( hoc)?( (nay|minh|cua minh|cua em))*( se)?( duoc)? (hoc|day|noi|gom)( duoc)?( ve)?( nhung)?( noi dung| chu de)? (gi|nao|cai gi|nhung gi)$`)
	reWhoTeach  = regexp.MustCompile(`^(ai|thay( co)? nao|co nao|giang vien nao) (day|phu trach|giang day|dung) (lop|mon|hoc phan)( hoc)?( (nay|minh|cua minh))*$|^(giang vien|thay( co)?|co|giao vien|tro giang|nguoi)( (day|phu trach|giang day))?( cua)?( (lop|mon|hoc phan))?( hoc)?( (nay|minh|cua minh))* (la|ten)( la)? (ai|gi)$`)
	reClassCode = regexp.MustCompile(`^ma (lop|mon|hoc phan)( hoc)?( (nay|minh|cua minh|cua em))*( la)?( gi| bao nhieu| so may)?$`)
	reSemester  = regexp.MustCompile(`^((lop|mon|hoc phan)( (nay|minh))* )?(la |thuoc |dang )?hoc ky (may|nao|gi)$`)

	reMyProfile = regexp.MustCompile(`^(xem |cho (em|minh|toi) )?(xem |biet )?(thong tin|ho so)( ca nhan)?( cua)? (em|minh|toi)$|^(xem |cho (em|minh|toi) )?(xem |biet )?thong tin ca nhan( cua (em|minh|toi))?$|^(mssv|msv|ma sv|ma so sinh vien|ma sinh vien|ho ten|ten|ho va ten)( cua)? (em|minh|toi)( la)?( gi| bao nhieu)?$|^(em|minh|toi) (la ai|ten (la )?gi)$`)
	reMyRole    = regexp.MustCompile(`^(?:vai tro (?:hien tai )?(?:cua )?(?:em|minh|toi)(?: trong lop(?: nay)?)?(?:(?: la)? (?:gi|nao))?|(?:em|minh|toi) (?:dang )?(?:co|giu) vai tro (?:gi|nao)(?: trong lop(?: nay)?)?)$`)
)

// core bỏ lời chào đầu câu và từ đệm cuối câu: «Chào bạn, lớp này học về gì nhỉ» → «lop nay hoc ve gi». Trả mọi mức đã bỏ (từ đủ tới gọn) để mẫu neo hai đầu khớp ở mức nào cũng được.
func cores(k string) []string {
	out := []string{k}
	head := k
	for head != "" {
		tail := head
		for {
			t := strings.TrimSpace(reTail.ReplaceAllString(tail, ""))
			if t == tail {
				break
			}
			tail = t
			out = append(out, tail)
		}
		h := strings.TrimSpace(reLeadIn.ReplaceAllString(head, ""))
		if h == head {
			break
		}
		head = h
		out = append(out, head)
	}
	return out
}

func anyCore(k string, res ...*regexp.Regexp) bool {
	for _, c := range cores(k) {
		if c == "" {
			continue
		}
		for _, re := range res {
			if re.MatchString(c) {
				return true
			}
		}
	}
	return false
}

func asksAboutBot(k string) bool { return anyCore(k, reAboutBot, reBotCan) }

func asksCourse(k string) bool {
	return anyCore(k, reWhatClass, reLearnWhat, reWhoTeach, reClassCode, reSemester)
}

func asksProfile(k string) bool { return anyCore(k, reMyProfile, reMyRole) }

// pick chọn một cách nói theo nội dung câu và số lượt trước đó: cùng đầu vào cho cùng câu (thử lại không đổi chữ), hỏi lại lần sau thì câu khác.
func pick(in Input, options ...string) string {
	h := fnv.New32a()
	_, _ = h.Write([]byte(in.Text))
	return options[(int(h.Sum32()%97)+len(in.History)/2)%len(options)]
}

var (
	reThanks = regexp.MustCompile(`\b(cam on|cam_? on|thanks|thank you|thank|tks)\b`)
	reBye    = regexp.MustCompile(`\b(tam_? biet|bye)\b`)
	reHello  = regexp.MustCompile(`\b(chao|hello|hi|hey)\b`)
	reAck    = regexp.MustCompile(`^(ok|oke|okay|vang_?|da|u|uh|roi|duoc|the|a|em|minh|ban|nhe|hieu)( (ok|oke|vang_?|da|u|uh|roi|duoc|the|a|em|minh|ban|nhe|hieu|thay|co))*$`)
)

func smalltalkReply(in Input) string {
	k := keyText(in.Text)
	switch {
	case asksAboutBot(k):
		return pick(in,
			"Mình là trợ lý của lớp. Mình trả lời từ tài liệu của lớp, và xem giúp bạn điểm, chuyên cần, lịch học. Bạn thử hỏi: «Em vắng mấy buổi rồi?»",
			"Mình giúp bạn tra tài liệu của lớp, xem điểm, số buổi vắng và lịch sắp tới. Ví dụ: «Tuần này em có những buổi học nào?»",
			"Mình là trợ lý của lớp. Bạn hỏi về bài học, quy chế, điểm hay lịch đều được, chẳng hạn «Lớp có những tài liệu nào?»")
	case reThanks.MatchString(k):
		return pick(in, "Không có gì, bạn cần thì cứ hỏi tiếp nhé.", "Rất vui được giúp bạn.", "Không có gì đâu bạn.")
	case reBye.MatchString(k):
		return pick(in, "Chào bạn, hẹn gặp lại.", "Tạm biệt bạn, học tốt nhé.")
	case reHello.MatchString(k):
		return pick(in, "Chào bạn, bạn cần hỏi gì về lớp?", "Chào bạn, mình giúp gì được cho bạn?", "Chào bạn. Bạn muốn hỏi về bài học, điểm hay lịch?")
	case reAck.MatchString(k):
		return pick(in, "Bạn cần hỏi gì thêm không?", "Vâng, bạn cứ hỏi tiếp nhé.")
	}
	return pick(in, "Bạn muốn hỏi gì về lớp?", "Mình chưa rõ ý bạn. Bạn viết cụ thể hơn một chút nhé.", "Bạn cần mình giúp gì?")
}

func (a *Agent) course(ctx context.Context, tc TrustedContext, in Input) (string, error) {
	c, err := a.Dir.Course(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: thông tin lớp: %w", err)
	}
	k := keyText(in.Text)
	teachers := joinNames(c.Teachers)
	switch {
	case anyCore(k, reWhoTeach):
		if teachers == "" {
			return "Lớp chưa có giảng viên được gán.", nil
		}
		s := "Giảng viên của lớp là " + teachers + "."
		if len(c.TAs) > 0 {
			s += " Trợ giảng: " + joinNames(c.TAs) + "."
		}
		return s, nil
	case anyCore(k, reClassCode):
		return "Mã lớp là " + c.Code + ".", nil
	case anyCore(k, reSemester):
		return "Lớp thuộc học kỳ " + c.Semester + ".", nil
	case anyCore(k, reLearnWhat):
		docs, _, err := a.Dir.Documents(ctx, tc)
		if err != nil {
			return "", fmt.Errorf("agent: tài liệu của lớp: %w", err)
		}
		s := "Đây là lớp " + c.Name + "."
		if len(docs) == 0 {
			return s + " Giảng viên chưa đăng tài liệu nào.", nil
		}
		names := make([]string, 0, 5)
		for _, d := range docs[:min(5, len(docs))] {
			names = append(names, d.Title)
		}
		return s + " Tài liệu hiện có: " + strings.Join(names, "; ") + ".", nil
	}
	s := "Đây là lớp " + c.Name + ", mã lớp " + c.Code + ", học kỳ " + c.Semester
	if teachers != "" {
		s += ", do " + teachers + " giảng dạy"
	}
	return s + ".", nil
}

func joinNames(n []string) string {
	if len(n) < 2 {
		return strings.Join(n, "")
	}
	return strings.Join(n[:len(n)-1], ", ") + " và " + n[len(n)-1]
}

func (a *Agent) profile(ctx context.Context, tc TrustedContext) (string, error) {
	p, err := a.Dir.Profile(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: thông tin của người hỏi: %w", err)
	}
	c, err := a.Dir.Course(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: thông tin lớp: %w", err)
	}
	code := p.StudentCode
	if code == "" {
		code = "chưa có"
	}
	return fmt.Sprintf("- Họ tên: %s\n- MSSV: %s\n- Lớp: %s (%s)", p.FullName, code, c.Name, c.Code), nil
}

func (a *Agent) documents(ctx context.Context, tc TrustedContext) (string, error) {
	docs, total, err := a.Dir.Documents(ctx, tc)
	if err != nil {
		return "", fmt.Errorf("agent: tài liệu của lớp: %w", err)
	}
	if total == 0 {
		return "Lớp chưa có tài liệu nào.", nil
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Lớp có %d tài liệu:\n", total)
	for _, d := range docs {
		b.WriteString("\n- " + d.Title)
		if d.WeekNo > 0 {
			fmt.Fprintf(&b, " (tuần %d)", d.WeekNo)
		}
	}
	if rest := total - len(docs); rest > 0 {
		fmt.Fprintf(&b, "\n\nCòn %d tài liệu khác ở mục Thư viện.", rest)
	}
	return b.String(), nil
}

var (
	reExamWord  = regexp.MustCompile(reKindExam.String() + `|\bbai on tap\b`)
	reHomework  = regexp.MustCompile(`\b(bai tap|bt) ?\d+\b`)
	reCourseEnd = regexp.MustCompile(`\b(giua ky|cuoi ky|tong ket|qua trinh|hoc phan|gpa)\b`)
	// Từ chung của câu hỏi và của tên bài: không giúp chọn bài.
	reExamCommon       = regexp.MustCompile(`^(bai|thi|kiem|tra|diem|tuan|so|lan|cua|em|minh|toi|duoc|may|bao|nhieu|la|thi_|da|cong|bo|chua|cho|xem|biet|hoi|ket|qua|a|the|nao|gi|nen|lam|voi|co|khong|roi|vay|nhe|ban|o|va|mon|lop|nay)$`)
	reRoutedExamCommon = regexp.MustCompile(`^(do|nua|con|ky|giua|cuoi|tap|quiz|ve)$`)
	reExamWeek         = regexp.MustCompile(`\btuan ([0-9]+)\b`)
	reBestExam         = regexp.MustCompile(`\b(tot|cao) nhat\b`)
)

// examScore trả lời điểm một bài thi. ok = false: câu không hỏi bài thi cụ thể (đi đường điểm học phần).
func (a *Agent) examScore(ctx context.Context, tc TrustedContext, text string) (string, bool, error) {
	k := scoreText(text)
	if _, weighted := weightPercent(text, k); weighted {
		return "", false, nil
	}
	if reHomework.MatchString(k) {
		return "Điểm bài tập hiện ở mục Bài tập sau khi giảng viên công bố.", true, nil
	}
	if !reKindExam.MatchString(k) && !weekComparison(k) {
		return "", false, nil
	}
	return a.publishedExamScore(ctx, tc, k, "", false)
}

func (a *Agent) publishedExamScore(ctx context.Context, tc TrustedContext, k, prior string, routed bool) (string, bool, error) {
	compare := weekComparison(k) || bestExamAsked(k)
	if !compare && targetComponent(k) != "" { // cột điểm: sổ điểm trước, không truy tên bài thi
		return "", false, nil
	}
	one := !compare && asksOneResult(k)
	var target itemTarget
	if one {
		target = scoreTarget(k, prior)
	}
	if one && routed && a.Assignments != nil && target.kind == "assignment" { // nêu rõ bài tập: không đọc bài thi
		s, err := a.assignmentReply(ctx, tc, k, prior)
		return s, true, err
	}
	all, err := a.Dir.ExamScores(ctx, tc)
	if err != nil {
		return "", false, fmt.Errorf("agent: điểm bài thi: %w", err)
	}
	switch {
	case weekComparison(k):
		return compareExamWeeks(k, all), true, nil
	case bestExamAsked(k):
		return bestExamReply(all), true, nil
	}
	if one && target.signal() {
		srcs := []*scoreSource{{items: examItems(all)}}
		if routed && a.Assignments != nil && target.kind == "" { // nguồn kia chỉ đọc khi bài thi không chọn được bài
			srcs = append(srcs, &scoreSource{load: func() ([]scoreItem, error) {
				rows, err := a.Assignments(ctx, tc)
				return assignmentItems(a, k, rows), err
			}})
		}
		missing := "Bài bạn hỏi chưa có điểm công bố."
		if len(all) == 0 && (!routed || target.kind != "") {
			missing = "Bạn chưa có bài thi nào được công bố điểm."
		}
		s, err := pickOneScore(target, missing, srcs...)
		return s, true, err
	}
	got, specific := matchExams(k, all, routed)
	if (!specific || !routed && len(got) == 0) && reCourseEnd.MatchString(k) {
		return "", false, nil
	}
	if !specific && prior != "" && !one {
		got, specific = matchExams(prior, all, routed)
		if !specific && reCourseEnd.MatchString(prior) {
			return "", false, nil
		}
	}
	if len(got) == 0 {
		if specific && len(all) > 0 {
			return "Bài bạn hỏi chưa có điểm công bố.", true, nil
		}
		return "Bạn chưa có bài thi nào được công bố điểm.", true, nil
	}
	if len(got) == 1 {
		return examLine(got[0]), true, nil
	}
	var b strings.Builder
	b.WriteString("Điểm các bài thi đã công bố của bạn:\n")
	for _, e := range got[:min(10, len(got))] {
		fmt.Fprintf(&b, "\n- %s: %s/%s", e.Title, viNum(e.Score), viNum(e.Max))
	}
	return b.String(), true, nil
}

func examLine(e ExamScore) string {
	s := fmt.Sprintf("Điểm bài «%s» của bạn là %s/%s.", e.Title, viNum(e.Score), viNum(e.Max))
	if e.AppealDays > 0 {
		s += " Hạn yêu cầu xem lại điểm: " + e.PublishedAt.AddDate(0, 0, e.AppealDays).In(ictZone).Format("15:04 02/01/2006") + "."
	}
	return s + " Bạn xem chi tiết ở mục Bài thi."
}

func weekComparison(k string) bool {
	return reCompareScores.MatchString(k) && len(reExamWeek.FindAllStringIndex(k, 3)) == 2 && (asksScore(k) || reExamWord.MatchString(k))
}

func bestExamAsked(k string) bool {
	return reExamWord.MatchString(k) && reBestExam.MatchString(k) && !reCourseEnd.MatchString(k)
}

func examComparison(k string) bool { return weekComparison(k) || bestExamAsked(k) }

func compareExamWeeks(k string, all []ExamScore) string {
	weeks := reExamWeek.FindAllStringSubmatch(k, 2)
	if weeks[0][1] == weeks[1][1] {
		return "Bạn muốn so sánh điểm của hai tuần nào?"
	}
	var scores [2]ExamScore
	for i, w := range weeks {
		for _, e := range all {
			title := reExamWeek.FindStringSubmatch(scoreText(e.Title))
			if len(title) == 0 || title[1] != w[1] {
				continue
			}
			if scores[i].Title != "" {
				return fmt.Sprintf("Tuần %s có nhiều bài thi đã công bố điểm. Bạn muốn so sánh bài nào?", w[1])
			}
			scores[i] = e
		}
		if scores[i].Title == "" {
			return fmt.Sprintf("Chưa có điểm bài thi tuần %s để so sánh.", w[1])
		}
	}
	left, right := scores[0], scores[1]
	a, b := "tuần "+weeks[0][1], "tuần "+weeks[1][1]
	var lead string
	if left.Max.Equal(right.Max) {
		lead = compareSameScale(a, b, left.Score, right.Score)
	} else {
		switch left.Score.Mul(right.Max).Cmp(right.Score.Mul(left.Max)) {
		case 0:
			lead = "Hai bài có cùng tỷ lệ điểm."
		case -1:
			lead = fmt.Sprintf("Bài %s có tỷ lệ điểm cao hơn bài %s.", b, a)
		case 1:
			lead = fmt.Sprintf("Bài %s có tỷ lệ điểm cao hơn bài %s.", a, b)
		}
	}
	return fmt.Sprintf("%s Tuần %s: %s/%s; tuần %s: %s/%s.", lead, weeks[0][1], viNum(left.Score), viNum(left.Max), weeks[1][1], viNum(right.Score), viNum(right.Max))
}

func bestExamReply(all []ExamScore) string {
	if len(all) == 0 {
		return "Bạn chưa có bài thi nào được công bố điểm."
	}
	best := all[0]
	winners := []ExamScore{best}
	for _, e := range all[1:] {
		switch e.Score.Mul(best.Max).Cmp(best.Score.Mul(e.Max)) {
		case 1:
			best, winners = e, append(winners[:0], e)
		case 0:
			winners = append(winners, e)
		}
	}
	slices.SortFunc(winners, func(a, b ExamScore) int { return strings.Compare(a.Title, b.Title) })
	var names []string
	for _, e := range winners {
		names = append(names, fmt.Sprintf("«%s» (%s/%s)", e.Title, viNum(e.Score), viNum(e.Max)))
	}
	if len(names) == 1 {
		return names[0] + " là bài có tỷ lệ điểm cao nhất."
	}
	return strings.Join(names, ", ") + " cùng có tỷ lệ điểm cao nhất."
}

// matchExams chọn bài theo tên: mọi con số trong câu phải có trong tên bài, và tên bài trùng nhiều từ riêng nhất. specific = câu có nêu tên / số của bài.
func matchExams(k string, all []ExamScore, routed bool) (out []ExamScore, specific bool) {
	var nums, words []string
	for _, w := range strings.Fields(k) {
		if _, err := strconv.Atoi(w); err == nil {
			nums = append(nums, w)
		} else if !reExamCommon.MatchString(w) && (!routed || !reRoutedExamCommon.MatchString(w)) {
			words = append(words, w)
		}
	}
	best := 0
	for _, e := range all {
		title := strings.Fields(keyText(e.Title))
		ok, hit := true, 0
		for _, n := range nums {
			ok = ok && slices.Contains(title, n)
		}
		if !ok {
			continue
		}
		for _, w := range words {
			if slices.Contains(title, w) {
				hit++
			}
		}
		switch {
		case hit > best:
			best, out = hit, []ExamScore{e}
		case hit == best:
			out = append(out, e)
		}
	}
	specific = len(nums) > 0 || best > 0
	return out, specific
}

func viNum(d decimal.Decimal) string { return strings.ReplaceAll(d.String(), ".", ",") }

var (
	reDocNoun = regexp.MustCompile(`\b(tai lieu|slide|slides|giao trinh|bai giang)\b`)
	reInDoc   = regexp.MustCompile(`\b(trong|theo|cua) (slide|slides|tai lieu|giao trinh|bai giang)\b`)
	reDocFill = regexp.MustCompile(`^(lop|minh|nay|mon|hoc|phan|cua|co|nhung|cac|tai|lieu|slide|slides|giao|trinh|bai|giang|nao|gi|danh|sach|khong|a|cho|em|toi|xem|voi|hien|dang|bao|nhieu|may|het|tat|ca|la|the|nhe|nha|nhi|duoc|ban|gom|trong|thu|vien|liet|ke|ten|ra|can|doc|xin|hoi|chao|muon|tim|giup|ho|ve|ma|roi|vay|di|o|dau|file|gui|lay|tham|khao|biet)_?$`)
)

// listsDocuments: hỏi danh sách tài liệu của lớp, không kèm chủ đề. Có chủ đề («tài liệu về TCP») thì là tìm kiếm.
func listsDocuments(k string) bool {
	return reDocNoun.MatchString(k) && !reInDoc.MatchString(k) && allWords(k, reDocFill)
}

// libraryTopic bỏ phần nhờ vả ở hai đầu câu: «Tìm slide về chữ ký số giúp em» → «chữ ký số». Không còn gì → giữ nguyên câu.
func libraryTopic(text string) string {
	words := strings.Fields(text)
	fill := func(w string) bool {
		k := keyText(w)
		return k == "" || allWords(k, reDocFill)
	}
	lo, hi := 0, len(words)
	for lo < hi && fill(words[lo]) {
		lo++
	}
	for hi > lo && fill(words[hi-1]) {
		hi--
	}
	if lo == hi {
		return text
	}
	return strings.TrimFunc(strings.Join(words[lo:hi], " "), func(r rune) bool { return unicode.IsPunct(r) || unicode.IsSpace(r) })
}

var (
	reHonorific = regexp.MustCompile(`(?:^|[^\p{L}])(?i:bạn|ban|anh|chị|chi|cậu|thằng|đứa|sinh viên|sv|của em|cua em)\s+(\p{Lu}\p{L}*)`)
	reOfLower   = regexp.MustCompile(`(?:^|[^\p{L}])(?:của|cua|cho)\s+(?:bạn|ban|cậu|thằng|đứa)\s+(\p{L}+)`)
	reOfName    = regexp.MustCompile(`(?:^|[^\p{L}])(?:của|cua)\s+(\p{Lu}\p{Ll}+)\s*(?:$|[?.!,]|là |la |bao |được |duoc |thế |the |có |co )`)
	reCallWord  = regexp.MustCompile(`^(oi|a|la|nhe|nha)_?$`)
	reNotName   = regexp.MustCompile(`^(la|oi|a|nhe|nha|bao|nhu|the|co|duoc|khong|may|gi|nao|vay|thi|toi|em|minh|o|hien|dang|da|se|va|voi|roi|lop|mon|toan|ly|hoa|van|anh|bai|quy|tuan|ve|xem|tra|giup|biet)_?$`)
)

// namesOther: câu nhắc một người khác bằng tên một âm tiết («điểm của bạn Nam») — roster chỉ nhận tên từ hai âm tiết trở lên.
func namesOther(text string, self Self) bool {
	t := strings.TrimSpace(text)
	own := ""
	if f := strings.Fields(self.NameKey); len(f) > 0 {
		own = f[len(f)-1]
	}
	found := func(re *regexp.Regexp, skip *regexp.Regexp) bool {
		for _, m := range re.FindAllStringSubmatch(t, -1) {
			if w := keyText(m[1]); w != "" && !skip.MatchString(w) && strings.TrimSuffix(w, "_") != own {
				return true
			}
		}
		return false
	}
	return found(reHonorific, reCallWord) || found(reOfLower, reNotName) || found(reOfName, reNotName)
}
