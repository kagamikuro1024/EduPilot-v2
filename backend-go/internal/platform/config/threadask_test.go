package config_test

import (
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/platform/config"
)

// SRS FEAT-thread-discussion §6.8: THREAD_ASK_AI_ENABLED mặc định tắt; THREAD_ASK_AI_PER_THREAD_DAILY mặc định 10, 0 = không trần.
// THREAD_ANSWER_QUEUE (§5.14 bước 2): nguồn phát `thread.answer` mới; mặc định hàng riêng, `ingest` khi lùi.
func TestThreadAskConfig(t *testing.T) {
	t.Parallel()
	with := func(k, v string) map[string]string {
		env := full()
		env[k] = v
		return env
	}
	for _, role := range []config.Role{config.Gateway, config.Worker} {
		c, err := config.Load(getenv(full()), role)
		require.NoError(t, err)
		require.False(t, c.ThreadAskAIEnabled, "mặc định tắt")
		require.Equal(t, 10, c.ThreadAskAIPerThreadDaily)
		require.Equal(t, "thread_ai", c.ThreadAnswerQueue)

		c, err = config.Load(getenv(with("THREAD_ASK_AI_ENABLED", "true")), role)
		require.NoError(t, err)
		require.True(t, c.ThreadAskAIEnabled)
		c, err = config.Load(getenv(with("THREAD_ASK_AI_ENABLED", "false")), role)
		require.NoError(t, err)
		require.False(t, c.ThreadAskAIEnabled)

		for val, want := range map[string]int{"0": 0, "1": 1, "10": 10, "25": 25} {
			c, err = config.Load(getenv(with("THREAD_ASK_AI_PER_THREAD_DAILY", val)), role)
			require.NoError(t, err, val)
			require.Equal(t, want, c.ThreadAskAIPerThreadDaily, val)
		}
		c, err = config.Load(getenv(with("THREAD_ANSWER_QUEUE", "ingest")), role)
		require.NoError(t, err)
		require.Equal(t, "ingest", c.ThreadAnswerQueue)

		for name, bads := range map[string][]string{
			"THREAD_ASK_AI_ENABLED":          {"maybe", "2"},
			"THREAD_ASK_AI_PER_THREAD_DAILY": {"abc", "-1", "1.5", "100001"},
			"THREAD_ANSWER_QUEUE":            {"ep:thread_ai", "both", "INGEST"},
		} {
			for _, v := range bads {
				_, err = config.Load(getenv(with(name, v)), role)
				require.ErrorContains(t, err, name, "%s=%s", name, v)
			}
		}
	}
}

// Biến mới phải tới đúng tiến trình (compose) và có mặt ở .env.example: gateway từ chối `ask_ai` / thử lại và đếm trần câu hỏi; worker chạy việc, đọc cả hai trần và chọn hàng.
func TestComposeThreadAskEnvReaches(t *testing.T) {
	t.Parallel()
	raw, err := os.ReadFile("../../../../docker-compose.local.yml")
	require.NoError(t, err)
	svc := regexp.MustCompile(`(?m)^  ([a-z0-9_-]+):\s*$`)
	idx := svc.FindAllStringSubmatchIndex(string(raw), -1)
	block := map[string]string{}
	for i, m := range idx {
		end := len(raw)
		if i+1 < len(idx) {
			end = idx[i+1][0]
		}
		block[string(raw[m[2]:m[3]])] = string(raw[m[0]:end])
	}
	// Biến nằm ở service HOẶC ở khối x-app-env mà service hợp nhất bằng `<<: *app-env`.
	anchor := regexp.MustCompile(`(?s)x-app-env: &app-env\n(.*?)\n\S`).FindStringSubmatch(string(raw))
	require.Len(t, anchor, 2, "không thấy khối x-app-env")
	reaches := func(service, name string) bool {
		b := block[service]
		return strings.Contains(b, "      "+name+":") || strings.Contains(b, "<<: *app-env") && strings.Contains(anchor[1], "  "+name+":")
	}
	for _, name := range []string{"THREAD_ASK_AI_ENABLED", "THREAD_ASK_AI_PER_THREAD_DAILY"} {
		for _, s := range []string{"gateway", "worker"} {
			require.True(t, reaches(s, name), "service %s không nhận %s", s, name)
		}
	}
	require.True(t, reaches("worker", "THREAD_ANSWER_QUEUE"), "worker không nhận THREAD_ANSWER_QUEUE")

	env, err := os.ReadFile("../../../../.env.example")
	require.NoError(t, err)
	for _, name := range []string{"THREAD_ASK_AI_ENABLED", "THREAD_ASK_AI_PER_THREAD_DAILY", "THREAD_ANSWER_QUEUE"} {
		require.Regexp(t, `(?m)^#?\s*`+name+`=`, string(env), ".env.example thiếu %s", name)
	}
}
