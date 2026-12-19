package agent

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
)

// Phần dùng chung của cổng phạm vi D2a: chat riêng (route_decision.go) và câu AI đầu ở Threads (thread/scope.go) cùng một câu hỏi, một bảng ngưỡng.

// ScopeBelow là bảng ngưỡng phạm vi (D2a, SRS-DOT-0 §2.5): không có kết quả truy xuất, hoặc max(cosine) < 0,36, hoặc 0,36 ≤ max(cosine) ≤ 0,52
// mà pham_vi < 0,25 thì ngoài phạm vi. max(cosine) > 0,52 thì qua bước này. KHÔNG dùng cosine của đoạn đứng đầu theo RRF.
func ScopeBelow(hits []rag.Hit, scope float64) bool {
	cos := BestCosine(hits)
	return len(hits) == 0 || cos < 0.36 || (cos <= 0.52 && scope < routingScopeMin)
}

// ScopeOffTopic: bộ phân loại phạm vi chắc là lạc đề (cùng mốc với offTopic của chat riêng). Đường chung của Threads (đợt 3) dùng nó thay cho ScopeBelow.
func ScopeOffTopic(scope float64) bool { return scope < offTopicScope }

func scopeQ(course, docs string) llm.NoulQ {
	return llm.NoulQ{ID: scopeQID, Text: fmt.Sprintf(scopeQuestion, Cut(course, 160), Cut(docs, 500)) + shorthandGlossary}
}

// ScopePolicy nhận câu pham_vi: ghi P(có liên quan lớp) vào *out. Không áp ngưỡng độ chắc: bảng ScopeBelow tự quyết ở các mốc 0,25 / 0,36 / 0,52.
func ScopePolicy(out *float64) llm.Policy {
	return llm.DecidePolicy(func(r llm.DecideResponse, _ float64) (llm.Verdict, bool) {
		n, ok := r.Noul(scopeQID)
		if !ok {
			return llm.Verdict{}, false
		}
		*out = n.Noul
		return llm.Verdict{Confidence: n.Confidence}, true
	})
}

// ScopeNoFallback là hàm dự phòng của cổng phạm vi: không có đường dự phòng riêng, người gọi giữ luật và sàn cũ.
func ScopeNoFallback(context.Context, llm.Cause) (llm.Verdict, error) { return llm.Verdict{}, nil }

// checkNames: dấu hiệu tên CHƯA che được → không gửi Jev (cùng luật ở chat và Threads).
func checkNames(names privacy.RoutingNames, text string) ([]privacy.Entity, bool) {
	k := keyText(text)
	return names.Check(text, hasPersonalKeyword(text) || rePersonalInfo.MatchString(k) || reRoutingPersonalVerb.MatchString(k))
}

// routingMeta lấy tên môn và mục lục tài liệu sinh viên được xem, tối đa 80 ms; lỗi → mục lục rỗng, tên «này».
func routingMeta(ctx context.Context, f func(context.Context, TrustedContext) (string, string, error), tc TrustedContext) (course, docs string) {
	course = "này"
	if f == nil {
		return course, ""
	}
	meta, cancel := context.WithTimeout(ctx, 80*time.Millisecond)
	defer cancel()
	c, d, err := f(meta, tc)
	if err == nil {
		docs = d
	}
	if c != "" {
		course = c
	}
	return course, docs
}

// ScopeRequest dựng yêu cầu decision MỘT câu `pham_vi` (không `duong`) cho text công khai: gồm kiểm tên chưa che được (roster) và mục lục lớp.
// ok=false: không gửi Jev (nghi tên, lỗi roster, hết hạn). Input giữ nguyên chữ; che PII là việc của cổng LLM. Không có tên hay ID người đăng.
func ScopeRequest(ctx context.Context, det *privacy.Detector, meta func(context.Context, TrustedContext) (string, string, error), tc TrustedContext, text string) (llm.DecideRequest, bool) {
	names, err := det.RoutingNames(ctx, tc.CourseID)
	if err != nil {
		return llm.DecideRequest{}, false
	}
	if _, unsafe := checkNames(names, text); unsafe {
		return llm.DecideRequest{}, false
	}
	course, docs := routingMeta(ctx, meta, tc)
	if ctx.Err() != nil {
		return llm.DecideRequest{}, false
	}
	return llm.DecideRequest{Lane: llm.LaneNearRealtime, Input: "Câu này: " + text, Questions: []llm.Question{scopeQ(course, docs)}}, true
}

