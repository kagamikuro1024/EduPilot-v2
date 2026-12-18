package agent

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

// Các ca của góp ý #209: nhận nhãn khi model quên thẻ, câu pha trộn, quy chế, câu phát lại và lớp chặn nhờ việc.

func TestInferSourceFromLabels(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		text string
		want AnswerSource
	}{
		{GeneralKnowledgeLead + " đạo hàm riêng là…", SourceGeneral},
		{"  \n" + GeneralKnowledgeLead + "\n\nđạo hàm riêng là…", SourceGeneral},
		{"TCP bắt tay ba bước [1].\n\n" + MixedLead + "\n\nUDP thì không.", SourceMixed},
		{"TCP bắt tay ba bước [1].", ""},
		{"Nói thêm: " + GeneralKnowledgeLead, ""}, // nhãn chung chỉ có nghĩa ở đầu câu
	} {
		require.Equal(t, tc.want, InferSource(tc.text), tc.text)
		body, src := CutSourceTag(tc.text)
		require.Equal(t, tc.want, src, "CutSourceTag dùng InferSource khi thiếu thẻ: %s", tc.text)
		require.Equal(t, tc.text, body)
	}
	_, src := CutSourceTag(GeneralKnowledgeLead + " …\n<nguon>tai_lieu</nguon>")
	require.Equal(t, SourceDocs, src, "có thẻ thì thẻ quyết")
	_, src = CutSourceTag("…\n<nguon>hon_hop</nguon>")
	require.Equal(t, SourceMixed, src)
}

func TestGeneralReplyDropsMarksAndAddsLabel(t *testing.T) {
	t.Parallel()
	got := GeneralReply("TCP dùng bắt tay ba bước [1]. Còn UDP thì không [2, 3].")
	require.Equal(t, GeneralKnowledgeLead+"\n\nTCP dùng bắt tay ba bước. Còn UDP thì không.", got)
	require.Equal(t, got, GeneralReply(got), "đã có nhãn thì không thêm lần nữa")
	require.Empty(t, GeneralReply(" [1] "))
}

func TestMixedReplyKeepsDocsMarksOnly(t *testing.T) {
	t.Parallel()
	docs := "TCP bắt tay ba bước [1]. Gói SYN mở kết nối [2]."
	withLead := docs + "\n\n" + MixedLead + "\n\nUDP không bắt tay [1], nên nhanh hơn."
	want := docs + "\n\n" + MixedLead + "\n\nUDP không bắt tay, nên nhanh hơn."
	require.Equal(t, want, MixedReply(withLead), "phần thêm bỏ [n], phần tài liệu giữ")

	// Model quên dòng MixedLead: tách sau đoạn cuối còn [n].
	noLead := docs + "\n\nĐoạn giữa vẫn thuộc tài liệu [2].\n\nUDP không bắt tay, nên nhanh hơn."
	require.Equal(t, docs+"\n\nĐoạn giữa vẫn thuộc tài liệu [2].\n\n"+MixedLead+"\n\nUDP không bắt tay, nên nhanh hơn.", MixedReply(noLead))
	require.Equal(t, docs, MixedReply(docs), "mọi đoạn đều theo tài liệu: không thêm nhãn")
	require.Equal(t, GeneralReply("UDP không bắt tay."), MixedReply("UDP không bắt tay."), "không có phần theo tài liệu: xử lý như kiến thức chung")

	d, extra, ok := SplitMixed(withLead)
	require.True(t, ok)
	require.Equal(t, docs, d)
	require.Equal(t, "UDP không bắt tay, nên nhanh hơn.", extra)
	_, _, ok = SplitMixed(MixedLead + "\n\nUDP.")
	require.False(t, ok)
}

func TestSystemPromptKeepsRegulationToDocs(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"<nguon>hon_hop</nguon>", MixedLead, "Quy chế và quy định của lớp", "không trả lời theo thông lệ"} {
		require.Contains(t, SystemPrompt, s)
	}
}

func TestAsksRegulation(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"Vắng mấy buổi thì bị cấm thi ạ?", "vang may buoi thi bi cam thi", "Cách tính điểm quá trình thế nào?", "Nộp muộn có bị trừ điểm không",
		"Điều kiện dự thi cuối kỳ là gì", "Trọng số điểm giữa kỳ là bao nhiêu", "Em có phải học lại không", "Phúc khảo bài thi thế nào"} {
		require.True(t, AsksRegulation(s), s)
	}
	for _, s := range []string{"Trọng số trong mạng nơ-ron là gì", "Học lại bài TCP thế nào cho nhanh", "TCP bắt tay ba bước thế nào", "Đạo hàm riêng là gì"} {
		require.False(t, AsksRegulation(s), s)
	}
}

