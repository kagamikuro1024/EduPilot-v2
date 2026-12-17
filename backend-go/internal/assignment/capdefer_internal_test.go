package assignment

import (
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/platform/outbox"
)

// Bài chấm bị dời sang ngày mai vì hệ thống hết lượt AI: API Staff có `deferred`, không lộ dấu nội bộ ở `error_code` (AC4, §3.7).
func TestDailyCapDeferResultFlag(t *testing.T) {
	mark := outbox.CapMark(time.Now())
	fail := "LLM_UNAVAILABLE"
	cases := []struct {
		name      string
		state     string
		code      *string
		wantCode  *string
		wantDefer bool
	}{
		{"hoãn", "QUEUED", &mark, nil, true},
		{"đang chạy lại sau hoãn: không còn là «dời sang mai»", "RUNNING", &mark, nil, false},
		{"lỗi thường giữ nguyên mã", "FAILED", &fail, &fail, false},
		{"không mã", "QUEUED", nil, nil, false},
	}
	for _, c := range cases {
		code, deferred := capCode(c.state, c.code)
		if deferred != c.wantDefer || (code == nil) != (c.wantCode == nil) || (code != nil && *code != *c.wantCode) {
			t.Errorf("%s: code=%v deferred=%v", c.name, code, deferred)
		}
	}
}
