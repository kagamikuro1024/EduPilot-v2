package llm

import (
	"context"
	"sync/atomic"
)

type callsKey struct{}

// CountCalls gắn bộ đếm số request THẬT SỰ ra nhà cung cấp trong ctx này (hạn mức theo người: lượt không gọi lần nào thì hoàn lại).
func CountCalls(ctx context.Context) (context.Context, *atomic.Int64) {
	n := new(atomic.Int64)
	return context.WithValue(ctx, callsKey{}, n), n
}

// CountCall ghi một request ra nhà cung cấp vào bộ đếm của ctx (nếu có).
func CountCall(ctx context.Context) {
	if n, ok := ctx.Value(callsKey{}).(*atomic.Int64); ok {
		n.Add(1)
	}
}
