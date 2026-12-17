package thread

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

type cancellingTx struct {
	pgx.Tx
	cancel    context.CancelFunc
	committed bool
}

func (tx *cancellingTx) Commit(ctx context.Context) error {
	tx.cancel() // Người đăng ngắt kết nối ngay lúc gửi COMMIT.
	tx.committed = true
	return ctx.Err()
}

func TestReservationCommitSurvivesDisconnect(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	tx := &cancellingTx{cancel: cancel}
	err := commitReserved(ctx, tx)
	require.True(t, tx.committed)
	require.ErrorIs(t, ctx.Err(), context.Canceled)
	require.NoError(t, err, "không kích hoạt hoàn vé ở request khi worker đã nhận việc")
}
