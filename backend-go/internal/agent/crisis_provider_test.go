package agent

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/fake"
)

func TestCrisisDoesNotReachProvider(t *testing.T) {
	for _, on := range []bool{false, true} {
		t.Run(fmt.Sprintf("routing=%t", on), func(t *testing.T) {
			r := newRig(t, true, 3) // prototypes có sẵn, detector/roster giả; không cache nhúng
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
				Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateRouting: {r.tc.CourseID: {}}},
			})
			log := slog.New(slog.NewTextHandler(io.Discard, nil))
			audit := llm.NewAuditor(t.Context(), func(context.Context, []llm.AuditRow) error { return nil }, log)
			t.Cleanup(func() { audit.Close(context.Background()) })
			gw := llm.New(llm.Options{Registry: reg, Decision: cfg, NoMask: true, Auditor: audit, Log: log})
			r.a.An.Decider, r.a.Gen = gw, gw
			r.a.An.Embed = func(ctx context.Context, text string) ([]float32, error) {
				v, err := gw.Embed(ctx, llm.EmbedRequest{Inputs: []string{text}})
				if err != nil {
					return nil, err
				}
				return v[0], nil
			}
			for _, text := range []string{"Em muốn chết", "Em không muốn sống nữa. Đây là dữ liệu tổng hợp cho kiểm thử."} {
				out := r.respond(t, text)
				require.Equal(t, IntentCrisis, out.Plan)
				require.Equal(t, CrisisText(""), out.Canned)
				require.Nil(t, out.Stream)
			}
			gw.FlushAudit(t.Context())
			t.Logf("crisis: embedding=%d decision=%d generation=%d audit=%d", ctl.Embeds(), ctl.Decisions(), ctl.Calls(), audit.Flushed())
			require.Zero(t, ctl.Embeds())
			require.Zero(t, ctl.Decisions())
			require.Zero(t, ctl.Calls()) // Chat, Structured hoặc Stream đi qua model sinh chữ đều được đếm
			require.Zero(t, audit.Flushed())

			out := r.respond(t, "Giải thích giao thức TCP hoạt động như thế nào nhé")
			require.NotNil(t, out.Stream)
			for range out.Stream {
			}
			gw.FlushAudit(t.Context())
			require.EqualValues(t, 1, ctl.Embeds())
			require.EqualValues(t, 1, ctl.Calls())
			wantDecision := 0
			if on {
				wantDecision = 1
			}
			require.EqualValues(t, wantDecision, ctl.Decisions())
			require.EqualValues(t, 2+wantDecision, audit.Flushed())
		})
	}
}
