# EduPilot v2 — Kiến trúc và hợp đồng kỹ thuật

Tài liệu tra cứu cho Claude Code. Yêu cầu nghiệp vụ ở `PRD.md`; việc cần làm ở `phases/`; lý do thiết kế, ước lượng tải và SLO ở `SYSTEM_DESIGN.md`; chuẩn giao diện ở `UX.md`.

## 1. Tổng quan

```mermaid
flowchart TD
  U[Trình duyệt] --> RP[Caddy: TLS, nén, giới hạn kết nối]
  RP --> FE[Next.js]
  RP --> GW[Go gateway ×N, không trạng thái]
  GW --> FW[internal/privacy: tường lửa PII + phân loại kênh]
  GW --> AG[internal/agent: định tuyến tất định + tool]
  AG --> RAG[internal/rag: embed + tìm lai trên pgvector]
  AG --> MASK[mask/unmask stream] --> SCH[internal/llm/scheduler: làn ưu tiên, hạn mức, cầu dao] --> LLM[internal/llm] --> EXT[OpenAI / Anthropic / Gemini / endpoint tương thích OpenAI]
  GW --> PGB[PgBouncer] --> PG[(Postgres + pgvector)]
  GW --> RD[(Redis: cache, Streams, pub/sub, rate limit, idempotency)]
  GW --> OS[(Object storage MinIO / S3)]
  RAG --> PG
  RD --> WK[Go worker ×K: outbox, chấm bài, ingest, IMAP, nhắc lịch, heartbeat]
  WK --> SCH
  WK --> DOC[docling-serve: trích PDF/DOCX]
  WK --> MAIL[SMTP gửi / IMAP nhận]
```

Không có tiến trình Python nào trong sơ đồ: D46 chốt gateway và worker Go tự gọi LLM, tự truy vấn pgvector, tự che danh tính. `docling-serve` là container dùng sẵn, chỉ nói chuyện HTTP.

