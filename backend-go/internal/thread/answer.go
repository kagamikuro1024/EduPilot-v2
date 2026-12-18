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
	"github.com/edupilot/backend-go/internal/platform/outbox"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/quota"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
	"github.com/pgvector/pgvector-go"
)

// Lý do AI bỏ qua (khớp ràng buộc forum_threads_skip_chk).
const (
	SkipNoContext      = "NO_CONTEXT"
	SkipLowScore       = "LOW_SCORE"
	SkipLLMUnavailable = "LLM_UNAVAILABLE"
)

// RegisterKind đăng ký việc `thread.answer` vào jobs.Runner: handler CHỈ XADD vào `stream` rồi trả ErrDeferred —
// không gọi LLM trong consumer outbox tuần tự (nếu không, việc xoá cache roster có thể trễ quá 5 s; SRS 4.9.5).
// stream = ingest.ThreadAnswerStream(THREAD_ANSWER_QUEUE): hàng riêng `ep:thread_ai` (TLR-14), hoặc `ep:ingest` khi lùi (§5.14 bước 2).
// Chọn lúc relay xử lý (không phải lúc ghi outbox) nên cũng chặn việc của giao dịch đang dở.
func RegisterKind(r *jobs.Runner, rdb *appredis.Client, stream string) {
	r.Register(KindAnswer, func(ctx context.Context, j jobs.JobCtx) (any, error) {
		var p struct {
			ThreadID uuid.UUID `json:"thread_id"`
		}
		if err := json.Unmarshal(j.Payload, &p); err != nil || p.ThreadID == uuid.Nil {
			return nil, &jobs.UserError{Code: "NOT_FOUND", Message: "Không tìm thấy câu hỏi."}
		}
		if err := ingest.EnqueueTo(ctx, rdb, stream, j.ID, j.OwnerID, KindAnswer, p.ThreadID); err != nil {
			return nil, err
		}
		return nil, jobs.ErrDeferred
	})
}

// OnCreated là handler outbox `thread.created`: ghi nhận và trả ngay (idempotent). Việc AI trả lời KHÔNG chạy ở đây (consumer outbox tuần tự một goroutine, TLR-9);
// nó đi bằng việc `thread.answer` (`job.enqueue` → XADD ep:ingest). Topic phải có handler: không có thì tin rơi vào dead-letter sau 4 lần.
func OnCreated(context.Context, outbox.Message) error { return nil }

// AnswerHandler là hàm xử lý của consumer ep:ingest cho loại `thread.answer` (cắm vào ingest.Queue.Extra).
func (s *Service) AnswerHandler(ctx context.Context, jobID, owner, threadID uuid.UUID) error {
	return s.Answer(ctx, jobID, owner, threadID)
}

