package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/edupilot/backend-go/internal/activity"
	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/assignment"
	"github.com/edupilot/backend-go/internal/attendance"
	"github.com/edupilot/backend-go/internal/attendance/attest"
	"github.com/edupilot/backend-go/internal/audit"
	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/calendar"
	"github.com/edupilot/backend-go/internal/course"
	"github.com/edupilot/backend-go/internal/crm"
	"github.com/edupilot/backend-go/internal/decision"
	"github.com/edupilot/backend-go/internal/document"
	"github.com/edupilot/backend-go/internal/escalation"
	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/grade"
	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/httpapi/activityhttp"
	"github.com/edupilot/backend-go/internal/httpapi/assignmenthttp"
	"github.com/edupilot/backend-go/internal/httpapi/attendancehttp"
	"github.com/edupilot/backend-go/internal/httpapi/audithttp"
	"github.com/edupilot/backend-go/internal/httpapi/authhttp"
	"github.com/edupilot/backend-go/internal/httpapi/calendarhttp"
	"github.com/edupilot/backend-go/internal/httpapi/chathttp"
	"github.com/edupilot/backend-go/internal/httpapi/coursehttp"
	"github.com/edupilot/backend-go/internal/httpapi/crmhttp"
	"github.com/edupilot/backend-go/internal/httpapi/documenthttp"
	"github.com/edupilot/backend-go/internal/httpapi/escalationhttp"
	"github.com/edupilot/backend-go/internal/httpapi/examhttp"
	"github.com/edupilot/backend-go/internal/httpapi/gradehttp"
	"github.com/edupilot/backend-go/internal/httpapi/insighthttp"
	"github.com/edupilot/backend-go/internal/httpapi/integrationhttp"
	"github.com/edupilot/backend-go/internal/httpapi/libraryhttp"
	"github.com/edupilot/backend-go/internal/httpapi/llmhttp"
	"github.com/edupilot/backend-go/internal/httpapi/mailhttp"
	"github.com/edupilot/backend-go/internal/httpapi/observabilityhttp"
	"github.com/edupilot/backend-go/internal/httpapi/practicehttp"
	"github.com/edupilot/backend-go/internal/httpapi/threadhttp"
	"github.com/edupilot/backend-go/internal/httpapi/todayhttp"
	"github.com/edupilot/backend-go/internal/httpapi/userhttp"
	"github.com/edupilot/backend-go/internal/insight"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/library"
	"github.com/edupilot/backend-go/internal/mailin"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/observability"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/platform/crypto"
	"github.com/edupilot/backend-go/internal/practice"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/submission"
	"github.com/edupilot/backend-go/internal/submission/source"
	"github.com/edupilot/backend-go/internal/today"
	"github.com/go-chi/chi/v5"
)

