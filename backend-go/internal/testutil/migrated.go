package testutil

import (
	"context"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/edupilot/backend-go/db"
)

// MigratedPostgresURL trả URL tới một database mới đã chạy `migrate up` (schema 00001 đầy đủ).
func MigratedPostgresURL(t testing.TB) string {
	t.Helper()
	url := PostgresURL(t)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := db.Migrate(ctx, url, "up", io.Discard); err != nil {
		t.Fatalf("migrate up: %v", err)
	}
	return url
}

// RuntimePool trả pool tới một database mới đã migrate, cấu hình ĐÚNG như runtime (`QueryExecModeExec` để chạy qua PgBouncer transaction mode):
// test dùng pool mặc định của pgx che mất lỗi mã hoá tham số (vd. `[]uuid.UUID` rỗng → "unable to encode … OID 0"; QC BUG-1 của US-P3-05).
func RuntimePool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	return RuntimePoolAt(t, MigratedPostgresURL(t))
}

var (
	templateMu sync.Mutex
	templateDB string
)

// ClonedRuntimePool tạo DB riêng từ bản đã migrate, chỉ dùng trong gói có TestMain gọi Main.
func ClonedRuntimePool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	name := newDatabaseFrom(t, migratedTemplate(t))
	t.Cleanup(func() { dropDatabase(name) })
	return RuntimePoolAt(t, pgDSN(pgHost, name))
}

func migratedTemplate(t testing.TB) string {
	t.Helper()
	templateMu.Lock()
	defer templateMu.Unlock()
	if templateDB == "" {
		// Migrate đóng kết nối trước khi trả về. Không mở pool trên DB mẫu.
		cfg, err := pgx.ParseConfig(SharedMigratedPostgresURL(t))
		if err != nil {
			t.Fatalf("parse template url: %v", err)
		}
		templateDB = cfg.Database
	}
	return templateDB
}

// RuntimePoolAt như RuntimePool nhưng cho URL đã có (test cần dùng chung một CSDL với router).
func RuntimePoolAt(t testing.TB, url string) *pgxpool.Pool {
	t.Helper()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatalf("parse url: %v", err)
	}
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatalf("pool: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// SharedMigratedPostgresURL: như MigratedPostgresURL nhưng dùng SharedPostgresURL (không xoá khi test đầu xong); gói PHẢI có TestMain gọi `testutil.Main(m)`.
func SharedMigratedPostgresURL(t testing.TB) string {
	t.Helper()
	url := SharedPostgresURL(t)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := db.Migrate(ctx, url, "up", io.Discard); err != nil {
		t.Fatalf("migrate up: %v", err)
	}
	return url
}
