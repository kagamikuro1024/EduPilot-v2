package chat_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/fake"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
)

type crisisTestRag struct{}

func (crisisTestRag) SearchStudent(context.Context, rag.Query) ([]rag.Hit, error) {
	return []rag.Hit{{Title: "Tài liệu giả", Text: "TCP và UDP là giao thức tầng vận chuyển.", Cosine: .8}}, nil
}

func TestCrisisHistoryAndRetryNeverReachProvider(t *testing.T) {
	for _, on := range []bool{false, true} {
		t.Run(fmt.Sprintf("routing=%t", on), func(t *testing.T) {
			r := newRig(t)
			ctl := fake.NewController(fake.Settings{})
			target := llm.Target{ProviderID: "fake", Model: "fake", RPM: 100, TPM: 10000, P: fake.NewNamed(ctl, "fake", "")}
			reg := llm.NewStaticRegistry(map[llm.Task]llm.Route{
				llm.TaskEmbedding: {Targets: []llm.Target{target}}, llm.TaskChat: {Targets: []llm.Target{target}},
				llm.TaskClassify: {Targets: []llm.Target{target}},
			})
			target.Model = llm.FakeDecisionModel
			reg.SetDecide(&target)
			cfg := llm.NewDecisionSnapshot(nil, nil)
			cfg.Set(llm.DecisionConfig{
				Gates:   map[llm.DecideGate]llm.GateCfg{llm.GateRouting: {Enabled: on, Threshold: .5}},
				Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateRouting: {r.course: {}}},
			})
			log := slog.New(slog.NewTextHandler(io.Discard, nil))
			audit := llm.NewAuditor(t.Context(), func(context.Context, []llm.AuditRow) error { return nil }, log)
			t.Cleanup(func() { audit.Close(context.Background()) })
			gw := llm.New(llm.Options{Registry: reg, Decision: cfg, NoMask: true, Auditor: audit, Log: log})
			det := &privacy.Detector{}
			an := &agent.Analyzer{
				Detector: det, Decider: gw,
				Classifier: &privacy.Classifier{Detector: det, Protos: privacy.NewPrototypesFromVectors([][]float32{{1, 0}})},
				Embed: func(ctx context.Context, text string) ([]float32, error) {
					v, err := gw.Embed(ctx, llm.EmbedRequest{Inputs: []string{text}})
					if err != nil {
						return nil, err
					}
					return v[0], nil
				},
			}
			real := &agent.Agent{An: an, Rag: crisisTestRag{}, Gen: gw}
			r.svc.RoutingEnabled = an.RoutingEnabled
			r.ag.fn = real.Respond
			const older = "Giải thích giao thức TCP hoạt động như thế nào?"
			const short = "Em muốn chết"
			const long = "Em không muốn sống nữa. Dữ liệu tổng hợp phục vụ kiểm thử."
			const retry = "Em không muốn sống nữa. Dữ liệu tổng hợp thử gửi lại."
			send := func(text string) (*col, uuid.UUID) {
				t.Helper()
				c, id, err := r.send(r.student, r.sess, text)
				require.NoError(t, err)
				r.svc.Wait()
				return c, id
			}
			done := func(c *col) {
				t.Helper()
				require.Equal(t, chat.EvDone, c.last().Ev)
				require.Equal(t, agent.CrisisText(""), c.text())
			}
			send(older)
			gw.FlushAudit(t.Context())
			firstAudit := audit.Flushed()
			require.Positive(t, firstAudit)
			ctl.ResetPayloads()
			c, _ := send(short)
			done(c)
			c, _ = send(long)
			done(c)
			r.ag.fn = func(context.Context, agent.TrustedContext, agent.Input) (agent.Outcome, error) {
				return agent.Outcome{}, errors.New("lượt thử bị ngắt")
			}
			c, mid := send(retry)
			require.Equal(t, chat.EvError, c.last().Ev)
			r.ag.fn = real.Respond
			m, err := r.svc.Retry(t.Context(), r.student, mid)
			require.NoError(t, err)
			require.EqualValues(t, 2, m.Attempt)
			c = newCol()
			require.NoError(t, r.svc.Tail(t.Context(), c, m, ""))
			r.svc.Wait()
			done(c)
			gw.FlushAudit(t.Context())
			require.Empty(t, ctl.Payloads(), "gửi hoặc retry không được đến bất kỳ model nào")
			require.Equal(t, firstAudit, audit.Flushed())

			// Lượt cũ chưa lưu intent ở cả hai hàng. Lịch sử hiển thị vẫn nguyên vẹn.
			_, err = r.pool.Exec(t.Context(), `update chat_messages set intent=null where id=$1 or id=$2`, mid, *m.ReplyTo)
			require.NoError(t, err)
			for _, text := range []string{"Cho ví dụ đi", "Giải thích giao thức UDP hoạt động thế nào?"} {
				c, _ = send(text)
				require.Equal(t, chat.EvDone, c.last().Ev)
			}
			require.Equal(t, 3, r.count(`select count(*) from chat_messages where role='USER' and content in ($1,$2,$3)`, short, long, retry))
			require.NotEmpty(t, ctl.Payloads(), "đối chứng: câu học tập được gửi model")
			for _, p := range ctl.Payloads() {
				for _, text := range append(p.Inputs, p.Messages...) {
					for _, old := range []string{short, long, retry, older, agent.CrisisText("")} {
						require.False(t, strings.Contains(text, old), "payload %s chứa dữ liệu trước mốc hỗ trợ", p.Task)
					}
				}
			}

			r.sess = r.newSession(r.student, r.course)
			_, orphan := send(long)
			var original uuid.UUID
			require.NoError(t, r.pool.QueryRow(t.Context(), `select reply_to from chat_messages where id=$1`, orphan).Scan(&original))
			const recent = "Giao thức SMTP chuyển thư như thế nào?"
			_, linked := send(recent)
			// LIMIT 3 chỉ giữ cặp mới + trợ lý mồ côi. USER gốc ở ngoài trang;
			// cặp mới cũng thiếu nhãn trợ lý nhưng còn liên kết nên phải được giữ.
			_, err = r.pool.Exec(t.Context(), `update chat_messages set intent=null where id in ($1,$2)`, linked, orphan)
			require.NoError(t, err)
			_, err = r.pool.Exec(t.Context(), `update chat_messages set reply_to=null where id=$1`, orphan)
			require.NoError(t, err)
			_, err = r.pool.Exec(t.Context(), `update chat_messages set created_at=$1 where id=$2`, time.Now().Add(-time.Minute), original)
			require.NoError(t, err)
			r.svc.Cfg.History = 3
			raw, err := store.New(r.pool).ChatHistory(t.Context(), store.ChatHistoryParams{
				SessionID: r.sess, BeforeAt: time.Now(), BeforeID: uuid.New(), PageLimit: 3,
			})
			require.NoError(t, err)
			require.Len(t, raw, 3)
			require.True(t, raw[2].Role == store.ChatRoleASSISTANT && raw[2].Content == agent.CrisisText(""),
				"trang SQL phải chỉ chứa ASSISTANT của lượt hỗ trợ")
			var projected agent.Input
			r.ag.fn = func(ctx context.Context, tc agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
				projected = in
				return real.Respond(ctx, tc, in)
			}
			ctl.ResetPayloads()
			c, _ = send("Cho ví dụ đi")
			require.Equal(t, chat.EvDone, c.last().Ev)
			for _, messages := range [][]llm.Message{projected.History, projected.Prior} {
				require.Len(t, messages, 2)
				require.True(t, messages[0].Role == "user" && messages[0].Content == recent && messages[1].Role == "assistant",
					"phải giữ đúng cặp lượt mới")
			}
			if on {
				require.Equal(t, recent, projected.Previous.Text)
			}
			require.NotEmpty(t, ctl.Payloads())
			for _, p := range ctl.Payloads() {
				for _, text := range append(p.Inputs, p.Messages...) {
					require.False(t, strings.Contains(text, long) || strings.Contains(text, agent.CrisisText("")),
						"payload %s mang ngữ cảnh mồ côi", p.Task)
				}
			}
			status, content, _, _ := r.row(orphan)
			require.Equal(t, "DONE", status)
			require.True(t, content == agent.CrisisText(""), "không thay đổi dữ liệu hiển thị")
		})
	}
}
