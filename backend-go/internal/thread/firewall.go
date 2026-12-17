// Package thread là Threads (hỏi đáp công khai trong lớp) — SRS FEAT-private-chat-pii 4.9: tường lửa PII, đăng / bình luận, AI trả lời một lần trong việc nền,
// xác nhận / sửa / loại của Staff, thread tương tự. Một tường lửa duy nhất (`CheckPost`) cho mọi đường ghi bài công khai.
package thread

import (
	"context"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/forumbody"
	"github.com/edupilot/backend-go/internal/privacy"
)

// Redacted là chỗ thay cho thông tin cá nhân khi người dùng chọn "Ẩn thông tin rồi đăng".
const Redacted = "[đã ẩn]"

// Reason là một loại thông tin cá nhân và số lần xuất hiện (không có nội dung).
type Reason struct {
	Type  string `json:"type"` // MSSV | EMAIL | PHONE | CCCD | NAME | PERSONAL_QUESTION
	Count int    `json:"count"`
}

// Verdict là kết luận của tường lửa cho một bài (tiêu đề + nội dung).
type Verdict struct {
	Allowed       bool
	Reasons       []Reason
	RedactedTitle string
	RedactedBody  string
	// Personal: câu hỏi về dữ liệu riêng của người hỏi không có định danh để thay ("Em được mấy điểm?") — không có lối "Ẩn rồi đăng".
	Personal bool
	// Vec: vectơ của `title + "\n" + body` nếu phân loại đã nhúng (dùng lại khi lưu thread).
	Vec []float32
}

// Firewall là tường lửa PII của bài công khai.
type Firewall struct {
	Detector   *privacy.Detector
	Classifier *privacy.Classifier
	// Embed nhúng một chuỗi (làn INTERACTIVE, cache ep:emb); nil = chỉ luật.
	Embed func(ctx context.Context, text string) ([]float32, error)
	// Decider: cổng THREADS_PRECHECK (D60); nil = chỉ luật. StructuredTimeout: THREADS_STRUCTURED_TIMEOUT (0 = 6 s).
	Decider           Decider
	StructuredTimeout time.Duration
}

var placeholderRe = regexp.MustCompile(`\[\[\s*[A-Za-z]+(?:_\d+)?\s*\]\]`)

// placeholderOnly: có ít nhất một placeholder (`[[MSSV_1]]`, `[[SV_1]]`…) và không còn chữ / số nào khác.
func placeholderOnly(text string) bool {
	if !placeholderRe.MatchString(text) {
		return false
	}
	rest := placeholderRe.ReplaceAllString(text, "")
	return strings.IndexFunc(rest, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }) < 0
}

// bodyView là nội dung bài ở ba cách đọc (SRS §5.7) cùng cách dựng lại bản đã ẩn. Bài không tag: ba cách đọc giống nhau.
type bodyView struct {
	orig     string                      // bản trả lại khi chỉ là câu hỏi riêng tư (không có khoảng để thay)
	identify string                      // «nhận diện»: Detect chạy trên đây; tag giữ dạng `@{n}`
	neutral  string                      // «trung tính»: phân loại, nhúng, cổng riêng tư
	tagged   bool                        // có tag người thật
	redact   func(spans [][2]int) string // dựng bản «[đã ẩn]» từ các khoảng rune của `identify`
}

func plainView(body string) bodyView {
	return bodyView{orig: body, identify: body, neutral: body, redact: func(spans [][2]int) string { return redactRunes(body, spans) }}
}

// storedView đọc nội dung ở dạng lưu (đã thoát). Bản «đã ẩn» cũng ở dạng lưu, giữ nguyên tag.
func storedView(stored string) bodyView {
	segs := forumbody.Parse(stored)
	v := bodyView{orig: stored, identify: forumbody.Identify(stored, new(true)), neutral: forumbody.Neutral(stored, new(true))}
	for _, g := range segs {
		v.tagged = v.tagged || g.Kind == forumbody.Slot
	}
	v.redact = func(spans [][2]int) string { return forumbody.Format(forumbody.Redact(segs, spans, Redacted)) }
	return v
}

