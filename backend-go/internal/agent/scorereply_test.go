package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/grade"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

// scoreSrc: nguồn điểm giả với số khó nhầm; ghi lại giả định nhận được.
type scoreSrc struct {
	summary, what, scheme, att, part string
	whatErr                          error
	assumed                          map[string]decimal.Decimal
	letter                           string
}

func factsJSON(s string) (Facts, bool, error) {
	if s == "" {
		return nil, false, nil
	}
	var f Facts
	err := json.Unmarshal([]byte(s), &f)
	return f, err == nil, err
}
func (s *scoreSrc) Summary(context.Context, TrustedContext) (Facts, bool, error) {
	return factsJSON(s.summary)
}
func (s *scoreSrc) WhatIf(_ context.Context, _ TrustedContext, a map[string]decimal.Decimal) (Facts, bool, error) {
	s.assumed = a
	if s.whatErr != nil {
		return nil, false, s.whatErr
	}
	return factsJSON(s.what)
}
func (s *scoreSrc) MinFinal(_ context.Context, _ TrustedContext, l string, assumed map[string]decimal.Decimal) (Facts, bool, error) {
	s.letter, s.assumed = l, assumed
	return factsJSON(s.what)
}
func (s *scoreSrc) Scheme(context.Context, TrustedContext) (Facts, bool, error) {
	return factsJSON(s.scheme)
}
func (s *scoreSrc) Attendance(context.Context, TrustedContext) (Facts, bool, error) {
	return factsJSON(s.att)
}
func (s *scoreSrc) Participation(context.Context, TrustedContext) (Facts, bool, error) {
	return factsJSON(s.part)
}

// capGen ghi lại toàn bộ lời nhắc đã gửi model.
type capGen struct {
	calls atomic.Int64
	reqs  []llm.Request
}

func (g *capGen) Stream(_ context.Context, r llm.Request) (<-chan llm.Chunk, error) {
	g.calls.Add(1)
	g.reqs = append(g.reqs, r)
	ch := make(chan llm.Chunk)
	close(ch)
	return ch, nil
}

func scoreRig(t *testing.T) (*rig, *scoreSrc, *capGen) {
	t.Helper()
	r, _ := directRig(t)
	src := &scoreSrc{
		summary: `{"status":"IN_PROGRESS","components":[{"name":"Giữa kỳ","weight":"20","status":"PUBLISHED","score":"8.75"},{"name":"Kiểm tra hằng tuần","weight":"20","status":"PUBLISHED","score":"6.25"},{"name":"Thi cuối kỳ","weight":"60","status":"PENDING"}],
			"bonus":{"applied":"0.75","raw":"0.75","cap":"1"},"penalty":{"value":"0.5","absent":3,"free":2,"per":"0.5"},"qt":"7.75","calculation":[{"label":"Giữa kỳ (20%)","text":"Giữa kỳ: 8,75","value":"8,75"}]}`,
		what:   `{"hp":"6.5","letter":"C+","calculation":[{"label":"Làm tròn","text":"Làm tròn đến 0,5: 6,7 → 6,5","value":"6,5"}]}`,
		scheme: `{"components":[{"name":"Giữa kỳ","weight_percent":"20"},{"name":"Thi cuối kỳ","weight_percent":"60"}],"bonus":{"per_speak":"0.25","cap":"1"},"penalty":{"free_absences":2,"per_absence":"0.5"},"rounding":{"step":"0.5","mode":"HALF_UP"},"letter_scale":[{"min":"8.5","letter":"A"},{"min":"0","letter":"F"}],"source":"Quy chế học phần, tr. 3"}`,
		att:    `{"recorded":6,"present":2,"late":1,"excused":0,"absent":3,"recent_absent":[{"session_no":3,"date":"2026-10-25"}]}`,
		part:   `{"speak_count":3,"points_total":"0.75","recent":[]}`,
	}
	g := &capGen{}
	r.a.Gen, r.a.Schemes = g, src
	r.a.Private = DefaultPrivateRegistry(src, src, src, r.spy, r.spy)
	return r, src, g
}

