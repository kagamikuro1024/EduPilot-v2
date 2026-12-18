package agent

import (
	"regexp"
	"strings"
	"unicode"
)

// AnswerSource là thẻ nguồn model ghi ở dòng cuối (prompt 3 tầng, đợt 1): câu trả lời dựa vào tài liệu lớp, kiến thức chung của môn, hay là lời từ chối vì không liên quan việc học.
// Go cắt thẻ trước khi hiển thị / lưu và dùng nó cho chỉ số, cho việc mở ticket và cho nhãn "ngoài tài liệu". Rỗng = model không ghi thẻ (giữ hành vi cũ).
type AnswerSource string

const (
	SourceDocs    AnswerSource = "tai_lieu"
	SourceGeneral AnswerSource = "chung"
	SourceRefused AnswerSource = "tu_choi"
	// SourceMixed: phần đầu theo tài liệu (giữ [n]), phần sau MixedLead là kiến thức chung (bỏ [n]).
	SourceMixed AnswerSource = "hon_hop"
)

const (
	srcOpen  = "<nguon>"
	srcClose = "</nguon>"
)

// parseSource đọc giá trị giữa hai thẻ; giá trị lạ → "" (không đoán).
func parseSource(v string) AnswerSource {
	v = strings.TrimSpace(strings.ToLower(v))
	v, _, _ = strings.Cut(v, "<")
	switch AnswerSource(strings.TrimSpace(v)) {
	case SourceDocs:
		return SourceDocs
	case SourceGeneral:
		return SourceGeneral
	case SourceRefused:
		return SourceRefused
	case SourceMixed:
		return SourceMixed
	}
	return ""
}

// CutSourceTag bỏ thẻ nguồn khỏi chữ đã dựng xong. Thẻ chỉ có nghĩa ở cuối: mọi thứ từ thẻ đầu tiên trở đi bị bỏ (model không được viết gì sau thẻ),
// khoảng trắng thừa trước thẻ cũng bỏ. Không có thẻ → trả nguyên chữ và InferSource (nhận câu mở đầu GeneralKnowledgeLead là kiến thức chung).
func CutSourceTag(s string) (string, AnswerSource) {
	i := strings.Index(s, srcOpen)
	if i < 0 {
		return s, InferSource(s)
	}
	return strings.TrimRightFunc(s[:i], unicode.IsSpace), parseSource(s[i+len(srcOpen):])
}

// SourceFilter cắt thẻ nguồn khỏi luồng chữ: giữ lại đuôi có thể là đầu thẻ («<ng») và khoảng trắng cuối (để không phát dòng trống ngay trước thẻ);
// từ lúc gặp thẻ, mọi chữ còn lại chỉ được đọc để lấy giá trị, không phát. Không cấp phát gì khi chữ không có '<'.
type SourceFilter struct {
	hold   string
	tag    strings.Builder
	inTag  bool
	source AnswerSource
}

// Push nhận một mảnh chữ; emit chỉ nhận phần chắc chắn không thuộc thẻ.
func (f *SourceFilter) Push(chunk string, emit func(string)) {
	if chunk == "" {
		return
	}
	if f.inTag {
		f.tag.WriteString(chunk)
		return
	}
	text := f.hold + chunk
	f.hold = ""
	if i := strings.Index(text, srcOpen); i >= 0 {
		f.inTag = true
		f.tag.WriteString(text[i+len(srcOpen):])
		if body := strings.TrimRightFunc(text[:i], unicode.IsSpace); body != "" {
			emit(body)
		}
		return
	}
	cut := len(text)
	if j := strings.LastIndexByte(text, '<'); j >= 0 && strings.HasPrefix(srcOpen, text[j:]) {
		cut = j
	}
	// Khoảng trắng ngay trước chỗ cắt cũng giữ lại: nếu sau đó là thẻ thì bỏ, nếu không thì phát cùng mảnh sau.
	body := strings.TrimRightFunc(text[:cut], unicode.IsSpace)
	f.hold = text[len(body):]
	if body != "" {
		emit(body)
	}
}

