package agent

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

// TestCitationsSkipMathAndCode (review #209): bước xử lý số trích dẫn không đụng tới công thức và đoạn mã. Khoảng [0,1], chỉ số a[1] phải giữ nguyên chữ gốc
// và không bị coi là nguồn số 1; [1] là trích dẫn thật đứng ngay cạnh công thức vẫn được nhận.
func TestCitationsSkipMathAndCode(t *testing.T) {
	t.Parallel()
	hits := []rag.Hit{{DocumentID: uuid.New(), Title: "Bài 3", Text: "Xác suất nằm trong đoạn từ 0 tới 1."}, {DocumentID: uuid.New(), Title: "Bài 4", Text: "Mảng bắt đầu từ chỉ số 0."}}
	for _, tc := range []struct {
		name, in, out string
		cites         []int
	}{
		{"khoảng trong \\( \\)", `Xác suất \(p \in [0,1]\).`, `Xác suất \(p \in [0,1]\).`, nil},
		{"khoảng trong \\[ \\]", "Ta có\n\\[ f: [0,1] \\to [1,2] \\]\nnhư vậy.", "Ta có\n\\[ f: [0,1] \\to [1,2] \\]\nnhư vậy.", nil},
		{"khoảng trong $…$", "Xác suất $p \\in [0,1]$ luôn đúng.", "Xác suất $p \\in [0,1]$ luôn đúng.", nil},
		{"khoảng trong $$…$$", "$$\\int_{[1,2]} f$$", "$$\\int_{[1,2]} f$$", nil},
		{"khoảng ngoài công thức", "Giá trị nằm trong [0,1].", "Giá trị nằm trong [0,1].", nil},
		{"a[1] trong mã dòng", "Phần tử thứ hai là `a[1]`.", "Phần tử thứ hai là `a[1]`.", nil},
		{"a[1] trong khối mã", "Ví dụ:\n```c\nint a[2] = {1, 2};\nprintf(\"%d\", a[1]);\n```\nhết.", "Ví dụ:\n```c\nint a[2] = {1, 2};\nprintf(\"%d\", a[1]);\n```\nhết.", nil},
		{"trích dẫn cạnh công thức", "Xác suất $p \\in [0,1]$ [1].", "Xác suất $p \\in [0,1]$ [1].", []int{1}},
		{"trích dẫn cạnh mã", "Mảng đánh số từ 0, nên `a[1]` là phần tử thứ hai [2].", "Mảng đánh số từ 0, nên `a[1]` là phần tử thứ hai [2].", []int{2}},
		{"trích dẫn thường", "Xác suất từ 0 tới 1 [1, 2].", "Xác suất từ 0 tới 1 [1] [2].", []int{1, 2}},
		{"giá tiền không phải công thức", "Giá $5 và $10 [1].", "Giá $5 và $10 [1].", []int{1}},
	} {
		got, cites := ExtractCitations(tc.in, hits)
		require.Equal(t, tc.out, got, tc.name)
		var ns []int
		for _, c := range cites {
			ns = append(ns, c.N)
		}
		require.Equal(t, tc.cites, ns, tc.name)
	}
	require.Equal(t, `\(p \in [0,1]\) và `+"`a[1]`.", StripCitationMarks(`\(p \in [0,1]\) [1] và `+"`a[1]` [2]."))
	require.False(t, hasCitation(`Xác suất \(p \in [0,1]\).`, 2), "[0,1] trong công thức không phải dẫn nguồn")
	require.Equal(t, GeneralKnowledgeLead+"\n\n"+`Xác suất \(p \in [0,1]\).`, GeneralReply(`Xác suất \(p \in [0,1]\) [1].`), "kiến thức chung bỏ [n] mà giữ công thức")
}