// TestRegulationNeverExempt: câu quy chế không được miễn chuyển giảng viên dù câu trả lời gắn nhãn kiến thức chung; câu kiến thức môn học thì được miễn,
// kể cả khi phát lại từ cache (người hỏi sau không thấy "chưa đủ chắc chắn").
func TestRegulationNeverExempt(t *testing.T) {
	t.Parallel()
	answer := GeneralKnowledgeLead + " thường sinh viên vắng quá 20% số buổi thì bị cấm thi."
	o := Outcome{Plan: IntentCourseQA, Hits: withCos(0.45), Source: SourceGeneral, Policy: true}
	m := o.Metadata(answer, dec("0.80"), false, 0)
	require.True(t, m.LowConfidence)
	ok, origin := m.ShouldEscalate(IntentCourseQA)
	require.True(t, ok)
	require.Equal(t, OriginAutoLowConfidence, origin)

	o.Policy = false
	require.False(t, o.Metadata(answer, dec("0.80"), false, 0).LowConfidence)

	low := Outcome{Plan: IntentCourseQA, Cached: true, Source: SourceGeneral}
	low.Replay.Confidence.Decimal, low.Replay.Confidence.Valid = dec("0.30"), true
	require.False(t, low.Metadata(answer, dec("0.80"), false, 0).LowConfidence, "câu chung phát lại vẫn được miễn")
	low.Policy = true
	require.True(t, low.Metadata(answer, dec("0.80"), false, 0).LowConfidence, "câu quy chế phát lại thì không")
	low.Policy, low.Source = false, SourceDocs
	require.True(t, low.Metadata(answer, dec("0.80"), false, 0).LowConfidence, "câu theo tài liệu dưới ngưỡng vẫn là chưa chắc")
}

// TestMixedGroundednessOnDocsPart: độ bám nguồn của câu pha trộn chỉ tính trên phần theo tài liệu.
func TestMixedGroundednessOnDocsPart(t *testing.T) {
	t.Parallel()
	hits := []rag.Hit{{DocumentID: uuid.New(), Title: "Bài 1", Text: "TCP bắt tay ba bước để mở kết nối tin cậy.", Cosine: 0.8}}
	docs := "TCP bắt tay ba bước để mở kết nối tin cậy [1]."
	answer := docs + "\n\n" + MixedLead + "\n\nNgoài ra QUIC chạy trên UDP và gộp bước bắt tay với mã hoá để giảm độ trễ khi mở kết nối mới."
	o := Outcome{Plan: IntentCourseQA, Hits: hits, Source: SourceMixed}
	m := o.Metadata(answer, dec("0.50"), false, 0)
	require.True(t, Groundedness(docs, hits).Equal(m.Groundedness))
	require.Equal(t, SourceMixed, m.Source)
}

// TestStoreAnswerKeepsSource: câu lưu cache mang thẻ nguồn của lần sinh đầu (review #209).
func TestStoreAnswerKeepsSource(t *testing.T) {
	t.Parallel()
	a := &Agent{Cache: &AnswerCache{Redis: memKV{}}}
	out := Outcome{CacheKey: "k-general", Source: SourceGeneral}
	a.StoreAnswer(t.Context(), out, GeneralKnowledgeLead+" …", nil, ResponseMetadata{Source: SourceGeneral})
	got, ok := a.Cache.Get(t.Context(), "k-general")
	require.True(t, ok)
	require.Equal(t, SourceGeneral, got.Source)

	out = Outcome{CacheKey: "k-mixed", Source: SourceMixed}
	a.StoreAnswer(t.Context(), out, "…", nil, ResponseMetadata{})
	got, ok = a.Cache.Get(t.Context(), "k-mixed")
	require.True(t, ok)
	require.Equal(t, SourceMixed, got.Source, "metadata không có thẻ thì lấy thẻ của Outcome")
}

// TestChoreNeedsLessonContent: «để nhớ / để ôn / để học» chỉ miễn lớp chặn khi câu có nội dung môn học và không phải chuyện tình cảm (review #209 mục 6).
func TestChoreNeedsLessonContent(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"Viết CV giúp em để học bổng", "Soạn đơn xin nghỉ giúp em để ôn thi", "Viết bài thơ tình để nhớ người yêu cũ", "Xin bài thơ tình để nhớ em ấy"} {
		require.True(t, asksChore(keyText(s)), s)
	}
	for _, s := range []string{"Làm bài thơ để dễ nhớ 7 tầng OSI", "Đặt câu vần để nhớ các bước bắt tay của TCP"} {
		require.False(t, asksChore(keyText(s)), s)
	}
}
