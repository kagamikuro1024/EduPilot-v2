package forumbody_test

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/forumbody"
)

func yes() *bool { t := true; return &t }

func names(slot int) string { return map[int]string{1: "An Nguyễn (A)", 2: "Bình Lê"}[slot] }

// SRS §5.7 / §6.2: ví dụ gốc của spec.
const specBody = `\\ \@{1} @{1} \@{ai} @{ai}`

func TestParseSpecExample(t *testing.T) {
	segs := forumbody.Parse(specBody)
	require.Equal(t, []forumbody.Seg{
		{Kind: forumbody.Text, Text: `\ @{1} `},
		{Kind: forumbody.Slot, Slot: 1},
		{Kind: forumbody.Text, Text: ` @{ai} `},
		{Kind: forumbody.AI},
	}, segs)
	require.Equal(t, specBody, forumbody.Format(segs), "Parse→Format giữ đúng chuỗi đã thoát")
}

func TestRenderModes(t *testing.T) {
	require.Equal(t, `\ @{1} An Nguyễn (A) @{ai} AI`, forumbody.Display(specBody, yes(), names))
	require.Equal(t, `\ @{1} @{1} @{ai} @{ai}`, forumbody.Identify(specBody, yes()))
	require.Equal(t, `\ @{1} bạn học @{ai}`, forumbody.Neutral(specBody, yes()), "@{ai} thật bị bỏ, dấu thoát thành chữ")
	require.Equal(t, "bạn học xem giúp mình, cho ví dụ đi", forumbody.Neutral(`@{1} xem giúp mình, @{ai} cho ví dụ đi`, yes()))
}

func TestNeutralAIJoin(t *testing.T) {
	for in, want := range map[string]string{
		`@{ai} cho ví dụ đi`:          "cho ví dụ đi",
		`giúp mình @{ai}`:             "giúp mình",
		`a @{ai} b`:                   "a b",
		`a@{ai}b`:                     "ab",
		`@{ai}`:                       "",
		`@{ai} @{1}`:                  "bạn học",
		`hỏi @{1} và @{2} giùm @{ai}`: "hỏi bạn học và bạn học giùm",
	} {
		require.Equal(t, want, forumbody.Neutral(in, yes()), in)
	}
}

// Bài cũ (body_escaped NULL / false): không diễn giải dấu, `\` và `@{1}` là chữ thường.
func TestLegacyIsPlainText(t *testing.T) {
	const old = `dùng \n và @{1} và @{ai} trong mã`
	for _, esc := range []*bool{nil, new(bool)} {
		require.Equal(t, old, forumbody.Neutral(old, esc))
		require.Equal(t, old, forumbody.Identify(old, esc))
		require.Equal(t, old, forumbody.Display(old, esc, names))
		require.False(t, forumbody.HasAI(old, esc))
	}
	// JSON trả dạng đã thoát: mã hoá toàn bộ chữ cũ như chữ thường, đọc lại ra đúng chữ gốc.
	got := forumbody.Escaped(old, nil)
	require.Equal(t, `dùng \\n và \@{1} và \@{ai} trong mã`, got)
	require.Equal(t, old, forumbody.Neutral(got, yes()))
	require.Equal(t, got, forumbody.Escaped(got, yes()), "bài mới giữ nguyên")
}

func TestLoneBackslashAndTrailing(t *testing.T) {
	require.Equal(t, `a\b`, forumbody.Identify(`a\b`, yes()))
	require.Equal(t, `a\\b`, forumbody.Format(forumbody.Parse(`a\b`)), "chuẩn hoá: `\\` lẻ thành `\\\\`")
	require.Equal(t, `end\`, forumbody.Identify(`end\`, yes()))
}

func TestHasAI(t *testing.T) {
	require.True(t, forumbody.HasAI(`xin @{ai}`, yes()))
	require.False(t, forumbody.HasAI(`xin \@{ai}`, yes()))
	require.False(t, forumbody.HasAI(`xin @{ai}`, nil))
}

func TestFormatEscapesTokenLookalikes(t *testing.T) {
	for _, text := range []string{`@{1}`, `@{ai}`, `\`, `\\`, `\@{1}`, `x\@{5}y@{ai}`, `@{6} @{0} @{a}`, `@{`, `héllo @ {1}`} {
		stored := forumbody.Format([]forumbody.Seg{{Text: text}})
		segs := forumbody.Parse(stored)
		require.Equal(t, []forumbody.Seg{{Kind: forumbody.Text, Text: text}}, segs, text)
		require.Equal(t, 1, len(segs))
	}
}

func TestLength(t *testing.T) {
	// token tính độ dài của chính nó, ký tự thoát không tính.
	require.Equal(t, 4+1+5, forumbody.Length(forumbody.Parse(`@{1} @{ai}`)))
	require.Equal(t, 5, forumbody.Length(forumbody.Parse(`\\\@{1}`)), "`\\\\` là 1 chữ, `\\@{1}` là 4 chữ")
	require.Equal(t, 8000, forumbody.Length(forumbody.Parse(strings.Repeat(`\\`, 8000))), "8.000 dấu `\\` vẫn là 8.000 ký tự dù lưu 16.000")
	require.Equal(t, 8001, forumbody.Length(forumbody.Parse(strings.Repeat(`\\`, 8001))))
}

func TestDemote(t *testing.T) {
	segs := forumbody.Parse(`@{1} @{2} @{ai}`)
	got := forumbody.Demote(segs, func(s int) bool { return s == 2 }, false)
	require.Equal(t, `\@{1} @{2} \@{ai}`, forumbody.Format(got))
	require.Equal(t, `@{1} @{2} @{ai}`, forumbody.Format(forumbody.Demote(segs, func(int) bool { return true }, true)))
}

func TestRedactKeepsTags(t *testing.T) {
	segs := forumbody.Parse(`ôi @{1} gọi 0912345678 nhé @{ai}`)
	ident := forumbody.Identify(`ôi @{1} gọi 0912345678 nhé @{ai}`, yes())
	i := strings.Index(ident, "0912345678")
	start := len([]rune(ident[:i]))
	out := forumbody.Redact(segs, [][2]int{{start, start + 10}}, "[đã ẩn]")
	require.Equal(t, `ôi @{1} gọi [đã ẩn] nhé @{ai}`, forumbody.Format(out))
	// span chạm vào token: chỉ phần chữ bị thay, token còn nguyên.
	out = forumbody.Redact(forumbody.Parse(`ab @{1} cd`), [][2]int{{1, 8}}, "#")
	require.Equal(t, `a#@{1}#cd`, forumbody.Format(out))
}

func TestCutAfterRender(t *testing.T) {
	require.Equal(t, "ab", forumbody.Cut("abc", 2))
	require.Equal(t, "xin chào", forumbody.Cut("xin chào", 8))
	require.Equal(t, "xin ch", forumbody.Cut("xin chào", 6))
}

func TestNeutralNoAllocFastPath(t *testing.T) {
	const s = "câu hỏi thường không có dấu đặc biệt"
	esc := yes()
	require.Equal(t, 0.0, testing.AllocsPerRun(100, func() { _ = forumbody.Neutral(s, esc) }))
}
