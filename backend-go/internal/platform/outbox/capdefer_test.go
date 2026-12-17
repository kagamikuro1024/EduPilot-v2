package outbox

import (
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/store"
)

// Logic thuần của hoãn do hết lượt (không cần container): dấu mốc hoãn đầu và tin giao lại trước giờ hẹn.

func TestDailyCapDeferMarker(t *testing.T) {
	since := time.Date(2026, 12, 17, 10, 30, 0, 0, time.UTC)
	m := CapMark(since)
	if got := CapSince(&m); !got.Equal(since) {
		t.Fatalf("CapSince = %v, muốn %v", got, since)
	}
	other := "handler panic: boom"
	for name, in := range map[string]*string{"nil": nil, "lỗi thường": &other, "hỏng": new("DAILY_CAP|không phải giờ")} {
		if got := CapSince(in); !got.IsZero() {
			t.Fatalf("%s: CapSince = %v, muốn zero", name, got)
		}
	}
}

func TestDailyCapSurvivesIntermediateFailures(t *testing.T) {
	since := time.Date(2026, 12, 17, 10, 30, 0, 0, time.UTC)
	mark := CapMark(since) + "|timeout"
	if got := CapSince(&mark); !got.Equal(since) {
		t.Fatalf("lost first deferral after failure: %v", got)
	}
}

func TestDailyCapDeferStaleRedelivery(t *testing.T) {
	now := time.Date(2026, 12, 18, 0, 10, 0, 0, time.UTC)
	future, past := now.Add(time.Hour), now.Add(-time.Minute)
	enq := now.Add(-time.Second)
	cases := []struct {
		name string
		row  store.Outbox
		want bool
	}{
		{"đã dời, chưa tới hạn, chưa xếp hàng lại: tin cũ phải bỏ", store.Outbox{NextAttemptAt: future}, true},
		{"tới hạn: chạy", store.Outbox{NextAttemptAt: past}, false},
		{"relay đã xếp lại (enqueued_at có): chạy", store.Outbox{NextAttemptAt: future, EnqueuedAt: &enq}, false},
	}
	for _, c := range cases {
		if got := staleRedelivery(c.row, now); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
	}
}
