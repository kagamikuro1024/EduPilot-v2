// Package forumbody là MỘT nơi duy nhất hiểu cách lưu tag trong nội dung Threads (SRS FEAT-thread-discussion §5.7): thuần, không DB, không I/O.
//
// Dạng lưu (đã thoát): `@{1}`…`@{5}` là tag người, `@{ai}` là tag AI. `\` thoát: `\\` là một dấu `\`, `\@{…}` là chữ `@{…}`. Đọc từ trái sang phải.
// Bài cũ (body_escaped NULL/false) KHÔNG diễn giải dấu: mọi ký tự là chữ thường.
// Một nội dung có ba cách đọc: Display (họ tên), Identify (giữ dấu, cho tường lửa) và Neutral (cho AI, nhúng, báo cáo, kho tri thức).
package forumbody

import (
	"strings"
	"unicode/utf8"
)

// Kind là loại đoạn.
type Kind uint8

// Các loại đoạn.
const (
	Text Kind = iota // chữ đã bỏ thoát
	Slot             // tag người `@{n}`
	AI               // tag `@{ai}`
)

// NeutralPerson là chữ thay tag người ở cách đọc trung tính.
const NeutralPerson = "bạn học"

// Seg là một đoạn của nội dung: chữ đã bỏ thoát hoặc một tag.
type Seg struct {
	Kind Kind
	Text string // chỉ khi Kind == Text
	Slot int    // chỉ khi Kind == Slot (1–5)
}

// token trả độ dài và loại của dấu tag ở đầu s (`@{1}`…`@{5}`, `@{ai}`); 0 nếu không có.
func token(s string) (n int, k Kind, slot int) {
	if len(s) >= 4 && s[0] == '@' && s[1] == '{' {
		if s[2] >= '1' && s[2] <= '5' && s[3] == '}' {
			return 4, Slot, int(s[2] - '0')
		}
		if len(s) >= 5 && s[2] == 'a' && s[3] == 'i' && s[4] == '}' {
			return 5, AI, 0
		}
	}
	return 0, Text, 0
}

func tokenText(g Seg) string {
	if g.Kind == AI {
		return "@{ai}"
	}
	return "@{" + string(rune('0'+g.Slot)) + "}"
}

// Parse đọc dạng đã thoát. Khoan dung: `\` lẻ (không đứng trước `\` hay dấu tag) là chữ `\`; Format sẽ chuẩn hoá lại.
func Parse(stored string) []Seg {
	var segs []Seg
	var b strings.Builder
	flush := func() {
		if b.Len() > 0 {
			segs = append(segs, Seg{Kind: Text, Text: b.String()})
			b.Reset()
		}
	}
	for i := 0; i < len(stored); {
		switch c := stored[i]; c {
		case '\\':
			if i+1 < len(stored) && stored[i+1] == '\\' {
				b.WriteByte('\\')
				i += 2
				continue
			}
			if n, _, _ := token(stored[i+1:]); n > 0 {
				b.WriteString(stored[i+1 : i+1+n])
				i += 1 + n
				continue
			}
			b.WriteByte('\\')
			i++
		case '@':
			if n, k, slot := token(stored[i:]); n > 0 {
				flush()
				segs = append(segs, Seg{Kind: k, Slot: slot})
				i += n
				continue
			}
			b.WriteByte('@')
			i++
		default:
			b.WriteByte(c)
			i++
		}
	}
	flush()
	return segs
}

// EscapeText thoát chữ thường: `\` → `\\`, mọi dấu tag giống thật → `\@{…}`.
func EscapeText(s string) string {
	if !strings.ContainsAny(s, `\@`) {
		return s
	}
	var b strings.Builder
	b.Grow(len(s) + 8)
	for i := range len(s) {
		switch s[i] {
		case '\\':
			b.WriteString(`\\`)
		case '@':
			if n, _, _ := token(s[i:]); n > 0 {
				b.WriteByte('\\')
			}
			b.WriteByte('@')
		default:
			b.WriteByte(s[i])
		}
	}
	return b.String()
}

// Format ghi các đoạn về dạng lưu (đã thoát).
func Format(segs []Seg) string {
	var b strings.Builder
	for _, g := range segs {
		if g.Kind == Text {
			b.WriteString(EscapeText(g.Text))
		} else {
			b.WriteString(tokenText(g))
		}
	}
	return b.String()
}

// Length là độ dài tính theo SRS §6.2 bước 2: số ký tự của chữ gốc, mỗi tag tính độ dài dấu của nó; ký tự chỉ thêm để thoát không tính.
func Length(segs []Seg) int {
	n := 0
	for _, g := range segs {
		switch g.Kind {
		case Text:
			n += utf8.RuneCountInString(g.Text)
		case Slot:
			n += 4
		case AI:
			n += 5
		}
	}
	return n
}

// Demote đổi tag không được phép thành chữ thường (TLR-9: dấu không có mục `mentions` là chữ). keepSlot báo slot nào có mục; allowAI cho `@{ai}`.
func Demote(segs []Seg, keepSlot func(slot int) bool, allowAI bool) []Seg {
	out := make([]Seg, 0, len(segs))
	add := func(g Seg) {
		if g.Kind == Text && len(out) > 0 && out[len(out)-1].Kind == Text {
			out[len(out)-1].Text += g.Text
			return
		}
		out = append(out, g)
	}
	for _, g := range segs {
		if (g.Kind == Slot && !keepSlot(g.Slot)) || (g.Kind == AI && !allowAI) {
			g = Seg{Kind: Text, Text: tokenText(g)}
		}
		add(g)
	}
	return out
}

