package chat

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/shopspring/decimal"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/escalation"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/quota"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
)

var (
	errCancelled = errors.New("chat: người dùng bấm Dừng")
	errDrain     = errors.New("chat: gateway đang tắt")
)

// Chữ cố định của đường suy giảm (AC8): KHÔNG dùng câu của gói llm (hứa "giảng viên sẽ xem").
const (
	DegradedNotice   = "Trả lời tạm thời, trích nguyên văn từ tài liệu của lớp."
	DegradedNoContxt = "AI đang gián đoạn. Thử lại sau."
)

type run struct {
	sess store.ChatSession
	user store.ChatMessage
	asst store.ChatMessage
	text string
	busy string // giá trị khoá CHAT_BUSY của lượt này
	free sync.Once
	day  quota.Ticket // lượt của hạn mức ngày đã giữ; hoàn lại nếu lượt này không gọi nhà cung cấp lần nào

	// điền khi start
	cancel context.CancelCauseFunc
	trace  string
}

// start đăng ký kênh huỷ và bộ đệm TRƯỚC khi phát `status{received}` (nhờ vậy PUBLISH huỷ = 0 người nghe nghĩa là không có G), rồi chạy G.
// G dùng ctx tách khỏi request (rớt kết nối không huỷ sinh chữ) nhưng giữ danh tính, trace và hạn StreamMax.
func (s *Service) start(reqCtx context.Context, a Actor, r *run) error {
	base := context.WithoutCancel(reqCtx)
	base = llm.WithIdentity(base, llm.Identity{UserID: &a.UserID, CourseID: &r.sess.CourseID})
	base = llm.WithCallGroup(base, callGroup(a)) // nhóm theo vai lúc gửi, qua mọi lần nhúng / sinh chữ của lượt
	base = privacy.WithSession(base, privacy.NewSession("chat:"+r.sess.ID.String()))
	tctx, tcancel := context.WithTimeout(base, s.c().StreamMax)
	ctx, cancel := context.WithCancelCause(tctx)
	r.cancel = func(err error) { cancel(err); tcancel() }
	r.trace = a.TraceID

	var ps *goredis.PubSub
	if s.Redis != nil {
		sub := s.Redis.Subscribe(ctx, cancelChan(r.asst.ID))
		rctx, rc := context.WithTimeout(ctx, time.Second)
		_, err := sub.Receive(rctx)
		rc()
		if err != nil {
			_ = sub.Close()
		} else {
			ps = sub
		}
	}
	s.emit(ctx, r.asst.ID, r.asst.Attempt, EvStatus, map[string]any{"message_id": r.asst.ID, "stage": "received"})

	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		defer r.cancel(nil)
		if ps != nil {
			defer func() { _ = ps.Close() }()
			go func() {
				select {
				case <-ps.Channel():
					cancel(errCancelled)
				case <-ctx.Done():
				}
			}()
		}
		go func() {
			select {
			case <-s.Drain:
				cancel(errDrain)
			case <-ctx.Done():
			}
		}()
		s.generate(ctx, a, r)
	}()
	return nil
}

type result struct {
	text      string
	runes     int
	resp      *llm.Response
	degraded  bool
	streamErr error
	refusal   string
	sawMarker bool
	source    agent.AnswerSource
}

