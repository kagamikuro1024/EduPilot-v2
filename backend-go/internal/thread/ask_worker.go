package thread

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/shopspring/decimal"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
)

// Worker `@AI` trong nhánh (US-TH-05, SRS §3.3, §5.11–5.12). Đăng ký, giữ lượt, thử lại, xoá là việc của phía gateway; ở đây chỉ chạy một lượt đã giữ: đọc lại bài theo ask_attempt_id,
// dựng ngữ cảnh từ bài cả lớp thấy, lọc S22, cổng phạm vi, sinh chữ, rồi lưu dưới khoá nếu lượt còn hiệu lực.

// KindAsk là loại việc `thread.ask_ai` của jobs.Runner (outbox) và gốc của tên loại tin trên hàng ep:thread_ai.
const KindAsk = "thread.ask_ai"

// Payload của việc `thread.ask_ai` (SRS §5.12).
type askPayload struct {
	PostID     uuid.UUID `json:"post_id"`
	CourseID   uuid.UUID `json:"course_id"`
	AttemptID  uuid.UUID `json:"ask_attempt_id"`
	QuotaGroup string    `json:"quota_group"` // llm.GroupStudent | llm.GroupStaff, lấy từ vai lúc nhận bài (S02)
}

// AskStreamKind là loại tin trên hàng ep:thread_ai. Nhóm trần đi cùng tin vì bảng jobs không lưu payload; id của tin là ask_attempt_id.
func AskStreamKind(g llm.CallGroup) string { return KindAsk + ":" + string(askGroup(g)) }

// askGroup: chỉ staff giữ nhóm staff; mọi giá trị khác về nhóm sinh viên (chặt nhất), không bao giờ về «việc nền» (S02).
func askGroup(g llm.CallGroup) llm.CallGroup {
	if g == llm.GroupStaff {
		return llm.GroupStaff
	}
	return llm.GroupStudent
}

// RegisterAskKind đăng ký việc `thread.ask_ai` vào jobs.Runner: chỉ XADD vào ep:thread_ai (không gọi LLM trong consumer outbox tuần tự) rồi trả ErrDeferred.
func RegisterAskKind(r *jobs.Runner, rdb *appredis.Client) {
	r.Register(KindAsk, func(ctx context.Context, j jobs.JobCtx) (any, error) {
		var p askPayload
		if err := json.Unmarshal(j.Payload, &p); err != nil || p.AttemptID == uuid.Nil {
			return nil, &jobs.UserError{Code: "NOT_FOUND", Message: "Không tìm thấy lượt hỏi AI."}
		}
		if err := ingest.EnqueueTo(ctx, rdb, ingest.StreamThreadAI, j.ID, j.OwnerID, AskStreamKind(llm.CallGroup(p.QuotaGroup)), p.AttemptID); err != nil {
			return nil, err
		}
		return nil, jobs.ErrDeferred
	})
}

// AskHandlers là Extra của ingest.Queue cho ep:thread_ai: hai loại tin, mỗi loại buộc một nhóm trần vào ctx.
func (s *Service) AskHandlers() map[string]func(ctx context.Context, jobID, owner, attemptID uuid.UUID) error {
	h := map[string]func(ctx context.Context, jobID, owner, attemptID uuid.UUID) error{}
	for _, g := range []llm.CallGroup{llm.GroupStudent, llm.GroupStaff} {
		h[AskStreamKind(g)] = func(ctx context.Context, jobID, owner, attemptID uuid.UUID) error {
			return s.AskHandler(llm.WithCallGroup(ctx, g), jobID, owner, attemptID)
		}
	}
	return h
}

// errAskRegen: đầu vào của bài đổi trong lúc sinh → sinh lại (tối đa một lần, TLR-18).
var errAskRegen = errors.New("thread: đầu vào của bài đổi, sinh lại")

// askResult là kết quả một lần chạy: hoặc SKIPPED theo spec, hoặc câu trả lời.
type askResult struct {
	skip  *askSkipSpec
	body  string
	cites []agent.Citation
	conf  decimal.Decimal
	asked string // chữ trung tính của bài được hỏi lúc đọc, để so lại dưới khoá
}

