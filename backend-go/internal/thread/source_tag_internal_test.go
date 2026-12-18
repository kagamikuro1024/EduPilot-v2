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
		{"TCP bắt tay ba bước.", SkipNoContext}, // thiếu thẻ, không dẫn [n]: không nhận là có nguồn, không đăng (review #209)
		{"TCP bắt tay ba bước [1].", ""},        // thiếu thẻ nhưng dẫn đúng đoạn [1]: nguồn là chính đoạn được dẫn
		{"TCP bắt tay ba bước [7].", SkipNoContext},
		{"Phần này không có trong tài liệu lớp, mình giải thích theo kiến thức chung: TCP bắt tay ba bước [1].", SkipNoContext}, // thiếu thẻ, có nhãn chung
		{"TCP bắt tay ba bước [1].\n\nPhần dưới đây không có trong tài liệu lớp, mình giải thích thêm theo kiến thức chung:\n\nUDP thì không bắt tay.\n<nguon>hon_hop</nguon>", ""},
		{"TCP bắt tay ba bước.\n<nguon>hon_hop</nguon>", SkipNoContext},
		{"TCP bắt tay ba bước [1]. UDP thì không bắt tay.\n<nguon>hon_hop</nguon>", SkipNoContext}, // C3: phần thêm lẫn trong đoạn có [n]
		{"TCP bắt tay ba bước.\n<nguon>tai_lieu</nguon>", SkipNoContext},                           // C5: thẻ tài liệu nhưng không dẫn
		{"TCP bắt tay ba bước [7].\n<nguon>tai_lieu</nguon>", SkipNoContext},                       // C5: chỉ dẫn đoạn không tồn tại
		{"  \n<nguon>tai_lieu</nguon>", SkipLLMUnavailable},
		{"   ", SkipLLMUnavailable},
	} {
		body, _, reason := generatedReply(tc.text, hits)
		require.Equal(t, tc.reason, reason, tc.text)
		require.NotContains(t, body, "nguon", tc.text)
		if reason == "" {
			require.Contains(t, body, "TCP bắt tay ba bước", tc.text)
			require.NotContains(t, body, "UDP", "kênh công khai chỉ đăng phần theo tài liệu của câu pha trộn")
			require.NotContains(t, body, "kiến thức chung", tc.text)
		}
	}
}