func (s *Service) generate(ctx context.Context, a Actor, r *run) {
	mid, att := r.asst.ID, r.asst.Attempt
	tc := agent.TrustedContext{UserID: a.UserID, CourseID: r.sess.CourseID, Role: string(a.Role), SessionID: r.sess.ID, TraceID: a.TraceID}
	defer s.release(ctx, a, r)
	ctx, calls := llm.CountCalls(ctx)
	defer func() {
		if calls.Load() == 0 {
			s.refundDay(ctx, r.day)
		}
	}()

	in := s.history(ctx, r, s.RoutingEnabled != nil && s.RoutingEnabled(ctx, tc))
	in.Text, in.DocumentID = r.text, r.sess.DocumentID
	in.OnStage = func(st string) { s.emit(ctx, mid, att, EvStatus, map[string]any{"message_id": mid, "stage": st}) }
	out, err := s.Agent.Respond(ctx, tc, in)
	if err != nil {
		s.fail(ctx, a, r, "", result{}, err)
		return
	}
	intent := string(out.Plan)
	out.Lead = agent.StripReplyMarkers(out.Lead)
	for _, b := range out.Blocks {
		s.emit(ctx, mid, att, EvBlock, b)
	}
	res := result{}
	switch {
	case out.Canned != "": // câu mẫu / cache: cùng khuôn SSE — một token đủ câu
		canned, _ := agent.CutSourceTag(out.Canned)
		res.text = agent.StripReplyMarkers(canned)
		res.sawMarker = res.text != out.Canned
		res.runes = utf8.RuneCountInString(res.text)
		s.emit(ctx, mid, att, EvToken, map[string]any{"off": 0, "t": res.text})
	case out.Stream != nil:
		if out.Lead != "" {
			s.emit(ctx, mid, att, EvToken, map[string]any{"off": 0, "t": out.Lead})
		}
		s.emit(ctx, mid, att, EvStatus, map[string]any{"message_id": mid, "stage": "generating"})
		res = s.pump(ctx, r, out.Stream, out.Lead, out.Policy)
		if res.streamErr != nil || ctx.Err() != nil {
			if out.Policy { // câu quy chế chưa qua kiểm: Dừng / lỗi không lưu phần đã sinh (review #209 C2)
				res.text = out.Lead
			}
			cause := res.streamErr
			if c := context.Cause(ctx); c != nil && (cause == nil || errors.Is(c, errCancelled) || errors.Is(c, errDrain)) {
				cause = c
			}
			s.fail(ctx, a, r, intent, res, cause)
			return
		}
	}
	masked := 0
	if res.resp != nil {
		masked = res.resp.MaskedCurrent
		if res.resp.Degraded || res.degraded {
			res.degraded = true
		}
	}
	text, hits := res.text, out.Hits
	modelText := strings.TrimPrefix(text, out.Lead)
	out.Source = res.source
	if out.Source == "" { // model quên thẻ: chỉ nhận theo nhãn chữ bắt buộc (GeneralKnowledgeLead / MixedLead)
		out.Source = agent.InferSource(modelText)
	}
	if out.Cached {
		out.Source = out.Replay.Source
	}
	if out.Policy && out.Stream != nil && !res.degraded && res.refusal == "" { // chỉ chữ model vừa sinh; câu dựng từ dữ liệu / cache không bắt buộc [n]
		// Quy chế chỉ theo tài liệu có dẫn [n] đúng đoạn; kiến thức chung, phần đoán thêm hay câu không dẫn nguồn → chưa tìm thấy, để giảng viên trả lời (review #209 C2).
		d, src, ok := agent.PolicyAnswer(modelText, out.Source, len(hits))
		if ok {
			question := in.Text
			if out.PolicyPrior != "" {
				question = out.PolicyPrior
			}
			d, ok = agent.PolicyExcerpt(question, d, hits)
		}
		if !ok {
			res.refusal = agent.ReplyNoContext
		} else {
			text, modelText, out.Source = out.Lead+d, d, src
		}
	}
	if out.Source == agent.SourceMixed && !out.Cached {
		if _, _, ok := agent.SplitMixed(modelText); !ok {
			out.Source = agent.SourceGeneral // không tách được phần theo tài liệu: chữ, nguồn và metadata đều theo kiến thức chung (review #209 C3)
		}
	}
	reply := res.refusal
	if reply == "" && out.Source == "" { // có thẻ nguồn thì thẻ quyết, không đoán lời từ chối qua câu chữ (đợt 1)
		reply = agent.RefusalReply(modelText)
	}
	var cites []Citation
	if res.degraded {
		if out.Policy {
			text = DegradedNoContxt // không có lựa chọn hợp lệ; cắt ở 400 chữ có thể bỏ mất ngoại lệ
		} else {
			text, cites = s.extractive(out.Ranked())
		}
		text = out.Lead + agent.StripReplyMarkers(text)
		s.emit(ctx, mid, att, EvNotice, map[string]any{"degraded": true})
		s.emit(ctx, mid, att, EvToken, map[string]any{"off": 0, "t": text})
	} else if reply != "" {
		out.CacheKey = ""
		if reply == agent.ReplyOffTopic || reply == agent.ReplyNoContext {
			text = out.Lead + reply
		}
		if reply == agent.ReplyOffTopic {
			if out.Lead == "" {
				out.Plan, intent = agent.IntentOffTopic, string(agent.IntentOffTopic)
			}
			out.Canned, out.NoContext = reply, false // không nhãn "chưa chắc", nút nhờ vẫn hiện
		} else if reply == agent.ReplyNoContext && res.refusal == "" {
			// Câu cũ (p25) không phân biệt ngoài lớp với thiếu tài liệu. Không tự gửi sang giảng viên khi không có mã.
			out.NoContext = true
		}
	} else if out.Source == agent.SourceRefused && !out.InCourse() {
		// Tầng 3 của prompt: câu không liên quan việc học. Giữ lời model (có gợi ý quay về bài) nhưng xử lý như câu lạc đề: không nhãn "chưa chắc", không ticket, không cache.
		out.CacheKey = ""
		if out.Lead == "" {
			out.Plan, intent = agent.IntentOffTopic, string(agent.IntentOffTopic)
		}
		out.Canned, out.NoContext = modelText, false
		text = agent.StripCitationMarks(text)
	} else if out.Source == agent.SourceGeneral && !out.Cached {
		// Tầng 2: kiến thức chung không có đoạn tài liệu để dẫn. Bỏ mọi [n], không gửi nguồn, và bắt buộc có nhãn "ngoài tài liệu" ở đầu (review #209).
		if g := agent.GeneralReply(modelText); g != "" {
			text = out.Lead + g
		}
		cites = []Citation{}
	} else if out.Source == agent.SourceMixed && !out.Cached {
		// Pha trộn: phần đầu theo tài liệu giữ [n] và nguồn, phần sau có nhãn "ngoài tài liệu" và không có [n] (review #209).
		text, cites = citationsFrom(out.Lead+agent.MixedReply(modelText), hits)
	} else if out.Cached { // dấu [n] trong chữ đã khớp với nguồn lưu kèm
		cites = out.Replay.Citations
	} else {
		text, cites = citationsFrom(text, hits)
	}
	clean := agent.StripReplyMarkers(text)
	res.sawMarker = res.sawMarker || clean != text
	text = clean
	if out.Policy && out.Stream != nil {
		res.text = out.Lead // chữ thô của câu quy chế chưa từng phát: finish lỗi → fail không được ghi nó làm partial (review #209 C2)
	}
	if out.CacheKey != "" && (res.sawMarker || agent.HasRefusalSignal(modelText)) {
		out.CacheKey = ""
	}
	if cites == nil {
		cites = []Citation{}
	}
	if masked > 0 {
		s.emit(ctx, mid, att, EvNotice, map[string]any{"masked": masked})
	}

	fctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	meta := out.Metadata(strings.TrimPrefix(text, out.Lead), s.threshold(fctx, r.sess.CourseID), res.degraded, masked)
	ok, tk, err := s.finish(fctx, a, r, intent, text, cites, out.Blocks, meta)
	if err != nil {
		s.fail(fctx, a, r, intent, res, err)
		return
	}
	if !ok { // bị Dừng / reaper đóng trước: im lặng
		return
	}
	if out.Policy && out.Stream != nil && !res.degraded {
		// Câu quy chế không phát dần: chỉ phát một lần chữ đã qua kiểm, sau khi lưu (AC-D2a-A3 «không phát phần suy đoán rồi mới đính chính»).
		s.emit(fctx, mid, att, EvToken, map[string]any{"off": utf8.RuneCountInString(out.Lead), "t": strings.TrimPrefix(text, out.Lead)})
	}
	if !res.degraded && !meta.LowConfidence && out.CacheKey != "" { // câu "chưa chắc" không được cache để người sau khỏi nhận lại
		if st, ok := s.Agent.(interface {
			StoreAnswer(ctx context.Context, out agent.Outcome, text string, cites []agent.Citation, m agent.ResponseMetadata)
		}); ok {
			st.StoreAnswer(fctx, out, text, cites, meta)
		}
	}
	d := map[string]any{"message_id": mid, "citations": cites, "low_confidence": meta.LowConfidence, "degraded": res.degraded, "ticket": tk}
	if meta.Source != "" {
		d["source"] = string(meta.Source) // tai_lieu | chung | tu_choi: nhãn "ngoài tài liệu" cho câu kiến thức chung
	}
	if s.Log != nil && meta.Source != "" {
		s.Log.InfoContext(fctx, "nguồn câu trả lời", "source", string(meta.Source), "intent", intent, "low_confidence", meta.LowConfidence, "trace_id", r.trace)
	}
	if text != res.text {
		d["content"] = text // đã bỏ [n] không có trong danh sách / thay bằng câu trích
	}
	s.release(fctx, a, r) // nhả TRƯỚC khi báo `done`: client gửi tin kế tiếp ngay khi thấy done không được dính CHAT_BUSY
	s.emit(fctx, mid, att, EvDone, d)
	// Đợt 3: kiểm sau trả lời chạy nền SAU khi sinh viên đã nhận câu trả lời (CHAT_POSTCHECK, mặc định tắt). Chỉ câu model vừa sinh, dựa trên tài liệu.
	if out.Stream != nil && !out.Cached && !res.degraded && len(out.Hits) > 0 && s.PostCheck.Wants(meta.Source) { // không có đoạn tài liệu: không chấm (review #211)
		s.PostCheck.Submit(ctx, agent.PostCheckJob{CourseID: r.sess.CourseID, MessageID: mid, TraceID: r.trace, Source: meta.Source,
			Context: agent.ContextFromHits(out.Hits), Answer: strings.TrimPrefix(text, out.Lead)})
	}
}