| Thành phần | Nằm ở | Trách nhiệm |
| --- | --- | --- |
| Go Gateway | `backend-go/cmd/gateway` | REST, SSE, auth, RBAC, nghiệp vụ và AI trong cùng tiến trình |
| Go Worker | `backend-go/cmd/worker` | Consumer Redis Streams: `grading.jobs`, `mail.inbound`, `mail.outbox`, `reminder.jobs`, `reindex.jobs`, `heartbeat.rollup`; cron; retry 3 lần → dead-letter. Sprint 12 đợt 3: `ep:thread_ai` riêng cho `thread.answer` và `thread.ask_ai`, 2 consumer; `ep:ingest` không tăng số worker. |
| LLM Gateway + Scheduler | `internal/llm`, `internal/llm/scheduler` | `Chat`, `Stream`, `Structured(json_schema)`, `Embed` trên `openai-go`; `Decide` (D60) dùng Jev qua provider `decision` riêng và `cascade.go`. Chọn mô hình từ DB, ghi `llm_audit`, bọc `mask`/`unmask`. Scheduler: ba làn ưu tiên, token bucket RPM/TPM trên Redis, semaphore, cầu dao, deadline từ `context.Context`, hàng chờ có giới hạn, suy giảm sang trả lời trích xuất. |
| RAG | `internal/rag` | Chunk, embed, tìm lai vector + từ khoá bằng SQL trên pgvector; truy xuất tất định; viết lại câu hỏi tuỳ chọn (`RAG_QUERY_REWRITE`) thêm 0–2 lần tìm, hỏng một bước thì bỏ hết phần thêm (sửa lời văn D47: #215) |
| Agent | `internal/agent` | Định tuyến tất định theo ý định đã phân loại → tool Go → đúng một lần sinh chữ; tool dữ liệu cá nhân nhận danh tính từ trusted context. Không vòng lặp agent mở |
| Blob | `internal/platform/blob` | Giao diện `Put/Get/PresignPut/PresignGet/Delete`; MinIO (dev, tự host) hoặc S3; DB chỉ lưu khoá object |
| Outbox | `internal/platform/outbox` | Ghi nghiệp vụ + dòng `outbox` trong cùng transaction; worker phát thông báo, mail, sự kiện vô hiệu cache; at-least-once + khử trùng |
| PII | `internal/privacy` | Regex + từ điển roster ở middleware kênh công khai; phân loại kênh bằng luật + độ tương đồng embedding; `redact`, `mask`, `unmask`, `unmask_stream` |
| Grading Engine | `internal/grading` | Bỏ dòng tiêu đề danh tính (che / khôi phục tên, MSSV, email do gateway làm), chấm theo rubric bằng structured output (`json_schema`; điểm là chuỗi decimal), hai lượt, kiểm bằng code; injection chỉ gắn cờ |
| Ingest | `internal/ingest` (worker) | Gọi `docling-serve` qua HTTP để trích văn bản PDF/DOCX, rồi chunk + embed qua `internal/rag` |
| Quiz Engine | `internal/quiz` | Chấm trắc nghiệm/đúng–sai/trả lời ngắn bằng code; dùng cho QUIZ, import Forms, luyện đề |
| Grade Engine | `internal/grade` | Tính điểm decimal từ `grade_components` + `grade_rules`; snapshot; XLSX |
| Mail | `internal/mail` | go-mail + `html/template` gửi qua `mail_outbox`; go-imap poll 60 s chỉ để nhận bài nộp |
| Notify | `internal/notify` | Bảng `notifications` + đẩy thời gian thực qua luồng SSE chung `GET /api/v1/events` (sự kiện `notification`; không có đường SSE thứ hai) — `proposals.md` sprint 7 #1 |
| Submission Sources | `internal/submission/source` | `SubmissionSource`: `ImapSource`, `UploadSource`, `FormsImportSource`, `InAppSource` (mặc định), `TeamsGraphSource` (cờ; địa chỉ Graph cấu hình được) |
| mock-graph | `backend-go/cmd/mock-graph` (chỉ có ở compose local) | Giả lập token endpoint + Education API của Microsoft Graph theo đúng ví dụ tài liệu; 7 kịch bản lỗi bật được; nhật ký request cho test; có `GET /education/classes/{id}/members` (một lệnh ánh xạ người dùng → email) và trả bài đã nộp ở `submittedResources`. Adapter không biết mình đang nói chuyện với bản giả |
| mock-imap | `backend-go/cmd/mock-imap` (chỉ có ở compose local / `test-seed`; công cụ thử viết bằng Go, không phải service Python — D46) | Máy chủ IMAP thử dựng bằng `imapserver` + `imapmemserver` của go-imap v2; `POST /__mock/append` nạp thư (đặt được `INTERNALDATE`, header `Authentication-Results`) cho seed; Mailpit chỉ có SMTP / POP3 / HTTP nên không thay được (`proposals.md` sprint 9 #5, TLR-19) |

## 2. Cấu trúc `backend-go`

```text
backend-go/
  cmd/gateway/main.go
  cmd/worker/main.go
  cmd/mock-graph/main.go   # chỉ dùng cho dev/test
  cmd/regress/main.go      # CLI vận hành (10.6, D61): chạy lại ca hồi quy chấm bài trên môi trường đo; không phải service
  internal/
    platform/     # config env, slog, otel, redis, crypto AES-GCM, clock, blob, outbox
    auth/         # JWT, bcrypt, RBAC, CourseAccessGuard
    httpapi/      # router chi, middleware, mã lỗi, DTO chung, validation
    sse/
    llm/          # gateway provider (openai-go): chat, stream, structured, embed, fallback, llm_audit
    llm/scheduler/# ba làn ưu tiên, token bucket Redis, cầu dao, deadline, hàng chờ có giới hạn
    rag/          # chunk, embed, tìm lai vector + từ khoá trên pgvector
    privacy/      # detect, redact, mask, unmask_stream, phân loại kênh (luật + embedding)
    grading/      # chấm theo rubric bằng structured output, hai lượt; lưu ý chấm có phiên bản + job grading.reflect (D62)
    agent/        # định tuyến tất định + tool dữ liệu cá nhân (danh tính từ trusted context)
    ingest/       # worker: gọi docling-serve, chunk, embed
    store/        # sqlc: queries/*.sql → generated
    jobs/
    contract/     # contract test: response khớp api/openapi.yaml
    chat/ thread/ document/ analytics/ assignment/ user/
    course/ crm/ grade/ quiz/ submission/ escalation/ notify/ mail/
    calendar/ library/ insight/ llmconfig/ activity/ observability/ today/ attendance/
  db/migrations/  # goose, từ 00001 (D45: không kế thừa schema Project III)
  api/openapi.yaml
  sqlc.yaml  Dockerfile  Makefile
```

Mỗi module: `handler.go` (mỏng) · `service.go` (logic, transaction, audit) · `repo.go` (gọi sqlc) · `*_test.go`.

## 3. Thư viện được phép

| Việc | Go |
| --- | --- |
| Router | `go-chi/chi` v5 |
| DB | `jackc/pgx` v5 + `sqlc` + `pgvector-go` |
| Migration | `pressly/goose` |
| Auth | `golang-jwt/jwt` v5 + `x/crypto/bcrypt` |
| Validation | `go-playground/validator` |
| Redis | `redis/go-redis` v9 |
| LLM / embedding | `openai/openai-go` (một client cho mọi provider có endpoint tương thích OpenAI) |
| SSE | `net/http` + `http.Flusher` |
| Mail gửi / nhận | `wneessen/go-mail` + `html/template` / `emersion/go-imap` v2 (kéo theo `go-sasl`) + `go-message` — **go-imap v2 mới ở beta**: ghim `v2.0.0-beta.8` + `go-message v0.18.2` (rủi ro: API có thể đổi; nâng bản chỉ qua `proposals.md`); test dùng `imapserver` + `imapmemserver` của chính thư viện (Mailpit không có IMAP) — TLR-19 |
| XLSX | `xuri/excelize` v2 |
| Thập phân | `shopspring/decimal` |
| Chuẩn hoá Unicode (NFC) | `golang.org/x/text` (`norm.NFC`) — **chủ dự án đã duyệt 2026-11-14** (`proposals.md` / `techlead.md` sprint 9 TL-3): module của nhóm Go, đã nằm trong đồ thị `go.mod` từ sprint 8 (bắc cầu, cùng phiên bản), sprint 9 chuyển thành trực tiếp; dùng ở `internal/grading` để chuẩn hoá NFC văn bản bài làm trước khi lưu `extracted_text` (SRS FEAT-assignments 4.6.1; thư viện chuẩn không có NFC) |
| Cron | `robfig/cron` v3 |
| OpenAPI | `oapi-codegen` |
| Quan sát | OpenTelemetry Go + `log/slog` |
| Object storage | `minio/minio-go` v7 (tương thích S3) |
| Test | `testing` + `testify` + `testcontainers-go` (+ `moby/moby/api`: kiểu `HostConfig` cho container sandbox go-judge trong test; **chỉ test**, từ sprint 6, không vào binary gateway / worker) + REST API Mailpit |

Frontend giữ: Next.js, React, zustand (chỉ trạng thái UI + phiên), tailwind, recharts; thêm `@tanstack/react-query`, `@tanstack/react-virtual`, `lucide-react` (thư viện icon DUY NHẤT), font Be Vietnam Pro qua `next/font`, Playwright, `@axe-core/playwright`, Lighthouse CI; `uqr` 0.1.x (MIT, vẽ QR ra SVG: màn chiếu điểm danh, P-108-1 Q4; `/checkin` import động để thử khả năng quét, P-11-131).
App Android (sprint 10.8, P-108-1): thư mục `mobile/` riêng với `@capacitor/core`, `@capacitor/cli`, `@capacitor/android` 8.x (MIT); `frontend/` không import gói Capacitor nào (§11.7).
Hạ tầng thêm trong compose: Caddy, PgBouncer, MinIO, Mailpit, `docling-serve` (trích PDF/DOCX cho worker), mock-graph (chỉ local). Test tải: k6.
Python chỉ xuất hiện ở `benchmarks/` cho script đánh giá offline (D46); không có thư viện Python nào nằm trong đường chạy của sản phẩm.

## 4. Lược đồ dữ liệu

Mọi bảng: UUID, `created_at`, `updated_at`; bảng nghiệp vụ có `course_id`. Không sửa migration đã merge. Vì viết mới (D45) nên **không ALTER cho cột đã biết trước**: mọi cột liệt kê ở đây nằm ngay trong câu `CREATE TABLE` của phase sở hữu. Ngoại lệ có chủ ý, đã được chủ dự án đồng ý (sprint 6): `00010` thêm `content_chunks.tsv` và `00011` thêm CHECK băm cho `users.ics_token`.

| Migration | Phase | Nội dung |
| --- | --- | --- |
| 00001 pg_platform | PG | `users(email UNIQUE, password_hash, full_name, role ADMIN/TEACHER/TA/STUDENT, student_code, email_verified_at, failed_logins, locked_until, status, ics_token, tracking_notice_ack_at)`; `audit_log(actor_id, entity, entity_id, action, before jsonb, after jsonb)`; `outbox(id, topic, payload jsonb, created_at, dispatched_at)`; `jobs(id, kind, status, progress, result jsonb, owner_id)`; `idempotency_keys(key, user_id, endpoint, response jsonb)`; extension `vector` |
| 00002 llm | P1 | `llm_providers(type, name, base_url, api_key_enc, enabled, rpm_limit, tpm_limit, last_test_*, version)`; `llm_models(provider_id, model, kind, dims, price_in, price_out)` (giá VND / 1 triệu token, `numeric`); `llm_task_routes(task, model_id, fallback_order, params jsonb, version)`; `llm_audit(task, provider, model, tokens_in, tokens_out, latency_ms, pii_masked_count, status, user_id, course_id, trace_id)`; `llm_budgets(scope, course_id, daily_limit, monthly_limit, version)` — cột chi tiết: `docs/specs/FEAT-llm-gateway/SRS.md` |
| 00003 course_foundation | P2 | `courses(subject_code, class_code UNIQUE, name, semester, status ACTIVE/ARCHIVED, escalation_threshold, settings jsonb, join_code CHAR(7) UNIQUE, join_enabled, join_expires_at, join_require_approval, allowed_email_domain, capacity, created_by, archived_at)`; `enrollments(course_id, user_id, role_in_course TEACHER/TA/STUDENT, status PENDING/ACTIVE/REMOVED, joined_via ADMIN/ROSTER/CODE, student_code_snapshot)` UNIQUE(course, user); `class_sessions(course_id, session_no, starts_at, ends_at, room, topic)`; `notifications(user_id, course_id, type, title, body, link, read_at)` (đẩy SSE + mail đến ở P4); `user_settings(user_id, notify_ticket_by_mail, …)`; `documents(course_id, title, type LECTURE/COURSE_POLICY/EXAM_PAPER/ANSWER_KEY/OTHER, blob_key, status, visible_to_students, use_for_rag, category, week_no, download_count)` CHECK `ANSWER_KEY` ⇒ `visible_to_students=false`; `content_chunks(document_id, course_ids uuid[] GIN, audience, ord, text, embedding vector(1536))`; `document_courses(document_id, course_id)` |
| 00004 auth_hardening | P2 | `auth_sessions(user_id, refresh_hash, user_agent, ip, expires_at, revoked_at)`; `auth_tokens(user_id, kind VERIFY_EMAIL/RESET_PASSWORD/INVITE, token_hash, expires_at, used_at)`; `login_attempts`; `mail_outbox(to_addr, template, payload jsonb, status, attempts, last_error)` (lõi gửi mail về P2 theo D36) |
| 00005 vn_fold | P2 | hàm SQL `vn_fold(text)` (IMMUTABLE, bỏ dấu tiếng Việt): tìm tên, thư viện, đoạn tài liệu, tiêu đề thread không dấu |
| 00006 weekly_exam | PE (D54) | `question_bank(course_id, type MCQ_SINGLE/MCQ_MULTI/TRUE_FALSE/CODE/SHORT/ESSAY, topic, difficulty, stem, answer_key jsonb, explanation, citations jsonb, origin MANUAL/AI_DRAFT/EXTRACTED/GENERATED, review_status)`; `question_options`; `code_problems`; `code_testcases`; `exams`; `exam_items`; `exam_attempts`; `exam_answers`; `code_submissions`; `exam_events`; `similarity_reports` — chi tiết `docs/phases/PE.md` L1 và spec `FEAT-weekly-exam` |
| 00007 chat_threads | P3 | `chat_sessions(course_id, user_id, channel PRIVATE/PUBLIC, title ≤ 120, document_id → documents ON DELETE SET NULL, last_message_at NOT NULL, deleted_at)` UNIQUE(course_id, id), UNIQUE(id, user_id); `chat_messages(course_id, session_id, user_id, role USER/ASSISTANT, content, partial_content, stream_status STREAMING/DONE/FAILED/CANCELLED, client_msg_id, reply_to, attempt, intent, citations jsonb, blocks jsonb, confidence numeric(4,3), low_confidence, no_context, degraded, masked_count, feedback HELPFUL/NOT_HELPFUL, error_code, trace_id, completed_at)` UNIQUE(session_id, client_msg_id), FK phức hợp `(course_id, session_id)` và `(session_id, user_id)` (chủ phiên); `forum_threads(course_id, author_id, title, body, tags text[] ≤ 5, week_no, state OPEN/CLOSED, ai_state PENDING/ANSWERED/SKIPPED, ai_skip_reason, similar_of, pinned_at, reply_count, last_activity_at, embedding vector(1536), deleted_at, version)`; `forum_posts(course_id, thread_id, author_id NULL khi AI, kind AI/HUMAN, body, verification_state NONE/PENDING/VERIFIED/CORRECTED/REJECTED, citations jsonb, confidence, ai_body, verified_by/at, hidden_at/hidden_reason/hidden_by, deleted_at, embedding, version)` đúng một bài AI mỗi thread; mọi FK tới bảng thuộc lớp là FK phức hợp `(course_id, …)`; trigger `set_updated_at` ở cả bốn bảng (HNSW cho `embedding`: P10) |
| 00008 privacy | P3 | `pii_events(course_id, session_id NULL, user_id, channel, pii_type MSSV/EMAIL/PHONE/CCCD/NAME/PERSONAL_QUESTION/OTHER_PERSON, count ≥ 1, action BLOCKED/REDACTED/SWITCHED/MASKED)`: không cột văn bản, chỉ thêm (trigger `audit_log_block_mutation` như `audit_log`) |
| (không có 00009) | – | Số `00009` **không dùng**: lịch từng dự kiến `00009` nhưng `00010_chunk_search` vào nhánh trước, và thêm `00009` sau `00010` thì goose từ chối trên DB đã lên `00010` (`proposals.md` #13) — không tái sử dụng |
| 00010 chunk_search | P8 | hàm `vn_bigram_query(text) → tsquery` (cặp âm tiết liền nhau); `ALTER content_chunks ADD COLUMN tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', vn_fold(normalize(text, NFC)))) STORED` + GIN `content_chunks_tsv_gin` (tìm lai RRF của `internal/rag`, thư viện). **Ngoại lệ `ALTER` có chủ ý** (chủ dự án đồng ý, `proposals.md` #7) |
| 00011 calendar | P8 | `calendar_events(course_id, type EXAM/OTHER, title, starts_at, ends_at, location, description, ref_type, ref_id, created_by, version)` UNIQUE(course_id, id); `reminder_log(user_id, course_id, source_type CLASS_SESSION/WEEKLY_EXAM/CALENDAR_EVENT, source_id, starts_at, kind 'T24H')` UNIQUE(user_id, source_type, source_id, starts_at, kind); `ALTER users ADD CONSTRAINT users_ics_token_hash_chk` (`ics_token` chỉ là SHA-256 hex 64 ký tự). Buổi học và bài thi PE **không** nhân bản vào `calendar_events` (lịch gộp lúc đọc). **Ngoại lệ `ALTER` có chủ ý** (`proposals.md` #6) |
| 00012 escalation_notify | P4 | `escalation_tickets(course_id, kind QUESTION/GRADE_APPEAL/TEACHER_OUTREACH, origin, status OPEN/CLAIMED/ANSWERED/CLOSED, source_type, source_id, message_id UNIQUE, session_id, student_id, confidence, appeal_payload jsonb, claimed_by/at, answer, answered_by/at, closed_at/reason, dismiss_reason, reopened_count, sla_stage, sla_stage_at, waiting_since, save_as_knowledge, version)` UNIQUE(course_id, id); `post_reports(course_id, thread_id\|post_id, target_id, reporter_id, reason, note, status, handled_by/at)` UNIQUE(reporter_id, target_id); `knowledge_items(course_id, source_type POST/TICKET, source_id, chunk_id → content_chunks, created_by)` UNIQUE(source_type, source_id). `ALTER` có chủ ý (đúng bốn câu): `forum_threads` ADD `hidden_at/hidden_reason/hidden_by/edited_at`; `forum_posts` ADD `edited_at`; `user_settings.notify_ticket_by_mail` DEFAULT `false` (+ `UPDATE` mọi dòng); `courses.escalation_threshold` DEFAULT `0.80` (+ `UPDATE` `0.60`→`0.80`). Hai `CREATE INDEX` trên bảng cũ: `documents_knowledge_key` (UNIQUE `(course_id) WHERE category='THREAD_KNOWLEDGE'`), `mail_outbox_dead_idx`. **Không** có `mail_inbound` (P7 tạo — D6). `mail_outbox` đã tạo ở 00004. Chi tiết: `docs/specs/FEAT-escalation-notify/SRS.md` 5 (`proposals.md` #2) |
| 00013 crm | P5 | `attendance_records(course_id, session_id, student_id, status, note, marked_by, version int)` UNIQUE(course_id, session_id, student_id), FK phức hợp `(course_id, session_id) → class_sessions (course_id, id)` và `(course_id, student_id) → enrollments (course_id, user_id)`; `participation_events(course_id, student_id, session_id, type, points numeric(4,2), note, client_event_id UNIQUE, created_by)`; `student_observations(course_id, student_id, author_id, kind NOTE/AI_SUMMARY, tags text[], body, ai_edited, version)`; **`student_risk(course_id, student_id, level NONE/WATCH/AT_RISK, reasons jsonb, weeks jsonb, last_week_asks, last_week_posts, entered_at, computed_at)`** PK(course_id, student_id) (job đêm); view `v_student_360`, `v_attendance_summary`. **Một `ALTER` có chủ ý:** `class_sessions` ADD `attendance_done_at`, `attendance_done_by`, `UNIQUE (course_id, id)`, CHECK cặp cùng có / không. Chi tiết: `docs/specs/FEAT-crm-360/SRS.md` 5 (`proposals.md` #5 ACCEPTED) |
| 00014 forum_ai_regen | P4 (US-P4-06) | Chỉ mục: thay `forum_posts_one_ai_key` (`00007`) bằng `CREATE UNIQUE INDEX … ON forum_posts (thread_id) WHERE kind = 'AI' AND verification_state <> 'REJECTED'` (DROP + CREATE; không `ALTER TABLE`) để sửa thread khi bài AI còn `PENDING` sinh được bài AI mới (`proposals.md` #25). Chi tiết: `docs/specs/FEAT-escalation-notify/SRS.md` 5.1a |
| 00015 observation | P5 | `study_time_daily(course_id, student_id, date, area, active_seconds)` **UNIQUE(course_id, student_id, date, area)** (có `course_id` — sinh viên học hai lớp); `insight_reports(course_id, kind, period_from, period_to, payload jsonb, data_watermark, generated_by)`. **Hai `ALTER` có chủ ý (Q1, chủ dự án duyệt):** `user_settings` ADD `track_study_time boolean NOT NULL DEFAULT true` (một cờ toàn tài khoản); `courses` ADD `allow_study_time_opt_out boolean NOT NULL DEFAULT true` (TEACHER chọn tới khi lớp có sinh viên ghi danh đầu tiên rồi khoá — `409 COURSE_HAS_STUDENTS`, Q25). Chi tiết: `docs/specs/FEAT-crm-360/SRS.md` 5.7 |
| 00016 gradebook | P6 | **Dạng cuối, không `ALTER`** (`proposals.md` sprint 8 #3, chi tiết `docs/specs/FEAT-gradebook/SRS.md` 5.1). Enum: `grade_scheme_status` (DRAFT/CONFIRMED/SUPERSEDED), `grade_group` (QT/CK), `grade_rule_kind` (BONUS/PENALTY/ROUNDING/FAIL_CONDITION/LETTER_SCALE/MISSING_SCORE), `grade_item_source` (MANUAL/EXAM/ASSIGNMENT), `grade_entry_source` (MANUAL/AI_GRADED/QUIZ/IMPORT), `gradebook_status` (OPEN/LOCKED). `grade_schemes(course_id, scheme_no, status, source_document_id → documents ON DELETE SET NULL, source_title, extraction jsonb, extract_job_id UNIQUE, unclear_count int (kết quả bộ kiểm, ghi lúc lưu bản nháp — `proposals.md` sprint 8 #16), confirmed_by, confirmed_at, version int)` (một `DRAFT` và một `CONFIRMED` mỗi lớp — chỉ mục duy nhất một phần); `grade_components(course_id, scheme_id, key, name, grp, weight numeric(5,2), position, citations jsonb, filled_by_user)`; `grade_rules(course_id, scheme_id, kind, applicable, params jsonb, source_quote, source_page, filled_by_user)`; `grade_items(course_id, scheme_id, component_id, key, name, max_score, source, exam_id → exams, assignment_id (không FK ở `00016`; `00017` thêm), published_at, position)` UNIQUE(course_id, id); `grade_entries(course_id, item_id, student_id, score numeric(5,2), source, version int, entered_by)` UNIQUE(item_id, student_id) (công bố ở mức item, không có `published` ở entry); `gradebooks(course_id PK, status, snapshot_version, unlock_reason, unlocked_by, unlocked_at, version)` (tạo lúc xác nhận công thức đầu tiên); `final_grade_snapshots(course_id, student_id, version, scheme_id, breakdown jsonb, numeric_grade, letter, failed_reason, locked_at, locked_by, unlock_reason)` UNIQUE(course_id, student_id, version), INDEX(course_id, version, student_id), trigger bất biến cho UPDATE / DELETE / TRUNCATE |
| 00017 assignments | P7 | **Dạng cuối, một tệp, trong một giao dịch** (`proposals.md` sprint 9 #2 + TLR-11; chi tiết `docs/specs/FEAT-assignments/SRS.md` mục 5): `assignments(course_id, type ESSAY/QUIZ, title, description, max_score, due_at, allow_late, late_penalty_per_day, late_max_days, appeal_days, channels text[], submission_code, reference_answer, rubric jsonb, teams_class_id, teams_assignment_id, published_at, version)` UNIQUE(course_id, id), UNIQUE(course_id, submission_code); `submissions(course_id, assignment_id NULL, student_id NULL, candidate_student_id, source, version, blob_key, extracted_text, extract_status, external_ref, external_ts, from_email, sender_verified, match_status, match_method, unmatched_reason, dismissed_*, submitted_at, received_at)` (không `is_late`/`late_days`: tính lúc chấm); `grading_results(course_id, submission_id, round, run_state QUEUED/RUNNING/DONE/FAILED, status DRAFT/REVIEWED/PUBLISHED, attempts, not_before, lease_*, criteria jsonb, total, ai_scores (bất biến), flags, needs_review (cột sinh), late_days, late_penalty, deviation, version)` UNIQUE(course_id, submission_id, round); `grade_appeals(course_id, assignment_id, student_id, result_id, criteria_ids, reason, status OPEN/UPHELD/ADJUSTED, score_before/after, response, decided_by, version)` UNIQUE(course_id, assignment_id, student_id) — **không** tạo `escalation_tickets` (TLR-3 A); `mail_inbound(course_id, uidvalidity, message_uid, status ACCEPTED/IGNORED/FAILED, reason, submission_id)`; `integration_configs(course_id, kind IMAP/SMTP/TEAMS, config_public, config_enc, enabled, state, last_ok_at, last_error, version)`. Mọi `id` `uuidv7()`; mọi FK phức hợp có `course_id`; **không** cột `assignments.grade_item_id` (liên kết ở `grade_items.assignment_id`, FK phức hợp thêm bằng `ALTER` có chủ ý); đúng hai `ALTER` có chủ ý: FK đó và `ALTER TYPE reminder_source ADD VALUE 'ASSIGNMENT'` |
| (không có 00018) | – | Số `00018` **không dùng**: `integration_configs`, `mail_inbound`, `grade_appeals` gộp vào `00017` (`proposals.md` sprint 9 #2); giữ nguyên số `00019+` để khỏi đổi tham chiếu (như `00009`) — không tái dùng |
| 00019 practice | P9 | `practice_attempts` (mode TOPIC/MOCK, `deadline_at` do máy chủ, `matrix`, `version`), `practice_items` (bản chụp câu `question` + `answer_key` + `option_order` lúc dựng đề), `practice_answers` (UNIQUE `item_id`, `locked`, `version`), `forms_import_batches` + `forms_import_rows` (nhập Forms, US-P9-11). Không tạo `practice_exams` / `assignment_id` (P-10-2); dùng `question_bank` của PE (+ `SHORT` / `ESSAY` ở ngân hàng, không ở bài thi); khoá chat khi làm bài thi tính điểm dùng Redis, không có bảng |
| 00020 decision | 10.5 (D60) | **Ngoại lệ có chủ ý cho `ALTER`**: yêu cầu mới, chưa biết lúc viết các migration trước; tiền lệ là `00015`. Nội dung theo `docs/specs/FEAT-decision-model/SRS.md` §5: `llm_providers.type` thêm `decision`, và chỉ được **một** provider `decision` đang bật (unique index một phần); `llm_models.kind` thêm `decision`; `llm_audit` thêm `cascade_gate` (`THREADS_PRECHECK` / `INJECTION_FLAG` / `CHAT_ROUTING`) và `cascade_path` (`FAST` / `FALLBACK` / `FAIL_CLOSED`), kèm index một phần `WHERE task = 'DECIDE'`; bảng mới `decision_gates` (cấu hình toàn hệ thống: `enabled`, `threshold`, `timeout_ms`, `version`) và `course_decision_gates` (bật theo lớp, khoá `(course_id, gate)`). Seed: model `decision-fake` và `gemini-decision-1`, cùng 3 hàng cổng đều tắt. **Không** thêm `DECIDE` vào `llm_task_routes` |
| 00021 grading_guidance | 10.6 (D61, D62) | **Ngoại lệ có chủ ý cho `ALTER`** (tiền lệ `00015`, `00020`). Nội dung theo `docs/specs/FEAT-grading-guidance/SRS.md` §5 (TL-1 §1 `docs/sprints/10.6/techlead.md` sửa TLR-3, TLR-4). `grading_guidance_items(course_id, assignment_id, criterion_id, text ≤ 400, text_original, direction STRICTER/LENIENT/CLARIFY, support, source_result_ids uuid[], needs_recheck, status DRAFT/APPROVED/REJECTED/RETIRED, pending_retire, approved_in_version, retired_in_version, origin_job, decided_by/at, version)`; `grading_guidance_versions(course_id, assignment_id, version, item_count, created_by)` PK(course_id, assignment_id, version); `course_guidance_flags(course_id, feature GRADING_GUIDANCE/REGRESSION_CAPTURE/THREAD_SUGGEST/QUESTION_HINTS, enabled, version)` PK(course_id, feature), không có hàng = tắt; `grading_regression_cases(course_id, kind GRADING_EDIT/GRADING_APPEAL/THREAD_CORRECTED/THREAD_REJECTED, source_id, criterion_id, expected jsonb chỉ số / enum)` UNIQUE(course_id, kind, source_id, coalesce(criterion_id,'')). `ALTER`: `assignments.guidance_version`; `grading_results.guidance_version`, `ai_comments jsonb`, `first_reviewed_at`, `first_reviewed_by` (P-106-2: dấu "giảng viên đã duyệt" không bị xoá khi sửa lại; cả ba bất biến bằng `CREATE OR REPLACE` thân trigger `grading_results_ai_immutable` của `00017`); `question_bank.reject_reason` (7 nhãn, chỉ khi `REJECTED`). Không bảng nào lưu văn bản bài hay đầu vào / đầu ra thô của LLM. `course_guidance_flags` **khác** `course_features` mà PR dự kiến: khi làm PR, gộp hai bảng (khoá–giá trị) thay vì tạo bảng cờ thứ ba |
| 00022 llm_request_payloads | P10 (đã dùng) | Bảng `llm_request_payloads` (`FEAT-p10-eval` §5, P-11-1a). Hạng mục `indexes_tuning` từng đứng ở số này **chưa có số**, lấy số tiếp theo còn trống khi làm; nội dung giữ nguyên: Index phức hợp bắt đầu bằng `course_id`; index HNSW cho `content_chunks.embedding` (kiểm truy vấn M4 `KnowledgeSimilarPosts` với HNSW + lọc chọn lọc: dùng `hnsw.iterative_scan`, TL-1 10.6 TLR-6); index phục vụ báo cáo của P10 *(đổi số hai lần: 00020 → 00021 vì 10.5, → 00022 vì 10.6)* |
| 00023 *(bỏ trống)* | – | Số này không dùng nữa; không tái dùng. |
| 00024 attendance_checkin | 10.8 | §11.2 |
| 00025 audit_log_indexes | 11 (P-11-30) | `audit_log (created_at DESC, id DESC)` và `audit_log (entity, created_at DESC, id DESC)` cho `GET /admin/audit` (US-P10-14 AC9); chỉ `CREATE INDEX`, không sửa migration đã merge |
| 00026 courses_class_code_ci | 11 (P-11-41, DEF-R4-01) | chỉ mục duy nhất `lower(class_code)` trên `courses`; chỉ `CREATE UNIQUE INDEX`, không sửa migration đã merge |
| 00027 llm_audit_rollup | 11 (P-11-44, TC-01-13) | bảng cộng gộp `llm_audit_hourly` (giờ × tác vụ: đếm, lỗi, dự phòng, chi phí, token, PII, histogram độ trễ 140 nhóm tỉ lệ 1,1) + hàm `obs_lat_bucket`; worker `observability.rollup` mỗi phút (idempotent); chỉ thêm bảng / hàm, không sửa migration đã merge |
| 00028 forms_blob_purge | 11 (DEF-R10S-09, US-P9-11 AC8) | cột `forms_import_batches.blob_purged_at` + chỉ mục một phần các lô chưa xoá tệp: job xoá tệp Forms gốc sau 90 ngày, giữ lô và dòng điểm |
| 00029 users_created_idx | 11 (DEF-R4-04, US-P2-06 AC8) | chỉ mục `users (created_at DESC, id DESC)` cho danh sách người dùng của ADMIN phân trang con trỏ |
| 00030 app_role | 11 (DEF-R6-01, US-P3-01 AC9; P-11-121) | vai Postgres `edupilot_app` (NOSUPERUSER, NOBYPASSRLS, không chủ bảng, không `CREATE` trên schema): `SELECT/INSERT/UPDATE/DELETE` mọi bảng, quyền mặc định cho bảng / sequence tạo sau, không đọc `goose_db_version`. Gateway / worker nối bằng vai này; vai chủ chỉ dùng cho `gateway migrate`, lệnh này đặt LOGIN + mật khẩu từ `APP_DB_PASSWORD` sau khi goose xong. Mật khẩu không nằm trong migration |
| 00031 exam_attempt_finish_failures | 11 (DEF-R7S-EXAMTICK) | cột `exam_attempts.finish_failures smallint DEFAULT 0`: lượt tự nộp lỗi quá ngưỡng bị bỏ khỏi `AttemptsDue`, không bị chọn lại mỗi 5 s; không đổi tính điểm |
| 00032 llm_provider_daily_call_limit | 12 (P-11-163) | cột `llm_providers.daily_call_limit integer NULL` (1–1.000.000): trần lượt gọi mỗi ngày của mô hình quyết định, ADMIN sửa trên web; NULL = `LLM_DECISION_REAL_DAILY_CAP` |
| `000NN thread_discussion` (chưa chốt số, K5) | Sprint 12, đợt 1a | Ngoại lệ `ALTER` có chủ ý: thêm cột nhánh và `@AI` ở `forum_posts`, câu hay nhất ở `forum_threads`, bảng `forum_mentions`; thay `forum_posts_one_ai_key`. Chốt số theo `main` lúc bắt đầu đợt 1a, ghi `PROGRESS.md`. |
| *(số tiếp theo còn trống, từ 00033)* production | PR | `consents`, `retention_policies`, `data_requests(user_id, kind EXPORT/DELETE, status)`, `course_features(course_id, chat, thread_auto_answer, auto_grading)` *(đổi số 00021 → 00022 → 00023 → số tiếp theo còn trống)*. Job xoá dữ liệu sinh viên phải gọi bước "quên" của lưu ý chấm và ca hồi quy (SRS FEAT-grading-guidance 4.2.14) |

**Nguyên tắc sở hữu bảng (D45): phase đầu tiên dùng bảng là phase tạo nó, ở dạng cuối cùng.** Số migration tăng dần theo thứ tự phase chạy, bắt đầu từ `00001` — không kế thừa đánh số của Project III; vì PE chèn sau P2 (D54), số của các phase sau lùi theo thứ tự thi công. Số từ `00012` trở đi (P4…PR) là **dự kiến**, đã dời sau sprint 6; số thật ghi ở `PROGRESS.md`. Đã dùng đến `00011`; `00009` bỏ trống có chủ ý. Khi thi công, ghi ánh xạ số thật ↔ hạng mục ở đây vào mục "Ánh xạ migration" trong `PROGRESS.md`.

Mã hoá: `APP_ENCRYPTION_KEY` (32 byte base64), AES-256-GCM, IV ngẫu nhiên mỗi bản ghi, cho `api_key_enc` và `config_enc`.

Số migration thật (chốt 2026-11-15, P-11-30): `00022` = `llm_request_payloads` (P10, đã dùng); `00023` **bỏ trống, không dùng nữa** (không tái dùng); `00024_attendance_checkin` (sprint 10.8, §11.2); `00025_audit_log_indexes` (sprint 11, US-P10-14); `00026_courses_class_code_ci` (sprint 11, P-11-41, DEF-R4-01); `00027_llm_audit_rollup` (sprint 11, P-11-44); `00028`–`00031` (sprint 11, bảng trên); `00032_llm_provider_daily_call_limit` (P-11-163). Phase PR và mọi việc sau lấy **số tiếp theo còn trống** (từ `00033`), ghi số thật ở `PROGRESS.md`.

**Thứ tự áp không theo số (goose `WithAllowOutofOrder(true)`, `backend-go/db/embed.go`):** nhánh sprint giữ số trước khi nhánh khác gộp, nên DB đã áp số lớn hơn vẫn nhận số nhỏ hơn đến sau. Đã xảy ra hai lần: `00022` áp sau `00024` / `00025`; `00030_app_role` (dev, 3f332fb3) gộp sau `00031` (591359c9), nên DB đã ở `00031` vẫn áp `00030` ở lần `migrate up` kế tiếp. `goose_db_version` vì vậy có thể không theo thứ tự số; kiểm phiên bản bằng tập số đã áp, không bằng số lớn nhất.

## 5. REST (dưới `/api/v1`, phần lớp dưới `/courses/{courseId}`)

| Nhóm | Endpoint chính | Quyền ghi |
| --- | --- | --- |
| Tài khoản | `POST /auth/register` (chỉ STUDENT), `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/accept-invite`, `POST /auth/tokens/preview`, `GET/DELETE /me/sessions`, `DELETE /me/sessions/{id}`, `POST /me/password`, `GET/PUT /me/settings` | – |
| Quản trị lớp | `GET/POST /admin/courses`, `PUT /admin/courses/{id}`, `POST /admin/courses/{id}/assign {teacher_id, ta_ids[]}`, `POST /admin/courses/{id}/archive`; `GET/POST /admin/users`, `PATCH /admin/users/{id}` (vai trò, khoá), `POST /admin/users/{id}/resend-invite` | ADMIN |
| Lớp | `GET /me/courses`, `GET /courses/{id}`, `GET …/sessions`, `PUT …/settings`, `POST …/roster/import`, `POST …/share-from {source_course_id, what[]}`, `GET …/share-sources`, `PUT …/assistants`, `GET …/assistant-candidates`, `POST …/setup/dismiss` | TEACHER |
| Mã tham gia | `GET …/join-code`, `POST …/join-code/regenerate`, `PUT …/join-settings {enabled, expires_at, require_approval, allowed_email_domain, capacity}` | TEACHER |
| Thành viên | `GET …/members?status=`, `POST …/members/{uid}/approve`, `POST …/members/{uid}/reject`, `DELETE …/members/{uid}`, `POST …/members/{uid}/undo` | TA duyệt; TEACHER xoá |
| Tham gia lớp | `POST /courses/join/preview {code}` → `{name, class_code, teacher, semester}`; `POST /courses/join {code}` (idempotent; 5 lần / 10 phút; lỗi đồng nhất `JOIN_CODE_INVALID`) | STUDENT |
| Buổi học | `POST …/sessions/generate {weekdays, start_time, end_time, room, from, to, exclude_dates[]}` (`?dry_run=true` xem trước, không đòi `Idempotency-Key`; chạy thật bắt buộc), `PUT/DELETE …/sessions/{sid}` | TA, TEACHER |
| Điểm danh | `GET/PUT …/sessions/{sid}/attendance` (cả lưới, một giao dịch, `409` tất cả-hoặc-không), `GET …/students/{uid}/attendance`; sinh viên: `GET /courses/{id}/me/attendance`, `GET /courses/{id}/me/participation` | TA, TEACHER (`…/me/*`: STUDENT, chỉ của mình) |
| Điểm danh tự phục vụ (10.8) | `POST …/sessions/{sid}/checkin-windows`, `GET …/sessions/{sid}/checkin-windows`, `GET …/sessions/{sid}/checkin-windows/{wid}/display`, `PATCH …/checkin-windows/{wid}`, `POST …/checkin-windows/{wid}/close`, `POST …/checkin-windows/{wid}/spot-check`, `POST …/sessions/{sid}/absent-unchecked`, `GET …/sessions/{sid}/checkins`, `POST …/checkins/{cid}/clear-flags`; sinh viên: `POST /courses/{id}/checkins`, `POST /me/devices/challenge`, `POST /me/devices`. Chi tiết: SRS `FEAT-attendance-selfcheck` §6, hợp đồng kỹ thuật §11 | TA, TEACHER; STUDENT chỉ của mình |
| Tham gia | `POST/GET …/participation`, `DELETE …/participation/{id}` | TA, TEACHER |
| Observation SV | `POST/GET …/students/{uid}/observations`, `PUT/DELETE …/observations/{oid}` (tác giả), `POST …/students/{uid}/ai-summary`, `POST …/students/{uid}/outreach {body}` | TA, TEACHER |
| Hôm nay | `GET /me/today`, `GET …/today` | – |
| Hồ sơ | `GET …/students`, `GET …/students/{uid}/profile` (hồ sơ 360 — mỗi lần gọi ghi `audit_log`; `Cache-Control: no-store`), `GET /me/profile` (**hồ sơ tài khoản** của P2 — không phải hồ sơ 360), `GET …/analytics/class-overview` | – |
| Công thức điểm | `POST …/grade-scheme/extract` (202 + job, `Idempotency-Key`), `GET …/grade-scheme[?diff=confirmed]`, `PUT …/grade-scheme`, `POST …/grade-scheme/impact` (xem thử, chỉ đọc), `POST …/grade-scheme/confirm` (`Idempotency-Key`), `GET …/grade-scheme/status` | TEACHER ghi; TA đọc (`GET`, `impact`, `status`) |
| Sổ điểm | `GET …/gradebook`, `GET …/gradebook/preview`, `PUT …/grade-entries`, `POST …/grade-entries/import` (XLSX: `preview` → `commit`, tệp lên qua `uploads/presign` `purpose=grade_import`), `POST …/grade-items/{itemId}/publish`, `GET …/gradebook/students/{uid}/explain`, `GET …/gradebook/students/{uid}/history`, `POST …/gradebook/finalize` (409 nếu chưa CONFIRMED / thiếu điểm), `POST …/gradebook/unlock {reason}`, `GET …/gradebook/snapshots[/{version}]`, `GET …/gradebook/export.xlsx`; sinh viên: `GET /courses/{cid}/me/grades`, `POST /courses/{cid}/me/grades/what-if` (thay `GET /me/grades`; chỉ đọc, không `Idempotency-Key`) | TEACHER ghi / chốt / xuất; TA đọc (`GET`); STUDENT `…/me/*` chỉ của mình |
| Bài tập | `GET/POST …/assignments`, `GET/PUT/DELETE …/assignments/{aid}`, `POST …/assignments/{aid}/publish`; sinh viên: `GET …/assignments/{aid}/mine` (trạng thái nộp, điểm **đã công bố**, nhận xét; `Cache-Control: no-store`), `POST …/assignments/{aid}/submit/presign`, `POST …/assignments/{aid}/submit` (`Idempotency-Key`), `POST …/assignments/{aid}/appeal` | TEACHER tạo; STUDENT nộp |
| Bài tập / bài nộp | `POST …/assignments/{aid}/rubric/suggest`, `POST …/uploads/presign` (`purpose=submission_upload`), `POST …/assignments/{aid}/submissions/upload`, `GET …/submissions?assignment_id=&match_status=&status=&needs_review=`, `GET …/submissions/{id}`, `GET …/submissions/{id}/file` (URL ký 5 phút), `PUT …/submissions/{id}/match`, `POST` / `DELETE …/submissions/{id}/dismiss`, `GET …/mail-inbound`, `POST …/assignments/{aid}/teams/sync`, `GET …/assignments/{aid}/stats` (bỏ `forms-import` — `FormsImportSource` ngoài phạm vi, `proposals.md` #2) | TA, TEACHER; `PUT …/assignments/{aid}/rubric`: **chỉ TEACHER** (`proposals.md` #6) |
| Chấm | `POST …/assignments/{aid}/grade-all`, `POST …/submissions/{id}/grade`, `GET/PUT …/grading-results/{id}`, `POST …/grading-results/{id}/review`, `POST …/grading-results/{id}/retry`, `POST …/grading-results/publish`; phúc khảo: `GET …/appeals`, `GET …/appeals/{id}`, `POST …/appeals/{id}/decide` | Publish và `decide`: TEACHER; còn lại TA, TEACHER. Khoá job chấm `(submission_id, round)` (không phải `(assignment_id, student_id)`) |
| Lưu ý chấm, cờ học từ lần sửa (10.6, D61, D62) | `GET …/guidance-flags`, `PUT …/guidance-flags/{feature} {enabled, version}`; `GET …/assignments/{aid}/guidance`, `POST …/assignments/{aid}/guidance/reflect` (202 + job, `Idempotency-Key`, ≤ 3 / giờ / bài), `POST …/assignments/{aid}/guidance/items/{iid}/decide {decision, text?, version}`, `POST …/assignments/{aid}/guidance/apply {expected_version}` (`Idempotency-Key`), `POST …/assignments/{aid}/regrade-stale` (không thân, 202, `Idempotency-Key`; chỉ nháp bản cũ chưa sửa; `skipped{reviewed, edited}`), `GET …/assignments/{aid}/guidance/stats`; `POST …/grading-results/publish` trả thêm `exempt{EDITED, ACCEPTED_AS_IS}` và `409 MIXED_GUIDANCE` (chỉ lưới an toàn cho bài chưa có người duyệt). Duyệt / sửa nháp bản cũ **không** bị chặn (P-106-5). Chi tiết: `docs/specs/FEAT-grading-guidance/SRS.md` v1.2 §6 + TL-1 §6 | Cờ: TEACHER (3 cờ), ADMIN (cả 4, riêng `REGRESSION_CAPTURE`); `reflect` / `decide` / `apply`: **chỉ TEACHER**; `regrade-stale`: TA, TEACHER; xem: TA, TEACHER; STUDENT không có route |
| Escalation | `GET …/tickets`, `GET …/tickets/{id}`, `GET /me/tickets`, `POST …/tickets/{id}/claim`, `…/release`, `…/answer`, `…/dismiss`, `GET …/tickets/{id}/knowledge-preview`, `POST` / `DELETE …/tickets/{id}/knowledge`, `PUT /courses/{id}/settings {escalation_threshold, version}` (TEACHER); sinh viên: `POST /chat/messages/{mid}/escalate`, `POST /chat/tickets/{id}/followup`, `…/confirm`, `…/confirm/undo` | TA, TEACHER (ngưỡng: TEACHER) |
| Thông báo | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read {link}`; thời gian thực qua `GET /api/v1/events` (SSE chung, sự kiện `notification`, `resync` → `GET /notifications`); **không** có `/notifications/stream` | – |
| Kiểm duyệt Threads | `POST …/threads/{tid}/report`, `POST …/posts/{pid}/report` (`DELETE` = rút trong 5 giây), `POST …/threads/{tid}/hide {reason}`, `POST …/posts/{pid}/hide {reason}`, `…/unhide`, `…/dismiss-reports`, `POST …/threads/{tid}/pin` / `unpin`, `GET …/moderation/queue`, `PUT/DELETE …/threads/{tid}`, `PUT/DELETE …/posts/{pid}` (chủ bài); `GET /admin/observability/failed-mail` (ADMIN, mục "Thư chưa gửi được") | TA, TEACHER ẩn / ghim |
| Chat riêng (P3) | `GET /chat/sessions?course_id=`, `POST /chat/sessions {course_id, document_id?}`, `POST /chat/sessions/from-draft {course_id, title?, body}` (bản nháp **không** lưu ở máy chủ), `DELETE /chat/sessions/{sid}`, `POST …/restore`, `GET /chat/sessions/{sid}/messages`, `POST /chat/sessions/{sid}/messages` (phản hồi là luồng SSE; `Idempotency-Key` = `client_msg_id`), `GET /chat/messages/{mid}/stream` (nối lại, `Last-Event-ID`), `POST …/cancel`, `POST …/retry`, `PUT …/feedback {value}`; `GET /me/exam-lock` (PE, khoá chat giờ thi) | STUDENT, chỉ chủ phiên |
| Threads (P3, mở rộng ở Sprint 12) | `GET/POST …/threads`, `POST …/threads/precheck` → `{allowed, reasons[], redacted_text, personal_question}`, `GET …/threads/{tid}` (trả theo nhánh ở Sprint 12), `GET …/threads/{tid}/similar`, `POST …/threads/{tid}/posts`, `POST …/posts/{pid}/verify`, `PUT …/posts/{pid}/correct`, `POST …/posts/{pid}/reject`. Sprint 12 thêm `GET …/posts/{pid}/replies`, `PUT/DELETE …/threads/{tid}/best-answer`, `POST …/threads/mentionable`, `POST …/posts/{pid}/ask-ai/retry`. | Member đọc, đăng, tra tag; chỉ người đã tag `@AI` được thử lại. TA, TEACHER xác nhận, sửa, loại, chọn hoặc bỏ câu hay nhất. |
| Threads: câu tương tự đã xác nhận (10.6, M4) | `POST …/threads/similar-confirmed {q}` → `[{thread_id, title}]` (≤ 3, chỉ nguồn `knowledge_items` POST; `[]` khi tắt / lỗi; 30 lần / phút / người). `POST` để bản nháp không vào log truy cập (P-106-3); chỉ đọc, không `Idempotency-Key` | Thành viên lớp |
| Tài liệu (P8) | `POST …/uploads/presign` (`purpose` = `document` \| `grade_import`), `POST …/uploads/complete` (202 `{job_id, document}`, `Idempotency-Key`), `GET …/documents`, `GET …/documents/stats`, `GET/PATCH/DELETE …/documents/{docId}`, `GET …/documents/{docId}/impact`, `GET …/documents/{docId}/chunks`, `PATCH …/documents/{docId}/chunks/{chunkId}`, `POST …/documents/{docId}/retry`, `POST …/documents/{docId}/reindex`, `POST …/documents/reindex` (cả lớp) | TA, TEACHER (xoá và lập chỉ mục lại cả lớp: TEACHER) |
| Luyện đề | `POST …/questions/{extract,generate,bulk}`, `GET …/questions/gen-stats`, `GET …/practice/{overview,history,weakness}`, `POST …/practice/start`, `GET/PATCH …/practice/attempts/{aid}`, `PUT …/practice/attempts/{aid}/answers/{itemId}`, `POST …/practice/attempts/{aid}/submit`, `POST …/practice/attempts/{aid}/items/{itemId}/{explain,feedback}`, `POST …/forms-import/preview`, `POST …/forms-import`; `purpose=forms_import` ở `POST …/uploads/presign` (xlsx / csv ≤ 5 MB) | Sinh viên: `practice/*`. Staff: `questions/{extract,generate,bulk,gen-stats}`. Chỉ TEACHER: `forms-import*` |
| Luyện đề (10.6, M6) | `PUT …/questions/{id}/review` và `POST …/questions/bulk {action: reject}` nhận `reject_reason` (tuỳ ý, 7 nhãn); `gen-stats` thêm `hints[]` | TA, TEACHER |
| Thư viện (P8) | `GET …/library?q=&type=&week=&category=` (`ETag`), `GET …/library/{docId}`, `GET …/library/{docId}/download` (URL ký sẵn 5 phút) | STUDENT (chỉ đọc) |
| Lịch (P8) | `GET …/calendar?from=&to=` (`ETag`, ≤ 62 ngày), `POST …/calendar/events`, `PUT/DELETE …/calendar/events/{eventId}`, `GET /calendar/feed.ics?token=` (không JWT; chỉ token ICS), `POST/GET/DELETE /me/calendar/ics-token` (chỉ lưu SHA-256; URL hiện một lần) | TA, TEACHER ghi sự kiện; token chỉ của chính mình |
| Thời gian học | `POST /activity/heartbeat {course_id, area, tab_id}`, `GET …/students/{uid}/study-time?weeks=`, `GET …/analytics/study-time?week=`, `GET /courses/{id}/me/study-time?weeks=` (sinh viên, của mình, qua guard lớp), `POST /me/tracking-notice/ack`, `PUT /me/settings {track_study_time}` (+ `GET /me/settings` trả `study_time.courses`), `PUT /courses/{id}/settings {allow_study_time_opt_out}` (TEACHER, chỉ khi lớp chưa có sinh viên) | – |
| Insight | `POST …/insights/knowledge-gap/generate`, `GET …/insights/knowledge-gap/latest`, `GET …/insights/knowledge-gap/{id}/export` | TA, TEACHER |
| Ngân sách LLM | `GET/PUT /admin/llm/budget`, `GET/PUT …/llm-budget` | ADMIN |
| LLM | `GET/POST/PUT/DELETE /admin/llm/providers`, `POST /admin/llm/providers/test` (khoá chưa lưu), `POST /admin/llm/providers/{id}/test`, `GET/PUT /admin/llm/routes`, `GET /admin/llm/usage` | ADMIN |
| Observability | `GET /admin/observability/summary`, `GET /admin/observability/requests`, `GET /admin/observability/requests/{id}` (ghi `audit_log` mỗi lần mở), `GET …/observability/summary` (tổng hợp theo lớp, không có nội dung) | ADMIN; TEACHER chỉ bản tổng hợp |
| Quản trị (PR) | `GET /admin/audit`, `GET /admin/health`, `PUT /admin/courses/{id}/features`, `POST …/archive`, `POST …/export`, `POST …/clone-to {semester}`; `GET/POST /me/privacy/export`, `POST /me/privacy/delete-request`, `GET/POST /me/consents` | ADMIN / bản thân |
| Tích hợp | `GET …/integrations/{kind}`, `PUT …/integrations/{imap\|teams}`, `POST …/integrations/{kind}/test`, `POST …/integrations/imap/sync-now` | `GET` = `courseGuard(Manage)` (TEACHER, ADMIN); `PUT` / `test` = `courseGuard(Manage)` + `RequireRole(Admin)`; `sync-now`: TA, TEACHER (ADMIN `403`) — dùng `GuardMode` sẵn có (TLR-20); SMTP chỉ đọc + `test` |

Lỗi thống nhất: `{code, message, details?, retry_after?}`; 401 chưa đăng nhập, 403 sai quyền/ngoài lớp, 409 xung đột trạng thái hoặc phiên bản, 422 validation, 429 rate limit, 503 quá tải (kèm `retry_after`).

### Quy ước cho MỌI API (D45)

| Quy ước | Chi tiết |
| --- | --- |
| Phân trang con trỏ | `?cursor=&limit=` (mặc định 30, tối đa 100) → `{items, next_cursor}`; sắp theo `(created_at, id)` |
| Idempotency | Header `Idempotency-Key` bắt buộc cho: trả lời ticket, công bố điểm, chốt điểm, xác nhận công thức, nộp bài thi thử/QUIZ, upload bài nộp, tạo báo cáo, `uploads/complete`, đăng thread, `chat/sessions/from-draft`. Lưu Redis 24 h, trả lại đúng response cũ (máy khách sinh khoá mới sau mọi 4xx và khi thân đổi). Gửi tin chat chống trùng bằng `UNIQUE (session_id, client_msg_id)` ở DB, không qua middleware chung |
| Khoá lạc quan | Tài nguyên sửa đồng thời được (`grade_entries`, `attendance_records`, `grade_schemes`, `grading_results`) có cột `version`; ghi sai phiên bản → 409 kèm giá trị hiện tại |
| Việc dài | `202 {job_id}`; `GET /jobs/{id}`; tiến độ đẩy qua SSE sự kiện `job.progress` |
| Cache HTTP | `ETag` + `If-None-Match` cho lịch, thư viện, công thức điểm, danh sách lớp |
| File | `POST …/uploads/presign` → client PUT thẳng lên object storage (URL ký kèm `Content-Length`, hết hạn 10 phút) → `POST …/uploads/complete`; tải xuống qua URL ký sẵn 5 phút sau khi kiểm quyền (`PresignGet` có tuỳ chọn `inline` cho xem trước PDF) |
| Thời hạn | Gateway đặt deadline cho mỗi request bằng `context.Context`; context đi thẳng xuống `internal/llm`; client huỷ yêu cầu thì huỷ lời gọi LLM, **trừ stream chat**: rớt kết nối (đóng tab, đổi mạng) **không** huỷ — lượt sinh tiếp tục tới `CHAT_STREAM_MAX_SECONDS` (120 s, ctx tách bằng `context.WithoutCancel` nhưng giữ danh tính, `trace_id`, hạn) và ghi `partial_content` để tải lại không mất câu trả lời; chỉ nút Dừng (`POST /chat/messages/{mid}/cancel`) huỷ tới provider (`proposals.md` #2) |
| SSE | Sự kiện có `id`; hỗ trợ `Last-Event-ID`; tối đa 2 kết nối mỗi người; heartbeat comment mỗi 25 s. Luồng chat (`POST …/messages`, `GET …/stream`) nằm ngoài nhóm nghiệp vụ (không timeout / giới hạn thân chung, không `RequireIdempotencyKey`), đệm bằng Redis Stream `ep:chat:buf:{mid}:{attempt}`, không tính vào hạn 2 kết nối |

Mọi API, kể cả nhóm chat/thread/document/analytics, theo quy ước này ngay từ đầu (D45). Không có API kế thừa từ Project III.

## 6. Provider LLM (D46)

Không còn gRPC và `shared-proto`: AI nằm trong cùng tiến trình Go, gọi bằng hàm chứ không qua mạng nội bộ.

**Registry provider.** Với `openai_compatible`, mỗi dòng `llm_providers` có base URL và khoá; `internal/llm` dùng `openai-go`, chọn theo `llm_task_routes.task` và `fallback_order`. Đường sinh chữ vẫn qua 9router. Ngoại lệ D60: Jev là provider `decision` duy nhất đang bật, không nhà dự phòng. `internal/llm` gọi qua bộ chuyển đổi HTTP dành cho decision, không dùng SDK riêng. ADMIN cấu hình địa chỉ, phiên bản, khoá và trần riêng trên web. Không dùng khoá Jev cho embedding.

| Hàm `internal/llm` | Dùng cho |
| --- | --- |
| `Chat(ctx, task, msgs, opts)` | Lời gọi một lượt, không stream |
| `Stream(ctx, task, msgs, opts)` | Trả lời chat / thread: đúng một lần sinh chữ mỗi câu hỏi (D47), token đẩy thẳng ra SSE sau khi `unmask_stream` |
| `Structured(ctx, task, msgs, jsonSchema, out)` | Mọi đầu ra có cấu trúc: chấm theo rubric, trích công thức điểm, sinh câu hỏi, báo cáo lỗ hổng kiến thức. Dùng `response_format: json_schema`; provider nào không hỗ trợ thì hạ xuống `json_object` + validate lại bằng schema, hỏng thì tính là lỗi provider và sang fallback |
| `Embed(ctx, texts)` | Khoá 1536 chiều; từ chối model khác chiều |
| `Decide(ctx, DecideRequest)` (D60) | Câu hỏi đóng noul / choice / score, trả xác suất, **0 token ra**. Ghi `llm_audit.task = 'DECIDE'`, nhưng **không** có tuyến trong `llm_task_routes`: dùng hàng provider `type = 'decision'` duy nhất đang bật, không chuỗi dự phòng; fallback nằm trong cascade. Đi cùng đường ống với `Structured`: che PII → giấy phép Scheduler (token bucket riêng `LLM_DECISION_RPM`) → `llm_audit` (`cascade_gate`, `cascade_path`) → cầu dao. **Chỉ** dùng ở ba cổng `THREADS_PRECHECK`, `INJECTION_FLAG`, `CHAT_ROUTING`. **Cấm**: khủng hoảng (regex, 0 lời gọi model), điểm, mức rubric, công thức, escalate |

**Cascade (`internal/llm/cascade.go`, D60; đặc tả: `docs/specs/FEAT-decision-model/SRS.md` §4).**

| Cổng | Policy (mặc định) | Phân vân / lỗi decision | Fallback cũng lỗi → `FAIL_CLOSED` |
| --- | --- | --- | --- |
| `THREADS_PRECHECK` | `AddOnly{ε = 0,05}`, `timeout_ms` 800 | Hết lượt Jev: chỉ dùng luật. Phân vân hoặc lỗi: `Structured` qua 9router (`THREADS_STRUCTURED_TIMEOUT` 6 s) nếu còn trần hệ thống | `503 POST_CHECK_UNAVAILABLE`; không lưu, giữ nháp và cảnh báo `DECISION_FAIL_CLOSED`; không hiện hộp thoại hai lối |
| `INJECTION_FLAG` | `AddOnly`, τ 0,5, `timeout_ms` 3.000, làn BATCH | cờ = regex OR `Structured` (P-11-9) OR decision | không thêm cờ; chấm vẫn xong |
| `CHAT_ROUTING` | 800 ms; ngưỡng Chat theo [AC D2a](specs/FEAT-private-chat-pii/AC-D2a-A3.md), phạm vi Threads theo [S06](specs/FEAT-thread-discussion/SRS-DOT-0.md#25-câu-ai-đầu-đi-qua-cổng-phạm-vi) | Giữ luật và sàn cũ khi cổng tắt hoặc kết quả không dùng được; không hỏi mô hình sinh chữ để định tuyến | Giữ đường cũ |

- `llm_audit.cascade_path` ∈ `FAST` / `FALLBACK` / `FAIL_CLOSED`. Không có cột nội dung; không bảng nào lưu đầu vào / đầu ra của decision.
- Hiệu lực(cổng, lớp) = `decision_gates.enabled` ∧ `course_decision_gates.enabled` ∧ provider `decision` sẵn sàng. Không có hàng nào thì **tắt**. Cấu hình đọc từ ảnh chụp trong bộ nhớ, làm mới bằng sự kiện `ep:decision:cfg` hoặc sau 60 s; không truy DB trên đường nóng. Mọi thay đổi ghi `audit_log`.
- Gọi Jev thật chỉ khi `LLM_DECISION_ALLOW_REAL = true`. Trần riêng lấy từ `llm_providers.daily_call_limit`; trống thì `LLM_DECISION_REAL_DAILY_CAP` (300 lời gọi/ngày, UTC+7). Tường lửa Threads áp bảng lỗi và hết lượt của SRS đợt 0 §2.3. `CHAT_ROUTING` trên web thật giữ tắt đến khi bộ kiểm mới đạt.
- Thiết kế mã: `docs/sprints/10.5/techlead.md` TL-1 (đọc kèm ghi chú "SRS thắng"). Vận hành: `docs/guides/decision-model.md`.

**Provider `fake`.** Một provider giả nằm trong `internal/llm`, bật bằng `LLM_PROVIDER=fake`: độ trễ và tỷ lệ lỗi cấu hình được, có chế độ phát lại (replay) các response đã ghi. Dùng cho CI, test tải và demo; CI không bao giờ gọi provider thật. Vì lớp tương thích OpenAI của mỗi provider mạnh yếu khác nhau, mỗi provider thật có một test hợp đồng đối chiếu với `fake`, chạy tay.

**Decision giả: model `decision-fake` trên provider `type = 'decision'`, giá 0** (SRS §4.6).
- Phát lại theo khoá `sha256(masked_input) + ":" + question_id`, đọc từ `internal/llm/testdata/decision-replay.json`.
- Thiếu khoá → `noul = 0,25` (`fake.UnknownNoul`, P-105-1 Q3): dưới ngưỡng "có" 0,5 và trên ε của mọi cổng. Với `choice`, các nhãn chia đều (`confidence = 1/n`, dưới mọi τ). Cả hai đều là lưỡng lự, nên cascade luôn đi fallback. `FAKE_DECISION_PROB` (P-105-1 Q2) ghi đè giá trị này, chỉ cho câu không có trong bản phát lại.
- Độ trễ log-chuẩn theo `LLM_DECISION_FAKE_P50_MS` / `_P95_MS` (426 / 682).
- Lỗi theo `LLM_DECISION_FAKE_ERROR_RATE`; chế độ `LLM_DECISION_FAKE_MODE` = `error` / `timeout` / `always_yes` / `always_no` cho E2E.
- Là mặc định ở dev / test / CI / seed / demo / eval, và không gọi mạng.

**`docling-serve` (hợp đồng cho `internal/ingest`, chốt theo `docs/research/2026-10-10-docling-arm64.md` và `proposals.md` #7).** Container riêng, chỉ HTTP, không trạng thái; image dẫn xuất `infra/docling/Dockerfile` (`FROM docling-serve-cpu:v1.36.0@sha256:…` + `vie.traineddata` của Tesseract); thuộc profile compose `ingest` (`docker compose --profile ingest up -d docling`); `mem_limit: 3g`, `restart: unless-stopped`; env `DOCLING_SERVE_ENG_LOC_NUM_WORKERS=1`, `DOCLING_SERVE_LOAD_MODELS_AT_BOOT=false`, `DOCLING_SERVE_MAX_NUM_PAGES=400`, `DOCLING_SERVE_MAX_FILE_SIZE=52428800`.

| Việc | Gọi |
| --- | --- |
| Sức khoẻ | `GET {DOCLING_URL}/ready` (cũng là healthcheck của compose) — đỏ thì tài liệu nằm `QUEUED`, tải lên vẫn nhận 202 |
| Trích văn bản | `POST {DOCLING_URL}/v1/convert/file/async` (multipart; worker **stream** object từ `platform/blob` vào thân, không ghi đĩa; không dùng `source` + URL ký sẵn vì docling chặn SSRF tới IP riêng của MinIO) với `pdf_backend=pypdfium2`, `do_ocr=false`, `do_table_structure=true`, `table_mode=fast`, `include_images=false`, `image_export_mode=placeholder`, `to_formats=["md"]`, `md_page_break_placeholder=<!-- page -->` |
| Chờ kết quả | poll `GET /v1/status/poll/{task_id}` mỗi 2 s tới `success` / `failure`, rồi `GET /v1/result/{task_id}` và **kiểm `status` trong thân kết quả** (`success` / `partial_success` mới đi tiếp; `task_status=success` vẫn có thể đi với kết quả `failure`) |
| Bản scan (OCR) | lượt 1 `do_ocr=false`; văn bản ra < 100 ký tự / trang thì lượt 2 `do_ocr=true`, `ocr_preset=tesseract`, `ocr_lang=["vie"]` (không `vi`; RapidOCR mặc định mất dấu tiếng Việt, EasyOCR tốn 4,3 GiB RAM); sau lượt 2 vẫn < 50 ký tự → `NO_TEXT` |

Ngưỡng đo trên máy dev: RAM ≤ 3 GiB; PDF có chữ ≤ 1 s / trang, bản scan ≤ 6 s / trang (`proposals.md` #16). Backend mặc định `docling_parse` làm chết tiến trình (đã tránh bằng `pypdfium2`); server giữ hàng việc trong bộ nhớ nên chết là mất việc đang chạy → worker thử lại.

Việc ingest đi qua `jobs` kind `document.ingest` → handler chỉ `XADD ep:ingest`; một **consumer ingest riêng** (`INGEST_WORKERS`, mặc định 1) nhận việc, gia hạn thuê mỗi 60 s, ≤ 1 tài liệu `PROCESSING` mỗi lớp — không chạy trong consumer outbox tuần tự. Worker đặt deadline cho mỗi lần gọi (`INGEST_EXTRACT_TIMEOUT`), thử lại ≤ 3 lần với lỗi tạm thời rồi `FAILED` (`EXTRACT_UNAVAILABLE`); lỗi không thử lại được (`NO_TEXT`, `TOO_MANY_PAGES`, `HASH_MISMATCH`) `FAILED` ngay; lý do hiển thị cho giảng viên.

Tool agent (`internal/agent`, chỉ kênh chat riêng): `get_my_attendance`, `get_my_participation`, `get_my_grade_summary`, `what_if_final_grade`, `get_exam_schedule`, `get_upcoming_events`; cả hai kênh: `search_library`. Tool nhận `user_id` từ trusted context (claim JWT), không bao giờ từ đầu ra LLM.

## 7. Frontend

| Route | Màn hình | Vai trò | Phase |
| --- | --- | --- | --- |
| `/` | Hôm nay theo vai trò (M14) | Tất cả | PU (khung), P2 (dữ liệu xếp hạng) |
| `/login`, `/register`, `/profile`, `/settings` | Dựng lại theo `DESIGN.md` | Tất cả | PU |
| `/join`, `/join/[code]` | Nhập mã → xem trước lớp → tham gia | STUDENT | P2 |
| `/class/members`, `/class/settings` | Thành viên, yêu cầu chờ duyệt, mã tham gia, cài đặt lớp (mở từ bộ chọn lớp → "Quản lý lớp này", không thêm mục sidebar) | TA, TEACHER | P2 |
| `/admin/courses`, `/admin/users` | Mở lớp, gán giảng viên / TA, tài khoản giảng viên | ADMIN | P2 |
| `/dev/ui` | Trưng bày primitive × trạng thái (chỉ môi trường dev) | – | PU |
| `/chat` | Chat riêng: dòng "Đã ẩn n thông tin cá nhân", trích nguồn, khối kết quả tool (lịch, tài liệu), Dừng / Thử lại; sinh viên không thấy con số tự tin, nút "Nhờ giảng viên hỗ trợ" ẩn tới sprint 7 (P4) | STUDENT | P3 |
| `/threads`, `/threads/[id]` | Threads + Verify + hộp thoại tường lửa | Tất cả | P3, P4 |
| `/inbox` | Hàng chờ escalation, trả lời trong app | TA, TEACHER | P4 |
| `/students`, `/students/[id]` | CRM + hồ sơ 360 (gộp `/at-risk`) | TA, TEACHER | P5 |
| `/attendance` | Lưới điểm danh + ghi phát biểu | TA, TEACHER | P5 |
| `/attendance/display` | Màn chiếu điểm danh: QR xoay + mã ngắn + số đã điểm danh; ngoài khung ứng dụng (`app/(present)/`) | TA, TEACHER | 10.8 |
| `/checkin` | Sinh viên tự điểm danh: tự gửi khi có `#token`, quét trong app, nhập mã ngắn (`app/(checkin)/`) | STUDENT | 10.8 |
| `/me` | Điểm, chuyên cần, điểm cộng, thời gian học, giải trình điểm | STUDENT | P5, P6 |
| `/gradebook`, `/gradebook/scheme` | Sổ điểm; xác nhận công thức từ quy chế | TEACHER | P6 |
| `/grading`, `/grading/[submissionId]` | Hai tab: **Bài tập** (tạo / sửa / công bố bài) và **Hàng chờ chấm** (khớp tay, duyệt cạnh nhau, công bố điểm, phúc khảo) | TA, TEACHER | P7 |
| `/assignments/[id]` | Sinh viên: đề bài, nộp bài, trạng thái, điểm + nhận xét đã công bố, `Yêu cầu xem lại`. Vào từ Hôm nay, Lịch, Kết quả của tôi — không thêm mục sidebar | STUDENT | P7 |
| `/verify-email`, `/forgot-password`, `/reset-password`, `/invite/[token]` | Luồng tài khoản F1 | Tất cả | P2 |
| `/settings/privacy`, `/help`, `/admin/audit`, `/admin/health` | Quyền dữ liệu cá nhân, trợ giúp, kiểm toán, sức khoẻ hệ thống | – | PR |
| `/documents` | Upload + cờ RAG/hiển thị + loại mới | TA, TEACHER | P8 |
| `/library` | Thư viện sinh viên: tìm trước, lọc tuần / chủ đề / loại | STUDENT | P8 |
| `/library/[id]` | Chi tiết tài liệu: xem trước PDF (URL ký sẵn), `Tải xuống`, `Hỏi AI về tài liệu` | STUDENT | P8 |
| `/calendar` | Lịch tuần / tháng / danh sách + `Thêm vào lịch` (ICS); Staff thêm sự kiện | STUDENT, TA, TEACHER | P8 |
| `/questions` | Ngân hàng câu hỏi (trắc nghiệm + bài code) + duyệt | TA, TEACHER | PE, P9 |
| `/exams`, `/exams/[id]`, `/exams/[id]/results` | Bài thi hằng tuần: soạn, lên lịch, kết quả lớp, nghi chép | TA, TEACHER | PE |
| `/exams/[id]/take` | Làm bài thi (trắc nghiệm / code C/C++), đồng hồ, xem điểm sau khi đóng | STUDENT | PE |
| `/practice`, `/practice/[attemptId]`, `/practice/history` | Luyện đề, thi thử (không tính điểm) | STUDENT | P9 |
| `/insights` | Báo cáo lỗ hổng kiến thức | TA, TEACHER | P10 |
| `/observability` | Quan sát hệ thống AI (TEACHER chỉ thấy tổng hợp của lớp mình, không có nội dung prompt) | ADMIN, TEACHER | P10 |
| `/settings/llm`, `/settings/integrations` | Provider/model; SMTP/IMAP/Teams | ADMIN | P1, P7 |
| `/analytics` | Giữ; thêm thẻ escalation, PII, chi phí | TA, TEACHER | P10 |

Hợp đồng bố cục từng route: `design/DESIGN.md` §14. Cấu trúc frontend:

```text
frontend/src/
  shared/
    styles/tokens.css        # nguồn token duy nhất (từ design/DESIGN_TOKENS.css)
    ui/                      # primitive: AppShell, Sidebar, TopBar, PageHeader, Section, ActionList, Toolbar, DataTable,
                             #   Tabs, SegmentedControl, InlineNotice, StatusText, Field, EmptyState, Skeleton, Drawer, Dialog, Composer…
    domain/                  # PIIProtectionNotice, CitationList, VerificationState, EscalationRow, StudentRiskSummary, AttendanceGrid,
                             #   GradeCalculation, GradeSchemeReview, SubmissionReview, QuestionReview, KnowledgeGapTopic, LLMRouteTable, RequestTraceDetail
    data/                    # apiClient, query client, useSSE, chatStream (fetch + ReadableStream cho SSE của POST …/messages), uploadFile (PUT presigned), useAutosaveDraft, useUndoableAction
    i18n/vi.ts               # chuỗi hiển thị + bảng dịch khái niệm (DESIGN.md §13)
  features/<module>/         # lắp ghép từ shared/, không tự tạo primitive
  app/                       # route
frontend/public/brand/       # logo-edupilot.svg, logo-edupilot-mark.svg, favicon.svg
```

Toàn cục: chuông thông báo; bộ chọn lớp; banner nhắc công thức điểm (TEACHER/TA); hook `useActivityHeartbeat(area)` ở layout; hộp thoại minh bạch theo dõi thời gian (STUDENT, một lần).

## 8. Biến môi trường mới

| Biến | Dùng cho |
| --- | --- |
| `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS` | Gateway Go |
| `APP_ENCRYPTION_KEY` | AES-GCM |
| `ACCESS_TOKEN_TTL` (15m), `REFRESH_TOKEN_TTL` (14d), `SESSION_ABSOLUTE_TTL` (30d), `COOKIE_DOMAIN` | Phiên đăng nhập |
| `AUTH_COOKIE_SECURE` (mặc định `true`; chỉ `false` tắt) | Cookie `ep_rt` có thuộc tính `Secure`; `false` chỉ để chạy HTTP thuần trong LAN (`docs/DEVELOPMENT.md` mục 5.6) |
| `EP_LAN_SITE` (mặc định rỗng) | Caddy local: `http://<IP LAN>` bật khối HTTP thuần cho host đó (`docs/DEVELOPMENT.md` mục 5.6) |
| `SUPPORT_RESOURCES_VI` | Thông tin hỗ trợ sinh viên do trường cung cấp (F3) |
| `OIDC_ENABLED`, `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Đăng nhập bằng tài khoản trường, mặc định tắt (PR) |
| `CLAMAV_URL`, `BACKUP_TARGET`, `ALERT_EMAIL` | Quét file, sao lưu, cảnh báo (PR) |
| `BLOB_ENDPOINT`, `BLOB_BUCKET`, `BLOB_ACCESS_KEY`, `BLOB_SECRET_KEY`, `BLOB_USE_SSL` | Object storage (dev → MinIO) |
| `PGBOUNCER_URL`, `DB_MAX_CONNS` | Pool kết nối |
| `APP_DB_PASSWORD` | Mật khẩu vai Postgres `edupilot_app` (gateway / worker; không superuser, migration 00030). Bỏ trống = `POSTGRES_PASSWORD`. Compose dựng `DATABASE_URL` / `PGBOUNCER_URL` của gateway / worker từ biến này; `DATABASE_URL` trong `.env.local` là vai chủ, chỉ `gateway migrate` dùng |
| `LLM_MAX_CONCURRENCY`, `LLM_BATCH_SHARE`, `LLM_QUEUE_MAX` | Scheduler: luồng đồng thời, phần hạn mức tối đa cho làn BATCH (mặc định 0,5), độ dài hàng chờ INTERACTIVE |
| `LLM_PROVIDER` (`fake` trên CI), `LLM_REQUEST_TIMEOUT`, `LLM_EMBED_DIMS` (1536) | `internal/llm`: provider mặc định khi bảng trống, thời hạn mỗi lời gọi, số chiều embedding khoá cứng |
| `LLM_DECISION_TIMEOUT` (`800ms`), `LLM_DECISION_ALLOW_REAL` (`false`), `LLM_DECISION_REAL_DAILY_CAP` (`300`), `LLM_DECISION_RPM` (`150`), `LLM_DECISION_BASE_URL`, `THREADS_STRUCTURED_TIMEOUT` (`6s`) | D60 / `FEAT-decision-model` SRS §8. Cổng có `timeout_ms` riêng thì ghi đè hạn mặc định. Cấu hình provider trên web ưu tiên hơn env. Jev thật cần `ALLOW_REAL`, có token bucket và trần riêng theo ngày UTC+7. `THREADS_STRUCTURED_TIMEOUT` là hạn của nhánh mô hình dự phòng khi kiểm bài công khai. |
| `LLM_DECISION_FAKE_P50_MS` (`426`), `LLM_DECISION_FAKE_P95_MS` (`682`), `LLM_DECISION_FAKE_ERROR_RATE` (`0`), `LLM_DECISION_FAKE_MODE` (`error` / `timeout` / `always_yes` / `always_no`, mặc định trống) | `decision-fake`: độ trễ log-chuẩn, tỉ lệ lỗi, chế độ ép cho E2E |
| `DECISION_ALERT_TICK` (`5m`), `DECISION_ALERT_DEDUPE` (`6h`) | Worker: chu kỳ kiểm và khoảng khử trùng cảnh báo của decision model |
| `THREAD_ASK_AI_ENABLED` (`false`), `THREAD_ASK_AI_PER_THREAD_DAILY` (`10`) | Sprint 12: công tắc `@AI` trong nhánh; trần theo câu hỏi mỗi ngày (đếm trong DB, `0` là không trần). Bật theo [plan Sprint 12](sprints/12/plan.md), không tự bật. |
| `OBS_ALERT_TICK` (`5m`), `OBS_PURGE_TICK` (`24h`), `OBS_PAYLOAD_DAYS` (`30`), `OBS_ALERT_DEDUPE` (`6h`), `JAEGER_BASE_URL` (rỗng) | Trang Quan sát AI (P10): chu kỳ cảnh báo, chu kỳ dọn và số ngày giữ `llm_request_payloads`, khử trùng cảnh báo, liên kết sang Jaeger (rỗng = không hiện) |
| `AI_SUMMARY_TIMEOUT` (`20s`, 5–120 s), `AI_SUMMARY_PER_HOUR` (`10`), `KNOWLEDGE_EMBED_TIMEOUT` (`10s`, 1 s–1 phút) | Tóm tắt AI hồ sơ 360 (gateway); nhúng của kho tri thức (worker). Nhà cung cấp thật: `60s` / `45s` (P-11-107; Gate P10), đặt trong `.env.local` |
| `DOCLING_URL` | Địa chỉ `docling-serve` cho `internal/ingest` (dev → `http://docling:5001`) |
| `GUIDANCE_ENABLED` (`true`), `GUIDANCE_MIN_RESULTS` (`5`), `GUIDANCE_MIN_EDITS` (`3`), `GUIDANCE_MIN_DELTA` (`0.5`), `GUIDANCE_MIN_SUPPORT` (`2`), `GUIDANCE_MAX_ITEMS` (`8`), `GUIDANCE_MAX_CASES` (`60`), `GUIDANCE_TEXT_MAX` (`400`), `REFLECT_MAX_PER_HOUR` (`3`), `REGRADE_MAX_BATCH` (`200`) | Lưu ý chấm (D62, SRS FEAT-grading-guidance 4.1). `GUIDANCE_ENABLED=false` là công tắc cứng: API ghi trả `409 GUIDANCE_DISABLED`, grader ghim `0`. Sai kiểu → tiến trình không khởi động, nêu tên biến |
| `REGRESSION_MIN_DELTA` (`1.0`), `REGRESSION_MAX_REL` (`0.10`), `REGRESSION_EXPORT_ALLOWED` (`false`) | Ca hồi quy + `cmd/regress` (D61 (6)): ngưỡng ghi ca, ngưỡng "Có lùi", cho phép xuất văn bản (mặc định cấm) |
| `CHAT_DAILY_PER_USER`, `THREAD_AI_DAILY_PER_USER`, `THREAD_POST_PER_MIN`, `THREAD_COMMENT_PER_MIN` (đều `0` = tắt) | Hạn mức theo người: câu hỏi chat / ngày, lần AI trả lời thread / ngày, đăng thread và bình luận / phút |
| `RAG_SIM_FLOOR` (`0.25`), `RAG_SIM_CEIL` (`0.65`) | Sàn / trần cosine của truy xuất: chuẩn hoá độ tin cậy; ở chat riêng còn quyết lời từ chối của model có thuộc môn không (mở ticket); Threads dưới sàn không gọi model sinh chữ |
| `RAG_GATE_FLOOR` (`0.20`) | Lưới an toàn của chat riêng: không có đoạn nào hoặc max(cosine) dưới mức này mới trả câu mẫu không gọi model (đợt 1, `docs/ai-review`) |
| `RAG_QUERY_REWRITE` (`true`), `RAG_REWRITE_TIMEOUT` (`800ms`) | Đợt 2: một lời gọi `llm.Structured` (`CLASSIFY`, ≤ 200 token ra) viết lại câu hỏi thành bản tiếng Việt đứng riêng + bản tiếng Anh, rồi tìm thêm **0–2** lần (bỏ bản rỗng / trùng câu gốc), gộp RRF k = 60 (`rag.FuseRRF`; đoạn kề dùng chung ngân sách 3200 ký tự như `RagSearch`). Một hạn chung cho viết lại + nhúng + tìm thêm; quá hạn hoặc **bất kỳ** bước nào lỗi thì bỏ **hết** phần thêm, kết quả y như lần tìm câu gốc. Lời gọi phụ chỉ được thu lượt trần ngày khi còn lại ≥ 1 lượt cho lần sinh CHAT, và sai schema không tính vào cầu dao chung với CHAT. Khoá cache câu trả lời có thêm cờ này và chữ ký tuyến `CLASSIFY`. Đặt `false` để tắt |
| `RAG_RERANK_URL`, `RAG_RERANK_API_KEY`, `RAG_RERANK_MODEL`, `RAG_RERANK_TIMEOUT` (`400ms`) | Đợt 2: rerank cross-encoder (`llm.RerankClient`). **Bị chặn trong mã** (`llm.RerankAllowed()` = false): đặt URL chỉ ghi cảnh báo, không gửi gì, cho tới khi lời gọi được che danh tính, qua Scheduler và ghi `llm_audit`. Rỗng = tắt |
| `CHAT_POSTCHECK` (`false`), `CHAT_POSTCHECK_THRESHOLD` (`0.6`), `CHAT_POSTCHECK_SAMPLE` (`1`) | Đợt 3: kiểm sau trả lời (`agent.PostChecker`). Sau khi gửi `done`, câu trả lời có thẻ nguồn `tai_lieu` được chấm độ bám `<ngữ_cảnh>` bằng một lời gọi `llm.Structured` (`UTILITY`, làn BATCH) trong goroutine nền, tối đa 4 việc cùng lúc. Kết quả ghi log `kiểm sau trả lời` (không có chữ câu hỏi / câu trả lời) và `PostCheckSink`. Không thêm độ trễ, không đổi D47 trên đường hỏi–đáp, nhưng thêm chi phí. Ngữ cảnh quá 70.000 ký tự chỉ gửi các đoạn câu trả lời dẫn `[n]` (không đủ chỗ hoặc không dẫn đoạn nào thì bỏ chấm, `PostCheckResult.Skipped`); thẻ khung bị bỏ lặp nên không ghép lại được. Chưa có bảng lưu cờ cho giảng viên |
| `CHAT_FULL_CONTEXT` (`false`), `CHAT_FULL_CONTEXT_MAX_CHARS` (`60000`) | Đợt 3: lớp có tổng chữ tài liệu (sinh viên thấy, dùng cho AI, đoạn audience ALL) không quá ngưỡng thì toàn bộ tài liệu thành tin user đầu tiên sau system (`agent.FullContext`), giữ tiền tố lời nhắc cố định để nhà cung cấp đệm. Dựng lại khi `rag.Version` đổi hoặc sau 10 phút. Truy xuất vẫn chạy cho lưới an toàn và độ tin cậy. Đếm cả tiêu đề mục; vượt ngưỡng thì dừng đọc ngay (không đọc nốt tài liệu) → truy xuất như cũ. Hỏi theo `document_id` chỉ đưa MỘT tài liệu và lời dẫn nói đúng như vậy. Khoá cache câu trả lời mang `|full<ngưỡng>` |
| `THREAD_AI_SHARED_PIPELINE` (`false`) | Đợt 3 (worker): câu AI đầu ở Threads dùng `agent.Agent.Retrieve` / `GateBelow` của chat riêng (kèm `RAG_QUERY_REWRITE`, `RAG_RERANK_*` nếu bật) thay cho bảng ngưỡng 0,36 / 0,52; thẻ `chung` được đăng kèm `GeneralKnowledgeLead`, không dẫn nguồn. Dùng cho cả hai luồng: câu AI đầu (`Answer`) và lượt `@AI` (`AskHandler`), cùng làn NEAR_REALTIME. Câu quy chế (`agent.AsksRegulation` trên tiêu đề, thân, bài `@AI`, bài trong nhánh) đóng đường chung: không `chung`, không `hon_hop`; `hon_hop` chỉ nhận khi tách rõ bằng dòng `MixedLead`; mọi câu đăng phải có `[n]` hợp lệ trừ câu `chung` có nhãn |
| `INGEST_EMBED_CONTEXT` (`false`) | Đợt 2, worker nạp tài liệu: chuỗi nhúng của đoạn = tên tài liệu + tiêu đề mục + ~120 ký tự cuối đoạn trước + văn bản (`ingest.ContextEmbedInput`). Cột `text` và trích dẫn không đổi. Bật rồi chạy nhúng lại cho mọi lớp |
| `THREAD_SUGGEST_MIN` (`0.80`), `THREAD_SUGGEST_RPM` (`30`), `QUESTION_HINTS_MIN_REJECTS` (`5`), `QUESTION_HINTS_WINDOW_DAYS` (`90`) | M4 câu tương tự đã xác nhận (cosine, giới hạn mỗi người); M6 khối "Tránh" khi sinh câu hỏi |
| `GRADING_WORKERS`, `INGEST_WORKERS` | Số consumer đồng thời |
| `APP_PUBLIC_URL` | Deep link mail, ICS |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Gửi mail (dev → Mailpit 1025) |
| `IMAP_HOST`, `IMAP_USER`, `IMAP_PASS`, `IMAP_POLL_SECONDS`, `IMAP_TRUSTED_AUTHSERV_ID` | Nhận bài nộp; `IMAP_TRUSTED_AUTHSERV_ID` rỗng (production) → không thư nào tự khớp (cần `Authentication-Results` `dmarc=pass` của máy chủ thư tin cậy — TLR-2); compose local: `mx.edupilot.test` |
| `TEAMS_ENABLED`, `TEAMS_TENANT_ID`, `TEAMS_CLIENT_ID`, `TEAMS_CLIENT_SECRET` | Adapter Teams; mặc định trong mã tắt (`TEAMS_ENABLED=false`), compose local đặt bật và trỏ vào mock-graph; tệp compose production (phase PR) phải đặt `TEAMS_ENABLED=false` — `proposals.md` sprint 9 #14 |
| `GRAPH_BASE_URL`, `GRAPH_AUTH_URL`, `GRAPH_FILE_HOSTS`, `TEAMS_DOWNLOAD_PARALLEL` | Thật: `https://graph.microsoft.com/v1.0`, `https://login.microsoftonline.com`; `GRAPH_FILE_HOSTS` mặc định = host của `GRAPH_BASE_URL` (Graph thật: thêm host SharePoint); `TEAMS_DOWNLOAD_PARALLEL` = 4. Dev: `http://mock-graph:8090/v1.0`, `http://mock-graph:8090` |
| `PII_NER_ENABLED` | ~~Tầng NER~~ — cắt theo D46 (không còn NER tiếng Việt); giữ tên biến làm chỗ mở rộng, mặc định tắt |
| `SEED_ON_EMPTY_DB`, `SEED_DEFAULT_PASSWORD` | Seed |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` | Chỉ dự phòng: khoá trong `llm_providers` luôn thắng, env lấp các tác vụ chưa có tuyến trong DB; `/settings/llm` ghi rõ khi đang dùng khoá này. Trên Mac: sinh chữ đi 9router (2026-11-14) hoặc OpenCode Go (2026-11-24, P-11-106); khoá của cả hai nằm trong `llm_providers` (mã hoá), không ở env. `GEMINI_API_KEY` còn là khoá dự phòng của provider `decision` khi bản ghi không có khoá. Môi trường thật dùng gói **trả phí** (`PRODUCTION_READINESS.md` §1) |
| `ATTENDANCE_*`, `CHECKIN_*`, `ATTESTATION_*`, `GEO_*`, `SPOT_CHECK_*`, `DEVICE_CHALLENGE_*`, `DISPLAY_RATE_PER_MIN`, `CAMPUS_CIDR_MAX`, `TOKEN_LATE_EXTRA_MS`, `APP_SERVER_URL` | Điểm danh tự phục vụ: bảng ở SRS `FEAT-attendance-selfcheck` §4.1, mặc định và khoảng hợp lệ ở `internal/platform/config/config.go` (kiểu `Attendance`), cách dùng ở §11 |

Mọi biến `config.go` đọc đều được `docker-compose.local.yml` chuyển vào container (khối `x-app-env`, `${X:-}` = rỗng thì dùng mặc định trong mã); `TestComposeEveryEnvReachesAService` chặn biến mới bị quên. Tên image theo project: `${COMPOSE_PROJECT_NAME:-edupilot}-<service>`.

## 9. Seed (`scripts/seed.mjs`, idempotent, gọi API thật theo đúng luồng: Admin mở lớp → gán giảng viên → sinh viên vào lớp)

Một giảng viên phụ trách **hai lớp cùng học phần An ninh mạng**, mỗi lớp 30 sinh viên. Hai lớp cố ý ở hai trạng thái khác nhau để demo được nhiều tình huống.

| | Lớp 1 — mã lớp `761987` | Lớp 2 — mã lớp `761988` |
| --- | --- | --- |
| Trạng thái | Đang chạy giữa kỳ, tuần 10 | **Mới được phân công**: thông báo nhận lớp còn chưa đọc, việc "Thiết lập lớp mới" đang mở |
| Sinh viên | 30, vào bằng import danh sách | 30: 24 đã vào bằng mã, 3 **đang chờ duyệt** (lớp này bật yêu cầu duyệt), còn 3 chỗ trống để demo nhập mã trực tiếp |
| Công thức điểm | Đã xác nhận từ quy chế môn học | **Chưa xác nhận** → banner nhắc nhở, nút Chốt điểm bị khoá |
| Tài liệu | 6 bài giảng, 1 quy chế trường, 1 quy chế môn học, 2 đề cũ, 2 đáp án | Chia sẻ từ lớp 1 (không nhúng lại), trừ quy chế môn học chưa tải |
| Dữ liệu học | Đầy đủ như bảng dưới; câu hỏi lệch về 2 chủ đề A, B | 3 tuần dữ liệu; câu hỏi lệch về chủ đề C → báo cáo lỗ hổng của hai lớp khác nhau |

3 sinh viên học **cả hai lớp** (57 tài khoản sinh viên riêng biệt) để kiểm bộ chọn lớp phía sinh viên và kiểm cách ly dữ liệu giữa hai lớp.

| Tài khoản | Vai trò | Email | Hồ sơ |
| --- | --- | --- | --- |
| Admin | ADMIN | `admin@edupilot.local` | Đã mở 2 lớp và gán giảng viên; cấu hình LLM, tích hợp |
| Giảng viên | TEACHER | `teacher@edupilot.local` | Phụ trách lớp 1 và lớp 2; có 1 thông báo nhận lớp chưa đọc |
| Trợ giảng | TA | `ta@edupilot.local` | Lớp 1 (Phạm Quốc Bảo) |
| Sinh viên A | STUDENT | `sv.gioi@edupilot.local` | Lớp 1 + lớp 2. Chuyên cần 100%, nhiều điểm cộng |
| Sinh viên B | STUDENT | `sv.kha@edupilot.local` | Lớp 1. Vắng 2, có bài nộp muộn |
| Sinh viên C | STUDENT | `sv.nguyco@edupilot.local` | Lớp 1. Vắng 5, thiếu bài, thời gian học dưới ngưỡng 3 tuần → cần chú ý |
| Sinh viên D | STUDENT | `sv.moi@edupilot.local` | **Chưa vào lớp nào** → dùng để demo nhập mã tham gia lớp 2 |
| Kiểm an toàn | STUDENT | `sv.chuaxm@…`, `sv.lech@…` | Chưa xác minh email; MSSV trùng Sinh viên B (kiểm quy tắc nối) — chi tiết `docs/specs/FEAT-course-foundation/SRS.md` 4.8 |

Các sinh viên còn lại: tên sinh ngẫu nhiên, MSSV `2022xxxx` không trùng MSSV thật, cùng mật khẩu `SEED_DEFAULT_PASSWORD`. Mã tham gia seed cố định để viết kịch bản demo: lớp 1 `AN7K2MQ`, lớp 2 `BX4P9TW`.

Dữ liệu của **lớp 1** (lớp 2 có phiên bản rút gọn 3 tuần):

| Dữ liệu | Số lượng |
| --- | --- |
| Buổi học | 15 (9 đã diễn ra và đã điểm danh + buổi 10 = hôm nay, chưa điểm danh) |
| Điểm danh | 270 bản ghi (buổi 1–9 × 30 sinh viên; buổi 10 hôm nay **chưa** điểm danh — cho kịch bản demo), vắng TB ≈ 8% (`proposals.md` #7) |
| Phát biểu | ≈ 60, phân bố lệch |
| Bài tập | **Bài tập 03** (ESSAY, đã hết hạn, có đáp án + rubric 4 tiêu chí, kênh IN_APP / UPLOAD / IMAP, chưa chấm) + **Bài tập 04** (cùng đề / rubric, kênh IN_APP + TEAMS, chưa bài nộp — cho `Đồng bộ từ Teams`); bỏ QUIZ (P9) — `proposals.md` sprint 9 #5 |
| Bài nộp | Bài tập 03: 26 bản ghi (25 tệp + phiên bản 2 của sv12; 13 IN_APP, 8 IMAP, 5 UPLOAD; 3 chưa khớp; 6 sinh viên không nộp), nạp bằng API thật, thư qua `cmd/mock-imap`; ≈ 85 file và 20 bài chấm tay (E3) thuộc `seed-t1` của P10 — `docs/specs/FEAT-assignments/fixtures/seed-plan.csv` |
| Dữ liệu mock-graph | `testdata/mock-graph/` sinh từ `fixtures/teams-plan.csv`: lớp 1, 4 bài tập (chỉ Bài tập 04 có bài nộp), 30 thành viên, 25 `submitted` (24 sinh viên lớp 1 + 1 email ngoài lớp) + 3 `working` + 2 `returned` |
| Quy chế môn học | QT 40% / CK 60%; +0,25 mỗi lần phát biểu, trần +1,0; −0,5 mỗi buổi vắng không phép từ buổi thứ 3. Lớp 1: `seed/demo/quy-che-lop1.pdf` (mô phỏng, dựng từ `docs/specs/FEAT-gradebook/fixtures/quy-che-lop1.md`) là `COURSE_POLICY`; `seed/documents/Quyche.pdf` là quy chế đào tạo của trường (`OTHER`, `category = 'Quy chế trường'`); lớp 2 chưa có quy chế (`proposals.md` sprint 8 #2) |
| Câu hỏi | 80 đã duyệt + 20 chờ duyệt (chia sẻ sang lớp 2) |
| Lịch | 4 deadline, 1 giữa kỳ, 1 cuối kỳ (tương lai) |
| Threads / chat / ticket | 12 thread; ≈ 150 câu hỏi chat lệch về 2 chủ đề + 10 câu ngoài tài liệu; 5 ticket đủ trạng thái (`OPEN` mới, `OPEN` quá hạn, `CLAIMED`, `ANSWERED`, `CLOSED`) — `proposals.md` #7 |
| Thời gian học | 10 tuần `study_time_daily` cho 30 sinh viên (ghi bằng lệnh `gateway admin seed-study-time`, chỉ `APP_ENV ∈ {dev, test}`); lớp 1 `allow_study_time_opt_out = true`, lớp 2 `= false` (TEACHER đặt trước khi import sinh viên — Q1, Q25) |
| Đối chiếu | `seed/expected_final_grades.csv` (tính tay, lớp 1, 30 dòng), `seed/expected_risk.csv` (at-risk lớp 1 sau tín hiệu `GRADE`) |

## 10. Kiểm thử

| Tầng | Công cụ | Bắt buộc |
| --- | --- | --- |
| Unit Go | `go test`, testify, table-driven | Grade Engine (biên làm tròn), Quiz Engine, khớp bài nộp, RBAC theo lớp, AES-GCM, tường lửa PII |
| Tích hợp Go | testcontainers-go + REST API Mailpit | Escalation → mail; IMAP → bài nộp; finalize; heartbeat |
| Contract | `internal/contract`: response thật khớp schema `api/openapi.yaml` (D45) | Mọi endpoint; chạy trong CI |
| Unit Go — AI | `go test` với provider `fake` | `internal/privacy` (detector, phân loại kênh, redact, mask/unmask_stream với token cắt ở mọi vị trí), `internal/llm` (fallback, cầu dao, hạn mức), `internal/grading` (parser structured output), `internal/agent` (tool từ chối hỏi hộ) |
| Hồi quy AI | `go test` + golden set (`benchmarks/`) | Guardrails, injection (chat + bài nộp), citation, lọc `ANSWER_KEY` |
| E2E | Playwright | Hỏi điểm; escalate–trả lời; điểm danh; chấm–công bố; thi thử |
| Đánh giá | `make eval` | E1–E6 |
| Tải | k6 + `scripts/seed-t1.mjs` (1.000 SV, 20 lớp) + provider LLM giả có độ trễ 5–15 s | SLO ở `SYSTEM_DESIGN.md` mục 5; kịch bản hỗn hợp chat + chấm 1.000 bài |
| Hỗn loạn nhỏ | Script giết worker / Redis / `docling-serve` giữa chừng | 0 việc thất lạc; chat suy giảm đúng kiểu |
| UX | `@axe-core/playwright`, Lighthouse CI (mobile), Playwright ở 375 px và mạng 3G chậm | Cổng UX ở `UX.md` mục 6 |

Test gọi provider LLM thật nằm sau build tag `llm`, không chạy trên CI. CI sau PG: `go vet`, `golangci-lint`, `go test -race ./...`, `sqlc diff`, frontend lint + build.

## 11. Điểm danh tự phục vụ (sprint 10.8, `FEAT-attendance-selfcheck`)

Nghiệp vụ ở SRS; mục này chỉ là hợp đồng kỹ thuật (TL-2, `docs/sprints/10.8/techlead.md`). Không có service mới, không có thư viện Go mới (D46). Đường nóng `POST …/checkins` không gọi dịch vụ ngoài, không LLM; Redis chỉ cho hạn mức.

### 11.1. Package

```text
internal/attendance/
  token.go     # K_w, token, mã ngắn, step: hàm thuần, không I/O
  window.go    # mở / display / headcount / close / spot-check / absent-unchecked
  checkin.go   # POST …/checkins: kiểm, chữ ký, cờ, assurance, ghi
  flags.go     # mã cờ + nhãn tiếng Việt (SRS 4.4)
  device.go    # WEB_KEY / ANDROID_KEY, upsert user_devices
  attest/      # Key Attestation: chuỗi, KeyDescription, thu hồi; roots.pem nhúng bằng //go:embed
  jobs.go      # SweepJob, PurgeJob (chạy trong cmd/worker)
internal/httpapi/attendancehttp/   # handler mỏng
```

`internal/grade` không đọc bảng nào ở đây (chỉ `attendance_records` như cũ). Chặn `CHECKIN_UNRESOLVED` nằm trong `internal/crm` (`PUT …/attendance`), gọi một hàm đọc của `internal/attendance`.

### 11.2. Migration `00024_attendance_checkin.sql`

Một tệp, một giao dịch, chỉ `CREATE`, đúng nguyên văn SRS §5: `checkin_windows`, `user_devices` (không có `user_id`), `attendance_checkins` (không toạ độ, không IP). Chính sách lớp nằm ở `courses.settings.attendance` (jsonb có sẵn), không thêm bảng.

Các câu SQL mà dev hay viết sai:

| Việc | Câu chọn | Vì sao |
| --- | --- | --- |
| Ghi khoá web | `INSERT INTO user_devices … ON CONFLICT (key_sha256) DO UPDATE SET key_sha256 = EXCLUDED.key_sha256 RETURNING id, kind, attested, boot_verified, public_key` | `DO NOTHING` không trả hàng đã có và không khoá hàng. `DO UPDATE` rỗng trả `id` ở cả hai nhánh và giữ khoá hàng tới hết giao dịch. Khoá này tuần tự hoá `DEVICE_SHARED` (FR-12) và chặn purge xoá máy đang được dùng |
| Khoá app | `SELECT … FROM user_devices WHERE key_sha256 = $1 FOR UPDATE` | Cùng lý do |
| Đóng cửa sổ | `class_sessions … FOR UPDATE` rồi mới đến `checkin_windows … FOR UPDATE`; đã đóng → trả kết quả đã lưu | Cùng thứ tự khoá với `PUT …/attendance`, tránh deadlock (US-AS-05 AC8) |
| Purge lượt | `DELETE FROM attendance_checkins c USING checkin_windows w WHERE c.course_id = w.course_id AND c.window_id = w.id AND w.closed_at < now() - make_interval(days => $1) AND c.id IN (… LIMIT 1000)`; lặp tới khi 0 hàng | Nối bằng `(course_id, window_id)` để dùng khoá duy nhất có sẵn; `checkin_windows_purge_idx` lọc cửa sổ |
| Purge máy | `DELETE FROM user_devices WHERE id IN (SELECT d.id FROM user_devices d WHERE d.created_at < now() - make_interval(days => $1) AND NOT EXISTS (SELECT 1 FROM attendance_checkins c WHERE c.device_id = d.id) LIMIT 1000 FOR UPDATE SKIP LOCKED)` | `SKIP LOCKED` bỏ qua máy đang được một lượt điểm danh giữ khoá (dòng 1). `NOT EXISTS` ra hash anti-join trên ≤ 30 ngày lượt, chạy mỗi ngày một lần |
| Quên một sinh viên | `DELETE FROM attendance_checkins WHERE course_id = ANY($courses) AND student_id = $uid` | Hàm `attendance.ForgetStudent(ctx, tx, uid)`; job xoá dữ liệu cá nhân của phase PR gọi nó (P-108-10) |

### 11.3. Mã QR, mã ngắn, chữ ký

- `K_root` = `base64.StdEncoding.DecodeString(ATTENDANCE_TOKEN_KEY)`. Phải đúng 32 byte, nếu không gateway không khởi động và nêu tên biến. Compose dev đặt một giá trị cố định; production phải khác.
- `K_w = HMAC-SHA256(K_root, "att-v1|" + window_id)`, tính lại mỗi request (một HMAC), không đệm.
- `step = unix_s / rotate_seconds`. `step_expires_at = (step + 1) × rotate_seconds`. Nhận `step ∈ {s, s−1}`. Bước tương lai hoặc cũ hơn → `TOKEN_EXPIRED` (PoC §7).
- `token = window_id + "." + step + "." + mac`, với `mac = base32.StdEncoding.WithPadding(NoPadding)(HMAC(K_w, decimal(step)))[:16]` (80 bit). So sánh bằng `hmac.Equal`.
- Mã ngắn = 30 bit đầu của `HMAC(K_w, "short|" + decimal(step))`, mã hoá Crockford `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, 6 ký tự. So sánh bằng `subtle.ConstantTimeCompare` sau khi chuẩn hoá (SRS FR-3a).
- Chuỗi ký: `edupilot-checkin-v1|{token}|{user_id}`; đường mã ngắn: `edupilot-checkin-v1|code:{MÃ_CHUẨN_HOÁ}|{user_id}`.
  - Kiểm ECDSA P-256 / SHA-256.
  - Chữ ký 64 byte `r‖s` (WebCrypto) → `ecdsa.Verify`; DER (Keystore) → `ecdsa.VerifyASN1`.
  - `public_key` là SPKI DER ≤ 512 byte: `x509.ParsePKIXPublicKey`, phải là `*ecdsa.PublicKey` trên `elliptic.P256()`.
- `assurance` tính từ chữ ký, không từ cờ:
  - 1 = không có chữ ký hợp lệ;
  - 2 = chữ ký hợp lệ (`WEB_KEY`, hoặc `ANDROID_KEY` có `boot_verified=false`);
  - 3 = `ANDROID_KEY` đã chứng thực, `boot_verified=true`, không `GEO_MOCK`.

  Sau đó hạ về 1 nếu lớp bật vị trí và có `GEO_OUT` / `GEO_WEAK` / `GEO_DENIED`; hạ 3 → 2 nếu `GEO_MOCK` (US-AS-12 AC5, P-108-5).
- PoC `docs/research/poc/attendance-checkin/`: 200 lượt kiểm mã + chữ ký song song mất 1,70 ms trên MacBook Apple Silicon.

### 11.4. Khoá Redis

| Khoá | Kiểu | TTL | Ghi / đọc | Redis chết |
| --- | --- | --- | --- | --- |
| `ep:rl:checkin:{uid}:{phút}` | `INCR` | 120 s | `POST …/checkins`, 10 / phút (theo tiền lệ `ep:rl:upload:{uid}:{phút}`, `internal/document/upload.go`) | cho qua, như middleware hạn mức |
| `ep:att:codefail:{uid}` | `INCR` + `EXPIRE … NX` 60 | 60 s | chỉ lần nhập **sai** mã ngắn; ≥ 5 → `429` | cho qua; 30 bit vẫn không đoán nổi qua HTTP |
| `ep:rl:display:{uid}:{phút}` | `INCR` | 120 s | `GET …/display`, 30 / phút | cho qua |
| `ep:rl:devchal:{uid}:{phút}` | `INCR` | 120 s | `POST /me/devices/challenge`, 5 / phút | cho qua |
| `ep:dev:chal:{uid}` | chuỗi 32 byte | 300 s | `SET` (ghi đè) ở challenge; `GETDEL` ở đăng ký | `503` (chỉ đăng ký thiết bị; điểm danh không bị ảnh hưởng) |
| `ep:att:revoked` | SET số serial (hex thường) + phần tử canh `_` | `ATTESTATION_REVOCATION_TTL_H` | đăng ký thiết bị: hụt → tải lại; dùng chung cho mọi gateway | hụt + tải lỗi → `503 ATTESTATION_UNAVAILABLE` |
| `ep:lock:att.revoked` | `SETNX` | 10 s | chỉ một gateway tải danh sách thu hồi tại một thời điểm | – |
| `ep:idem:…` | có sẵn | 24 h | mở cửa sổ, `absent-unchecked` | như mọi route `Idempotency-Key` |
| `ep:lock:attendance.purge`, `attendance.purge:done:{yyyymmdd}` | leader + `SETNX` | 2 × tick / 48 h | `PurgeJob`, như `crm.RiskJob` | tick sau chạy lại |

`SweepJob` không dùng Redis: đóng cửa sổ idempotent, nên N worker cùng chạy cũng an toàn.

### 11.5. Kiểm Key Attestation (chỉ thư viện chuẩn: `crypto/x509`, `encoding/asn1`)

Thứ tự kiểm ở `POST /me/devices`. Mọi bước hỏng trả `422 ATTESTATION_FAILED`, trừ khi ghi khác.

1. Thân: 2–6 chứng chỉ, tổng ≤ 16 KB; quá thì `422 VALIDATION_FAILED`.
2. `GETDEL ep:dev:chal:{uid}`. Không có → `422 DEVICE_CHALLENGE_INVALID`.
3. `x509.ParseCertificate` từng chứng chỉ; `leaf = chain[0]`.
4. `leaf.Verify(x509.VerifyOptions{Roots: googleRoots, Intermediates: rest, CurrentTime: now, KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageAny}})`.
   - `googleRoots` lấy từ `attest/roots.pem`, chép từ `android.googleapis.com/attestation/root`, gồm cả gốc mới ký từ 01/02/2026.
   - `ExtKeyUsageAny` là bắt buộc: lá Keystore không mang EKU.
5. Thu hồi: số serial của mọi chứng chỉ trong chuỗi (`strings.ToLower(c.SerialNumber.Text(16))`) không nằm trong `ep:att:revoked`.
   - Hụt đệm → `GET https://android.googleapis.com/attestation/status` (`net/http`, hạn 3 s), lấy các khoá của `entries`.
   - Đo 2026-11-15: 181 KB, 1.775 mục, `cache-control: max-age=86400`.
6. `KeyDescription` (OID `1.3.6.1.4.1.11129.2.1.17`) trên lá:
   - `attestationSecurityLevel` ∈ {1 TEE, 2 StrongBox};
   - `attestationChallenge` = nonce, so bằng `subtle.ConstantTimeCompare`.
7. `attestationApplicationId` (thẻ 709, `softwareEnforced`): tên gói = `ATTESTATION_PACKAGE`, và có một digest chữ ký = `ATTESTATION_CERT_SHA256`.
8. `rootOfTrust` (thẻ 704, `hardwareEnforced`): `boot_verified = verifiedBootState == 0 && deviceLocked`. `UNVERIFIED` vẫn đăng ký, với `boot_verified=false`.
9. Ràng khoá (P-108-4): `public_key` trong thân phải trùng byte với `leaf.RawSubjectPublicKeyInfo` và là P-256. Thiếu bước này thì một chuỗi thật có thể đi kèm một khoá phần mềm bất kỳ và đạt mức 3.
10. Upsert `user_devices {kind: ANDROID_KEY, attested: true, boot_verified, security_level}`. `key_id` = base64url của `key_sha256`.

Dữ liệu test:
- Hai chuỗi thật `caiman…` (StrongBox, `VERIFIED`) và `akita…` (TEE, `UNVERIFIED`) từ `github.com/android/keyattestation/testdata` (Apache-2.0, giữ ghi chú nguồn trong `testdata/README`).
- Một chứng chỉ tự ký.
- Một serial giả trong danh sách thu hồi.

Emulator chỉ có gốc chứng thực phần mềm nên bước 4 hỏng. Cách app xử lý ở P-108-5.

### 11.6. Việc nền (`cmd/worker/tasks.go`)

| Task | Nhịp | Làm | Đồng thời |
| --- | --- | --- | --- |
| `attendance.SweepJob` | `CHECKIN_SWEEP_INTERVAL_S` (60 s) | `SELECT id FROM checkin_windows WHERE closed_at IS NULL AND closes_at < now() ORDER BY closes_at LIMIT 100` (dùng `checkin_windows_sweep_idx`, không khoá), rồi gọi `Service.Close(ctx, wid, nil)` trong giao dịch riêng cho từng cửa sổ | Không leader. `Close` tự khoá theo thứ tự buổi → cửa sổ và trả kết quả cũ nếu đã đóng. Không dùng `FOR UPDATE SKIP LOCKED` ở câu chọn: khoá cửa sổ trước buổi là ngược thứ tự với `PUT …/attendance`, dễ deadlock |
| `attendance.PurgeJob` | mỗi phút kiểm, chạy một lần mỗi ngày lúc 03:00 ICT | lô ≤ 1.000 (§11.2), lặp tới 0; log chỉ số hàng | leader `ep:lock:attendance.purge` + khoá ngày, như `crm.RiskJob` |

Lệnh dev / test (`APP_ENV ∈ {dev, test}`): `gateway admin seed-checkin-demo --course <mã lớp>`, `gateway admin purge-checkins`.

### 11.7. Frontend và app

- Route:
  - `/attendance/display` ở `app/(present)/attendance/display/`: ngoài `AppShell`, vẫn qua `AuthGate`.
  - `/checkin` ở `app/(checkin)/checkin/`: layout riêng cất `#token` vào `sessionStorage` rồi mới bọc `AuthGate` + `AppShell`, vì `AuthGate` chuyển `/login?next=` chỉ giữ path + query.
  - Bố cục: `DESIGN.md` §14.8.1, §14.8.2.
- `uqr`: màn chiếu (import tĩnh) + `/checkin` (import động trong `features/checkin/Scanner.tsx`, chỉ khi thử khả năng quét: vẽ QR mẫu cho `detect()`, P-11-131). First Load JS các route khác không đổi.
- Khoá web:
  - `crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, false, ["sign"])`; cặp khoá cất nguyên trong IndexedDB `edupilot.device.v1` (structured clone giữ `extractable=false`).
  - Gửi khoá công khai `exportKey("spki")`. Gọi `navigator.storage.persist()`.
  - Không có WebCrypto / IndexedDB → gửi không `device`.
- Cầu nối app không cần thư viện:
  - `native-bridge.ts` của Capacitor core 8.6.2 (dòng 915–920, 1114) gắn `window.Capacitor.isNativePlatform()`, `isPluginAvailable(name)`, `nativePromise(plugin, method, opts)` vào mọi trang mà WebView nạp.
  - Trang gọi `window.Capacitor.nativePromise("EduPilotAttest", "sign" | "registerDevice" | "isMockLocation", …)`. `frontend/package.json` không có `@capacitor/*`.
- `mobile/`:
  - `package.json` riêng (Capacitor 8). `capacitor.config.ts`: `server.url = APP_SERVER_URL` (đọc lúc `cap sync`), `allowNavigation` = host của ứng dụng, `android.allowMixedContent = false`.
  - Quyền `CAMERA`; không intent filter `autoVerify`, không `assetlinks.json`.
  - Plugin Kotlin `EduPilotAttest`: khoá Keystore `edupilot.checkin.v1` (EC P-256, `PURPOSE_SIGN`, SHA-256, `setAttestationChallenge(nonce)`, thử `setIsStrongBoxBacked(true)` rồi lùi về TEE); trả chữ ký DER và chuỗi chứng chỉ (base64 DER).
  - Kho khoá ký APK nằm ngoài repo.
  - `APP_SERVER_URL` bị đóng vào APK: đổi host thì phải dựng lại APK (P-108-9).
- Header (thêm vào `headers()` sẵn có của `frontend/next.config.ts`, chỉ khi không phải `next dev`):
  - Repo chưa có CSP nào (`grep` 2026-11-15). Áp cho mọi route, vì mọi trang trên tên miền đều gọi được plugin (US-AS-11 AC5):
    - `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' {NEXT_PUBLIC_API_URL}; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`.
    - `'unsafe-inline'` vì App Router chèn script nội tuyến khi hydrate; nonce thì buộc mọi trang kết xuất theo request. Không `unsafe-eval`, không nguồn script ngoài.
  - `Permissions-Policy: camera=(self), geolocation=(self)` cho mọi route.
  - `/checkin` vào danh sách trang liên kết một lần đã có (`Referrer-Policy: no-referrer`, `Cache-Control: no-store`).

### 11.8. Tải và SLO

T1 = 200 SV / 30 s ≈ 7 req/s, dồn 5 s ≈ 40 req/s. Mỗi lượt có:
- JWT + 1 HMAC (+ 1 ECDSA);
- ≤ 6 câu SQL trong một giao dịch, câu nào cũng theo chỉ mục: đọc cửa sổ, đọc lượt cũ, upsert máy, 2 `SELECT` cho `DEVICE_SHARED` / `DEVICE_NEW`, `INSERT` lượt. Thêm `UPDATE` cờ khi có `DEVICE_SHARED`.

Màn chiếu poll 1 req / 10 s, 20 lớp ≈ 2 req/s. Mục tiêu `POST …/checkins` p95 ≤ 500 ms, đo bằng `benchmarks/load/checkin.js` ở L7.