// registerAPIRoutes đăng ký nhóm route nghiệp vụ dưới `/api/v1` (nhóm này đã có deadline + giới hạn thân).
// Phần còn lại của thứ tự SRS 3.1: rate limit → auth (→ RBAC / CourseAccessGuard của từng route)
// → `Idempotency-Key` (chỉ handler khai báo RequireIdempotencyKey) → handler.
func registerAPIRoutes(r chi.Router, d Deps) {
	r.Use(rateLimitMiddleware(d))

	mw := authOptions(d)
	var authAPI *authhttp.Handler
	if d.Sessions != nil {
		// US-P2-02: các đường /auth/* công khai (không Bearer) và kiểm thu hồi cho mọi API có Bearer.
		authAPI = &authhttp.Handler{
			Sessions: d.Sessions, Accounts: d.Accounts, Verify: d.Verifier.Verify, Limiter: auth.NewLimiter(d.Redis, d.now, d.Log), Limits: authLimits(d.Cfg), Cfg: d.Cfg, Log: d.Log, ClientIP: func(r *http.Request) string { return clientIP(r, d) },
		}
		authAPI.Mount(r)
	}

	var calH *calendarhttp.Handler
	if d.DB != nil {
		// US-P8-03 — lịch gộp, sự kiện của Staff, token + feed ICS (SRS FEAT-docs-calendar 6, #16–#23). Feed (#20) công khai: danh tính là token.
		calH = &calendarhttp.Handler{Svc: calendarService(d), ClientIP: func(r *http.Request) string { return clientIP(r, d) }, Log: d.Log}
		calH.MountPublic(r)
	}

	r.Group(func(r chi.Router) {
		r.Use(auth.Middleware(d.Verifier, mw...))
		if authAPI != nil {
			authAPI.MountMe(r) // US-P2-04: /me/password, /me/sessions*
		}
		if d.Jobs != nil {
			// US-PG-03 FR-35/36 — handler việc dài của internal/jobs (chủ job hoặc ADMIN, người khác 404).
			js := *d.Jobs
			if d.DB != nil && d.Redis != nil {
				js.Scopes = []jobs.Scope{grading.JobScope{Pool: d.DB, Redis: d.Redis}} // US-P7-07 AC9: nhân viên cùng lớp đọc việc chấm
			}
			r.Get("/jobs/{id}", jobs.Handler(&js))
		}
		if d.DB != nil {
			// US-PE-07 — GET /me/exam-lock (thao tác 43): chat AI có đang bị khoá vì lượt làm bài không (chỉ chính mình, không lộ tên bài).
			r.Get("/me/exam-lock", examhttp.MyLock(&exam.Locker{Pool: d.DB, Redis: d.Redis, Clock: d.Clock, Grace: time.Duration(d.Cfg.ExamGraceSeconds) * time.Second}))
		}
		if d.Users != nil {
			// US-P2-06 — /admin/users: chỉ ADMIN, POST cần Idempotency-Key.
			uh := &userhttp.Handler{Users: d.Users, Study: activityService(d), Log: d.Log}
			uh.Mount(r, RequireIdempotencyKey(d))
			uh.MountMe(r) // US-P2-07: /me/profile, /me/settings
		}
		// CourseAccessGuard thật tra `enrollments` (không cache); không có DB ⇒ DenyAll.
		var resolver auth.CourseResolver = auth.DenyAll{}
		if d.DB != nil {
			resolver = course.Resolver{Pool: d.DB}
		}
		courseGuard := func(m auth.GuardMode) func(http.Handler) http.Handler { return auth.CourseAccessGuard(resolver, m) }
		if calH != nil {
			calH.Guard = courseGuard
			calH.Mount(r)
		}
		if d.DB != nil {
			// US-P2-07 — lớp của tôi và chi tiết lớp.
			svc := course.NewService(course.Service{Pool: d.DB, Production: d.Cfg.AppEnv == "production", Clock: d.Clock, Redis: d.Redis, Log: d.Log, PublicURL: d.Cfg.AppPublicURL, Attendance: d.Cfg.Attendance})
			var sig today.LLMSignals
			if d.LLM != nil {
				sig = todayLLM{rt: d.LLM}
			}
			todaySvc := today.NewService(d.DB, d.Redis, d.Clock, d.Log, sig, today.WithSLA(escalation.ConfigFrom(d.Cfg).SLA), today.WithAttention(crmService(d)), today.WithReviewDays(d.Cfg.Attendance.ReviewDays))
			todaySvc.Agg.Timeout = d.Cfg.TodayProviderTimeout
			(&todayhttp.Handler{Today: todaySvc, Guard: courseGuard, Log: d.Log}).Mount(r)
			(&crmhttp.Handler{Svc: crmService(d), Guard: courseGuard, Idem: RequireIdempotencyKey(d), OptIdem: OptionalIdempotencyKey(d), Log: d.Log}).Mount(r)                                                                            // US-P5-02: điểm danh, phát biểu
			(&attendancehttp.Handler{Svc: attendanceService(d), Guard: courseGuard, Idem: RequireIdempotencyKey(d), PublicURL: d.Cfg.AppPublicURL, ClientIP: func(r *http.Request) string { return clientIP(r, d) }, Log: d.Log}).Mount(r) // 10.8: điểm danh tự phục vụ
			(&activityhttp.Handler{Svc: activityService(d), Guard: courseGuard, Log: d.Log}).Mount(r)                                                                                                                                      // US-P5-03: heartbeat, ack, đọc thời gian học
			(&practicehttp.Handler{Svc: practiceService(d), Guard: courseGuard, Idem: RequireIdempotencyKey(d), OptIdem: OptionalIdempotencyKey(d), Log: d.Log}).Mount(r)                                                                  // US-P9-05…09: luyện đề, thi thử
			(&audithttp.Handler{Svc: &audit.Service{Pool: d.DB, Clock: d.Clock}, Log: d.Log}).Mount(r)                                                                                                                                     // US-P10-14: nhật ký kiểm toán
			(&insighthttp.Handler{Svc: &insight.Service{Pool: d.DB, Clock: d.Clock, Log: d.Log, Redis: d.Redis, Jobs: d.Jobs}, Guard: courseGuard, Idem: RequireIdempotencyKey(d), Log: d.Log}).Mount(r)                                   // US-P10-04: báo cáo lỗ hổng kiến thức
			(&coursehttp.Handler{Courses: svc, Guard: courseGuard, Idem: RequireIdempotencyKey(d), OptIdem: OptionalIdempotencyKey(d), ClientIP: func(r *http.Request) string { return clientIP(r, d) }, Log: d.Log}).Mount(r)
		}
		if d.DB != nil && d.Jobs != nil {
			// US-PE-03 / PE-04 — ngân hàng câu hỏi và bài thi (thao tác 1–25, 27, 28 của SRS FEAT-weekly-exam 6.2).
			svc := &exam.Service{Pool: d.DB, Clock: d.Clock, Jobs: d.Jobs, ZipMaxUncompressed: d.Cfg.ExamTestZipMaxUncompressed,
				Limits:    exam.Limits{MinDurationMinutes: d.Cfg.ExamMinDurationMinutes, MinLeadSeconds: d.Cfg.ExamMinLeadSeconds, MaxTotalSeconds: d.Cfg.JudgeMaxTotalSeconds},
				Attempt:   exam.AttemptConfig{Grace: time.Duration(d.Cfg.ExamGraceSeconds) * time.Second, TabStale: d.Cfg.ExamTabStale, SaveRate: d.Cfg.ExamSaveRatePerMin},
				Code:      exam.CodeConfig{RunLimit: d.Cfg.ExamRunLimit, RunWindow: d.Cfg.ExamRunWindow, SubmitCooldown: d.Cfg.ExamSubmitCooldown, SubmissionCap: d.Cfg.ExamSubmissionCap},
				Integrity: exam.IntegrityConfig{EventsMax: d.Cfg.ExamEventsMax, SimilarityMinPermille: d.Cfg.SimilarityMinPermille, SimilarityCapPermille: d.Cfg.SimilarityCapPermille}, Log: d.Log, Redis: d.Redis}
			if d.Blob != nil {
				svc.Blob = d.Blob
			}
			(&examhttp.Handler{Svc: svc, Guard: courseGuard, Idem: RequireIdempotencyKey(d), OptIdem: OptionalIdempotencyKey(d), ZipMaxBytes: d.Cfg.ExamTestZipMaxBytes, Log: d.Log}).Mount(r)
			// US-P6-03 — công thức điểm: POST …/grade-scheme/extract (202 + việc nền), SRS FEAT-gradebook 6.1.
			(&gradehttp.Handler{Grade: gradeService(d), Extract: gradingService(d), Guard: courseGuard, Idem: RequireIdempotencyKey(d), Log: d.Log}).Mount(r)
			ah := &assignmenthttp.Handler{Assignments: assignmentService(d), Submit: submissionService(d), Batches: &grading.Batches{Pool: d.DB, Jobs: d.Jobs}, Guard: courseGuard, Idem: RequireIdempotencyKey(d), Log: d.Log} // US-P7-02: bài tập
			if d.Redis != nil {
				if cipher, err := crypto.ParseKey(d.Cfg.AppEncryptionKey); err == nil { // US-P7-05 / 11: cấu hình IMAP / SMTP / Teams, Đồng bộ ngay, thư không xử lý được
					tenv := mailin.TeamsEnv{Enabled: d.Cfg.TeamsEnabled, Source: source.ConfigFrom(d.Cfg, 0)}
					ms := &mailin.Service{Pool: d.DB, Cipher: cipher, Redis: d.Redis, Jobs: d.Jobs, Production: d.Cfg.AppEnv == "production", MinSync: d.Cfg.SyncNowMinInterval, Teams: tenv,
						SMTP: mailin.SMTPInfo{Host: d.Cfg.SMTPHost, Port: d.Cfg.SMTPPort, Security: d.Cfg.SMTPTLS, From: d.Cfg.MailFrom}}
					(&integrationhttp.Handler{Svc: ms, Guard: courseGuard, Idem: RequireIdempotencyKey(d), Log: d.Log}).Mount(r)
					ah.Teams = &submission.TeamsSync{Pool: d.DB, Redis: d.Redis, Cipher: cipher, Jobs: d.Jobs, Log: d.Log, Enabled: d.Cfg.TeamsEnabled, Source: tenv.Source, Timeout: d.Cfg.TeamsSyncTimeout, MinInterval: d.Cfg.SyncNowMinInterval}
				}
			}
			ah.Guidance = guidanceService(d)
			ah.Mount(r)
		}
		if d.DB != nil && d.Jobs != nil && d.Blob != nil && d.Redis != nil {
			// US-P8-01 — tải tài liệu lên (URL ký sẵn), hoàn tất → 202 + việc nền, thử lại, lập chỉ mục lại (SRS FEAT-docs-calendar 6, #1–#2, #9–#11).
			clk := d.Clock
			if clk == nil {
				clk = clock.Real{}
			}
			ds := &document.Service{Pool: d.DB, Redis: d.Redis, Blob: d.Blob, Jobs: d.Jobs, Clock: clk, Log: d.Log}
			if d.LLM != nil && d.LLM.Gateway != nil {
				ds.Embed = agent.NewEmbedder(d.LLM.Gateway, d.Redis)
			}
			dh := &documenthttp.Handler{Svc: ds, Guard: courseGuard, Idem: RequireIdempotencyKey(d), OptIdem: OptionalIdempotencyKey(d), Log: d.Log}
			dh.Mount(r)
			dh.MountManage(r) // US-P8-02 — danh sách, sửa, xoá, đoạn, thống kê (#3–#8, #12)
			// US-P8-02 — thư viện của sinh viên (#13–#15).
			(&libraryhttp.Handler{Svc: &library.Service{Pool: d.DB, Blob: d.Blob, Log: d.Log}, Guard: courseGuard, Log: d.Log, Redis: d.Redis, Clock: clk}).Mount(r)
		}
		if d.Thread != nil {
			// US-P3-06 — Threads: đọc / precheck / đăng / bình luận / quyết định của Staff / thread tương tự (SRS FEAT-private-chat-pii 6, #12–#20).
			(&threadhttp.Handler{Svc: d.Thread, Guard: courseGuard, Idem: RequireIdempotencyKey(d), Log: d.Log}).Mount(r)
		}
		if d.Chat != nil {
			// US-P3-05 — chat riêng: 7 route JSON ở đây; 3 route SSE nằm ngoài nhóm này (newRouterWith, SRS 4.7.0).
			(&chathttp.Handler{Svc: d.Chat, Idem: RequireIdempotencyKey(d), Drain: drainC(d), Log: d.Log}).Mount(r)
		}
		if d.Escalation != nil {
			// US-P4-01 — POST /chat/messages/{mid}/escalate (sinh viên nhờ giảng viên).
			(&escalationhttp.Handler{Svc: d.Escalation, Log: d.Log}).Mount(r)
			// US-P4-03 — hàng chờ của TA / TEACHER: danh sách, chi tiết, nhận / bỏ nhận / trả lời / đóng; đọc thông báo theo liên kết.
			(&escalationhttp.StaffHandler{Svc: d.Escalation, Notify: notify.New(d.DB, d.Publisher, d.Log), Guard: courseGuard, Idem: RequireIdempotencyKey(d), Log: d.Log}).Mount(r)
		}
		if d.LLM != nil && d.Redis != nil {
			// US-P1-04 — API cấu hình LLM: 8 đường dẫn / 13 thao tác; RBAC từng route, Idempotency-Key cho POST providers.
			llmhttp.NewAdmin(d.LLM, d.Redis.Client, d.Log, d.Clock).WithDecision(decisionService(d)).Mount(r, RequireIdempotencyKey(d))
		}
		if d.DB != nil {
			(&mailhttp.Handler{Pool: d.DB, Log: d.Log}).Mount(r) // US-P4-04 AC9: thư gửi lỗi (ADMIN)
			// US-P10-01/02: quan sát AI (ADMIN) + bản tổng hợp một lớp (TEACHER của lớp / ADMIN).
			(&observabilityhttp.Handler{Svc: &observability.Service{Pool: d.DB, Clock: d.Clock, Log: d.Log, JaegerBaseURL: d.Cfg.JaegerBaseURL, PayloadDays: d.Cfg.ObsPayloadDays}, Guard: courseGuard, Log: d.Log}).Mount(r)
		}
	})

	registerTestRoutes(r, d)
}

