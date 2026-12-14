package agent

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// countDir đếm số lần đọc điểm bài thi và danh tính đi kèm.
type countDir struct {
	*dir
	exams int
	tcs   []TrustedContext
}

func (c *countDir) ExamScores(ctx context.Context, tc TrustedContext) ([]ExamScore, error) {
	c.exams++
	c.tcs = append(c.tcs, tc)
	return c.dir.ExamScores(ctx, tc)
}

type targetRig struct {
	*rig
	dir     *countDir
	asgn    int
	asgnTCs []TrustedContext
}

// targetFixture: hai nguồn điểm bài, mỗi nguồn có đếm lượt đọc. Bài tập 03 đã công bố, 04 chưa; kiểm tra tuần 4 và 9 đã công bố, hai bài «Ôn tập» trùng tên.
func targetFixture(t *testing.T) *targetRig {
	t.Helper()
	r, d := directRig(t)
	d.exams = []ExamScore{
		{Title: "Kiểm tra tuần 4 — Ôn tập", Score: dec("7.5"), Max: dec("10")},
		{Title: "Kiểm tra tuần 6 — Ôn tập", Score: dec("9"), Max: dec("10")},
		{Title: "Kiểm tra tuần 9 — Mật mã", Score: dec("6"), Max: dec("10")},
	}
	tr := &targetRig{rig: r, dir: &countDir{dir: d}}
	r.a.Dir = tr.dir
	due := time.Date(2026, 12, 20, 3, 0, 0, 0, time.UTC)
	r.a.Assignments = func(_ context.Context, tc TrustedContext) ([]AssignmentFact, error) {
		tr.asgn++
		tr.asgnTCs = append(tr.asgnTCs, tc)
		return []AssignmentFact{
			{Title: "Bài tập 03 — Phân tích sự cố", DueAt: due, Submitted: true, Graded: true, Score: dec("8"), Max: dec("10"), PublishedAt: due},
			{Title: "Bài tập 04 — Phân tích sự cố (nhóm)", DueAt: due, Submitted: true},
		}, nil
	}
	return tr
}

func (tr *targetRig) ask(t *testing.T, label, q string) string {
	t.Helper()
	useRoute(t, tr.rig, "Câu này: "+q, label)
	out := tr.respond(t, q)
	require.Zero(t, tr.g.calls.Load(), q)
	return out.Canned
}

