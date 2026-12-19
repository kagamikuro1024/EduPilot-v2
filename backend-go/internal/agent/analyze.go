package agent

import (
	"context"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
)

// Self là danh tính của CHÍNH người đang chat (để phân biệt nhắc chính mình với hỏi hộ người khác). Lấy theo TrustedContext, không từ thân yêu cầu.
type Self struct {
	NameKey string // họ tên không dấu, chữ thường, gộp khoảng trắng
	Code    string // student_code_snapshot, chữ thường
	Email   string // chữ thường
}

// SelfSource tra danh tính của người trong TrustedContext.
type SelfSource interface {
	Self(ctx context.Context, tc TrustedContext) (Self, error)
}

// EventSink ghi sự kiện PII (chỉ loại + số lượng, không nội dung).
type EventSink interface {
	Record(ctx context.Context, tc TrustedContext, pii, action string, channel privacy.Channel, count int) error
}

// Classification là kết quả phân loại MỘT lần cho một tin nhắn.
type Classification struct {
	Class       privacy.Result
	Intent      Intent
	Vec         []float32 // vectơ đã nhúng (nil nếu luật quyết rõ) — rag.SearchStudent dùng lại
	OtherPerson bool
	// HasPII: tin nhắn có PII (khác mẫu câu cá nhân) — bị che quanh LLM nên KHÔNG bao giờ vào cache câu trả lời.
	HasPII bool
	// Extra: ý định cá nhân còn lại của câu ghép (xem extraPersonal); rỗng với câu một ý.
	Extra   []Intent
	routing routing // khác rỗng khi đã nhận đường của Jev
	lesson  string  // chỉ có ở câu ghép sáng tác; rào riêng tư vẫn dùng toàn văn
}

// Analyzer chạy phân loại kênh (luật + embedding) và quyết intent. Chạy đúng một lần mỗi tin nhắn.
type Analyzer struct {
	Classifier *privacy.Classifier
	Detector   *privacy.Detector
	Self       SelfSource
	// Embed nhúng một câu hỏi (làn INTERACTIVE, cache ep:emb) — chỉ được gọi khi luật chưa quyết.
	Embed func(ctx context.Context, text string) ([]float32, error)
	Log   *slog.Logger
	// Decider: cổng CHAT_ROUTING (D60); nil = chỉ luật.
	Decider Decider
	// RoutingScope trả tên môn và mục lục ngắn của tài liệu sinh viên được xem.
	RoutingScope func(context.Context, TrustedContext) (course, docs string, err error)
}

var rePersonalInfo = regexp.MustCompile(`\b(thong tin ca nhan|mssv|msv|ma so sinh vien|ma sinh vien|so dien thoai|email)\b`)

// Analyze phân loại tin nhắn. Không gọi LLM sinh chữ.
func (a *Analyzer) Analyze(ctx context.Context, tc TrustedContext, text string) (Classification, error) {
	return a.analyze(ctx, tc, Input{Text: text, RoutingReady: a.RoutingEnabled(ctx, tc)}, false)
}

