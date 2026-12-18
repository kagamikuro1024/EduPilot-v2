package ingest

import (
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/stretchr/testify/require"
)

// Đợt 2: tắt cờ thì chuỗi nhúng giữ nguyên như trước (vectơ cũ vẫn khớp kiểu).
func TestEmbedInputsOffKeepsOldInput(t *testing.T) {
	chunks := []Chunk{{Heading: "TCP", Text: "Bắt tay ba bước."}, {Text: "Đoạn không tiêu đề."}}
	got := EmbedInputs(false, "Mạng máy tính", chunks)
	require.Equal(t, []string{EmbedInput(chunks[0]), EmbedInput(chunks[1])}, got)
}

func TestContextEmbedInputCarriesTitleHeadingAndOverlap(t *testing.T) {
	prev := strings.Repeat("phần mở đầu ", 30) + "cuối đoạn trước nói về cửa sổ trượt"
	chunks := []Chunk{{Heading: "Chương 3", Text: prev}, {Heading: "3.2 Điều khiển luồng", Text: "Bên nhận báo kích thước cửa sổ."}}
	got := EmbedInputs(true, "Bài giảng Mạng máy tính", chunks)
	require.True(t, strings.HasPrefix(got[0], "Tài liệu: Bài giảng Mạng máy tính\nMục: Chương 3\n"))
	require.NotContains(t, got[0], "…", "đoạn đầu không có gì để gối")
	second := got[1]
	require.True(t, strings.HasPrefix(second, "Tài liệu: Bài giảng Mạng máy tính\nMục: 3.2 Điều khiển luồng\n…"))
	require.Contains(t, second, "cuối đoạn trước nói về cửa sổ trượt")
	require.True(t, strings.HasSuffix(second, "\nBên nhận báo kích thước cửa sổ."))
	lines := strings.Split(second, "\n")
	tail := strings.TrimPrefix(lines[2], "…")
	require.LessOrEqual(t, utf8.RuneCountInString(tail), EmbedOverlap)
	require.False(t, strings.HasPrefix(tail, "hần"), "không cắt giữa chữ")
}

func TestContextEmbedInputWithoutTitleOrHeading(t *testing.T) {
	require.Equal(t, "Chỉ có chữ.", ContextEmbedInput("  ", "", Chunk{Text: "Chỉ có chữ."}))
}

func TestOverlapTailShortAndUnbroken(t *testing.T) {
	require.Equal(t, "ngắn", overlapTail(" ngắn ", 120))
	long := strings.Repeat("x", 200)
	require.Equal(t, 120, utf8.RuneCountInString(overlapTail(long, 120)), "không có khoảng trắng thì cắt cứng")
}

func TestEmbedContextFlag(t *testing.T) {
	env := func(v string) func(string) string {
		return func(k string) string {
			if k == "INGEST_EMBED_CONTEXT" {
				return v
			}
			return ""
		}
	}
	require.False(t, LoadSettings(env("")).EmbedContext, "mặc định tắt")
	require.True(t, LoadSettings(env("true")).EmbedContext)
	require.True(t, LoadSettings(env("1")).EmbedContext)
	require.False(t, LoadSettings(env("no")).EmbedContext)
}
