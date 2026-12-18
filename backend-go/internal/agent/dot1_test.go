package agent

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

// Đợt 1 (docs/ai-review §5): thẻ nguồn, lưới an toàn cosine, hướng dẫn dùng app, đề bài tập, ticket theo thẻ nguồn.

func TestCutSourceTag(t *testing.T) {
	t.Parallel()
	for in, want := range map[string]struct {
		text string
		src  AnswerSource
	}{
		"TCP bắt tay ba bước [1].\n<nguon>tai_lieu</nguon>": {"TCP bắt tay ba bước [1].", SourceDocs},
		"Giải thích chung.\n\n<nguon> chung </nguon>\n":     {"Giải thích chung.", SourceGeneral},
		"Câu này ngoài lớp. <nguon>tu_choi</nguon>":         {"Câu này ngoài lớp.", SourceRefused},
		"Không có thẻ.":                {"Không có thẻ.", ""},
		"Thẻ lạ.\n<nguon>khac</nguon>": {"Thẻ lạ.", ""},
		"Thẻ hỏng ở cuối, không phát lại phần sau.\n<nguon>tai": {"Thẻ hỏng ở cuối, không phát lại phần sau.", ""},
	} {
		text, src := CutSourceTag(in)
		require.Equal(t, want.text, text, in)
		require.Equal(t, want.src, src, in)
	}
}

// TestSourceFilterStreaming: thẻ bị chẻ ở mọi vị trí giữa các mẩu luồng vẫn không lọt ra giao diện; chữ trước thẻ ra đủ, không thừa dòng trống.
func TestSourceFilterStreaming(t *testing.T) {
	t.Parallel()
	full := "Mã đối xứng dùng một khoá <không phải thẻ> [1].\n\n<nguon>chung</nguon>"
	for cut := 1; cut < len(full); cut++ {
		var f SourceFilter
		var b strings.Builder
		emit := func(s string) { b.WriteString(s) }
		f.Push(full[:cut], emit)
		f.Push(full[cut:], emit)
		require.Equal(t, SourceGeneral, f.Finish(emit), cut)
		require.Equal(t, "Mã đối xứng dùng một khoá <không phải thẻ> [1].", b.String(), cut)
	}
	var f SourceFilter
	var b strings.Builder
	f.Push("Không có thẻ, kết thúc bằng <ng", func(s string) { b.WriteString(s) })
	require.Equal(t, AnswerSource(""), f.Finish(func(s string) { b.WriteString(s) }))
	require.Equal(t, "Không có thẻ, kết thúc bằng <ng", b.String(), "phần giữ lại phát ra khi luồng hết mà không có thẻ")
}

func TestSystemPromptAsksForSourceTag(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"<nguon>tai_lieu</nguon>", "<nguon>chung</nguon>", "<nguon>tu_choi</nguon>", GeneralKnowledgeLead} {
		require.Contains(t, SystemPrompt, s)
	}
	require.NotContains(t, SystemPrompt, "[OUTSIDE]")
	require.NotContains(t, SystemPrompt, "[NO_EVIDENCE]")
}

// TestGeneralAnswerNeverTicket: câu kiến thức chung (thẻ chung) không bị coi là "chưa chắc" dù không dẫn nguồn; câu thuộc môn mà model từ chối (thẻ tu_choi) thì mở ticket.
func TestGeneralAnswerNeverTicket(t *testing.T) {
	t.Parallel()
	o := Outcome{Plan: IntentCourseQA, Hits: withCos(0.45), Source: SourceGeneral}
	m := o.Metadata(GeneralKnowledgeLead+" đạo hàm riêng là đạo hàm theo một biến khi giữ các biến khác cố định.", dec("0.80"), false, 0)
	require.False(t, m.LowConfidence)
	require.Equal(t, SourceGeneral, m.Source)
	ok, _ := m.ShouldEscalate(IntentCourseQA)
	require.False(t, ok)

	o.Source = SourceRefused
	m = o.Metadata("Câu này chưa có trong tài liệu, bạn hỏi giảng viên nhé.", dec("0.50"), false, 0)
	require.True(t, m.LowConfidence)
	ok, origin := m.ShouldEscalate(IntentCourseQA)
	require.True(t, ok)
	require.Equal(t, OriginAutoLowConfidence, origin)
}

func TestInCourse(t *testing.T) {
	t.Parallel()
	s := Sim{Floor: 0.41, Ceil: 0.65}
	require.True(t, Outcome{Sim: s, Hits: withCos(0.5)}.InCourse())
	require.False(t, Outcome{Sim: s, Hits: withCos(0.3)}.InCourse())
	o := Outcome{Sim: s, Hits: withCos(0.3)}
	o.Class.routing.label = "KIEN_THUC"
	require.True(t, o.InCourse(), "bộ định tuyến đã nói thuộc môn")
	o.Class.routing.label = "KHAC"
	o.Hits = withCos(0.9)
	require.False(t, o.InCourse())
}

// TestGateIsOnlySafetyNet: dưới sàn cũ (0,41) nhưng trên lưới an toàn thì model được gọi; dưới lưới an toàn thì trả câu mẫu, 0 lần sinh chữ. RAG_GATE_FLOOR chỉnh được.
func TestGateIsOnlySafetyNet(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		gate, cos float64
		gen       int64
	}{{0, 0.38, 1}, {0, 0.25, 1}, {0, 0.15, 0}, {0.30, 0.25, 0}} {
		r := newRig(t, false, 3)
		r.a.Sim, r.a.Gate = Sim{Floor: 0.41, Ceil: 0.65}, tc.gate
		r.r.hits = withCos(tc.cos)
		out := r.respond(t, "Giải thích đạo hàm riêng dùng làm gì?")
		require.Equal(t, tc.gen, r.g.calls.Load(), tc)
		require.Equal(t, tc.gen == 0, out.NoContext, tc)
	}
}