// AskHandler chạy MỘT lượt `@AI` (idempotent: CAS theo ask_attempt_id + PENDING). Nhóm trần lấy từ llm.CallGroupFrom(ctx); không có thì nhóm sinh viên.
// Lỗi trả về = hạ tầng, giữ tin để giao lại; lượt đã xử lý xong, đã đổi, hết hạn, bài ẩn hay xoá đều trả nil (ACK, không đợi bỏ ẩn trong PEL).
func (s *Service) AskHandler(ctx context.Context, jobID, _, attemptID uuid.UUID) error {
	ctx = llm.WithCallGroup(ctx, askGroup(llm.CallGroupFrom(ctx)))
	for pass := 0; ; pass++ {
		p, err := store.New(s.Pool).AskLoad(ctx, attemptID)
		if errors.Is(err, pgx.ErrNoRows) {
			return s.finish(ctx, jobID, map[string]any{"attempt_id": attemptID, "gone": true})
		}
		if err != nil {
			return fmt.Errorf("thread: nạp bài @AI: %w", err)
		}
		if why := askStale(p); why != "" {
			return s.finish(ctx, jobID, map[string]any{"post_id": p.ID, "dropped": why})
		}
		if p.AskAt == nil || p.AskAt.Before(s.now().Add(-askTTL)) { // hết hiệu lực: chốt, hoàn, không chạy
			return s.askSkip(ctx, jobID, p, refundableSkip(SkipLLMUnavailable), true)
		}
		ctx := llm.WithIdentity(ctx, llm.Identity{CourseID: &p.CourseID}) // việc nền không có Principal (TLR-8)
		res, err := s.askRun(ctx, p)
		switch {
		case errors.Is(err, llm.ErrDailyCap):
			return s.askSkip(ctx, jobID, p, refundableSkip(SkipSystemCap), false) // dừng ngay, hoàn lượt, không hoãn sang hôm sau (Q-TH-21)
		case errors.Is(err, errAskStale):
			return s.finish(ctx, jobID, map[string]any{"post_id": p.ID, "dropped": "stale"})
		case err != nil:
			return s.askTransient(ctx, jobID, p, err)
		case res.skip != nil:
			return s.askSkip(ctx, jobID, p, *res.skip, false)
		}
		err = s.askCommit(ctx, jobID, p, res, pass == 0)
		if errors.Is(err, errAskRegen) {
			continue
		}
		return err
	}
}

// askStale: lý do việc không còn gì để chạy ("" = chạy tiếp). Bài hoặc câu hỏi ẩn, kể cả tự ẩn, hay xoá thì không đăng gì, không báo.
func askStale(p store.AskLoadRow) string {
	switch {
	case p.AskState == nil || *p.AskState != store.ThreadAiStatePENDING:
		return "state"
	case p.DeletedAt != nil || p.ThreadDeletedAt != nil:
		return "deleted"
	case p.HiddenAt != nil || p.ThreadHiddenAt != nil:
		return "hidden"
	}
	return ""
}

var errAskStale = errors.New("thread: lượt @AI không còn hiệu lực")

