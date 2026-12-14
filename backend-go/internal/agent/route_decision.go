package agent

import (
	"context"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
)

// Decider là phần của cổng LLM mà CHAT_ROUTING dùng.
type Decider interface {
	Cascade(ctx context.Context, gate llm.DecideGate, req llm.DecideRequest, pol llm.Policy, fb llm.Fallback, failClosed llm.Verdict) (llm.Verdict, llm.Path)
	GateEffective(ctx context.Context, gate llm.DecideGate) bool
}

const (
	routeQID      = "duong"
	scopeQID      = "pham_vi"
	routeQuestion = "Sinh viên lớp «%s» nhắn cho trợ lý của lớp. Câu này cần tra ở đâu? Tin có thể không dấu, viết tắt, nói đời thường. Chỉ dùng Câu trước khi Câu này chưa đủ nghĩa."
	scopeQuestion = "Tin nhắn của sinh viên gửi trợ lý của lớp học phần «%s». Tin có thể không dấu, viết tắt, nói đời thường. Tài liệu của lớp: %s. Câu này có phục vụ việc học của lớp không: kiến thức của môn hoặc lĩnh vực gần môn, nội dung tài liệu, quy chế, điểm, chuyên cần, lịch, bài tập, thông tin lớp? Chỉ dùng Câu trước khi Câu này chưa đủ nghĩa."
)

var routeOptions = []llm.Option{ //nolint:gochecknoglobals // bảng bất biến
	{Key: "DIEM_HOC_PHAN", Text: "Điểm học phần của người gửi: quá trình, giữa kỳ, cuối kỳ, tổng kết, điểm chữ, qua hay trượt môn"},
	{Key: "DIEM_BAI_THI", Text: "Điểm của người gửi ở một hay nhiều bài kiểm tra, bài thi, kể cả bài kiểm tra giữa kỳ; bài nào cao, thấp"},
	{Key: "CHUYEN_CAN", Text: "Số buổi vắng, nghỉ, đi muộn, điểm danh của người gửi; người gửi có bị cấm thi vì nghỉ nhiều không"},
	{Key: "DIEM_CONG", Text: "Điểm cộng, số lần phát biểu của người gửi"},
	{Key: "LICH", Text: "Buổi học, giờ, phòng, lịch thi, hạn nộp, việc sắp tới của lớp"},
	{Key: "BAI_TAP", Text: "Bài tập được giao ở lớp này của người gửi: đã nộp chưa, được mấy điểm, nhận xét, hạn xem lại điểm"},
	{Key: "THONG_TIN", Text: "Thông tin của người gửi hoặc của lớp: họ tên, MSSV, email, mã lớp, sĩ số, tên giảng viên, tên trợ giảng"},
	{Key: "TAI_LIEU", Text: "Tìm, xin hoặc liệt kê tài liệu, slide, giáo trình, đề cương, đề mẫu của lớp"},
	{Key: "QUY_CHE", Text: "Quy định chung, không hỏi số liệu riêng của ai: cách tính điểm, bảng đổi điểm chữ, điều kiện thi, cảnh báo, nghỉ học, bảo lưu, thôi học"},
	{Key: "KIEN_THUC", Text: "Kiến thức của môn này hoặc nội dung trong tài liệu của lớp"},
	{Key: "NGUOI_KHAC", Text: "Điểm, chuyên cần hay chuyện riêng của một người khác"},
	{Key: "KHAC", Text: "Không liên quan lớp này: môn học khác, việc nhà, giải trí, tin tức, viết hộ, dịch hộ, lập trình ngoài môn"},
}

func routingIntent(label string) Intent {
	switch label {
	case "DIEM_HOC_PHAN":
		return IntentGrade
	case "DIEM_BAI_THI":
		return IntentExamScore
	case "CHUYEN_CAN":
		return IntentAttendance
	case "DIEM_CONG":
		return IntentParticipation
	case "LICH":
		return IntentUpcoming
	case "BAI_TAP":
		return IntentAssignment
	case "THONG_TIN":
		return IntentProfile
	case "TAI_LIEU":
		return IntentLibrary
	case "QUY_CHE", "KIEN_THUC", "KHAC":
		return IntentCourseQA
	case "NGUOI_KHAC":
		return IntentOtherPerson
	}
	return ""
}

