package chat

import (
	"context"
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/testutil"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

func TestRoutingHistoryEmptyIsReadyButReadErrorIsNot(t *testing.T) {
	ctx := t.Context()
	pool, err := pgxpool.New(ctx, testutil.MigratedPostgresURL(t))
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	s := Service{Pool: pool}
	r := run{sess: store.ChatSession{ID: uuid.New()}, user: store.ChatMessage{ID: uuid.New(), CreatedAt: time.Now()}}
	first := s.history(ctx, &r, true)
	require.True(t, first.RoutingReady, "đọc thành công dù phiên chưa có tin")
	require.Empty(t, first.History)

	failed, cancel := context.WithCancel(ctx)
	cancel()
	got := s.history(failed, &r, true)
	require.False(t, got.RoutingReady, "không gửi Jev khi thiếu lịch sử vì lỗi đọc")
}
