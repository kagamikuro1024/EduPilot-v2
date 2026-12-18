package llm

import (
	"context"
	"errors"
	"strconv"
	"sync"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

// Trần lời gọi toàn hệ thống mỗi ngày (SRS đợt 0 §3): một lượt = MỘT yêu cầu sinh chữ/nhúng thật sự gửi đi (kể cả thử lại, dự phòng, từng lô, probe).
// Không tính decision. Ba nhóm: sinh viên < StudentMax và tổng < Max-StaffReserve; việc nền tổng < Max-StaffReserve; giảng viên/quản trị tổng < Max.

// CallGroup là nhóm tính trần của một lời gọi; người gọi gắn bằng WithCallGroup, mặc định GroupBackground.
type CallGroup string

const (
	GroupStudent    CallGroup = "student"
	GroupStaff      CallGroup = "staff"
	GroupBackground CallGroup = "background"
)

type callGroupKey struct{}

// WithCallGroup gắn nhóm trần cho mọi lời gọi LLM dùng ctx này.
func WithCallGroup(ctx context.Context, g CallGroup) context.Context {
	return context.WithValue(ctx, callGroupKey{}, g)
}

// CallGroupFrom trả nhóm trong ctx; không có hoặc giá trị lạ → GroupBackground.
func CallGroupFrom(ctx context.Context) CallGroup {
	if g, ok := ctx.Value(callGroupKey{}).(CallGroup); ok && (g == GroupStudent || g == GroupStaff) {
		return g
	}
	return GroupBackground
}

type callKeepKey struct{}

// WithCallKeep đánh dấu mọi lời gọi dùng ctx này là PHỤ (tuỳ chọn, bỏ được): chỉ thu lượt khi sau lượt đó nhóm còn ít nhất n lượt, để lần sinh câu trả lời CHAT cuối cùng không bị lời gọi phụ giành mất.
// Kiểm và thu vẫn nguyên tử (cùng một thao tác với việc tăng bộ đếm); lời gọi phụ vẫn bị tính lượt.
func WithCallKeep(ctx context.Context, n int) context.Context {
	return context.WithValue(ctx, callKeepKey{}, n)
}

func callKeepFrom(ctx context.Context) int {
	n, _ := ctx.Value(callKeepKey{}).(int)
	return max(n, 0)
}

// CapLimits là ba biến LLM_DAILY_CALLS_*. Max = 0 tắt cả ba: không gọi Redis cho trần.
// Keep không phải cấu hình: Gateway điền từ WithCallKeep của từng lời gọi (0 = lời gọi thường).
type CapLimits struct{ Max, StudentMax, StaffReserve, Keep int }

func (l CapLimits) on() bool { return l.Max > 0 }

// allows: còn chỗ cho MỘT lượt của nhóm g với bộ đếm hiện tại, mà sau đó vẫn còn Keep lượt? StudentMax = 0 (khi Max > 0) = sinh viên không có trần riêng.
func (l CapLimits) allows(g CallGroup, total, student int64) bool {
	limit := int64(l.Max - l.StaffReserve - l.Keep)
	if g == GroupStaff {
		limit = int64(l.Max - l.Keep)
	}
	if total >= limit {
		return false
	}
	return g != GroupStudent || l.StudentMax <= 0 || student < int64(l.StudentMax-l.Keep)
}

// DailyCapError là ErrDailyCap kèm giờ mở lại (00:00 giờ Việt Nam kế tiếp).
type DailyCapError struct{ ResetAt time.Time }

func (e *DailyCapError) Error() string        { return ErrDailyCap.Error() }
func (e *DailyCapError) Is(target error) bool { return target == ErrDailyCap }

// errCapUnconfirmed: không xác nhận được bộ đếm (Redis lỗi/quá hạn). Không phải hết lượt: coi như nhà cung cấp lỗi.
var errCapUnconfirmed = errors.New("llm: không xác nhận được bộ đếm lượt")

func capUnavailable() error { return &allFailed{outage: true} }

// CallCap là kho đếm nguyên tử (kiểm + tăng trong một thao tác).
type CallCap interface {
	// Take kiểm và, nếu còn chỗ, tăng MỘT lượt. consume=false chỉ kiểm (không tăng).
	Take(ctx context.Context, day string, g CallGroup, l CapLimits, consume bool) (bool, error)
	Usage(ctx context.Context, day string) (total, student int64, err error)
}

const (
	capTTL          = 48 * time.Hour
	capRedisTimeout = 2 * time.Second
)

func capKey(day string) string        { return "ep:llm:calls:" + day }
func capStudentKey(day string) string { return capKey(day) + ":student" }

const takeCallLua = `
local max, sm, rv, kp = tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[7])
local total = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = max - rv - kp
if ARGV[1] == 'staff' then limit = max - kp end
if total >= limit then return 0 end
if ARGV[1] == 'student' and sm > 0 then
  if tonumber(redis.call('GET', KEYS[2]) or '0') >= sm - kp then return 0 end
end
if ARGV[6] == '1' then
  if ARGV[1] == 'student' and redis.call('INCR', KEYS[2]) == 1 then redis.call('EXPIRE', KEYS[2], ARGV[5]) end
  if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], ARGV[5]) end
end
return 1`

type redisCallCap struct{ rdb *goredis.Client }

// NewRedisCallCap dùng chung giữa gateway và worker: khoá `ep:llm:calls:{yyyymmdd}` (tổng) và `…:student` (phần sinh viên), TTL 48 giờ.
func NewRedisCallCap(rdb *goredis.Client) CallCap { return redisCallCap{rdb} }

func (r redisCallCap) Take(ctx context.Context, day string, g CallGroup, l CapLimits, consume bool) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, capRedisTimeout)
	defer cancel()
	c := "0"
	if consume {
		c = "1"
	}
	n, err := r.rdb.Eval(ctx, takeCallLua, []string{capKey(day), capStudentKey(day)},
		string(g), l.Max, l.StudentMax, l.StaffReserve, int(capTTL.Seconds()), c, l.Keep).Int()
	return n == 1, err
}