// askRun là phần không giữ khoá: luật, nhúng + cổng phạm vi song song, truy xuất, sinh chữ. Một lần nhúng, một lần sinh chữ, một lời gọi decision (AC5).
func (s *Service) askRun(ctx context.Context, p store.AskLoadRow) (askResult, error) {
	q := store.New(s.Pool)
	asked := strings.TrimSpace(NeutralText(p.Body, p.BodyEscaped))
	res := askResult{asked: asked}
	skip := func(sp askSkipSpec) (askResult, error) { res.skip = &sp; return res, nil }

	// L33: khủng hoảng, nhờ làm hộ / sáng tác không có vế học độc lập → không gọi gì (0 nhúng, 0 decision, 0 sinh chữ), kể cả khi cổng tắt hoặc lỗi.
	var lesson string
	if asked != "" {
		if agent.DetectIntent(asked) == agent.IntentCrisis {
			return skip(askSkipSpec{reason: SkipOutOfScope})
		}
		if lesson = strings.TrimSpace(agent.LessonPart(asked)); lesson == "" {
			return skip(askSkipSpec{reason: SkipOutOfScope})
		}
	}
	title := askPart(p.ThreadTitle, nil)
	query := strings.TrimSpace(title + "\n" + lesson) // «cho ví dụ đi» sau câu hỏi đúng môn vẫn có chủ đề để truy xuất (AC12)
	if query == "" {
		return skip(askSkipSpec{reason: SkipOutOfScope})
	}

	branch, err := s.askBranch(ctx, q, p)
	if err != nil {
		return res, err
	}
	question := askLine{Role: roleAsker, Text: strings.TrimSpace(title + "\n" + askPart(p.ThreadBody, p.ThreadBodyEscaped))}
	var qs []askLine
	if question.Text != "" {
		qs = []askLine{question}
	}
	discussion, reply := buildDiscussion(qs, branch)

	scope := s.startAskScope(ctx, p.CourseID, strings.TrimSpace(p.ThreadTitle+"\n"+asked), query)
	if scope != nil {
		defer scope.Stop()
	}
	// Chỉ truy xuất mượn tiền đề. Không đổi câu hỏi gửi cổng phạm vi hay lệnh sinh chữ.
	if reply != "" && refersToReply(lesson) {
		query = strings.TrimSpace(discussionFence.Replace(question.Text+"\n"+reply) + "\n" + lesson)
	}
	vec, err := s.askEmbed(llm.WithSingleDispatch(ctx), query)
	if err != nil {
		return res, fmt.Errorf("nhúng: %w", err)
	}
	// Đường chung (THREAD_AI_SHARED_PIPELINE) như câu AI đầu: truy xuất + lưới an toàn của chat, câu kiến thức chung đăng kèm câu mở đầu (review #211).
	hits, err := s.retrieve(ctx, rag.Query{CourseID: p.CourseID, Vec: vec, Text: query}, lesson)
	if err != nil {
		return res, fmt.Errorf("truy xuất: %w", err)
	}
	var sr scopeResult
	got := false
	if scope != nil {
		sr, got = scope.Wait()
	}
	if reason := s.answerSkip(hits, sr, got, true); reason != "" {
		return skip(askSkipSpec{reason: reason})
	}

	// Ghi và commit ai_started_at NGAY trước khi sinh chữ; không ghi được = lượt không còn hiệu lực.
	now := s.now()
	if n, err := q.AskStart(ctx, store.AskStartParams{ID: p.ID, AttemptID: *p.AskAttemptID, Now: now, NotExpiredAfter: now.Add(-askTTL)}); err != nil {
		return res, fmt.Errorf("ghi ai_started_at: %w", err)
	} else if n == 0 {
		return res, errAskStale
	}
	lane := llm.LaneNearRealtime // không chạm làn INTERACTIVE của chat riêng
	ask := lesson
	if ask == "" { // chỉ có «@AI» trần: hỏi theo chủ đề của câu hỏi gốc
		ask = title
	}
	// Kể cả câu nối tiếp chỉ hỏi «cho ví dụ đi», quy chế trong nhánh vẫn chi phối cả lời nhắc lẫn câu đăng.
	regulation := regulationQuestion(asked)
	for i := len(branch) - 1; i >= 0 && regulation == ""; i-- {
		regulation = regulationQuestion(branch[i].Text)
	}
	if regulation == "" {
		regulation = regulationQuestion(p.ThreadTitle + "\n" + NeutralText(p.ThreadBody, p.ThreadBodyEscaped))
	}
	resp, err := s.LLM.Chat(llm.WithSingleDispatch(ctx), llm.Request{Task: llm.TaskChat, Lane: &lane, Messages: askMessages(discussion, hits, ask, answerHint(sr, got), regulation != "")})
	if err != nil {
		return res, err
	}
	if resp.Degraded {
		return res, errors.New("mọi nhà cung cấp lỗi")
	}
	body, cites, reason, _ := generatedReplyWith(resp.Text, hits, s.Shared != nil, regulation)
	if reason != "" {
		return skip(askSkipSpec{reason: reason})
	}
	if body, err = s.askRedact(ctx, p.CourseID, body); err != nil {
		return res, err
	}
	// Không tự gắn nguồn đầu tiên khi câu trả lời không dẫn [n] nào: nguồn hiển thị phải khớp với chữ (review #209).
	if cites == nil { // câu kiến thức chung (đường chung): không nguồn, nhưng cột citations luôn là mảng
		cites = []agent.Citation{}
	}
	res.body, res.cites = body, cites
	res.conf = agent.Score(s.Sim.Retrieval(agent.BestCosine(hits)), agent.Groundedness(body, hits)) // cùng công thức với chat, không LLM
	return res, nil
}