// redactRunes thay mỗi khoảng rune [Start,End) bằng Redacted.
func redactRunes(text string, spans [][2]int) string {
	if len(spans) == 0 {
		return text
	}
	r := []rune(text)
	var b strings.Builder
	pos := 0
	for _, x := range spans {
		b.WriteString(string(r[pos:x[0]]))
		b.WriteString(Redacted)
		pos = x[1]
	}
	b.WriteString(string(r[pos:]))
	return b.String()
}

// CheckPost: `Detect` trên tiêu đề và nội dung (từng phần, chỉ số rune của chính phần đó) + `Classify` câu hỏi cá nhân.
// `Allowed = không có Finding && !Personal`. `Redacted*` chỉ thay các Finding; câu hỏi cá nhân không có khoảng để thay.
// Đây là hàm DUY NHẤT được phép dùng trước khi lưu một bài công khai (đăng, bình luận; P4: sửa bài). `body` là chữ thường.
func (f *Firewall) CheckPost(ctx context.Context, courseID uuid.UUID, title, body string) (Verdict, error) {
	return f.check(ctx, courseID, title, plainView(body))
}

// CheckPostBody như CheckPost cho nội dung ở dạng lưu (đã thoát, có thể có tag, SRS §5.7): Detect trên cách đọc «nhận diện», phân loại và nhúng trên «trung tính»,
// cộng luật riêng tư cho tag (TLR-3, `PERSONAL_QUESTION`). `RedactedBody` ở dạng lưu, giữ nguyên tag. Tên người được tag không bao giờ nằm trong chữ nên không bị che nhầm (AC10).
func (f *Firewall) CheckPostBody(ctx context.Context, courseID uuid.UUID, title, stored string) (Verdict, error) {
	return f.check(ctx, courseID, title, storedView(stored))
}

func (f *Firewall) check(ctx context.Context, courseID uuid.UUID, title string, b bodyView) (Verdict, error) {
	var v Verdict
	counts := map[string]int{}
	detect := func(text string) ([][2]int, error) {
		fs, err := f.Detector.Detect(ctx, courseID, text)
		if err != nil {
			return nil, fmt.Errorf("thread: tường lửa: %w", err)
		}
		spans := make([][2]int, len(fs))
		for i, x := range fs {
			counts[string(x.Kind)]++
			spans[i] = [2]int{x.Start, x.End}
		}
		return spans, nil
	}
	spans, err := detect(title)
	if err != nil {
		return v, err
	}
	v.RedactedTitle = redactRunes(title, spans)
	if spans, err = detect(b.identify); err != nil {
		return v, err
	}
	v.RedactedBody = b.redact(spans)
	full := strings.TrimSpace(title + "\n" + b.neutral)
	var embed func(context.Context) ([]float32, error)
	if f.Embed != nil {
		embed = func(c context.Context) ([]float32, error) { return f.Embed(c, full) }
	}
	res, vec, err := f.Classifier.Classify(ctx, courseID, full, embed)
	if err != nil {
		return v, fmt.Errorf("thread: phân loại: %w", err)
	}
	for _, r := range res.Reasons {
		if r == privacy.ReasonPattern || r == privacy.ReasonSimilarty {
			v.Personal = true
		}
	}
	if placeholderOnly(b.neutral) { // nội dung chỉ là placeholder: mô hình không đọc ra được → luật chặn, không tới decision (US-DM-03 AC4)
		v.Personal = true
	}
	if b.tagged && personalAboutTag(b.identify) { // «điểm của @bạn», «@bạn vắng 3 buổi»: không có lối ẩn rồi đăng, kể cả khi cổng tắt (AC12)
		v.Personal = true
	}
	if v.Personal {
		counts["PERSONAL_QUESTION"] = 1
	}
	v.Vec = vec
	for k, n := range counts {
		v.Reasons = append(v.Reasons, Reason{Type: k, Count: n})
	}
	sort.Slice(v.Reasons, func(i, j int) bool { return v.Reasons[i].Type < v.Reasons[j].Type })
	v.Allowed = len(v.Reasons) == 0
	if v.Personal && len(counts) == 1 { // chỉ là câu hỏi cá nhân: không có khoảng để thay
		v.RedactedTitle, v.RedactedBody = title, b.orig
	}
	return v, nil
}
