package decision_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/decision"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/notify"
)

// TestDecisionQuotaAlert (US-TH-08 AC5, §2.4): 79 % im, 80 % WARN, 100 % OUT (đếm vượt trần vẫn in = trần); mỗi loại một lần mỗi ngày VN cho mỗi ADMIN, giảng viên không nhận;
// đã báo «hết» thì không báo «sắp hết» dù đổi trần; nhảy thẳng lên hết chỉ có «hết»; «429 kéo dài» ghi giờ Việt Nam; nguồn lỗi hoặc không có trần thì im mà không chặn cảnh báo FAIL_CLOSED.
func TestDecisionQuotaAlert(t *testing.T) {
	e := newEnv(t)
	ctx := t.Context()
	var a1, a2 uuid.UUID
	for i, id := range []*uuid.UUID{&a1, &a2} {
		require.NoError(t, e.pool.QueryRow(ctx, `insert into users (email, full_name, role, status, password_hash, email_verified_at) values ($1, 'Ad', 'ADMIN', 'ACTIVE', 'x', now()) returning id`, []string{"a1@x.vn", "a2@x.vn"}[i]).Scan(id))
	}
	q := llm.DecisionQuota{Day: "20261214", Limit: 3000}
	var qerr error
	a := &decision.Alerter{Pool: e.pool, Notify: notify.New(e.pool, nil, nil), Now: time.Now,
		Quota: func(context.Context, time.Time) (llm.DecisionQuota, error) { return q, qerr }}
	tick := func() int {
		t.Helper()
		n, err := a.Tick(ctx)
		require.NoError(t, err)
		return n
	}
	count := func(typ string) (n int) {
		t.Helper()
		require.NoError(t, e.pool.QueryRow(ctx, `select count(*) from notifications where type = $1`, typ).Scan(&n))
		return n
	}
	var title, body, link string

	q.Used = 2370 // 79 %
	require.Zero(t, tick())
	q.Used = 2400 // đúng 80 %
	require.Equal(t, 1, tick())
	require.Equal(t, 2, count(notify.TypeDecisionQuotaWarn), "mỗi ADMIN một chuông; giảng viên không nhận")
	require.NoError(t, e.pool.QueryRow(ctx, `select title, body, link from notifications where type = 'DECISION_QUOTA_WARN' and user_id = $1`, a1).Scan(&title, &body, &link))
	require.Equal(t, "Quyết định nhanh: đã dùng 80 % lượt hôm nay", title)
	require.Equal(t, "2.400 / 3.000 lượt.", body)
	require.Equal(t, "/observability", link)
	q.Used = 2700
	require.Zero(t, tick(), "chạy lại không thêm")

	q.Used = 3500 // bộ đếm vượt trần: hiện min(đếm, trần)
	require.Equal(t, 1, tick())
	require.NoError(t, e.pool.QueryRow(ctx, `select title, body from notifications where type = 'DECISION_QUOTA_OUT' and user_id = $1`, a1).Scan(&title, &body))
	require.Equal(t, "Quyết định nhanh: hết lượt hôm nay", title)
	require.Equal(t, "3.000 / 3.000 lượt.", body)
	require.Zero(t, tick())
	q.Limit, q.Used = 6000, 5000 // đổi trần giữa ngày, vẫn trên 80 %: đã «hết» thì không «sắp hết» lại
	require.Zero(t, tick())
	require.Equal(t, 2, count(notify.TypeDecisionQuotaWarn))
	require.Equal(t, 2, count(notify.TypeDecisionQuotaOut))

	q = llm.DecisionQuota{Day: "20261215", Limit: 3000, Used: 3000} // sang ngày, nhảy thẳng lên hết
	require.Equal(t, 1, tick())
	require.Equal(t, 2, count(notify.TypeDecisionQuotaWarn), "nhảy thẳng thì chỉ «hết»")
	require.Equal(t, 4, count(notify.TypeDecisionQuotaOut))

	q = llm.DecisionQuota{Day: "20261216", Limit: 3000, Used: 10, RateLimitedSince: time.Date(2026, 12, 16, 3, 20, 0, 0, time.UTC)} // 429 kéo dài
	require.Equal(t, 1, tick())
	require.NoError(t, e.pool.QueryRow(ctx, `select body from notifications where type = 'DECISION_QUOTA_OUT' and dedupe_key like 'dec:DECISION_QUOTA_OUT:20261216:%' and user_id = $1`, a1).Scan(&body))
	require.Equal(t, "Nhà cung cấp từ chối từ 10:20.", body)

	// Nguồn lỗi / không có trần: không tạo cảnh báo; cảnh báo FAIL_CLOSED vẫn chạy.
	for range 27 {
		_, err := e.pool.Exec(ctx, `insert into llm_audit (task, lane, provider, model, status, trace_id, latency_ms, cascade_gate, cascade_path) values ('DECIDE', 'INTERACTIVE', 'Quyết định', 'decision-fake', 'ok', 'x', 10, 'THREADS_PRECHECK', 'FAST')`)
		require.NoError(t, err)
	}
	for range 3 {
		_, err := e.pool.Exec(ctx, `insert into llm_audit (task, lane, provider, model, status, trace_id, latency_ms, cascade_gate, cascade_path) values ('DECIDE', 'INTERACTIVE', 'Quyết định', 'decision-fake', 'error', 'x', 10, 'THREADS_PRECHECK', 'FAIL_CLOSED')`)
		require.NoError(t, err)
	}
	q, qerr = llm.DecisionQuota{Day: "20261217", Limit: 3000, Used: 3000}, errors.New("redis down")
	n, err := a.Tick(ctx)
	require.Error(t, err)
	require.Equal(t, 1, n, "FAIL_CLOSED vẫn báo")
	require.Equal(t, 6, count(notify.TypeDecisionQuotaOut), "nguồn lỗi không sinh cảnh báo hạn mức")
	qerr, q = nil, llm.DecisionQuota{Day: "20261217", Used: 3000} // mô hình giả: Limit 0
	require.Zero(t, tick())
}

