package decision

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/notify"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/store"
)

// Ngưỡng cố định (US-DM-07 AC4): ≥ 20 lời gọi của một cổng trong 1 giờ và FAIL_CLOSED > 5 %.
const (
	alertWindow      = time.Hour
	alertMinCalls    = 20
	alertFailClosed  = 0.05
	alertLink        = "/observability"
	defaultAlertEach = 5 * time.Minute
	defaultDedupe    = 6 * time.Hour
	quotaWarnPct     = 80 // US-TH-08 §2.4: «sắp hết» khi dùng ≥ 80 % trần riêng
)

// ictZone: giờ Việt Nam (không có giờ mùa hè) cho chữ «từ 10:20» trong thông báo.
var ictZone = time.FixedZone("ICT", 7*3600) //nolint:gochecknoglobals // hằng

// Alerter tính cảnh báo `DECISION_FAIL_CLOSED` và `DECISION_QUOTA_WARN/OUT` (US-TH-08 §2.4) cho mọi ADMIN (chạy ở worker, một bản nhờ khoá leader Redis). Idempotent: chạy lại trong khoảng khử trùng không thêm thông báo.
// Hàng provider «Tạm dừng» (AC5) KHÔNG đi qua đây: nó tính lúc đọc (Service.provider), không thông báo riêng.
type Alerter struct {
	Pool   *pgxpool.Pool
	Notify *notify.Service
	Redis  *appredis.Client
	Name   string        // tên tiến trình giữ khoá leader
	Every  time.Duration // chu kỳ (mặc định 5 phút)
	Dedupe time.Duration // khử trùng theo cổng (mặc định 6 giờ)
	Log    *slog.Logger
	Now    func() time.Time
	// Quota đọc trần riêng của decision (llm.Gateway.DecisionQuota). nil, hoặc Limit = 0 (mô hình giả / không đọc được) → không báo hạn mức.
	Quota func(ctx context.Context, now time.Time) (llm.DecisionQuota, error)
	// SystemCap đọc trần lời gọi toàn hệ thống (llm.Gateway.DailyCapUsage, US-TH-09 AC13). nil, hoặc Limit = 0 (trần tắt) → không báo.
	SystemCap func(ctx context.Context, now time.Time) (llm.CapUsage, error)
}

func (a *Alerter) now() time.Time {
	if a.Now != nil {
		return a.Now()
	}
	return time.Now()
}

// Tick tính một lần; trả số cảnh báo vừa phát (cổng + hạn mức). Hai nguồn độc lập: nguồn này lỗi không chặn nguồn kia.
func (a *Alerter) Tick(ctx context.Context) (int, error) {
	now := a.now()
	q := store.New(a.Pool)
	sent, err := a.failClosed(ctx, q, now)
	n, qerr := a.quota(ctx, q, now)
	m, cerr := a.systemCap(ctx, q, now)
	return sent + n + m, errors.Join(err, qerr, cerr)
}

// failClosed: ≥ 20 lời gọi và FAIL_CLOSED > 5 % trong 1 giờ, KHÔNG tính lượt hết lượt đã xác nhận (QUOTA).
func (a *Alerter) failClosed(ctx context.Context, q *store.Queries, now time.Time) (int, error) {
	rows, err := q.DecisionFailClosedRate(ctx, now.Add(-alertWindow))
	if err != nil {
		return 0, fmt.Errorf("decision: cửa sổ cảnh báo: %w", err)
	}
	dedupe := a.Dedupe
	if dedupe <= 0 {
		dedupe = defaultDedupe
	}
	sent := 0
	for _, r := range rows {
		if r.Calls < alertMinCalls || float64(r.FailClosed) <= alertFailClosed*float64(r.Calls) {
			continue
		}
		prefix := "dec:" + notify.TypeDecisionFailClosed + ":" + r.Gate
		recent, err := q.DecisionAlertRecent(ctx, store.DecisionAlertRecentParams{Type: notify.TypeDecisionFailClosed, Prefix: prefix, CreatedAt: now.Add(-dedupe)})
		if err != nil {
			return sent, fmt.Errorf("decision: kiểm trùng cảnh báo: %w", err)
		}
		if recent {
			continue
		}
		admins, err := q.DecisionActiveAdmins(ctx)
		if err != nil {
			return sent, fmt.Errorf("decision: danh sách ADMIN: %w", err)
		}
		body := fmt.Sprintf("%.0f%% lời gọi bị chặn an toàn trong 1 giờ qua (%d / %d).", 100*float64(r.FailClosed)/float64(r.Calls), r.FailClosed, r.Calls)
		link := alertLink
		n, err := a.Notify.SendMany(ctx, admins, notify.Spec{Type: notify.TypeDecisionFailClosed, Title: "Quyết định nhanh: " + GateLabel(r.Gate) + " đang chặn nhiều", Body: &body, Link: &link,
			DedupeKey: fmt.Sprintf("%s:%d", prefix, now.Unix())})
		if err != nil {
			return sent, fmt.Errorf("decision: gửi cảnh báo: %w", err)
		}
		if n > 0 {
			sent++
		}
	}
	return sent, nil
}