func TestD2a3PickOneItemAcrossSources(t *testing.T) {
	for _, c := range []struct {
		name, label, q string
		want, not      string
		asgn, exams    int
	}{
		{"tuần rõ, nguồn bài tập không có → sang bài thi", "BAI_TAP", "Điểm bài tuần 6 ra sao?", "Điểm bài «Kiểm tra tuần 6 — Ôn tập» của bạn là 9/10", "Bài tập", 1, 1},
		{"nguyên tên phân biệt → bài thi", "BAI_TAP", "Bài về mật mã em được chấm sao rồi?", "«Kiểm tra tuần 9 — Mật mã» của bạn là 6/10", "Bài tập 0", 1, 1},
		{"nêu rõ bài tập: không đọc bài thi", "DIEM_BAI_THI", "Điểm bài tập 3 của em bao nhiêu?", "điểm 8/10", "Kiểm tra", 1, 0},
		{"nêu rõ bài kiểm tra: không đọc bài tập", "BAI_TAP", "Điểm bài kiểm tra tuần 9 của em là mấy?", "6/10", "Bài tập", 0, 1},
		{"bài tập chưa công bố chặn bài thi trùng số", "BAI_TAP", "Điểm bài số 4 của em thế nào?", "Điểm bài này chưa được công bố.", "7,5", 1, 0},
		{"«tuần 4» khớp đúng bài thi tuần 4, không nhầm Bài tập 04", "BAI_TAP", "Điểm bài tuần 4 của em thế nào?", "«Kiểm tra tuần 4 — Ôn tập» của bạn là 7,5/10", "chưa được công bố", 1, 1},
		{"hai bài trùng tên → hỏi lại, không lộ điểm", "BAI_TAP", "Điểm bài ôn tập của em thế nào?", "Có nhiều bài khớp: «Kiểm tra tuần 4 — Ôn tập», «Kiểm tra tuần 6 — Ôn tập»", "/10", 1, 1},
		{"không nêu bài nào: không đọc nguồn kia", "BAI_TAP", "Điểm bài của em thế nào?", "Bài tập của lớp:", "Kiểm tra", 1, 0},
		{"không bài nào khớp: không bịa điểm 0", "BAI_TAP", "Điểm bài số 12 của em thế nào?", "Bài bạn hỏi chưa có điểm công bố.", "0/", 1, 1},
		{"bài thi trước: bài tập cùng số không bị đọc khi bài thi khớp", "DIEM_BAI_THI", "Điểm bài số 9 của em ra sao?", "6/10", "Bài tập", 0, 1},
		{"bài thi trước: không khớp thì sang bài tập", "DIEM_BAI_THI", "Điểm bài số 3 của em ra sao?", "điểm 8/10", "Kiểm tra", 1, 1},
		{"hỏi nộp lúc nào vẫn là luồng bài tập", "BAI_TAP", "Bài tuần 6 em nộp lúc nào?", "Mình chưa tìm thấy bài bạn hỏi", "9/10", 1, 0},
	} {
		t.Run(c.name, func(t *testing.T) {
			tr := targetFixture(t)
			got := tr.ask(t, c.label, c.q)
			require.Contains(t, got, c.want)
			require.NotContains(t, got, c.not)
			require.Equal(t, c.asgn, tr.asgn, "lượt đọc bài tập")
			require.Equal(t, c.exams, tr.dir.exams, "lượt đọc bài thi")
			for _, tc := range append(tr.asgnTCs, tr.dir.tcs...) {
				require.Equal(t, tr.tc, tc, "chỉ đọc theo danh tính của người hỏi")
			}
		})
	}
}

func TestD2a3UnmatchedNamedExamNeverReturnsOtherScore(t *testing.T) {
	for _, routed := range []bool{false, true} {
		tr := targetFixture(t)
		tr.dir.dir.exams = tr.dir.dir.exams[:1]
		const q = "Điểm bài thi Cơ sở dữ liệu của em là mấy?"
		if routed {
			useRoute(t, tr.rig, "Câu này: "+q, "DIEM_BAI_THI")
		}
		out := tr.respond(t, q)
		require.Equal(t, "Bạn muốn hỏi bài nào: «Kiểm tra tuần 4 — Ôn tập»?", out.Canned)
		require.Zero(t, tr.asgn)
	}
}

func TestD2a3NameAndWeekMustReferToSameItem(t *testing.T) {
	for _, tc := range []struct{ label, question, want string }{
		{"DIEM_BAI_THI", "Điểm bài thi Mật mã tuần 4 của em là mấy?", "Tên và số chỉ hai bài khác nhau."},
		{"BAI_TAP", "Điểm bài tuần 3 của em thế nào?", "Bài bạn hỏi chưa có điểm công bố."},
		{"DIEM_BAI_THI", "Điểm bài thi Mật mã nâng cao tuần 9 của em thế nào?", "«Kiểm tra tuần 9 — Mật mã» của bạn là 6/10"},
		{"BAI_TAP", "Điểm bài tập Quản trị sự cố của em là bao nhiêu?", "Bạn muốn hỏi bài nào: «Bài tập 03 — Phân tích sự cố»?"},
	} {
		tr := targetFixture(t)
		got := tr.ask(t, tc.label, tc.question)
		require.Contains(t, got, tc.want, tc.question)
		if !strings.Contains(tc.want, "/10") {
			require.NotContains(t, got, "/10", tc.question)
		}
		if strings.HasPrefix(got, "Tên và số") {
			require.Contains(t, got, "«Kiểm tra tuần 4 — Ôn tập»")
			require.Contains(t, got, "«Kiểm tra tuần 9 — Mật mã»")
			require.NotContains(t, got, "tuần 6", "không gợi bài không liên quan")
		}
		require.NotContains(t, got, "Phân tích sự cố (nhóm)", "chưa công bố")
	}
}