func (r redisCallCap) Usage(ctx context.Context, day string) (int64, int64, error) {
	ctx, cancel := context.WithTimeout(ctx, capRedisTimeout)
	defer cancel()
	vals, err := r.rdb.MGet(ctx, capKey(day), capStudentKey(day)).Result()
	if err != nil {
		return 0, 0, err
	}
	n := func(v any) int64 {
		s, _ := v.(string)
		x, _ := strconv.ParseInt(s, 10, 64)
		return x
	}
	return n(vals[0]), n(vals[1]), nil
}

// memCallCap là kho trong tiến trình (dev không Redis, test).
type memCallCap struct {
	mu             sync.Mutex
	total, student map[string]int64
}

// NewMemCallCap dựng kho trong tiến trình; cùng luật với bản Redis.
func NewMemCallCap() CallCap {
	return &memCallCap{total: map[string]int64{}, student: map[string]int64{}}
}

func (m *memCallCap) Take(_ context.Context, day string, g CallGroup, l CapLimits, consume bool) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !l.allows(g, m.total[day], m.student[day]) {
		return false, nil
	}
	if consume {
		m.total[day]++
		if g == GroupStudent {
			m.student[day]++
		}
	}
	return true, nil
}

func (m *memCallCap) Usage(_ context.Context, day string) (int64, int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.total[day], m.student[day], nil
}

// nextResetVN là 00:00 giờ Việt Nam kế tiếp.
func nextResetVN(now time.Time) time.Time {
	v := now.UTC().Add(7 * time.Hour)
	return time.Date(v.Year(), v.Month(), v.Day()+1, 0, 0, 0, 0, time.UTC).Add(-7 * time.Hour)
}

// takeCall thu (hoặc chỉ kiểm) một lượt của nhóm trong ctx. nil = được gửi; *DailyCapError = hết lượt; errCapUnconfirmed = không xác nhận được.
func (g *Gateway) takeCall(ctx context.Context, consume bool) error {
	l := g.o.DailyCap
	if !l.on() {
		return nil
	}
	now := g.o.Now()
	l.Keep = callKeepFrom(ctx)
	ok, err := g.o.CallCap.Take(ctx, vnDay(now), CallGroupFrom(ctx), l, consume)
	switch {
	case err != nil:
		return errCapUnconfirmed
	case !ok:
		return &DailyCapError{ResetAt: nextResetVN(now)}
	}
	return nil
}

// CheckDailyCap kiểm KHÔNG tiêu lượt: nhóm trong ctx còn chỗ cho một lượt không? nil = còn (hoặc trần tắt); *DailyCapError (errors.Is ErrDailyCap) = hết;
// lỗi khác = không đọc được bộ đếm (*ErrUnavailable Outage), KHÔNG phải hết lượt.
func (g *Gateway) CheckDailyCap(ctx context.Context) error {
	return capOutward(g.takeCall(ctx, false))
}

// ChargeCall thu một lượt cho một lần gửi ngoài Gateway (probe «Test kết nối»). Lỗi như CheckDailyCap.
func (g *Gateway) ChargeCall(ctx context.Context) error {
	return capOutward(g.takeCall(ctx, true))
}

func capOutward(err error) error {
	if errors.Is(err, errCapUnconfirmed) {
		return unavailable(capUnavailable())
	}
	return err
}

// CapUsage là số liệu chỉ đọc cho cảnh báo ADMIN. Limit = 0 khi trần tắt.
type CapUsage struct {
	Day         string
	Used, Limit int64
}

// DailyCapUsage trả số đã dùng (chặn tại trần). Trần tắt → không gọi Redis.
func (g *Gateway) DailyCapUsage(ctx context.Context, now time.Time) (CapUsage, error) {
	l := g.o.DailyCap
	if !l.on() {
		return CapUsage{}, nil
	}
	day := vnDay(now)
	total, _, err := g.o.CallCap.Usage(ctx, day)
	if err != nil {
		return CapUsage{}, err
	}
	return CapUsage{Day: day, Used: min(total, int64(l.Max)), Limit: int64(l.Max)}, nil
}

// charge: bước ngay trước MỖI lần thực gửi sinh chữ/nhúng. Decide không tính; trần tắt thì chỉ ghi bộ đếm theo ctx (hoàn lượt người).
func (c *call) charge() error {
	if c.task != TaskDecide {
		if err := c.g.takeCall(c.ctx, true); err != nil {
			if cerr := c.ctx.Err(); cerr != nil && errors.Is(err, errCapUnconfirmed) { // huỷ / hết hạn của chính lời gọi không phải lỗi bộ đếm
				return cerr
			}
			return err
		}
	}
	CountCall(c.ctx)
	return nil
}

// capStop: lỗi do trần (hết lượt hoặc không xác nhận được): dừng cả chuỗi, không thử lại, không chuyển nhà, không báo mạch.
func capStop(err error) bool {
	return errors.Is(err, ErrDailyCap) || errors.Is(err, errCapUnconfirmed)
}

// capErr đổi lỗi dừng của trần thành lỗi trả ra và ghi dòng audit.
func (c *call) capErr(err error) error {
	if errors.Is(err, errCapUnconfirmed) {
		c.row.ErrorKind = "DAILY_CAP_UNCONFIRMED"
		return capUnavailable()
	}
	c.row.ErrorKind = "DAILY_CAP"
	return err
}
