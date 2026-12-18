package thread

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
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

// TestGeneratedReplyWithGeneral (đợt 3, THREAD_AI_SHARED_PIPELINE): câu kiến thức chung được đăng kèm câu mở đầu, không dẫn nguồn; tắt cờ thì như cũ.
func TestGeneratedReplyWithGeneral(t *testing.T) {
	hits := []rag.Hit{{Cosine: .8, Title: "Bài 1", Text: "TCP bắt tay ba bước."}}
	lead := agent.GeneralKnowledgeLead
	for _, tc := range []struct{ text, body, reason string }{
		{lead + " UDP không cần bắt tay [1].\n<nguon>chung</nguon>", lead + " UDP không cần bắt tay.", ""},
		{"UDP không cần bắt tay.\n<nguon>chung</nguon>", lead + "\n\nUDP không cần bắt tay.", ""},
		{lead + "\n<nguon>chung</nguon>", "", SkipLLMUnavailable},
		{"Câu này nằm ngoài nội dung lớp.\n<nguon>tu_choi</nguon>", "", SkipOutOfScope},
	} {
		body, cites, reason, general := generatedReplyWith(tc.text, hits, true)
		require.Equal(t, tc.reason, reason, tc.text)
		require.Empty(t, cites, tc.text)
		require.Equal(t, reason == "", general, tc.text)
		if reason == "" {
			require.Equal(t, tc.body, body, tc.text)
		}
		_, _, off, _ := generatedReplyWith(tc.text, hits, false)
		require.NotEmpty(t, off, "tắt cờ: không đăng câu kiến thức chung")
	}
	body, cites, reason, general := generatedReplyWith("TCP bắt tay ba bước [1].\n<nguon>tai_lieu</nguon>", hits, true)
	require.Empty(t, reason)
	require.False(t, general)
	require.Len(t, cites, 1)
	require.Contains(t, body, "TCP")
}