// release nhả khoá CHAT_BUSY đúng một lần cho lượt này.
func (s *Service) release(ctx context.Context, a Actor, r *run) {
	r.free.Do(func() { s.releaseBusy(context.WithoutCancel(ctx), a.UserID, r.busy) })
}

// pump đọc luồng sinh chữ: phát `token` (có `off` theo rune), ghi partial_content mỗi FlushEvery khi có thay đổi.
// hold (câu quy chế): đọc hết luồng nhưng không phát token và chỉ lưu partial là phần mở đầu; người gọi phát chữ sau khi kiểm.
func (s *Service) pump(ctx context.Context, r *run, ch <-chan llm.Chunk, lead string, hold bool) result {
	var b strings.Builder
	b.WriteString(lead)
	res := result{runes: utf8.RuneCountInString(lead)}
	tick := time.NewTicker(s.c().FlushEvery)
	defer tick.Stop()
	dirty := false
	var filter agent.ReplyFilter
	var source agent.SourceFilter
	send := func(text string) {
		if !hold {
			s.emit(ctx, r.asst.ID, r.asst.Attempt, EvToken, map[string]any{"off": res.runes, "t": text})
		}
		b.WriteString(text)
		res.runes += utf8.RuneCountInString(text)
		dirty = true
	}
	toFilter := func(text string) { filter.Push(text, send) }
	end := func() result {
		res.source = source.Finish(toFilter)
		res.text = b.String()
		if !res.degraded && (res.resp == nil || !res.resp.Degraded) {
			res.refusal, res.streamErr = filter.Finish(res.text[len(lead):])
		}
		res.sawMarker = filter.SawMarker()
		return res
	}
	flush := func() bool {
		if !dirty {
			return true
		}
		dirty = false
		shown := b.String()
		if hold {
			shown = lead
		}
		n, err := store.New(s.Pool).SetChatPartial(context.WithoutCancel(ctx), store.SetChatPartialParams{ID: r.asst.ID, Attempt: r.asst.Attempt, PartialContent: ptr(shown)})
		return err != nil || n > 0 // 0 hàng = đã bị đóng: dừng
	}
	for {
		select {
		case c, ok := <-ch:
			if !ok {
				return end()
			}
			if c.Err != nil {
				res.streamErr = c.Err
				res.text = b.String()
				return res
			}
			if c.Degraded {
				res.degraded = true
				continue
			}
			source.Push(c.Text, toFilter)
			if c.Done {
				res.resp = c.Response
				return end()
			}
		case <-tick.C:
			if !flush() {
				r.cancel(errCancelled)
			}
		case <-ctx.Done():
			res.text = b.String()
			return res
		}
	}
}

