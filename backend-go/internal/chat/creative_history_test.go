package chat_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/llm"
)

func TestCreativeHistorySendAndRetryDoNotCrossBoundary(t *testing.T) {
	for _, gate := range []bool{false, true} {
		for _, kind := range []string{"mixed-outside-limit", "pure-inside-limit", "library-outside-limit", "format-inside-limit", "wrong-session", "labeled-orphan", "ordinary-outside-limit"} {
			t.Run(fmt.Sprintf("gate=%t/%s", gate, kind), func(t *testing.T) {
				// Service chốt Cfg ở lần dùng đầu: giới hạn trang phải nằm trong cấu hình lúc dựng, không đặt sau các lần gửi.
				// Hai cặp hợp lệ + một ASSISTANT; USER của nó nằm ngoài trang.
				history := 5
				if kind == "pure-inside-limit" || kind == "format-inside-limit" {
					history = 7
				}
				r := newRig(t, func(c *chat.Config) { c.History = history })
				r.svc.RoutingEnabled = func(context.Context, agent.TrustedContext) bool { return gate }
				canned := func(context.Context, agent.TrustedContext, agent.Input) (agent.Outcome, error) {
					return agent.Outcome{Plan: agent.IntentCourseQA, Canned: "Trả lời đã lưu."}, nil
				}
				r.ag.fn = canned
				send := func(sid uuid.UUID, question string) uuid.UUID {
					t.Helper()
					_, id, err := r.send(r.student, sid, question)
					require.NoError(t, err)
					r.svc.Wait()
					return id
				}
				send(r.sess, "Phiên bản TLS cũ hoạt động thế nào?")
				question := "Bảng băm hoạt động thế nào?"
				switch kind {
				case "mixed-outside-limit":
					question = "Giải thích bảng băm. Rồi viết bài thơ."
				case "pure-inside-limit":
					question = "Viết bài thơ về TLS."
				case "library-outside-limit":
					question = "Tài liệu nào giải thích TCP là gì? Rồi viết bài thơ"
				case "format-inside-limit":
					question = "Giải thích DNS bằng một bài thơ"
				}
				old := send(r.sess, question)
				switch kind {
				case "wrong-session":
					other := send(r.newSession(r.student, r.course), "Bảng băm là gì?")
					_, err := r.pool.Exec(t.Context(), `update chat_messages set reply_to=(select reply_to from chat_messages where id=$2) where id=$1`, old, other)
					require.NoError(t, err)
				case "labeled-orphan":
					_, err := r.pool.Exec(t.Context(), `update chat_messages set reply_to=null where id=$1`, old)
					require.NoError(t, err)
				}
				newer := []string{"SMTP hoạt động thế nào?", "POP3 khác IMAP ra sao?"}
				var want []llm.Message
				if kind == "format-inside-limit" { // đợt 1 (docs/ai-review §3): «giải thích X bằng thơ» là lượt học bình thường, nằm trong lịch sử như mọi câu hỏi
					want = append(want, llm.Message{Role: "user", Content: question}, llm.Message{Role: "assistant", Content: "Trả lời đã lưu."})
				}
				for _, q := range newer {
					send(r.sess, q)
					want = append(want, llm.Message{Role: "user", Content: q}, llm.Message{Role: "assistant", Content: "Trả lời đã lưu."})
				}
				var snapshots []agent.Input
				r.ag.fn = func(_ context.Context, _ agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
					snapshots = append(snapshots, in)
					return agent.Outcome{}, errors.New("ngắt lần đầu để thử lại")
				}
				mid := send(r.sess, "Cho ví dụ đi")
				r.ag.fn = func(_ context.Context, _ agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
					snapshots = append(snapshots, in)
					return agent.Outcome{Plan: agent.IntentCourseQA, Canned: "Đã thử lại."}, nil
				}
				m, err := r.svc.Retry(t.Context(), r.student, mid)
				require.NoError(t, err)
				c := newCol()
				require.NoError(t, r.svc.Tail(t.Context(), c, m, ""))
				r.svc.Wait()
				require.Equal(t, chat.EvDone, c.last().Ev)
				require.Len(t, snapshots, 2)
				for _, in := range snapshots {
					require.Equal(t, want, in.Prior)
					require.Equal(t, want, in.History)
					require.Equal(t, agent.PreviousTurn{Text: newer[1]}, in.Previous)
				}
				require.Equal(t, 1, r.count(`select count(*) from chat_messages where session_id=$1 and role='USER' and content=$2`, r.sess, question))
			})
		}
	}
}