// Answer: AI trả lời MỘT lần mỗi thread, trong việc nền. Idempotent (ai_state != PENDING → bỏ). Không đủ tin cậy → không tự trả lời, ghi SKIPPED + lý do.
// Lỗi tạm thời (LLM / nhúng / truy xuất) trả error để hàng giao lại; ghi nhận 3 lỗi trong cùng vòng đời khóa Redis thì SKIPPED LLM_UNAVAILABLE.
func (s *Service) Answer(ctx context.Context, jobID, owner, threadID uuid.UUID) error {
	q := store.New(s.Pool)
	t, err := q.ThreadAnswerLoad(ctx, threadID)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.finish(ctx, jobID, map[string]any{"thread_id": threadID, "gone": true})
	}
	if err != nil {
		return fmt.Errorf("thread: nạp thread: %w", err)
	}
	if t.HiddenAt != nil || t.AiState != store.ThreadAiStatePENDING {
		return s.finishAnswerState(ctx, jobID, threadID, t.AiState, t.HiddenAt != nil)
	}
	text := t.Title + "\n" + NeutralText(t.Body, t.BodyEscaped)
	intent := agent.DetectIntent(text)
	if intent == agent.IntentCrisis {
		return s.skip(ctx, jobID, t, SkipLowScore) // D60: không gửi nội dung khủng hoảng ra ngoài
	}
	// L33: nhờ làm hộ / sáng tác (kể cả «đóng vai») bị chặn bằng luật của chat TRƯỚC mọi lời gọi: 0 nhúng, 0 decision, 0 sinh chữ, kể cả khi cổng tắt hoặc lỗi.
	lesson := agent.LessonPart(text)
	if lesson == "" {
		return s.skip(ctx, jobID, t, SkipOutOfScope)
	}
	reservation, err := q.ThreadAnswerReservation(ctx, store.ThreadAnswerReservationParams{ThreadID: threadID.String(), Version: t.Version})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("thread: đọc nhóm trần: %w", err)
	}
	// Việc cũ không có nhóm không được lấy phần giữ cho giảng viên.
	group := llm.GroupStudent
	if reservation.CallGroup == string(llm.GroupStaff) {
		group = llm.GroupStaff
	}
	ctx = llm.WithCallGroup(ctx, group)
	ctx = llm.WithIdentity(ctx, llm.Identity{CourseID: &t.CourseID}) // việc nền không có Principal (TLR-8)
	scope := s.startAskScope(ctx, t.CourseID, text, lesson)
	if scope != nil {
		defer scope.Stop()
	}

	var vec []float32
	mixed := lesson != text
	if t.Embedding != nil && !mixed {
		vec = t.Embedding.Slice()
	} else if s.Embed != nil {
		if vec, err = s.Embed(llm.WithSingleDispatch(ctx), lesson); err != nil {
			return s.unavailable(ctx, jobID, t, reservation.QuotaDay, fmt.Errorf("nhúng: %w", err))
		}
		if !mixed {
			v := pgvector.NewVector(vec)
			_ = q.ThreadSetEmbedding(ctx, store.ThreadSetEmbeddingParams{ID: threadID, Version: t.Version, Embedding: &v})
		}
	}
	if t.Embedding != nil || !mixed && len(vec) > 0 {
		_ = q.ThreadSetSimilarOf(ctx, store.ThreadSetSimilarOfParams{ID: threadID, Version: t.Version, MinCosine: SimilarOfMin})
	}
	var hits []rag.Hit
	if mixed {
		intent = agent.DetectIntent(lesson)
	}
	if intent == agent.IntentLibrary {
		if hits, err = s.libraryHits(ctx, t.CourseID, t.AuthorID, lesson); err != nil {
			return s.unavailable(ctx, jobID, t, reservation.QuotaDay, fmt.Errorf("tìm thư viện: %w", err))
		}
	}
	semantic := hits == nil
	if semantic {
		if hits, err = s.retrieve(ctx, rag.Query{CourseID: t.CourseID, Vec: vec, Text: lesson}, lesson); err != nil {
			return s.unavailable(ctx, jobID, t, reservation.QuotaDay, fmt.Errorf("truy xuất: %w", err))
		}
	}
	var sr scopeResult
	got := false
	if scope != nil {
		sr, got = scope.Wait()
	}
	if reason := s.answerSkip(hits, sr, got, semantic); reason != "" {
		return s.skip(ctx, jobID, t, reason)
	}
	if n, err := q.ThreadStartGeneration(ctx, store.ThreadStartGenerationParams{ID: t.ID, Version: t.Version}); err != nil {
		return fmt.Errorf("thread: ghi ai_started_at: %w", err)
	} else if n == 0 {
		return s.settleAnswer(ctx, jobID, t.ID)
	}
	lane := llm.LaneNearRealtime // không chạm làn INTERACTIVE của chat riêng
	regulation := asksRegulation(t.Title, text)
	resp, err := s.LLM.Chat(llm.WithSingleDispatch(ctx), llm.Request{Task: llm.TaskChat, Lane: &lane, Messages: askMessages("", hits, lesson, answerHint(sr, got), regulation)})
	if err != nil || resp.Degraded {
		if err == nil {
			err = errors.New("mọi nhà cung cấp lỗi")
		}
		return s.unavailable(ctx, jobID, t, reservation.QuotaDay, err)
	}
	body, cites, reason, _ := generatedReplyWith(resp.Text, hits, s.Shared != nil, regulation)
	if reason != "" {
		return s.skip(ctx, jobID, t, reason)
	}
	if body, err = s.askRedact(ctx, t.CourseID, body); err != nil {
		return s.unavailable(ctx, jobID, t, reservation.QuotaDay, err)
	}
	if cites == nil {
		cites = []agent.Citation{}
	}
	// Không tự gắn nguồn đầu tiên khi câu trả lời không dẫn [n] nào: nguồn hiển thị phải khớp với chữ (review #209).
	craw, _ := json.Marshal(cites)
	conf := agent.Score(s.Sim.Retrieval(agent.BestCosine(hits)), agent.Groundedness(body, hits)) // cùng công thức với chat (SRS 4.8), không LLM

	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("thread: mở giao dịch: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	tq := store.New(tx)
	current, err := tq.ThreadLock(ctx, store.ThreadLockParams{ID: t.ID, CourseID: t.CourseID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("thread: khoá trước khi lưu AI: %w", err)
	}
	if err != nil || current.DeletedAt != nil || current.HiddenAt != nil || current.AiState != store.ThreadAiStatePENDING {
		if err := tx.Rollback(ctx); err != nil {
			return err
		}
		return s.settleAnswer(ctx, jobID, t.ID)
	}
	if current.Version != t.Version {
		changes, err := tq.ThreadAnswerChanges(ctx, store.ThreadAnswerChangesParams{ThreadID: t.ID.String(), Job: jobID.String(), Version: t.Version})
		if err != nil {
			return fmt.Errorf("thread: kiểm thay đổi khi sinh: %w", err)
		}
		if changes.Replaced {
			return ingest.ErrBusy
		}
		if !changes.Regenerated && text != current.Title+"\n"+NeutralText(current.Body, current.BodyEscaped) {
			// Giao lại cùng tin, không phát HTTP lần hai trong một Answer (S20).
			if err := s.audit(ctx, tq, t.CourseID, nil, "", "forum_thread", t.ID, "thread.answer_regenerate", nil, map[string]any{"job": jobID, "version": current.Version}); err != nil {
				return err
			}
			if err := tx.Commit(ctx); err != nil {
				return err
			}
			return ingest.ErrBusy
		}
		t.Version = current.Version
	}
	if n, err := tq.ThreadMarkAnswered(ctx, store.ThreadMarkAnsweredParams{ID: threadID, Version: t.Version}); err != nil {
		return fmt.Errorf("thread: cập nhật thread: %w", err)
	} else if n == 0 {
		if err := tx.Rollback(ctx); err != nil {
			return fmt.Errorf("thread: đóng giao dịch: %w", err)
		}
		return s.settleAnswer(ctx, jobID, threadID)
	}
	post, err := tq.InsertForumPost(ctx, store.InsertForumPostParams{CourseID: t.CourseID, ThreadID: threadID, Kind: store.PostKindAI, Body: body,
		VerificationState: store.PostVerificationPENDING, Citations: craw, Confidence: decimal.NullDecimal{Decimal: conf, Valid: true}})
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" { // bài AI thứ hai (giao lại): đã có
			return s.finish(ctx, jobID, map[string]any{"thread_id": threadID, "already": true})
		}
		return fmt.Errorf("thread: lưu bài AI: %w", err)
	}
	if _, err := outbox.Write(ctx, tx, TopicAIAnswerd, map[string]any{"thread_id": threadID, "course_id": t.CourseID, "post_id": post.ID}); err != nil {
		return fmt.Errorf("thread: outbox: %w", err)
	}
	nr, notified := s.notify(ctx, tq, t.AuthorID, t.CourseID, threadID, "THREAD_ANSWERED", "AI đã trả lời câu hỏi của bạn", "answered:"+threadID.String())
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("thread: commit: %w", err)
	}
	if notified {
		s.Notify.Announce(ctx, nr)
	}
	return s.finish(ctx, jobID, map[string]any{"thread_id": threadID, "ai_state": "ANSWERED"})
}

