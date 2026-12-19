package thread

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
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
	// hint: P(người dùng xin lời giải) từ câu hỏi thứ hai của CÙNG lời gọi decision (US-TH-05 AC15/24); hintOK=false khi không hỏi hoặc không có câu trả lời.
	hint   float64
	hintOK bool
}

// startAskScope hỏi phạm vi và kiểu trả lời trong cùng một decision, song song với truy xuất.
func (s *Service) startAskScope(ctx context.Context, course uuid.UUID, original, lesson string) *agent.Within[scopeResult] {
	g := s.Scope
	if g == nil || g.Decider == nil || g.Detector == nil || !g.Decider.GateEffective(ctx, llm.GateRouting) {
		return nil
	}
	tc := agent.TrustedContext{CourseID: course, Role: "STUDENT"} // kênh công khai: quyền xem tài liệu như sinh viên, không mang ID người đăng
	return agent.StartWithin(ctx, ScopeTimeout, func(c context.Context) scopeResult {
		return s.decideScope(c, tc, original, lesson)
	})
}

// decideScope là nơi DUY NHẤT của Threads gọi Cascade cho cổng phạm vi (D60; TestDecideCallersAllowlist).
func (s *Service) decideScope(ctx context.Context, tc agent.TrustedContext, original, lesson string) scopeResult {
	g := s.Scope
	req, ok := agent.ScopeRequest(ctx, g.Detector, g.Meta, tc, original)
	if !ok {
		return scopeResult{}
	}
	if lesson != original {
		req.Input = "Câu này: " + lesson
	}
	var out scopeResult
	pol := agent.ScopePolicy(&out.scope)
	req.Questions = append(req.Questions, llm.NoulQ{ID: hintQID, Text: hintQuestion})
	base := pol.(llm.DecidePolicy) // ScopePolicy luôn trả DecidePolicy
	pol = llm.DecidePolicy(func(r llm.DecideResponse, th float64) (llm.Verdict, bool) {
		if a, ok := r.Noul(hintQID); ok {
			out.hint, out.hintOK = a.Noul, true
		}
		return base(r, th)
	})
	_, path, _ := g.Decider.Cascade(ctx, llm.GateRouting, req, pol, agent.ScopeNoFallback, llm.Verdict{})
	out.ok = path == llm.PathFast
	return out
}

const (
	hintQID = "xin_loi_giai"
	// Chữ cố định trong mã: người dùng không sửa được.
	hintQuestion = "Người viết có đang xin lời giải hoặc đáp án cho một bài tập, bài kiểm tra cụ thể (ví dụ «giải giúp câu 3», «đáp án bài tập tuần 5») không? Câu hỏi khái niệm, giải thích, so sánh, xin ví dụ thì không."
	// hintFullMax: P(xin lời giải) tối đa để Jev được coi là CHẮC CHẮN «không» và trả lời đầy đủ. ponytail: một ngưỡng cố định, chỉnh theo bộ đo G9 nếu cần.
	hintFullMax = 0.2
)

// answerHint: true = trả lời kiểu gợi mở (không lời giải). Chỉ trả lời đầy đủ khi Jev kết luận được VÀ chắc chắn không phải xin lời giải;
// không chắc, cổng tắt, lỗi, quá giờ hoặc hết lượt đều gợi mở (SRS §3.3, bảng «Phương án kiểu trả lời»).
func answerHint(r scopeResult, got bool) bool {
	return !(got && r.ok && r.hintOK && r.hint <= hintFullMax)
}

// scopeSkip phân biệt thiếu tài liệu, dưới sàn và quyết định ngoài phạm vi (S24).
func (s *Service) scopeSkip(hits []rag.Hit, r scopeResult, got, semantic bool) string {
	if len(hits) == 0 {
		return SkipNoContext
	}
	if got && r.ok {
		if agent.ScopeBelow(hits, r.scope) {
			if agent.ScopeBelow(hits, 1) {
				return SkipLowScore
			}
			return SkipOutOfScope
		}
	} else if semantic && s.Sim.Below(hits) {
		return SkipLowScore
	}
	return ""
}

// SharedPipeline (đợt 3, THREAD_AI_SHARED_PIPELINE): câu AI đầu ở Threads dùng chung truy xuất (viết lại, gộp RRF, rerank theo cờ của chat),
// lưới an toàn RAG_GATE_FLOOR và chính sách nguồn 3 tầng của chat riêng (câu kiến thức chung được đăng kèm câu mở đầu). Là *agent.Agent.
type SharedPipeline interface {
	Retrieve(ctx context.Context, q rag.Query, text string) ([]rag.Hit, error)
	GateBelow(hits []rag.Hit) bool
}

// retrieve: truy xuất của chat khi bật đường chung, còn lại như cũ.
func (s *Service) retrieve(ctx context.Context, q rag.Query, lesson string) ([]rag.Hit, error) {
	if s.Shared != nil {
		return s.Shared.Retrieve(ctx, q, lesson)
	}
	q.CaseCode = agent.CaseCode(lesson)
	return s.Rag.SearchStudent(ctx, q)
}

// answerSkip: đường chung (đợt 3) bỏ bảng ngưỡng cosine 0,36 / 0,52 — giống chat sau đợt 1, không ngưỡng nào tách được câu hợp lệ với câu lạc đề.
// Chỉ bỏ qua khi không có gì liên quan (dưới lưới an toàn) hoặc bộ phân loại phạm vi chắc là lạc đề; còn lại model phán theo prompt 3 tầng (thẻ tu_choi → OUT_OF_SCOPE).
func (s *Service) answerSkip(hits []rag.Hit, r scopeResult, got, semantic bool) string {
	if s.Shared == nil || !semantic {
		return s.scopeSkip(hits, r, got, semantic)
	}
	if s.Shared.GateBelow(hits) {
		return SkipNoContext
	}
	if got && r.ok && agent.ScopeOffTopic(r.scope) {
		return SkipOutOfScope
	}
	return ""
}