// askBranch: tối đa 6 bài gần nhất của nhánh mà cả lớp thấy (truy vấn đã giới hạn TRƯỚC khi lọc), từ cũ tới mới; mỗi bài lọc S22 riêng, bài rỗng bị bỏ, không lấy bài thứ 7 bù.
func (s *Service) askBranch(ctx context.Context, q *store.Queries, p store.AskLoadRow) ([]askLine, error) {
	head := p.ID
	if p.ParentID != nil {
		head = *p.ParentID
	}
	rows, err := q.AskContextPosts(ctx, store.AskContextPostsParams{CourseID: p.CourseID, ThreadID: p.ThreadID, BranchHead: head, BeforeAt: p.CreatedAt, BeforeID: p.ID})
	if err != nil {
		return nil, fmt.Errorf("ngữ cảnh nhánh: %w", err)
	}
	out := make([]askLine, 0, len(rows))
	for i := len(rows) - 1; i >= 0; i-- {
		r := rows[i]
		if t := askPart(r.Body, r.BodyEscaped); t != "" {
			out = append(out, askLine{
				Role:   askRole(string(r.Kind), r.Role, r.AuthorID != nil && *r.AuthorID == p.ThreadAuthorID),
				Text:   t,
				direct: r.Kind == "HUMAN" && p.ReplyToID != nil && r.ID == *p.ReplyToID,
			})
		}
	}
	return out, nil
}

// askEmbed: MỘT lần nhúng, làn NEAR_REALTIME (AC5). Không qua cache ep:emb: bộ nhúng chung ép làn INTERACTIVE.
func (s *Service) askEmbed(ctx context.Context, text string) ([]float32, error) {
	lane := llm.LaneNearRealtime
	vecs, err := s.LLM.Embed(ctx, llm.EmbedRequest{Inputs: []string{text}, Lane: &lane})
	if err != nil {
		return nil, err
	}
	if len(vecs) != 1 {
		return nil, fmt.Errorf("nhúng trả %d vectơ", len(vecs))
	}
	return vecs[0], nil
}

// askRedact che họ tên sinh viên, MSSV, email trong câu AI trước khi lưu (AC9): cùng bộ dò với tường lửa, thay bằng «[đã ẩn]».
func (s *Service) askRedact(ctx context.Context, course uuid.UUID, body string) (string, error) {
	if s.FW == nil || s.FW.Detector == nil {
		return body, nil
	}
	fs, err := s.FW.Detector.Detect(ctx, course, body)
	if err != nil {
		return "", fmt.Errorf("che danh tính: %w", err)
	}
	if len(fs) == 0 {
		return body, nil
	}
	r, pos := []rune(body), 0
	var b strings.Builder
	for _, f := range fs {
		b.WriteString(string(r[pos:f.Start]))
		b.WriteString(Redacted)
		pos = f.End
	}
	b.WriteString(string(r[pos:]))
	return b.String(), nil
}