// generatedReply giữ riêng mã ngoài phạm vi; từ chối vì thiếu bằng chứng không phải lạc đề.
//
// Đợt 1 (docs/ai-review §5.1): prompt chung kết thúc bằng thẻ <nguon>…</nguon>. Kênh công khai giữ cách cũ là chỉ đăng câu có nguồn tài liệu:
// tu_choi = ngoài phạm vi (như [OUTSIDE]), chung = có liên quan môn nhưng tài liệu không có (như [NO_EVIDENCE]) → để giảng viên trả lời.
func generatedReply(text string, hits []rag.Hit) (string, []agent.Citation, string) {
	body, cites, reason, _ := generatedReplyWith(text, hits, false, false)
	return body, cites, reason
}

// asksRegulation: một trong các chữ người dùng (tiêu đề, thân, bài @AI, bài trong nhánh) hỏi quy chế / quy định của lớp. Quy chế chỉ theo tài liệu lớp.
func asksRegulation(parts ...string) bool {
	for _, p := range parts {
		if agent.AsksRegulation(p) {
			return true
		}
	}
	return false
}

// generatedReplyWith: allowGeneral (đợt 3, THREAD_AI_SHARED_PIPELINE) đăng cả câu kiến thức chung như chat riêng — mở đầu bằng GeneralKnowledgeLead,
// không dẫn nguồn — thay vì bỏ cho giảng viên. general=true khi câu đăng là kiến thức chung.
// regulation (câu hỏi quy chế ở bất kỳ phần nào của ngữ cảnh): đóng hẳn, không kiến thức chung, không pha trộn; chỉ câu theo tài liệu có [n] hợp lệ được đăng.
func generatedReplyWith(text string, hits []rag.Hit, allowGeneral, regulation bool) (string, []agent.Citation, string, bool) {
	text, src := agent.CutSourceTag(text)
	if strings.TrimSpace(text) == "" {
		return "", nil, SkipLLMUnavailable, false
	}
	switch src {
	case agent.SourceRefused:
		return "", nil, SkipOutOfScope, false
	case agent.SourceGeneral: // gồm cả câu thiếu thẻ mà mở đầu bằng GeneralKnowledgeLead (CutSourceTag nhận nhãn này)
		if !allowGeneral || regulation {
			return "", nil, SkipNoContext, false
		}
		return generalReply(text)
	case agent.SourceMixed:
		if regulation {
			return "", nil, SkipNoContext, false
		}
		return mixedReply(text, hits, allowGeneral)
	}
	body, cites, reason := docReply(text, hits, regulation)
	return body, cites, reason, false
}

