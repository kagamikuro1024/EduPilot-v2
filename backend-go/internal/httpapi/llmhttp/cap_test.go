package llmhttp

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/llm"
)

type fakeCap struct {
	err   error
	group llm.CallGroup
	calls int
}

func (f *fakeCap) CheckDailyCap(ctx context.Context) error {
	f.calls++
	f.group = llm.CallGroupFrom(ctx)
	return f.err
}

func asAPI(t *testing.T, err error) *apierr.Error {
	t.Helper()
	var ae *apierr.Error
	require.True(t, errors.As(err, &ae), "cần *apierr.Error, nhận %v", err)
	return ae
}

// TestDailyCapHTTPSemantics: hết trần → 429 AI_DAILY_LIMIT (kể cả khi bọc lỗi), kèm Retry-After tới giờ mở lại; không lẫn với 429 hạn mức riêng.
func TestDailyCapHTTPSemantics(t *testing.T) {
	t.Parallel()
	reset := time.Now().Add(90 * time.Minute)
	for name, err := range map[string]error{
		"sentinel": llm.ErrDailyCap,
		"typed":    &llm.DailyCapError{ResetAt: reset},
		"wrapped":  fmt.Errorf("agent: nhúng: %w", &llm.DailyCapError{ResetAt: reset}),
	} {
		e, ok := FromLLM(err)
		require.True(t, ok, name)
		require.Equal(t, http.StatusTooManyRequests, e.Status, name)
		require.Equal(t, apierr.AIDailyLimit, e.Code, name)
		require.NotEqual(t, apierr.DailyLimitReached, e.Code, name)
		require.Equal(t, "Trợ lý AI đã dừng trả lời hôm nay. Thử lại vào ngày mai.", e.Message, name)
	}
	e, _ := FromLLM(&llm.DailyCapError{ResetAt: reset})
	require.InDelta(t, 5400, e.RetryAfter, 5)
}

// TestGuardCap: kiểm đúng nhóm, 429 khi hết, 503 tạm thời (không bao giờ «đã dừng hôm nay») khi không đọc được bộ đếm, bỏ qua client không có CheckDailyCap.
func TestGuardCap(t *testing.T) {
	t.Parallel()
	ok := &fakeCap{}
	require.NoError(t, GuardCap(t.Context(), ok, llm.GroupStaff))
	require.Equal(t, llm.GroupStaff, ok.group, "nhóm đi theo ctx tới cổng")

	full := &fakeCap{err: &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)}}
	e := asAPI(t, GuardCap(t.Context(), full, llm.GroupStudent))
	require.Equal(t, apierr.AIDailyLimit, e.Code)
	require.Equal(t, llm.GroupStudent, full.group)

	down := &fakeCap{err: &llm.ErrUnavailable{Reason: "redis", Outage: true}}
	e = asAPI(t, GuardCap(t.Context(), down, llm.GroupStudent))
	require.Equal(t, http.StatusServiceUnavailable, e.Status)
	require.NotEqual(t, apierr.AIDailyLimit, e.Code)
	require.NotEqual(t, apierr.DailyLimitReached, e.Code)

	require.NoError(t, GuardCap(t.Context(), nil, llm.GroupStudent))
	require.NoError(t, GuardCap(t.Context(), struct{}{}, llm.GroupStudent))
}
