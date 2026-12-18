package thread

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

// TestGeneratedReplyReadsSourceTag (đợt 1): kênh công khai đọc thẻ nguồn cuối câu trả lời; chỉ đăng câu có nguồn tài liệu, thẻ không bao giờ lọt ra bài đăng.
func TestGeneratedReplyReadsSourceTag(t *testing.T) {
	hits := []rag.Hit{{Cosine: .8, Title: "Bài 1", Text: "TCP bắt tay ba bước."}}
	for _, tc := range []struct{ text, reason string }{
		{"TCP bắt tay ba bước [1].\n<nguon>tai_lieu</nguon>", ""},
		{"Phần này không có trong tài liệu lớp, mình giải thích theo kiến thức chung: …\n<nguon>chung</nguon>", SkipNoContext},
		{"Câu này nằm ngoài nội dung lớp.\n<nguon>tu_choi</nguon>", SkipOutOfScope},
		{"TCP bắt tay ba bước [1].", ""}, // model cũ không ghi thẻ: giữ cách đọc cũ
	} {
		body, _, reason := generatedReply(tc.text, hits)
		require.Equal(t, tc.reason, reason, tc.text)
		require.NotContains(t, body, "nguon", tc.text)
		if reason == "" {
			require.Contains(t, body, "TCP bắt tay ba bước", tc.text)
		}
	}
}
