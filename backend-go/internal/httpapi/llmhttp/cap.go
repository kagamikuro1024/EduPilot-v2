package llmhttp

import (
	"context"
	"errors"
	"net/http"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/llm"
)

// CapChecker là phần của *llm.Gateway để kiểm trần lời gọi trong ngày mà không tiêu lượt.
type CapChecker interface {
	CheckDailyCap(ctx context.Context) error
}

// GuardCap kiểm trước khi lưu hoặc trừ hạn mức riêng. Hết trần → 429 AI_DAILY_LIMIT; không đọc được bộ đếm → 503 tạm thời (không bao giờ báo «đã dừng hôm nay»).
// `client` là llm.Client của dịch vụ: không phải CapChecker (nil, bản giả) → không kiểm.
func GuardCap(ctx context.Context, client any, g llm.CallGroup) error {
	c, ok := client.(CapChecker)
	if !ok {
		return nil
	}
	err := c.CheckDailyCap(llm.WithCallGroup(ctx, g))
	if err == nil {
		return nil
	}
	if errors.Is(err, llm.ErrDailyCap) {
		if e, ok := FromLLM(err); ok {
			return e
		}
	}
	return apierr.New(http.StatusServiceUnavailable, apierr.Overloaded).WithRetryAfter(5)
}