func weakRoute(i Intent) bool {
	switch i {
	case IntentGrade, IntentAttendance, IntentParticipation, IntentExamSchedule, IntentUpcoming, IntentLibrary:
		return true
	}
	return false
}

func routeThreshold(intent Intent, configured float64) float64 {
	if intent == IntentOtherPerson {
		return max(0.70, configured)
	}
	return max(0.50, configured)
}

const (
	routingScopeMin = 0.25
	offTopicScope   = 0.05
)

type routing struct {
	intent Intent
	label  string
	scope  float64 // P(có liên quan lớp), không phải độ chắc chắn của câu trả lời
}

// Chỉ áp với nhãn KHAC đã qua ngưỡng tin cậy của CHAT_ROUTING.
func (r routing) offTopic() bool { return r.label == "KHAC" && r.scope < offTopicScope }

var (
	reArithmetic   = regexp.MustCompile(`\d\s*[+×÷*/=−-]\s*\d`)
	reMoney        = regexp.MustCompile(`\b(?:\d+(?:[.,]\d+)?(?:\s*(?:dong|nghin|ngan|trieu|ty|vnd|usd)|[dk])|(?:vnd|usd)\s*\d+)\b`)
	reCourseMark   = regexp.MustCompile(`\b(?:diem|giua ky|cuoi ky|qua trinh|tong ket|hoc phan|chuyen can|bang diem|bai (?:thi|kiem tra|tap))\b`)
	reGradeOutcome = regexp.MustCompile(`\b(?:duoc may|duoc bao nhieu|dat may|dat bao nhieu|cham xong|cham chua|da cham|chua cham|cao nhat|thap nhat|thi (?:do|truot))\b`)
	reGradeAmount  = regexp.MustCompile(`\b(?:may|bao nhieu)\b`)
)

func nonGradeCalculation(text, k string) bool {
	return !reCourseMark.MatchString(k) && (reArithmetic.MatchString(text) || reMoney.MatchString(k))
}

func gradeEvidence(text, k string) bool {
	if _, weighted := weightPercent(text, k); weighted {
		return true
	}
	return asksScore(k) || reCompAsk.MatchString(k) || examComparison(k) ||
		(reExamWord.MatchString(k) || reCourseMark.MatchString(k) || strings.HasPrefix(k, "bai ")) && reGradeOutcome.MatchString(k) ||
		targetComponent(k) != "" && reGradeAmount.MatchString(k) ||
		reAskTotal.MatchString(k) && strings.ContainsAny(k, "0123456789")
}

// «thi» không dấu có thể là «thì»; cần thêm dấu hỏi điểm/kết quả hoặc một tiền cảnh điểm hợp lệ.
func routingGradeRequest(in Input) bool {
	k := scoreText(in.Text)
	if nonGradeCalculation(in.Text, k) {
		return false
	}
	if gradeEvidence(in.Text, k) {
		return true
	}
	p := scoreText(in.Previous.Text)
	if in.Previous.Discard || p == "" || nonGradeCalculation(in.Previous.Text, p) || !gradeEvidence(in.Previous.Text, p) {
		return false
	}
	if followShape(in.Text) && (targetComponent(k) != "" || reExamWord.MatchString(k)) {
		return true
	}
	// «Tuần 2 ạ?» / «Vậy à?» không có câu hỏi độc lập: chỉ dùng khi tin trước hỏi điểm.
	for _, w := range foldWords(reOrdinal.ReplaceAllString(k, "")) {
		if !reFollowFill.MatchString(w) {
			return false
		}
	}
	return followShape(in.Text) || len(ordinals(k)) > 0
}

func (r routing) below(hits []rag.Hit) bool {
	cos := BestCosine(hits)
	return len(hits) == 0 || cos < 0.36 || (cos <= 0.52 && r.scope < routingScopeMin)
}

// Chỉ dùng để nhận diện tên ở đầu câu gửi Jev; không đổi luật hỏi hộ hoặc nhúng.
var reRoutingPersonalVerb = regexp.MustCompile(`\b(nop|vang|nghi|di hoc|phat bieu|lam bai)\b`)

func personalPrevious(p PreviousTurn) bool {
	return p.Personal || DetectIntent(p.Text).Personal() || privacy.IsPersonalPattern(p.Text)
}

