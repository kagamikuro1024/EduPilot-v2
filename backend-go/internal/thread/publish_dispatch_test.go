package thread_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/fake"
	"github.com/edupilot/backend-go/internal/llm/provider"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/thread"
)

func dispatchTarget(t *testing.T, id string, f func(int64, http.ResponseWriter, *http.Request)) (llm.Target, *atomic.Int64) {
	t.Helper()
	var count atomic.Int64
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := io.Copy(io.Discard, r.Body); err != nil {
			t.Error(err)
			w.WriteHeader(500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		f(count.Add(1), w, r)
	}))
	t.Cleanup(s.Close)
	return llm.Target{ProviderID: id, ProviderName: id, Model: id, P: provider.NewOpenAI(provider.OpenAIConfig{
		Type: "openai_compatible", BaseURL: s.URL + "/v1", HTTP: s.Client(),
	})}, &count
}

func dispatchDrop(t *testing.T, w http.ResponseWriter) {
	t.Helper()
	c, _, err := w.(http.Hijacker).Hijack()
	if err != nil {
		t.Error(err)
		return
	}
	_ = c.Close()
}

func dispatchJSON(w http.ResponseWriter, payload string) {
	_, _ = fmt.Fprintf(w, `{"choices":[{"index":0,"finish_reason":"stop","message":{"role":"assistant","content":%q}}]}`, payload)
}

type publishDispatchGate struct {
	publishGate
	openA bool
}

func (*publishDispatchGate) Admit(context.Context, llm.Work) (llm.Permit, error) {
	return publishPermit{}, nil
}
func (g *publishDispatchGate) BreakerAllow(_ context.Context, id string) bool {
	return !g.openA || id != "A"
}

func TestCheckPublishSingleFallbackHTTP(t *testing.T) {
	t.Parallel()
	for _, fail := range []string{"429", "503", "disconnect", "invalid-schema", "open-first", "ordinary-classify"} {
		t.Run(fail, func(t *testing.T) {
			a, callsA := dispatchTarget(t, "A", func(n int64, w http.ResponseWriter, _ *http.Request) {
				if n > 1 {
					dispatchJSON(w, `{"answer":"no"}`)
					return
				}
				switch fail {
				case "429":
					w.WriteHeader(429)
				case "503":
					w.WriteHeader(503)
				case "disconnect":
					dispatchDrop(t, w)
				default:
					dispatchJSON(w, `{"answer":17}`)
				}
			})
			b, callsB := dispatchTarget(t, "B", func(n int64, w http.ResponseWriter, _ *http.Request) {
				if n == 1 && fail != "open-first" {
					w.WriteHeader(503)
					return
				}
				dispatchJSON(w, `{"answer":"no"}`)
			})
			reg := llm.NewStaticRegistry(map[llm.Task]llm.Route{llm.TaskClassify: {Targets: []llm.Target{a, b}}})
			reg.SetDecide(&llm.Target{ProviderID: "fake", Model: llm.FakeDecisionModel, P: fake.NewNamed(fake.NewController(fake.Settings{DecisionMode: "error"}), "fake", "")})
			course := uuid.New()
			snap := llm.NewDecisionSnapshot(nil, nil)
			snap.Set(llm.DecisionConfig{Gates: map[llm.DecideGate]llm.GateCfg{llm.GateThreads: {Enabled: true, Threshold: .8, Timeout: time.Second}},
				Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateThreads: {course: {}}}})
			g := llm.New(llm.Options{Registry: reg, Decision: snap, NoMask: true, Gate: &publishDispatchGate{openA: fail == "open-first"},
				Sleep: func(context.Context, time.Duration) error { return nil }})
			if fail == "ordinary-classify" {
				_, err := g.Structured(t.Context(), llm.Request{Task: llm.TaskClassify, Messages: []llm.Message{{Role: "user", Content: "Hàm băm là gì?"}}}, json.RawMessage(`{"type":"object","properties":{"answer":{"type":"string"}},"required":["answer"]}`))
				require.NoError(t, err)
				require.EqualValues(t, 2, callsB.Load(), "CLASSIFY thường vẫn chuyển đích và thử lại")
			} else {
				det := &privacy.Detector{}
				fw := thread.Firewall{Detector: det, Classifier: &privacy.Classifier{Detector: det}, Decider: g}
				v, err := fw.CheckPublish(t.Context(), course, "Hàm băm", "Hàm băm ánh xạ dữ liệu như thế nào?")
				if fail == "open-first" {
					require.NoError(t, err)
					require.True(t, v.Allowed)
					require.Zero(t, callsA.Load())
					require.EqualValues(t, 1, callsB.Load())
					return
				}
				require.ErrorContains(t, err, "cổng kiểm bài không kết luận được")
				require.False(t, v.Allowed)
				require.Empty(t, v.Reasons, "không kết luận riêng tư khi provider lỗi")
				require.Zero(t, callsB.Load())
			}
			require.EqualValues(t, 1, callsA.Load())
		})
	}
}
