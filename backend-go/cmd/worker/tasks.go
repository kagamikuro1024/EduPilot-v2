package main

import (
	"context"
	"os"
	"time"

	"github.com/edupilot/backend-go/internal/activity"
	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/attendance"
	"github.com/edupilot/backend-go/internal/calendar"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/crm"
	"github.com/edupilot/backend-go/internal/decision"
	"github.com/edupilot/backend-go/internal/escalation"
	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/grade"
	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/httpapi/sse"
	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/judge"
	"github.com/edupilot/backend-go/internal/library"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/observability"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	"github.com/edupilot/backend-go/internal/practice"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/submission"
	"github.com/edupilot/backend-go/internal/thread"
	"github.com/google/uuid"
)

// Task là một việc nền chạy tới khi ctx bị huỷ (relay outbox, consumer Stream…).
// Task tự quản vòng lặp và span gốc của mình; trả về khi ctx huỷ để worker tắt trong ≤ 10 s.
type Task interface {
	Name() string
	Run(ctx context.Context) error
}

// newTasks trả relay + consumer outbox (US-PG-02): relay xếp hàng dòng tới hạn vào Stream
// `outbox.dispatch`, consumer chạy handler đăng ký trong newRegistry.
func newTasks(d Deps) []Task {
	od := outbox.Deps{Pool: d.DB, Redis: d.Redis, Log: d.Log, Clock: clock.Real{}, Cfg: d.Cfg}
	tasks := []Task{outbox.NewRelay(od), outbox.NewConsumer(od, newRegistry(d))}
	nt := notify.New(d.DB, sse.NewPublisher(d.Redis, d.Cfg.SSEBufferMaxLen, d.Cfg.SSEBufferTTL), d.Log) // một cửa thông báo: ghi + đẩy SSE
	name := "worker"
	if d.Judge != nil {
		name = d.Judge.Name // cùng tên với bộ lập lịch của hàng chấm: hai bộ cùng tiến trình chung một khoá leader
	}
	tasks = append(tasks, examTickTask{&exam.Ticker{Svc: &exam.Service{Pool: d.DB, Clock: clock.Real{}, Jobs: jobs.NewService(d.DB), Attempt: exam.AttemptConfig{Grace: time.Duration(d.Cfg.ExamGraceSeconds) * time.Second}, Redis: d.Redis}, Redis: d.Redis, Log: d.Log, Name: name, Every: d.Cfg.ExamTickInterval}})
	tasks = append(tasks, reminderTask{&calendar.Reminder{Svc: &calendar.Service{Pool: d.DB, Redis: d.Redis, Clock: clock.Real{}, PublicURL: d.Cfg.AppPublicURL, Log: d.Log}, Name: name, Every: d.Cfg.ReminderTick, Lead: d.Cfg.ReminderLead, Log: d.Log, Notify: nt}})
	tasks = append(tasks, slaTask{&escalation.SLAJob{Svc: &escalation.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log, Notify: nt, Cfg: escalation.ConfigFrom(d.Cfg)}, Redis: d.Redis, Name: name, Every: d.Cfg.TicketSLATick, Log: d.Log}})
	da := &decision.Alerter{Pool: d.DB, Notify: nt, Redis: d.Redis, Name: name, Every: d.Cfg.DecisionAlertTick, Dedupe: d.Cfg.DecisionAlertDedupe, Log: d.Log}
	if d.llmRT != nil && d.llmRT.Gateway != nil {
		da.Quota = d.llmRT.Gateway.DecisionQuota // worker không dựng được cổng LLM thì không báo hạn mức
		da.SystemCap = d.llmRT.Gateway.DailyCapUsage
	}
	tasks = append(tasks, decisionAlertTask{da})
	tasks = append(tasks, rollupTask{&activity.RollupJob{Svc: &activity.Service{Pool: d.DB, Redis: d.Redis, Clock: clock.Real{}, Log: d.Log}, Redis: d.Redis, Name: name, Every: d.Cfg.RollupTick, Log: d.Log}})
	tasks = append(tasks, riskTask{&crm.RiskJob{Svc: &crm.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log}, Redis: d.Redis, Name: name, At: d.Cfg.RiskJobAt, Every: time.Minute, Log: d.Log}})
	attSvc := &attendance.Service{Pool: d.DB, Redis: d.Redis, Clock: clock.Real{}, Log: d.Log, Cfg: d.Cfg.Attendance}
	tasks = append(tasks, attSweepTask{&attendance.SweepJob{Svc: attSvc, Log: d.Log}}, attPurgeTask{&attendance.PurgeJob{Svc: attSvc, Redis: d.Redis, Name: name, Log: d.Log}})
	tasks = append(tasks, practiceCloseTask{&practice.CloseJob{Svc: &practice.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log}, Every: time.Minute, Log: d.Log}})
	tasks = append(tasks, gradeRemindTask{&grade.ReminderJob{Svc: &grade.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log, Notify: nt}, Redis: d.Redis, Name: name, Every: time.Minute, Log: d.Log}})
	if bs, ok := d.Blob.(submission.BlobAPI); ok { // *blob.Store thật; worker thử nghiệm không có object storage thì không chạy job
		tasks = append(tasks, orphanTask{&submission.OrphanJob{Svc: &submission.Service{Pool: d.DB, Redis: d.Redis, Blob: bs, Clock: clock.Real{}, Log: d.Log}, Redis: d.Redis, Name: name, Every: time.Hour, Log: d.Log}})
	}
	if fb, ok := d.Blob.(practice.FormsBlob); ok { // tệp Forms gốc giữ tối đa 90 ngày (US-P9-11 AC8)
		tasks = append(tasks, formsPurgeTask{&practice.FormsPurgeJob{Svc: &practice.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log}, Blob: fb, Every: time.Hour, Log: d.Log}})
	}
	if gq := newGradingQueue(d); gq != nil {
		tasks = append(tasks, gradingTask{gq})
	}
	if rq := newReflectQueue(d); rq != nil {
		tasks = append(tasks, reflectTask{rq})
	}
	if d.Redis != nil { // dời việc đã hoãn do hết lượt AI (ep:defer:*) về hàng gốc đúng giờ, kể cả khi trần đã tắt (SRS đợt 0 §3.6)
		tasks = append(tasks, deferSweepTask{&jobs.DeferSweeper{Redis: d.Redis, Name: name, Log: d.Log, Sets: []jobs.DeferSet{
			{Redis: d.Redis, Key: jobs.DeferKeyIngest, Stream: ingest.StreamName, MaxLen: 10000},
			{Redis: d.Redis, Key: jobs.DeferKeyReflect, Stream: grading.StreamReflect, MaxLen: 10000},
		}}})
	}
	if ys := newImapSyncer(d); ys != nil {
		tasks = append(tasks, imapTask{ys})
	}
	obs := &observability.Service{Pool: d.DB, Clock: clock.Real{}, Log: d.Log}
	alerter := &observability.Alerter{Svc: obs, Notify: nt, Dedupe: d.Cfg.ObsAlertDedupe}
	tasks = append(tasks,
		obsTask{name: "observability.alert", j: &observability.Job{Name: "observability.alert", Holder: name, Redis: d.Redis, Every: d.Cfg.ObsAlertTick, Log: d.Log,
			Fn: func(ctx context.Context) (int64, error) { n, err := alerter.Tick(ctx); return int64(n), err }}},
		obsTask{name: "observability.rollup", j: &observability.Job{Name: "observability.rollup", Holder: name, Redis: d.Redis, Every: time.Minute, Log: d.Log,
			Fn: func(ctx context.Context) (int64, error) { return obs.Rollup(ctx) }}}, // bảng cộng gộp theo giờ của llm_audit (TC-01-13, P-11-44)
		obsTask{name: "observability.purge", j: &observability.Job{Name: "observability.purge", Holder: name, Redis: d.Redis, Every: d.Cfg.ObsPurgeTick, Log: d.Log,
			Fn: func(ctx context.Context) (int64, error) { return obs.PurgePayloads(ctx, d.Cfg.ObsPayloadDays) }}})
	tasks = append(tasks, chat.ReapTask{Svc: &chat.Service{Pool: d.DB, Redis: d.Redis, Log: d.Log}})
	if d.JudgeConsumer {
		tasks = append(tasks, judgeTask{d.Judge})
	}
	if d.LLM != nil && d.Blob != nil {
		set := ingest.LoadSettings(os.Getenv)
		pub := sse.NewPublisher(d.Redis, d.Cfg.SSEBufferMaxLen, d.Cfg.SSEBufferTTL)
		proc := &ingest.Processor{Pool: d.DB, Blob: d.Blob, Docling: &ingest.Docling{BaseURL: set.DoclingURL, Poll: set.PollInterval}, LLM: d.LLM,
			Jobs: jobs.NewRunner(d.DB, pub, clock.Real{}, d.Log), Log: d.Log, Set: set}
		lib := &library.Service{Pool: d.DB, Log: d.Log, ScopeCache: agent.NewRedisKV(d.Redis)}
		ts := &thread.Service{Pool: d.DB, Redis: d.Redis, Rag: &rag.Service{DB: d.DB}, LLM: d.LLM, Embed: agent.NewEmbedder(d.LLM, d.Redis), Run: proc.Jobs, Sim: agent.Sim{Floor: d.Cfg.RagSimFloor, Ceil: d.Cfg.RagSimCeil}, Clock: clock.Real{}, Log: d.Log, Notify: nt, Public: agent.NewPublicRegistry(agent.NewLibraryTool(lib))}
		if d.llmRT != nil && d.llmRT.Gateway != nil {
			det := &privacy.Detector{Roster: &privacy.Roster{Src: privacy.StoreRoster{Pool: d.DB}, Redis: d.Redis, Log: d.Log}}
			ts.Scope = &thread.ScopeGate{Decider: d.llmRT.Gateway, Detector: det, Meta: lib.RoutingScope}
		}
		tasks = append(tasks, ingestTask{&ingest.Queue{P: proc, Redis: d.Redis, Consumer: d.Cfg.InstanceID, Log: d.Log, Extra: map[string]func(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) error{thread.KindAnswer: ts.AnswerHandler}}})
	}
	return tasks
}

