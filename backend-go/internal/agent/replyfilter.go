package agent

import (
	"errors"
	"strings"
	"unicode"
)

// ReplyFilter giữ riêng đuôi có thể là mã và phần chào rất ngắn; không giữ toàn bộ câu đang sinh.
type ReplyFilter struct {
	pending, greeting string
	started, marked   bool
}

// Push chỉ phát chữ hiển thị. Mã sau phần chào kết thúc câu; mã sau nội dung thật chỉ bị bỏ.
func (f *ReplyFilter) Push(chunk string, emit func(string)) {
	if f.marked || chunk == "" {
		return
	}
	text := f.pending + chunk
	f.pending = ""
	for {
		before, marker, rest := splitMarker(text)
		if f.started {
			if before != "" {
				emit(before)
			}
		} else {
			start := strings.TrimLeftFunc(f.greeting+before, unicode.IsSpace)
			if greetingOnly(start) {
				if marker != "" {
					f.marked = true
					emit(refusalReplies[marker])
					return
				}
				f.greeting = start
			} else {
				f.started, f.greeting = true, ""
				emit(start)
			}
		}
		if marker == "" {
			f.pending = rest
			return
		}
		text = rest
	}
}

// Finish kiểm cả EOF lẫn Done: đuôi mã bị cắt và câu rỗng không phải câu trả lời thành công.
func (f *ReplyFilter) Finish(emit func(string)) error {
	if f.pending != "" {
		return errors.New("agent: luồng kết thúc giữa mã từ chối")
	}
	if !f.started && !f.marked {
		if strings.TrimFunc(f.greeting, replyPrefix) == "" {
			return errors.New("agent: câu trả lời rỗng")
		}
		emit(f.greeting)
	}
	return nil
}

func (f *ReplyFilter) MarkedRefusal() bool { return f.marked }

// StripReplyMarkers dùng cho chữ đã dựng xong từ nguồn không phải luồng model (câu mẫu, dữ kiện Go, trích đoạn).
func StripReplyMarkers(s string) string {
	return strings.ReplaceAll(strings.ReplaceAll(s, msgOutside, ""), msgNoEvidence, "")
}

func greetingOnly(s string) bool {
	if len(s) > 64 {
		return false
	}
	s = strings.TrimFunc(refusalText(s), replyPrefix)
	if s == "" {
		return true
	}
	for _, greeting := range replyGreetings {
		if strings.HasPrefix(greeting, s) {
			return true
		}
	}
	return false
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