func TestD2a3MissingAndUnpublishedAssignmentHaveSameReply(t *testing.T) {
	for _, text := range []string{"Điểm bài tập 4 của em bao nhiêu?", "Điểm bài tập 12 của em bao nhiêu?", "Điểm bài tập Phân tích sự cố nhóm số 3 của em bao nhiêu?"} {
		tr := targetFixture(t)
		require.Equal(t, "Điểm bài này chưa được công bố.", tr.ask(t, "BAI_TAP", text))
		require.Zero(t, tr.dir.exams)
	}
}

func TestD2a3PMTitlePhrases(t *testing.T) {
	const (
		math     = "DIEM Kiểm tra tuần 9 — Mật mã"
		review   = "DIEM Kiểm tra tuần 4 — Ôn tập"
		analysis = "DIEM Bài tập 03 — Phân tích sự cố"
		ask      = "Bạn muốn hỏi bài nào: «Kiểm tra tuần 4 — Ôn tập», «Kiểm tra tuần 9 — Mật mã», «Thi giữa kỳ», «Bài tập 03 — Phân tích sự cố»?"
		conflict = "Tên và số chỉ hai bài khác nhau. Bạn muốn hỏi bài nào: «Kiểm tra tuần 4 — Ôn tập», «Kiểm tra tuần 9 — Mật mã»?"
		missing  = "Bài bạn hỏi chưa có điểm công bố."
	)
	var items []scoreItem
	for _, title := range []string{"Kiểm tra tuần 4 — Ôn tập", "Kiểm tra tuần 9 — Mật mã", "Thi giữa kỳ", "Bài tập 03 — Phân tích sự cố", "Bài tập 04 — Quản trị mạng"} {
		items = append(items, scoreItem{title, !strings.Contains(title, "04"), func() string { return "DIEM " + title }})
	}
	for _, tc := range []struct{ question, want string }{
		{"Điểm bài thi Mật mã của em là mấy?", math},
		{"Bài kiểm tra Mật mã em được mấy điểm ạ?", math},
		{"Thầy ơi cho em hỏi điểm bài Mật mã với ạ", math},
		{"Bài Mật mã em làm được mấy điểm rồi?", math},
		{"Bài mật mã hôm qua em được bao nhiêu điểm?", math},
		{"Cho em xem điểm bài kiểm tra Mật mã tuần 9 nhé", math},
		{"Em muốn biết điểm bài Mật mã", math},
		{"Điểm Mật mã có cao không?", math},
		{"Bài Phân tích sự cố em được mấy?", analysis},
		{"Bài về mật mã được mấy điểm?", math},
		{"Điểm bài Mật mã đã có chưa?", math},
		{"mat ma em dc may d", math},
		{"Ad ơi bài Mật mã chấm xong chưa, em mấy điểm?", math},
		{"Điểm bài kiểm tra vừa rồi của em?", ask},
		{"Bài kiểm tra hôm qua em được mấy điểm?", ask},
		{"Cho em xin điểm bài thi gần nhất", ask},
		{"Điểm bài thi của em có ổn không?", ask},
		{"Bài thi mới nhất của em mấy điểm ạ?", ask},
		{"Điểm bài thi Lập trình của em là mấy?", ask},
		{"Điểm bài thi Mật mã tuần 4 của em là mấy?", conflict},
		{"Điểm bài tuần 3 của em ra sao?", missing},
		{"Thầy ơi điểm bài kiểm tra tuần 4 của em bao nhiêu ạ?", review},
		{"Em muốn biết điểm kiểm tra tuần 9", math},
		{"Ad ơi bài kiểm tra tuần 4 chấm xong chưa, em mấy điểm?", review},
		{"Điểm bài tập 3 của em ổn không thầy?", analysis},
		{"Cho em xin điểm bài tập số 3 với", analysis},
		{"Điểm bài tuần 12 của em?", missing},
		{"Điểm bài Lập trình tuần 4 của em?", review},
		{"Điểm bài tập Quản trị mạng của em là mấy?", ask},
		{"Điểm bài tập Quản trị hệ thống của em là mấy?", ask},
	} {
		k := scoreText(tc.question)
		target := scoreTarget(k, "")
		require.True(t, asksOneResult(k) && target.signal(), tc.question)
		got, err := pickOneScore(target, missing, &scoreSource{items: items})
		require.NoError(t, err)
		require.Equal(t, tc.want, got, tc.question)
		if target.kind == "" {
			checkD2a3GateOffIgnoresUntypedItem(t, tc.question)
			exam := targetFixture(t)
			asgn := targetFixture(t)
			want := exam.ask(t, "DIEM_BAI_THI", tc.question)
			require.NotEmpty(t, want, tc.question)
			require.Equal(t, want, asgn.ask(t, "BAI_TAP", tc.question), tc.question)
			require.Equal(t, 1, exam.dir.exams)
			require.Equal(t, 1, exam.asgn)
			require.Equal(t, 1, asgn.dir.exams)
			require.Equal(t, 1, asgn.asgn)
		}
	}
	items = append(items,
		scoreItem{"Kiểm tra tuần 10 — Mật mã ứng dụng", true, func() string { return "dài nhất" }},
		scoreItem{"Kiểm tra tuần 11 — Chữ ký số", true, func() string { return "ứng viên thứ sáu" }},
	)
	tied := append(slices.Clone(items), scoreItem{"Kiểm tra tuần 4 — Đại số", true, func() string { return "không chọn ngẫu nhiên" }})
	got, err := pickOneScore(targetOf(scoreText("Thầy ơi điểm bài kiểm tra tuần 4 của em bao nhiêu ạ?")), missing, &scoreSource{items: tied})
	require.NoError(t, err)
	require.Equal(t, "Có nhiều bài khớp: «Kiểm tra tuần 4 — Ôn tập», «Kiểm tra tuần 4 — Đại số». Bạn muốn hỏi bài nào?", got)
	for q, want := range map[string]string{
		"Điểm bài Mật mã ứng dụng của em?":        "dài nhất",
		"Điểm bài thi Mật mã ứng dụng tuần 9?":    "Tên và số chỉ hai bài khác nhau. Bạn muốn hỏi bài nào: «Kiểm tra tuần 9 — Mật mã», «Kiểm tra tuần 10 — Mật mã ứng dụng»?",
		"Cho em xin điểm bài thi Lập trình với ạ": "Bạn muốn hỏi bài nào: «Kiểm tra tuần 4 — Ôn tập», «Kiểm tra tuần 9 — Mật mã», «Thi giữa kỳ», «Bài tập 03 — Phân tích sự cố», «Kiểm tra tuần 10 — Mật mã ứng dụng»?",
	} {
		got, err := pickOneScore(targetOf(scoreText(q)), missing, &scoreSource{items: items})
		require.NoError(t, err)
		require.Equal(t, want, got, q)
	}
}