// Escaped là chuỗi `body` trả ra JSON cho bài người dùng: bài mới giữ nguyên, bài cũ mã hoá như chữ thường (§5.7).
func Escaped(body string, escaped *bool) string {
	if isEscaped(escaped) {
		return body
	}
	return EscapeText(body)
}

func isEscaped(e *bool) bool { return e != nil && *e }

// HasAI: có `@{ai}` thật (chưa thoát). Bài cũ luôn false.
func HasAI(body string, escaped *bool) bool {
	if !isEscaped(escaped) || !strings.Contains(body, "@{ai}") {
		return false
	}
	for _, g := range Parse(body) {
		if g.Kind == AI {
			return true
		}
	}
	return false
}

// plain: không có gì để diễn giải (cho phép trả lại chuỗi gốc không cấp phát).
func plain(body string, escaped *bool) bool {
	return !isEscaped(escaped) || !strings.ContainsAny(body, `\@`)
}

// Identify là cách đọc «nhận diện»: bỏ thoát, GIỮ nguyên dấu tag (cho Detect, bản «[đã ẩn]» và luật riêng cho tag).
func Identify(body string, escaped *bool) string {
	if plain(body, escaped) {
		return body
	}
	return render(Parse(body), func(g Seg) string { return tokenText(g) })
}

// Display là cách đọc «hiển thị»: tag người → name(slot) (rỗng → «bạn học»), `@{ai}` → «AI». Cắt (Cut) SAU khi gọi hàm này.
func Display(body string, escaped *bool, name func(slot int) string) string {
	if plain(body, escaped) {
		return body
	}
	return render(Parse(body), func(g Seg) string {
		if g.Kind == AI {
			return "AI"
		}
		if n := name(g.Slot); n != "" {
			return n
		}
		return NeutralPerson
	})
}

// Neutral là cách đọc «trung tính»: tag người → «bạn học», `@{ai}` bỏ (khoảng trắng liền kề gộp lại).
// Dùng cho luật câu riêng tư, cổng riêng tư, nhúng, lời nhắc AI, dò khủng hoảng, kho tri thức, báo cáo lớp. Không cấp phát khi không có `\` hay `@`.
func Neutral(body string, escaped *bool) string {
	if plain(body, escaped) {
		return body
	}
	return render(Parse(body), func(g Seg) string {
		if g.Kind == AI {
			return ""
		}
		return NeutralPerson
	})
}

// render ghép các đoạn; rep trả chữ thay cho tag, rỗng cho `@{ai}` nghĩa là bỏ.
func render(segs []Seg, rep func(Seg) string) string {
	var b strings.Builder
	dropSpace := false // vừa bỏ một tag: gộp khoảng trắng ở chỗ nối
	for _, g := range segs {
		var s string
		if g.Kind == Text {
			s = g.Text
		} else if s = rep(g); s == "" {
			dropSpace = true
			continue
		}
		if dropSpace {
			if cur := b.String(); cur == "" || strings.HasSuffix(cur, " ") {
				s = strings.TrimLeft(s, " ")
			}
			dropSpace = false
		}
		b.WriteString(s)
	}
	out := b.String()
	if dropSpace { // tag bị bỏ nằm cuối
		out = strings.TrimRight(out, " ")
	}
	return out
}

// Redact thay các khoảng rune [start,end) của chuỗi Identify bằng repl, CHỈ trên phần chữ: tag nằm trong khoảng vẫn giữ nguyên.
// Mỗi khoảng chạm một đoạn chữ cho một lần repl. spans đã sắp xếp, không chồng nhau.
func Redact(segs []Seg, spans [][2]int, repl string) []Seg {
	out := make([]Seg, 0, len(segs))
	pos, si := 0, 0
	for _, g := range segs {
		if g.Kind != Text {
			out = append(out, g)
			pos += len(tokenText(g))
			continue
		}
		var b strings.Builder
		in := false // đang ở trong một khoảng ở đoạn chữ này
		for _, r := range g.Text {
			for si < len(spans) && pos >= spans[si][1] {
				si++
				in = false
			}
			if si < len(spans) && pos >= spans[si][0] {
				if !in {
					b.WriteString(repl)
					in = true
				}
			} else {
				b.WriteRune(r)
			}
			pos++
		}
		if b.Len() > 0 {
			if n := len(out); n > 0 && out[n-1].Kind == Text {
				out[n-1].Text += b.String()
			} else {
				out = append(out, Seg{Kind: Text, Text: b.String()})
			}
		}
	}
	return out
}

// Cut lấy tối đa n ký tự đầu (rune). Dùng SAU khi đã thay tag, không bao giờ cắt dạng đã thoát.
func Cut(s string, n int) string {
	if len(s) <= n {
		return s
	}
	i := 0
	for j := range s {
		if i == n {
			return s[:j]
		}
		i++
	}
	return s
}