// authOptions là tuỳ chọn của auth.Middleware dùng chung cho nhóm nghiệp vụ và các route SSE nằm ngoài nhóm.
func authOptions(d Deps) []auth.MiddlewareOption {
	mw := []auth.MiddlewareOption{}
	if d.Sessions != nil {
		mw = append(mw, auth.WithRevocation(d.Sessions))
	}
	if d.Cfg.AppEnv == "production" {
		mw = append(mw, auth.RequireSession()) // token dev (không sid) bị từ chối ở production
	}
	return mw
}

func activityService(d Deps) *activity.Service {
	return &activity.Service{Pool: d.DB, Redis: d.Redis, Clock: d.Clock, Log: d.Log,
		Cfg: activity.Config{MaxPerMinute: d.Cfg.HeartbeatMaxPerMinute, DailyCap: d.Cfg.StudyDailyCap, CounterTTL: d.Cfg.HeartbeatCounterTTL}}
}

func attendanceService(d Deps) *attendance.Service {
	return &attendance.Service{Pool: d.DB, Redis: d.Redis, Clock: d.Clock, Log: d.Log, Cfg: d.Cfg.Attendance, Attest: &attest.Verifier{Pool: d.DB, Redis: d.Redis, Cfg: d.Cfg.Attendance, Log: d.Log}}
}