// Finish trả thẻ đã đọc; phần đang giữ mà hoá ra không phải thẻ thì phát nốt.
func (f *SourceFilter) Finish(emit func(string)) AnswerSource {
	if f.inTag {
		v := f.tag.String()
		if i := strings.Index(v, srcClose); i >= 0 {
			v = v[:i]
		}
		f.source = parseSource(v)
		return f.source
	}
	if strings.TrimSpace(f.hold) != "" {
		emit(f.hold)
	}
	f.hold = ""
	return ""
}

// InferSource đoán nguồn khi model quên thẻ, chỉ theo nhãn chữ mà prompt bắt model viết: mở đầu bằng GeneralKnowledgeLead → kiến thức chung,
// có dòng MixedLead → pha trộn. Ngoài hai nhãn đó không đoán (rỗng): thiếu thẻ không được coi là có nguồn (review #209).
func InferSource(s string) AnswerSource {
	t := strings.TrimSpace(s)
	switch {
	case strings.HasPrefix(t, GeneralKnowledgeLead):
		return SourceGeneral
	case strings.Contains(t, MixedLead):
		return SourceMixed
	}
	return ""
}

// Source là thẻ đã đọc (sau Finish).
func (f *SourceFilter) Source() AnswerSource { return f.source }

// StripCitationMarks bỏ dấu [n] khỏi lời từ chối: câu không liên quan việc học không có nguồn để dẫn.
func StripCitationMarks(s string) string { return stripMarkers(s) }

// GeneralReply chuẩn hoá câu trả lời tầng 2 (thẻ chung): bỏ mọi dấu [n] (kiến thức chung không có đoạn tài liệu để dẫn) và bắt buộc mở đầu bằng
// GeneralKnowledgeLead để sinh viên luôn thấy nhãn "ngoài tài liệu", kể cả khi model quên. Chữ rỗng → rỗng.
func GeneralReply(s string) string {
	body := strings.TrimSpace(reSpaceBeforePunct.ReplaceAllString(StripCitationMarks(s), "$1"))
	if body == "" {
		return ""
	}
	if strings.HasPrefix(body, GeneralKnowledgeLead) {
		return body
	}
	return GeneralKnowledgeLead + "\n\n" + body
}

// MixedReply chuẩn hoá câu pha trộn (thẻ hon_hop): giữ [n] ở phần theo tài liệu, bỏ [n] ở phần giải thích thêm và bắt buộc có dòng MixedLead giữa hai phần.
// Model quên dòng MixedLead → tách sau đoạn cuối cùng còn [n]. Không có đoạn nào có [n] → không có phần theo tài liệu, xử lý như kiến thức chung (GeneralReply).
// Mọi đoạn đều có [n] → không có phần thêm, trả nguyên chữ.
func MixedReply(s string) string {
	docs, extra, ok := SplitMixed(s)
	if !ok {
		return GeneralReply(s)
	}
	if extra == "" {
		return docs
	}
	return docs + "\n\n" + MixedLead + "\n\n" + extra
}

// SplitMixed tách câu pha trộn thành phần theo tài liệu (giữ [n]) và phần giải thích thêm (đã bỏ [n], không kèm MixedLead). ok=false khi không có phần nào theo tài liệu.
func SplitMixed(s string) (docs, extra string, ok bool) {
	if i := strings.Index(s, MixedLead); i >= 0 {
		docs, extra = strings.TrimSpace(s[:i]), s[i+len(MixedLead):]
	} else {
		paras := strings.Split(strings.TrimSpace(s), "\n\n")
		last := -1
		for i, p := range paras {
			if hasMarker(p) {
				last = i
			}
		}
		if last < 0 {
			return "", "", false
		}
		docs, extra = strings.TrimSpace(strings.Join(paras[:last+1], "\n\n")), strings.Join(paras[last+1:], "\n\n")
	}
	if docs == "" || !hasMarker(docs) {
		return "", "", false
	}
	return docs, strings.TrimSpace(reSpaceBeforePunct.ReplaceAllString(StripCitationMarks(extra), "$1")), true
}

// reSpaceBeforePunct: «TCP [1].» bỏ dấu thành «TCP .» — gộp khoảng trắng thừa trước dấu câu.
var reSpaceBeforePunct = regexp.MustCompile(`[ \t]+([.,;:!?])`)