func TestD2a3ChecksOtherSourceBeforeReturningNumberMatch(t *testing.T) {
	const q = "Điểm bài Mật mã tuần 4 của em?"
	for _, examFirst := range []bool{false, true} {
		tr := targetFixture(t)
		exam, assignment, label := "Kiểm tra tuần 9 — Mật mã", "Bài tập tuần 4 — Ôn tập", "BAI_TAP"
		if examFirst {
			exam, assignment, label = "Kiểm tra tuần 4 — Ôn tập", "Bài tập tuần 9 — Mật mã", "DIEM_BAI_THI"
		}
		tr.dir.dir.exams = []ExamScore{{Title: exam, Score: dec("6"), Max: dec("10")}}
		tr.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) {
			tr.asgn++
			return []AssignmentFact{{Title: assignment, Submitted: true, Graded: true, Score: dec("8"), Max: dec("10")}}, nil
		}
		got := tr.ask(t, label, q)
		require.Contains(t, got, "Tên và số chỉ hai bài khác nhau.")
		require.Contains(t, got, "«"+exam+"»")
		require.Contains(t, got, "«"+assignment+"»")
		require.NotContains(t, got, "/10")
		require.Equal(t, 1, tr.asgn)
		require.Equal(t, 1, tr.dir.exams)
	}
	for _, q := range []string{"Điểm bài tuần 4 của em?", "Điểm bài kiểm tra Mật mã tuần 4 của em?"} {
		tr := targetFixture(t)
		tr.dir.dir.exams = tr.dir.dir.exams[:1]
		require.Contains(t, tr.ask(t, "DIEM_BAI_THI", q), "«Kiểm tra tuần 4 — Ôn tập» của bạn là 7,5/10.")
		require.Zero(t, tr.asgn, q)
	}
	for _, label := range []string{"DIEM_BAI_THI", "BAI_TAP"} {
		tr := targetFixture(t)
		tr.dir.dir.exams = tr.dir.dir.exams[:1]
		unavailable := errors.New("không đọc được nguồn bài tập")
		tr.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) { return nil, unavailable }
		useRoute(t, tr.rig, "Câu này: "+q, label)
		out, err := tr.a.Respond(t.Context(), tr.tc, Input{Text: q, RoutingReady: true})
		require.ErrorIs(t, err, unavailable)
		require.Empty(t, out.Canned)
	}
}

