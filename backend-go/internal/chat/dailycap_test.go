package chat_test

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/llm"
)

// capSwitch là chat.Service.Cap giả: err đặt được giữa chừng, ghi nhóm của lần kiểm cuối.
type capSwitch struct {
	err   atomic.Pointer[error]
	group atomic.Value // llm.CallGroup
}

func (c *capSwitch) set(err error) { c.err.Store(&err) }

func (c *capSwitch) CheckDailyCap(ctx context.Context) error {
	c.group.Store(llm.CallGroupFrom(ctx))
	if p := c.err.Load(); p != nil {
		return *p
	}
	return nil
}

func capFull() error { return &llm.DailyCapError{ResetAt: time.Now().Add(3 * time.Hour)} }

// TestDailyCapChatBeforeSave (US-TH-09 AC2, AC7): trần hệ thống hết → 429 AI_DAILY_LIMIT trước khi lưu: không hàng chat_messages, không gọi tác tử, không trừ lượt riêng;
// câu luật tự trả lời và khủng hoảng vẫn đi; hết chặn thì hỏi lại được.
func TestDailyCapChatBeforeSave(t *testing.T) {
	t.Parallel()
	r := newRig(t, func(c *chat.Config) { c.DailyPerUser = 1 })
	cp := &capSwitch{}
	cp.set(capFull())
	r.svc.Cap = cp
	r.paid(1)
	paid := r.ag.fn
	r.ag.fn = func(ctx context.Context, tc agent.TrustedContext, in agent.Input) (agent.Outcome, error) {
		if agent.AnswersWithoutModel(in.Text) { // tác tử thật trả lời câu luật bằng Go, không gọi nhà cung cấp
			return agent.Outcome{Plan: agent.IntentSmalltalk, Canned: "Chào bạn."}, nil
		}
		return paid(ctx, tc, in)
	}

	_, err := r.svc.Send(t.Context(), r.student, r.sess, uuid.New(), "giải thích giao thức TCP")
	require.Equal(t, 429, httpStatus(err))
	require.Equal(t, apierr.AIDailyLimit, apiCode(err))
	require.Zero(t, r.count(`select count(*) from chat_messages where session_id=$1`, r.sess))
	require.Zero(t, r.ag.calls.Load())
	require.Equal(t, llm.GroupStudent, cp.group.Load())

	for _, text := range []string{"em muốn chết", "xin chào"} {
		_, _, err = r.send(r.student, r.sess, text)
		require.NoError(t, err, text)
		r.svc.Wait()
	}

	cp.set(nil)
	_, _, err = r.send(r.student, r.sess, "giải thích giao thức TCP")
	require.NoError(t, err, "chặn do trần không trừ lượt riêng trong ngày (khủng hoảng và chào hỏi cũng không trừ)")
}

// TestDailyCapChatRetry (AC2): «Thử lại» cũng bị chặn trước khi đặt lại hàng; tin giữ FAILED, hết chặn thì thử lại được.
func TestDailyCapChatRetry(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	cp := &capSwitch{}
	r.svc.Cap = cp
	r.ag.fn = func(context.Context, agent.TrustedContext, agent.Input) (agent.Outcome, error) {
		return agent.Outcome{}, context.DeadlineExceeded
	}
	_, mid, err := r.send(r.student, r.sess, "giải thích giao thức TCP")
	require.NoError(t, err)
	r.svc.Wait()
	st, _, _, _ := r.row(mid)
	require.Equal(t, "FAILED", st)

	cp.set(capFull())
	before := r.ag.calls.Load()
	_, err = r.svc.Retry(t.Context(), r.student, mid)
	require.Equal(t, apierr.AIDailyLimit, apiCode(err))
	st, _, _, _ = r.row(mid)
	require.Equal(t, "FAILED", st, "bị chặn thì tin giữ nguyên")
	require.Equal(t, before, r.ag.calls.Load())

	cp.set(nil)
	r.paid(1)
	_, err = r.svc.Retry(t.Context(), r.student, mid)
	require.NoError(t, err)
}

// TestDailyCapChatCounterDown (AC8): không đọc được bộ đếm → lỗi tạm thời, KHÔNG phải «đã dừng hôm nay»; không lưu tin.
func TestDailyCapChatCounterDown(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	cp := &capSwitch{}
	cp.set(&llm.ErrUnavailable{Reason: "redis", Outage: true})
	r.svc.Cap = cp
	_, err := r.svc.Send(t.Context(), r.student, r.sess, uuid.New(), "giải thích giao thức TCP")
	require.Equal(t, 503, httpStatus(err))
	require.NotEqual(t, apierr.AIDailyLimit, apiCode(err))
	require.Zero(t, r.count(`select count(*) from chat_messages where session_id=$1`, r.sess))
}

// TestDailyCapChatGroupAndMidRun: lượt sinh mang nhóm sinh viên tới tác tử (nhúng, sinh chữ); hết trần giữa lượt = như nhà cung cấp lỗi (FAILED PROVIDER_ERROR, không 429),
// và lượt chưa gửi lần nào thì hoàn lượt riêng.
func TestDailyCapChatGroupAndMidRun(t *testing.T) {
	t.Parallel()
	r := newRig(t, func(c *chat.Config) { c.DailyPerUser = 1 })
	var group atomic.Value
	r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
		group.Store(llm.CallGroupFrom(ctx))
		return agent.Outcome{}, &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)}
	}
	_, mid, err := r.send(r.student, r.sess, "giải thích giao thức TCP")
	require.NoError(t, err)
	r.svc.Wait()
	require.Equal(t, llm.GroupStudent, group.Load())
	st, _, _, code := r.row(mid)
	require.Equal(t, "FAILED", st)
	require.NotNil(t, code)
	require.Equal(t, "PROVIDER_ERROR", *code)

	r.paid(1)
	_, _, err = r.send(r.student, r.sess, "giải thích giao thức UDP")
	require.NoError(t, err, "lượt chưa gửi lần nào được hoàn")
}
