package grading

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"path"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shopspring/decimal"
	norm_ "golang.org/x/text/unicode/norm"

	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/store"
)

// Mã lỗi của kết quả `FAILED` (SRS 4.6.10).
const (
	ErrExtractFailed      = "EXTRACT_FAILED"
	ErrTextTooLong        = "TEXT_TOO_LONG"
	ErrLLMUnavailable     = "LLM_UNAVAILABLE"
	ErrLLMBudgetExhausted = "LLM_BUDGET_EXHAUSTED"
	ErrInternal           = "INTERNAL"
)

// EmptyFeedback là nhận xét cố định của bài rỗng (n = 0, không do AI). Bài có chữ nhưng dưới ngưỡng dùng ShortFeedback (P-11-17).
const EmptyFeedback = "Bài nộp không có nội dung để chấm."

// ShortFeedback là nhận xét cố định của bài quá ngắn (0 < n < GRADING_MIN_CHARS, không do AI); `min` lấy từ cấu hình, không viết cứng.
func ShortFeedback(min int) string {
	return fmt.Sprintf("Bài nộp quá ngắn để chấm (dưới %d ký tự); giảng viên chấm tay.", min)
}

// EssayConfig là các hằng của Grading Engine (SRS 4.1).
type EssayConfig struct {
	MinChars, MaxChars, EchoWords int
	LowConfidence, Disagree       decimal.Decimal
	ExtractTimeout                time.Duration
	AttemptTimeout                time.Duration
	GuidanceEnabled               bool // GUIDANCE_ENABLED (công tắc cứng 10.6); worker đặt từ env
}

// DefaultEssayConfig là giá trị mặc định của SRS 4.1.
func DefaultEssayConfig() EssayConfig {
	return EssayConfig{MinChars: 50, MaxChars: 60000, EchoWords: 12, LowConfidence: decimal.RequireFromString("0.6"), Disagree: decimal.NewFromInt(1),
		ExtractTimeout: 90 * time.Second, AttemptTimeout: 120 * time.Second, GuidanceEnabled: true}
}

// BlobGetter đọc tệp bài nộp (stream, không ghi đĩa).
type BlobGetter interface {
	Get(ctx context.Context, key string) (io.ReadCloser, error)
}

// TextExtractor trích văn bản từ PDF / DOCX. Lỗi tạm bọc `ingest.ErrExtractUnavailable`; tệp hỏng bọc `ingest.ErrExtractFailed`.
type TextExtractor interface {
	Extract(ctx context.Context, filename string, body io.Reader) (string, error)
}

// DoclingExtractor gọi container `docling-serve` (D46): lượt 1 không OCR, văn bản quá ngắn thì lượt 2 có OCR (cùng quy tắc `internal/ingest`).
type DoclingExtractor struct {
	D       *ingest.Docling
	MinText int
}

func (e DoclingExtractor) Extract(ctx context.Context, filename string, body io.Reader) (string, error) {
	raw, err := io.ReadAll(body)
	if err != nil {
		return "", err
	}
	res, err := e.D.Convert(ctx, filename, bytes.NewReader(raw), ingest.ConvertOptions{}, nil)
	if err != nil {
		return "", err
	}
	if utf8.RuneCountInString(strings.TrimSpace(res.Markdown)) >= max(e.MinText, 1) {
		return res.Markdown, nil
	}
	res, err = e.D.Convert(ctx, filename, bytes.NewReader(raw), ingest.ConvertOptions{OCR: true}, nil)
	if err != nil {
		return "", err
	}
	return res.Markdown, nil
}

// Grader chấm nháp MỘT bài nộp (SRS 4.6). Hàng đợi (US-P7-07) gọi Run; mọi nhánh lỗi vĩnh viễn được GHI vào `grading_results` (FAILED, tiêu chí NULL — không bao giờ 0 điểm),
// lỗi tạm trả `*TransientError` để hàng đợi thử lại. Không tự công bố: chỉ ghi DRAFT.
type Grader struct {
	Pool *pgxpool.Pool
	LLM  Structurer
	// Flags: cờ «Lưu ý chấm» theo lớp (10.6); nil → mọi lớp ghim v0 (prompt như trước 10.6).
	Flags   *GuidanceFlags
	Blob    BlobGetter
	Extract TextExtractor
	Cfg     EssayConfig
	Log     *slog.Logger
	// Decide: tầng decision của cổng INJECTION_FLAG (D60); nil = không có tầng đó.
	Decide Decider
}

