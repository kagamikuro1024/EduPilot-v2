package practice_test

import (
	"context"
	"encoding/json"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/practice"
)

// cappedLLM là practice.LLMClient có CheckDailyCap (như *llm.Gateway): `capErr` chặn trước khi gửi, `midErr` là lỗi hết trần giữa lời gọi.
type cappedLLM struct {
	stubLLM
	capErr, midErr atomic.Pointer[error]
	group          atomic.Value // llm.CallGroup
}

func setErr(p *atomic.Pointer[error], err error) { p.Store(&err) }

func (c *cappedLLM) CheckDailyCap(ctx context.Context) error {
	c.group.Store(llm.CallGroupFrom(ctx))
	if p := c.capErr.Load(); p != nil {
		return *p
	}
	return nil
}

func (c *cappedLLM) Structured(ctx context.Context, r llm.Request, s json.RawMessage) (json.RawMessage, error) {
	if p := c.midErr.Load(); p != nil && *p != nil {
		c.structs.Add(1)
		return nil, *p
	}
	return c.stubLLM.Structured(ctx, r, s)
}

func capFull() error { return &llm.DailyCapError{ResetAt: time.Now().Add(2 * time.Hour)} }

// TestDailyCapPracticeExplain (US-TH-09 AC2): giải thích bị trần chặn → 429 AI_DAILY_LIMIT TRƯỚC khi mở luồng, 0 lời gọi, không tốn suất theo giờ;
// câu đã cache vẫn phát; hết chặn thì dùng đủ ExplainPerHr suất.
func TestDailyCapPracticeExplain(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	l := &cappedLLM{}
	r.withLLM(t, l)
	r.svc.Clock = clock.NewFake(time.Now().UTC())
	sv := r.student()
	ctx := t.Context()
	r.approved("Mạng", 5)
	v, _, err := r.svc.Start(ctx, sv, r.course, practice.StartIn{Mode: "TOPIC", Topic: "Mạng", Count: new(5)}, uuid.Nil)
	require.NoError(t, err)
	it := v.Items[0]
	_, err = r.svc.SaveAnswer(ctx, sv, r.course, v.ID, it.ID, uuid.Nil, opt(r.wrongOption(it.ID)))
	require.NoError(t, err)

	j, err := r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it.ID) // đổ cache khi chưa chặn
	require.NoError(t, err)
	_ = collect(t, j)
	require.Equal(t, llm.GroupStudent, l.group.Load())

	// Lượt tạo cache đã dùng một suất. Đo cả ca bị chặn và ca mở lại trong cùng giờ mới.
	r.svc.Clock = clock.NewFake(r.svc.Clock.Now().Add(time.Hour))
	setErr(&l.capErr, capFull())
	j, err = r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it.ID)
	require.NoError(t, err)
	require.NotEmpty(t, j.Cached, "câu đã cache không cần lời gọi nên vẫn phát khi hết trần")

	// câu khác chưa có cache: bị chặn
	it2 := v.Items[1]
	_, err = r.svc.SaveAnswer(ctx, sv, r.course, v.ID, it2.ID, uuid.Nil, opt(r.wrongOption(it2.ID)))
	require.NoError(t, err)
	streams := l.streams.Load()
	for range practice.ExplainPerHr + 2 {
		_, err = r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it2.ID)
		require.Equal(t, "AI_DAILY_LIMIT", code(t, err))
		require.Equal(t, 429, status(t, err))
	}
	require.Equal(t, streams, l.streams.Load())

	setErr(&l.capErr, nil)
	for i := range practice.ExplainPerHr {
		_, err = r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it2.ID)
		require.NoError(t, err, "lần %d: bị chặn không được tính vào suất theo giờ", i+1)
	}
}

// TestDailyCapPracticeFeedback: nhận xét tự luận bị chặn trước và giữa chừng đều → 429 AI_DAILY_LIMIT (không phải 503), 0 lời gọi khi chặn trước, nhóm sinh viên.
func TestDailyCapPracticeFeedback(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	l := &cappedLLM{}
	l.structured = `{"overall":"Ổn.","criteria":[{"name":"Ý A","comment":"Có.","evidence":[]}]}`
	r.withLLM(t, l)
	r.svc.Clock = clock.NewFake(time.Now().UTC())
	sv := r.student()
	ctx := t.Context()
	d, err := r.ex.Create(ctx, r.teacher, r.course, exam.QuestionIn{Type: "ESSAY", Title: "luận", Topic: "Luận", Stem: "Phân tích A.", ModelAnswer: new("Nêu A."), Rubric: new("Ý A 10đ")})
	require.NoError(t, err)
	_, err = r.ex.Review(ctx, r.teacher, r.course, d.ID, "APPROVE", d.Version)
	require.NoError(t, err)
	r.approved("Luận", 4)
	v, _, err := r.svc.Start(ctx, sv, r.course, practice.StartIn{Mode: "TOPIC", Topic: "Luận", Count: new(5)}, uuid.Nil)
	require.NoError(t, err)
	var essay uuid.UUID
	for _, it := range v.Items {
		if it.Question.Type == "ESSAY" {
			essay = it.ID
		}
	}
	require.NotEqual(t, uuid.Nil, essay)
	_, err = r.svc.SaveAnswer(ctx, sv, r.course, v.ID, essay, uuid.Nil, practice.AnswerIn{Answer: json.RawMessage(raw(t, map[string]string{"text": "Ý A là quan trọng."}))})
	require.NoError(t, err)

	setErr(&l.capErr, capFull())
	_, err = r.svc.Feedback(ctx, sv, r.course, v.ID, essay)
	require.Equal(t, "AI_DAILY_LIMIT", code(t, err))
	require.Zero(t, l.structs.Load())
	require.Equal(t, llm.GroupStudent, l.group.Load())

	setErr(&l.capErr, nil)
	setErr(&l.midErr, capFull())
	_, err = r.svc.Feedback(ctx, sv, r.course, v.ID, essay)
	require.Equal(t, "AI_DAILY_LIMIT", code(t, err))
	require.Equal(t, 429, status(t, err))
}
