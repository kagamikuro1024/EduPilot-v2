package jobs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"strconv"
	"time"

	goredis "github.com/redis/go-redis/v9"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/store"
)

// Hoãn việc nền khi hệ thống hết lượt AI trong ngày (Sprint 12 đợt 0c, SRS đợt 0 §3.6): chạy lại từ 00:00 giờ Việt Nam kế tiếp, rải trong 30 phút đầu;
// không tính lỗi, không trừ lần thử, không dead-letter. Quá 3 ngày từ mốc hoãn ĐẦU TIÊN thì xử lý như lỗi thường (S04).
const (
	DeferSpread = 30 * time.Minute
	DeferMaxAge = 3 * 24 * time.Hour

	// CodeDailyLimit là mã `jobs.error` khi việc quá 3 ngày vẫn bị trần chặn.
	CodeDailyLimit = "AI_DAILY_LIMIT"
	msgDailyLimit  = "Trợ lý AI đã dừng trả lời hôm nay. Thử lại vào ngày mai."
)

var vnZone = time.FixedZone("Asia/Ho_Chi_Minh", 7*3600) //nolint:gochecknoglobals // múi giờ cố định, bất biến

// CapDeferral: việc đã được dời tới Until vì hết lượt AI; người gọi ghi tin/việc vào chỗ hoãn rồi ACK. Không phải lỗi.
type CapDeferral struct{ Until time.Time }

func (d *CapDeferral) Error() string { return "jobs: hoãn tới " + d.Until.Format(time.RFC3339) }

// CapResume: err là hết lượt trong ngày thì trả giờ chạy lại (00:00 ICT kế tiếp + nhiễu 0–30 phút). ok=false khi không phải hết lượt, hoặc đã quá
// DeferMaxAge kể từ `since` (mốc hoãn đầu; zero = chưa từng hoãn): khi đó người gọi xử lý như lỗi thường.
func CapResume(err error, now, since time.Time) (until time.Time, ok bool) {
	if !errors.Is(err, llm.ErrDailyCap) {
		return time.Time{}, false
	}
	if !since.IsZero() && now.Sub(since) > DeferMaxAge {
		return time.Time{}, false
	}
	var ce *llm.DailyCapError
	reset := time.Time{}
	if errors.As(err, &ce) {
		reset = ce.ResetAt
	}
	if !reset.After(now) {
		l := now.In(vnZone)
		reset = time.Date(l.Year(), l.Month(), l.Day()+1, 0, 0, 0, 0, vnZone)
	}
	return reset.Add(time.Duration(rand.Int64N(int64(DeferSpread)))), true //nolint:gosec // nhiễu giãn cách, không phải bí mật
}

type deferSinceKey struct{}

// WithDeferSince gắn mốc hoãn đầu của việc đang xử lý để handler biết việc đã quá 3 ngày chưa.
func WithDeferSince(ctx context.Context, since time.Time) context.Context {
	return context.WithValue(ctx, deferSinceKey{}, since)
}

// DeferSinceFrom trả mốc hoãn đầu trong ctx (zero nếu không có).
func DeferSinceFrom(ctx context.Context) time.Time {
	t, _ := ctx.Value(deferSinceKey{}).(time.Time)
	return t
}

// Khoá Redis của hàng hoãn (SRS §3.4): tập có thứ tự, điểm = giờ chạy lại (unix mili giây), thành viên = tin gốc.
const (
	DeferKeyIngest  = "ep:defer:ingest"
	DeferKeyReflect = "ep:defer:reflect"
	// DeferLeaderKey: một worker làm nhờ dời việc đến giờ về hàng gốc.
	DeferLeaderKey = "ep:lock:defer"

	fieldDeferSince = "defer_since"
)

// DeferSet là hàng hoãn của một Stream: Add (ZADD, TRƯỚC khi XACK tin nguồn) và Release (XADD về Stream gốc TRƯỚC khi ZREM). Chết giữa chừng thì việc chạy hai lần
// (handler vốn idempotent), không mất.
type DeferSet struct {
	Redis  goredis.Cmdable
	Key    string // ep:defer:{hàng}
	Stream string // Stream gốc nhận lại việc
	MaxLen int64
}

type deferred struct {
	Fields map[string]string `json:"f"`
}

// SinceOf đọc mốc hoãn đầu của tin giao lại (có khi tin đã đi qua hàng hoãn); zero nếu chưa từng hoãn.
func SinceOf(m goredis.XMessage) time.Time {
	s, _ := m.Values[fieldDeferSince].(string)
	sec, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		return time.Time{}
	}
	return time.Unix(sec, 0)
}

// Add đưa tin vào hàng hoãn tới `until`. Mốc hoãn đầu lấy từ tin (đã đi qua hàng hoãn) hoặc `now` nếu đây là lần hoãn đầu.
func (d DeferSet) Add(ctx context.Context, m goredis.XMessage, until, now time.Time) error {
	since := SinceOf(m)
	if since.IsZero() {
		since = now
	}
	f := make(map[string]string, len(m.Values)+1)
	for k, v := range m.Values {
		if s, ok := v.(string); ok {
			f[k] = s
		}
	}
	f[fieldDeferSince] = strconv.FormatInt(since.Unix(), 10)
	raw, err := json.Marshal(deferred{Fields: f}) // khoá map được sắp xếp: cùng tin → cùng thành viên
	if err != nil {
		return fmt.Errorf("jobs: mã hoá tin hoãn: %w", err)
	}
	if err := d.Redis.ZAdd(ctx, d.Key, goredis.Z{Score: float64(until.UnixMilli()), Member: string(raw)}).Err(); err != nil {
		return fmt.Errorf("jobs: ZADD %s: %w", d.Key, err)
	}
	return nil
}