// mixedReply: phần theo tài liệu giữ [n] và nguồn. Chỉ nhận khi hai phần tách rõ bằng đúng một dòng MixedLead (không đoán chỗ cắt, không đổi sang kiến thức chung).
// Không bật đường chung thì chỉ đăng phần theo tài liệu; bật thì đăng cả phần thêm, có nhãn riêng và không [n] (review #209).
func mixedReply(text string, hits []rag.Hit, allowGeneral bool) (string, []agent.Citation, string, bool) {
	docs, extra, ok := agent.SplitMixed(text)
	if !ok || !strings.Contains(text, agent.MixedLead) || strings.Contains(extra, agent.MixedLead) || agent.HasRefusalSignal(extra) {
		return "", nil, SkipNoContext, false
	}
	body, cites, reason := docReply(docs, hits, false)
	if reason != "" || !allowGeneral || extra == "" {
		return body, cites, reason, false
	}
	return body + "\n\n" + agent.MixedLead + "\n\n" + extra, cites, "", false
}

// generalReply: câu tầng 2 của prompt — bỏ dấu [n] (không có nguồn), bảo đảm có câu mở đầu để người đọc biết đây không phải tài liệu lớp.
func generalReply(text string) (string, []agent.Citation, string, bool) {
	var filtered strings.Builder
	var filter agent.ReplyFilter
	filter.Push(text, func(s string) { filtered.WriteString(s) })
	if _, err := filter.Finish(filtered.String()); err != nil {
		return "", nil, SkipLLMUnavailable, false
	}
	if filter.SawMarker() || agent.HasRefusalSignal(filtered.String()) || strings.Contains(text, "[OUTSIDE]") {
		return "", nil, SkipNoContext, false
	}
	body := agent.GeneralReply(filtered.String())
	if body == "" || strings.TrimSpace(strings.TrimPrefix(body, agent.GeneralKnowledgeLead)) == "" {
		return "", nil, SkipLLMUnavailable, false
	}
	return body, nil, "", true
}