func TestD2a3LongestTitleWinsAcrossBothSources(t *testing.T) {
	for _, c := range []struct{ q, answer, title string }{
		{"Điểm bài Mật mã ứng dụng của em?", "điểm 8/10", "Bài tập tuần 9 — Mật mã ứng dụng"},
		{"Điểm bài Mật mã ứng dụng tuần 4 của em?", "Tên và số chỉ hai bài khác nhau.", "Bài tập tuần 9 — Mật mã ứng dụng"},
	} {
		var answers []string
		for _, label := range []string{"DIEM_BAI_THI", "BAI_TAP"} {
			tr := targetFixture(t)
			tr.dir.dir.exams = []ExamScore{{Title: "Kiểm tra tuần 4 — Mật mã", Score: dec("6"), Max: dec("10")}}
			tr.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) {
				tr.asgn++
				return []AssignmentFact{{Title: "Bài tập tuần 9 — Mật mã ứng dụng", Submitted: true, Graded: true, Score: dec("8"), Max: dec("10")}}, nil
			}
			got := tr.ask(t, label, c.q)
			require.Contains(t, got, c.answer)
			require.Contains(t, got, c.title)
			require.NotContains(t, got, "6/10")
			require.Equal(t, 1, tr.dir.exams)
			require.Equal(t, 1, tr.asgn)
			answers = append(answers, got)
		}
		require.Equal(t, answers[0], answers[1], c.q)
	}
}

func checkD2a3GateOffIgnoresUntypedItem(t *testing.T, q string) {
	t.Helper()
	tr := targetFixture(t)
	tr.dir.dir.exams = []ExamScore{{Title: "Kiểm tra tuần 4 — Mật mã", Score: dec("6"), Max: dec("10")}}
	reply, ok, err := tr.a.examScore(t.Context(), tr.tc, q)
	require.NoError(t, err)
	require.False(t, ok, q)
	require.Empty(t, reply, q)
	require.Zero(t, tr.dir.exams, q)
	require.Zero(t, tr.asgn, q)
}

func TestD2a3GateOffLeavesUntypedScoresToOldRoute(t *testing.T) {
	for _, q := range []string{
		"Điểm bài Mật mã ứng dụng của em?",
		"Điểm bài Mật mã của em?",
		"Điểm bài Mật mã ứng dụng tuần 4 của em?",
		"Thầy ơi điểm bài tuần 9 của em?",
		"Điểm bài Lập trình của em?",
		"Điểm bài tập Mật mã ứng dụng của em?", // tên bài tập chưa bao giờ bị examScore nhận khi cổng tắt
	} {
		checkD2a3GateOffIgnoresUntypedItem(t, q)
	}
	tr := targetFixture(t)
	tr.dir.dir.exams = []ExamScore{{Title: "Kiểm tra tuần 4 — Mật mã", Score: dec("6"), Max: dec("10")}}
	reply, ok, err := tr.a.examScore(t.Context(), tr.tc, "Điểm bài kiểm tra Mật mã của em?")
	require.NoError(t, err)
	require.True(t, ok)
	require.Contains(t, reply, "«Kiểm tra tuần 4 — Mật mã» của bạn là 6/10")
	require.Equal(t, 1, tr.dir.exams)
	require.Zero(t, tr.asgn)
}

