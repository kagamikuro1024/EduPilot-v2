package chat_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

func TestPermissionNeedsEvidenceBeforeStreaming(t *testing.T) {
	const valid = "Sinh viên được miễn điểm danh nếu có xác nhận."
	for _, rule := range []string{"Chuyên cần chiếm 10%.", "Sinh viên được miễn điểm danh?", "Sinh viên được miễn điểm danh buổi cuối.", valid} {
		r := newRig(t)
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			return agent.Outcome{Plan: agent.IntentCourseQA, Policy: true, Hits: []rag.Hit{hit("Quy chế", rule)},
				Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, "[1]", ":1\n<nguon>tai_lieu</nguon>")}, nil
		}
		c, mid, err := r.send(r.student, r.sess, "Em có được miễn điểm danh không?")
		require.NoError(t, err)
		want := agent.ReplyNoContext
		if rule == valid {
			want = "«" + rule + "» [1]"
		}
		require.Equal(t, want, c.text())
		_, saved, _, _ := r.row(mid)
		require.Equal(t, want, saved)
	}
}

func TestPolicyExceptionNeverReversed(t *testing.T) {
	t.Parallel()
	const exception = "Không áp dụng với người học trong hai kỳ đầu thuộc chương trình yêu cầu chứng chỉ nhưng chưa đạt trước đợt 03 hoặc người nghỉ tạm thời và bảo lưu."
	const reminder = "Có thể nhắc nhở khi vi phạm a hoặc b hoặc c."
	const wrong = "Miễn cho mọi người trong hai kỳ đầu, trừ trường hợp thuộc chương trình yêu cầu chứng chỉ [1]."
	for _, tc := range []struct{ model, want string }{
		{"Chuyên cần 90% [1].", agent.ReplyNoContext},
		{wrong, agent.ReplyNoContext},
		{"[1]:1\n" + wrong, agent.ReplyNoContext},
		{"[1]:1", "«" + exception + "» [1]"},
		{"[1]:2", "«" + reminder + "» [1]"},
		{"[1]:3", agent.ReplyNoContext},
	} {
		r := newRig(t)
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			h := hit("Quy chế", "- "+exception+"\n- "+reminder)
			if tc.model == "Chuyên cần 90% [1]." {
				h.Text = "Chuyên cần 10%."
			}
			h.Cosine = .9
			return agent.Outcome{Plan: agent.IntentCourseQA, Policy: true, Hits: []rag.Hit{h},
				Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, tc.model, "\n<nguon>tai_lieu</nguon>")}, nil
		}
		c, mid, err := r.send(r.student, r.sess, "Quy chế áp dụng thế nào?")
		require.NoError(t, err)
		require.Equal(t, tc.want, c.text(), tc.model)
		_, saved, _, _ := r.row(mid)
		require.Equal(t, tc.want, saved)
	}
}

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