// Outcome là kết quả của một lần chạy: DONE (DRAFT) hoặc FAILED (đã ghi, mã lỗi vĩnh viễn).
type Outcome struct {
	State string // "DONE" | "FAILED"
	Code  string // mã lỗi khi FAILED
	Flags []string
}

// TransientError: lỗi tạm (LLM chết sau dự phòng của gateway, quá hạn, docling 5xx) — hàng đợi quyết thử lại hay hết lượt.
type TransientError struct {
	Code string
	Err  error
	// Outage: nhà cung cấp LLM không dùng được (mạch mở / mọi nhà cung cấp lỗi). Hàng đợi KHÔNG tính lượt thử mà chờ qua cửa sổ mở mạch (P-11-22).
	Outage bool
}

func (e *TransientError) Error() string {
	return "grading: lỗi tạm " + e.Code + ": " + e.Err.Error()
}
func (e *TransientError) Unwrap() error { return e.Err }

func (g *Grader) log() *slog.Logger {
	if g.Log != nil {
		return g.Log
	}
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

// ErrLeaseLost: việc đã bị nhận lại (mất thuê) — kết quả của worker chậm bị bỏ, không đè (SRS 4.7.3).
var ErrLeaseLost = errors.New("grading: mất thuê")

type leaseKey struct{}

// WithLease gắn chủ thuê vào ctx: mọi lần ghi kết quả chỉ có hiệu lực khi `run_state = RUNNING AND lease_owner = owner` (hàng đợi, US-P7-07).
func WithLease(ctx context.Context, owner string) context.Context {
	return context.WithValue(ctx, leaseKey{}, owner)
}

func leaseOf(ctx context.Context) *string {
	if v, ok := ctx.Value(leaseKey{}).(string); ok {
		return &v
	}
	return nil
}

// Run chạy việc chấm của `resultID`. Danh tính LLM luôn có `CourseID` (thiếu → gateway trả ErrMaskFailed, KHÔNG gọi LLM).
func (g *Grader) Run(ctx context.Context, courseID, resultID uuid.UUID) (Outcome, error) {
	q := store.New(g.Pool)
	c, err := q.EssayGradeContext(ctx, store.EssayGradeContextParams{CourseID: courseID, ResultID: resultID})
	if err != nil {
		return Outcome{}, fmt.Errorf("grading: đọc việc chấm: %w", err)
	}
	if c.Status != "DRAFT" {
		return Outcome{}, fmt.Errorf("grading: kết quả đã %s, không chấm lại", c.Status)
	}
	var rubric []RubricItem
	if err := json.Unmarshal(c.Rubric, &rubric); err != nil || len(rubric) == 0 {
		return g.fail(ctx, q, c, ErrInternal, nil)
	}
	ctx = llm.WithIdentity(ctx, llm.Identity{CourseID: &courseID})
	// Ghim phiên bản lưu ý MỘT lần ở đầu Run: đúng phiên bản đã dùng dựng prompt của cả hai lượt, và đúng giá trị đó được ghi (TL-1 mục 3.2). Cờ lớp tắt / ESSAY khác → v0.
	pin := guidancePin{}
	if c.AssignmentID != nil && c.AssignmentType == "ESSAY" && g.Cfg.GuidanceEnabled && g.Flags.On(courseID, FlagGradingGuidance) {
		pin.Version = int(c.AssignmentGuidanceVersion)
	}
	if pin.Version > 0 {
		rows, gerr := q.GuidanceSetAt(ctx, store.GuidanceSetAtParams{CourseID: courseID, AssignmentID: *c.AssignmentID, V: int16(pin.Version)}) //nolint:gosec // phiên bản nhỏ
		if gerr != nil {
			return Outcome{}, &TransientError{Code: ErrInternal, Err: gerr} // thử lại; KHÔNG chấm thiếu lưu ý rồi vẫn ghim v
		}
		pin.Lines = orderByRubric(rows, rubric)
	}
	ctx = withPin(ctx, pin)

	text, outcome, err := g.text(ctx, q, c)
	if err != nil || outcome != nil {
		if outcome != nil {
			return *outcome, nil
		}
		return Outcome{}, err
	}
	cleaned := StripIdentityLines(text)
	hits := ScanInjection(text) // quét trên văn bản gốc để vị trí tô khớp màn duyệt; chỉ gắn cờ, KHÔNG sửa đầu vào
	var flags []string
	if len(InjectionCodes(hits)) > 0 {
		flags = append(flags, FlagInjectionSuspected)
	}
	late := LatePolicy{AllowLate: c.AllowLate, PerDay: c.LatePenaltyPerDay, MaxDays: int(c.LateMaxDays)}
	lateDays := LateDays(c.SubmittedAt, c.DueAt)
	if !c.AllowLate && lateDays > 0 && (c.Source == "IMAP" || c.Source == "TEAMS") {
		flags = append(flags, FlagLateAfterCutoff)
	}

	if n := utf8.RuneCountInString(cleaned); n < g.Cfg.MinChars { // bài trống / quá ngắn: không gọi LLM
		fb := ShortFeedback(g.Cfg.MinChars)
		if strings.TrimSpace(cleaned) == "" {
			fb = EmptyFeedback
		}
		return g.saveEmpty(ctx, q, c, rubric, hits, append(flags, FlagEmptySubmission), lateDays, fb)
	}

	// Cờ chèn lệnh = regex OR Structured (gộp vào lượt chấm) OR decision; hai tầng sau chỉ khi cổng có hiệu lực và bài ≥ 20 từ (AC3). Chỉ gắn cờ, không đổi điểm.
	tiers := g.Decide != nil && len(strings.Fields(cleaned)) >= minInjectionWords && g.Decide.GateEffective(ctx, llm.GateInjection)
	var decided chan bool
	if tiers {
		decided = make(chan bool, 1)
		go func() { decided <- g.flagInjectionDecision(ctx, cleaned) }() // song song với lời gọi chấm
	}
	p1, p2, perr := g.passes(ctx, c, rubric, cleaned, text, tiers)
	if perr != nil {
		var te *TransientError
		if errors.As(perr, &te) {
			return Outcome{}, perr
		}
		return g.fail(ctx, q, c, perr.Error(), flags)
	}
	m := Merge(p1, p2, rubric, g.Cfg.Disagree)
	flags = append(flags, m.Flags...)
	if tiers {
		flagged := p1.LLMInjection || p2.LLMInjection
		select {
		case d := <-decided:
			flagged = flagged || d
		case <-ctx.Done():
		}
		if flagged {
			flags = append(flags, FlagInjectionSuspected)
		}
	}
	var comments []string
	for _, r := range rubric {
		comments = append(comments, p1.Comments[r.ID])
	}
	comments = append(comments, p1.Feedback)
	if c.ReferenceAnswer != nil && AnswerEcho(comments, *c.ReferenceAnswer, g.Cfg.EchoWords) {
		flags = append(flags, FlagAnswerEcho)
	}
	flags = uniqSorted(flags)
	penalty := LatePenalty(lateDays, late, p1.Total)
	if c.LatePenaltyManual {
		penalty = c.ManualLatePenalty
	}
	return g.saveDraft(ctx, q, c, rubric, m, p2, flags, hits, lateDays, penalty)
}

// text trả văn bản bài (đã NFC) hoặc ghi FAILED / trả lỗi tạm.
func (g *Grader) text(ctx context.Context, q *store.Queries, c store.EssayGradeContextRow) (string, *Outcome, error) {
	if c.ExtractedText != nil && c.ExtractStatus != nil && *c.ExtractStatus == "OK" {
		return *c.ExtractedText, nil, nil
	}
	ectx, cancel := context.WithTimeout(ctx, g.Cfg.ExtractTimeout)
	defer cancel()
	rc, err := g.Blob.Get(ectx, c.BlobKey)
	if err != nil {
		return "", nil, &TransientError{Code: ErrExtractFailed, Err: err}
	}
	defer func() { _ = rc.Close() }()
	var text string
	switch strings.ToLower(path.Ext(c.FileName)) {
	case ".txt", ".md":
		b, err := io.ReadAll(io.LimitReader(rc, int64(g.Cfg.MaxChars)*4+4))
		if err != nil {
			return "", nil, &TransientError{Code: ErrExtractFailed, Err: err}
		}
		text = string(b)
	default:
		text, err = g.Extract.Extract(ectx, c.FileName, rc)
		if err != nil {
			if errors.Is(err, ingest.ErrExtractFailed) {
				_ = q.EssaySetExtract(ctx, store.EssaySetExtractParams{CourseID: c.CourseID, ID: c.SubmissionID, Status: ptr("FAILED")})
				o, ferr := g.fail(ctx, q, c, ErrExtractFailed, []string{FlagExtractFailed})
				return "", &o, ferr
			}
			return "", nil, &TransientError{Code: ErrExtractFailed, Err: err}
		}
	}
	text = strings.ToValidUTF8(norm(text), "")
	switch {
	case utf8.RuneCountInString(text) > g.Cfg.MaxChars:
		_ = q.EssaySetExtract(ctx, store.EssaySetExtractParams{CourseID: c.CourseID, ID: c.SubmissionID, Status: ptr("FAILED")})
		o, ferr := g.fail(ctx, q, c, ErrTextTooLong, nil)
		return "", &o, ferr
	case strings.TrimSpace(text) == "" && strings.ToLower(path.Ext(c.FileName)) != ".txt" && strings.ToLower(path.Ext(c.FileName)) != ".md":
		_ = q.EssaySetExtract(ctx, store.EssaySetExtractParams{CourseID: c.CourseID, ID: c.SubmissionID, Status: ptr("FAILED")})
		o, ferr := g.fail(ctx, q, c, ErrExtractFailed, []string{FlagExtractFailed})
		return "", &o, ferr
	}
	if err := q.EssaySetExtract(ctx, store.EssaySetExtractParams{CourseID: c.CourseID, ID: c.SubmissionID, Text: &text, Status: ptr("OK")}); err != nil {
		return "", nil, fmt.Errorf("grading: lưu văn bản: %w", err)
	}
	return text, nil, nil
}

// passes chạy hai lượt SONG SONG (lượt 2 đảo thứ tự tiêu chí), mỗi lượt đúng một llm.Structured (task GRADING, làn BATCH, temperature 0).
func (g *Grader) passes(ctx context.Context, c store.EssayGradeContextRow, rubric []RubricItem, cleaned, text string, injection bool) (PassResult, PassResult, error) {
	pctx, cancel := context.WithTimeout(ctx, g.Cfg.AttemptTimeout)
	defer cancel()
	schema := EssaySchema(rubric)
	if injection {
		schema = EssaySchemaInjection(rubric)
	}
	var wg sync.WaitGroup
	var res [2]PassResult
	var errs [2]error
	for i := range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res[i], errs[i] = g.onePass(pctx, c, rubric, cleaned, text, schema, i == 1, injection)
		}()
	}
	wg.Wait()
	if errs[0] != nil {
		return PassResult{}, PassResult{}, errs[0]
	}
	if errors.Is(errs[1], llm.ErrDailyCap) { // hết lượt AI giữa hai lượt chấm: hoãn cả bài, không lưu bản nháp thiếu một lượt
		return PassResult{}, PassResult{}, errs[1]
	}
	if errs[1] != nil { // lượt 2 hỏng khi lượt 1 tốt: giữ lượt 1, Merge gắn NEEDS_REVIEW
		var te *TransientError
		if errors.As(errs[1], &te) && errors.Is(pctx.Err(), context.Canceled) && ctx.Err() != nil {
			return PassResult{}, PassResult{}, errs[1]
		}
		g.log().WarnContext(ctx, "lượt chấm 2 lỗi", "result_id", c.ResultID, "error", errs[1].Error())
		res[1] = PassResult{}
	}
	return res[0], res[1], nil
}

