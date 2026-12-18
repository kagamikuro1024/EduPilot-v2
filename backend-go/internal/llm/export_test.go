package llm

import "context"

// SetStaticForTest khởi tạo Registry rỗng và đặt một tuyến (test).
func (r *Registry) SetStaticForTest(t Task, rt Route) {
	if r.cur.Load() == nil {
		r.cur.Store(&regState{routes: map[Task]Route{}})
	}
	r.SetRoute(t, rt)
}

// RerankPost gọi thẳng phần HTTP của RerankClient (bỏ qua cổng chặn) để test cách đọc trả lời.
func RerankPost(c *RerankClient, ctx context.Context, query string, docs []string) ([]float64, error) {
	return c.post(ctx, query, docs)
}
