package thread

import (
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
	"testing"
	"time"
)

func TestThreadDecisionReasons(t *testing.T) {
	for _, c := range []struct {
		score, p float64
		fast     bool
		want     string
	}{
		{0, .9, true, SkipNoContext}, {.35, .99, true, SkipLowScore}, {.36, .24, true, SkipOutOfScope}, {.52, .25, true, ""}, {.53, .10, true, ""}, {.40, .1, false, SkipLowScore},
	} {
		var hits []rag.Hit
		if c.score > 0 {
			hits = []rag.Hit{{Cosine: c.score}}
		}
		s := Service{}
		s.Sim.Floor = .41
		if got := s.scopeSkip(hits, scopeResult{scope: c.p, ok: c.fast}, true, true); got != c.want {
			t.Errorf("%+v: %s", c, got)
		}
	}
}

func TestRetryEligibility(t *testing.T) {
	now := time.Unix(10000, 0)
	for _, tc := range []struct {
		state  store.ThreadAiState
		reason string
		age    time.Duration
		want   string
	}{
		{"PENDING", "", 10 * time.Minute, "live"}, {"PENDING", "", 10*time.Minute + 1, "expire"},
		{"SKIPPED", "LLM_UNAVAILABLE", 0, "retry"}, {"SKIPPED", "SYSTEM_CAP", 0, "retry"},
		{"SKIPPED", "QUOTA", 0, "deny"}, {"SKIPPED", "THREAD_CAP", 0, "deny"}, {"SKIPPED", "OUT_OF_SCOPE", 0, "deny"}, {"ANSWERED", "", 0, "deny"},
	} {
		if got := retryAction(tc.state, tc.reason, now.Sub(now.Add(-tc.age))); got != tc.want {
			t.Errorf("%v: got %s", tc, got)
		}
	}
}