// analyze: followUp = câu nối tiếp của câu trước; không nhúng câu đứng riêng vì truy xuất sẽ dùng câu ghép.
func (a *Analyzer) analyze(ctx context.Context, tc TrustedContext, in Input, followUp bool) (out Classification, err error) {
	var appliedLabel string
	var usedJev bool
	if in.RoutingReady && a.Log != nil {
		start := time.Now()
		defer func() {
			a.Log.InfoContext(ctx, "chọn đường chat xong", "duration_ms", time.Since(start).Milliseconds(),
				"intent", out.Intent, "used_jev", usedJev, "applied_label", appliedLabel, "ok", err == nil, "trace_id", tc.TraceID)
		}()
	}
	text := in.Text
	intent := DetectIntent(text)
	if intent != IntentCrisis && asksOtherResults(text) {
		return Classification{Intent: IntentOtherPerson, OtherPerson: true}, nil
	}
	if intent != IntentCrisis && in.whatIf != nil {
		intent = IntentWhatIf
	}
	if intent != IntentCrisis {
		lesson := LessonPart(text)
		if lesson != "" && lesson != text {
			in.lesson = lesson
		}
	}
	var routed *Within[routing]
	var dctx context.Context
	defer func() {
		if routed != nil {
			routed.Stop()
		}
	}()
	k := keyText(text)
	// «Lớp mình» chỉ bổ nghĩa cho câu đã là QA, không đổi câu hỏi lịch thi lại thành quy chế.
	rule := intent == IntentCourseQA && (generalRule(text, k) || classPolicy(text, scoreText(text)))
	guide := (intent == IntentCourseQA || intent == IntentGrade || intent == IntentAttendance) &&
		(reResultGuide.MatchString(k) || reAttendanceGuide.MatchString(k))
	// Không để THONG_TIN biến câu hỏi cách xin quyền hoặc vế học còn lại thành tra hồ sơ.
	if intent == IntentCourseQA && (reRoleTopic.MatchString(k) || in.lesson != "" && reRoleTarget.MatchString(k)) {
		guide = true
	}
	gateOn := !guide && in.RoutingReady && (intent == IntentCourseQA || weakRoute(intent))
	if gateOn {
		dctx = routingIdentity(ctx, tc)
	}
	launch := func() {
		if !gateOn || routed != nil {
			return
		}
		// routeDecision gồm cả kiểm tra riêng tư sau Jev; nhúng có thể mất hơn 800 ms: nhãn đã gửi đúng hạn vẫn dùng.
		routed = StartWithin(dctx, 800*time.Millisecond, func(c context.Context) routing { return a.routeDecision(c, tc, in) })
	}
	var embed func(context.Context) ([]float32, error)
	if a.Embed != nil && !intent.direct() && !followUp && in.lesson == "" { // câu ghép kiểm toàn văn bằng luật; nhúng vế học sau khi qua rào
		embed = func(c context.Context) ([]float32, error) {
			// Chờ so danh tính với câu hỏi kết quả có tên người sau danh xưng.
			if !reHonorific.MatchString(text) || !hasPersonalKeyword(text) {
				launch()
			}
			return a.Embed(c, text)
		}
	}
	res, vec, err := a.Classifier.Classify(ctx, tc.CourseID, text, embed)
	if err != nil {
		return Classification{}, fmt.Errorf("agent: phân loại: %w", err)
	}
	out = Classification{Class: res, Vec: vec, Intent: intent, lesson: in.lesson}
	for _, r := range res.Reasons {
		switch r {
		case privacy.ReasonPIIMSSV, privacy.ReasonPIIEmail, privacy.ReasonPIIPhone, privacy.ReasonPIICCCD, privacy.ReasonPIIName:
			out.HasPII = true
		}
	}
	if out.Intent == IntentCrisis {
		return out, nil
	}
	// Hỏi hộ: ý định cá nhân + định danh KHÁC mình (roster ≠ mình, MSSV / email lạ — kể cả ngoài roster).
	if out.HasPII && (rule || out.Intent.Personal() || hasPersonalKeyword(text)) {
		other, err := a.otherPerson(ctx, tc, text)
		if err != nil {
			return Classification{}, err
		}
		if other {
			out.OtherPerson, out.Intent = true, IntentOtherPerson
			return out, nil
		}
	}
	if rule || out.Intent.Personal() || hasPersonalKeyword(text) || rePersonalInfo.MatchString(k) { // tên một âm tiết («bạn Nam») không có trong từ điển roster
		self, err := a.Self.Self(ctx, tc)
		if err != nil {
			return Classification{}, fmt.Errorf("agent: danh tính người hỏi: %w", err)
		}
		if namesOther(text, self) {
			out.OtherPerson, out.Intent = true, IntentOtherPerson
			return out, nil
		}
	}
	if guide {
		// Sau kiểm danh tính, trước suy đoán cá nhân và chọn tool.
		out.Intent = IntentCourseQA
		return out, nil
	}
	// Câu hỏi cá nhân mà luật intent không nhận ra: dùng mẫu / độ tương đồng → hỏi điểm của mình.
	if !rule && out.Intent == IntentCourseQA && res.Personal && res.Similarity > 0 {
		if pi := PersonalIntent(text); pi != "" {
			out.Intent = pi
		}
	}
	reading := in.reading != noReading
	if reading && out.Intent == IntentLibrary {
		out.Intent = IntentCourseQA // đọc tệp đang mở, không tìm tệp khác
	} else if in.DocumentID != nil && out.Intent == IntentCourseQA && !rule && (reFindFile.MatchString(k) || reListFiles.MatchString(k)) {
		out.Intent = IntentLibrary // «Tìm PDF tóm tắt chương 2» kể cả khi không có nhãn Jev.
	}
	content := in.DocumentID == nil && (out.Intent == IntentCourseQA || out.Intent == IntentLibrary) && asksDocumentContent(k)
	if content {
		out.Intent = IntentCourseQA
	}
	out.Extra = extraPersonal(text, out.Intent)
	launch() // không nhúng (mẫu cá nhân / câu ngắn / nối tiếp) vẫn có thể cần decision
	if routed != nil {
		got, _ := routed.Wait()
		switch {
		case got.intent == "" || ctx.Err() != nil:
			// Lỗi, quá hạn hoặc nhãn dưới ngưỡng: không thay luật hay sàn truy xuất.
		case got.intent == IntentOtherPerson:
			out.Intent, out.OtherPerson, usedJev, appliedLabel = got.intent, true, true, got.label
			out.Extra = nil
		case reading && (out.Intent.Personal() || got.intent != IntentCourseQA):
			// Giữ tool cho vế riêng tư thật. Nếu chỉ hỏi tệp, giữ nhãn QA (kể cả QUY_CHE, KHAC), không rẽ sang tool.
		case rule && (got.intent.Personal() || got.intent == IntentLibrary):
			// Giữ yêu cầu tra điều khoản, không đọc lịch, bài hay điểm cá nhân. Hỏi hộ thắng ở trên.
		case content && got.intent == IntentLibrary:
			// Không để nhãn tìm tệp thay câu hỏi về nội dung. Các nhãn khác giữ nguyên ưu tiên.
		case len(out.Extra) > 0 || out.Intent.Personal() && knowledgePart(text) != "":
			// Jev chọn một nhãn; luật đã tách hai ý thì giữ cả hai.
		default:
			out.Intent, out.routing, usedJev, appliedLabel = got.intent, got, true, got.label
			out.Extra = extraPersonal(text, out.Intent)
		}
	}
	return out, nil
}

