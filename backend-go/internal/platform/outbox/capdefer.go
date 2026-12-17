package outbox

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/store"
)

// ErrRescheduled: handler đã tự dời giờ chạy của dòng (Defer) vì hệ thống hết lượt AI trong ngày. Consumer chỉ XACK: không tính lỗi,
// không tăng attempts, không đánh dấu đã xử lý (SRS đợt 0 §3.6).
var ErrRescheduled = errors.New("outbox: dòng đã được dời giờ chạy")

const capTag = "DAILY_CAP|"

// CapMark là chuỗi ghi vào `last_error` của dòng đã hoãn, mang mốc hoãn ĐẦU TIÊN để áp giới hạn 3 ngày; không dùng số lần thử (S04).
func CapMark(since time.Time) string { return capTag + since.UTC().Format(time.RFC3339) }

// CapSince đọc mốc hoãn đầu từ dấu; không có dấu (hoặc dấu hỏng) → zero.
func CapSince(lastError *string) time.Time {
	if lastError == nil {
		return time.Time{}
	}
	s, ok := strings.CutPrefix(*lastError, capTag)
	if !ok {
		return time.Time{}
	}
	stamp, _, _ := strings.Cut(s, "|")
	t, err := time.Parse(time.RFC3339, stamp)
	if err != nil {
		return time.Time{}
	}
	return t
}

// Defer dời dòng `id` tới `until`: bỏ dấu đã đưa vào hàng để relay xếp lại đúng giờ, KHÔNG tăng attempts. Gọi bằng chính giao dịch đang đổi
// trạng thái việc nghiệp vụ (jobs) để hai bên cùng lùi hoặc cùng đổi (S04). Dòng đã xong ở nơi khác thì không làm gì.
func Defer(ctx context.Context, db store.DBTX, id uuid.UUID, until, since time.Time) error {
	if _, err := store.New(db).OutboxDefer(ctx, store.OutboxDeferParams{ID: id, Until: until, Mark: CapMark(since)}); err != nil {
		return fmt.Errorf("outbox: dời dòng %s: %w", id, err)
	}
	return nil
}

// staleRedelivery: tin Stream cũ của dòng đã dời nhưng chưa tới giờ hẹn và relay chưa xếp lại: không chạy, không đánh dấu xong.
func staleRedelivery(row store.Outbox, now time.Time) bool {
	return row.EnqueuedAt == nil && row.NextAttemptAt.After(now)
}
