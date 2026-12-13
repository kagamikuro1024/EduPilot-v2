package quota_test

import (
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/quota"
	"github.com/edupilot/backend-go/internal/testutil"
)

func TestDailyOffWithoutRedis(t *testing.T) {
	t.Parallel()
	tk, err := quota.Daily{Name: "x"}.Take(t.Context(), uuid.New(), time.Now())
	require.NoError(t, err)
	require.Empty(t, tk)
	_, err = quota.Daily{Name: "x", Limit: 1}.Take(t.Context(), uuid.New(), time.Now())
	require.Error(t, err, "bật hạn mức mà không có Redis: không cho qua")
	require.NotErrorIs(t, err, quota.ErrExhausted)
}

func TestDailyParallelAndRefund(t *testing.T) {
	t.Parallel()
	testutil.RequireContainers(t)
	rdb, err := appredis.New(t.Context(), testutil.RedisURL(t))
	require.NoError(t, err)
	d := quota.Daily{Redis: rdb, Name: "t" + uuid.NewString(), Limit: 5}
	uid, now := uuid.New(), time.Date(2026, 12, 13, 16, 59, 0, 0, time.UTC)
	var ok, full atomic.Int64
	var last atomic.Value
	var wg sync.WaitGroup
	for range 50 {
		wg.Go(func() {
			tk, err := d.Take(t.Context(), uid, now)
			switch {
			case err == nil:
				ok.Add(1)
				last.Store(tk)
			case errors.Is(err, quota.ErrExhausted):
				full.Add(1)
			}
		})
	}
	wg.Wait()
	require.EqualValues(t, 5, ok.Load())
	require.EqualValues(t, 45, full.Load())
	_, err = d.Take(t.Context(), uuid.New(), now)
	require.NoError(t, err, "mỗi người một bộ đếm")
	_, err = d.Take(t.Context(), uid, now.Add(2*time.Minute))
	require.NoError(t, err, "qua 00:00 ICT là ngày mới")
	require.NoError(t, d.Refund(t.Context(), last.Load().(quota.Ticket)))
	_, err = d.Take(t.Context(), uid, now)
	require.NoError(t, err, "hoàn lượt trả đúng ngày đã giữ")
	_, err = d.Take(t.Context(), uid, now)
	require.ErrorIs(t, err, quota.ErrExhausted)

	require.NoError(t, rdb.Close())
	_, err = d.Take(t.Context(), uid, now)
	require.Error(t, err)
	require.NotErrorIs(t, err, quota.ErrExhausted, "Redis lỗi khác với hết lượt")
}
