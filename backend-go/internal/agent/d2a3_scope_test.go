package agent

import (
	"bytes"
	"log/slog"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/fake"
	"github.com/edupilot/backend-go/internal/rag"
)

func TestD2a3ScopeBlocksOnlyAcceptedOutsideLabel(t *testing.T) {
	for _, tc := range []struct {
		name, label, want, applied string
		p, scope, cos              float64
	}{
		{"KHAC dưới mốc dù cosine cao", "KHAC", ReplyOffTopic, "KHAC", .50, .049, .8},
		{"KHAC đúng mốc giữ truy xuất", "KHAC", "", "KHAC", .50, .05, .8},
		{"KHAC dưới độ chắc về luật", "KHAC", "", "", .49, .049, .8},
		{"KIEN_THUC phạm vi thấp vẫn dùng nguồn", "KIEN_THUC", "", "KIEN_THUC", .99, .049, .8},
		{"KIEN_THUC thiếu nguồn là M2", "KIEN_THUC", ReplyNoContext, "KIEN_THUC", .99, .049, .15}, // đợt 1: cổng chỉ còn là lưới an toàn GateFloor (0.20)
		{"KIEN_THUC nguồn yếu vẫn để model phán", "KIEN_THUC", "", "KIEN_THUC", .99, .049, .4},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newRig(t, true, 3)
			const q = "Giải thích đạo hàm riêng dùng làm gì?"
			ctl := fake.NewController(fake.Settings{})
			reg := llm.NewStaticRegistry(nil)
			reg.SetDecide(&llm.Target{ProviderID: "dec", Model: llm.FakeDecisionModel, RPM: 100, TPM: 10000, P: fake.NewNamed(ctl, "dec", "")})
			cfg := llm.NewDecisionSnapshot(nil, nil)
			cfg.Set(llm.DecisionConfig{
				Gates:   map[llm.DecideGate]llm.GateCfg{llm.GateRouting: {Enabled: true, Threshold: .50}},
				Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateRouting: {r.tc.CourseID: {}}},
			})
			r.a.An.Decider = llm.New(llm.Options{Registry: reg, Decision: cfg, NoMask: true})
			ctl.AddDecision("Câu này: "+q, routeQID, fake.DecisionRecord{Choice: tc.label, Probabilities: map[string]float64{tc.label: tc.p}})
			ctl.AddDecision("Câu này: "+q, scopeQID, fake.DecisionRecord{Noul: &tc.scope})
			r.r.hits = []rag.Hit{{Cosine: .12}, {Cosine: tc.cos, Title: "Nguồn giả", Text: "Nội dung fixture"}}
			var logs bytes.Buffer
			logger := slog.New(slog.NewJSONHandler(&logs, nil))
			r.a.Log, r.a.An.Log = logger, logger
			out := r.respond(t, q)
			require.Equal(t, tc.want, out.Canned)
			require.Equal(t, tc.want == "", out.Stream != nil)
			if tc.want != "" {
				require.Zero(t, r.g.calls.Load(), "phân biệt lời từ chối ở Go với mã nội bộ từ luồng model")
			}
			require.EqualValues(t, 1, ctl.Decisions())
			require.Contains(t, logs.String(), `"label":"`+tc.label+`"`)
			require.Contains(t, logs.String(), `"applied_label":"`+tc.applied+`"`)
			require.Contains(t, logs.String(), `"best_cosine":`)
			require.NotContains(t, logs.String(), q)
		})
	}
}

func TestD2a3GradeLabelNeedsScoreEvidence(t *testing.T) {
	for _, q := range []string{
		"Neu em nau com thi bo bao nhieu nuoc?",
		"Nếu em nấu cơm thì thêm bao nhiêu nước?",
		"Bài thi tuần 2 ở phòng nào?",
	} {
		r := newRig(t, true, 3)
		ctl := useRoute(t, r, "Câu này: "+q, "DIEM_BAI_THI")
		require.False(t, r.respond(t, q).Plan.Personal(), q)
		require.EqualValues(t, 1, ctl.Decisions())
	}
	r := targetFixture(t)
	require.Contains(t, r.ask(t, "DIEM_BAI_THI", "Bài kiểm tra tuần 9 của em được mấy?"), "«Kiểm tra tuần 9 — Mật mã» của bạn là 6/10")
	for _, q := range []string{"Bài kiểm tra tuần 3 em được mấy?", "Kết quả bài thi của em thế nào?", "Thi giữa kỳ em được bao nhiêu?", "mat ma em dc may d", "Phần chiếm 40% của em bao nhiêu?"} {
		require.True(t, routingGradeRequest(Input{Text: q}), q)
	}
	prev := PreviousTurn{Text: "Điểm bài kiểm tra tuần 2 của em thế nào?"}
	require.True(t, routingGradeRequest(Input{Text: "Còn tuần 4 thì sao?", Previous: prev}))
	prev.Discard = true
	require.False(t, routingGradeRequest(Input{Text: "Còn tuần 4 thì sao?", Previous: prev}))
}

func TestD2a3CalculationWithoutAcademicSignalDoesNotAskGrades(t *testing.T) {
	for _, q := range []string{
		"Mua hai món 65 nghìn và 38 nghìn, tổng bao nhiêu?",
		"Tính dùm em 27 × 4 ra bao nhiêu?",
		"Lệ phí 55000đ cộng 30000đ là bao nhiêu?",
		"Giá hai quyển 28k và 45k tổng cộng bao nhiêu?",
	} {
		r := newRig(t, true, 3)
		ctl := useRoute(t, r, "Câu này: "+q, "DIEM_HOC_PHAN")
		out := r.respond(t, q)
		require.False(t, out.Plan.Personal())
		require.EqualValues(t, 1, ctl.Decisions())
		require.Zero(t, r.spy.grade.Load())
	}
	r, _, _ := scoreRig(t)
	const score = "Điểm học phần 7+1 của em do thành phần nào?"
	useRoute(t, r, "Câu này: "+score, "DIEM_HOC_PHAN")
	require.Equal(t, IntentGrade, r.respond(t, score).Plan)
}
