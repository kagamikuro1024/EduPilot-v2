// Package quota: hạn mức theo người dùng mỗi ngày (giờ Việt Nam) trên Redis.
package quota

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
)

var ict = time.FixedZone("Asia/Ho_Chi_Minh", 7*3600) //nolint:gochecknoglobals // múi giờ cố định, bất biến

// ErrExhausted: người này đã hết lượt hôm nay.
var ErrExhausted = errors.New("quota: hết lượt hôm nay")

// Kiểm và tăng trong MỘT lệnh: hai yêu cầu song song không cùng lấy được lượt cuối; lượt bị từ chối không làm số đếm tăng.
//
//nolint:gochecknoglobals // script bất biến
var takeLua = goredis.NewScript(`if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[1]) then return 0 end
redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], ARGV[2]); return 1`)

var refundLua = goredis.NewScript(`if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then redis.call('DECR', KEYS[1]) end return 1`) //nolint:gochecknoglobals // script bất biến

// Daily là một hạn mức; Limit ≤ 0 = tắt.
type Daily struct {
	Redis *appredis.Client
	Name  string
	Limit int
}

// Ticket là một lượt đã giữ; chuỗi rỗng = hạn mức tắt (hoàn lại là không làm gì).
type Ticket string

// Take giữ một lượt. Hết lượt → ErrExhausted; Redis lỗi → lỗi khác (người gọi phải coi là KHÔNG được phép).
func (d Daily) Take(ctx context.Context, uid uuid.UUID, now time.Time) (Ticket, error) {
	if d.Limit <= 0 {
		return "", nil
	}
	if d.Redis == nil {
		return "", errors.New("quota: thiếu Redis")
	}
	k := appredis.Key("quota", d.Name, now.In(ict).Format("20060102"), uid.String())
	n, err := takeLua.Run(ctx, d.Redis, []string{k}, d.Limit, int((36 * time.Hour).Seconds())).Int()
	if err != nil {
		return "", fmt.Errorf("quota: %s: %w", d.Name, err)
	}
	if n == 0 {
		return "", ErrExhausted
	}
	return Ticket(k), nil
}

// Refund trả lại lượt đã giữ (khoá nằm trong Ticket nên qua nửa đêm vẫn trả đúng ngày).
func (d Daily) Refund(ctx context.Context, t Ticket) error {
	if t == "" || d.Redis == nil {
		return nil
	}
	if err := refundLua.Run(ctx, d.Redis, []string{string(t)}).Err(); err != nil {
		return fmt.Errorf("quota: hoàn lượt: %w", err)
	}
	return nil
}

// Exhausted là lỗi 429 trả cho người dùng: mã DAILY_LIMIT_REACHED, retry_after = số giây tới 00:00 giờ Việt Nam.
func (d Daily) Exhausted(now time.Time, message string) *apierr.Error {
	l := now.In(ict)
	next := time.Date(l.Year(), l.Month(), l.Day()+1, 0, 0, 0, 0, ict)
	return apierr.New(http.StatusTooManyRequests, apierr.DailyLimitReached).WithMessage(message).
		WithDetails(map[string]any{"limit": d.Limit}).WithRetryAfter(int(next.Sub(l).Seconds()) + 1)
}