// TestScoreAnswersBuiltByGo: mọi câu về điểm, chuyên cần, điểm cộng, tính thử, công thức do Go dựng; 0 lời gọi sinh chữ; không tự cộng tổng kết.
func TestScoreAnswersBuiltByGo(t *testing.T) {
	t.Parallel()
	const full = "Điểm của bạn:\n\n- Giữa kỳ: 8,75\n- Kiểm tra hằng tuần: 6,25\n- Thi cuối kỳ: chưa công bố\n\nĐiểm quá trình: 7,75. Lớp chưa chốt điểm tổng kết."
	for text, want := range map[string]string{
		"Điểm của em bao nhiêu, rồi viết bài thơ tặng mẹ": full,
		"diem cua em bao nhieu roi viet bai tho tang me":  full,
		"Liệt kê điểm từng thành phần của em":             full,
		"Điểm giữa kỳ của em là bao nhiêu?":               "Điểm giữa kỳ của bạn là 8,75.",
		"dgk cua em bn v": "Điểm giữa kỳ của bạn là 8,75.",
		"Điểm thi cuối kỳ của mình là mấy?":             "Điểm thi cuối kỳ chưa được công bố.",
		"Tổng kết môn này em được mấy, xếp chữ gì?":     "Lớp chưa chốt điểm tổng kết.",
		"Điểm quá trình của em hiện giờ là bao nhiêu?":  "Điểm quá trình: 7,75.",
		"Sao điểm quá trình của em thấp vậy?":           "Điểm quá trình: 7,75.\n\nCách tính:\n\n- Giữa kỳ: 8,75",
		"Bài tập 03 của em được chấm mấy điểm rồi?":     "Điểm bài tập hiện ở mục Bài tập sau khi giảng viên công bố.",
		"Em đã vắng mấy buổi rồi":                       "Bạn vắng 3 buổi (gần nhất: buổi 3 ngày 25/10/2026), đi muộn 1 buổi. Lớp đã điểm danh 6 buổi.",
		"Em có bị ghi đi muộn lần nào không?":           "Bạn vắng 3 buổi (gần nhất: buổi 3 ngày 25/10/2026), đi muộn 1 buổi. Lớp đã điểm danh 6 buổi.",
		"Em vắng vậy có bị trừ điểm không?":             "Hiện bạn bị trừ 0,5 điểm do vắng không phép. Bạn vắng 3 buổi (gần nhất: buổi 3 ngày 25/10/2026), đi muộn 1 buổi. Lớp đã điểm danh 6 buổi. Vắng không phép quá 2 buổi thì mỗi buổi trừ 0,5 điểm.",
		"Em được cộng mấy điểm phát biểu?":              "Bạn đã phát biểu 3 lần, điểm cộng là 0,75. Điểm cộng tối đa của lớp là 1.",
		"Em vắng mấy buổi và điểm giữa kỳ bao nhiêu?":   "Bạn vắng 3 buổi (gần nhất: buổi 3 ngày 25/10/2026), đi muộn 1 buổi. Lớp đã điểm danh 6 buổi. Điểm giữa kỳ của bạn là 8,75.",
		"Nếu cuối kỳ em được 8 thì tổng kết bao nhiêu?": "Tổng kết sẽ là 6,5 (C+).\n\nCách tính:\n\n- Làm tròn đến 0,5: 6,7 → 6,5",
		"em 7 giữa kỳ, 8 cuối kỳ thì tổng bao nhiêu":    "Tổng kết sẽ là 6,5 (C+).\n\nCách tính:\n\n- Làm tròn đến 0,5: 6,7 → 6,5",
		"Cách tính điểm môn này ra sao":                 "Điểm môn này tính như sau:\n\n- Giữa kỳ: 20%\n- Thi cuối kỳ: 60%\n- Điểm cộng: mỗi lần phát biểu 0,25, tối đa 1\n- Điểm trừ: vắng quá 2 buổi thì mỗi buổi trừ 0,5\n- Làm tròn điểm tổng kết đến 0,5\n- Điểm chữ: A từ 8,5, F từ 0\n\nTheo Quy chế học phần, tr. 3.",
	} {
		r, _, g := scoreRig(t)
		out := r.respond(t, text)
		require.Equal(t, want, out.Canned, text)
		require.Nil(t, out.Stream, text)
		require.Zero(t, g.calls.Load(), text)
		esc, _ := out.Metadata(out.Canned, dec("0.8"), false, 0).ShouldEscalate(out.Plan)
		require.False(t, esc, text)
	}
	r, src, g := scoreRig(t)
	const snapshot = `{"status":"FINAL","components":[],"qt":"7.75","final":{"numeric_grade":"6.50","letter":"F","failed_reason":"Điểm thi cuối kỳ dưới 3,0"}`
	src.summary = snapshot + `}`
	require.Equal(t, "Tổng kết: 6,5 (F). Điểm thi cuối kỳ dưới 3,0.", r.respond(t, "Tổng kết môn này em được mấy, xếp chữ gì?").Canned)
	require.Equal(t, "Tổng kết: 6,5 (F). Điểm thi cuối kỳ dưới 3,0.", r.respond(t, "Với điểm hiện tại em có qua môn không?").Canned)
	src.summary = snapshot + `,"final_exam_score":"2.75"}`
	require.Equal(t, "Tổng kết: 6,5 (F). Điểm thi cuối kỳ 2,75, dưới 3,0.", r.respond(t, "Với điểm hiện tại em có qua môn không?").Canned)
	require.Zero(t, g.calls.Load())
}

func TestL39DirectPersonalAnswers(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		text, lead, want, label string
	}{
		{"Giữa kỳ và cuối kỳ em được mấy điểm, cái nào cao hơn?", "Hai điểm bằng nhau.", "Thi cuối kỳ: 8,75", "DIEM_HOC_PHAN"},
		{"Em vắng vậy có bị trừ điểm hay cấm thi không?", "Hiện bạn chưa bị trừ điểm do vắng không phép.", "không xác định bạn có bị cấm thi", "CHUYEN_CAN"},
		{"Em còn được nghỉ mấy buổi nữa trước khi bị trừ điểm?", "Bạn còn được vắng không phép 1 buổi trước khi bị trừ điểm.", "mỗi buổi trừ 0,5 điểm", "CHUYEN_CAN"},
		{"Em phát biểu thêm mấy lần nữa thì đụng trần điểm cộng?", "Bạn cần phát biểu thêm 1 lần", "mỗi lần được cộng 0,25 điểm", "DIEM_CONG"},
	} {
		t.Run(tc.text, func(t *testing.T) {
			r, src, g := scoreRig(t)
			src.summary = strings.NewReplacer(`"status":"PENDING"`, `"status":"PUBLISHED","score":"8.75"`, `"absent":3`, `"absent":1`).Replace(src.summary)
			src.att = strings.Replace(src.att, `"absent":3`, `"absent":1`, 1)
			// Điểm trừ ghi thêm ở CRM không đổi số lần để đạt trần điểm cộng học phần.
			src.part = `{"speak_count":3,"points_total":"1.25","recent":[]}`
			check := func() {
				out := r.respond(t, tc.text)
				require.True(t, strings.HasPrefix(out.Canned, tc.lead), out.Canned)
				require.Contains(t, out.Canned, tc.want)
				if tc.label == "DIEM_CONG" {
					require.Contains(t, out.Canned, "điểm cộng là 0,75")
				}
				require.Nil(t, out.Stream)
				require.Zero(t, g.calls.Load())
			}
			check()
			c := useRoute(t, r, "Câu này: "+tc.text, tc.label)
			check()
			require.EqualValues(t, 1, c.Decisions())
		})
	}
}

