package config_test

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/platform/config"
)

func capEnv(max, student, reserve string) map[string]string {
	env := full()
	for k, v := range map[string]string{"LLM_DAILY_CALLS_MAX": max, "LLM_DAILY_CALLS_STUDENT_MAX": student, "LLM_DAILY_CALLS_STAFF_RESERVE": reserve} {
		if v != "" {
			env[k] = v
		}
	}
	return env
}

// SRS đợt 0 §3.3 / S18: MAX=0 tắt cả ba dù hai biến phụ còn dương; chỉ khi MAX>0 mới so biến phụ với MAX; sai định dạng hoặc âm luôn báo lỗi.
func TestDailyCapConfig(t *testing.T) {
	t.Parallel()
	for _, role := range []config.Role{config.Gateway, config.Worker} {
		c, err := config.Load(getenv(full()), role)
		require.NoError(t, err)
		require.Zero(t, c.LLMDailyCallsMax+c.LLMDailyCallsStudentMax+c.LLMDailyCallsStaffReserve, "mặc định tắt")

		c, err = config.Load(getenv(capEnv("0", "1200", "150")), role)
		require.NoError(t, err, "MAX=0, biến phụ dương: khởi động được")
		require.Equal(t, [3]int{0, 1200, 150}, [3]int{c.LLMDailyCallsMax, c.LLMDailyCallsStudentMax, c.LLMDailyCallsStaffReserve})

		c, err = config.Load(getenv(capEnv("1500", "1200", "150")), role)
		require.NoError(t, err)
		require.Equal(t, [3]int{1500, 1200, 150}, [3]int{c.LLMDailyCallsMax, c.LLMDailyCallsStudentMax, c.LLMDailyCallsStaffReserve})

		for _, ok := range [][3]string{{"1500", "1500", "1500"}, {"1500", "", "0"}} {
			_, err = config.Load(getenv(capEnv(ok[0], ok[1], ok[2])), role)
			require.NoError(t, err, "biến phụ bằng MAX hợp lệ: %v", ok)
		}
		for _, bad := range []struct {
			env  map[string]string
			name string
		}{
			{capEnv("1500", "1501", "150"), "LLM_DAILY_CALLS_STUDENT_MAX"},
			{capEnv("1500", "1200", "1501"), "LLM_DAILY_CALLS_STAFF_RESERVE"},
		} {
			_, err = config.Load(getenv(bad.env), role)
			require.ErrorContains(t, err, bad.name)
		}
		for _, name := range []string{"LLM_DAILY_CALLS_MAX", "LLM_DAILY_CALLS_STUDENT_MAX", "LLM_DAILY_CALLS_STAFF_RESERVE"} {
			for _, val := range []string{"abc", "-1"} {
				for _, max := range []string{"0", "1500"} {
					env := capEnv(max, "", "")
					env[name] = val
					_, err = config.Load(getenv(env), role)
					require.ErrorContains(t, err, name, "%s=%s khi MAX=%s", name, val, max)
				}
			}
		}
	}
}