func (g *Grader) onePass(ctx context.Context, c store.EssayGradeContextRow, rubric []RubricItem, cleaned, text string, schema json.RawMessage, second, injection bool) (PassResult, error) {
	ref := ""
	if c.ReferenceAnswer != nil {
		ref = *c.ReferenceAnswer
	}
	pin := pinOf(ctx)
	system, user := BuildEssayPrompt(PromptInput{Title: c.Title, Description: c.Description, Reference: ref, Rubric: rubric, Text: cleaned, Second: second, FlagInjection: injection, Guidance: pin.Lines, GuidanceVersion: pin.Version}, NewBoundary(cleaned))
	zero := 0.0
	lane := llm.LaneBatch
	req := llm.Request{Task: llm.TaskGrading, Lane: &lane, Params: llm.Params{Temperature: &zero, MaxTokens: 4096},
		Messages: []llm.Message{{Role: "system", Content: system}, {Role: "user", Content: user}}}
	raw, err := g.LLM.Structured(ctx, req, schema)
	if err != nil {
		return PassResult{}, classify(err)
	}
	var out RawOutput
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := dec.Decode(&out); err != nil {
		return PassResult{}, errors.New(ErrOutputInvalid)
	}
	res := Check(out, text, rubric, g.Cfg.LowConfidence)
	if !res.Valid {
		return PassResult{}, errors.New(ErrOutputInvalid)
	}
	return res, nil
}

