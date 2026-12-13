package crm

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// TestKeepKnownNumbers: câu có số không nằm trong số liệu đã gửi bị bỏ; câu không có số và câu đúng số giữ nguyên chữ.
func TestKeepKnownNumbers(t *testing.T) {
	t.Parallel()
	payload := `{"attendance":{"recorded":7,"absent":3},"participation":{"points_total":"0.50"},"study_minutes_by_week":[120,90,null,45],"asks_by_week":[1,0,2,0]}`
	got := keepKnownNumbers(AISummaryDraft{
		Summary:     "Sinh viên vắng 3 trên 7 buổi. Tổng thời gian học là 255 phút. Điểm cộng là 0,5.",
		Strengths:   []string{"Có đặt câu hỏi đều đặn.", "Học 99 phút mỗi tuần"},
		Concerns:    []string{"Vắng 3 buổi"},
		Suggestions: []string{"Nên theo dõi trong 4 tuần tới."},
	}, payload)
	require.Equal(t, "Sinh viên vắng 3 trên 7 buổi. Điểm cộng là 0,5.", got.Summary)
	require.Equal(t, []string{"Có đặt câu hỏi đều đặn."}, got.Strengths)
	require.Equal(t, []string{"Vắng 3 buổi"}, got.Concerns)
	require.Equal(t, []string{"Nên theo dõi trong 4 tuần tới."}, got.Suggestions)
}
