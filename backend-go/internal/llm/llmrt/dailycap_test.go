package llmrt

import (
	"testing"

	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/config"
)

// AC11: MAX=0 tắt cả ba dù hai biến phụ dương: gateway không nhận trần và không có kho đếm Redis cho trần (0 lần gọi Redis).
func TestDailyCapOffNoRedis(t *testing.T) {
	t.Parallel()
	rdb := goredis.NewClient(&goredis.Options{Addr: "127.0.0.1:1"})
	t.Cleanup(func() { _ = rdb.Close() })
	l, cc := capFrom(config.Config{LLMDailyCallsMax: 0, LLMDailyCallsStudentMax: 1200, LLMDailyCallsStaffReserve: 150}, rdb)
	require.Equal(t, llm.CapLimits{}, l)
	require.Nil(t, cc)

	l, cc = capFrom(config.Config{LLMDailyCallsMax: 1500, LLMDailyCallsStudentMax: 1200, LLMDailyCallsStaffReserve: 150}, rdb)
	require.Equal(t, llm.CapLimits{Max: 1500, StudentMax: 1200, StaffReserve: 150}, l)
	require.NotNil(t, cc, "gateway và worker cùng dùng kho Redis")
}