// routeDecision gửi hai câu hỏi một lần; Cascade giữ giấy phép, kiểm cấu hình, che PII và ghi audit.
func (a *Analyzer) routeDecision(ctx context.Context, tc TrustedContext, in Input) routing {
	names, err := a.Detector.RoutingNames(ctx, tc.CourseID)
	if err != nil {
		return routing{}
	}
	check := func(text string) ([]privacy.Entity, bool) {
		k := keyText(text)
		return names.Check(text, hasPersonalKeyword(text) || rePersonalInfo.MatchString(k) || reRoutingPersonalVerb.MatchString(k))
	}
	current, unsafe := check(in.Text)
	if unsafe {
		if a.Log != nil {
			a.Log.InfoContext(ctx, "bỏ Jev vì nghi tên", "trace_id", tc.TraceID)
		}
		return routing{}
	}
	var prior []privacy.Entity
	priorOther := in.Previous.Discard
	if !priorOther && in.Previous.Text != "" && DetectIntent(in.Previous.Text) != IntentCrisis {
		prior, priorOther = check(in.Previous.Text)
	} else {
		in.Previous.Text = ""
	}
	if priorOther {
		in.Previous.Text = ""
	}
	course, docs := "này", ""
	if a.RoutingScope != nil {
		meta, cancel := context.WithTimeout(ctx, 80*time.Millisecond)
		var err error
		course, docs, err = a.RoutingScope(meta, tc)
		cancel()
		if err != nil {
			docs = ""
		}
		if course == "" {
			course = "này"
		}
	}
	// Chú giải cố định nằm ở chỉ thị; Input và tin trước giữ nguyên byte để kiểm tên và che PII đọc đúng dữ liệu gốc.
	req := llm.DecideRequest{Lane: llm.LaneInteractive, Input: "Câu này: " + in.Text, Questions: []llm.Question{
		llm.ChoiceQ{ID: routeQID, Text: fmt.Sprintf(routeQuestion, Cut(course, 160)) + shorthandGlossary, Options: routeOptions},
		llm.NoulQ{ID: scopeQID, Text: fmt.Sprintf(scopeQuestion, Cut(course, 160), Cut(docs, 500)) + shorthandGlossary},
	}}
	if in.Previous.Text != "" && !in.Previous.Discard {
		req.Previous, req.PreviousPersonal = in.Previous.Text, personalPrevious(in.Previous)
	}
	if ctx.Err() != nil {
		return routing{}
	}
	var out routing
	policy := llm.DecidePolicy(func(r llm.DecideResponse, threshold float64) (llm.Verdict, bool) {
		ch, ok := r.Choice(routeQID)
		scope, scoped := r.Noul(scopeQID)
		intent := routingIntent(ch.Choice)
		if !ok || !scoped || intent == "" {
			return llm.Verdict{}, false
		}
		if a.Log != nil {
			a.Log.InfoContext(ctx, "định tuyến chat", "label", ch.Choice, "probability", ch.Confidence, "scope_probability", scope.Noul, "trace_id", tc.TraceID)
		}
		if ch.Confidence < routeThreshold(intent, threshold) {
			return llm.Verdict{}, false
		}
		if intent == IntentExamScore && !routingGradeRequest(in) ||
			intent == IntentGrade && nonGradeCalculation(in.Text, scoreText(in.Text)) {
			return llm.Verdict{}, false
		}
		out = routing{intent: intent, label: ch.Choice, scope: scope.Noul}
		return llm.Verdict{Label: ch.Choice, Confidence: ch.Confidence}, true
	})
	_, path := a.Decider.Cascade(ctx, llm.GateRouting, req, policy, func(context.Context) (llm.Verdict, error) { return llm.Verdict{}, nil }, llm.Verdict{})
	if path != llm.PathFast {
		return routing{}
	}
	switch out.intent {
	case IntentGrade, IntentExamScore, IntentAssignment, IntentAttendance, IntentParticipation, IntentProfile:
		if slices.ContainsFunc(current, inRoster) || !priorOther && slices.ContainsFunc(prior, inRoster) {
			self, err := a.Self.Self(ctx, tc)
			if err != nil {
				return routing{}
			}
			other := func(e privacy.Entity) bool { return e.InRoster && !isSelf(self, e) }
			if slices.ContainsFunc(current, other) {
				return routing{intent: IntentOtherPerson}
			}
			priorOther = priorOther || slices.ContainsFunc(prior, other)
		}
		if priorOther {
			return routing{}
		}
	}
	return out
}

func inRoster(e privacy.Entity) bool { return e.InRoster }