// TestDecisionFailClosedExcludesQuota: lượt hết lượt đã xác nhận (trần riêng, ngân sách, 429 kéo dài) không vào tử/mẫu của DECISION_FAIL_CLOSED; 429 lẻ vẫn tính.
func TestDecisionFailClosedExcludesQuota(t *testing.T) {
	e := newEnv(t)
	ctx := t.Context()
	_, err := e.pool.Exec(ctx, `insert into users (email, full_name, role, status, password_hash, email_verified_at) values ('ad@x.vn', 'Ad', 'ADMIN', 'ACTIVE', 'x', now())`)
	require.NoError(t, err)
	ins := func(path, kind string, n int) {
		for range n {
			_, err := e.pool.Exec(ctx, `insert into llm_audit (task, lane, provider, model, status, trace_id, latency_ms, cascade_gate, cascade_path, error_kind)
				values ('DECIDE', 'INTERACTIVE', 'Quyết định', 'decision-fake', 'ok', 'x', 10, 'THREADS_PRECHECK', $1, nullif($2, ''))`, path, kind)
			require.NoError(t, err)
		}
	}
	ins("FAST", "", 30)
	for _, k := range []string{"REAL_DAILY_CAP", "BUDGET", "RATE_LIMIT_SUSTAINED"} {
		ins("FAIL_CLOSED", k, 5)
	}
	a := &decision.Alerter{Pool: e.pool, Notify: notify.New(e.pool, nil, nil)}
	n, err := a.Tick(ctx)
	require.NoError(t, err)
	require.Zero(t, n, "15 lượt hết lượt không phải lỗi cổng")
	ins("FAIL_CLOSED", "RATE_LIMIT", 3) // 3 / 33 > 5 %
	n, err = a.Tick(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, n)
}