// classify: ngân sách hết / đầu ra sai schema là lỗi VĨNH VIỄN (trả error có mã, ghi FAILED); còn lại là lỗi tạm.
func classify(err error) error {
	var un *llm.ErrUnavailable
	switch {
	case errors.As(err, &un) && un.Reason == llm.ReasonBudgetExhausted:
		return errors.New(ErrLLMBudgetExhausted)
	case errors.Is(err, llm.ErrBadRequest), llm.IsBadOutput(err):
		return errors.New(ErrOutputInvalid)
	case errors.Is(err, llm.ErrMaskFailed):
		return errors.New(ErrInternal)
	}
	return &TransientError{Code: ErrLLMUnavailable, Err: err, Outage: llm.IsOutage(err)}
}

type critJSON struct {
	ID       string     `json:"id"`
	Score    *string    `json:"score"`
	Comment  string     `json:"comment"`
	Edited   bool       `json:"edited"`
	Evidence []Evidence `json:"evidence"`
}

func (g *Grader) fail(ctx context.Context, q *store.Queries, c store.EssayGradeContextRow, code string, flags []string) (Outcome, error) {
	var rubric []RubricItem
	_ = json.Unmarshal(c.Rubric, &rubric)
	crit := make([]critJSON, len(rubric))
	for i, r := range rubric {
		crit[i] = critJSON{ID: r.ID, Evidence: []Evidence{}}
	}
	raw, _ := json.Marshal(crit)
	flags = uniqSorted(flags)
	n, err := q.EssaySaveFailed(ctx, store.EssaySaveFailedParams{CourseID: c.CourseID, ID: c.ResultID, ErrorCode: &code, Criteria: raw, Flags: flags, GuidanceVersion: int16(pinOf(ctx).Version), Owner: leaseOf(ctx)}) //nolint:gosec // phiên bản nhỏ
	if err != nil {
		return Outcome{}, fmt.Errorf("grading: ghi lỗi: %w", err)
	}
	if n == 0 && leaseOf(ctx) != nil {
		return Outcome{}, ErrLeaseLost
	}
	return Outcome{State: "FAILED", Code: code, Flags: flags}, nil
}