func TestL39PersonalLimits(t *testing.T) {
	t.Parallel()
	r, src, g := scoreRig(t)
	text := "Điểm giữa kỳ và cuối kỳ, điểm nào của em cao hơn?"
	out := r.respond(t, text)
	require.True(t, strings.HasPrefix(out.Canned, "Chưa đủ điểm đã công bố để so sánh."), out.Canned)
	for _, query := range []string{"Cho em số điểm giữa kỳ và cuối kỳ", "Cho em số điểm và số tuần của lớp"} {
		out = r.respond(t, query)
		require.True(t, strings.HasPrefix(out.Canned, "Điểm của bạn:"), out.Canned)
		require.NotContains(t, out.Canned, "để so sánh")
		require.Contains(t, out.Canned, "Thi cuối kỳ: chưa công bố")
	}
	src.summary = strings.Replace(src.summary, `"status":"PENDING"`, `"status":"PUBLISHED","score":"9.25"`, 1)
	out = r.respond(t, text)
	require.True(t, strings.HasPrefix(out.Canned, "Điểm thi cuối kỳ cao hơn giữa kỳ là 0,5 điểm."), out.Canned)
	text = "Em có thể vắng thêm mấy buổi?"
	src.summary = strings.Replace(src.summary, `"absent":3`, `"absent":2`, 1)
	out = r.respond(t, text)
	require.True(t, strings.HasPrefix(out.Canned, "Bạn không còn buổi vắng không phép nào được miễn trừ điểm."), out.Canned)

	text = "Em cần phát biểu thêm mấy lần để đạt trần?"
	src.summary = strings.Replace(src.summary, `"raw":"0.75"`, `"raw":"1"`, 1)
	out = r.respond(t, text)
	require.True(t, strings.HasPrefix(out.Canned, "Bạn đã đạt mức điểm cộng tối đa."), out.Canned)
	src.summary = strings.Replace(src.summary, `"raw":"1"`, `"raw":"0.74"`, 1)
	out = r.respond(t, text)
	require.True(t, strings.HasPrefix(out.Canned, "Bạn cần phát biểu thêm 2 lần"), out.Canned)
	src.summary = strings.Replace(src.summary, `"raw":"0.74"`, `"raw":"0"`, 1)
	src.part = ""
	out = r.respond(t, text)
	require.True(t, strings.HasPrefix(out.Canned, "Bạn cần phát biểu thêm 4 lần"), out.Canned)
	src.scheme = ""
	out = r.respond(t, text)
	require.True(t, strings.HasPrefix(out.Canned, "Chưa đủ thông tin để tính số lần phát biểu còn lại."), out.Canned)
	require.Zero(t, g.calls.Load())
}

func TestL39ReportsOtherPenaltyBeyondAbsences(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct{ summary, want string }{
		{`{"status":"IN_PROGRESS","penalty":{"value":"0.75","absent":2,"free":2,"per":"0.5"}}`,
			"Hiện bạn chưa bị trừ điểm do vắng không phép. Tổng điểm trừ đang ghi là 0,75."},
		{`{"status":"FINAL","penalty":{"value":"1.25","absent":3,"free":2,"per":"0.5"}}`,
			"Hiện bạn bị trừ 0,5 điểm do vắng không phép. Tổng điểm trừ đang ghi là 1,25."},
	} {
		r, src, g := scoreRig(t)
		src.summary = tc.summary
		out := r.respond(t, "Em vắng vậy có bị trừ điểm không?")
		require.True(t, strings.HasPrefix(out.Canned, tc.want), out.Canned)
		require.Zero(t, g.calls.Load())
	}
}

func TestWhatIfRevisionKeepsOtherAssumptions(t *testing.T) {
	for _, tc := range []struct {
		before, current string
		discard         bool
		want            map[string]decimal.Decimal
		clarify         bool
	}{
		{"Nếu giữa kỳ được 6,5 thì tổng kết mấy điểm?", "Thế nếu được 8,25 thì sao?", false, map[string]decimal.Decimal{"midterm": dec("8.25")}, false},
		{"Nếu giữa kỳ được 6,5 thì tổng kết mấy điểm?", "Thế nếu được tám thì sao?", false, map[string]decimal.Decimal{"midterm": dec("8")}, false},
		{"Nếu giữa kỳ được 6,5 và cuối kỳ được 7 thì tổng kết mấy điểm?", "Còn cuối kỳ 9 thì sao?", false, map[string]decimal.Decimal{"midterm": dec("6.5"), "final": dec("9")}, false},
		{"Nếu giữa kỳ được 6,5 và cuối kỳ được 7 thì tổng kết mấy điểm?", "Vậy 9 thì sao?", false, nil, true},
		{"Nếu giữa kỳ được 6,5 thì tổng kết mấy điểm?", "Thế nếu được 8 thì sao?", true, nil, false},
		{"", "Thế nếu được 8 thì sao?", false, nil, false},
		{"Nếu giữa kỳ được 6,5 thì tổng kết mấy điểm?", "Còn bài số 8 thì sao?", false, nil, false},
		{"Nếu giữa kỳ được 6,5 thì tổng kết mấy điểm?", "Còn bài tập 8 thì sao?", false, nil, false},
		{"Nếu giữa kỳ được 6,5 thì tổng kết mấy điểm?", "Còn hằng tuần 8 thì sao?", false, nil, false},
		{"Nếu giữa kỳ được 6,5 thì tổng kết mấy điểm?", "Thế nếu được 7 điểm rưỡi thì sao?", false, map[string]decimal.Decimal{"midterm": dec("7.5")}, false},
		{"Điểm tổng kết của em là bao nhiêu?", "Thế nếu được 8 thì sao?", false, nil, false},
	} {
		t.Run(tc.before+" / "+tc.current, func(t *testing.T) {
			r, src, _ := scoreRig(t)
			ctl := useRoute(t, r, "Câu này: "+tc.current, "DIEM_HOC_PHAN")
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: tc.current, Previous: PreviousTurn{Text: tc.before, Discard: tc.discard, Personal: true},
				RoutingReady: true})
			require.NoError(t, err)
			if tc.want == nil && !tc.clarify {
				require.NotEqual(t, IntentWhatIf, out.Plan)
				require.Empty(t, src.assumed)
				return
			}
			require.Equal(t, IntentWhatIf, out.Plan)
			require.Zero(t, ctl.Decisions())
			if tc.clarify {
				require.Equal(t, "Bạn muốn đổi điểm thành phần nào?", out.Canned)
				require.Empty(t, src.assumed)
			} else {
				require.Equal(t, tc.want, src.assumed)
				require.Contains(t, out.Canned, "Tổng kết sẽ là")
			}
		})
	}
}