// askTransient: lỗi tạm → trả lỗi để hàng giao lại; ghi nhận lần thứ ba trong vòng đời khoá Redis (theo ask_attempt_id, TTL trượt 1 giờ) thì SKIPPED LLM_UNAVAILABLE + hoàn lượt.
// Không suy ra tổng HTTP ≤ 3 khi Redis lỗi hoặc khoá hết TTL; lượt quá 10 phút do ExpireAsks chốt.
func (s *Service) askTransient(ctx context.Context, jobID uuid.UUID, p store.AskLoadRow, cause error) error {
	n := 1
	if s.Redis != nil {
		k := appredis.Key("thread", "ans", p.AskAttemptID.String())
		if v, err := s.Redis.Incr(ctx, k).Result(); err == nil {
			n = int(v)
			_ = s.Redis.Expire(ctx, k, time.Hour).Err()
		}
	}
	if n >= maxAnswerTries {
		if s.Log != nil {
			s.Log.WarnContext(ctx, "thread: @AI không trả lời được, bỏ qua", "post_id", p.ID.String(), "error", cause.Error())
		}
		return s.askSkip(ctx, jobID, p, refundableSkip(SkipLLMUnavailable), false)
	}
	return fmt.Errorf("thread: @AI trả lời lần %s: %w", strconv.Itoa(n), cause)
}

// askSkip chốt SKIPPED rồi đóng job. CAS thua (lượt đã đổi / hết hạn do nơi khác chốt) cũng là xong: không hoàn, không ghi.
func (s *Service) askSkip(ctx context.Context, jobID uuid.UUID, p store.AskLoadRow, spec askSkipSpec, expired bool) error {
	ok, err := s.settleAsk(ctx, p.CourseID, p.ThreadID, p.ID, *p.AskAttemptID, spec, expired)
	if err != nil {
		return err
	}
	return s.finish(ctx, jobID, map[string]any{"post_id": p.ID, "ask_state": "SKIPPED", "reason": spec.reason, "settled": ok})
}

// askNotify: chuông «Trợ lý AI đã trả lời bạn» cho người đã tag (AC21), trong một savepoint: lỗi chỉ lùi savepoint, câu AI vẫn lưu (TLR-16). Người không còn ACTIVE không được báo.
func (s *Service) askNotify(ctx context.Context, tx pgx.Tx, active bool, asker *uuid.UUID, p store.AskLoadRow, ai uuid.UUID) (notify.Row, bool) {
	if !active || asker == nil {
		return notify.Row{}, false
	}
	sp, err := tx.Begin(ctx)
	if err != nil {
		return notify.Row{}, false
	}
	// Không dùng notifyPost: nó nuốt lỗi SendTx, savepoint đã hỏng mà vẫn RELEASE → hỏng cả giao dịch ngoài và câu AI mất. Lỗi thì ROLLBACK TO trước, rồi bỏ chuông.
	link := "/threads/" + p.ThreadID.String() + "?post=" + ai.String()
	row, created, err := notify.SendTx(ctx, store.New(sp), notify.Spec{UserID: *asker, CourseID: &p.CourseID, Type: "THREAD_ASK_ANSWERED", Title: "Trợ lý AI đã trả lời bạn", Link: &link, DedupeKey: "ask:" + ai.String()})
	if err == nil {
		err = sp.Commit(ctx)
	}
	if err != nil {
		_ = sp.Rollback(context.WithoutCancel(ctx))
		if s.Log != nil {
			s.Log.WarnContext(ctx, "thread: tạo thông báo lỗi", "error", err)
		}
		return notify.Row{}, false
	}
	return row, created
}

