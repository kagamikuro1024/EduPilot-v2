package llm

// Tên mô hình mặc định của đường dự phòng env (SRS 4.2). Đổi bằng DB, không cần sửa mã. Hai mô hình dự phòng cũ
// (claude-3-5-haiku-latest, gemini-2.0-flash) đã bị nhà cung cấp gỡ — docs/research/2026-10-03-openai-go-compat.md.
// Kiểm ngày 2026-12-13 ở trang chính thức: claude-haiku-5-5 giữ ít nhất tới 2027-10-07 (platform.claude.com/docs/en/about-claude/model-deprecations);
// gemini-3.6-flash chưa có lịch tắt (aistudio.google.com/docs/deprecations); gpt-4o-mini TẮT 2027-01-14 (developers.openai.com/api/docs/deprecations) — xem Nợ ở docs/PROGRESS.md.
const (
	DefaultOpenAIChat      = "gpt-4o-mini"
	DefaultOpenAIEmbedding = "text-embedding-3-small"
	DefaultAnthropicChat   = "claude-haiku-5-5"
	DefaultGeminiChat      = "gemini-3.6-flash"
	FakeChatModel          = "fake-chat"
	FakeEmbedModel         = "fake-embed"
)

// ChatTasks là sáu tác vụ dùng mô hình chat.
func ChatTasks() []Task {
	return []Task{TaskChat, TaskClassify, TaskUtility, TaskGrading, TaskQuestionGen, TaskInsight}
}