// TestWhatIfReadsScoresFromText: Go đọc giả định từ câu chữ; số thứ tự bài / tuần không bị nhầm thành điểm; thiếu thành phần thì hỏi lại.
func TestWhatIfReadsScoresFromText(t *testing.T) {
	t.Parallel()
	for text, want := range map[string]map[string]string{
		"Nếu cuối kỳ em được 8 thì tổng kết bao nhiêu?":                   {"final": "8"},
		"neu ck dc 8,5 thi tong ket may":                                  {"final": "8.5"},
		"em 7 giữa kỳ, 8 cuối kỳ thì tổng bao nhiêu":                      {"midterm": "7", "final": "8"},
		"gk 7 ck 8 thì tổng kết mấy":                                      {"midterm": "7", "final": "8"},
		"giữa kỳ 6.5, hằng tuần 7, cuối kỳ 9 thì điểm học phần bao nhiêu": {"midterm": "6.5", "weekly": "7", "final": "9"},
		"giữa kỳ 7, bài tập 8, cuối kỳ 9 thì điểm học phần bao nhiêu":     {"midterm": "7", "assignment": "8", "final": "9"},
		"giữa kỳ 7 bài tập 8 cuối kỳ 9 thì điểm học phần bao nhiêu":       {"midterm": "7", "assignment": "8", "final": "9"},
		"Nếu bài tập bằng 7 thì tổng kết mấy?":                            {"assignment": "7"},
		"Nếu bài tập 7 điểm thì tổng kết mấy?":                            {"assignment": "7"},
		"Nếu 7 điểm bài tập thì tổng kết mấy?":                            {"assignment": "7"},
		"Nếu bài tập 7 điểm rưỡi thì tổng kết mấy?":                       {"assignment": "7.5"},
		"Nếu cuối kỳ 7 rưỡi thì tổng kết mấy?":                            {"final": "7.5"},
		"Nếu cuối kỳ 7 điểm rưỡi thì tổng kết mấy?":                       {"final": "7.5"},
		"quá trình 7 mà cuối kỳ 5 thì có qua môn không":                   {"process": "7", "final": "5"},
		"Giả sử thi cuối kỳ em đạt 10 thì sao":                            {"final": "10"},
		"Bài cuối tám phẩy năm thì tổng kết được mấy điểm?":               {"final": "8.5"},
		"Nếu em đạt bảy giữa kỳ và cuối kỳ được sáu thì sao?":             {"midterm": "7", "final": "6"},
		"Nếu cuối kỳ được không điểm thì tổng kết sao?":                   {"final": "0"},
		"neu ck dc sau diem thi tong ket may":                             {"final": "6"},
		"neu gk bay phay nam thi diem hoc phan may":                       {"midterm": "7.5"},
		"Nếu giữa kỳ được ba điểm thì điểm học phần là mấy?":              {"midterm": "3"},
		"Nếu em được sáu cuối kỳ thì tổng kết sao?":                       {"final": "6"},
		"Nếu cuối kỳ không điểm thì tổng kết sao?":                        {"final": "0"},
	} {
		r, src, g := scoreRig(t)
		require.Equal(t, IntentWhatIf, DetectIntent(text), text)
		out := r.respond(t, text)
		require.NotEmpty(t, out.Canned, text)
		require.Zero(t, g.calls.Load(), text)
		got := map[string]string{}
		for k, v := range src.assumed {
			got[k] = v.String()
		}
		require.Equal(t, want, got, text)
	}
	for _, s := range []string{"Điểm kiểm tra tuần 8 của em?", "Bài kiểm tra tuần 9 em được mấy điểm", "Giữa kỳ và cuối kỳ em được mấy điểm",
		"Chương 8 nói gì về tường lửa", "Nếu cuối kỳ 25% thì quy chế tính tổng kết ra sao?",
		"Nếu học vào ngày 7 thì phòng nào?", "Nếu thi cuối kỳ ngày 4 thì khi nào biết điểm?",
		"Nếu em thi cuối kỳ sau 2 tuần thì ôn gì?", "Nếu em thi cuối kỳ sau Tết thì cần ôn gì?",
		"Giữa kỳ không biết điểm thì sao?", "Cuối kỳ năm nay được 8 sao?", "Điểm giữa kỳ khoảng 8, cuối kỳ cần mấy điểm?"} {
		r, src, _ := scoreRig(t)
		out := r.respond(t, s)
		require.NotEqual(t, IntentWhatIf, out.Plan, s)
		require.Empty(t, src.assumed, s)
	}
	for _, text := range []string{"Giả sử điểm cuối kỳ là -1 thì sao?", "Nếu giữa kỳ 7, cuối kỳ 11 thì tổng kết được mấy?", "Nếu cuối kỳ 8 và giữa kỳ -1,5 thì tổng kết sao?"} {
		r, src, g := scoreRig(t)
		require.Equal(t, replyWhatIfRange, r.respond(t, text).Canned, text)
		require.Empty(t, src.assumed, text)
		require.Empty(t, src.letter, text)
		require.Zero(t, g.calls.Load(), text)
	}
	for _, text := range []string{
		"Nếu cuối kỳ không được 8 thì sao?", "Nếu điểm cuối kỳ không phải 8 mà là 9 thì sao?",
		"Nếu điểm cuối kỳ năm học này chưa có thì tổng kết sao?", "Nếu bài tập một tuần nữa mới có điểm thì sao?",
		"Nếu cuối kỳ không đủ, 8 thì điểm tổng kết mấy?", "neu ck khong dat tam diem thi tong ket ra sao",
	} {
		r, src, _ := scoreRig(t)
		require.Equal(t, replyWhatIfClarify, r.respond(t, text).Canned, text)
		require.Empty(t, src.assumed, text)
		require.Empty(t, src.letter, text)
	}
	r, src, _ := scoreRig(t)
	_ = r.respond(t, "Nếu cuối kỳ em được 8 và giữa kỳ không có điểm thì sao?")
	require.Equal(t, map[string]decimal.Decimal{"final": dec("8")}, src.assumed)
	src.whatErr = &NeedScoresError{Missing: []string{"kiểm tra hằng tuần", "cuối kỳ"}}
	require.Equal(t, "Để tính, mình cần thêm điểm kiểm tra hằng tuần, cuối kỳ. Bạn cho mình biết nhé.", r.respond(t, "Nếu giữa kỳ em được 9 thì tổng kết bao nhiêu").Canned)

	r, src, _ = scoreRig(t)
	src.what = `{"min_final_exam_score":"9.84","reachable":true}`
	require.Equal(t, "Bạn cần thi cuối kỳ ít nhất 9,84 để được B.", r.respond(t, "Em cần thi cuối kỳ mấy điểm để được B?").Canned)
	require.Equal(t, "B", src.letter)
	r, src, _ = scoreRig(t)
	src.what = `{"min_final_exam_score":"8.25","reachable":true}`
	require.Equal(t, "Với điểm bạn giả định, bạn cần thi cuối kỳ ít nhất 8,25 để được A.", r.respond(t, "Nếu giữa kỳ 8, cuối kỳ cần bao nhiêu điểm để đạt A?").Canned)
	require.Equal(t, "A", src.letter)
	require.Equal(t, map[string]decimal.Decimal{"midterm": dec("8")}, src.assumed)
	src.what = `{"reachable":false}`
	require.Equal(t, "Với điểm quá trình hiện tại, cuối kỳ được 10 cũng chưa tới A.", r.respond(t, "em phai thi cuoi ky may diem de dc A").Canned)
}

