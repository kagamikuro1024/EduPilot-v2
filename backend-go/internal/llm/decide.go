package llm

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/llm/provider"
)

// Giới hạn của một lời gọi Decide (ta tự giới hạn; Google cho nhiều hơn).
const (
	maxQuestions        = 10
	maxOptions          = 20
	maxInstructionRunes = 1500 // chỉ thị có thể kèm tên môn và danh mục tài liệu
	maxOptionRunes      = 600
)

var idRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
var optionKeyRe = regexp.MustCompile(`^[A-Za-z0-9_ -]{1,128}$`)

// CapCounter đếm lời gọi decision THẬT theo ngày (khoá `ep:decision:real:<yyyymmdd UTC+7>`), dùng chung giữa các gateway qua Redis.
type CapCounter interface {
	Incr(ctx context.Context, key string, ttl time.Duration) (int64, error)
}

// memCounter là bộ đếm trong tiến trình (test, dev không Redis).
type memCounter struct {
	mu sync.Mutex
	n  map[string]int64
}

func (m *memCounter) Incr(_ context.Context, key string, _ time.Duration) (int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.n == nil {
		m.n = map[string]int64{}
	}
	m.n[key]++
	return m.n[key], nil
}

// inputCap là trần ký tự đầu vào theo cổng (SRS 4.3). INJECTION_FLAG giữ 8.000 ký tự đầu + 8.000 ký tự cuối.
func inputCap(g DecideGate) int {
	switch g {
	case GateThreads:
		return 4000
	case GateInjection:
		return 16000
	case GateRouting:
		return 2000
	}
	return 2000
}

// clip cắt s theo trần ký tự (rune); `headTail` giữ nửa đầu + nửa cuối.
func clip(s string, limit int, headTail bool) string {
	if utf8.RuneCountInString(s) <= limit {
		return s
	}
	r := []rune(s)
	if headTail {
		tail := limit - limit/2 - 1 // dấu nối "\n" nằm TRONG trần (≤ limit ký tự tổng)
		return string(r[:limit/2]) + "\n" + string(r[len(r)-tail:])
	}
	return string(r[:limit])
}

func validDecide(r DecideRequest) error {
	if !r.Gate.Valid() || strings.TrimSpace(r.Input) == "" || len(r.Questions) == 0 || len(r.Questions) > maxQuestions {
		return ErrBadRequest
	}
	seen := map[string]bool{}
	for _, q := range r.Questions {
		id := q.QuestionID()
		if !idRe.MatchString(id) || seen[id] {
			return ErrBadRequest
		}
		seen[id] = true
		switch v := q.(type) {
		case NoulQ:
			if strings.TrimSpace(v.Text) == "" || utf8.RuneCountInString(v.Text) > maxInstructionRunes {
				return ErrBadRequest
			}
		case ChoiceQ:
			if strings.TrimSpace(v.Text) == "" || utf8.RuneCountInString(v.Text) > maxInstructionRunes || len(v.Options) < 2 || len(v.Options) > maxOptions {
				return ErrBadRequest
			}
			keys := map[string]bool{}
			for _, o := range v.Options {
				if !optionKeyRe.MatchString(o.Key) || keys[o.Key] || utf8.RuneCountInString(o.Text) > maxOptionRunes {
					return ErrBadRequest
				}
				keys[o.Key] = true
			}
		default: // ScoreQ: khai báo cho đủ hợp đồng, 10.5 không dùng (D60 (5))
			return ErrBadRequest
		}
	}
	return nil
}

func decisionText(q Question) string {
	switch v := q.(type) {
	case NoulQ:
		return v.Text
	case ChoiceQ:
		return v.Text
	}
	return ""
}

func toOpts(model, input string, qs []Question, maskedInstructions []string) provider.DecideOpts {
	m := make(map[string]provider.DecideQuestion, len(qs))
	for i, q := range qs {
		text := decisionText(q)
		if len(maskedInstructions) != 0 {
			text = clip(maskedInstructions[i], maxInstructionRunes, false)
		}
		switch v := q.(type) {
		case NoulQ:
			m[v.ID] = provider.DecideQuestion{Type: provider.QuestionNoul, Instructions: text}
		case ChoiceQ:
			crit := make(map[string]string, len(v.Options))
			for _, o := range v.Options {
				crit[o.Key] = o.Text
			}
			m[v.ID] = provider.DecideQuestion{Type: provider.QuestionChoice, Instructions: text, Criteria: crit}
		}
	}
	return provider.DecideOpts{Model: model, Input: input, Questions: m}
}