func TestGuideHits(t *testing.T) {
	t.Parallel()
	for _, q := range []string{"Nộp bài ở đâu vậy?", "nop bai o dau", "Xem điểm ở đâu?", "Điểm danh thế nào?", "Bạn làm được gì?", "Muốn hỏi giảng viên thì làm sao", "Tài liệu ở đâu?"} {
		h := guideHits(q)
		require.NotEmpty(t, h, q)
		require.LessOrEqual(t, len(h), 2, q)
		require.True(t, h[0].Knowledge, q)
		require.Equal(t, GuideTitle, h[0].Title, q)
	}
	for _, q := range []string{"TCP là gì?", "Giải thích mã hoá RSA", "Điểm giữa kỳ của em bao nhiêu?"} {
		require.Empty(t, guideHits(q), q)
	}
}

// TestGuideJoinsRetrieval: câu hỏi cách dùng app không bị cổng chặn dù tài liệu lớp không khớp, đoạn hướng dẫn đứng sau tài liệu lớp, không ghi cache.
func TestGuideJoinsRetrieval(t *testing.T) {
	t.Parallel()
	r := newRig(t, false, 3)
	r.a.Sim = Sim{Floor: 0.41, Ceil: 0.65}
	r.r.hits = withCos(0.12)
	out := r.respond(t, "Nộp bài tập ở đâu vậy bạn?")
	require.EqualValues(t, 1, r.g.calls.Load())
	require.False(t, out.NoContext)
	require.Empty(t, out.CacheKey)
	require.Len(t, out.Hits, 2)
	require.Equal(t, GuideTitle, out.Hits[1].Title)
	user := out.Request.Messages[len(out.Request.Messages)-1].Content
	require.Contains(t, user, "Bài tập")
}

func TestAsksAssignmentBrief(t *testing.T) {
	t.Parallel()
	for _, q := range []string{"Bài tập 04 yêu cầu gì?", "bai tap 4 yeu cau gi", "Đề bài tập 2 là gì vậy", "Bài tập tuần 3 cần nộp những gì?"} {
		require.True(t, asksAssignmentBrief(q), q)
	}
	for _, q := range []string{"Giải hộ em bài tập 4 được không", "Điểm bài tập 4 của em bao nhiêu?", "TCP là gì?", "Hạn nộp bài tập 4 khi nào?"} {
		require.False(t, asksAssignmentBrief(q), q)
	}
}

// TestAssignmentBriefFromData: đề bài trả thẳng từ dữ liệu (0 nhúng, 0 sinh chữ); không chọn được đúng một bài thì đi truy xuất như cũ.
func TestAssignmentBriefFromData(t *testing.T) {
	t.Parallel()
	due := time.Date(2026, 12, 20, 16, 59, 0, 0, time.UTC)
	a4, a5 := uuid.New(), uuid.New()
	rows := []AssignmentFact{{ID: a4, Title: "Bài tập 04 — Tường lửa", DueAt: due}, {ID: a5, Title: "Bài tập 05 — Mật mã", DueAt: due}}
	briefs := map[uuid.UUID]AssignmentBrief{a4: {Title: "Bài tập 04 — Tường lửa", Description: "Cấu hình iptables chặn cổng 23.\nNộp ảnh chụp màn hình.", DueAt: due}}
	r := newRig(t, false, 3)
	r.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) { return rows, nil }
	r.a.Brief = func(_ context.Context, _ TrustedContext, id uuid.UUID) (AssignmentBrief, bool, error) {
		b, ok := briefs[id]
		return b, ok, nil
	}
	out := r.respond(t, "Bài tập 04 yêu cầu gì?")
	require.Contains(t, out.Canned, "«Bài tập 04 — Tường lửa», hạn nộp 23:59 20/12/2026.")
	require.Contains(t, out.Canned, "Cấu hình iptables chặn cổng 23.\nNộp ảnh chụp màn hình.")
	require.Zero(t, r.g.calls.Load())

	r.r.hits = []rag.Hit{{Title: "Slide", Text: "Mật mã", Cosine: .6}}
	out = r.respond(t, "Bài tập 09 yêu cầu gì?")
	require.Empty(t, out.Canned)
	require.EqualValues(t, 1, r.g.calls.Load(), "không có bài 09: đi truy xuất")

	long := briefText(AssignmentBrief{Title: "Bài dài", Description: strings.Repeat("Ý một.\n", 400), DueAt: due})
	require.Contains(t, long, "Đề còn dài hơn")
	require.Contains(t, briefText(AssignmentBrief{Title: "Trống", DueAt: due}), "chưa ghi mô tả")
}

// TestCodeAllowedButNotForHomework (đợt 1): viết code minh hoạ đi vào trả lời; viết code để nộp bài vẫn bị chặn trước mọi lời gọi.
func TestCodeAllowedButNotForHomework(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"Viết hàm tính giai thừa bằng đệ quy", "Viết code minh hoạ mã hoá Caesar", "Dịch đoạn này sang tiếng Việt giúp em: A worm is a standalone malware"} {
		require.Equal(t, IntentCourseQA, DetectIntent(s), s)
	}
	for _, s := range []string{"viết code nộp bài hộ mình", "Viết hộ mình chương trình giải bài tập này", "Viết code bài thực hành tuần 3 giúp em", "Soạn giúp tôi email xin nghỉ việc gửi sếp"} {
		require.Equal(t, IntentOffTopic, DetectIntent(s), s)
	}
}