// threshold là courses.escalation_threshold của lớp (đổi có hiệu lực ở tin kế tiếp: đọc mỗi lần). Lỗi đọc → 0,80 (mặc định SRS) thay vì bỏ cả câu trả lời.
func (s *Service) threshold(ctx context.Context, course uuid.UUID) decimal.Decimal {
	c, err := store.New(s.Pool).GetCourse(ctx, course)
	if err != nil {
		return decimal.RequireFromString("0.80")
	}
	return c.EscalationThreshold
}

// finish: một giao dịch — ghi cuối (có điều kiện STREAMING + đúng lượt) + pii_events + ticket tự mở (SRS escalation 4.2.3). 0 hàng → false.
// Lỗi ghi ticket làm lỗi cả giao dịch: không có câu trả lời DONE mà thiếu ticket (mất ticket thầm lặng mới nguy hiểm).
func (s *Service) finish(ctx context.Context, a Actor, r *run, intent, text string, cites []Citation, blocks []agent.Block, meta agent.ResponseMetadata) (bool, *escalation.StudentView, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := store.New(tx)
	cj, _ := json.Marshal(cites)
	bj, _ := json.Marshal(blocks)
	if blocks == nil {
		bj = []byte("[]")
	}
	n, err := q.FinishChatMessage(ctx, store.FinishChatMessageParams{
		ID: r.asst.ID, Attempt: r.asst.Attempt, Content: text, Citations: cj, Blocks: bj, Confidence: meta.Confidence, LowConfidence: meta.LowConfidence,
		NoContext: meta.NoContext, Degraded: meta.Degraded, MaskedCount: int32(meta.MaskedCount), Intent: nonEmpty(intent), TraceID: nonEmpty(r.trace), //nolint:gosec // đếm nhỏ
	})
	if err != nil {
		return false, nil, err
	}
	if n == 0 {
		return false, nil, nil
	}
	if err := q.TouchChatSession(ctx, r.sess.ID); err != nil {
		return false, nil, err
	}
	if meta.MaskedCount > 0 {
		s.piiEvents(ctx, q, a, r)
	}
	var tk *escalation.StudentView
	if esc, origin := meta.ShouldEscalate(agent.Intent(intent)); esc && s.Tickets != nil {
		c, err := s.Tickets.CreateTx(ctx, tx, escalation.CreateInput{
			CourseID: r.sess.CourseID, StudentID: a.UserID, MessageID: r.asst.ID, SessionID: r.sess.ID,
			Origin: store.TicketOrigin(origin), Confidence: meta.Confidence, Auto: true,
		})
		if err != nil {
			return false, nil, err
		}
		if !c.Suppressed {
			v := escalation.ViewOf(c.Ticket)
			tk = &v
		}
	}
	return true, tk, tx.Commit(ctx)
}