// fromResult trả câu trả lời THEO THỨ TỰ câu hỏi, khớp bằng id (nhà cung cấp sắp khoá theo bảng chữ cái).
func fromResult(qs []Question, res provider.DecideResult) ([]Answer, error) {
	out := make([]Answer, 0, len(qs))
	for _, q := range qs {
		a, ok := res.Answers[q.QuestionID()]
		if !ok {
			return nil, &provider.Error{Kind: provider.KindBadResponse}
		}
		switch q.(type) {
		case NoulQ:
			out = append(out, NoulA{ID: q.QuestionID(), Noul: a.Noul, Confidence: a.Confidence})
		default:
			out = append(out, ChoiceA{ID: q.QuestionID(), Choice: a.Choice, Probabilities: a.Probabilities, Confidence: a.Confidence})
		}
	}
	return out, nil
}

// vnDay là ngày hiện tại theo UTC+7 (yyyymmdd): khoá của trần lời gọi thật.
func vnDay(now time.Time) string {
	return now.UTC().Add(7 * time.Hour).Format("20060102")
}

// pending là lời gọi decision đã xong nhưng CHƯA ghi llm_audit: Close gắn `cascade_path` rồi ghi MỘT dòng. Trễ của dòng là trễ của lời gọi decision.
type pending struct {
	g *Gateway
	c *call
}

// Close ghi dòng audit với đường đi ("" = không thuộc cascade). Gọi lần hai là no-op.
func (p *pending) Close(path Path) {
	if p == nil || p.c == nil {
		return
	}
	if path != "" && path != PathNotUsed {
		p.c.row.CascadePath = string(path)
	}
	p.g.o.Auditor.Record(p.c.row)
	p.c = nil
}

// Decide hỏi decision model: che PII → giấy phép Scheduler (task DECIDE, bucket riêng provider `decision`) → provider → llm_audit → cầu dao.
// Không thử lại. Lỗi nào cũng trả ngay để cascade chọn fallback. Gọi thẳng (không qua Cascade) thì dòng audit không có `cascade_path`.
func (g *Gateway) Decide(ctx context.Context, r DecideRequest) (DecideResponse, error) {
	resp, p, err := g.decide(ctx, r, 0)
	p.Close("")
	return resp, err
}