// Release đưa tối đa `limit` tin đã tới giờ về Stream gốc; trả số tin đã chuyển.
func (d DeferSet) Release(ctx context.Context, now time.Time, limit int64) (int, error) {
	members, err := d.Redis.ZRangeByScore(ctx, d.Key, &goredis.ZRangeBy{Min: "-inf", Max: strconv.FormatInt(now.UnixMilli(), 10), Count: limit}).Result()
	if err != nil {
		return 0, fmt.Errorf("jobs: đọc %s: %w", d.Key, err)
	}
	n := 0
	for _, mem := range members {
		var e deferred
		if err := json.Unmarshal([]byte(mem), &e); err != nil {
			_ = d.Redis.ZRem(ctx, d.Key, mem).Err() // thành viên hỏng: bỏ, không chặn hàng
			continue
		}
		vals := make(map[string]any, len(e.Fields))
		for k, v := range e.Fields {
			vals[k] = v
		}
		if err := d.Redis.XAdd(ctx, &goredis.XAddArgs{Stream: d.Stream, MaxLen: d.MaxLen, Approx: true, Values: vals}).Err(); err != nil {
			return n, fmt.Errorf("jobs: XADD %s: %w", d.Stream, err)
		}
		if err := d.Redis.ZRem(ctx, d.Key, mem).Err(); err != nil {
			return n, fmt.Errorf("jobs: ZREM %s: %w", d.Key, err)
		}
		n++
	}
	return n, nil
}

// Pending trả các giá trị của trường `field` (vd. "id") trong tin đang hoãn, kèm giờ chạy lại — cho cờ `deferred` của API (Staff).
// ponytail: quét cả tập (ZRANGE 0 -1); tập chỉ có việc bị trần chặn trong ≤ 3 ngày, đổi sang chỉ mục phụ nếu lên hàng chục nghìn.
func (d DeferSet) Pending(ctx context.Context, field string) (map[string]time.Time, error) {
	zs, err := d.Redis.ZRangeWithScores(ctx, d.Key, 0, -1).Result()
	if err != nil {
		return nil, fmt.Errorf("jobs: đọc %s: %w", d.Key, err)
	}
	out := make(map[string]time.Time, len(zs))
	for _, z := range zs {
		s, _ := z.Member.(string)
		var e deferred
		if json.Unmarshal([]byte(s), &e) == nil && e.Fields[field] != "" {
			out[e.Fields[field]] = time.UnixMilli(int64(z.Score))
		}
	}
	return out, nil
}

// DeferSweeper dời việc đến giờ từ `ep:defer:*` về hàng gốc mỗi phút; một worker làm nhờ khoá leader. Việc đã hoãn vẫn chạy đúng giờ kể cả khi trần đã tắt.
type DeferSweeper struct {
	Sets  []DeferSet
	Redis *appredis.Client
	Name  string
	Every time.Duration // mặc định 1 phút
	Log   *slog.Logger
	Now   func() time.Time // test thay; mặc định time.Now
}

// Run quét mỗi `Every` tới khi ctx huỷ.
func (s *DeferSweeper) Run(ctx context.Context) error {
	tk := time.NewTicker(cmpOr(s.Every, time.Minute))
	defer tk.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-tk.C:
			if n, _, err := s.Once(ctx); err != nil && s.Log != nil {
				s.Log.ErrorContext(ctx, "defer.sweep lỗi", "error", err.Error())
			} else if n > 0 && s.Log != nil {
				s.Log.InfoContext(ctx, "defer.sweep: đưa việc đến giờ về hàng", "count", n)
			}
		}
	}
}

// Once là một lượt quét; false nếu worker này không phải leader.
func (s *DeferSweeper) Once(ctx context.Context) (int, bool, error) {
	every := cmpOr(s.Every, time.Minute)
	if !s.Redis.Leader(ctx, DeferLeaderKey, s.Name, 2*every) {
		return 0, false, nil
	}
	now := time.Now()
	if s.Now != nil {
		now = s.Now()
	}
	total := 0
	for _, set := range s.Sets {
		n, err := set.Release(ctx, now, 500)
		total += n
		if err != nil {
			return total, true, err
		}
	}
	return total, true, nil
}

func cmpOr[T comparable](v, d T) T {
	var zero T
	if v == zero {
		return d
	}
	return v
}

// DeferMessage dành cho handler outbox thuần (không có dòng `jobs`, vd. `knowledge.sync`) gặp hết lượt AI: dời đúng dòng outbox của tin và trả
// outbox.ErrRescheduled. Trả nil khi `cause` không phải hết lượt hoặc đã quá 3 ngày từ mốc hoãn đầu: người gọi xử lý như lỗi thường.
func DeferMessage(ctx context.Context, db store.DBTX, m outbox.Message, cause error) error {
	now := time.Now()
	until, ok := CapResume(cause, now, m.DeferSince)
	if !ok {
		return nil
	}
	since := m.DeferSince
	if since.IsZero() {
		since = now
	}
	if err := outbox.Defer(ctx, db, m.ID, until, since); err != nil {
		return err
	}
	return outbox.ErrRescheduled
}