// quota báo 80 % / hết trần riêng: mỗi loại tối đa một lần mỗi ngày VN (khoá `dec:<loại>:<yyyymmdd>`); đã báo «hết» thì không báo «sắp hết» nữa dù hôm đó hồi phục hay đổi trần.
func (a *Alerter) quota(ctx context.Context, q *store.Queries, now time.Time) (int, error) {
	if a.Quota == nil {
		return 0, nil
	}
	dq, err := a.Quota(ctx, now)
	if err != nil {
		return 0, fmt.Errorf("decision: đọc hạn mức: %w", err) // không suy ra cảnh báo từ nguồn lỗi
	}
	if dq.Limit <= 0 || dq.Day == "" {
		return 0, nil
	}
	c := quotaAlert{day: dq.Day, used: dq.Used, limit: dq.Limit, label: "Quyết định nhanh", warn: notify.TypeDecisionQuotaWarn, out: notify.TypeDecisionQuotaOut}
	if !dq.RateLimitedSince.IsZero() {
		c.outBody = "Nhà cung cấp từ chối từ " + dq.RateLimitedSince.In(ictZone).Format("15:04") + "."
	}
	return a.sendQuota(ctx, q, now, c)
}

// systemCap báo 80 % / hết trần lời gọi toàn hệ thống; cùng cơ chế với quota nhưng loại và khoá khử trùng riêng, nên không lẫn với cảnh báo hạn mức Jev.
func (a *Alerter) systemCap(ctx context.Context, q *store.Queries, now time.Time) (int, error) {
	if a.SystemCap == nil {
		return 0, nil
	}
	u, err := a.SystemCap(ctx, now)
	if err != nil {
		return 0, fmt.Errorf("decision: đọc trần lời gọi hệ thống: %w", err)
	}
	return a.sendQuota(ctx, q, now, quotaAlert{day: u.Day, used: u.Used, limit: u.Limit, label: "Trợ lý AI", warn: notify.TypeLLMCapWarn, out: notify.TypeLLMCapOut})
}

// quotaAlert mô tả một bộ đếm có trần để báo ADMIN. outBody ≠ "" = hết vì lý do khác bộ đếm (429 kéo dài của Jev).
type quotaAlert struct {
	day         string
	used, limit int64
	label       string
	warn, out   string
	outBody     string
}

func (a *Alerter) sendQuota(ctx context.Context, q *store.Queries, now time.Time, c quotaAlert) (int, error) {
	if c.limit <= 0 || c.day == "" {
		return 0, nil
	}
	used := max(min(c.used, c.limit), 0) // bộ đếm vẫn tăng sau khi hết
	var typ, title, body string
	counts := fmt.Sprintf("%s / %s lượt.", groupDots(used), groupDots(c.limit))
	switch {
	case used >= c.limit:
		typ, title, body = c.out, c.label+": hết lượt hôm nay", counts
	case c.outBody != "":
		typ, title, body = c.out, c.label+": hết lượt hôm nay", c.outBody
	case used*100 >= c.limit*quotaWarnPct:
		typ, title, body = c.warn, fmt.Sprintf("%s: đã dùng %d %% lượt hôm nay", c.label, quotaWarnPct), counts
	default:
		return 0, nil
	}
	since := now.Add(-48 * time.Hour)
	for _, t := range []string{typ, c.out} { // đã báo loại này, hoặc (với «sắp hết») đã báo «hết» trong ngày
		done, err := q.DecisionAlertRecent(ctx, store.DecisionAlertRecentParams{Type: t, Prefix: "dec:" + t + ":" + c.day, CreatedAt: since})
		if err != nil {
			return 0, fmt.Errorf("decision: kiểm trùng cảnh báo hạn mức: %w", err)
		}
		if done {
			return 0, nil
		}
	}
	admins, err := q.DecisionActiveAdmins(ctx)
	if err != nil {
		return 0, fmt.Errorf("decision: danh sách ADMIN: %w", err)
	}
	link := alertLink
	n, err := a.Notify.SendMany(ctx, admins, notify.Spec{Type: typ, Title: title, Body: &body, Link: &link, DedupeKey: "dec:" + typ + ":" + c.day})
	if err != nil {
		return 0, fmt.Errorf("decision: gửi cảnh báo hạn mức: %w", err)
	}
	if n > 0 {
		return 1, nil
	}
	return 0, nil
}

// groupDots: 2410 → «2.410» (cách viết số của tiếng Việt).
func groupDots(n int64) string {
	s := fmt.Sprint(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return s
}

// GateLabel là tên cổng bằng chữ cho người dùng (SRS FEAT-decision-model 7.1).
func GateLabel(gate string) string {
	switch gate {
	case "THREADS_PRECHECK":
		return "Kiểm duyệt Hỏi đáp công khai"
	case "INJECTION_FLAG":
		return "Cờ chèn lệnh khi chấm"
	case "CHAT_ROUTING":
		return "Định tuyến câu hỏi chat"
	}
	return gate
}

// Run chạy tới khi ctx huỷ.
func (a *Alerter) Run(ctx context.Context) error {
	every := a.Every
	if every <= 0 {
		every = defaultAlertEach
	}
	tk := time.NewTicker(every)
	defer tk.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-tk.C:
			if a.Redis != nil && !a.Redis.Leader(ctx, "ep:leader:decision.alert", a.Name, 2*every) {
				continue
			}
			n, err := a.Tick(ctx)
			switch {
			case err != nil && a.Log != nil:
				a.Log.ErrorContext(ctx, "decision.alert lỗi", "error", err.Error())
			case n > 0 && a.Log != nil:
				a.Log.InfoContext(ctx, "decision.alert", "n", n)
			}
		}
	}
}
