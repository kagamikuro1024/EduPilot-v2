package jobs

import (
	"encoding/json"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/store"
)

// Chỉ logic thuần (không cần container): giờ chạy lại, rải 30 phút, giới hạn 3 ngày tính từ mốc hoãn đầu.

func ict(y int, m time.Month, d, h, mi int) time.Time {
	return time.Date(y, m, d, h, mi, 0, 0, time.FixedZone("ICT", 7*3600))
}

func TestDailyCapDeferResume(t *testing.T) {
	now := ict(2026, 12, 17, 23, 59)
	reset := ict(2026, 12, 18, 0, 0)

	t.Run("không phải hết lượt thì không hoãn", func(t *testing.T) {
		for _, err := range []error{nil, errors.New("x"), &llm.ErrOverloaded{}} {
			if _, ok := CapResume(err, now, time.Time{}); ok {
				t.Fatalf("%v không được hoãn", err)
			}
		}
	})
	t.Run("dùng ResetAt, rải trong 30 phút đầu, bọc lỗi vẫn nhận ra", func(t *testing.T) {
		err := fmt.Errorf("nhúng: %w", &llm.DailyCapError{ResetAt: reset})
		lo, hi := reset, reset.Add(DeferSpread)
		for range 200 {
			until, ok := CapResume(err, now, time.Time{})
			if !ok || until.Before(lo) || !until.Before(hi) {
				t.Fatalf("until=%v ok=%v, cần trong [%v,%v)", until, ok, lo, hi)
			}
		}
	})
	t.Run("ErrDailyCap trơn: 00:00 ICT kế tiếp, không theo UTC", func(t *testing.T) {
		until, ok := CapResume(llm.ErrDailyCap, ict(2026, 12, 17, 6, 0), time.Time{}) // 23:00 UTC ngày 16
		if !ok || until.Before(reset) || !until.Before(reset.Add(DeferSpread)) {
			t.Fatalf("until=%v ok=%v", until, ok)
		}
	})
	t.Run("quá 3 ngày từ mốc hoãn đầu thì không hoãn nữa", func(t *testing.T) {
		err := &llm.DailyCapError{ResetAt: reset}
		if _, ok := CapResume(err, now, now.Add(-DeferMaxAge+time.Minute)); !ok {
			t.Fatal("còn trong 3 ngày phải hoãn")
		}
		if _, ok := CapResume(err, now, now.Add(-DeferMaxAge-time.Minute)); ok {
			t.Fatal("quá 3 ngày phải xử lý như lỗi thường")
		}
	})
}

func TestDailyCapDeferJobView(t *testing.T) {
	now := ict(2026, 12, 17, 23, 0)
	until := now.Add(time.Hour)
	marker := json.RawMessage(`{"deferred_until":"` + until.UTC().Format(time.RFC3339) + `"}`)
	j := store.Job{Status: store.JobStatusQUEUED, Result: marker}

	staff := newViewAt(j, true, now)
	if !staff.Deferred || staff.Result != nil {
		t.Fatalf("Staff: deferred=%v result=%s, cần deferred và không lộ result", staff.Deferred, staff.Result)
	}
	stu := newViewAt(j, false, now)
	if stu.Deferred || stu.Result != nil {
		t.Fatalf("không phải Staff: deferred=%v result=%s, cần trạng thái như cũ, không lộ giờ hoãn", stu.Deferred, stu.Result)
	}
	if v := newViewAt(j, true, until.Add(time.Minute)); v.Deferred {
		t.Fatal("đã tới giờ hẹn thì không còn là «dời sang mai»")
	}
	if v := newViewAt(store.Job{Status: store.JobStatusRUNNING, Result: marker}, true, now); v.Deferred {
		t.Fatal("việc đang chạy không phải việc hoãn")
	}
	done := store.Job{Status: store.JobStatusSUCCEEDED, Result: json.RawMessage(`{"report_id":"x"}`)}
	if v := newViewAt(done, true, now); v.Deferred || string(v.Result) != `{"report_id":"x"}` {
		t.Fatalf("kết quả thật phải giữ nguyên: %+v", v)
	}
}