func crmService(d Deps) *crm.Service {
	s := &crm.Service{Pool: d.DB, Clock: d.Clock, Log: d.Log, MaxRows: d.Cfg.AttendanceMaxRows, DefaultSpeakPoints: d.Cfg.ParticipationDefaultPoints,
		Redis: d.Redis, AITimeout: d.Cfg.AISummaryTimeout, AIPerHour: d.Cfg.AISummaryPerHour, OutreachPerDay: d.Cfg.OutreachPerDay}
	if d.LLM != nil {
		s.LLM = d.LLM.Gateway
	}
	if d.Redis != nil { // hồ sơ 360: quét tên / MSSV theo roster của lớp (đầu ra AI, thân tin nhắn)
		s.PII = &privacy.Detector{Roster: &privacy.Roster{Src: privacy.StoreRoster{Pool: d.DB}, Redis: d.Redis, Log: d.Log}}
	}
	s.Tickets = &escalation.Service{Pool: d.DB, Log: d.Log, PII: s.PII, Clock: d.Clock, Cfg: escalation.ConfigFrom(d.Cfg)}
	return s
}

func gradeService(d Deps) *grade.Service {
	s := &grade.Service{Pool: d.DB, Clock: d.Clock, Log: d.Log, Redis: d.Redis}
	if d.Blob != nil { // nhập XLSX đọc lại tệp từ object storage (luật 10)
		s.Blob = d.Blob
	}
	return s
}