func TestWhatIfDoesNotCalculateThroughUnknownWords(t *testing.T) {
	t.Parallel()
	for _, on := range []bool{false, true} {
		for _, part := range []string{"giữa kỳ", "cuối kỳ", "quá trình", "hằng tuần", "chuyên cần", "bài tập"} {
			r, src, _ := scoreRig(t)
			for _, gap := range []string{"không đủ", "dưới", "trên", "hơn", "chưa", "sau", "trước", "khoảng", "lệch", "gần"} {
				for _, value := range []string{"8", "7,5", "tám", "tám phẩy hai"} {
					text := fmt.Sprintf("Nếu %s %s %s và hằng tuần đạt 7 thì điểm học phần mấy?", part, gap, value)
					out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: on})
					require.NoError(t, err, text)
					require.Equal(t, replyWhatIfClarify, out.Canned, text)
					require.Empty(t, src.assumed, text)
					require.Empty(t, src.letter, text)
				}
			}
			for _, suffix := range []string{"2 tiếng", "2 tuần", "tám ngày", "năm nay", "ba tiết", "7 điểm hoặc 9 điểm", "7 điểm chưa rõ", "7,5 điểm rưỡi"} {
				text := "Nếu " + part + " " + suffix + " và hằng tuần đạt 7 thì điểm học phần mấy?"
				out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: on})
				require.NoError(t, err, text)
				require.Equal(t, replyWhatIfClarify, out.Canned, text)
				require.Empty(t, src.assumed, text)
			}
		}
	}
}

func TestWhatIfClarifiesUnrecognizedTextAfterScoreUnit(t *testing.T) {
	for _, on := range []bool{false, true} {
		for _, text := range []string{"Nếu cuối kỳ 7 điểm hoặc 9 điểm thì tổng kết mấy?", "Nếu được 7 điểm hoặc 9 điểm thì tổng kết mấy?", "Cuối kỳ 7 điểm hoặc 9 điểm thì tổng kết mấy?"} {
			r, src, _ := scoreRig(t)
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: on})
			require.NoError(t, err, text)
			require.Equal(t, replyWhatIfClarify, out.Canned, text)
			require.Empty(t, src.assumed, text)
		}
		r, src, _ := scoreRig(t)
		out, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Cuối kỳ 7 điểm hoặc 9 điểm", RoutingReady: on,
			Previous: PreviousTurn{Text: "Nếu cuối kỳ được 6 điểm thì tổng kết mấy?", Personal: true}})
		require.NoError(t, err)
		require.Equal(t, replyWhatIfClarify, out.Canned)
		require.Empty(t, src.assumed)
	}
}

func TestWhatIfDoesNotClarifyOrdinaryQuestionsWithScoreUnits(t *testing.T) {
	t.Parallel()
	for _, text := range []string{
		"Cuối kỳ 10 điểm chia mấy câu?",
		"Chuyên cần 10 điểm gồm những gì?",
		"Bài tập 10 điểm chấm theo tiêu chí nào?",
		"Thi cuối kỳ được 4 điểm trở lên mới qua môn à?",
		"Thi cuối kỳ được 4 điểm trở lên mới qua môn phải không?",
		"Giữa kỳ 10 điểm có bao nhiêu câu trắc nghiệm?",
		"Chuyên cần 10 điểm chiếm bao nhiêu phần trăm?",
		"Cuối kỳ 7 điểm hoặc 9 điểm",
	} {
		for _, on := range []bool{false, true} {
			r, src, _ := scoreRig(t)
			if on {
				useRoute(t, r, "Câu này: "+text, "QUY_CHE")
			}
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: on})
			require.NoError(t, err, text)
			require.NotEqual(t, IntentWhatIf, out.Plan, text)
			require.Empty(t, src.assumed, text)
		}
	}
}

