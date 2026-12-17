package agent

// AnswersWithoutModel: câu mà luật trả lời thẳng bằng Go, không gọi nhà cung cấp lần nào (cả nhúng): khủng hoảng, chào hỏi, ngoài phạm vi, thông tin lớp, hồ sơ, hỏi hộ.
// Chat dùng để vẫn trả lời khi trần lời gọi trong ngày đã hết. Chỉ dựa trên chữ của tin; câu nối tiếp đổi nghĩa theo lượt trước thì tính là cần mô hình.
func AnswersWithoutModel(text string) bool {
	switch DetectIntent(text) {
	case IntentCrisis, IntentSmalltalk, IntentOffTopic, IntentCourseInfo, IntentProfile:
		return true
	}
	return asksOtherResults(text)
}
