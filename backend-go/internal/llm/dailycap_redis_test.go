package llm_test

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/testutil"
)

// Bản Redis (Lua) phải theo đúng luật của bản trong tiến trình; 50 lời gọi song song qua HAI client chung Redis: đúng 10 lượt; khoá có TTL 48 giờ.
func TestDailyCapRedis(t *testing.T) {
	ctx := t.Context()
	opts, err := goredis.ParseURL(testutil.RedisURL(t))
	require.NoError(t, err)
	a, b := goredis.NewClient(opts), goredis.NewClient(opts)
	t.Cleanup(func() { _ = a.Close(); _ = b.Close() })
	l := llm.CapLimits{Max: 10, StudentMax: 6, StaffReserve: 3}

	t.Run("ba nhóm giống bản trong tiến trình", func(t *testing.T) {
		day := "d" + uuid.NewString()
		cc := llm.NewRedisCallCap(a)
		take := func(g llm.CallGroup) bool {
			ok, err := cc.Take(ctx, day, g, l, true)
			require.NoError(t, err)
			return ok
		}
		for range 6 {
			require.True(t, take(llm.GroupStudent))
		}
		require.False(t, take(llm.GroupStudent))
		peek, err := cc.Take(ctx, day, llm.GroupStudent, l, false)
		require.NoError(t, err)
		require.False(t, peek)
		require.True(t, take(llm.GroupBackground))
		require.False(t, take(llm.GroupBackground))
		for range 3 {
			require.True(t, take(llm.GroupStaff))
		}
		require.False(t, take(llm.GroupStaff))
		total, student, err := cc.Usage(ctx, day)
		require.NoError(t, err)
		require.EqualValues(t, 10, total)
		require.EqualValues(t, 6, student)
		for _, k := range []string{"ep:llm:calls:" + day, "ep:llm:calls:" + day + ":student"} {
			ttl, err := a.TTL(ctx, k).Result()
			require.NoError(t, err)
			require.InDelta(t, (48 * time.Hour).Seconds(), ttl.Seconds(), 5, k)
		}
	})

	t.Run("50 lời gọi song song qua hai client", func(t *testing.T) {
		day := "d" + uuid.NewString()
		ccs := []llm.CallCap{llm.NewRedisCallCap(a), llm.NewRedisCallCap(b)}
		var granted atomic.Int64
		var wg sync.WaitGroup
		for i := range 50 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				ok, err := ccs[i%2].Take(ctx, day, llm.GroupStaff, llm.CapLimits{Max: 10}, true)
				if err == nil && ok {
					granted.Add(1)
				}
			}()
		}
		wg.Wait()
		require.EqualValues(t, 10, granted.Load())
		total, _, err := ccs[0].Usage(ctx, day)
		require.NoError(t, err)
		require.EqualValues(t, 10, total)
	})
}