// deferSweepTask chạy `defer.sweep`: một bản nhờ khoá leader Redis.
type deferSweepTask struct{ s *jobs.DeferSweeper }

func (deferSweepTask) Name() string                    { return "defer.sweep" }
func (t deferSweepTask) Run(ctx context.Context) error { return t.s.Run(ctx) }

// ingestTask chạy consumer hàng ep:ingest (đọc tài liệu, lập chỉ mục lại) — tách khỏi consumer outbox để việc dài không chặn việc ngắn.
type ingestTask struct{ q *ingest.Queue }

func (ingestTask) Name() string                    { return "ingest.consumer" }
func (t ingestTask) Run(ctx context.Context) error { return t.q.Run(ctx) }

// examTickTask chạy bộ lập lịch bài thi (mở / đóng đúng giờ, US-PE-04) — một bản nhờ khoá leader Redis.
type examTickTask struct{ t *exam.Ticker }

func (examTickTask) Name() string                    { return "exam.tick" }
func (t examTickTask) Run(ctx context.Context) error { return t.t.Run(ctx) }

// reminderTask chạy nhắc 24 giờ (US-P8-03) — một bản nhờ khoá leader Redis.
type reminderTask struct{ r *calendar.Reminder }

func (reminderTask) Name() string                    { return "reminder.tick" }
func (t reminderTask) Run(ctx context.Context) error { return t.r.Run(ctx) }

