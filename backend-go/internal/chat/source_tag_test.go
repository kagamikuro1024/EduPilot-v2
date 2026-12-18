package chat_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

// TestSourceTagDrivesLabelAndTicket (đợt 1, docs/ai-review §5.1): thẻ nguồn cuối câu trả lời bị cắt khỏi luồng (kể cả khi chẻ qua nhiều token), đi ra sự kiện done
// và quyết ticket: kiến thức chung không mở ticket; từ chối câu thuộc môn thì mở; từ chối câu lạc đề thì xử lý như câu lạc đề (không nhãn chưa chắc, không ticket).
func TestSourceTagDrivesLabelAndTicket(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	general := agent.GeneralKnowledgeLead + " đạo hàm riêng lấy đạo hàm theo một biến, giữ các biến khác cố định."
	for _, tc := range []struct {
		name    string
		cos     float64
		parts   []string
		src     string
		visible string
		ticket  bool
	}{
		{"kiến thức chung", .45, []string{general, "\n\n<ng", "uon>chu", "ng</nguon>"}, "chung", general, false},
		{"từ chối câu thuộc môn", .9, []string{"Tài liệu lớp chưa nói về điều này, mình chuyển giảng viên nhé.", "\n<nguon>tu_choi</nguon>"}, "tu_choi", "Tài liệu lớp chưa nói về điều này, mình chuyển giảng viên nhé.", true},
		{"từ chối câu lạc đề", .15, []string{"Câu này không thuộc nội dung lớp. Bạn muốn hỏi gì về bài học không?", "<nguon>tu_choi</nguon>"}, "tu_choi", "Câu này không thuộc nội dung lớp. Bạn muốn hỏi gì về bài học không?", false},
	} {
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []rag.Hit{{Cosine: tc.cos, Text: "Dữ liệu thử."}},
				Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, tc.parts...)}, nil
		}
		c, mid, err := r.send(r.student, r.sess, "Câu hỏi thử "+tc.name)
		require.NoError(t, err, tc.name)
		require.Equal(t, chat.EvDone, c.last().Ev, tc.name)
		require.NotContains(t, c.text(), "nguon", tc.name)
		require.Equal(t, tc.src, c.last().D["source"], tc.name)
		require.Equal(t, tc.ticket, c.last().D["low_confidence"], tc.name)
		require.Equal(t, map[bool]int{true: 1, false: 0}[tc.ticket], r.count(`select count(*) from escalation_tickets where message_id=$1`, mid), tc.name)
		page, err := r.svc.Messages(r.t.Context(), r.student, r.sess, pageOf(10))
		require.NoError(t, err, tc.name)
		require.Equal(t, tc.visible, page.Items[0].Content, tc.name)
	}
}