func TestD2a3GateOffDoesNotTreatOnTapAsExamKind(t *testing.T) {
	tr := targetFixture(t)
	tr.dir.dir.exams = []ExamScore{{Title: "Kiểm tra tuần 4 — Ôn tập", Score: dec("6"), Max: dec("10")}}
	tr.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) {
		tr.asgn++
		return []AssignmentFact{{Title: "Bài tập tuần 9 — Ôn tập nâng cao", Submitted: true, Graded: true, Score: dec("8"), Max: dec("10")}}, nil
	}
	for _, q := range []string{"Điểm bài Ôn tập nâng cao của em?", "Điểm bài Ôn tập nâng cao tuần 9 của em?"} {
		got, ok, err := tr.a.examScore(t.Context(), tr.tc, q)
		require.NoError(t, err)
		require.False(t, ok, q)
		require.Empty(t, got, q)
	}
	require.Zero(t, tr.dir.exams)
	require.Zero(t, tr.asgn)
	got, ok, err := tr.a.examScore(t.Context(), tr.tc, "Điểm bài kiểm tra Ôn tập tuần 4 của em?")
	require.NoError(t, err)
	require.True(t, ok)
	require.Contains(t, got, "«Kiểm tra tuần 4 — Ôn tập» của bạn là 6/10")
	require.Equal(t, 1, tr.dir.exams)
	require.Zero(t, tr.asgn)
}

func TestD2a3ItemFollowUpPreservesSource(t *testing.T) {
	const current = "Còn điểm bài đó?"
	tr := targetFixture(t)
	got, ok, err := tr.a.publishedExamScore(t.Context(), tr.tc, scoreText(current), scoreText("Khi nào nộp bài tập số 4?"), true)
	require.NoError(t, err)
	require.True(t, ok)
	require.Equal(t, "Điểm bài này chưa được công bố.", got)
	require.Zero(t, tr.dir.exams)
	require.Equal(t, 1, tr.asgn)

	tr = targetFixture(t)
	got, err = tr.a.assignmentReply(t.Context(), tr.tc, current, "Bài kiểm tra tuần 4 mở lúc nào?")
	require.NoError(t, err)
	require.Contains(t, got, "«Kiểm tra tuần 4 — Ôn tập» của bạn là 7,5/10")
	require.Zero(t, tr.asgn)
	require.Equal(t, 1, tr.dir.exams)
}