// slaTask chạy `ticket.sla` + `ticket.autoclose` (US-P4-05) — một bản nhờ khoá leader Redis.
type slaTask struct{ j *escalation.SLAJob }

func (slaTask) Name() string                    { return "ticket.sla" }
func (t slaTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// decisionAlertTask chạy `decision.alert` (US-DM-07 AC4) — một bản nhờ khoá leader Redis.
type decisionAlertTask struct{ j *decision.Alerter }

func (decisionAlertTask) Name() string                    { return "decision.alert" }
func (t decisionAlertTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// rollupTask chạy `heartbeat.rollup` (US-P5-03) — một bản nhờ khoá leader Redis.
type rollupTask struct{ j *activity.RollupJob }

func (rollupTask) Name() string                    { return "heartbeat.rollup" }
func (t rollupTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// riskTask chạy `crm.risk` (US-P5-04) — đúng một lần mỗi ngày sau RISK_JOB_AT, một bản nhờ khoá leader + dấu ngày Redis.
type riskTask struct{ j *crm.RiskJob }

func (riskTask) Name() string                    { return "crm.risk" }
func (t riskTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// attSweepTask chạy `attendance.sweep` (10.8 FR-7) — mỗi CHECKIN_SWEEP_INTERVAL_S đóng cửa sổ điểm danh quá giờ.
type attSweepTask struct{ j *attendance.SweepJob }

func (attSweepTask) Name() string                    { return "attendance.sweep" }
func (t attSweepTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// attPurgeTask chạy `attendance.purge` (10.8 FR-21) — mỗi ngày sau 03:00 ICT xoá lượt thô / thiết bị quá 30 ngày, một bản nhờ khoá leader + dấu ngày.
type attPurgeTask struct{ j *attendance.PurgeJob }

func (attPurgeTask) Name() string                    { return "attendance.purge" }
func (t attPurgeTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// practiceCloseTask chạy `practice.close` (US-P9-07) — mỗi phút đóng lượt thi thử quá hạn.
type practiceCloseTask struct{ j *practice.CloseJob }

func (practiceCloseTask) Name() string                    { return "practice.close" }
func (t practiceCloseTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// formsPurgeTask chạy `practice.forms_purge` (US-P9-11 AC8) — mỗi giờ xoá tệp Forms gốc quá 90 ngày.
type formsPurgeTask struct{ j *practice.FormsPurgeJob }

func (formsPurgeTask) Name() string                    { return "practice.forms_purge" }
func (t formsPurgeTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// gradeRemindTask chạy `grade.scheme_reminder` (US-P6-05) — mỗi tuần một lần sau 08:00 thứ Hai, một bản nhờ khoá leader + dấu tuần Redis.
type gradeRemindTask struct{ j *grade.ReminderJob }

func (gradeRemindTask) Name() string                    { return "grade.scheme_reminder" }
func (t gradeRemindTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// orphanTask chạy `submission.orphan_cleanup` (US-P7-03) — mỗi giờ, một bản nhờ khoá leader Redis.
type orphanTask struct{ j *submission.OrphanJob }

func (orphanTask) Name() string                    { return "submission.orphan_cleanup" }
func (t orphanTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// obsTask chạy cảnh báo LLM (US-P10-03, mỗi OBS_ALERT_TICK) và dọn payload prompt > OBS_PAYLOAD_DAYS ngày (US-P10-02 AC8, mỗi OBS_PURGE_TICK) — một bản nhờ khoá leader Redis.
type obsTask struct {
	name string
	j    *observability.Job
}

func (t obsTask) Name() string                  { return t.name }
func (t obsTask) Run(ctx context.Context) error { return t.j.Run(ctx) }

// judgeTask chạy consumer chấm code (chỉ ở bản worker JUDGE_CONSUMER=true).
type judgeTask struct{ q *judge.Queue }

func (judgeTask) Name() string                    { return "judge.consumer" }
func (t judgeTask) Run(ctx context.Context) error { return t.q.Run(ctx) }
