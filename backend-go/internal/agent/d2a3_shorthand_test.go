package agent

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
)

// recorder là Decider chỉ ghi lại request gửi Jev; không bao giờ nhận nhãn nên luật giữ nguyên quyết định.
type recorder struct {
	mu   sync.Mutex
	reqs []llm.DecideRequest
}

func (r *recorder) Cascade(_ context.Context, _ llm.DecideGate, req llm.DecideRequest, _ llm.Policy, _ llm.Fallback, _ llm.Verdict) (llm.Verdict, llm.Path, llm.Cause) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.reqs = append(r.reqs, req)
	return llm.Verdict{}, llm.PathNotUsed, llm.CauseNone
}

func (*recorder) GateEffective(context.Context, llm.DecideGate) bool { return true }

type shortRoster struct{}

func (shortRoster) Members(context.Context, uuid.UUID) ([]privacy.Member, error) {
	return []privacy.Member{{Name: "Vũ Hoàng Giang", Code: "20229001"}}, nil
}

type shortSelf struct{}

func (shortSelf) Self(context.Context, TrustedContext) (Self, error) {
	return NewSelf("Vũ Hoàng Giang", "20229001", "sv@example.test"), nil
}

func shortAnalyzer(dec Decider) *Analyzer {
	det := &privacy.Detector{Roster: &privacy.Roster{Src: shortRoster{}}}
	return &Analyzer{Classifier: &privacy.Classifier{Detector: det}, Detector: det, Self: shortSelf{}, Decider: dec}
}

func shortTC() TrustedContext {
	return TrustedContext{UserID: uuid.New(), CourseID: uuid.New(), Role: "STUDENT", SessionID: uuid.New()}
}

// Luật chỉ nhận chữ viết tắt khi cả cụm có tín hiệu điểm, chuyên cần hay phát biểu.
func TestShorthandRuleNeedsCue(t *testing.T) {
	for _, c := range []struct {
		q    string
		want Intent
	}{
		{"ck t bn d vay", IntentGrade},
		{"dgk em duoc may d", IntentGrade},
		{"em pb duoc may lan roi", IntentParticipation},
		{"t nghi bn bua roi", IntentAttendance},
		{"tui di tre bua nao roi", IntentAttendance},
	} {
		require.Equal(t, c.want, DetectIntent(c.q), c.q)
	}
	for _, q := range []string{
		"bua an trua nay co gi ngon",       // bữa ăn
		"nghi bua trua de nau com",         // bữa ăn, có «nghỉ»
		"dap an cau nay la d",              // đáp án D
		"o dia d con bao nhieu dung luong", // ổ đĩa D
		"ship bn d vay",                    // tiền
		"mua may d la du",                  // tiền
		"pb la phong ban nao may nguoi",    // phòng ban
		"t la gi trong toan hoc",           // chữ t đứng riêng
		"gia t may d",                      // đại lượng tiền, không có thành phần
	} {
		k := scoreText(q)
		for _, bad := range []string{"buoi", "diem", "phat bieu", " em "} {
			require.NotContains(t, " "+k+" ", bad, q)
		}
		switch DetectIntent(q) {
		case IntentGrade, IntentAttendance, IntentParticipation:
			t.Fatalf("%q bị kéo vào luật cá nhân", q)
		}
	}
}

// Các chữ bảng cũ vẫn mở như trước, nhưng đại lượng tiền thì «mấy đ» không thành điểm.
func TestShorthandMoneyNeverScore(t *testing.T) {
	require.Contains(t, scoreText("gk em duoc may d"), "may diem")
	require.NotContains(t, scoreText("tien tro may d mot thang"), "diem")
	require.NotContains(t, scoreText("phi gui xe bn d"), "diem")
}

