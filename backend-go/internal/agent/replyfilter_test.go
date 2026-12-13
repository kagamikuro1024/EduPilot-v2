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
		{"Chào bạn! " + msgNoEvidence + " cả [1]", ReplyNoContext, true, false},
		{"\u00a0**" + msgOutside + "**", ReplyOffTopic, true, false},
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
			err := f.Finish(send)
			require.Equal(t, c.incomplete, err != nil, "%q cắt tại %d", c.text, i)
			require.Equal(t, c.want, b.String(), "%q cắt tại %d", c.text, i)
			require.Equal(t, c.marked, f.MarkedRefusal(), "%q cắt tại %d", c.text, i)
		}
	}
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