// TestSourceTagReview209: kiến thức chung luôn có nhãn và không mang [n] / nguồn; model quên thẻ mà có nhãn chung vẫn được nhận là chung; câu pha trộn giữ [n]
// cho phần theo tài liệu và có nhãn cho phần thêm; câu quy chế không được trả lời theo kiến thức chung (thành "chưa tìm thấy" và chuyển giảng viên).
func TestSourceTagReview209(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	lead := agent.GeneralKnowledgeLead
	for _, tc := range []struct {
		name    string
		policy  bool
		parts   []string
		src     string
		visible string
		cites   int
		ticket  bool
	}{
		{"chung có dấu [n], thiếu nhãn", false, []string{"TCP dùng bắt tay ba bước [1].", "\n<nguon>chung</nguon>"}, "chung", lead + "\n\nTCP dùng bắt tay ba bước.", 0, false},
		{"thiếu thẻ, có nhãn chung", false, []string{lead + " TCP dùng bắt tay ba bước."}, "chung", lead + " TCP dùng bắt tay ba bước.", 0, false},
		{"pha trộn", false, []string{"TCP bắt tay ba bước [1].\n\n" + agent.MixedLead + "\n\nUDP thì không bắt tay [1].", "\n<nguon>hon_hop</nguon>"}, "hon_hop",
			"TCP bắt tay ba bước [1].\n\n" + agent.MixedLead + "\n\nUDP thì không bắt tay.", 1, false},
		{"pha trộn quên nhãn", false, []string{"TCP bắt tay ba bước [1].\n\nUDP thì không bắt tay.", "\n<nguon>hon_hop</nguon>"}, "hon_hop",
			"TCP bắt tay ba bước [1].\n\n" + agent.MixedLead + "\n\nUDP thì không bắt tay.", 1, false},
		{"quy chế theo kiến thức chung", true, []string{lead + " thường vắng quá 20% thì bị cấm thi.", "\n<nguon>chung</nguon>"}, "chung", agent.ReplyNoContext, 0, true},
		{"quy chế pha trộn", true, []string{"Lớp tính chuyên cần 10% [1].\n\nThường vắng quá 20% thì bị cấm thi.", "\n<nguon>hon_hop</nguon>"}, "tai_lieu", "Lớp tính chuyên cần 10% [1].", 1, false},
		{"quy chế dẫn đúng tỷ trọng 20%", true, []string{"Giữa kỳ chiếm 20% [1].", "\n<nguon>tai_lieu</nguon>"}, "tai_lieu", "Giữa kỳ chiếm 20% [1].", 1, false},
		// C2: thẻ tài liệu nhưng không dẫn đoạn nào → không trả lời quy chế, chuyển giảng viên.
		{"quy chế không dẫn nguồn", true, []string{"Thường vắng quá 20% thì bị cấm thi.", "\n<nguon>tai_lieu</nguon>"}, "tai_lieu", agent.ReplyNoContext, 0, true},
		{"quy chế bị model từ chối", true, []string{"Câu này không liên quan việc học, thường vắng 20% là cấm thi.", "\n<nguon>tu_choi</nguon>"}, "tu_choi", agent.ReplyNoContext, 0, true},
		// C3: pha trộn mà phần thêm nằm lẫn trong đoạn có [n] → quy chế: chưa tìm thấy; câu thường: kiến thức chung, không nguồn, không ticket.
		{"quy chế pha trộn lẫn một đoạn", true, []string{"Lớp tính chuyên cần 10% [1]. Thường vắng quá 20% thì bị cấm thi.", "\n<nguon>hon_hop</nguon>"}, "chung", agent.ReplyNoContext, 0, true},
		{"pha trộn lẫn một đoạn", false, []string{"TCP bắt tay ba bước [1]. UDP thì không bắt tay.", "\n<nguon>hon_hop</nguon>"}, "chung", lead + "\n\nTCP bắt tay ba bước. UDP thì không bắt tay.", 0, false},
	} {
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			return agent.Outcome{Plan: agent.IntentCourseQA, Policy: tc.policy, Hits: []rag.Hit{{Cosine: map[bool]float64{true: .9, false: .45}[tc.cites > 0], Title: "Bài 1", Text: "TCP bắt tay ba bước. Lớp tính chuyên cần 10%. Giữa kỳ chiếm 20%."}},
				Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, tc.parts...)}, nil
		}
		c, mid, err := r.send(r.student, r.sess, "Câu hỏi thử "+tc.name)
		require.NoError(t, err, tc.name)
		require.Equal(t, chat.EvDone, c.last().Ev, tc.name)
		require.Equal(t, tc.src, c.last().D["source"], tc.name)
		if tc.policy { // C2: câu quy chế không phát dần — luồng token chỉ có đúng chữ đã qua kiểm, không lộ phần đoán
			require.Equal(t, tc.visible, c.text(), tc.name)
		}
		require.Equal(t, map[bool]int{true: 1, false: 0}[tc.ticket], r.count(`select count(*) from escalation_tickets where message_id=$1`, mid), tc.name)
		page, err := r.svc.Messages(r.t.Context(), r.student, r.sess, pageOf(10))
		require.NoError(t, err, tc.name)
		require.Equal(t, tc.visible, page.Items[0].Content, tc.name)
		var cites []map[string]any
		require.NoError(t, json.Unmarshal(page.Items[0].Citations, &cites), tc.name)
		require.Len(t, cites, tc.cites, tc.name)
	}
}
