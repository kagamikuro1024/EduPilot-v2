package agent

import "testing"

// TestAnswersWithoutModel: câu mà luật trả lời thẳng (còn chạy khi hết trần lời gọi) tách khỏi câu cần mô hình hoặc nhúng.
func TestAnswersWithoutModel(t *testing.T) {
	t.Parallel()
	for text, want := range map[string]bool{
		"em muốn chết":                     true, // khủng hoảng
		"xin chào":                         true, // chào hỏi
		"cảm ơn bạn":                       true,
		"làm hộ em bài tập lớn":            true, // xin làm hộ: câu mẫu
		"giảng viên của lớp là ai":         true, // thông tin lớp
		"ai trong lớp được điểm cao nhất":  true, // hỏi hộ kết quả người khác
		"giải thích giao thức TCP":         false,
		"mô tả quy trình ba bước bắt tay":  false,
		"điểm giữa kỳ của em là bao nhiêu": false, // dữ liệu cá nhân có thể kèm kiến thức: không đảm bảo 0 lời gọi
	} {
		if got := AnswersWithoutModel(text); got != want {
			t.Errorf("AnswersWithoutModel(%q) = %v, muốn %v", text, got, want)
		}
	}
}
