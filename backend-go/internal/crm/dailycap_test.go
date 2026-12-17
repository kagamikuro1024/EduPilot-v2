package crm_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
)

// cappedLLM: stubLLM có CheckDailyCap như *llm.Gateway; ghi nhóm lần kiểm và lần gọi.
type cappedLLM struct {
	stubLLM
	capErr     error
	checkGroup llm.CallGroup
	callGroup  llm.CallGroup
}

func (c *cappedLLM) CheckDailyCap(ctx context.Context) error {
	c.checkGroup = llm.CallGroupFrom(ctx)
	return c.capErr
}

func (c *cappedLLM) Structured(ctx context.Context, r llm.Request, s json.RawMessage) (json.RawMessage, error) {
	c.callGroup = llm.CallGroupFrom(ctx)
	return c.stubLLM.Structured(ctx, r, s)
}

// TestDailyCapAISummary (US-TH-09 AC3): nút AI của giảng viên chạy ở nhóm giảng viên/trợ giảng/quản trị; hết trần → 429 AI_DAILY_LIMIT tại chỗ (cả trước lúc gọi và giữa chừng),
// không phải 503 LLM_UNAVAILABLE, và lần bị chặn trước không tốn suất theo giờ.
func TestDailyCapAISummary(t *testing.T) {
	r := newRig(t)
	w := r.world(1)
	w.dataFor(0)
	svc := r.svc()
	svc.Redis = r.rdb
	svc.AIPerHour = 1
	l := &cappedLLM{stubLLM: stubLLM{reply: okReply}, capErr: &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)}}
	svc.LLM = l

	for range 3 {
		_, err := svc.AISummary(t.Context(), w.teacher.ID, w.course, w.students[0].ID)
		require.Contains(t, err.Error(), "AI_DAILY_LIMIT")
	}
	require.Zero(t, l.calls, "chặn trước: 0 lời gọi")
	require.Equal(t, llm.GroupStaff, l.checkGroup)

	l.capErr = nil
	_, err := svc.AISummary(t.Context(), w.teacher.ID, w.course, w.students[0].ID)
	require.NoError(t, err, "các lần bị chặn không tính vào AI_SUMMARY_PER_HOUR")
	require.Equal(t, llm.GroupStaff, l.callGroup)

	svc.AIPerHour = 10
	svc.LLM = &stubLLM{err: &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)}}
	_, err = svc.AISummary(t.Context(), w.teacher.ID, w.course, w.students[0].ID)
	require.Contains(t, err.Error(), "AI_DAILY_LIMIT", "hết trần giữa chừng")
}
