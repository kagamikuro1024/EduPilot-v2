package main

import (
	"context"
	"github.com/edupilot/backend-go/internal/calendar"
	"time"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/assignment"
	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/course"
	"github.com/edupilot/backend-go/internal/crm"
	"github.com/edupilot/backend-go/internal/escalation"
	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/grade"
	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/httpapi/sse"
	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/insight"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/judge"
	"github.com/edupilot/backend-go/internal/knowledge"
	"github.com/edupilot/backend-go/internal/llm/budget"
	"github.com/edupilot/backend-go/internal/mail"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	"github.com/edupilot/backend-go/internal/practice"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/submission"
	"github.com/edupilot/backend-go/internal/thread"
	"github.com/edupilot/backend-go/internal/today"
)

// newRegistry dựng bảng topic → handler của worker. Thêm việc nghiệp vụ = thêm MỘT dòng
// `reg.Register("<topic>", <handler>)` ở đây; handler phải idempotent theo Message.ID.
// Loại việc dài (`kind` của bảng jobs) thì đăng ký vào runner, không phải topic mới.
func newRegistry(d Deps) *outbox.Registry {
	reg := outbox.NewRegistry()
	pub := sse.NewPublisher(d.Redis, d.Cfg.SSEBufferMaxLen, d.Cfg.SSEBufferTTL)
	nt := notify.New(d.DB, pub, d.Log) // MỘT cửa tạo thông báo (SRS escalation 4.4): ghi dòng + đẩy SSE tới chuông
	runner := jobs.NewRunner(d.DB, pub, clock.Real{}, d.Log)
	reg.Register(jobs.TopicEnqueue, runner.HandleMessage)
	ew := &exam.Worker{Pool: d.DB, Svc: &exam.Service{Pool: d.DB, Blob: d.Blob, Integrity: exam.IntegrityConfig{SimilarityMinPermille: d.Cfg.SimilarityMinPermille, SimilarityCapPermille: d.Cfg.SimilarityCapPermille}}, Sandbox: d.Sandbox, LLM: d.LLM, Log: d.Log, Hints: questionHints(d)}
	if bs, ok := d.Blob.(submission.BlobAPI); ok {
		(&submission.Service{Pool: d.DB, Redis: d.Redis, Blob: bs, Clock: clock.Real{}, Log: d.Log}).RegisterZip(runner) // submission.zip (US-P7-04)
	}
	if d.LLM != nil {
		det := &privacy.Detector{Roster: &privacy.Roster{Src: privacy.StoreRoster{Pool: d.DB}, Redis: d.Redis, Log: d.Log}}
		(&insight.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log, LLM: d.LLM, Det: det, Notify: nt, EmbedPause: 400 * time.Millisecond}).Register(runner) // insight.knowledge_gap (US-P10-04)
		(&practice.Worker{Pool: d.DB, Exam: &exam.Service{Pool: d.DB}, LLM: d.LLM, Hints: questionHints(d)}).Register(runner)                                  // question.extract, question.generate (US-P9-02, US-P9-03)
	}
	ew.Register(runner)                                                     // code.verify_reference, question.suggest (US-PE-03)
	(&grading.Service{Pool: d.DB, LLM: d.LLM, Log: d.Log}).Register(runner) // grade_scheme.extract (US-P6-03)
	if ts := newTeamsSync(d); ts != nil {
		ts.Register(runner) // teams.sync: Đồng bộ từ Teams (US-P7-11)
	}
	if ys := newImapSyncer(d); ys != nil {
		ys.Register(runner) // imap.sync: Đồng bộ ngay (US-P7-05)
	}
	if gq := newGradingQueue(d); gq != nil {
		gq.RegisterBatch(runner) // grading.batch: chỉ XADD ep:grading (US-P7-07); chấm chạy ở consumer ep:grading
	}
	if d.Redis != nil {
		grading.RegisterReflect(runner, d.Redis.Client) // grading.reflect (10.6): chỉ XADD ep:grading.reflect; rút lưu ý chạy ở consumer riêng
	}
	// Sự kiện chưa có bên tiêu thụ ở sprint 6 (P4 thông báo gộp, P10 cảnh báo ngân sách): vẫn PHẢI có handler ghi nhận — thiếu thì tin dead-letter sau 4 lần (TestEveryEmittedTopicHasHandler).
	ack := func(context.Context, outbox.Message) error { return nil }
	reg.Register(budget.TopicWarn, ack)
	// thread.answer / thread.ask_ai: chỉ XADD (US-P3-06). Nguồn thread.answer theo THREAD_ANSWER_QUEUE (mặc định ep:thread_ai; lùi = ep:ingest, §5.14); thread.ask_ai luôn ep:thread_ai.
	// Phải đăng ký thread.ask_ai cả khi `@AI` tắt: việc đã nhận vẫn chạy (S16).
	answerStream, err := ingest.ThreadAnswerStream(d.Cfg.ThreadAnswerQueue)
	if err != nil { // config.Load đã chặn giá trị sai; về hàng cũ là hàng worker nào cũng đọc
		d.Log.Error("THREAD_ANSWER_QUEUE sai, dùng ep:ingest", "error", err.Error())
		answerStream = ingest.StreamName
	}
	thread.RegisterKind(runner, d.Redis, answerStream)
	thread.RegisterAskKind(runner, d.Redis)
	ingest.RegisterKinds(runner, d.Redis) // document.ingest / reindex / reindex_all: chỉ XADD ep:ingest (US-P8-01), không gọi docling trong consumer outbox
	mh := &mail.Handler{Pool: d.DB, Clock: clock.Real{}, Sender: mail.SMTP{Cfg: d.Cfg}, Cfg: d.Cfg, Log: d.Log, Resolvers: map[string]mail.Resolver{}}
	thread.MailResolver{PublicURL: d.Cfg.AppPublicURL}.Register(mh.Resolvers)
	assignment.MailResolver{PublicURL: d.Cfg.AppPublicURL}.Register(mh.Resolvers) // assignment_feedback: chi tiết dựng lúc gửi
	escalation.MailResolver{PublicURL: d.Cfg.AppPublicURL}.Register(mh.Resolvers) // nội dung thư ticket đọc lúc gửi, payload chỉ có định danh
	reg.Register(mail.Topic, mh.Handle)
	cn := &course.Notifier{Pool: d.DB, AppPublicURL: d.Cfg.AppPublicURL, Log: d.Log, Notify: nt}
	// "Hôm nay": mỗi sự kiện xoá cache của người bị ảnh hưởng (US-P2-11). Ba topic đã có thông báo được nối chuỗi.
	inv := today.Invalidator{Pool: d.DB, Redis: d.Redis, Log: d.Log}
	reg.Register(grading.TopicGuidanceChanged, inv.Handle) // lưu ý chấm đổi (10.6): xoá cache «Hôm nay» của giảng viên + TA
	reg.Register(course.TopicAssigned, outbox.Chain(cn.HandleAssigned, inv.Handle))
	reg.Register(course.TopicJoinRequested, outbox.Chain(cn.HandleJoinRequested, inv.Handle))
	roster := &privacy.Roster{Redis: d.Redis, Log: d.Log}
	reg.Register(course.TopicJoinDecided, outbox.Chain(roster.Invalidate, cn.HandleJoinDecided, inv.Handle)) // duyệt ⇒ SV mới vào từ điển PII ngay (DEF-R6-02); xoá cache đứng đầu để thông báo lỗi không làm trễ
	en := &exam.Notifier{Pool: d.DB, Log: d.Log, Notify: nt}
	reg.Register(exam.TopicExamScheduled, outbox.Chain(en.HandleScheduled, inv.Handle)) // US-PE-04: thông báo lịch + xoá cache "Hôm nay"
	reg.Register(exam.TopicExamUnscheduled, outbox.Chain(en.HandleUnscheduled, inv.Handle))
	for _, t := range []string{exam.TopicExamOpened, exam.TopicExamClosed, exam.TopicAttemptStarted, exam.TopicAttemptSubmitted, exam.TopicSimilarityDone, exam.TopicSimilarityReviewed, exam.TopicQuestionReviewed, course.TopicChanged, auth.TopicUserVerified, calendar.TopicChanged} {
		reg.Register(t, inv.Handle)
	}
	// Threads (US-P3-08): thread mới / quyết định về bài AI đổi việc AI_CONFIRM của Staff → xoá cache "Hôm nay". Việc AI trả lời đi bằng `job.enqueue` → ep:thread_ai (không chạy trong consumer outbox này).
	reg.Register(thread.TopicCreated, outbox.Chain(thread.OnCreated, inv.Handle))
	// Kiểm duyệt Threads (US-P4-06, SRS 4.11): đếm lại hai dòng gộp của Staff, chuông chủ bài, vô hiệu "Hôm nay" — việc DB thuần trước, `inv.Handle` cuối.
	tn := &thread.Notifier{Q: store.New(d.DB), Notify: nt}
	reg.Register(thread.TopicPostDecided, outbox.Chain(tn.HandleAIPending, inv.Handle))
	reg.Register(thread.TopicAIAnswerd, outbox.Chain(tn.HandleAIPending, inv.Handle))
	reg.Register(thread.TopicEdited, outbox.Chain(tn.HandleAIPending, inv.Handle))
	reg.Register(thread.TopicReported, outbox.Chain(tn.HandleReported, inv.Handle))
	reg.Register(thread.TopicHidden, outbox.Chain(tn.HandleHidden, inv.Handle))
	reg.Register(thread.TopicUnhidden, outbox.Chain(tn.HandleUnhidden, inv.Handle))
	reg.Register(thread.TopicDeleted, outbox.Chain(tn.HandleDeleted, inv.Handle))
	reg.Register(grade.TopicFinalized, (&grade.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log, Notify: nt}).HandleFinalized) // US-P6-08: chốt điểm → GRADE_FINALIZED / GRADE_CHANGED (chỉ chuông)
	reg.Register(practice.TopicUpdated, inv.Handle)                                                                               // US-P9-09: luyện / nộp lượt → PRACTICE_WEAK_TOPIC biến mất
	reg.Register(grade.TopicSchemeConfirmed, inv.Handle)                                                                          // US-P6-05: xác nhận công thức → GRADE_SCHEME_UNCONFIRMED biến mất
	asg := &assignment.Service{Pool: d.DB, Log: d.Log, Notify: nt}
	reg.Register(assignment.TopicPublished, outbox.Chain(asg.HandlePublished, inv.Handle))                                    // US-P7-02: công bố bài → chuông ASSIGNMENT_PUBLISHED + xoá cache "Hôm nay"
	reg.Register(assignment.TopicUpdated, outbox.Chain(asg.HandleUpdated, inv.Handle))                                        // đổi hạn / quy tắc muộn → tính lại khoản trừ muộn + xoá cache
	reg.Register(assignment.TopicResultPublished, outbox.Chain(asg.HandleResultPublished, inv.Handle))                        // US-P7-09: công bố → chuông GRADE_PUBLISHED + thư nhận xét (cùng giao dịch) + xoá cache "Hôm nay"
	reg.Register(assignment.TopicAppealCreated, outbox.Chain(asg.HandleAppealCreated, inv.Handle))                            // US-P7-10: phúc khảo mới → chuông gộp TEACHER + xoá cache "Hôm nay"
	reg.Register(assignment.TopicAppealDecided, outbox.Chain(asg.HandleAppealDecided, inv.Handle))                            // quyết định → chuông + thư cho sinh viên, đếm lại chuông gộp
	reg.Register(submission.TopicResolved, inv.Handle)                                                                        // US-P7-04: gán tay / bỏ qua → xoá cache "Hôm nay"
	reg.Register(submission.TopicCreated, inv.Handle)                                                                         // US-P7-03: bài nộp mới → xoá cache "Hôm nay" của Staff (hàng đợi chấm do US-P7-07 nối thêm)
	reg.Register(crm.TopicRiskUpdated, inv.Handle)                                                                            // US-P5-04: job at-risk xong → STUDENT_ATTENTION + khối attention của Hôm nay (≤ 60 s)
	reg.Register(crm.TopicSettingsChanged, (&crm.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log}).HandleSettingsChanged) // US-P5-04: đổi ngưỡng → tính lại riêng lớp đó
	reg.Register(crm.TopicAttendanceSaved, inv.Handle)                                                                        // US-P5-02: lưu điểm danh → mục SESSION_UNMARKED của Hôm nay biến mất ≤ 60 s
	// Escalation (US-P4-01/02): ticket mới → đếm lại + gộp thông báo TICKET_NEW (SSE tới chuông) rồi xoá cache "Hôm nay". Thư nối chuỗi ở US-P4-04.
	esc := &escalation.Notifier{Pool: d.DB, Notify: nt, Log: d.Log, Gate: escalation.MailGate{Redis: d.Redis, Clock: clock.Real{}, Window: d.Cfg.MailTicketNewCoalesce}, Clock: clock.Real{}}
	reg.Register(escalation.TopicCreated, outbox.Chain(esc.HandleCreated, inv.Handle))
	for _, t := range []string{escalation.TopicClaimed, escalation.TopicReleased, escalation.TopicFollowup} {
		reg.Register(t, outbox.Chain(esc.HandleRecount, inv.Handle))
	}
	reg.Register(escalation.TopicClosed, outbox.Chain(esc.HandleClosed, inv.Handle))
	reg.Register(escalation.TopicAnswered, outbox.Chain(esc.HandleAnswered, inv.Handle))
	reg.Register(escalation.TopicSLAReminder, outbox.Chain(esc.HandleSLAReminder, inv.Handle))
	reg.Register(escalation.TopicSLAEscalated, outbox.Chain(esc.HandleSLAEscalated, inv.Handle))
	reg.Register(escalation.TopicCourseStall, outbox.Chain(esc.HandleCourseStalled, inv.Handle))
	// Từ điển PII (US-P3-02): thành viên đổi / nhập danh sách → xoá ep:roster:{course} ngay sau xoá cache "Hôm nay". Cùng topic nên phải Chain.
	for _, t := range []string{course.TopicMemberChanged, course.TopicRosterImport} {
		reg.Register(t, outbox.Chain(inv.Handle, roster.Invalidate))
	}
	// Tài liệu (US-P8-01): đổi / xoá → tăng ep:rag:ver:{course}; việc đọc dài chạy ở consumer ep:ingest riêng nên không làm trễ việc này.
	bump := rag.BumpVersion(d.Redis)
	reg.Register(ingest.TopicDocumentChanged, outbox.Chain(inv.Handle, bump, (&grade.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log}).HandleDocumentChanged)) // US-P6-05: tài liệu đổi → tính lại số mục chưa rõ của bản nháp (#16)
	reg.Register("document.deleted", bump)
	ks := &knowledge.Syncer{Pool: d.DB, Embed: agent.NewEmbedder(d.LLM, d.Redis), Timeout: d.Cfg.KnowledgeEmbedTimeout}
	reg.Register(knowledge.TopicSync, ks.Handle) // US-P4-05: nhúng đoạn tri thức (một Embed, ngoài Chain) → document.changed
	if d.Judge != nil {
		reg.Register(judge.TopicEnqueue, d.Judge.HandleEnqueue) // XADD tín hiệu chấm rồi đặt enqueued_at (US-PE-02)
	}
	rn := &exam.ResultNotifier{Pool: d.DB, SSE: pub, Log: d.Log, Notify: nt}
	reg.Register(exam.TopicAttemptGraded, outbox.Chain(rn.HandleGraded, inv.Handle)) // US-PE-08
	reg.Register(exam.TopicPublished, outbox.Chain(rn.HandlePublished, inv.Handle))
	reg.Register(exam.TopicRegraded, outbox.Chain(rn.HandleRegraded, inv.Handle))
	reg.Register(exam.TopicAppealCreated, outbox.Chain(rn.HandleAppealCreated, inv.Handle))
	reg.Register(exam.TopicAppealAnswered, outbox.Chain(rn.HandleAppealAnswered, inv.Handle))
	reg.Register(exam.TopicHold, inv.Handle)
	cnf := &exam.CodeNotifier{Pool: d.DB, SSE: pub, Log: d.Log, Svc: ew.Svc}
	reg.Register(judge.TopicDone, cnf.HandleDone) // US-PE-06: kết quả chạy thử / nộp → SSE `exam.run` / `exam.submission` tới chủ bản nộp
	registerTestKinds(runner)
	return reg
}

// questionHints dựng khối «Tránh…» cho hai đường sinh câu hỏi (M6); không có ảnh chụp cờ thì không khối.
func questionHints(d Deps) *exam.Hints {
	if d.llmRT == nil || d.llmRT.Guidance == nil {
		return nil
	}
	return &exam.Hints{Gate: d.llmRT.Guidance, MinRejects: d.Cfg.QuestionHintsMinRejects, WindowDays: d.Cfg.QuestionHintsWindowDays}
}
