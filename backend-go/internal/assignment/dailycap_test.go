package assignment_test

import (
	"context"
	"encoding/json"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
)

// cappedStructurer là grading.Structurer có CheckDailyCap (như *llm.Gateway); denyAt: trả hết trần ngay ở lời gọi (giữa chừng).
type cappedStructurer struct {
	checkErr   error
	callErr    error
	calls      atomic.Int32
	checkGroup atomic.Value // llm.CallGroup
	callGroup  atomic.Value
}

func (s *cappedStructurer) CheckDailyCap(ctx context.Context) error {
	s.checkGroup.Store(llm.CallGroupFrom(ctx))
	return s.checkErr
}

func (s *cappedStructurer) Structured(ctx context.Context, _ llm.Request, _ json.RawMessage) (json.RawMessage, error) {
	s.calls.Add(1)
	s.callGroup.Store(llm.CallGroupFrom(ctx))
	return nil, s.callErr
}

// TestDailyCapSuggestRubric (US-TH-09 AC3): gợi ý rubric là nút của nhóm giảng viên/trợ giảng/quản trị; hết trần (trước hoặc giữa lời gọi) → 429 AI_DAILY_LIMIT, không phải 503 LLM_UNAVAILABLE.
func TestDailyCapSuggestRubric(t *testing.T) {
	e := newEnv(t)
	i := in("BT-CAP")
	ref := strings.Repeat("Đáp án chuẩn của bài tập. ", 6)
	i.ReferenceAnswer = &ref
	a, err := e.svc.Create(e.ctx, e.act, e.course, i)
	require.NoError(t, err)
	full := &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)}

	before := &cappedStructurer{checkErr: full}
	e.svc.LLM = before
	_, err = e.svc.SuggestRubric(e.ctx, e.act, e.course, a.ID)
	require.Equal(t, "AI_DAILY_LIMIT", code(err))
	require.Zero(t, before.calls.Load(), "chặn trước: 0 lời gọi")
	require.Equal(t, llm.GroupStaff, before.checkGroup.Load())

	mid := &cappedStructurer{callErr: full}
	e.svc.LLM = mid
	_, err = e.svc.SuggestRubric(e.ctx, e.act, e.course, a.ID)
	require.Equal(t, "AI_DAILY_LIMIT", code(err))
	require.Equal(t, llm.GroupStaff, mid.callGroup.Load())
}