func TestD2a3ComponentColumnBeatsItemName(t *testing.T) {
	for _, c := range []struct{ label, q, want string }{
		{"DIEM_BAI_THI", "Cột điểm hằng tuần của mình đang ghi mấy?", "Điểm kiểm tra hằng tuần của bạn là 6,25."},
		{"DIEM_BAI_THI", "Điểm nửa kỳ của em bao nhiêu?", "Điểm giữa kỳ của bạn là 8,75."},
		{"DIEM_BAI_THI", "Điểm giữa kỳ của em là mấy?", "Điểm giữa kỳ của bạn là 8,75."},
		{"DIEM_BAI_THI", "Điểm trước khi thi cuối kỳ của mình là bao nhiêu?", "Điểm quá trình: 7,75."},
		{"DIEM_BAI_THI", "Điểm thi cuối kỳ của mình là mấy?", "Điểm thi cuối kỳ chưa được công bố."},
		{"DIEM_BAI_THI", "Hằng tuần mình bỏ làm hết thì cột đó ghi mấy?", "Điểm kiểm tra hằng tuần của bạn là 6,25."},
		{"DIEM_HOC_PHAN", "Điểm hằng tuần của em là bao nhiêu?", "Điểm kiểm tra hằng tuần của bạn là 6,25."},
	} {
		t.Run(c.q, func(t *testing.T) {
			r, _, _ := scoreRig(t)
			cd := &countDir{dir: r.a.Dir.(*dir)}
			r.a.Dir = cd
			useRoute(t, r, "Câu này: "+c.q, c.label)
			out := r.respond(t, c.q)
			require.Equal(t, IntentGrade, out.Plan)
			require.Equal(t, c.want, out.Canned)
			require.Zero(t, cd.exams, "cột điểm không đọc bảng bài thi")
		})
	}
	// Đối chứng: số tuần của một bài là bài cụ thể, không phải cột.
	r, _, _ := scoreRig(t)
	cd := &countDir{dir: r.a.Dir.(*dir)}
	r.a.Dir = cd
	const q = "Điểm bài kiểm tra tuần 9 của em là mấy?"
	useRoute(t, r, "Câu này: "+q, "DIEM_BAI_THI")
	out := r.respond(t, q)
	require.Equal(t, IntentExamScore, out.Plan)
	require.Contains(t, out.Canned, "«Kiểm tra tuần 9 — Mật mã» của bạn là 8,5/10")
	require.Equal(t, 1, cd.exams)
}

func TestD2a3TargetComponentSelector(t *testing.T) {
	for k, want := range map[string]string{
		"diem giua ky":                       "midterm",
		"diem nua hoc ky":                    "midterm",
		"diem thi cuoi ky":                   "final",
		"diem qua trinh":                     "process",
		"phan truoc khi thi cuoi cua minh":   "process",
		"cot kiem tra hang tuan":             "weekly",
		"diem kiem tra tuan":                 "weekly",
		"diem moi tuan":                      "weekly",
		"diem bai kiem tra tuan 9":           "",
		"diem bai kiem tra giua ky tuan 9":   "",
		"diem bai so 3":                      "",
		"diem bai tap 3":                     "",
		"em duoc bao nhieu diem bai ma hoa":  "",
		"diem cua em the nao":                "",
		"khi nao thi cuoi ky":                "final",
		"diem tuan 6":                        "",
		"cuoi hoc ky em duoc bao nhieu diem": "final",
	} {
		require.Equal(t, want, targetComponent(k), k)
	}
}

func TestD2a3WeightPicksOnlyConfirmedUniqueComponent(t *testing.T) {
	for _, c := range []struct{ scheme, q, want string }{
		{"", "Phần chiếm 60% của mình được bao nhiêu?", "Điểm thi cuối kỳ chưa được công bố."},
		{"", "Phần chiếm 20 phần trăm trong điểm của em là mấy?", "Điểm giữa kỳ của bạn là 8,75."},
		{"", "Phần chiếm 25% trong điểm của em là mấy?", "Điểm của bạn:"},
		{`{"components":[{"name":"Giữa kỳ","weight_percent":"30"},{"name":"Thi cuối kỳ","weight_percent":"30"}]}`, "Phần chiếm 30% của mình được bao nhiêu?", "Điểm của bạn:"},
	} {
		t.Run(c.q, func(t *testing.T) {
			r, src, _ := scoreRig(t)
			if c.scheme != "" {
				src.scheme = c.scheme
			}
			useRoute(t, r, "Câu này: "+c.q, "DIEM_HOC_PHAN")
			require.Contains(t, r.respond(t, c.q).Canned, c.want)
		})
	}
	r, src, _ := scoreRig(t)
	src.scheme = ""
	const q = "Phần chiếm 60% của mình được bao nhiêu?"
	useRoute(t, r, "Câu này: "+q, "DIEM_HOC_PHAN")
	require.Contains(t, r.respond(t, q).Canned, "Điểm của bạn:", "lớp chưa có công thức đã xác nhận thì không suy từ tỉ trọng")
}