// piiEvents ghi MỘT dòng MASKED cho mỗi loại có trong tin của người dùng (chỉ loại + số đếm, không chữ). Lỗi chỉ log: không làm hỏng câu trả lời.
func (s *Service) piiEvents(ctx context.Context, q *store.Queries, a Actor, r *run) {
	if s.PII == nil {
		return
	}
	fs, err := s.PII.Detect(ctx, r.sess.CourseID, r.text)
	if err != nil {
		return
	}
	cnt := map[privacy.Kind]int{}
	for _, f := range fs {
		cnt[f.Kind]++
	}
	for k, n := range cnt {
		if err := q.InsertPIIEvent(ctx, store.InsertPIIEventParams{
			CourseID: r.sess.CourseID, SessionID: &r.sess.ID, UserID: a.UserID, Channel: store.ChatChannelPRIVATE,
			PiiType: store.PiiKind(k), Count: int32(n), Action: store.PiiActionMASKED, //nolint:gosec // đếm nhỏ
		}); err != nil && s.Log != nil {
			s.Log.WarnContext(ctx, "chat: ghi pii_events lỗi", "error", err)
		}
	}
}

func nonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// fail đóng lượt ở FAILED (hoặc CANCELLED khi người dùng bấm Dừng) và phát sự kiện cuối. Mọi lệnh ghi có điều kiện STREAMING + đúng lượt.
func (s *Service) fail(ctx context.Context, a Actor, r *run, intent string, res result, cause error) {
	fctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	q := store.New(s.Pool)
	var partial *string
	if res.text != "" {
		partial = &res.text
	}
	mid, att := r.asst.ID, r.asst.Attempt
	if errors.Is(cause, errCancelled) {
		n, err := q.CancelChatMessage(fctx, store.CancelChatMessageParams{ID: mid, Attempt: att, PartialContent: partial})
		if err == nil && n > 0 {
			s.release(fctx, a, r)
			s.emit(fctx, mid, att, EvError, map[string]any{"code": "CANCELLED", "message": "Đã dừng."})
		}
		return
	}
	code, retry := classify(cause)
	if errors.Is(cause, errDrain) {
		code = "INTERRUPTED"
	}
	n, err := q.FailChatMessage(fctx, store.FailChatMessageParams{ID: mid, Attempt: att, ErrorCode: &code, PartialContent: partial, Intent: nonEmpty(intent), TraceID: nonEmpty(r.trace)})
	if err != nil {
		if s.Log != nil {
			s.Log.ErrorContext(fctx, "chat: ghi FAILED lỗi", "error", err, "code", code)
		}
		return
	}
	if n == 0 {
		return
	}
	if s.Log != nil && code != "OVERLOADED" {
		s.Log.WarnContext(fctx, "chat: lượt sinh thất bại", "code", code, "error", cause)
	}
	s.release(fctx, a, r)
	d := map[string]any{"code": code, "message": errorText(code)}
	if retry > 0 {
		d["retry_after"] = retry
	}
	s.emit(fctx, mid, att, EvError, d)
}