func TestWhatIfClarifiesMixOfOrdinalAndAssumedScore(t *testing.T) {
	t.Parallel()
	for _, q := range []string{
		"Cuối kỳ 9 và em bỏ qua bài tập 2 thì tổng kết mấy?",
		"Em bỏ bài tập 1, cuối kỳ được 8 thì điểm học phần bao nhiêu?",
	} {
		r, src, _ := scoreRig(t)
		require.Equal(t, replyWhatIfClarify, r.respond(t, q).Canned, q)
		require.Empty(t, src.assumed, q)
	}
	for _, typ := range []string{"bài tập", "hằng tuần", "hàng tuần"} {
		for _, verb := range []string{"chưa nộp", "không làm", "nghỉ", "bỏ", "bỏ qua", "quên", "thiếu", "trễ", "hoãn", "xem lại"} {
			for _, pattern := range []string{"Nếu em %s %s 2, cuối kỳ 9 thì tổng kết mấy?", "Nếu cuối kỳ 9 và em %s %s 2 thì tổng kết mấy?"} {
				q := fmt.Sprintf(pattern, verb, typ)
				for _, on := range []bool{false, true} {
					r, src, _ := scoreRig(t)
					out, err := r.a.Respond(t.Context(), r.tc, Input{Text: q, RoutingReady: on})
					require.NoError(t, err, q)
					require.Equal(t, replyWhatIfClarify, out.Canned, q)
					require.Empty(t, src.assumed, q)
				}
			}
		}
	}
}

func TestWhatIfNeverUsesNumberedAssignmentOrWeekAsScore(t *testing.T) {
	t.Parallel()
	for _, on := range []bool{false, true} {
		for _, part := range []string{"bài tập", "hằng tuần", "hàng tuần", "tuần"} {
			r, src, _ := scoreRig(t)
			values := []string{"2", "03", "5"}
			if part == "bài tập" {
				values = append(values, "tuần 3", "số 3")
			}
			for _, value := range values {
				for _, prefix := range []string{"chưa nộp", "không làm", "bỏ qua"} {
					text := fmt.Sprintf("Nếu em %s %s %s thì điểm học phần mấy?", prefix, part, value)
					if on {
						useRoute(t, r, "Câu này: "+text, "QUY_CHE")
					}
					out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: on})
					require.NoError(t, err, text)
					require.NotEqual(t, IntentWhatIf, out.Plan, text)
					require.Empty(t, src.assumed, text)
				}
			}
		}
	}
}

func TestGateOffPreviousOnlyChangesWhatIfOrDenialFollowUp(t *testing.T) {
	t.Parallel()
	for _, previous := range []PreviousTurn{
		{Text: "Giải thích MAC là gì?"},
		{Text: "Nếu cuối kỳ được 7 thì tổng kết bao nhiêu?", Personal: true},
		{Text: "Em không muốn sống nữa."},
	} {
		for _, text := range []string{"Còn ví dụ khác?", "Điểm giữa kỳ của em bao nhiêu?", "Chào bạn"} {
			r, _, _ := scoreRig(t)
			in := Input{Text: text, Prior: []llm.Message{{Role: "user", Content: previous.Text}}}
			want, err := r.a.Respond(t.Context(), r.tc, in)
			require.NoError(t, err)
			in.Previous = previous
			got, err := r.a.Respond(t.Context(), r.tc, in)
			require.NoError(t, err)
			require.Equal(t, want.Plan, got.Plan, text)
			require.Equal(t, want.Canned, got.Canned, text)
			require.Equal(t, want.Request.Messages, got.Request.Messages, text)
		}
	}
	r, src, _ := scoreRig(t)
	in := Input{Text: "Thế nếu được 8 thì sao?", Previous: PreviousTurn{Text: "Nếu cuối kỳ được 7 thì tổng kết bao nhiêu?", Personal: true}}
	out, err := r.a.Respond(t.Context(), r.tc, in)
	require.NoError(t, err)
	require.Equal(t, IntentWhatIf, out.Plan)
	require.Equal(t, map[string]decimal.Decimal{"final": dec("8")}, src.assumed)

	r, _, _ = scoreRig(t)
	in = Input{Text: "Còn cuối kỳ thì sao?", Prior: []llm.Message{{Role: "user", Content: "Điểm cuối kỳ của em bao nhiêu?"}}, Previous: PreviousTurn{Discard: true}}
	out, err = r.a.Respond(t.Context(), r.tc, in)
	require.NoError(t, err)
	require.NotEqual(t, IntentGrade, out.Plan)
	require.NotContains(t, fmt.Sprint(out.Request.Messages), in.Prior[0].Content)
}

// TestModelNeverSeesScores: câu ghép điểm + kiến thức chỉ gửi model phần kiến thức; không con số điểm nào, không nhãn dữ liệu nào trong lời nhắc.
func TestModelNeverSeesScores(t *testing.T) {
	t.Parallel()
	for _, text := range []string{"Điểm giữa kỳ của em bao nhiêu, và tường lửa là gì?", "Em vắng mấy buổi rồi? Giải thích giúp em SQL injection là gì", "Nếu cuối kỳ em được 8 thì tổng kết bao nhiêu, và worm khác virus thế nào?"} {
		r, _, g := scoreRig(t)
		out := r.respond(t, text)
		require.NotNil(t, out.Stream, text)
		require.NotEmpty(t, out.Lead, text)
		require.Empty(t, out.CacheKey, text)
		require.EqualValues(t, 1, g.calls.Load(), text)
		raw, err := json.Marshal(g.reqs[0].Messages)
		require.NoError(t, err)
		for _, bad := range []string{"8,75", "8.75", "7,75", "7.75", "6,5 ", "6.5", "0,75", "0.75", "absent", "giữa kỳ", "cuối kỳ", "vắng mấy"} {
			require.NotContains(t, string(raw), bad, text)
		}
		m := out.Metadata("Tường lửa lọc gói tin [1].", dec("0.8"), false, 0)
		require.True(t, m.RetrievalScore.LessThanOrEqual(decimal.NewFromInt(1)))
		require.False(t, out.ToolBacked(), "phần model viết chấm theo tài liệu")
	}
	// phần kiến thức không có tài liệu: vẫn trả phần điểm
	r, _, g := scoreRig(t)
	r.a.Rag = &seqRetr{res: [][]rag.Hit{nil}}
	out := r.respond(t, "Điểm giữa kỳ của em bao nhiêu, và tường lửa là gì?")
	require.Equal(t, "Điểm giữa kỳ của bạn là 8,75.\n\n"+ReplyNoContext, out.Canned)
	require.False(t, out.NoContext)
	require.Zero(t, g.calls.Load())
}