// Within chạy f trong goroutine với hạn d tính từ lúc gọi. Wait trả kết quả đã gửi đúng hạn (kể cả khi bên gọi bận việc khác quá hạn, vd. nhúng chậm); sau hạn thì không nhận.
type Within[T any] struct {
	ctx    context.Context
	cancel context.CancelFunc
	ch     chan T
}

func StartWithin[T any](ctx context.Context, d time.Duration, f func(context.Context) T) *Within[T] {
	ctx, cancel := context.WithTimeout(ctx, d)
	w := &Within[T]{ctx: ctx, cancel: cancel, ch: make(chan T, 1)}
	go func() {
		defer close(w.ch)
		got := f(ctx)
		if deadline, _ := ctx.Deadline(); ctx.Err() == nil && time.Now().Before(deadline) {
			w.ch <- got
		}
	}()
	return w
}

// Wait lấy một kết quả; ok=false khi quá hạn / bị huỷ mà chưa có kết quả.
func (w *Within[T]) Wait() (got T, ok bool) {
	select {
	case got, ok = <-w.ch:
	case <-w.ctx.Done():
		select { // kết quả đã gửi đúng hạn thì vẫn dùng
		case got, ok = <-w.ch:
		default:
		}
	}
	return got, ok
}

// Stop giải phóng hạn và huỷ lời gọi còn bay; gọi an toàn nhiều lần, kể cả sau Wait.
func (w *Within[T]) Stop() { w.cancel() }

var (
	lessonClause = regexp.MustCompile(`\r?\n+|[,;?!\.]+(?:\s|$)`)
	lessonBind   = regexp.MustCompile(`(?i)\s+(?:và|rồi|với lại|còn|va|roi|voi lai|con)\s+`)
	lessonVerb   = regexp.MustCompile(`^(?:(?:roi|sau do|hay|vui long) )*(giai thich|dinh nghia|so sanh|(?:cho )?vi du|tim (?:tai lieu|giao trinh|slide))\b`)
	lessonUse    = regexp.MustCompile(`\b(dung de|dung vao viec|de lam gi)\b`)
)

// LessonPart giữ vế hỏi bài trong câu ghép. Tiêu đề và nội dung cũng là hai vế riêng.
// "" = không có vế hỏi bài trong yêu cầu nhờ làm hộ. Không có vế nhờ làm hộ thì giữ nguyên chữ.
func LessonPart(text string) string {
	var keep []string
	dropped := false
	add := func(part string) {
		part = strings.TrimSpace(part)
		k := keyText(part)
		if asksChore(k) {
			dropped = true
		} else if reConcept.MatchString(k) || lessonVerb.MatchString(k) || lessonUse.MatchString(k) || personalIntent(part) != "" {
			keep = append(keep, part)
		}
	}
	for _, clause := range lessonClause.Split(text, -1) {
		begin := 0
		links := lessonBind.FindAllStringIndex(clause, -1)
		for i, link := range links {
			end := len(clause)
			if i+1 < len(links) {
				end = links[i+1][0]
			}
			tail := keyText(clause[link[1]:end])
			left := keyText(clause[begin:link[0]])
			// Có vế yêu cầu mới, hoặc vế trước kết thúc ở tên tác phẩm và vế sau là câu hỏi.
			// Không cắt liên từ trong đối tượng («TCP và UDP» hay «bài thơ về TCP và UDP»).
			bareChore := reMakeIt.FindStringIndex(maskTech(left))
			if asksChore(tail) || lessonVerb.MatchString(tail) ||
				(reConcept.MatchString(tail) && (bareChore != nil && bareChore[1] == len(left) || asksRoleChange(left))) {
				add(clause[begin:link[0]])
				begin = link[1]
			}
		}
		add(clause[begin:])
	}
	if !dropped {
		return text
	}
	if len(keep) != 0 {
		header, _, hasBody := strings.Cut(text, "\n")
		header = strings.TrimSpace(header)
		// Giữ tiêu đề chủ đề rời, không thêm tiêu đề chung một từ hoặc nội dung đã giữ.
		topic := len(strings.Fields(header)) > 1 || len(header) > 1 && strings.ToUpper(header) == header && strings.ToLower(header) != header
		if hasBody && topic && !strings.ContainsAny(header, ".,;!?") &&
			!asksChore(keyText(header)) && !strings.HasPrefix(keep[0], header) {
			return header + "\n" + strings.Join(keep, "\n")
		}
	}
	return strings.Join(keep, "\n")
}
