package httpapi

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// Khoá cache câu trả lời phân biệt cờ toàn bộ tài liệu và ngưỡng ký tự của nó: đổi một trong hai thì không phát lại câu cũ.
func TestFullCacheTagSeparatesModeAndLimit(t *testing.T) {
	require.Empty(t, fullCacheTag(false, 60000), "tắt cờ: khoá như cũ")
	require.Empty(t, fullCacheTag(false, 1000), "ngưỡng không có nghĩa khi tắt cờ")
	on := fullCacheTag(true, 60000)
	require.NotEmpty(t, on)
	require.NotEqual(t, on, fullCacheTag(true, 80000))
}