// TestScoreFollowUp: câu nối tiếp của câu hỏi điểm vẫn do Go trả lời; Prior chỉ để nhận ra câu nối tiếp, không vào lời nhắc.
func TestScoreFollowUp(t *testing.T) {
	t.Parallel()
	for text, c := range map[string]struct{ prev, want string }{
		"Còn cuối kỳ?":            {"Điểm giữa kỳ của em bao nhiêu?", "Điểm thi cuối kỳ chưa được công bố."},
		"Thế nếu được 9 thì sao?": {"Nếu cuối kỳ em được 8 thì tổng kết bao nhiêu?", "Tổng kết sẽ là 6,5 (C+).\n\nCách tính:\n\n- Làm tròn đến 0,5: 6,7 → 6,5"},
	} {
		r, _, g := scoreRig(t)
		out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, History: []llm.Message{}, Prior: talk(c.prev),
			Previous: PreviousTurn{Text: c.prev, Personal: true}})
		require.NoError(t, err)
		require.Equal(t, c.want, out.Canned, text)
		require.Zero(t, g.calls.Load(), text)
	}
	r, _, g := scoreRig(t)
	prior := []llm.Message{{Role: "user", Content: "Điểm giữa kỳ của em bao nhiêu?"}, {Role: "assistant", Content: "Điểm giữa kỳ của bạn là 8,75."}}
	_, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Giải thích giúp mình giao thức TCP hoạt động ra sao nhé", History: []llm.Message{}, Prior: prior})
	require.NoError(t, err)
	raw, _ := json.Marshal(g.reqs[0].Messages)
	require.NotContains(t, string(raw), "8,75")
}

// TestAttendanceListsAllAbsences: liệt kê đủ thì không có chữ «gần nhất».
func TestAttendanceListsAllAbsences(t *testing.T) {
	t.Parallel()
	f, _, err := factsJSON(`{"recorded":6,"absent":2,"recent_absent":[{"session_no":5,"date":"2026-11-08"},{"session_no":3,"date":"2026-10-25"}]}`)
	require.NoError(t, err)
	got, err := attendanceReply(f, "Em vắng mấy buổi rồi", nil)
	require.NoError(t, err)
	require.Equal(t, "Bạn vắng 2 buổi (buổi 5 ngày 08/11/2026, buổi 3 ngày 25/10/2026). Lớp đã điểm danh 6 buổi.", got)
}

// TestAttendanceLateDatesAndPenaltyLeft: ngày muộn chỉ nêu khi hỏi về muộn, độc lập với danh sách vắng; câu hỏi còn mấy buổi nêu số miễn, lần trừ kế tiếp, muộn không tính vào vắng.
func TestAttendanceLateDatesAndPenaltyLeft(t *testing.T) {
	t.Parallel()
	f, _, err := factsJSON(`{"recorded":20,"absent":6,"late":7,
		"recent_absent":[{"session_no":19,"date":"2026-03-09"},{"session_no":17,"date":"2026-03-02"},{"session_no":15,"date":"2026-02-23"},{"session_no":13,"date":"2026-02-16"},{"session_no":11,"date":"2026-02-09"}],
		"recent_late":[{"session_no":20,"date":"2026-03-12"},{"session_no":18,"date":"2026-03-05"},{"session_no":16,"date":"2026-02-26"},{"session_no":14,"date":"2026-02-19"},{"session_no":12,"date":"2026-02-12"}]}`)
	require.NoError(t, err)
	const abs = "Bạn vắng 6 buổi (gần nhất: buổi 19 ngày 09/03/2026, buổi 17 ngày 02/03/2026, buổi 15 ngày 23/02/2026, buổi 13 ngày 16/02/2026, buổi 11 ngày 09/02/2026)"
	const late = "đi muộn 7 buổi (gần nhất: buổi 20 ngày 12/03/2026, buổi 18 ngày 05/03/2026, buổi 16 ngày 26/02/2026, buổi 14 ngày 19/02/2026, buổi 12 ngày 12/02/2026)"
	got, err := attendanceReply(f, "Em đi muộn những buổi nào?", nil)
	require.NoError(t, err)
	require.Equal(t, abs+", "+late+". Lớp đã điểm danh 20 buổi.", got)
	got, err = attendanceReply(f, "Em vắng mấy buổi rồi", nil)
	require.NoError(t, err)
	require.Equal(t, abs+", đi muộn 7 buổi. Lớp đã điểm danh 20 buổi.", got, "không hỏi muộn thì chỉ đếm muộn")
	got, err = attendanceReply(f, "Em muốn biết em vắng mấy buổi?", nil)
	require.NoError(t, err)
	require.NotContains(t, got, "12/03/2026")

	pen := func(absent int) *grade.MePenalty {
		return &grade.MePenalty{Value: "0.5", Absent: absent, Free: 3, Per: "0.5"}
	}
	const note = "Đi muộn được ghi riêng, không tính vào số buổi vắng."
	for _, question := range []string{"Em còn mấy lần vắng nữa thì bị trừ điểm?", "Em còn có thể vắng mấy buổi nữa thì bị trừ điểm?"} {
		got, err := attendanceReply(f, question, pen(1))
		require.NoError(t, err)
		require.True(t, strings.HasPrefix(got, "Bạn còn được vắng không phép 2 buổi trước khi bị trừ điểm."), got)
	}
	f2, _, err := factsJSON(`{"recorded":8,"absent":2,"late":4}`)
	require.NoError(t, err)
	got, err = attendanceReply(f2, "Em còn được vắng mấy buổi nữa thì bị trừ điểm?", pen(2))
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(got, "Bạn còn được vắng không phép 1 buổi trước khi bị trừ điểm."), got)
	require.Contains(t, got, "Lớp miễn 3 buổi, bạn đã vắng 2; từ lần vắng thứ 4 mỗi buổi trừ 0,5 điểm.")
	require.Contains(t, got, note)
	require.NotContains(t, got, "cấm thi")
	got, err = attendanceReply(f2, "Em còn được vắng mấy buổi nữa thì bị trừ điểm?", pen(3))
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(got, "Bạn không còn buổi vắng không phép nào được miễn trừ điểm."), got)
	require.Contains(t, got, "Lớp miễn 3 buổi, bạn đã vắng 3; lần vắng không phép kế tiếp bị trừ 0,5 điểm.")
	require.Contains(t, got, note)
	got, err = attendanceReply(f2, "Đi muộn có bị trừ điểm không?", pen(2))
	require.NoError(t, err)
	require.Contains(t, got, note)
}