// askCommit lưu câu AI dưới khoá (câu hỏi rồi bài, §5.15): kiểm lại ẩn / xoá / mã lượt / hạn, so lại chữ đầu vào, rồi CAS ANSWERED + chèn câu AI + đếm lại + outbox + chuông.
// regen = còn được sinh lại một lần: đầu vào đổi thì trả errAskRegen; lần hai vẫn đổi thì lưu kết quả lần đó.
func (s *Service) askCommit(ctx context.Context, jobID uuid.UUID, p store.AskLoadRow, res askResult, regen bool) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("thread: mở giao dịch: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	tq := store.New(tx)
	drop := func(why string) error {
		if err := tx.Rollback(ctx); err != nil {
			return fmt.Errorf("thread: đóng giao dịch: %w", err)
		}
		return s.finish(ctx, jobID, map[string]any{"post_id": p.ID, "dropped": why})
	}
	th, err := tq.AskLockThread(ctx, store.AskLockThreadParams{CourseID: p.CourseID, ID: p.ThreadID})
	if errors.Is(err, pgx.ErrNoRows) {
		return drop("deleted")
	}
	if err != nil {
		return fmt.Errorf("thread: khoá câu hỏi: %w", err)
	}
	cur, err := tq.AskLockPost(ctx, store.AskLockPostParams{CourseID: p.CourseID, ID: p.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return drop("deleted")
	}
	if err != nil {
		return fmt.Errorf("thread: khoá bài: %w", err)
	}
	switch {
	case th.DeletedAt != nil || cur.DeletedAt != nil:
		return drop("deleted")
	case th.HiddenAt != nil || cur.HiddenAt != nil:
		return drop("hidden")
	case cur.AskState == nil || *cur.AskState != store.ThreadAiStatePENDING || cur.AskAttemptID == nil || *cur.AskAttemptID != *p.AskAttemptID:
		return drop("state") // lượt đã đổi hoặc đã chốt: kết quả cũ không ghi, không báo
	case cur.AskAt == nil || cur.AskAt.Before(s.now().Add(-askTTL)):
		if err := tx.Rollback(ctx); err != nil {
			return fmt.Errorf("thread: đóng giao dịch: %w", err)
		}
		return s.askSkip(ctx, jobID, p, refundableSkip(SkipLLMUnavailable), true) // quá 10 phút: chốt hết hạn, hoàn lượt, kết quả muộn không lưu
	}
	if regen && strings.TrimSpace(NeutralText(cur.Body, cur.BodyEscaped)) != res.asked {
		return errAskRegen
	}
	if n, err := tq.AskMarkAnswered(ctx, store.AskMarkAnsweredParams{ID: p.ID, AttemptID: *p.AskAttemptID, NotExpiredAfter: s.now().Add(-askTTL)}); err != nil {
		return fmt.Errorf("thread: ANSWERED: %w", err)
	} else if n == 0 {
		return drop("state")
	}
	craw, _ := json.Marshal(res.cites)
	parent := p.ID
	if p.ParentID != nil {
		parent = *p.ParentID
	}
	ai, err := tq.AskInsertAnswer(ctx, store.AskInsertAnswerParams{CourseID: p.CourseID, ThreadID: p.ThreadID, Body: res.body, Citations: craw,
		Confidence: decimal.NullDecimal{Decimal: res.conf, Valid: true}, ParentID: parent, ReplyToID: p.ID})
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" { // đã có câu AI cho bài này (giao lại / tag hai lần)
			return drop("already")
		}
		return fmt.Errorf("thread: lưu câu AI: %w", err)
	}
	if err := tq.AskRecountReplies(ctx, store.AskRecountRepliesParams{CourseID: p.CourseID, ID: p.ThreadID}); err != nil {
		return fmt.Errorf("thread: đếm lại: %w", err)
	}
	if _, err := outbox.Write(ctx, tx, TopicAIAnswerd, map[string]any{"thread_id": p.ThreadID, "course_id": p.CourseID, "post_id": ai}); err != nil {
		return fmt.Errorf("thread: outbox: %w", err)
	}
	nr, notified := s.askNotify(ctx, tx, cur.AuthorActive, cur.AuthorID, p, ai)
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("thread: commit: %w", err)
	}
	if notified {
		s.Notify.Announce(ctx, nr)
	}
	return s.finish(ctx, jobID, map[string]any{"post_id": p.ID, "ai_post_id": ai, "ask_state": "ANSWERED"})
}