// docReply: câu dựa trên tài liệu (có thẻ tai_lieu hoặc model không ghi thẻ). Thẻ không thay được nguồn: chỉ đăng khi có dẫn [n] trỏ đúng đoạn.
func docReply(text string, hits []rag.Hit, regulation bool) (string, []agent.Citation, string) {
	var filtered strings.Builder
	var filter agent.ReplyFilter
	filter.Push(text, func(s string) { filtered.WriteString(s) })
	if _, err := filter.Finish(filtered.String()); err != nil {
		return "", nil, SkipLLMUnavailable
	}
	if strings.Contains(text, "[OUTSIDE]") {
		return "", nil, SkipOutOfScope
	}
	if filter.SawMarker() || agent.HasRefusalSignal(filtered.String()) {
		return "", nil, SkipNoContext
	}
	text = strings.TrimSpace(filtered.String())
	if regulation {
		checked, ok := agent.PolicyExcerpt(text, hits)
		if !ok {
			return "", nil, SkipNoContext
		}
		text = checked
	}
	body, cites := agent.ExtractCitations(text, hits)
	if strings.Contains(body, "[OUTSIDE]") {
		return "", nil, SkipOutOfScope
	}
	if agent.StripReplyMarkers(body) != body {
		return "", nil, SkipNoContext
	}
	if strings.TrimSpace(body) == "" {
		return "", nil, SkipLLMUnavailable
	}
	if len(cites) == 0 {
		// Không dẫn đoạn nào = không biết câu trả lời có dựa vào tài liệu không (thẻ tai_lieu cũng có thể sai). Kênh công khai không đăng câu chưa chắc có nguồn (review #209).
		return "", nil, SkipNoContext
	}
	return body, cites, ""
}

// libraryHits: câu hỏi hỏi tài liệu («có tài liệu nào về X») chạy tool search_library của kênh công khai (cùng bộ lọc với chat riêng: chỉ tài liệu sinh viên được thấy, không đáp án)
// và dùng kết quả làm nguồn thay cho truy xuất ngữ nghĩa. nil = không áp dụng / tool không có kết quả → đi đường truy xuất thường.
func (s *Service) libraryHits(ctx context.Context, course, author uuid.UUID, text string) ([]rag.Hit, error) {
	if s.Public == nil {
		return nil, nil
	}
	args, _ := json.Marshal(agent.LibraryArgs{Query: text})
	res, err := s.Public.Run(ctx, "search_library", agent.TrustedContext{UserID: author, CourseID: course, Role: "STUDENT"}, args)
	if err != nil {
		return nil, err
	}
	rows, _ := res.Facts["results"].([]map[string]any)
	var hits []rag.Hit
	for _, m := range rows {
		id, ok := m["document_id"].(uuid.UUID)
		if !ok {
			continue
		}
		title, _ := m["title"].(string)
		snippet, _ := m["snippet"].(string)
		h := rag.Hit{DocumentID: id, Title: title, Text: strings.TrimSpace(title + ". " + snippet), Cosine: 1, Score: 1} // khớp từ khoá tất định: không có độ tương đồng ngữ nghĩa
		if pn, ok := m["page_no"].(int32); ok && pn > 0 {
			p := int(pn)
			h.PageNo = &p
		}
		hits = append(hits, h)
	}
	return hits, nil
}

