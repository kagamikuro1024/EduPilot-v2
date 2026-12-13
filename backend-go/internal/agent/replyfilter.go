package agent

import (
	"errors"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// ReplyFilter giữ riêng đuôi có thể là mã và tối đa 64 rune đầu chưa dẫn nguồn.
type ReplyFilter struct {
	pending, opening, suffix, candidate, sentTail string
	started, marked, sawMarker                    bool
}

// Push chỉ phát chữ hiển thị. Mã sau đoạn mở đầu ngắn chưa dẫn nguồn thay cả câu; mã sau nội dung thật chỉ bị bỏ.
func (f *ReplyFilter) Push(chunk string, emit func(string)) {
	if f.marked || chunk == "" {
		return
	}
	text := f.pending + chunk
	f.pending = ""
	for {
		before, marker, rest := splitMarker(text)
		f.sawMarker = f.sawMarker || marker != ""
		switch {
		case f.started:
			f.emitBefore(before, marker, emit)
		case f.candidate != "":
			tail := markerBoundary(f.suffix+before, marker)
			if hasReplyBody(tail) {
				f.emitBefore(f.opening+tail, "", emit)
				f.started, f.opening, f.suffix, f.candidate = true, "", "", ""
			} else if len(tail) <= 64*utf8.UTFMax {
				f.suffix = tail
			}
		default:
			start := strings.TrimLeftFunc(f.opening+before, unicode.IsSpace)
			if len(start) <= 64*utf8.UTFMax && utf8.RuneCountInString(start) <= 64 && !reMarker.MatchString(start) {
				f.opening, f.candidate = markerBoundary(start, marker), marker
			} else {
				f.started, f.opening = true, ""
				f.emitBefore(start, marker, emit)
			}
		}
		if marker == "" {
			f.pending = rest
			return
		}
		text = rest
	}
}

// Biên mã bị xoá có thể nằm sau tiền tố đã phát ở chunk trước.
func (f *ReplyFilter) emitBefore(text, marker string, emit func(string)) {
	if len(text) < len(msgNoEvidence) {
		f.sentTail = markerTail(f.sentTail + text)
	} else {
		f.sentTail = markerTail(text)
	}
	if marker != "" && f.sentTail != "" {
		text += " "
		f.sentTail = ""
	}
	if text != "" {
		emit(text)
	}
}

// Finish kiểm cả EOF lẫn Done: đuôi mã bị cắt và câu rỗng không phải câu trả lời thành công.
func (f *ReplyFilter) Finish(emit func(string)) error {
	if f.pending != "" {
		if !f.started && f.candidate == "" && strings.TrimSpace(f.opening) != "" {
			emit(f.opening)
		}
		return errors.New("agent: luồng kết thúc giữa mã từ chối")
	}
	if f.candidate != "" {
		f.marked = true
		emit(refusalReplies[f.candidate])
	} else if !f.started && !f.marked {
		if strings.TrimFunc(f.opening, replyPrefix) == "" {
			return errors.New("agent: câu trả lời rỗng")
		}
		emit(f.opening)
	}
	return nil
}

var rePartialCitation = regexp.MustCompile(`\[\d{0,3}(?:\s*,\s*\d{0,3})*$`)

func hasReplyBody(s string) bool {
	s = reMarker.ReplaceAllString(s, "")
	s = rePartialCitation.ReplaceAllString(s, "")
	return strings.TrimFunc(s, replyPrefix) != ""
}

func (f *ReplyFilter) MarkedRefusal() bool { return f.marked }
func (f *ReplyFilter) SawMarker() bool     { return f.sawMarker }

// StripReplyMarkers lọc chữ đã dựng xong mà không biến nó thành lời từ chối.
func StripReplyMarkers(s string) string {
	before, marker, rest := splitMarker(s)
	if marker == "" {
		return s
	}
	var out strings.Builder
	for marker != "" {
		out.WriteString(markerBoundary(before, marker))
		s = rest
		before, marker, rest = splitMarker(s)
	}
	out.WriteString(s)
	return out.String()
}

// Phân cách khi bỏ một mã có thể nối hai mảnh còn lại thành một mã mới.
func markerBoundary(before, marker string) string {
	if marker != "" && markerTail(before) != "" {
		return before + " "
	}
	return before
}

func markerTail(text string) string {
	if i := strings.LastIndexByte(text, '['); i >= 0 {
		tail := text[i:]
		if strings.HasPrefix(msgOutside, tail) || strings.HasPrefix(msgNoEvidence, tail) {
			return tail
		}
	}
	return ""
}

// splitMarker trả đoạn trước mã đầu tiên. Nếu cuối chuỗi là tiền tố chưa đủ, rest chỉ chứa đúng đuôi đó.
func splitMarker(s string) (before, marker, rest string) {
	for start := 0; start < len(s); {
		i := strings.IndexByte(s[start:], '[')
		if i < 0 {
			break
		}
		i += start
		tail := s[i:]
		for _, mark := range [...]string{msgOutside, msgNoEvidence} {
			if rest, ok := strings.CutPrefix(tail, mark); ok {
				return s[:i], mark, rest
			}
			if strings.HasPrefix(mark, tail) {
				return s[:i], "", tail
			}
		}
		start = i + 1
	}
	return s, "", ""
}