// TestSystemCapAlert (US-TH-09 AC13, §3.7): trần lời gọi toàn hệ thống: 79 % im, 80 % WARN, 100 % OUT (đếm vượt vẫn in = trần), mỗi mức một chuông mỗi ADMIN mỗi ngày VN,
// nhảy thẳng lên hết chỉ có «hết», sang ngày báo lại, nguồn lỗi hoặc trần tắt (Limit = 0) thì im; không khử trùng nhầm với cảnh báo hạn mức Jev (loại khác).
func TestSystemCapAlert(t *testing.T) {
	e := newEnv(t)
	ctx := t.Context()
	var a1, a2 uuid.UUID
	for i, id := range []*uuid.UUID{&a1, &a2} {
		require.NoError(t, e.pool.QueryRow(ctx, `insert into users (email, full_name, role, status, password_hash, email_verified_at) values ($1, 'Ad', 'ADMIN', 'ACTIVE', 'x', now()) returning id`, []string{"c1@x.vn", "c2@x.vn"}[i]).Scan(id))
	}
	u := llm.CapUsage{Day: "20261214", Limit: 1500}
	var uerr error
	dq := llm.DecisionQuota{Day: "20261214", Limit: 3000, Used: 3000} // Jev đã hết: không được che cảnh báo hệ thống
	a := &decision.Alerter{Pool: e.pool, Notify: notify.New(e.pool, nil, nil), Now: time.Now,
		Quota:     func(context.Context, time.Time) (llm.DecisionQuota, error) { return dq, nil },
		SystemCap: func(context.Context, time.Time) (llm.CapUsage, error) { return u, uerr }}
	tick := func() int {
		t.Helper()
		n, err := a.Tick(ctx)
		require.NoError(t, err)
		return n
	}
	count := func(typ string) (n int) {
		t.Helper()
		require.NoError(t, e.pool.QueryRow(ctx, `select count(*) from notifications where type = $1`, typ).Scan(&n))
		return n
	}
	require.Equal(t, 1, tick()) // chuông Jev của ngày
	var title, body, link string

	u.Used = 1185 // 79 %
	require.Zero(t, tick())
	u.Used = 1200 // đúng 80 %
	require.Equal(t, 1, tick())
	require.Equal(t, 2, count(notify.TypeLLMCapWarn), "mỗi ADMIN một chuông")
	require.NoError(t, e.pool.QueryRow(ctx, `select title, body, link from notifications where type = 'LLM_CAP_WARN' and user_id = $1`, a1).Scan(&title, &body, &link))
	require.Equal(t, "Trợ lý AI: đã dùng 80 % lượt hôm nay", title)
	require.Equal(t, "1.200 / 1.500 lượt.", body)
	require.Equal(t, "/observability", link)
	u.Used = 1400
	require.Zero(t, tick(), "chạy lại không thêm")

	u.Used = 1500
	require.Equal(t, 1, tick())
	require.NoError(t, e.pool.QueryRow(ctx, `select title, body from notifications where type = 'LLM_CAP_OUT' and user_id = $1`, a1).Scan(&title, &body))
	require.Equal(t, "Trợ lý AI: hết lượt hôm nay", title)
	require.Equal(t, "1.500 / 1.500 lượt.", body)
	require.Zero(t, tick())
	require.Equal(t, 2, count(notify.TypeLLMCapWarn))
	require.Equal(t, 2, count(notify.TypeLLMCapOut))

	u = llm.CapUsage{Day: "20261215", Limit: 1500, Used: 1500} // sang ngày, nhảy thẳng lên hết
	dq.Day = "20261215"
	require.Equal(t, 1+1, tick(), "chuông Jev của ngày mới và «hết» của hệ thống")
	require.Equal(t, 2, count(notify.TypeLLMCapWarn), "nhảy thẳng thì chỉ «hết»")
	require.Equal(t, 4, count(notify.TypeLLMCapOut))

	u, uerr = llm.CapUsage{Day: "20261216", Limit: 1500, Used: 1500}, errors.New("redis down")
	dq.Day = "20261216"
	n, err := a.Tick(ctx)
	require.Error(t, err)
	require.Equal(t, 1, n, "chuông Jev vẫn chạy khi nguồn hệ thống lỗi")
	require.Equal(t, 4, count(notify.TypeLLMCapOut), "nguồn lỗi không sinh cảnh báo")
	uerr, u = nil, llm.CapUsage{} // trần tắt
	require.Zero(t, tick())
}
