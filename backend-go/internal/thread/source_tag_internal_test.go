package thread

import (
	"strings"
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
		body, cites, reason, general := generatedReplyWith(tc.text, hits, true, "")
		require.Equal(t, tc.reason, reason, tc.text)
		require.Empty(t, cites, tc.text)
		require.Equal(t, reason == "", general, tc.text)
		if reason == "" {
			require.Equal(t, tc.body, body, tc.text)
		}
		_, _, off, _ := generatedReplyWith(tc.text, hits, false, "")
		require.NotEmpty(t, off, "tắt cờ: không đăng câu kiến thức chung")
	}
	body, cites, reason, general := generatedReplyWith("TCP bắt tay ba bước [1].\n<nguon>tai_lieu</nguon>", hits, true, "")
	require.Empty(t, reason)
	require.False(t, general)
	require.Len(t, cites, 1)
	require.Contains(t, body, "TCP")
}

func TestPermissionRequiresDirectClause(t *testing.T) {
	const retake = "Sinh viên được thi lại một lần."
	body, cites, reason, _ := generatedReplyWith("[1]:1\n<nguon>tai_lieu</nguon>", []rag.Hit{{Text: retake}}, true, regulationQuestion("Em có được thi lại không?"))
	require.Empty(t, reason)
	require.Equal(t, "«"+retake+"» [1]", body)
	require.Len(t, cites, 1)

	q := regulationQuestion("Em được miễn thi lại không?")
	require.NotEmpty(t, q)
	const rule = "Sinh viên không được miễn thi lại."
	hits := []rag.Hit{{Text: "Được thi lại."}, {Text: rule}, {Text: "Sinh viên được miễn thi lại?"}, {Text: "Sinh viên được miễn thi lại lần hai."}}
	for _, shared := range []bool{false, true} {
		for _, text := range []string{"[1]:1", "Được thi lại [1].", "Không thấy cấm nên được miễn [1].", "[1]:1 [2]:1", "[3]:1", "[4]:1"} {
			body, cites, reason, _ := generatedReplyWith(text+"\n<nguon>tai_lieu</nguon>", hits, shared, q)
			require.Equal(t, SkipNoContext, reason, text)
			require.Empty(t, body)
			require.Empty(t, cites)
		}
		body, cites, reason, _ := generatedReplyWith("[2]:1\n<nguon>tai_lieu</nguon>", hits, shared, q)
		require.Empty(t, reason)
		require.Equal(t, "«"+rule+"» [2]", body)
		require.Len(t, cites, 1)
	}
}

const (
	mixedDocs  = "TCP bắt tay ba bước [1]."
	mixedExtra = "UDP thì không bắt tay."
)

// Câu quy chế (tiêu đề, thân, bài @AI hoặc ngữ cảnh nhánh): kiến thức chung và pha trộn đều đóng, kể cả khi đường chung bật. Chỉ câu theo tài liệu có [n] hợp lệ được đăng.
func TestGeneratedReplyRegulationFailsClosed(t *testing.T) {
	hits := []rag.Hit{{Cosine: .8, Title: "Quy chế", Text: "Sinh viên được thi lại một lần."}}
	mixed := mixedDocs + "\n\n" + agent.MixedLead + "\n\n" + mixedExtra
	for name, text := range map[string]string{
		"chung có thẻ":       "Thường thì được thi lại hai lần.\n<nguon>chung</nguon>",
		"chung thiếu thẻ":    agent.GeneralKnowledgeLead + " thường thì được thi lại hai lần.",
		"hon_hop có thẻ":     mixed + "\n<nguon>hon_hop</nguon>",
		"hon_hop thiếu thẻ":  mixed,
		"tai_lieu không [n]": "Thường thì được thi lại hai lần.\n<nguon>tai_lieu</nguon>",
	} {
		for _, allow := range []bool{true, false} {
			body, cites, reason, general := generatedReplyWith(text, hits, allow, "Quy chế thi lại?")
			require.Equal(t, SkipNoContext, reason, "%s allow=%v", name, allow)
			require.Empty(t, body, name)
			require.Empty(t, cites, name)
			require.False(t, general, name)
		}
	}
	body, cites, reason, general := generatedReplyWith("Được thi lại một lần [1].\n<nguon>tai_lieu</nguon>", hits, true, "Quy chế thi lại?")
	require.Empty(t, reason)
	require.False(t, general)
	require.Len(t, cites, 1)
	require.Equal(t, "Được thi lại một lần [1].", body)
	_, _, reason, general = generatedReplyWith("Thường thì được thi lại hai lần.\n<nguon>chung</nguon>", hits, true, "")
	require.Empty(t, reason, "câu thường: đường chung vẫn đăng câu kiến thức chung có nhãn")
	require.True(t, general)
}

