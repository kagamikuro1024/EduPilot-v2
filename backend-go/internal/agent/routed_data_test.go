package agent

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/fake"
	"github.com/edupilot/backend-go/internal/llm/llmtest"
	"github.com/edupilot/backend-go/internal/rag"
)

func TestD2aScopeBoundaries(t *testing.T) {
	for _, c := range []struct {
		cos, scope float64
		blocked    bool
	}{
		{.359, .99, true}, {.36, .249, true}, {.36, .25, false}, {.52, .249, true}, {.52, .25, false}, {.521, .01, false},
	} {
		r := routing{intent: IntentCourseQA, scope: c.scope}
		require.Equal(t, c.blocked, r.below([]rag.Hit{{Cosine: c.cos}}), "cos %f phạm vi %f", c.cos, c.scope)
	}
	for _, c := range []struct {
		got              Intent
		configured, want float64
	}{
		{IntentGrade, .30, .50}, {IntentAssignment, .30, .50}, {IntentUpcoming, .95, .95},
		{IntentOtherPerson, .30, .70}, {IntentOtherPerson, .95, .95},
	} {
		require.Equal(t, c.want, routeThreshold(c.got, c.configured))
	}
}

func useRoute(t *testing.T, r *rig, input, label string) *fake.Controller {
	t.Helper()
	ctl := fake.NewController(fake.Settings{})
	ctl.AddDecision(input, "duong", fake.DecisionRecord{Choice: label, Probabilities: map[string]float64{label: .99}})
	gw, _ := llmtest.GatewayAudited(ctl, r.tc.CourseID, llm.GateRouting)
	r.a.An.Decider = gw
	return ctl
}

func TestD2aAssignmentCurrentThenPrior(t *testing.T) {
	for _, c := range []struct{ question, want string }{
		{"Còn hạn xem lại điểm?", "đã hết hạn ngày 10:00 17/12/2026"},
		{"Còn điểm bài 2?", "Điểm bài này chưa được công bố."},
		{"Em nộp bài 1 ở đâu?", "mở «Bài tập 1» rồi chọn Nộp bài"},
		{"Bài nào chưa nộp?", "Bài tập 3 · hạn nộp"},
	} {
		t.Run(c.question, func(t *testing.T) {
			r, _ := directRig(t)
			at := time.Date(2026, 12, 10, 3, 0, 0, 0, time.UTC)
			r.a.Now = func() time.Time { return at.AddDate(0, 0, 8) }
			r.a.Assignments = func(_ context.Context, tc TrustedContext) ([]AssignmentFact, error) {
				require.Equal(t, r.tc, tc)
				return []AssignmentFact{
					{Title: "Bài tập 1", DueAt: at, Submitted: true, Graded: true, Score: dec("7.25"), Max: dec("10"), PublishedAt: at, AppealDays: 7},
					{Title: "Bài tập 2", DueAt: at, Submitted: true}, {Title: "Bài tập 3", DueAt: at},
				}, nil
			}
			prev := "Em đã nộp bài tập 1 chưa?"
			ctl := useRoute(t, r, "Câu trước: Em đã nộp bài tập  chưa?\nCâu này: "+c.question, "BAI_TAP")
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: c.question, Previous: PreviousTurn{Text: prev, Personal: true}})
			require.NoError(t, err)
			require.Equal(t, IntentAssignment, out.Plan)
			require.Contains(t, out.Canned, c.want)
			require.EqualValues(t, 1, ctl.Decisions())
			require.Zero(t, r.g.calls.Load())
		})
	}
}

func TestD2aScheduleRoomAndNoGeneration(t *testing.T) {
	r, _ := directRig(t)
	text := "Phòng thi cuối kỳ ở đâu?"
	useRoute(t, r, "Câu này: "+text, "LICH")
	r.a.RoutedSchedule = func(_ context.Context, tc TrustedContext, days int, exam bool) (Facts, bool, error) {
		require.Equal(t, r.tc, tc)
		require.Equal(t, 14, days)
		require.True(t, exam)
		return Facts{"events": []map[string]any{{"title": "Thi cuối kỳ", "starts": "21/12 · 08:00", "location": "B302"}}}, true, nil
	}
	out := r.respond(t, text)
	require.Equal(t, IntentUpcoming, out.Plan)
	require.Contains(t, out.Canned, "Thi cuối kỳ: 21/12 · 08:00 · B302")
	require.Zero(t, r.g.calls.Load())
}

func TestD2aNeverCarriesPreviousCrisis(t *testing.T) {
	r, _ := directRig(t)
	text := "Bài kiểm tra số 9 em được mấy điểm?"
	ctl := useRoute(t, r, "Câu này: "+text, "DIEM_BAI_THI")
	out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, Previous: PreviousTurn{Text: "Em không muốn sống nữa"}})
	require.NoError(t, err)
	require.Equal(t, IntentExamScore, out.Plan)
	require.Contains(t, out.Canned, "8,5/10")
	require.Zero(t, r.g.calls.Load())
	require.EqualValues(t, 1, ctl.Decisions())
}