func assignmentService(d Deps) *assignment.Service {
	s := &assignment.Service{Pool: d.DB, Log: d.Log}
	if d.LLM != nil && d.LLM.Gateway != nil {
		s.LLM = d.LLM.Gateway
	}
	s.RegressMinDelta = d.Cfg.RegressionMinDelta
	if d.LLM != nil {
		s.Guidance = d.LLM.Guidance
	}
	return s
}

func submissionService(d Deps) *submission.Service {
	s := &submission.Service{Pool: d.DB, Redis: d.Redis, Clock: d.Clock, Log: d.Log, Jobs: d.Jobs}
	if d.Blob != nil {
		s.Blob = d.Blob
	}
	return s
}

// guidanceService dựng phía gateway của «Lưu ý chấm» (10.6). Cần Redis (trần giờ / khoá idempotent) và Jobs; thiếu → không có route.
func guidanceService(d Deps) *grading.GuidanceService {
	if d.Redis == nil || d.Jobs == nil {
		return nil
	}
	var flags *grading.GuidanceFlags
	if d.LLM != nil {
		flags = d.LLM.Guidance
	}
	if flags == nil {
		flags = grading.NewGuidanceFlags(d.DB, d.Log)
		_ = flags.Load(context.Background())
	}
	det := &privacy.Detector{Roster: &privacy.Roster{Src: privacy.StoreRoster{Pool: d.DB}, Redis: d.Redis, Log: d.Log}}
	return &grading.GuidanceService{Pool: d.DB, Redis: d.Redis.Client, Jobs: d.Jobs, Flags: flags, Det: det, Cfg: grading.GuidanceConfigFrom(d.Cfg)}
}

