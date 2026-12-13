package practice_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/practice"
)

type explainLock struct {
	locked bool
	err    error
}

func (l *explainLock) IsLocked(context.Context, uuid.UUID) (exam.Lock, bool, error) {
	return exam.Lock{Until: time.Date(2026, 12, 20, 3, 0, 0, 0, time.UTC)}, l.locked, l.err
}

// TestExplainLockedDuringExam: đang có lượt thi mở thì không có lời giải nào, kể cả lời giải đã lưu; không đọc được khoá → 503; hết giờ thi → dùng lại bình thường.
func TestExplainLockedDuringExam(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	stub, lock := &stubLLM{}, &explainLock{}
	r.withLLM(t, stub)
	r.svc.Lock = lock
	sv, ctx := r.student(), t.Context()
	r.approved("Mạng", 5)
	v, _, err := r.svc.Start(ctx, sv, r.course, practice.StartIn{Mode: "TOPIC", Topic: "Mạng", Count: new(5)}, uuid.Nil)
	require.NoError(t, err)
	it := v.Items[0]
	_, err = r.svc.SaveAnswer(ctx, sv, r.course, v.ID, it.ID, uuid.Nil, opt(r.wrongOption(it.ID)))
	require.NoError(t, err)

	lock.locked = true
	_, err = r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it.ID)
	require.Equal(t, "EXAM_IN_PROGRESS", code(t, err))
	lock.locked = false
	j, err := r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it.ID)
	require.NoError(t, err)
	require.NotEmpty(t, collect(t, j))

	lock.locked = true
	_, err = r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it.ID)
	require.Equal(t, "EXAM_IN_PROGRESS", code(t, err), "lời giải đã lưu cũng không phát")
	lock.locked, lock.err = false, errors.New("db")
	_, err = r.svc.PrepareExplain(ctx, sv, r.course, v.ID, it.ID)
	require.Equal(t, "SERVICE_UNAVAILABLE", code(t, err))
	require.EqualValues(t, 1, stub.streams.Load())
}
