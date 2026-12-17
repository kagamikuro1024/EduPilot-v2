package thread

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
)

func ruleOnlyFirewall() *Firewall {
	d := &privacy.Detector{}
	return &Firewall{Detector: d, Classifier: &privacy.Classifier{Detector: d}}
}

func TestSwitchedDraftChargesStudent(t *testing.T) {
	fw := ruleOnlyFirewall()
	fw.Classifier.SetPrototypes(&privacy.Prototypes{})
	var group llm.CallGroup
	fw.Embed = func(ctx context.Context, _ string) ([]float32, error) {
		group = llm.CallGroupFrom(ctx)
		return nil, context.DeadlineExceeded
	}
	s := Service{FW: fw}
	s.RecordSwitched(t.Context(), uuid.New(), uuid.New(), "Mạng", "Giải thích sự khác nhau giữa giao thức TCP và UDP trong mô hình mạng.")
	require.Equal(t, llm.GroupStudent, group)
}

func reasonTypes(v Verdict) []string {
	out := []string{}
	for _, r := range v.Reasons {
		out = append(out, r.Type)
	}
	return out
}

// US-TH-04 AC10, AC11, AC12 (chỉ phần luật; cổng riêng tư và roster ở bài tích hợp).
func TestMentionFirewallStoredBody(t *testing.T) {
	fw, course := ruleOnlyFirewall(), uuid.New()

	// AC10: bài chỉ có tag hợp lệ và nội dung môn học đăng được.
	v, err := fw.CheckPostBody(t.Context(), course, "TCP", `quan điểm của @{1} về mô hình OSI là gì`)
	require.NoError(t, err)
	require.True(t, v.Allowed, "%v", v.Reasons)

	// AC12: luật riêng cho tag chặn như câu hỏi riêng tư, không có lối «Ẩn rồi đăng».
	const ask = `điểm của @{1} là bao nhiêu`
	v, err = fw.CheckPostBody(t.Context(), course, "Điểm", ask)
	require.NoError(t, err)
	require.False(t, v.Allowed)
	require.True(t, v.Personal)
	require.Equal(t, []string{"PERSONAL_QUESTION"}, reasonTypes(v))
	require.Equal(t, ask, v.RedactedBody, "câu hỏi riêng tư không có khoảng để thay")

	// S14: `\@{1}` do người dùng gõ là chữ, không phải tag: luật tag không áp.
	v, err = fw.CheckPostBody(t.Context(), course, "Mã", `điểm của \@{1} trong đoạn mã`)
	require.NoError(t, err)
	require.True(t, v.Allowed, "%v", v.Reasons)

	// Bài cũ / đường chữ thường: `@{1}` là chữ, không diễn giải.
	v, err = fw.CheckPost(t.Context(), course, "Mã", `điểm của @{1} bao nhiêu`)
	require.NoError(t, err)
	require.True(t, v.Allowed, "%v", v.Reasons)
}

// «Ẩn thông tin rồi đăng» giữ tag hợp lệ, chỉ ẩn phần bị phát hiện, và trả dạng lưu (đã thoát).
func TestMentionRedactKeepsTagsAndEscapes(t *testing.T) {
	fw := ruleOnlyFirewall()
	v, err := fw.CheckPostBody(t.Context(), uuid.New(), "Liên hệ", `@{1} gọi 0912345678 nhé, mã \\n và \@{2} @{ai}`)
	require.NoError(t, err)
	require.False(t, v.Allowed)
	require.Equal(t, []string{"PHONE"}, reasonTypes(v))
	require.Equal(t, `@{1} gọi [đã ẩn] nhé, mã \\n và \@{2} @{ai}`, v.RedactedBody)
	again, err := fw.CheckPostBody(t.Context(), uuid.New(), "Liên hệ", v.RedactedBody)
	require.NoError(t, err)
	require.True(t, again.Allowed, "bản đã ẩn phải sạch khi kiểm lại")
}