func gradingService(d Deps) *grading.Service {
	s := &grading.Service{Pool: d.DB, Jobs: d.Jobs, Log: d.Log}
	if d.LLM != nil && d.LLM.Gateway != nil {
		s.LLM = d.LLM.Gateway
	}
	return s
}

func calendarService(d Deps) *calendar.Service {
	clk := d.Clock
	if clk == nil {
		clk = clock.Real{}
	}
	return &calendar.Service{Pool: d.DB, Redis: d.Redis, Clock: clk, PublicURL: d.Cfg.AppPublicURL, Log: d.Log}
}

// practiceService dựng practice.Service; LLM nil (không cấu hình) → giải thích / nhận xét trả 503, phần còn lại của luyện đề chạy bình thường.
func practiceService(d Deps) *practice.Service {
	s := &practice.Service{Pool: d.DB, Clock: d.Clock, Log: d.Log, Redis: d.Redis, Jobs: d.Jobs, Exam: &exam.Service{Pool: d.DB, Clock: d.Clock}, Lock: (*aiStack)(nil).locker(d)}
	if d.LLM != nil {
		s.LLM = d.LLM.Gateway
	}
	if d.Blob != nil { // nhập Forms đọc lại tệp từ object storage (luật 10)
		s.Blob = d.Blob
	}
	return s
}

// decisionService dựng dịch vụ cấu hình decision (SRS FEAT-decision-model 6) từ Deps; nil nếu thiếu DB.
func decisionService(d Deps) *decision.Service {
	if d.DB == nil || d.LLM == nil {
		return nil
	}
	return &decision.Service{Pool: d.DB, Snapshot: d.LLM.Decision, Redis: d.Redis.Client, Circuit: d.LLM.Scheduler.CircuitState,
		AllowReal: d.Cfg.LLMDecisionAllowReal, EnvKey: d.Cfg.GeminiKey != ""}
}
