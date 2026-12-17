package llm

import (
	"context"
	"errors"
	"strconv"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

const (
	decisionQuotaGap           = 10 * time.Minute
	decisionRateLimitSustained = "RATE_LIMIT_SUSTAINED"
)

func decisionCountKey(now time.Time) string { return "ep:decision:real:" + vnDay(now) }

func decisionRateKey(t Target) string { return "ep:decision:429:" + t.ProviderID + ":" + t.Model }

func decisionPendingKey(t Target) string { return decisionRateKey(t) + ":pending" }
func decisionIssuedKey(t Target) string  { return decisionRateKey(t) + ":issued" }

// DecisionQuota là số liệu chỉ đọc cho cảnh báo ADMIN. Limit = 0 khi không có mô hình thật.
type DecisionQuota struct {
	Day              string
	Used, Limit      int64
	RateLimitedSince time.Time
}

func (g *Gateway) decisionLimit(t Target) int64 {
	if t.DailyCap > 0 {
		return int64(t.DailyCap)
	}
	return int64(g.o.RealDailyCap)
}

// Cả begin và finish loại bằng chứng cũ khi có lượt quá hạn mà chưa biết kết quả.
// Các lượt còn hạn không xóa mốc: Redis tuần tự hóa theo thứ tự ghi kết quả đến.
const expireDecisionPending = `
local expired = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', wallms, 'LIMIT', 0, 32)
if #expired > 0 then
  local newest = redis.call('ZREVRANGEBYSCORE', KEYS[2], wallms, '-inf', 'WITHSCORES', 'LIMIT', 0, 1)
  local firstWall = tonumber(redis.call('HGET', KEYS[1], 'first_wall') or '0')
  if firstWall < tonumber(newest[2]) then
    redis.call('HDEL', KEYS[1], 'first', 'last', 'first_wall')
  end
  redis.call('ZREM', KEYS[2], unpack(expired))
end
`

const decisionWallClock = `
local wall = redis.call('TIME')
local wallms = tonumber(wall[1]) * 1000 + math.floor(tonumber(wall[2]) / 1000)
`

const beginDecision = decisionWallClock + expireDecisionPending + `
if tonumber(ARGV[3]) <= wallms then
  return -1
end
local active = redis.call('ZSCORE', KEYS[2], ARGV[1])
if active then
  return tonumber(active) == tonumber(ARGV[3]) and 1 or -1
end
if redis.call('ZSCORE', KEYS[4], ARGV[1]) then
  return -1
end
local used = tonumber(redis.call('GET', KEYS[3]) or '0')
if used >= tonumber(ARGV[4]) then
  return 0
end
if redis.call('INCR', KEYS[3]) == 1 then
  redis.call('EXPIRE', KEYS[3], 129600)
end
local old = redis.call('ZRANGEBYSCORE', KEYS[4], '-inf', wallms, 'LIMIT', 0, 32)
if #old > 0 then
  redis.call('ZREM', KEYS[4], unpack(old))
end
redis.call('ZADD', KEYS[2], ARGV[3], ARGV[1])
redis.call('ZADD', KEYS[4], ARGV[3], ARGV[1])
return 1
`

const finishDecision = decisionWallClock + expireDecisionPending + `
if tonumber(ARGV[4]) <= wallms then
  return 0
end
local deadline = redis.call('ZSCORE', KEYS[2], ARGV[1])
if not deadline or tonumber(deadline) ~= tonumber(ARGV[4]) then
  return 0
end
redis.call('ZREM', KEYS[2], ARGV[1])
if ARGV[2] == 'success' then
  redis.call('HDEL', KEYS[1], 'first', 'last', 'first_wall')
elseif ARGV[2] == '429' then
  local samplems = wallms
  local first = redis.call('HGET', KEYS[1], 'first')
  if not first then
    first = samplems
    -- Mẫu nằm sau cleanup của chính tick này, kể cả khi còn ID quá hạn chưa được dọn hết.
    redis.call('HSET', KEYS[1], 'first', first, 'first_wall', wallms)
  end
  redis.call('HSET', KEYS[1], 'last', samplems)
  return samplems - tonumber(first) >= tonumber(ARGV[3]) and 1 or 0
end
return 0
`

// DecisionQuota trả số đã dùng (chặn tại trần) và mốc 429 đầu đã xác nhận của mô hình đang chạy.
func (g *Gateway) DecisionQuota(ctx context.Context, now time.Time) (DecisionQuota, error) {
	t, ok := g.o.Registry.DecideTarget()
	rdb := g.o.DecisionRedis
	if !ok || t.Model == FakeDecisionModel || rdb == nil {
		return DecisionQuota{}, nil
	}
	read := rdb.TxPipeline()
	count := read.Get(ctx, decisionCountKey(now))
	rate := read.HGetAll(ctx, decisionRateKey(t))
	oldest := read.ZRangeWithScores(ctx, decisionPendingKey(t), 0, 0)
	wall := read.Time(ctx)
	if _, err := read.Exec(ctx); err != nil && !errors.Is(err, goredis.Nil) {
		return DecisionQuota{}, err
	}
	used, err := count.Int64()
	if err != nil && !errors.Is(err, goredis.Nil) {
		return DecisionQuota{}, err
	}
	m, err := rate.Result()
	if err != nil {
		return DecisionQuota{}, err
	}
	pending, err := oldest.Result()
	if err != nil {
		return DecisionQuota{}, err
	}
	execTime, err := wall.Result()
	if err != nil {
		return DecisionQuota{}, err
	}
	out := DecisionQuota{Day: vnDay(now), Limit: g.decisionLimit(t)}
	out.Used = min(used, out.Limit)
	if len(pending) > 0 && pending[0].Score <= float64(execTime.UnixMilli()) {
		return out, nil
	}
	if raw := m["first"]; raw != "" {
		first, err := strconv.ParseInt(raw, 10, 64)
		if err != nil {
			return DecisionQuota{}, err
		}
		last, err := strconv.ParseInt(m["last"], 10, 64)
		if err != nil {
			return DecisionQuota{}, err
		}
		if last-first >= decisionQuotaGap.Milliseconds() {
			out.RateLimitedSince = time.UnixMilli(first)
		}
	}
	return out, nil
}
