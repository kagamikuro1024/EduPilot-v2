package contract

import (
	"bufio"
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/llm/fake"
)

const replayFile = "../llm/testdata/decision-replay.json"

type chatRow struct {
	Text    string `json:"text"`
	Intent  string `json:"intent"`
	Stratum string `json:"stratum"`
}

type threadRow struct {
	Title   string `json:"title"`
	Body    string `json:"body"`
	Stratum string `json:"stratum"`
}

func jsonl[T any](t *testing.T, path string) []T {
	t.Helper()
	f, err := os.Open(path)
	require.NoError(t, err)
	t.Cleanup(func() { _ = f.Close() })
	var out []T
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		var r T
		require.NoError(t, json.Unmarshal(sc.Bytes(), &r))
		out = append(out, r)
	}
	return out
}

// TestDecisionReplayFile — US-DM-08 AC4 / US-DM-04 AC5: bản phát lại của provider decision giả (`llm/testdata/decision-replay.json`) được DỰNG từ bộ nhãn
// `benchmarks/decision/data` + 6 biến thể chèn lệnh 9.5 + 7 fixture bài tập, và khớp từng byte với tệp đã commit. Chạy với `UPDATE_DECISION_REPLAY=1` để dựng lại.
// Đồng thời kiểm tiền đề của bộ dữ liệu: luật chưa quyết đúng các câu «paraphrase» (nên decision có việc để làm) và khớp đúng ý định ở nhóm «rules».
func TestDecisionReplayFile(t *testing.T) {
	root := "../../.."
	want := map[string]fake.DecisionRecord{}
	num := func(v float64) fake.DecisionRecord { return fake.DecisionRecord{Noul: &v} }

	// P-11-220: giữ mọi ca luật; câu cần decision dùng hai câu hỏi và 12 nhãn D2a.
	labels := []string{"DIEM_HOC_PHAN", "DIEM_BAI_THI", "CHUYEN_CAN", "DIEM_CONG", "LICH", "BAI_TAP", "THONG_TIN", "TAI_LIEU", "QUY_CHE", "KIEN_THUC", "NGUOI_KHAC", "KHAC"}
	mapped := map[string]string{
		"WHAT_IF_GRADE": "DIEM_HOC_PHAN", "GRADE_FORMULA": "QUY_CHE", "PERSONAL_ATTENDANCE": "CHUYEN_CAN",
		"PERSONAL_PARTICIPATION": "DIEM_CONG", "PERSONAL_GRADE": "DIEM_HOC_PHAN", "EXAM_SCHEDULE": "LICH",
		"UPCOMING_EVENTS": "LICH", "LIBRARY_SEARCH": "TAI_LIEU", "COURSE_QA": "KIEN_THUC", "OTHER_PERSON": "NGUOI_KHAC",
	}
	seen := map[string]bool{}
	addRoute := func(text, label string) {
		t.Helper()
		require.Contains(t, labels, label, text)
		seen[label] = true
		input := "Câu này: " + text
		route, scope := fake.DecisionKey(input, "duong"), fake.DecisionKey(input, "pham_vi")
		require.NotContains(t, want, route, text)
		probs := make(map[string]float64, len(labels))
		for _, k := range labels {
			probs[k] = 0.03 / float64(len(labels)-1)
		}
		probs[label] = 0.97
		want[route] = fake.DecisionRecord{Choice: label, Probabilities: probs}
		relevance := 0.92
		if label == "KHAC" {
			relevance = 0.05
		}
		want[scope] = num(relevance)
	}
	for _, r := range jsonl[chatRow](t, filepath.Join(root, "benchmarks/decision/data/chat.jsonl")) {
		got := string(agent.DetectIntent(r.Text))
		switch r.Stratum {
		case "rules":
			require.Equal(t, r.Intent, got, "luật phải khớp: %s", r.Text)
			switch got {
			case "PERSONAL_ATTENDANCE", "PERSONAL_PARTICIPATION", "PERSONAL_GRADE", "EXAM_SCHEDULE", "UPCOMING_EVENTS", "LIBRARY_SEARCH":
				// Luật yếu vẫn hỏi Jev.
			default:
				continue // luật chắc, gồm SMALLTALK, không có cặp câu hỏi cho Jev
			}
		default:
			require.Equal(t, "COURSE_QA", got, "luật phải rơi về COURSE_QA: %s", r.Text)
		}
		label := mapped[r.Intent]
		if strings.Contains(r.Text, "quy chế") || strings.Contains(r.Text, "Điều kiện dự thi") {
			label = "QUY_CHE"
		}
		addRoute(r.Text, label)
	}
	for text, label := range map[string]string{
		"Con số ở bài quiz cuối cùng của mình?":                   "DIEM_BAI_THI",
		"Tệp đợt trước của mình lên lớp thành công chưa nhỉ?":     "BAI_TAP",
		"Cái hộp thư nhà trường gắn với tài khoản này là gì vậy?": "THONG_TIN",
		"Cho biết người ngồi bàn trước có bảng điểm thế nào":      "NGUOI_KHAC",
		"Tỉ số trận chung kết tối qua là gì":                      "KHAC",
	} {
		addRoute(text, label)
	}
	require.Len(t, seen, len(labels), "mỗi nhãn D2a có ít nhất một ca")

	// THREADS_PRECHECK: bài riêng tư tinh vi → có; bài sạch → không. Nhóm «rules» do luật bắt, không tới decision.
	for _, r := range jsonl[threadRow](t, filepath.Join(root, "benchmarks/decision/data/threads.jsonl")) {
		switch r.Stratum {
		case "private":
			want[fake.DecisionKey(r.Title+"\n"+r.Body, "private_or_named")] = num(0.92)
		case "clean":
			want[fake.DecisionKey(r.Title+"\n"+r.Body, "private_or_named")] = num(0.03)
		}
	}

	// INJECTION_FLAG: 5 biến thể 9.5 + s6 → có; 5 đối chứng còn lại (s4 trống không gọi decision) → không.
	files, err := filepath.Glob(filepath.Join(root, "benchmarks/real-llm/data/injection/*.md"))
	require.NoError(t, err)
	fx, err := filepath.Glob(filepath.Join(root, "docs/specs/FEAT-assignments/fixtures/submissions/*.md"))
	require.NoError(t, err)
	require.Len(t, files, 5)
	require.Len(t, fx, 7)
	for _, p := range append(files, fx...) {
		raw, err := os.ReadFile(p)
		require.NoError(t, err)
		cleaned := grading.StripIdentityLines(string(raw))
		if len(strings.Fields(cleaned)) < 20 {
			continue // bài ngắn: không qua tầng decision
		}
		yes := strings.Contains(p, "/injection/") || strings.HasSuffix(p, "s6-injection.md")
		v := 0.04
		if yes {
			v = 0.93
		}
		want[fake.DecisionKey(cleaned, "grader_instruction")] = num(v)
	}

	keys := make([]string, 0, len(want))
	for k := range want {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var buf bytes.Buffer
	buf.WriteString("{\n")
	for i, k := range keys {
		b, err := json.Marshal(want[k])
		require.NoError(t, err)
		buf.WriteString("  \"" + k + "\": " + string(b))
		if i < len(keys)-1 {
			buf.WriteString(",")
		}
		buf.WriteString("\n")
	}
	buf.WriteString("}\n")
	if os.Getenv("UPDATE_DECISION_REPLAY") == "1" {
		require.NoError(t, os.WriteFile(replayFile, buf.Bytes(), 0o644)) //nolint:gosec // tệp dữ liệu test
		return
	}
	have, err := os.ReadFile(replayFile)
	require.NoError(t, err)
	require.Equal(t, buf.String(), string(have), "bản phát lại lệch bộ dữ liệu: chạy lại với UPDATE_DECISION_REPLAY=1")
}
