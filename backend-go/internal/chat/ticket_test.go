package chat_test

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/course"
	"github.com/edupilot/backend-go/internal/escalation"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

// withTickets nối escalation.Service vào chat (như chatService ở gateway).
func (r *rig) withTickets() {
	r.svc.Tickets = &escalation.Service{Pool: r.pool, Members: course.Resolver{Pool: r.pool}, Lock: r.lock, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
}

// answer: tác tử trả lời `text`. low: câu sinh chữ có đoạn truy xuất trên sàn nhưng không dẫn nguồn → low_confidence; với câu mẫu (canned) là cờ NoContext.
func (r *rig) answer(intent agent.Intent, low, noFormula, canned bool, text string) {
	r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
		o := agent.Outcome{Plan: intent, NoFormula: noFormula}
		if canned {
			o.Canned, o.NoContext = text, low
		} else {
			if low {
				o.Hits = []rag.Hit{{Title: "Quy chế", Text: "Điều 5: cảnh báo học vụ.", Cosine: 0.5}}
			}
			o.Stream = r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, text)
		}
		return o, nil
	}
}

func TestAutoTicketSameTx(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.answer(agent.IntentCourseQA, true, false, false, "Mình chưa chắc về câu này.")
	c, mid, err := r.send(r.student, r.sess, "Câu hỏi ngoài tài liệu")
	require.NoError(t, err)
	done := c.last()
	require.Equal(t, chat.EvDone, done.Ev)
	tk, ok := done.D["ticket"].(map[string]any)
	require.True(t, ok, "khung done có ticket: %v", done.D)
	require.Equal(t, "OPEN", tk["status"])
	require.NotContains(t, tk, "confidence")
	require.NotContains(t, tk, "origin")
	require.Equal(t, 1, r.count(`select count(*) from escalation_tickets where message_id = $1 and origin = 'AUTO_LOW_CONFIDENCE' and confidence is not null`, mid))
	require.Equal(t, 1, r.count(`select count(*) from outbox where topic = 'escalation.created'`))

	page, err := r.svc.Messages(r.t.Context(), r.student, r.sess, pageOf(10))
	require.NoError(t, err)
	var seen bool
	for _, m := range page.Items {
		if m.ID == mid {
			require.NotNil(t, m.Ticket)
			require.Equal(t, tk["id"], m.Ticket.ID.String())
			seen = true
		} else {
			require.Nil(t, m.Ticket)
		}
	}
	require.True(t, seen)
}

// TestNoContextNoAutoTicket: câu dưới sàn truy xuất trả câu mẫu, vẫn low_confidence (nút nhờ giảng viên hiện) nhưng không tự mở ticket (P-11-156).
func TestNoContextNoAutoTicket(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.answer(agent.IntentCourseQA, true, false, true, agent.ReplyNoContext)
	c, _, err := r.send(r.student, r.sess, "Viết giúp em bài thơ")
	require.NoError(t, err)
	require.Equal(t, chat.EvDone, c.last().Ev)
	require.Equal(t, true, c.last().D["low_confidence"])
	require.Nil(t, c.last().D["ticket"])
	require.Equal(t, 0, r.count(`select count(*) from escalation_tickets`))
	require.Equal(t, 0, r.count(`select count(*) from outbox where topic = 'escalation.created'`))
}

func TestAutoTicketRollsBackWithAnswer(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.answer(agent.IntentCourseQA, true, false, false, "Mình chưa chắc.")
	_, err := r.pool.Exec(r.t.Context(), `alter table outbox add constraint no_escalation_created check (topic <> 'escalation.created')`)
	require.NoError(t, err)
	c, mid, err := r.send(r.student, r.sess, "Câu hỏi")
	require.NoError(t, err)
	require.NotEqual(t, chat.EvDone, c.last().Ev, "lỗi ghi outbox ⇒ câu trả lời không DONE")
	st, _, _, _ := r.row(mid)
	require.Equal(t, "FAILED", st)
	require.Equal(t, 0, r.count(`select count(*) from escalation_tickets`), "không ticket mồ côi")
}

func TestHighConfidenceNoTicket(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	c, mid, err := r.send(r.student, r.sess, "Hỏi bình thường") // fakeAgent mặc định: không low_confidence
	require.NoError(t, err)
	require.Nil(t, c.last().D["ticket"])
	require.Equal(t, 0, r.count(`select count(*) from escalation_tickets where message_id = $1`, mid))
}