// decide là lõi của Decide; trả `pending` (luôn khác nil) để người gọi gắn đường đi. timeout = 0 → thời hạn mặc định (LLM_DECISION_TIMEOUT).
func (g *Gateway) decide(ctx context.Context, r DecideRequest, timeout time.Duration) (DecideResponse, *pending, error) {
	lane := r.Lane
	if lane != LaneBatch && lane != LaneNearRealtime {
		lane = LaneInteractive
	}
	if timeout <= 0 {
		timeout = g.o.DecisionTimeout
	}
	now := g.o.Now()
	id := IdentityFrom(ctx)
	tid := TraceID(ctx)
	if tid == "" {
		tid = "0"
	}
	c := &call{g: g, task: TaskDecide, start: now, lane: lane, maxRet: 0, noWait: lane == LaneInteractive}
	c.row = AuditRow{Task: string(TaskDecide), Lane: lane.String(), UserID: id.UserID, CourseID: id.CourseID, TraceID: tid, At: now, CascadeGate: string(r.Gate)}
	p := &pending{g: g, c: c}
	fail := func(err error, kind string) (DecideResponse, *pending, error) {
		c.ctx = ctx
		c.row.ErrorKind = kind
		c.seal(nil, err)
		return DecideResponse{}, p, err
	}
	if err := validDecide(r); err != nil {
		return fail(err, string(provider.KindBadRequest))
	}
	target, ok := g.o.Registry.DecideTarget()
	if !ok {
		return fail(ErrNotConfigured, "")
	}
	d, ok := target.P.(provider.Decider)
	if !ok {
		return fail(ErrBadRequest, string(provider.KindBadRequest))
	}
	c.route = Route{Targets: []Target{target}}
	if g.gate.BudgetState(ctx, id.CourseID) == BudgetExhausted { // hết ngân sách: không đổi sang mô hình chat (Decide không sinh chữ) → fallback
		return fail(&ErrUnavailable{Reason: ReasonBudgetExhausted}, "BUDGET")
	}
	real := target.Model != FakeDecisionModel
	rdb := g.o.DecisionRedis
	if real && rdb == nil { // giữ đường chạy không Redis (dev); runtime gateway/worker có Redis dùng begin nguyên tử bên dưới.
		n, err := g.o.RealCounter.Incr(ctx, decisionCountKey(now), 36*time.Hour)
		if err == nil && n > g.decisionLimit(target) {
			return fail(&ErrUnavailable{Reason: ReasonBudgetExhausted}, "REAL_DAILY_CAP")
		}
	}
	callCtx, cancel := context.WithTimeout(ctx, timeout) // không vượt phần hạn còn lại của request gốc
	c.ctx, c.cancel = callCtx, cancel
	texts := []string{r.Input}
	history := r.Gate == GateRouting && r.Previous != ""
	if history {
		texts = append(texts, r.Previous)
	}
	if r.Gate == GateRouting { // tên môn, tài liệu và chương trong chỉ thị cũng có thể chứa dữ liệu nhận diện
		for _, q := range r.Questions {
			texts = append(texts, decisionText(q))
		}
	}
	in, _, err := g.maskTexts(c, texts)
	if err != nil {
		c.seal(nil, err)
		return DecideResponse{}, p, err
	}
	current, instructions := in[0], in[1:]
	if history {
		prev := in[1]
		instructions = in[2:]
		if r.PreviousPersonal {
			prev = strings.Map(func(c rune) rune {
				if unicode.IsDigit(c) {
					return -1
				}
				return c
			}, prev)
		}
		if prev = strings.TrimSpace(prev); prev != "" {
			current = "Câu trước: " + clip(prev, 450, false) + "\n" + clip(current, 1509, false)
		}
	}
	input := clip(current, inputCap(r.Gate), r.Gate == GateInjection)
	type decVal struct {
		res provider.DecideResult
	}
	finish := func(string) {}
	if real && rdb != nil {
		ticket := uuid.NewString()
		deadline, _ := callCtx.Deadline()
		keys := []string{decisionRateKey(target), decisionPendingKey(target)}
		var began bool
		c.beforeSend = func(ctx context.Context) error {
			if err := ctx.Err(); err != nil {
				return c.ctxErr(err)
			}
			now := g.o.Now()
			n, err := rdb.Eval(ctx, beginDecision, []string{keys[0], keys[1], decisionCountKey(now), decisionIssuedKey(target)},
				ticket, now.UnixMilli(), deadline.UnixMilli(), g.decisionLimit(target)).Int()
			if err != nil || n < 0 {
				c.row.ErrorKind = "DECISION_BEGIN_UNCONFIRMED"
				return ErrAllProvidersFailed
			}
			if n == 0 {
				c.row.ErrorKind = "REAL_DAILY_CAP"
				return &ErrUnavailable{Reason: ReasonBudgetExhausted}
			}
			began = true
			if err := ctx.Err(); err != nil {
				return c.ctxErr(err)
			}
			return nil
		}
		finish = func(outcome string) {
			if !began {
				return
			}
			if n, err := rdb.Eval(callCtx, finishDecision, keys, ticket, g.o.Now().UnixMilli(), outcome, decisionQuotaGap.Milliseconds(), deadline.UnixMilli()).Int(); err == nil && n == 1 {
				c.row.ErrorKind = decisionRateLimitSustained
			}
		}
	}
	var hit429 bool
	ch, err := runChain(c,
		func(Target) int { return (len(input)+3)/4 + 64*len(r.Questions) },
		func(ctx context.Context, t Target) (decVal, int, error) {
			res, err := d.Decide(ctx, toOpts(t.Model, input, r.Questions, instructions))
			var pe *provider.Error
			hit429 = errors.As(err, &pe) && pe.Kind == provider.KindRateLimit && pe.Status == 429
			return decVal{res}, res.TokensIn, err
		})
	if err != nil {
		if hit429 {
			finish("429")
		} else {
			finish("error")
		}
		c.seal(nil, err)
		return DecideResponse{}, p, err
	}
	answers, aerr := fromResult(r.Questions, ch.val.res)
	if aerr != nil { // thiếu câu trả lời: coi như lỗi của nhà cung cấp
		c.row.ErrorKind = string(provider.KindBadResponse)
		ch.permit.Done(-1)
		finish("error")
		c.seal(nil, aerr)
		return DecideResponse{}, p, aerr
	}
	finish("success")
	base := c.response(ch.target, ch.idx, "", ch.val.res.TokensIn, 0, ch.permit) // chi phí chỉ tính token vào; price_out của decision là 0
	c.seal(&base, nil)
	return DecideResponse{Answers: answers, Usage: Usage{TokensIn: ch.val.res.TokensIn}, Provider: base.Provider, Model: base.Model, CostEst: base.CostEst}, p, nil
}
