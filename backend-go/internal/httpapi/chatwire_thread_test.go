package httpapi

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/platform/config"
)

// SRS FEAT-thread-discussion 6.8: gateway nhận cả hai biến `@AI` (công tắc cho đăng / thử lại / ẩn nút, trần câu hỏi đếm trong DB). Mặc định tắt, trần 10.
func TestThreadServiceCarriesAskConfig(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		cfg     config.Config
		enabled bool
		perDay  int32
	}{
		{config.Config{ThreadAskAIEnabled: true, ThreadAskAIPerThreadDaily: 7}, true, 7},
		{config.Config{ThreadAskAIEnabled: true, ThreadAskAIPerThreadDaily: 0}, true, 0}, // 0 = không trần
		{config.Config{ThreadAskAIPerThreadDaily: 10}, false, 10},
	} {
		ts := threadService(Deps{Cfg: c.cfg, Jobs: &jobs.Service{}}, &aiStack{})
		require.NotNil(t, ts)
		require.Equal(t, c.enabled, ts.AskAIEnabled)
		require.Equal(t, c.perDay, ts.AskAIPerThreadDaily)
	}
}
