package agent

import (
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/stretchr/testify/require"
)

func TestReplyFilterChunkBoundaries(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		text, want string
		marked     bool
		incomplete bool
	}{
		{msgOutside, ReplyOffTopic, true, false},
		{msgNoEvidence, ReplyNoContext, true, false},
		{"Chào bạn! " + msgNoEvidence + " [1]", ReplyNoContext, true, false},
		{"Xin chào em! " + msgNoEvidence, ReplyNoContext, true, false},
		{"\u00a0**" + msgOutside + "**", ReplyOffTopic, true, false},
		{"TCP [1] " + msgOutside, "TCP [1] ", false, false},
		{strings.Repeat("ế", 64) + msgOutside, ReplyOffTopic, true, false},
		{strings.Repeat("ế", 65) + msgOutside, strings.Repeat("ế", 65), false, false},
		{"Tài liệu [1]. Câu [OUT" + msgNoEvidence + "SIDE].", "Tài liệu [1]. Câu [OUT SIDE].", false, false},
		{"TCP " + msgNoEvidence + " hoạt động [1].", "TCP  hoạt động [1].", false, false},
		{"**TCP** [1]; TLS " + msgOutside + " dùng mã hoá " + msgNoEvidence + ".", "**TCP** [1]; TLS  dùng mã hoá .", false, false},
		{"Câu trả lời [1].", "Câu trả lời [1].", false, false},
		{"TCP [NO_E", "TCP ", false, true},
		{"\u00a0 \n\t", "", false, true},
	} {
		for i := 0; i <= len(c.text); i++ {
			if i < len(c.text) && !utf8.RuneStart(c.text[i]) {
				continue
			}
			var f ReplyFilter
			var b strings.Builder
			send := func(s string) { b.WriteString(s) }
			f.Push(c.text[:i], send)
			f.Push(c.text[i:], send)
			display := b.String()
			replacement, err := f.Finish(display)
			require.Equal(t, c.incomplete, err != nil, "%q cắt tại %d", c.text, i)
			require.NotContains(t, display, msgNoEvidence)
			require.NotContains(t, display, msgOutside)
			require.Equal(t, c.marked, replacement != "", "%q cắt tại %d", c.text, i)
			if replacement != "" {
				display = replacement
			}
			require.Equal(t, c.want, display, "%q cắt tại %d", c.text, i)
			require.Equal(t, strings.Contains(c.text, msgOutside) || strings.Contains(c.text, msgNoEvidence), f.SawMarker())
		}
	}
}

func TestOpeningStreamsBeforeProviderFinishes(t *testing.T) {
	t.Parallel()
	var filter ReplyFilter
	var b strings.Builder
	emit := func(s string) { b.WriteString(s) }
	filter.Push("Chào bạn! [NO_", emit)
	require.Equal(t, "Chào bạn! ", b.String(), "chỉ giữ đuôi mã khi provider còn chạy")
	_, err := filter.Finish(b.String())
	require.Error(t, err)
	require.Equal(t, "Chào bạn! ", b.String())
	filter.Push("EVIDENCE]", emit)
	reply, err := filter.Finish(b.String())
	require.NoError(t, err)
	require.Equal(t, ReplyNoContext, reply)
	require.Equal(t, "Chào bạn! ", b.String(), "thay chữ ở DONE, không phát lại token")
}

func TestMarkerDeletionDoesNotJoinAnotherMarker(t *testing.T) {
	t.Parallel()
	const prefix = "Đoạn có nguồn [1]. Cụm [OUT"
	var filter ReplyFilter
	var b strings.Builder
	emit := func(s string) { b.WriteString(s) }
	for _, chunk := range []string{prefix, msgNoEvidence, "SIDE]."} {
		filter.Push(chunk, emit)
	}
	_, err := filter.Finish(b.String())
	require.NoError(t, err)
	const want = "Đoạn có nguồn [1]. Cụm [OUT SIDE]."
	require.Equal(t, want, b.String())
	require.Equal(t, want, StripReplyMarkers(prefix+msgNoEvidence+"SIDE]."))
}

func TestMarkedRefusalTextBeatsToolMetadata(t *testing.T) {
	t.Parallel()
	for _, plan := range []Intent{IntentLibrary, IntentUpcoming} {
		o := Outcome{Plan: plan, Blocks: []Block{{Kind: "facts"}}}
		m := o.Metadata(ReplyNoContext, dec("0.8"), false, 0)
		require.True(t, m.LowConfidence)
		require.True(t, m.Confidence.Decimal.IsZero())
		m = o.Metadata("Có lịch học vào thứ hai.", dec("0.8"), false, 0)
		require.False(t, m.LowConfidence)
		require.True(t, m.Confidence.Decimal.Equal(dec("1")))
	}
}
