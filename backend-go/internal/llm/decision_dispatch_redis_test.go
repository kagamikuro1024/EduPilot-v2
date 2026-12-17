package llm

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/testutil"
)

// SampleClockForTest thay duy nhất mốc mẫu, không thay đồng hồ xét deadline.
type SampleClockForTest struct{ Now func() time.Time }

func (h SampleClockForTest) DialHook(next goredis.DialHook) goredis.DialHook { return next }
func (h SampleClockForTest) ProcessPipelineHook(next goredis.ProcessPipelineHook) goredis.ProcessPipelineHook {
	return next
}
func (h SampleClockForTest) ProcessHook(next goredis.ProcessHook) goredis.ProcessHook {
	return func(ctx context.Context, cmd goredis.Cmder) error {
		args := cmd.Args()
		if cmd.Name() == "eval" && args[1] == finishDecision {
			args[1] = sampleAt(h.Now())
		}
		return next(ctx, cmd)
	}
}

func sampleAt(at time.Time) string {
	const marker = "local samplems = wallms"
	if strings.Count(finishDecision, marker) != 1 {
		panic("mốc 429 không duy nhất")
	}
	return strings.Replace(finishDecision, marker, fmt.Sprintf("local samplems = %d", at.UnixMilli()), 1)
}

func TestDecisionDispatchRedisLifecycle(t *testing.T) {
	ctx := t.Context()
	cleanupCtx := context.WithoutCancel(ctx)
	opts, err := goredis.ParseURL(testutil.RedisURL(t))
	require.NoError(t, err)
	a, b := goredis.NewClient(opts), goredis.NewClient(opts)
	t.Cleanup(func() { _ = a.Close(); _ = b.Close() })
	target := Target{ProviderID: uuid.NewString(), Model: "jev-test", DailyCap: 3}
	reg := NewStaticRegistry(nil)
	reg.SetDecide(&target)
	gw := New(Options{Registry: reg, DecisionRedis: a})
	// Mốc sát nửa đêm VN, khác ngày cố định của các ca quota khác.
	start := time.Date(2237, 12, 14, 16, 49, 0, 0, time.UTC)
	prev, next := decisionCountKey(start), decisionCountKey(start.Add(11*time.Minute))
	rate, pending, issued := decisionRateKey(target), decisionPendingKey(target), decisionIssuedKey(target)
	t.Cleanup(func() { _ = a.Del(cleanupCtx, rate, pending, issued, prev, next).Err() })
	wall, err := a.Time(ctx).Result()
	require.NoError(t, err)
	wallDeadline := wall.Add(30 * time.Second).UnixMilli()
	liveDeadline := wall.Add(time.Second).UnixMilli()
	deadline := func(id string) int64 {
		if id == "live" {
			return liveDeadline
		}
		return wallDeadline
	}
	begin := func(c *goredis.Client, id string, at time.Time) int {
		t.Helper()
		n, err := c.Eval(ctx, beginDecision, []string{rate, pending, decisionCountKey(at), issued}, id, at.UnixMilli(), deadline(id), 3).Int()
		require.NoError(t, err)
		return n
	}
	finish := func(c *goredis.Client, id string, at time.Time, outcome string) int {
		t.Helper()
		n, err := c.Eval(ctx, sampleAt(at), []string{rate, pending}, id, outcome, decisionQuotaGap.Milliseconds(), deadline(id)).Int()
		require.NoError(t, err)
		return n
	}
	// ACK begin đầu tiên bị mất: gửi lại cùng UUID từ client kia không tốn thêm và không kéo deadline.
	require.Equal(t, 1, begin(a, "first", start))
	require.Equal(t, 1, begin(b, "first", start.Add(50*time.Millisecond)))
	replayed, err := b.Eval(ctx, beginDecision, []string{rate, pending, prev, issued},
		"first", start.UnixMilli(), wallDeadline+1, 3).Int()
	require.NoError(t, err)
	require.Equal(t, -1, replayed, "cùng UUID nhưng đổi hạn không xác nhận được")
	require.Equal(t, "1", a.Get(ctx, prev).Val())
	require.EqualValues(t, wallDeadline, a.ZScore(ctx, pending, "first").Val())
	require.Zero(t, finish(b, "first", start, "429"))
	require.Equal(t, -1, begin(b, "first", start.Add(time.Millisecond)), "không cấp lại sau finish")
	late, err := b.Eval(ctx, beginDecision, []string{rate, pending, prev, issued},
		"late", start.UnixMilli(), wall.Add(-time.Second).UnixMilli(), 3).Int()
	require.NoError(t, err)
	require.Equal(t, -1, late, "không cấp lượt đã hết hạn")
	require.Equal(t, "1", a.Get(ctx, prev).Val())
	mid := start.Add(10 * time.Minute)
	require.Equal(t, 1, begin(b, "live", mid.Add(-time.Millisecond)))
	require.Equal(t, 1, begin(a, "429", mid))
	require.Equal(t, 1, finish(a, "429", mid, "429"), "pending còn hạn không ngăn 429 đủ 10 phút")
	require.Zero(t, begin(b, "at-cap", mid))
	require.Equal(t, "3", a.Get(ctx, prev).Val())
	// Lệnh finish mang mốc nghiệp vụ trước hạn nhưng Redis nhận nó sau deadline thật.
	midnight := start.Add(11 * time.Minute)
	for i := range 70 {
		require.NoError(t, a.ZAdd(ctx, pending, goredis.Z{Member: fmt.Sprintf("expired-%d", i), Score: float64(liveDeadline)}).Err())
	}
	require.Eventually(t, func() bool { return a.Time(ctx).Val().UnixMilli() >= liveDeadline }, 3*time.Second, 10*time.Millisecond)
	stale, err := gw.DecisionQuota(ctx, mid)
	require.NoError(t, err)
	require.True(t, stale.RateLimitedSince.IsZero(), "ADMIN không dùng mốc khi có pending quá hạn")
	require.Zero(t, finish(b, "live", mid, "429"), "Options.Now chưa tiến nhưng Redis thi hành sau deadline")
	require.EqualValues(t, 39, a.ZCard(ctx, pending).Val(), "finish chỉ dọn 32 ID")
	require.Equal(t, 1, begin(a, "fresh", midnight))
	require.EqualValues(t, 8, a.ZCard(ctx, pending).Val(), "begin chỉ dọn 32 ID tiếp theo")
	require.Zero(t, finish(b, "fresh", midnight, "429"), "không tái dùng mốc cũ khi còn pending hết hạn")
	q, err := gw.DecisionQuota(ctx, midnight)
	require.NoError(t, err)
	require.EqualValues(t, 1, q.Used)
	require.True(t, q.RateLimitedSince.IsZero())
	require.Zero(t, finish(b, "live", midnight, "success"), "finish muộn không xóa mốc mới")
	// Sau dọn hết, xác nhận lại được; finish trùng không thể đổi mẫu mới.
	require.Equal(t, 1, begin(b, "next-429", midnight.Add(10*time.Minute)))
	require.Equal(t, 1, finish(b, "next-429", midnight.Add(10*time.Minute), "429"))
	require.Zero(t, finish(a, "next-429", midnight.Add(10*time.Minute), "success"))
	q, err = gw.DecisionQuota(ctx, midnight.Add(10*time.Minute))
	require.NoError(t, err)
	require.EqualValues(t, 2, q.Used)
	require.True(t, midnight.Equal(q.RateLimitedSince))

	t.Run("batch-same-millisecond", func(t *testing.T) {
		// Ghim ms ngay trong fixture Lua, không đợi hai lệnh redis vô tình rơi vào cùng tick.
		for _, age := range []int64{0, 1} {
			r, p := rate+fmt.Sprint(age), pending+fmt.Sprint(age)
			t.Cleanup(func() { _ = a.Del(cleanupCtx, r, p).Err() })
			const tick = 100
			z := make([]goredis.Z, 0, 66)
			for i := range 65 {
				z = append(z, goredis.Z{Member: fmt.Sprintf("expired-%d", i), Score: tick})
			}
			z = append(z, goredis.Z{Member: "active", Score: float64(wallDeadline)})
			require.NoError(t, a.ZAdd(ctx, p, z...).Err())
			require.NoError(t, a.HSet(ctx, r, "first", start.UnixMilli(), "last", start.UnixMilli(), "first_wall", tick-age).Err())
			cleanup := `local wallms = 100` + "\n" + expireDecisionPending + "\nreturn redis.call('ZCARD', KEYS[2])"
			require.EqualValues(t, 34, b.Eval(ctx, cleanup, []string{r, p}).Val())
			require.EqualValues(t, 2, a.Eval(ctx, cleanup, []string{r, p}).Val())
			require.EqualValues(t, 1, b.Eval(ctx, cleanup, []string{r, p}).Val())
			n, err := b.Eval(ctx, sampleAt(start.Add(10*time.Minute)), []string{r, p}, "active",
				"429", decisionQuotaGap.Milliseconds(), wallDeadline).Int()
			require.NoError(t, err)
			require.EqualValues(t, 1-age, n, "mốc cùng tick được giữ; mốc trước 1ms bị bỏ")
		}
	})
}