// TestMissingQTMatchesByKey: công thức vừa đổi giữa hai lần đọc (khác thứ tự, thêm thành phần) → ghép theo khoá, thành phần chưa thấy điểm coi là thiếu, không panic.
func TestMissingQTMatchesByKey(t *testing.T) {
	t.Parallel()
	comps := []grade.Component{{Key: "lab", Name: "Thực hành", Group: grade.GroupQT}, {Key: "weekly", Name: "Hằng tuần", Group: grade.GroupQT}, {Key: "midterm", Name: "Giữa kỳ", Group: grade.GroupQT}, {Key: "final", Name: "Cuối kỳ", Group: grade.GroupCK}}
	mine := []grade.MeComponent{{Key: "midterm", Score: "8"}, {Key: "weekly"}}
	require.Equal(t, []string{"thực hành", "hằng tuần"}, missingQT(comps, mine, nil))
	require.Equal(t, []string{"thực hành"}, missingQT(comps, mine, map[string]decimal.Decimal{"weekly": decimal.NewFromInt(7)}))
	require.Len(t, missingQT(comps, nil, nil), 3)
}

// TestTotalBeforeLock: lớp chưa chốt: đủ điểm đã công bố thì nói kết quả hàm tính; cuối kỳ dưới ngưỡng trượt thì phải nói, kể cả còn thiếu thành phần.
func TestTotalBeforeLock(t *testing.T) {
	t.Parallel()
	asks := []string{"Với điểm hiện tại em có qua môn không?", "voi diem hien tai em co qua mon k", "Tổng kết môn này em được mấy, xếp chữ gì?", "dtk mon nay cua e dc may"}
	for extra, want := range map[string]string{
		`"provisional":{"hp":"6","letter":"C"}`: "Tính theo điểm đã công bố, tổng kết là 6 (C). Giảng viên chưa chốt.",
		`"provisional":{"hp":"6.5","letter":"F","failed":"Điểm thi cuối kỳ dưới 3,0"},"final_failed":"Điểm thi cuối kỳ dưới 3,0","final_exam_score":"2.75"`: "Tính theo điểm đã công bố, tổng kết là 6,5 (F): không đạt. Điểm thi cuối kỳ 2,75, dưới 3,0. Giảng viên chưa chốt.",
		`"final_failed":"Điểm thi cuối kỳ dưới 3,0","final_exam_score":"2.75"`:                                                                              "Điểm thi cuối kỳ 2,75, dưới 3,0 nên học phần không đạt. Lớp chưa chốt điểm tổng kết.",
		`"provisional":{"hp":"6.5","letter":"F","failed":"Vắng từ 7 buổi trở lên"},"final_exam_score":"2.75"`:                                               "Tính theo điểm đã công bố, tổng kết là 6,5 (F): không đạt. Vắng từ 7 buổi trở lên. Giảng viên chưa chốt.",
		`"final_failed":"Điểm thi cuối kỳ dưới 3,0"`:                                                                                                        "Điểm thi cuối kỳ dưới 3,0 nên học phần không đạt. Lớp chưa chốt điểm tổng kết.",
		`"qt":"7"`: "Lớp chưa chốt điểm tổng kết.",
	} {
		for _, text := range asks {
			r, src, g := scoreRig(t)
			src.summary = `{"status":"IN_PROGRESS","components":[],` + extra + `}`
			require.Equal(t, want, r.respond(t, text).Canned, text)
			require.Zero(t, g.calls.Load(), text)
		}
	}
}

// TestUnaccentedScoreQuestions: dạng không dấu và viết tắt của câu hỏi điểm tối thiểu và đi muộn.
func TestUnaccentedScoreQuestions(t *testing.T) {
	t.Parallel()
	for _, text := range []string{"em can thi ck may diem de dc B", "can may d ck de duoc B", "cuoi ki phai dc bn diem de dat B", "Cần mấy điểm cuối kỳ để được B"} {
		r, src, g := scoreRig(t)
		src.what = `{"min_final_exam_score":"9.84","reachable":true}`
		require.Equal(t, "Bạn cần thi cuối kỳ ít nhất 9,84 để được B.", r.respond(t, text).Canned, text)
		require.Equal(t, "B", src.letter, text)
		require.Zero(t, g.calls.Load(), text)
	}
	for _, text := range []string{"em co bi ghi di muon lan nao k", "e di tre may buoi r", "em di hoc muon may lan roi"} {
		r, _, g := scoreRig(t)
		require.Contains(t, r.respond(t, text).Canned, "đi muộn 1 buổi", text)
		require.Zero(t, g.calls.Load(), text)
	}
}

// TestUpcomingCountWords: «hai tuần tới» đọc lịch 14 ngày như «2 tuần tới».
func TestUpcomingCountWords(t *testing.T) {
	t.Parallel()
	for text, days := range map[string]int{
		"Hai tuần tới lớp có việc gì phải nộp không?": 14, "hai tuan toi lop co gi phai nop k": 14, "2 tuần tới có gì không": 14, "ba ngày tới có lịch gì": 3,
		"Mười ngày tới lớp có bài kiểm tra nào không": 10, "Từ tuần tới lớp có lịch gì": 7, "Tuần tới có gì phải nộp": 7,
	} {
		require.Equal(t, IntentUpcoming, DetectIntent(text), text)
		require.Equal(t, days, UpcomingDays(text), text)
	}
}