// RoutingEnabled kiểm cùng công tắc có hiệu lực cho việc đọc lịch sử và quyết định.
func (a *Analyzer) RoutingEnabled(ctx context.Context, tc TrustedContext) bool {
	return a != nil && a.Decider != nil && a.Decider.GateEffective(routingIdentity(ctx, tc), llm.GateRouting)
}

func routingIdentity(ctx context.Context, tc TrustedContext) context.Context {
	return llm.WithIdentity(ctx, llm.Identity{UserID: &tc.UserID, CourseID: &tc.CourseID})
}

func (a *Analyzer) otherPerson(ctx context.Context, tc TrustedContext, text string) (bool, error) {
	ents, err := a.Detector.Entities(ctx, tc.CourseID, text)
	if err != nil {
		return false, fmt.Errorf("agent: thực thể: %w", err)
	}
	self, err := a.Self.Self(ctx, tc)
	if err != nil {
		return false, fmt.Errorf("agent: danh tính người hỏi: %w", err)
	}
	runes := []rune(text)
	for _, e := range ents {
		if isSelf(self, e) {
			continue
		}
		switch e.Kind {
		case privacy.KindPhone, privacy.KindCCCD:
			continue // số điện thoại / CCCD không định danh người trong lớp ở bước này; vẫn bị che quanh LLM
		case privacy.KindMSSV:
			if isSelfDeclaration(e.Start, runes) { // tự khai "MSSV của em là …": bỏ qua nếu không thuộc ai, từ chối nếu thuộc roster khác
				if !e.InRoster {
					continue
				}
			}
		}
		return true, nil
	}
	return false, nil
}

func isSelf(s Self, e privacy.Entity) bool {
	switch e.Kind {
	case privacy.KindName:
		return s.NameKey != "" && e.Key == s.NameKey
	case privacy.KindMSSV:
		return s.Code != "" && e.Key == s.Code
	case privacy.KindEmail:
		return s.Email != "" && e.Key == s.Email
	}
	return false
}

// NewSelf chuẩn hoá danh tính tra được từ DB.
func NewSelf(name, code, mail string) Self {
	return Self{NameKey: strings.Join(strings.Fields(auth.Fold(name)), " "), Code: strings.ToLower(strings.TrimSpace(code)), Email: strings.ToLower(strings.TrimSpace(mail))}
}