// Thẻ tai_lieu không thay được dẫn nguồn: không có [n] trỏ đúng đoạn thì không đăng.
func TestGeneratedReplyTaggedDocsNeedsValidCitation(t *testing.T) {
	hits := []rag.Hit{{Cosine: .8, Title: "Bài 1", Text: "TCP bắt tay ba bước."}}
	for name, text := range map[string]string{
		"không [n]":           "TCP bắt tay ba bước.\n<nguon>tai_lieu</nguon>",
		"[n] ngoài danh sách": "TCP bắt tay ba bước [7].\n<nguon>tai_lieu</nguon>",
		"[0]":                 "TCP bắt tay ba bước [0].\n<nguon>tai_lieu</nguon>",
		"chỉ số trong mã":     "Gọi `a[1]` để lấy phần tử đầu.\n<nguon>tai_lieu</nguon>",
	} {
		for _, allow := range []bool{true, false} {
			body, cites, reason, _ := generatedReplyWith(text, hits, allow, "")
			require.Equal(t, SkipNoContext, reason, "%s allow=%v", name, allow)
			require.Empty(t, body, name)
			require.Empty(t, cites, name)
		}
	}
}

// Pha trộn chỉ nhận khi hai phần tách rõ bằng dòng MixedLead: không đoán chỗ cắt, không đổi sang kiến thức chung.
func TestGeneratedReplyMixedNeedsClearSeparator(t *testing.T) {
	hits := []rag.Hit{{Cosine: .8, Title: "Bài 1", Text: "TCP bắt tay ba bước."}}
	lead := agent.MixedLead
	for name, text := range map[string]string{
		"thiếu dòng tách":        mixedDocs + "\n\n" + mixedExtra + "\n<nguon>hon_hop</nguon>",
		"phần thêm đứng trước":   lead + "\n\n" + mixedExtra + "\n\n" + mixedDocs + "\n<nguon>hon_hop</nguon>",
		"không có phần tài liệu": lead + "\n\n" + mixedExtra + "\n<nguon>hon_hop</nguon>",
		"tách hai lần":           mixedDocs + "\n\n" + lead + "\n\n" + mixedExtra + "\n\n" + lead + "\n\nQUIC.\n<nguon>hon_hop</nguon>",
		"phần thêm là từ chối":   mixedDocs + "\n\n" + lead + "\n\n[NO_EVIDENCE]\n<nguon>hon_hop</nguon>",
	} {
		for _, allow := range []bool{true, false} {
			body, cites, reason, general := generatedReplyWith(text, hits, allow, "")
			require.Equal(t, SkipNoContext, reason, "%s allow=%v", name, allow)
			require.Empty(t, body, name)
			require.Empty(t, cites, name)
			require.False(t, general, name)
		}
	}
	text := mixedDocs + "\n\n" + lead + "\n\n" + mixedExtra + " Xem thêm [1].\n<nguon>hon_hop</nguon>"
	body, cites, reason, general := generatedReplyWith(text, hits, true, "")
	require.Empty(t, reason)
	require.False(t, general)
	require.Len(t, cites, 1)
	require.Equal(t, mixedDocs+"\n\n"+lead+"\n\n"+mixedExtra+" Xem thêm.", body, "phần thêm không giữ [n]")
	body, _, reason, _ = generatedReplyWith(text, hits, false, "")
	require.Empty(t, reason)
	require.Equal(t, mixedDocs, body, "không bật đường chung: chỉ phần theo tài liệu")
	require.False(t, strings.Contains(body, mixedExtra))
}
