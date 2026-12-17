package contract

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/httpapi"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm/llmrt"
	"github.com/edupilot/backend-go/internal/platform/blob"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/platform/config"
	appdb "github.com/edupilot/backend-go/internal/platform/db"
	applog "github.com/edupilot/backend-go/internal/platform/log"
	appotel "github.com/edupilot/backend-go/internal/platform/otel"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/testutil"
)

const rigSecret = "contract-test-secret-0123456789abcdef-dev"

// rig là gateway thật (router đầy đủ) trên Postgres đã migrate + Redis thật, dùng chung cho cả gói test.
type rig struct {
	deps   httpapi.Deps
	handle http.Handler
	srv    *httptest.Server
	cfg    config.Config
}

var (
	rigOnce sync.Once
	rigVal  *rig
	rigErr  error
)

// rigLog đưa nhật ký của gateway thử vào t.Log của test ĐANG chạy (có trace_id khi một ca đỏ); ngoài test nào thì bỏ.
var rigT atomic.Pointer[testing.T]

type rigLog struct{}

func (rigLog) Write(p []byte) (n int, err error) {
	defer func() { _ = recover() }() // goroutine nền ghi sau khi test kết thúc: t.Log panic
	if t := rigT.Load(); t != nil {
		t.Log(strings.TrimRight(string(p), "\n"))
	}
	return len(p), nil
}

func getRig(t *testing.T) *rig {
	t.Helper()
	testutil.RequireContainers(t)
	rigT.Store(t)
	t.Cleanup(func() { rigT.CompareAndSwap(t, nil) })
	rigOnce.Do(func() { rigVal, rigErr = buildRig(t) })
	if rigErr != nil {
		t.Fatalf("dựng gateway thử: %v", rigErr)
	}
	return rigVal
}

func buildRig(t *testing.T) (*rig, error) {
	env := map[string]string{
		"DATABASE_URL":            testutil.SharedMigratedPostgresURL(t),
		"REDIS_URL":               strings.TrimSuffix(testutil.RedisURL(t), "/0") + "/15", // cô lập trần AI toàn ngày khỏi các gói chạy song song
		"JWT_SECRET_KEY":          rigSecret,
		"BLOB_ENDPOINT":           "127.0.0.1:9",
		"BLOB_BUCKET":             "contract",
		"BLOB_ACCESS_KEY":         "contract-dev",
		"BLOB_SECRET_KEY":         "contract-dev-secret",
		"APP_ENCRYPTION_KEY":      "ZWR1cGlsb3QtZGV2LWVuY3J5cHRpb24ta2V5LTMyYnk=",
		"TEAMS_ENABLED":           "true",                    // mặc định là false (proposals #14); scenario đồng bộ Teams cần bật
		"GRAPH_BASE_URL":          "http://127.0.0.1:9/v1.0", // không bao giờ gọi Graph thật từ kiểm thử (mặc định là Graph thật; REQUEST_TIMEOUT 1 s sẽ làm `teams/test` hết hạn → 500)
		"GRAPH_AUTH_URL":          "http://127.0.0.1:9",
		"APP_ENV":                 "test",
		"REQUEST_TIMEOUT":         "1s",
		"MAX_BODY_BYTES":          "4096",
		"EXAM_TESTZIP_MAX_BYTES":  "65536", // US-PE-03: zip lớn hơn 64 KiB → 413 (kịch bản hợp đồng không phải gửi 10 MiB)
		"RATE_LIMIT_IP_PER_MIN":   "1000000",
		"RATE_LIMIT_USER_PER_MIN": "1000000",
		"SSE_MAX_PER_USER":        "2",
		"SSE_HEARTBEAT":           "1s",
		"SSE_MAX_DURATION":        "30s",
		"INSTANCE_ID":             "contract-gw",
		"DB_MAX_CONNS":            "8",
		"LOG_LEVEL":               "error",
		"LLM_PROVIDER":            "fake",
		"LLM_DAILY_CALLS_MAX":     "1000000", // trần hệ thống bật nhưng không bao giờ tự chạm; kịch bản rubric/suggest 429 AI_DAILY_LIMIT đẩy bộ đếm Redis lên trần rồi trả về
		"LLM_DEFAULT_RPM":         "6000",    // mặc định 60 rpm → bucket 6 lượt, hồi 1 lượt/giây: lượt thứ 7 của một chuỗi gọi LLM chờ ~1 s = REQUEST_TIMEOUT của rig → 503/504 ngẫu nhiên (BUG-S7-03)
		"PRIVACY_MASK_TIMEOUT_MS": "1000",    // máy bận (nhiều gói song song, -race) không được làm hụt hạn 50 ms của sản xuất; hạn 50 ms có test riêng
		"BCRYPT_COST":             "4",       // REQUEST_TIMEOUT=1s: bcrypt cost 12 dưới -race vượt hạn
	}
	cfg, err := config.Load(func(k string) string { return env[k] }, config.Gateway)
	if err != nil {
		return nil, err
	}
	ctx := context.Background()
	if _, err := appotel.Setup(ctx, cfg); err != nil {
		return nil, err
	}
	log := applog.NewTo(rigLog{}, cfg, "gateway")
	pool, err := appdb.NewPool(ctx, cfg, log)
	if err != nil {
		return nil, err
	}
	rdb, err := appredis.New(ctx, cfg.RedisURL)
	if err != nil {
		return nil, err
	}
	rt, err := llmrt.New(ctx, cfg, pool, rdb.Client, log)
	if err != nil {
		return nil, err
	}
	// Kho đối tượng thật (MinIO dùng chung) cho tải tài liệu lên bằng URL ký sẵn (US-P8-01).
	store, err := blob.New(ctx, blob.Config{Endpoint: testutil.MinIOEndpoint(t), Bucket: "contract", AccessKey: testutil.MinIOAccessKey, SecretKey: testutil.MinIOSecretKey, EnsureBucket: true})
	if err != nil {
		return nil, err
	}
	deps := httpapi.Deps{Cfg: cfg, Log: log, DB: pool, Redis: rdb, Clock: clock.Real{}, State: httpapi.NewState(), Jobs: jobs.NewService(pool), LLM: rt, Blob: store}
	h := httpapi.NewRouter(deps)
	return &rig{deps: deps, handle: h, srv: httptest.NewServer(h), cfg: cfg}, nil
}

// token ký JWT cho một người; sub rỗng → ngẫu nhiên do caller cấp.
func (r *rig) token(t *testing.T, sub string, role auth.Role) string {
	t.Helper()
	tok, err := auth.NewIssuer(rigSecret, time.Hour, clock.Real{}).Issue(sub, role, "")
	if err != nil {
		t.Fatalf("ký token: %v", err)
	}
	return tok
}