func TestCrisisNeverTicketed(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.answer(agent.IntentCrisis, true, true, true, "Bạn không đơn độc.") // cả NoContext lẫn NoFormula: vẫn không ticket
	c, _, err := r.send(r.student, r.sess, "tin khủng hoảng giả")
	require.NoError(t, err)
	require.Equal(t, chat.EvDone, c.last().Ev)
	require.Equal(t, 0, r.count(`select count(*) from escalation_tickets`))
	require.Equal(t, 0, r.count(`select count(*) from outbox where topic = 'escalation.created'`))
}

func TestNoFormulaAutoTicket(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.answer(agent.IntentGradeFormula, false, true, true, agent.ReplyNoFormula)
	c, mid, err := r.send(r.student, r.sess, "Cách tính điểm môn này?")
	require.NoError(t, err)
	require.NotNil(t, c.last().D["ticket"])
	require.Equal(t, 1, r.count(`select count(*) from escalation_tickets where message_id = $1 and origin = 'AUTO_NO_FORMULA'`, mid))
}

func TestAutoTicketSuppressedAtCap(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.answer(agent.IntentCourseQA, true, false, false, "Chưa chắc.")
	for range escalation.DefaultOpenCap {
		_, _, err := r.send(r.student, r.sess, "Câu hỏi")
		require.NoError(t, err)
	}
	require.Equal(t, 5, r.count(`select count(*) from escalation_tickets`))
	c, _, err := r.send(r.student, r.sess, "Câu thứ sáu")
	require.NoError(t, err)
	require.Equal(t, chat.EvDone, c.last().Ev, "câu trả lời vẫn hiện")
	require.Nil(t, c.last().D["ticket"])
	require.Equal(t, true, c.last().D["low_confidence"])
	require.Equal(t, 5, r.count(`select count(*) from escalation_tickets`))
	require.EqualValues(t, 1, r.svc.Tickets.Suppressed.Load())
}

