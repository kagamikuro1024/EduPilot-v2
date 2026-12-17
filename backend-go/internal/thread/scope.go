package thread

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
)

// ScopeTimeout là hạn của lời gọi pham_vi tính từ lúc phóng, gồm cả đọc mục lục lớp và kiểm tên chưa che (SRS-DOT-0 §2.5).
const ScopeTimeout = 800 * time.Millisecond

// ScopeGate là cổng phạm vi cho câu AI đầu: cùng câu pham_vi và bảng ngưỡng với chat (agent.ScopeRequest / agent.ScopeBelow), cổng CHAT_ROUTING.
// Service.Scope nil = tắt hẳn: 0 lời gọi decision, giữ luật và sàn cũ.
type ScopeGate struct {
	Decider  agent.Decider
	Detector *privacy.Detector
	// Meta: tên môn + mục lục tài liệu sinh viên được xem (library.Service.RoutingScope).
	Meta func(context.Context, agent.TrustedContext) (course, docs string, err error)
}

type scopeResult struct {
	scope float64
	ok    bool // false: không dùng được (nghi tên, lỗi, quá giờ, phân vân, hết lượt) → đường cũ
}

// startScope phóng MỘT câu pham_vi chạy song song với nhúng / truy xuất; nil khi không có cổng hoặc cổng tắt cho lớp (không gọi gì).
// Lượt giao lại (việc lỗi tạm) phóng lại: trần là một decision mỗi lần chạy Answer, tối đa maxAnswerTries lần.
func (s *Service) startScope(ctx context.Context, course uuid.UUID, original, lesson string) *agent.Within[scopeResult] {
	g := s.Scope
	if g == nil || g.Decider == nil || g.Detector == nil || !g.Decider.GateEffective(ctx, llm.GateRouting) {
		return nil
	}
	tc := agent.TrustedContext{CourseID: course, Role: "STUDENT"} // kênh công khai: quyền xem tài liệu như sinh viên, không mang ID người đăng
	return agent.StartWithin(ctx, ScopeTimeout, func(c context.Context) scopeResult {
		scope, ok := s.decideScope(c, tc, original, lesson)
		return scopeResult{scope, ok}
	})
}

// decideScope là nơi DUY NHẤT của Threads gọi Cascade cho cổng phạm vi (D60; TestDecideCallersAllowlist).
func (s *Service) decideScope(ctx context.Context, tc agent.TrustedContext, original, lesson string) (float64, bool) {
	g := s.Scope
	req, ok := agent.ScopeRequest(ctx, g.Detector, g.Meta, tc, original)
	if !ok {
		return 0, false
	}
	if lesson != original {
		req.Input = "Câu này: " + lesson
	}
	var scope float64
	_, path, _ := g.Decider.Cascade(ctx, llm.GateRouting, req, agent.ScopePolicy(&scope), agent.ScopeNoFallback, llm.Verdict{})
	return scope, path == llm.PathFast
}

// scopeOutcome chờ kết quả tới hết hạn của lần phóng; kết quả đã đến đúng hạn thì dùng dù nhúng chậm. nil = không có cổng.
func scopeOutcome(w *agent.Within[scopeResult]) (float64, bool) {
	if w == nil {
		return 0, false
	}
	r, ok := w.Wait()
	return r.scope, ok && r.ok
}