func (g *Grader) saveEmpty(ctx context.Context, q *store.Queries, c store.EssayGradeContextRow, rubric []RubricItem, hits []InjectionHit, flags []string, lateDays int, feedback string) (Outcome, error) {
	crit := make([]critJSON, len(rubric))
	ai := map[string]string{}
	for i, r := range rubric {
		z := "0.00"
		crit[i] = critJSON{ID: r.ID, Score: &z, Evidence: []Evidence{}}
		ai[r.ID] = z
	}
	return g.write(ctx, q, c, crit, ai, feedback, decimal.Zero, decimal.Zero, lateDays, nil, uniqSorted(flags), nil, passDetail(nil, nil, rubric, hits, nil))
}

func (g *Grader) saveDraft(ctx context.Context, q *store.Queries, c store.EssayGradeContextRow, rubric []RubricItem, m Merged, p2 PassResult, flags []string, hits []InjectionHit, lateDays int, penalty decimal.Decimal) (Outcome, error) {
	p1 := m.Pass1
	crit := make([]critJSON, len(rubric))
	ai := map[string]string{}
	for i, r := range rubric {
		s := p1.Scores[r.ID].StringFixed(2)
		crit[i] = critJSON{ID: r.ID, Score: &s, Comment: p1.Comments[r.ID], Evidence: p1.Evidence[r.ID]}
		ai[r.ID] = s
	}
	return g.write(ctx, q, c, crit, ai, p1.Feedback, p1.Total, penalty, lateDays, p1.Reported, flags, &p1, passDetail(&p1, &p2, rubric, hits, p1.Dropped))
}