// unavailable: thử lại cho đến khi Redis ghi nhận đủ lỗi tạm trong vòng đời khóa, không đếm số HTTP xuyên crash hoặc hết TTL.
func (s *Service) unavailable(ctx context.Context, jobID uuid.UUID, t store.ThreadAnswerLoadRow, day string, cause error) error {
	var ticket quota.Ticket
	if day != "" {
		ticket = quota.Ticket(appredis.Key("quota", s.daily().Name, day, t.AuthorID.String()))
	}
	if errors.Is(cause, llm.ErrDailyCap) {
		return s.settleSkip(ctx, jobID, t, SkipLLMUnavailable, ticket, true)
	}
	st, err := store.New(s.Pool).ThreadAnswerStatus(ctx, t.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.finish(ctx, jobID, map[string]any{"thread_id": t.ID, "gone": true})
	}
	if err != nil {
		return fmt.Errorf("thread: kiểm lại nguồn AI: %w", err)
	}
	if st.Version != t.Version || st.HiddenAt != nil || st.AiState != store.ThreadAiStatePENDING {
		return s.finishAnswerState(ctx, jobID, t.ID, st.AiState, st.HiddenAt != nil)
	}
	n := 1
	if s.Redis != nil {
		k := appredis.Key("thread", "ans", t.ID.String(), strconv.FormatInt(int64(t.Version), 10))
		if v, err := s.Redis.Incr(ctx, k).Result(); err == nil {
			n = int(v)
			_ = s.Redis.Expire(ctx, k, time.Hour).Err()
		}
	}
	if n >= maxAnswerTries {
		if s.Log != nil {
			s.Log.WarnContext(ctx, "thread: AI không trả lời được, bỏ qua", "thread_id", t.ID.String(), "error", cause.Error())
		}
		return s.settleSkip(ctx, jobID, t, SkipLLMUnavailable, ticket, true)
	}
	return fmt.Errorf("thread: AI trả lời lần %d: %w", n, cause)
}

func (s *Service) skip(ctx context.Context, jobID uuid.UUID, t store.ThreadAnswerLoadRow, reason string) error {
	return s.settleSkip(ctx, jobID, t, reason, "", false)
}

func (s *Service) settleSkip(ctx context.Context, jobID uuid.UUID, t store.ThreadAnswerLoadRow, reason string, ticket quota.Ticket, refund bool) error {
	n, err := store.New(s.Pool).ThreadAnswerSkip(ctx, store.ThreadAnswerSkipParams{ID: t.ID, Version: t.Version, Reason: &reason, ClearStarted: refund})
	if err != nil {
		return fmt.Errorf("thread: ghi SKIPPED: %w", err)
	}
	if n == 0 {
		return s.settleAnswer(ctx, jobID, t.ID)
	}
	s.refundDay(ctx, ticket)
	return s.finish(ctx, jobID, map[string]any{"thread_id": t.ID, "ai_state": "SKIPPED", "reason": reason})
}

// settleAnswer chạy ngoài tx khi CAS thua. PENDING còn hiện thì giữ cùng tin Redis cho bản mới.
func (s *Service) settleAnswer(ctx context.Context, jobID, threadID uuid.UUID) error {
	st, err := store.New(s.Pool).ThreadAnswerStatus(ctx, threadID)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.finish(ctx, jobID, map[string]any{"thread_id": threadID, "gone": true})
	}
	if err != nil {
		return fmt.Errorf("thread: kiểm lại nguồn AI: %w", err)
	}
	return s.finishAnswerState(ctx, jobID, threadID, st.AiState, st.HiddenAt != nil)
}

func (s *Service) finishAnswerState(ctx context.Context, jobID, threadID uuid.UUID, state store.ThreadAiState, hidden bool) error {
	if hidden {
		return s.finish(ctx, jobID, map[string]any{"thread_id": threadID, "hidden": true})
	}
	if state == store.ThreadAiStatePENDING {
		return ingest.ErrBusy
	}
	return s.finish(ctx, jobID, map[string]any{"thread_id": threadID, "ai_state": state})
}

func (s *Service) finish(ctx context.Context, jobID uuid.UUID, result any) error {
	if s.Run == nil || jobID == uuid.Nil {
		return nil
	}
	return s.Run.Complete(ctx, jobID, result)
}