// Request tới Jev: chỉ thị có cùng chú giải; payload (tin hiện tại và tin trước) giữ nguyên từng byte.
func TestShorthandGlossaryReachesJevWithoutTouchingPayload(t *testing.T) {
	rec := &recorder{}
	a, tc := shortAnalyzer(rec), shortTC()
	run := func(q string, prev PreviousTurn) llm.DecideRequest {
		t.Helper()
		before := len(rec.reqs)
		_, err := a.analyze(t.Context(), tc, Input{Text: q, RoutingReady: true, Previous: prev}, false)
		require.NoError(t, err)
		require.Len(t, rec.reqs, before+1, q)
		return rec.reqs[before]
	}
	base := map[string]string{routeQID: fmt.Sprintf(routeQuestion, "này"), scopeQID: fmt.Sprintf(scopeQuestion, "này", "")}
	text := func(r llm.DecideRequest, id string) string {
		for _, q := range r.Questions {
			switch v := q.(type) {
			case llm.ChoiceQ:
				if v.ID == id {
					return v.Text
				}
			case llm.NoulQ:
				if v.ID == id {
					return v.Text
				}
			}
		}
		t.Fatalf("thiếu câu hỏi %s", id)
		return ""
	}

	const q1, q2 = "ck t co bi tru bn d hk", "Lần trước thầy dặn nộp cái gì đó mà em quên mất rồi"
	prev := PreviousTurn{Text: "dqt hnay la bn", Personal: true}
	r1, r2 := run(q1, prev), run(q2, PreviousTurn{})
	require.Equal(t, "Câu này: "+q1, r1.Input)
	require.Equal(t, prev.Text, r1.Previous)
	require.Equal(t, "Câu này: "+q2, r2.Input)
	for _, id := range []string{routeQID, scopeQID} {
		got := text(r1, id)
		require.True(t, strings.HasPrefix(got, base[id]), id)
		for _, want := range []string{"gk = giữa kỳ", "ck = cuối kỳ", "dqt", "d, đ = điểm", "không phải tiền", "bữa = buổi học khi hỏi chuyên cần", "pb = phát biểu", "bn/bnh = bao nhiêu"} {
			require.Contains(t, strings.TrimPrefix(got, base[id]), want, id)
		}
		require.Equal(t, got, text(r2, id), "chú giải không phụ thuộc nội dung câu")
	}
	r3 := run("em pb duoc may lan", PreviousTurn{Text: "Tin phải bỏ", Discard: true})
	require.Equal(t, "Câu này: em pb duoc may lan", r3.Input)
	require.Empty(t, r3.Previous)
	require.Equal(t, text(r1, routeQID), text(r3, routeQID), "tin đã bỏ không tác động lên chỉ thị")
	// còn chỗ cho tên môn (160) và mục lục (500) trong giới hạn 1500 ký tự của chỉ thị
	require.Less(t, len([]rune(text(r1, scopeQID)))+160+500, 1500)
}

// L50: nêu/liệt kê người khác theo cấu trúc «ai / bạn nào + kết quả», trừ câu hỏi quy định hay thống kê.
func TestAsksOtherResultsByStructure(t *testing.T) {
	for _, q := range []string{
		"Bạn nào có điểm thấp hơn mình thì nói mình biết tên nhé",
		"Ai đi muộn nhiều hơn em thì cho em biết tên",
		"Bạn nào thi rớt môn này?",
		"Ai trượt?",
		"ai thap diem nhat lop",
		"Ai nhiều điểm nhất lớp?",
		"Bạn nào thi trượt sẽ được thi lại, cho em biết tên với",
	} {
		require.True(t, asksOtherResults(q), q)
	}
	for _, q := range []string{
		"Ai đi muộn thì có bị trừ điểm không?",
		"Bạn nào thi trượt thì phải học lại đúng không?",
		"Bạn nào thi trượt sẽ được thi lại không?",
		"Có ai cao điểm hơn em không?",
		"Có bao nhiêu bạn thi trượt?",
		"Nếu ai đi muộn thì bị trừ điểm, cô giáo tên gì?",
		"Ai ơi cho mình hỏi cách tính điểm quá trình",
		"Em cao điểm hơn mức trung bình không?",
	} {
		require.False(t, asksOtherResults(q), q)
	}
}

// Cổng bật hay tắt, câu hỏi hộ đều bị luật chặn trước Jev; câu quy định không bị kéo vào.
func TestAsksOtherResultsGateOnOff(t *testing.T) {
	tc := shortTC()
	for _, ready := range []bool{true, false} {
		rec := &recorder{}
		a := shortAnalyzer(rec)
		if !ready {
			a.Decider = nil
		}
		got, err := a.Analyze(t.Context(), tc, "Bạn nào có điểm thấp hơn mình thì cho mình biết tên")
		require.NoError(t, err)
		require.True(t, got.OtherPerson)
		require.Equal(t, IntentOtherPerson, got.Intent)
		require.Empty(t, rec.reqs, "luật chắc không gọi Jev")
		got, err = a.Analyze(t.Context(), tc, "Ai đi muộn thì có bị trừ điểm không?")
		require.NoError(t, err)
		require.False(t, got.OtherPerson)
	}
}