// classify ánh xạ lỗi sang error_code (SRS 4.7.1 bước 11) và thời gian chờ ước tính.
func classify(err error) (string, int) {
	var ov *llm.ErrOverloaded
	switch {
	case errors.As(err, &ov):
		return "OVERLOADED", max(1, int(ov.RetryAfter.Seconds()+0.5))
	case errors.Is(err, llm.ErrNotConfigured):
		return "NOT_CONFIGURED", 0
	case errors.Is(err, privacy.ErrMaskFailed):
		return "MASK_FAILED", 0
	case errors.Is(err, errDrain):
		return "INTERRUPTED", 0
	default:
		return "PROVIDER_ERROR", 0
	}
}

// history: hist đưa vào lời nhắc (không có lượt về dữ liệu cá nhân); prior để nhận ra câu nối tiếp theo luật.
func (s *Service) history(ctx context.Context, r *run, routingOn bool) (in agent.Input) {
	rows, err := store.New(s.Pool).ChatHistory(ctx, store.ChatHistoryParams{SessionID: r.sess.ID, BeforeAt: r.user.CreatedAt, BeforeID: r.user.ID, PageLimit: int32(s.c().History)}) //nolint:gosec // nhỏ
	if err != nil {
		return in
	}
	rows = historyAfterCrisis(rows)
	in.RoutingReady = routingOn
	for _, row := range rows {
		if row.Role == store.ChatRoleUSER {
			if r.user.CreatedAt.Sub(row.CreatedAt) <= 30*time.Minute {
				if row.OtherPerson {
					in.Previous.Discard = true
				} else {
					in.Previous = agent.PreviousTurn{Text: row.Content, Personal: row.Personal}
				}
			}
			break
		}
	}
	in.History, in.Prior = make([]llm.Message, 0, len(rows)), make([]llm.Message, 0, len(rows))
	for i := len(rows) - 1; i >= 0; i-- {
		if routingOn && rows[i].OtherPerson {
			continue
		}
		m := llm.Message{Role: "user", Content: rows[i].Content}
		personal := rows[i].Personal
		if rows[i].Role == store.ChatRoleASSISTANT {
			// JOIN ngoài LIMIT chỉ để xét ranh; không đưa phản hồi rời câu hỏi vào model.
			found := false
			for j := i + 1; j < len(rows); j++ {
				if rows[j].Role == store.ChatRoleUSER && rows[j].ID == rows[i].SourceID {
					found = !routingOn || !rows[j].OtherPerson
					personal = personal || rows[j].Personal
					break
				}
			}
			if !found {
				continue
			}
			m.Role = "assistant"
		}
		in.Prior = append(in.Prior, m)
		if !personal {
			in.History = append(in.History, m)
		}
	}
	return in
}

// Citation là một nguồn được trích [n] trong câu trả lời (định nghĩa chung ở agent: Threads dùng lại).
type Citation = agent.Citation

func citationsFrom(text string, hits []rag.Hit) (string, []Citation) {
	return agent.ExtractCitations(text, hits)
}

func cut(s string, n int) string { return agent.Cut(s, n) }

// extractive dựng câu trả lời suy giảm: ≤ ExtractHits đoạn đầu, mỗi đoạn ≤ ExtractChars ký tự cắt ở ranh giới câu, kèm [n]; không có ngữ cảnh → câu xin lỗi (không bịa).
func (s *Service) extractive(hits []rag.Hit) (string, []Citation) {
	if len(hits) == 0 {
		return DegradedNoContxt, []Citation{}
	}
	k := min(len(hits), s.c().ExtractHits)
	var b strings.Builder
	b.WriteString(DegradedNotice)
	cites := make([]Citation, 0, k)
	for i := range k {
		h := hits[i]
		fmt.Fprintf(&b, "\n\n«%s» [%d]", cut(h.Text, s.c().ExtractChars), i+1)
		cites = append(cites, Citation{N: i + 1, DocumentID: h.DocumentID, Title: h.Title, PageNo: h.PageNo, Snippet: cut(h.Text, 200), Knowledge: h.Knowledge, ThreadID: h.ThreadID})
	}
	return b.String(), cites
}
