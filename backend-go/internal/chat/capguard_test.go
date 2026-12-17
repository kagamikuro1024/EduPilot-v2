package chat

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/llm"
)

type capSpy struct {
	err   error
	calls int
	group llm.CallGroup
}

func (c *capSpy) CheckDailyCap(ctx context.Context) error {
	c.calls++
	c.group = llm.CallGroupFrom(ctx)
	return c.err
}

func apiErr(t *testing.T, err error) *apierr.Error {
	t.Helper()
	var ae *apierr.Error
	require.True(t, errors.As(err, &ae), "cần *apierr.Error, nhận %v", err)
	return ae
}

// TestCapGuard (US-TH-09 AC2/AC7/AC8): hết trần → 429 AI_DAILY_LIMIT trước khi lưu; khủng hoảng và câu luật tự trả lời không bị chặn và không chạm bộ đếm;
// bộ đếm lỗi → 503 tạm thời, không phải «đã dừng hôm nay»; không cấu hình Cap → như trước.
func TestCapGuard(t *testing.T) {
	t.Parallel()
	student := Actor{UserID: [16]byte{1}, Role: auth.RoleStudent}
	full := &capSpy{err: &llm.DailyCapError{ResetAt: time.Now().Add(2 * time.Hour)}}
	s := &Service{Cap: full}

	e := apiErr(t, s.capGuard(t.Context(), student, "giải thích giao thức TCP"))
	require.Equal(t, http.StatusTooManyRequests, e.Status)
	require.Equal(t, apierr.AIDailyLimit, e.Code)
	require.Equal(t, "Trợ lý AI đã dừng trả lời hôm nay. Thử lại vào ngày mai.", e.Message)
	require.Positive(t, e.RetryAfter)
	require.Equal(t, llm.GroupStudent, full.group, "sinh viên kiểm ở phần của sinh viên")

	full.calls = 0
	for _, text := range []string{"em muốn chết", "xin chào", "giảng viên của lớp là ai", "làm hộ em bài tập lớn"} {
		require.NoError(t, s.capGuard(t.Context(), student, text), text)
	}
	require.Zero(t, full.calls, "câu luật tự trả lời và khủng hoảng không chạm bộ đếm")

	down := &capSpy{err: &llm.ErrUnavailable{Reason: "redis", Outage: true}}
	e = apiErr(t, (&Service{Cap: down}).capGuard(t.Context(), student, "giải thích giao thức TCP"))
	require.Equal(t, http.StatusServiceUnavailable, e.Status)
	require.NotEqual(t, apierr.AIDailyLimit, e.Code)

	require.NoError(t, (&Service{}).capGuard(t.Context(), student, "giải thích giao thức TCP"))
	require.NoError(t, (&Service{Cap: &capSpy{}}).capGuard(t.Context(), student, "giải thích giao thức TCP"))
}

func TestCallGroupByRole(t *testing.T) {
	t.Parallel()
	require.Equal(t, llm.GroupStudent, callGroup(Actor{Role: auth.RoleStudent}))
	for _, r := range []auth.Role{auth.RoleTA, auth.RoleTeacher, auth.RoleAdmin} {
		require.Equal(t, llm.GroupStaff, callGroup(Actor{Role: r}), string(r))
	}
}