func passDetail(p1, p2 *PassResult, rubric []RubricItem, hits []InjectionHit, dropped []Dropped) json.RawMessage {
	d := map[string]any{}
	if p1 != nil {
		for _, r := range rubric {
			e := map[string]any{"pass1": p1.Scores[r.ID].StringFixed(2), "pass2": nil}
			if p2 != nil && p2.Valid {
				e["pass2"] = p2.Scores[r.ID].StringFixed(2)
			}
			d[r.ID] = e
		}
		t := map[string]any{"pass1": p1.Total.StringFixed(2), "pass2": nil}
		if p2 != nil && p2.Valid {
			t["pass2"] = p2.Total.StringFixed(2)
		}
		d["total"] = t
	}
	d["_injection"] = hits
	if hits == nil {
		d["_injection"] = []InjectionHit{}
	}
	if dropped == nil {
		dropped = []Dropped{}
	}
	d["_dropped"] = dropped
	raw, _ := json.Marshal(d)
	return raw
}

func (g *Grader) write(ctx context.Context, q *store.Queries, c store.EssayGradeContextRow, crit []critJSON, ai map[string]string, feedback string, sum, penalty decimal.Decimal, lateDays int, reported *decimal.Decimal, flags []string, p1 *PassResult, detail json.RawMessage) (Outcome, error) {
	critRaw, _ := json.Marshal(crit)
	aiRaw, _ := json.Marshal(ai)
	total := TotalAfterLate(sum, penalty)
	conf := decimal.NullDecimal{}
	if p1 != nil {
		conf = nd(&p1.Confidence)
	}
	var aiComments json.RawMessage // chỉ có khi lượt 1 đã qua Check (bài trống / lỗi: NULL)
	if p1 != nil {
		aiComments = commentsJSON(crit, p1.Feedback)
	}
	n, err := q.EssaySaveDraft(ctx, store.EssaySaveDraftParams{
		CourseID: c.CourseID, ID: c.ResultID, Criteria: critRaw, OverallFeedback: &feedback, Total: decimal.NullDecimal{Decimal: total, Valid: true}, AiScores: aiRaw, AiTotalBeforeLate: decimal.NullDecimal{Decimal: sum, Valid: true},
		LateDays: int16(lateDays), LatePenalty: penalty, LlmReportedTotal: nd(reported), Flags: flags, Confidence: conf, PassDetail: detail, Owner: leaseOf(ctx),
		AiComments: aiComments, GuidanceVersion: int16(pinOf(ctx).Version), //nolint:gosec // phiên bản nhỏ
	})
	if err != nil {
		return Outcome{}, fmt.Errorf("grading: ghi bản nháp: %w", err)
	}
	if n == 0 {
		if leaseOf(ctx) != nil {
			return Outcome{}, ErrLeaseLost
		}
		return Outcome{}, errors.New("grading: kết quả không còn ở trạng thái DRAFT")
	}
	return Outcome{State: "DONE", Flags: flags}, nil
}

func ptr[T any](v T) *T { return &v }

func nd(d *decimal.Decimal) decimal.NullDecimal {
	if d == nil {
		return decimal.NullDecimal{}
	}
	return decimal.NullDecimal{Decimal: *d, Valid: true}
}

func norm(s string) string { return norm_.NFC.String(s) }

// guidancePin là bản lưu ý đã dùng dựng prompt của lần chạy này (cả hai lượt) và sẽ được ghi vào grading_results.guidance_version.
type guidancePin struct {
	Version int
	Lines   []GuidanceLine
}

type pinKey struct{}

func withPin(ctx context.Context, p guidancePin) context.Context {
	return context.WithValue(ctx, pinKey{}, p)
}

func pinOf(ctx context.Context) guidancePin {
	p, _ := ctx.Value(pinKey{}).(guidancePin)
	return p
}

// orderByRubric lấy lưu ý của phiên bản ghim theo thứ tự tiêu chí trong rubric (rồi approved_in_version, id: đã sắp từ SQL); tiêu chí không còn trong rubric thì bỏ.
func orderByRubric(rows []store.GuidanceSetAtRow, rubric []RubricItem) []GuidanceLine {
	var out []GuidanceLine
	for _, r := range rubric {
		for _, g := range rows {
			if g.CriterionID == r.ID {
				out = append(out, GuidanceLine{CriterionID: g.CriterionID, Text: g.Text})
			}
		}
	}
	return out
}

// commentsJSON dựng ai_comments {criteria:{id:nhận xét}, overall} từ nhận xét GỐC của AI ở lượt 1 (SRS 4.2.4); bất biến sau DONE.
func commentsJSON(crit []critJSON, overall string) json.RawMessage {
	m := map[string]string{}
	for _, c := range crit {
		m[c.ID] = c.Comment
	}
	raw, _ := json.Marshal(map[string]any{"criteria": m, "overall": overall})
	return raw
}