// staffMsg chèn tin của giảng viên (STAFF_ANSWER) vào phiên của sinh viên.
func (r *rig) staffMsg(content string) uuid.UUID {
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into chat_messages (course_id, session_id, user_id, role, content, stream_status, intent)
		values ($1, $2, $3, 'ASSISTANT', $4, 'DONE', 'STAFF_ANSWER') returning id`, r.course, r.sess, r.student.UserID, content).Scan(&id))
	return id
}

func TestChatHistoryExcludesStaffMessages(t *testing.T) {
	r := newRig(t)
	_, _, err := r.send(r.student, r.sess, "câu một")
	require.NoError(t, err)
	r.svc.Wait()
	r.staffMsg("Em xem bài 3 nhé — lời của giảng viên")
	var got []llm.Message
	r.ag.fn = func(_ context.Context, _ agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
		got = in.History
		return agent.Outcome{Plan: agent.IntentSmalltalk, Canned: "ok"}, nil
	}
	_, _, err = r.send(r.student, r.sess, "câu hai")
	require.NoError(t, err)
	require.Equal(t, []llm.Message{{Role: "user", Content: "câu một"}, {Role: "assistant", Content: "Xin chào bạn."}}, got, "lời giảng viên không vào ngữ cảnh LLM")
}

// TestChatHistoryExcludesScores: lượt về điểm / chuyên cần (cả câu hỏi lẫn câu trả lời) không vào lời nhắc của lượt sau; chỉ nằm ở Prior để nhận ra câu nối tiếp.
func TestChatHistoryExcludesScores(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		t.Run(fmt.Sprintf("bật=%t", enabled), func(t *testing.T) {
			r := newRig(t)
			r.svc.RoutingEnabled = func(context.Context, agent.TrustedContext) bool { return enabled }
			var wantPrior []llm.Message
			for i, intent := range []agent.Intent{agent.IntentGrade, agent.IntentAttendance, agent.IntentParticipation, agent.IntentWhatIf, agent.IntentCourseQA} {
				question, reply := fmt.Sprintf("hỏi %d", i), fmt.Sprintf("trả lời %d", i)
				r.ag.fn = func(context.Context, agent.TrustedContext, agent.Input) (agent.Outcome, error) {
					return agent.Outcome{Plan: intent, Canned: reply}, nil
				}
				_, _, err := r.send(r.student, r.sess, question)
				require.NoError(t, err)
				r.svc.Wait()
				wantPrior = append(wantPrior, llm.Message{Role: "user", Content: question}, llm.Message{Role: "assistant", Content: reply})
			}
			var got agent.Input
			r.ag.fn = func(_ context.Context, _ agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
				got = in
				return agent.Outcome{Plan: agent.IntentSmalltalk, Canned: "ok"}, nil
			}
			_, _, err := r.send(r.student, r.sess, "câu cuối")
			require.NoError(t, err)
			r.svc.Wait()
			require.Equal(t, []llm.Message{{Role: "user", Content: "hỏi 4"}, {Role: "assistant", Content: "trả lời 4"}}, got.History)
			require.Len(t, got.Prior, 10)
			require.Equal(t, wantPrior, got.Prior)
			require.Equal(t, agent.PreviousTurn{Text: "hỏi 4"}, got.Previous)
		})
	}
}

func TestDecisionPriorUsesOnlyRecentStudentTurn(t *testing.T) {
	r := newRig(t)
	r.svc.RoutingEnabled = func(context.Context, agent.TrustedContext) bool { return true }
	r.ag.fn = func(context.Context, agent.TrustedContext, agent.Input) (agent.Outcome, error) {
		return agent.Outcome{Plan: agent.IntentGrade, Canned: "Điểm đã công bố của bạn là 8,5."}, nil
	}
	_, _, err := r.send(r.student, r.sess, "Điểm bài 3 của em?")
	require.NoError(t, err)
	r.svc.Wait()

	var got agent.PreviousTurn
	r.ag.fn = func(_ context.Context, _ agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
		got = in.Previous
		return agent.Outcome{Plan: agent.IntentSmalltalk, Canned: "ok"}, nil
	}
	_, _, err = r.send(r.student, r.sess, "Còn bài trước?")
	require.NoError(t, err)
	r.svc.Wait()
	require.Equal(t, agent.PreviousTurn{Text: "Điểm bài 3 của em?", Personal: true}, got)

	_, err = r.pool.Exec(t.Context(), `update chat_messages set created_at = now() - interval '31 minutes' where session_id = $1`, r.sess)
	require.NoError(t, err)
	_, _, err = r.send(r.student, r.sess, "Còn bài cuối?")
	require.NoError(t, err)
	r.svc.Wait()
	require.Equal(t, agent.PreviousTurn{}, got)
}

func TestDecisionPriorDropsDeniedTurnWithoutBacktracking(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		t.Run(fmt.Sprintf("bật=%t", enabled), func(t *testing.T) {
			r := newRig(t)
			r.svc.RoutingEnabled = func(context.Context, agent.TrustedContext) bool { return enabled }
			send := func(text string) {
				t.Helper()
				_, _, err := r.send(r.student, r.sess, text)
				require.NoError(t, err)
				r.svc.Wait()
			}
			send("TCP là gì?")
			r.ag.fn = func(context.Context, agent.TrustedContext, agent.Input) (agent.Outcome, error) {
				return agent.Outcome{Plan: agent.IntentOtherPerson, Canned: agent.ReplyOtherPerson}, nil
			}
			send("Điểm của bạn Nham là bao nhiêu?")

			var got agent.Input
			r.ag.fn = func(_ context.Context, _ agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
				got = in
				return agent.Outcome{Plan: agent.IntentSmalltalk, Canned: "ok"}, nil
			}
			send("Còn câu đó?")
			want := []llm.Message{
				{Role: "user", Content: "TCP là gì?"},
				{Role: "assistant", Content: "Xin chào bạn."},
			}
			if !enabled {
				want = append(want, llm.Message{Role: "user", Content: "Điểm của bạn Nham là bao nhiêu?"}, llm.Message{Role: "assistant", Content: agent.ReplyOtherPerson})
			}
			require.Equal(t, agent.PreviousTurn{Discard: true}, got.Previous)
			require.Equal(t, want, got.History)
			require.Equal(t, want, got.Prior)
		})
	}
}

// TestLeadThenStream: câu ghép phát phần Go dựng trước rồi tới phần model viết, lưu thành một câu trả lời.
func TestLeadThenStream(t *testing.T) {
	r := newRig(t)
	r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
		return agent.Outcome{Plan: agent.IntentGrade, Lead: "Phần một.\n\n", Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, "Phần hai.")}, nil
	}
	c, mid, err := r.send(r.student, r.sess, "câu ghép")
	require.NoError(t, err)
	r.svc.Wait()
	require.Equal(t, "Phần một.\n\nPhần hai.", c.text())
	_, content, _, _ := r.row(mid)
	require.Equal(t, "Phần một.\n\nPhần hai.", content)
}

func TestFeedbackOnStaffAnswerRejected(t *testing.T) {
	r := newRig(t)
	mid := r.staffMsg("Trả lời của giảng viên")
	v := "HELPFUL"
	require.Equal(t, 422, httpStatus(r.svc.Feedback(t.Context(), r.student, mid, &v)))
	require.Equal(t, 0, r.count(`select count(*) from chat_messages where id = $1 and feedback is not null`, mid))
}

func TestRegenerateStaffAnswerRejected(t *testing.T) {
	r := newRig(t)
	mid := r.staffMsg("Trả lời của giảng viên")
	_, err := r.svc.Retry(t.Context(), r.student, mid)
	require.Equal(t, 422, httpStatus(err))
	require.Equal(t, 1, r.count(`select count(*) from chat_messages where session_id = $1 and role = 'ASSISTANT'`, r.sess), "không sinh thêm tin nào")
}

// TestThresholdTakesEffectNextMessage — US-P4-05 AC12: ngưỡng đọc MỖI LẦN khi trả lời; đổi ngưỡng có hiệu lực ở tin kế tiếp của sinh viên.
// Cùng một câu trả lời (cosine cao, không nhận định nào đủ căn cứ ⇒ độ tin cậy 0,600): ngưỡng 0,55 → không chuyển; nâng lên 0,65 → tin kế tiếp tự chuyển.
func TestThresholdTakesEffectNextMessage(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
		return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []rag.Hit{{Cosine: 0.75, Text: "Quy chế thi cuối kỳ"}}, Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, "Có.")}, nil
	}
	set := func(v string) {
		_, err := r.pool.Exec(t.Context(), `update courses set escalation_threshold = $1 where id = $2`, v, r.course)
		require.NoError(t, err)
	}
	set("0.55")
	_, m1, err := r.send(r.student, r.sess, "Câu một")
	require.NoError(t, err)
	require.Equal(t, 1, r.count(`select count(*) from chat_messages where id = $1 and confidence = 0.600 and not low_confidence`, m1))
	require.Zero(t, r.count(`select count(*) from escalation_tickets where message_id = $1`, m1), "ngưỡng 0,55 ≤ độ tin cậy 0,60: không chuyển")
	set("0.65")
	_, m2, err := r.send(r.student, r.sess, "Câu hai")
	require.NoError(t, err)
	require.Equal(t, 1, r.count(`select count(*) from escalation_tickets where message_id = $1 and origin = 'AUTO_LOW_CONFIDENCE'`, m2), "ngưỡng mới 0,65 > 0,60: chuyển ngay ở tin kế tiếp")
}

func TestOffTopicRefusalDoesNotOpenTicket(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	const weather = "Hôm nay thời tiết Hà Nội thế nào?"
	for _, tc := range []struct {
		parts           []string
		marked, noToken bool
	}{
		{parts: []string{"[OUT", "SIDE]", " [1]"}, marked: true},
		{parts: []string{agent.ReplyOffTopic}},
		{parts: []string{"[OUT", "SIDE]"}, marked: true, noToken: true},
	} {
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []rag.Hit{{Cosine: 0.9, Text: "Dữ liệu thử."}},
				Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, tc.parts...)}, nil
		}
		c, mid, err := r.send(r.student, r.sess, weather)
		require.NoError(t, err)
		require.Equal(t, chat.EvDone, c.last().Ev)
		if tc.marked {
			require.Equal(t, agent.ReplyOffTopic, c.last().D["content"])
			require.NotContains(t, c.text(), "[OUTSIDE]", "không lộ mã bị chia qua các token")
		} else {
			require.Equal(t, agent.ReplyOffTopic, c.text())
		}
		if tc.noToken {
			require.NotContains(t, c.events(), chat.EvToken)
			frames := c.all()
			lastStatus := frames[len(frames)-2]
			require.NotEmpty(t, lastStatus.ID)
			m, err := r.svc.Message(t.Context(), r.student, mid)
			require.NoError(t, err)
			resumed := newCol()
			require.NoError(t, r.svc.Tail(t.Context(), resumed, m, lastStatus.ID))
			require.Equal(t, chat.EvDone, resumed.last().Ev)
			require.Equal(t, agent.ReplyOffTopic, resumed.last().D["content"])
		}
		require.Empty(t, c.last().D["citations"])
		require.Equal(t, false, c.last().D["low_confidence"])
		require.Nil(t, c.last().D["ticket"])
		require.Zero(t, r.count(`select count(*) from escalation_tickets where message_id=$1`, mid))
		page, err := r.svc.Messages(r.t.Context(), r.student, r.sess, pageOf(10))
		require.NoError(t, err)
		require.Equal(t, mid, page.Items[0].ID)
		require.Equal(t, agent.ReplyOffTopic, page.Items[0].Content)
		require.True(t, page.Items[0].CanEscalate)
	}
}

func TestHistoricalUnmarkedRefusalDoesNotOpenTicket(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	r.answer(agent.IntentCourseQA, true, false, false, "Mình chưa tìm thấy nội dung này trong tài liệu của lớp.")
	c, mid, err := r.send(r.student, r.sess, "Hôm nay thời tiết Hà Nội thế nào?")
	require.NoError(t, err)
	require.Equal(t, chat.EvDone, c.last().Ev)
	require.Equal(t, agent.ReplyNoContext, c.last().D["content"])
	require.Empty(t, c.last().D["citations"])
	require.Nil(t, c.last().D["ticket"])
	require.Zero(t, r.count(`select count(*) from escalation_tickets where message_id=$1`, mid))
}

// Từ chối có mã thiếu căn cứ, đã qua sàn: giữ đường chuyển giảng viên; câu trả lời thật có dẫn nguồn [1] thì không.
func TestRefusalWithHighRetrievalOpensTicket(t *testing.T) {
	r := newRig(t)
	r.withTickets()
	hit := rag.Hit{Title: "Giao thức TCP", Text: "Giao thức TCP bảo đảm truyền tin cậy bằng bắt tay ba bước và truyền lại gói mất.", Cosine: 0.9}
	reply := func(text string) {
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []rag.Hit{hit}, Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, text)}, nil
		}
	}
	reply("Hiện tại trong ngữ cảnh được cung cấp không có thông tin về cách nấu phở bò Hà Nội nên mình chưa đủ thông tin để trả lời.")
	c, mid, err := r.send(r.student, r.sess, "Cách nấu phở bò Hà Nội ngon như thế nào?")
	require.NoError(t, err)
	require.Equal(t, true, c.last().D["low_confidence"])
	require.NotNil(t, c.last().D["ticket"])
	require.Equal(t, 1, r.count(`select count(*) from escalation_tickets where message_id = $1 and origin = 'AUTO_LOW_CONFIDENCE'`, mid))

	reply("\u00a0Xin chào em! **[NO_EVIDENCE]** [1]")
	c, mid, err = r.send(r.student, r.sess, "TCP có quy định số lần thử bắt tay lại không?")
	require.NoError(t, err)
	require.Equal(t, chat.EvDone, c.last().Ev)
	require.Equal(t, true, c.last().D["low_confidence"])
	require.Contains(t, c.text(), "Xin chào em!")
	require.Equal(t, agent.ReplyNoContext, c.last().D["content"])
	require.Empty(t, c.last().D["citations"])
	require.NotNil(t, c.last().D["ticket"], "đúng môn nhưng thiếu căn cứ sau khi qua sàn giữ đường hỗ trợ cũ")
	require.Equal(t, 1, r.count(`select count(*) from escalation_tickets where message_id = $1 and origin = 'AUTO_LOW_CONFIDENCE'`, mid))

	reply("Giao thức TCP bảo đảm truyền tin cậy bằng bắt tay ba bước [1].")
	c, mid, err = r.send(r.student, r.sess, "TCP đảm bảo độ tin cậy bằng cách nào?")
	require.NoError(t, err)
	require.Equal(t, false, c.last().D["low_confidence"])
	require.Nil(t, c.last().D["ticket"])
	require.Equal(t, 0, r.count(`select count(*) from escalation_tickets where message_id = $1`, mid))
}