func TestD2a3FortyPercentComesOnlyFromConfirmedScheme(t *testing.T) {
	const unique = `{"components":[{"name":"Giữa kỳ","weight_percent":"40","group":"QT"},{"name":"Thi cuối kỳ","weight_percent":"60","group":"CK"}]}`
	const duplicate = `{"components":[{"name":"Giữa kỳ","weight_percent":"40","group":"QT"},{"name":"Thi cuối kỳ","weight_percent":"40","group":"CK"},{"name":"Kiểm tra hằng tuần","weight_percent":"20","group":"QT"}]}`
	const process = `{"components":[{"name":"Giữa kỳ","weight_percent":"20","group":"QT"},{"name":"Kiểm tra hằng tuần","weight_percent":"20","group":"QT"},{"name":"Thi cuối kỳ","weight_percent":"60","group":"CK"}]}`
	for _, tc := range []struct{ name, scheme, want string }{
		{"duy nhất", unique, "Điểm giữa kỳ của bạn là 8,75."},
		{"trùng", duplicate, "Bạn muốn xem cột nào: Giữa kỳ, Thi cuối kỳ, Kiểm tra hằng tuần?"},
		{"không khớp", `{"components":[{"name":"Giữa kỳ","weight_percent":"30","group":"QT"},{"name":"Thi cuối kỳ","weight_percent":"70","group":"CK"}]}`, "Bạn muốn xem cột nào: Giữa kỳ, Thi cuối kỳ?"},
		{"quá trình khớp tổng công thức", process, "Điểm quá trình: 7,75."},
		{"chưa chốt", "", "Điểm của bạn:"},
	} {
		for _, text := range []string{"Phần chiếm 40% của mình được bao nhiêu?", "Phần chiếm 40 phần trăm của em là mấy?"} {
			for _, routed := range []bool{false, true} {
				r, src, _ := scoreRig(t)
				src.scheme = tc.scheme
				if routed {
					useRoute(t, r, "Câu này: "+text, "DIEM_BAI_THI")
				}
				out := r.respond(t, text)
				require.Equal(t, IntentGrade, out.Plan, tc.name, text)
				require.Contains(t, out.Canned, tc.want, tc.name, text)
				if tc.name != "quá trình khớp tổng công thức" && tc.name != "chưa chốt" {
					require.NotContains(t, out.Canned, "7,75", tc.name, text)
				}
			}
		}
	}
}

func TestD2a3GateOffKeepsScoreShorthandAndFormula(t *testing.T) {
	r, _, _ := scoreRig(t)
	got := r.respond(t, "dgk em duoc may d")
	require.Equal(t, IntentGrade, got.Plan)
	require.Equal(t, "Điểm giữa kỳ của bạn là 8,75.", got.Canned)

	got = r.respond(t, "Lớp này chấm theo tỉ lệ nào vậy?")
	require.Equal(t, IntentGradeFormula, got.Plan)
	require.False(t, got.NoFormula)
	require.Contains(t, got.Canned, "Giữa kỳ")
	require.Contains(t, got.Canned, "20%")
}

func TestD2a3FormulaRatioIntent(t *testing.T) {
	for q, want := range map[string]Intent{
		"Lớp này chấm theo tỉ lệ nào vậy?":              IntentGradeFormula,
		"Môn mình tính điểm theo tỷ lệ ra sao?":         IntentGradeFormula,
		"Tỉ lệ các thành phần điểm của lớp là sao?":     IntentGradeFormula,
		"Các thành phần điểm chiếm bao nhiêu phần trăm": IntentGradeFormula,
		"Công thức nấu phở theo tỉ lệ nào?":             IntentCourseQA,
		"Tỉ lệ vắng của em là bao nhiêu?":               IntentAttendance,
	} {
		require.Equal(t, want, DetectIntent(q), q)
	}
	r, _, _ := scoreRig(t)
	r.a.Schemes = nil
	out := r.respond(t, "Lớp này chấm theo tỉ lệ nào mà mình không thấy điểm?")
	require.Equal(t, IntentGradeFormula, out.Plan)
	require.True(t, out.NoFormula)
	require.True(t, strings.Contains(out.Canned, "công thức"), out.Canned)
}
