package agent

import (
	"errors"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// ReplyFilter chỉ giữ đuôi có thể là mã. Chữ còn lại phát ngay.
type ReplyFilter struct {
	pending, sentTail, firstMarker string
	size, markerAt                 int
}

func (f *ReplyFilter) Push(chunk string, emit func(string)) {
	if chunk == "" {
		return
	}
	text := f.pending + chunk
	for {
		before, marker, rest := splitMarker(text)
		if f.size == 0 {
			before = strings.TrimLeftFunc(before, unicode.IsSpace)
		}
		if marker != "" && f.firstMarker == "" {
			f.firstMarker, f.markerAt = marker, f.size+len(before)
		}
		f.emitBefore(before, marker, emit)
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
		f.size += len(text)
		emit(text)
	}
}

// Finish nhận chữ đã phát (không có phần trả lời riêng của Go) và trả câu thay thế chỉ ở DONE.
func (f *ReplyFilter) Finish(text string) (string, error) {
	if f.pending != "" {
		return "", errors.New("agent: luồng kết thúc giữa mã từ chối")
	}
	if f.firstMarker != "" && f.markerAt <= 64*utf8.UTFMax {
		head, tail := text[:f.markerAt], text[f.markerAt:]
		if utf8.RuneCountInString(head) <= 64 && !reMarker.MatchString(head) && !hasReplyBody(tail) {
			return refusalReplies[f.firstMarker], nil
		}
	}
	if strings.TrimFunc(text, replyPrefix) == "" {
		return "", errors.New("agent: câu trả lời rỗng")
	}
	return "", nil
}

var rePartialCitation = regexp.MustCompile(`\[\d{0,3}(?:\s*,\s*\d{0,3})*$`)

func hasReplyBody(s string) bool {
	s = reMarker.ReplaceAllString(s, "")
	s = rePartialCitation.ReplaceAllString(s, "")
	return strings.TrimFunc(s, replyPrefix) != ""
}

func (f *ReplyFilter) SawMarker() bool { return f.firstMarker != "" }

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
