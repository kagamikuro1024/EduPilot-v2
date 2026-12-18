# SRS FEAT-docs-calendar Tài liệu, thư viện, lịch
Phiên bản 1.6 · 2026-10-11 · Trạng thái: APPROVED (PM 2026-10-10, sau Tech Lead thẩm định `TL-REVIEW.md`)

**v1.6 (2026-10-11)** — `#16` `docs/sprints/6/proposals.md` (PM quyết, cổng P8): ngưỡng trích bản scan (OCR) ≤ 4 s → **≤ 6 s / trang**; bản có lớp chữ giữ ≤ 1 s / trang (4.2, 8). Không đổi số AC (51). Trạng thái **APPROVED**.

**v1.5 (2026-10-11)** — `#8` (chữ), PM: US-P8-01 AC19 ghi `FAKE_LLM_LATENCY=300-300` thay `FAKE_LLM_TTFT_MS` (đúng như code). Không đổi hành vi, không đổi số AC (51). Trạng thái **APPROVED**.

**v1.4 (2026-10-10)** — góp ý `#13` `docs/sprints/6/proposals.md` (PM quyết: `00010_chunk_search` đã vào nhánh trước lịch). Migration lịch đổi `00009_calendar` → **`00011_calendar`** (số kế tiếp còn trống tại lúc viết): 1, 5.1, 5.2, 5.3, 5.7, 10, 11, FR-10; thứ tự thi công ở mục 1 không còn buộc dựng lịch trước. Các dòng changelog cũ giữ nguyên số khi ấy. Không đổi số AC (51). Trạng thái **APPROVED**.

**v1.3 (2026-10-10)** — góp ý QC `#9`–`#12` `docs/sprints/6/proposals.md` (PM `ACCEPTED`; nguồn: ba, trả lời Q-QC). **`#12`**: trần 800 thắng sàn 200 khi gộp mẩu cuối (4.2); `q` dưới 2 ký tự bị bỏ qua và `ETag` của `/library` = băm thân phản hồi (4.4); `days` kẹp 1–30 (4.7); tiền tố `SUMMARY` `{mã lớp} · ` (4.8); nhãn công tắc nhắc (7). **`#10`**: `TestAnswerKeyNeverRetrieved` thiếu stack → `FAIL`, chỉ docling thật được `SKIP` (US-P8-03 AC16). **`#9`** chỉ ở `FEAT-private-chat-pii` 4.3 (không đổi spec này). Không đổi số AC (51). Trạng thái **APPROVED**.

**v1.2 (2026-10-10)** — Tech Lead thẩm định `TL-REVIEW.md` (PM chấp nhận cả 12 TLR; TLR-1: consumer ingest riêng; TLR-5 (a): bỏ thu hồi chia sẻ; TLR-12: `SearchStudent` / `SearchStaff`). **TLR-1** một lối kích hoạt `jobs` kind `document.ingest` → `XADD ep:ingest`, consumer riêng, gia hạn thuê 60 s, thuê 5 phút, ≤ 1 tài liệu `PROCESSING` mỗi lớp, job không `SUCCEEDED` khi tài liệu còn `PROCESSING` (3.1, 4.1, 4.2, 5.4–5.6); **TLR-2** cập nhật hai test của P2 (4.3); **TLR-3** nhánh từ khoá của `rag` giữ `embedding IS NOT NULL`, `cos_top1` = max(cosine) (4.3); **TLR-4** `ETag` = băm thân phản hồi (4.7); **TLR-5** bỏ vế thu hồi chia sẻ (US-P8-01 AC13; nợ ở 10); **TLR-6** sửa AC1 US-P8-03 (không có FK phức hợp để kiểm); **TLR-7** ánh xạ lỗi vượt trang → `TOO_MANY_PAGES` (4.2); **TLR-8** ký `Content-Length` URL `PUT`, `PresignGet` `inline`, xoá object lệch kích thước (4.1, 4.4); **TLR-9** khoá tư vấn khi `complete` (4.1); **TLR-10** `mail.Enqueue` (4.9); **TLR-11** bỏ `ConstantTimeCompare` (US-P8-03 AC9); **TLR-12** hai hàm tìm (4.3); ghi nhận `ON DELETE SET NULL` của `chat_sessions.document_id` (4.5, US-P8-02 AC8). **Không đổi số AC (51)**. Trạng thái **APPROVED**.

**v1.1 (2026-10-10)** — PM quyết `docs/sprints/6/proposals.md` #6, #7 (chủ dự án chốt). **#7 (phương án B):** `docling-serve` gọi async một lần bằng multipart (4.2), `pypdfium2`, OCR Tesseract `vie` (image dẫn xuất), ngưỡng ≤ 1 s / trang; chunk 800 rune không gối, nhúng `heading + text`; RRF k = 60, mỗi nhánh 40, top 8; migration `00010_chunk_search` (`content_chunks.tsv` + GIN + `vn_bigram_query`) — 4.3, 5.7, US-P8-01 AC18 (thêm 1 AC, tổng 51). **#6:** `CHECK` băm cho `users.ics_token` ở `00009` (5.7). Chuyển hằng số "tạm" thành đã chốt; `DOC_MAX_PAGES` giữ 400 (chủ dự án theo mặc định BA; timeout 25 phút phủ 400 trang OCR).

Nguồn: `docs/phases/P8.md`; `docs/sprints/6/plan.md` (story 0, 2, 9, 10); PRD M9, M10, M11, G6; FLOWS F6, F13, F14; `ARCHITECTURE.md` §1, §4–§6, §8; `SYSTEM_DESIGN.md` 3.4, 5; `DECISIONS.md` D44, D46, D47; `DESIGN.md` §13, §14.14–§14.16, D59; `UX.md` quy tắc 2, 4, 5, 9, 10, mục 6; spec nền `FEAT-llm-gateway`, `FEAT-course-foundation`, `FEAT-weekly-exam`; schema thật `backend-go/db/migrations/00001`…`00006`; PoC `docs/research/2026-10-10-docling-arm64.md` (đã chốt ở `proposals.md` #7).

## 1. Mục đích và phạm vi

Giảng viên tải tài liệu (PDF, DOCX, PPTX) lên; việc nền trích văn bản bằng `docling-serve`, chia đoạn, nhúng và lưu để AI hỏi–đáp có nguồn (F3, F6) — **ANSWER_KEY không bao giờ tới AI của sinh viên**. Sinh viên tìm, xem, tải tài liệu ở `/library` và hỏi AI giới hạn trong một tài liệu. Lịch gộp buổi học, bài thi PE và sự kiện giảng viên tạo, có feed ICS ký bằng token băm và nhắc 24 giờ không gửi trùng (F13).

**Trong phạm vi:** `internal/ingest`, `internal/rag`, `internal/document`, `internal/library`, `internal/calendar`; migration `00010_chunk_search`, `00011_calendar`; route `/documents`, `/library`, `/library/[id]`, `/calendar`; tool `search_library`, `get_exam_schedule`, `get_upcoming_events` (nối vào khung của `FEAT-private-chat-pii`); seed tài liệu và lịch; `gate-p8.sh`.

**Ngoài phạm vi:** xem đầu `US.md`.

**Đánh số migration.** `P8.md` ghi `00013 calendar` và nói "không có migration tài liệu"; số `00013` đã bị chiếm (thực tế `00005_vn_fold`, `00006_weekly_exam` đã dùng). Sprint 6 dùng **`00010_chunk_search`** (cột `content_chunks.tsv` + GIN + hàm `vn_bigram_query`, #7; chủ dự án đồng ý `ALTER`; sau `00007_chat_threads`, `00008_privacy` của `FEAT-private-chat-pii`) và **`00011_calendar`** (kèm `CHECK` băm của `users.ics_token`, #6): `00010` đã vào nhánh trước lịch, thêm `00009` sau `00010` thì goose từ chối trên DB đã lên `00010`, nên lịch lấy số kế tiếp còn trống tại lúc viết (`#13`). Tài liệu **không** thêm bảng: dùng `documents`, `content_chunks`, `document_courses` của `00003`.

**Thứ tự thi công (plan):** PoC (story 0) ∥ `FEAT-private-chat-pii` US-P3-01 → US-P8-01 (`00010_chunk_search`) → ... → `00011_calendar` (US-P8-03 AC1) dựng bằng số kế tiếp còn trống lúc viết (`#13`) → US-P8-01 → (P3 tiếp) → US-P8-02 → US-P8-03 (chỉ cần US-P3-01; chen được khi dev chờ).

## 2. Người dùng và quyền

Chế độ guard dùng đúng tên ở `FEAT-course-foundation` 4.1; vai trong lớp lấy từ `enrollments`, không từ JWT. Route nav (`frontend/src/shared/shell/nav.ts`): `/documents` = ta, teacher; `/library` = student; `/calendar` = student, ta, teacher.

| Hành động | STUDENT | TA | TEACHER | ADMIN | Chế độ |
| --- | --- | --- | --- | --- | --- |
| Tải lên, sửa cờ / loại / tên, sửa đoạn, thử lại, lập chỉ mục lại một tài liệu | ✗ | ✓ | ✓ | ✗ | `Staff` |
| Xoá tài liệu, lập chỉ mục lại cả lớp | ✗ | ✗ | ✓ | ✗ | `Teacher` |
| Xem `/documents` (mọi loại, mọi trạng thái, kể cả `ANSWER_KEY`), thống kê, danh sách đoạn | ✗ | ✓ | ✓ | ✗ | `Staff` |
| Dùng `/library` (tìm, xem, tải, hỏi AI về tài liệu) | ✓ | ✗ | ✗ | ✗ | `Member` + STUDENT |
| Xem lịch | ✓ | ✓ | ✓ | ✗ | `Member` |
| Tạo / sửa / xoá sự kiện lịch | ✗ | ✓ | ✓ | ✗ | `Staff` |
| Quản lý token ICS **của mình** (`/me/calendar/ics-token`) | ✓ | ✓ | ✓ | ✓ | JWT, chỉ chính mình |
| Đọc feed ICS | theo token (không JWT) | | | | token |

Quy tắc: ADMIN không có route tài liệu / thư viện / lịch của lớp (không đọc nội dung lớp — `FEAT-weekly-exam` §2); mọi route lớp lọc theo `course_id` đã qua guard; sinh viên chỉ thấy tài liệu `READY` + `visible_to_students` của lớp đó (kể cả chia sẻ vào) và **không bao giờ** `ANSWER_KEY`; `personal_state` của bài thi chỉ của chính người gọi; lớp `ARCHIVED` đọc được, ghi trả 409 `COURSE_ARCHIVED`. PRD §3 ghi ADMIN "Có" ở một số hàng (upload, chat, lịch, thư viện) — lệch với nav, ghi ở `FEAT-private-chat-pii` Q1 (mặc định: ADMIN không).

## 3. Luồng chính và các nhánh lỗi

### 3.1 Tải tài liệu và nạp nền (F6)

```mermaid
sequenceDiagram
  participant T as TA / Giảng viên
  participant GW as Gateway
  participant OS as Object storage (MinIO / S3)
  participant DB as Postgres
  participant WK as Worker (ingest)
  participant DC as docling-serve
  participant LLM as internal/llm (Embed, BATCH)
  T->>GW: POST uploads/presign {filename, size, sha256}
  GW-->>T: URL PUT ký sẵn
  T->>OS: PUT tệp (không qua gateway)
  T->>GW: POST uploads/complete (Idempotency-Key)
  GW->>OS: Stat + đọc 8 KiB đầu (magic bytes)
  GW->>DB: TX: documents(QUEUED) + jobs(document.ingest)
  GW-->>T: 202 {job_id}
  WK->>DB: consumer ingest (ep:ingest) nhận việc (QUEUED → PROCESSING, thuê 5 phút, gia hạn mỗi 60 s)
  WK->>OS: đọc object (stream)
  WK->>DC: POST /v1/convert/file/async (multipart)
  WK->>DC: poll status, rồi GET result
  DC-->>WK: Markdown + dấu ngắt trang
  WK->>LLM: Embed theo lô ≤ 100 (nếu use_for_rag)
  WK->>DB: TX: xoá đoạn cũ + chèn đoạn + status=READY + outbox document.changed
  WK-->>T: SSE job.progress → 100
```

### 3.2 Lịch và nhắc (F13)

```mermaid
flowchart LR
  CS[class_sessions] --> U((UNION khi truy vấn))
  EX[exams PE đã lên lịch] --> U
  CE[calendar_events EXAM/OTHER] --> U
  U --> API[GET calendar + ETag]
  U --> ICS[GET feed.ics theo token băm]
  U --> RT[reminder.tick mỗi 5 phút]
  RT -->|chèn reminder_log, một lần| N[notifications + mail_outbox]
```

### 3.3 Bảng nhánh lỗi

| Tình huống | Hệ thống phản ứng | Người dùng thấy |
| --- | --- | --- |
| Đuôi / loại tệp ngoài PDF, DOCX, PPTX; quá 50 MiB | 422 trước khi tải | "Dùng PDF, DOCX hoặc PPTX, tối đa 50 MB." |
| Tệp đổi đuôi, không đúng loại thật | 422 `FILE_TYPE_MISMATCH`, xoá object | "Tệp không đọc được. Dùng PDF, DOCX hoặc PPTX." |
| Trùng nội dung cùng lớp / lớp khác của mình | 409 `DOCUMENT_DUPLICATE` / `…_ELSEWHERE` | "Tài liệu này đã có." / "Đã có ở lớp 761987. Chia sẻ sang lớp này?" |
| `docling` chết / quá hạn | thử lại ≤ 3 lần, chờ 5 s, 30 s, 2 phút (trong lúc chờ tài liệu về `QUEUED`), hết 3 lần chờ (≈ 2 phút 35 s) → `FAILED EXTRACT_UNAVAILABLE`; **không** treo `QUEUED` vô hạn, bật lại docling không tự chạy lại — bấm `Thử lại` (P-11-94) | "Chưa đọc được tài liệu lúc này. Thử lại sau." + `Thử lại` |
| Tệp scan mà lượt OCR vẫn không ra chữ | `FAILED NO_TEXT` ngay | "Không đọc được chữ trong tệp (có thể là bản quét). Hãy tải bản có chữ." |
| > 400 trang | `FAILED TOO_MANY_PAGES` | "Tệp dài hơn 400 trang. Hãy tách nhỏ." |
| Băm không khớp | `FAILED HASH_MISMATCH` | "Tệp bị lỗi khi tải lên. Tải lại." |
| Nhúng lỗi / sai chiều | `FAILED EMBED_FAILED` | "Chưa lập chỉ mục được tài liệu. Thử lại sau." |
| Worker chết giữa chừng | nhận lại việc `PROCESSING` quá 5 phút kể từ nhịp gia hạn cuối; không bao giờ có nửa tài liệu truy xuất được | trạng thái vẫn `Đang xử lý`, rồi `Sẵn sàng` |
| Sinh viên xin tài liệu không được phép / không có | 404 (không lộ tồn tại) | "Không tìm thấy tài liệu." |
| Object đã mất khỏi kho | 404 `FILE_GONE` | "Tệp này không còn nữa." |
| Tài liệu bị xoá, chat cũ còn trích dẫn | trích dẫn giữ `document_id` | "Nguồn đã gỡ" |
| Sửa đoạn: nhúng lỗi | giữ đoạn cũ | "Chưa lưu được. Thử lại." |
| Sự kiện lịch: giờ sai | 422 `EVENT_TIME_INVALID` | "Giờ kết thúc phải sau giờ bắt đầu." |
| Sửa đồng thời | 409 `VERSION_CONFLICT` | "Có người vừa sửa. Tải lại để xem bản mới." |
| Token ICS sai / đã xoay / thu hồi | 404 cùng một thân | (trình lịch báo không tải được) |
| Mail nhắc lỗi | chuông vẫn có; `mail_outbox` thử lại | chuông bình thường |

## 4. Yêu cầu chức năng

### 4.1 Tài liệu: loại, cờ, giới hạn

**Loại (enum thật `document_type`, `00003`):** `LECTURE` "Bài giảng", `COURSE_POLICY` "Quy chế môn học", `EXAM_PAPER` "Đề tham khảo", `ANSWER_KEY` "Đáp án", `OTHER` "Tài liệu khác". PRD M9 liệt kê thêm `COURSE_MATERIAL`, `REGULATION`, `GRADE_REPORT`: **không có trong enum** — ánh xạ `COURSE_MATERIAL` → `LECTURE`; `REGULATION` (quy chế trường) → `OTHER` với `category='Quy chế trường'`; `GRADE_REPORT` (cũ) bỏ. Đề xuất vá PRD ở mục 10.

**Cờ mặc định theo loại** (Q4):

| Loại | `visible_to_students` | `use_for_rag` | `audience` của đoạn |
| --- | --- | --- | --- |
| `LECTURE` | true | true | `ALL` |
| `COURSE_POLICY` | true | true | `ALL` |
| `EXAM_PAPER` | true | false | `ALL` |
| `ANSWER_KEY` | **false (ràng buộc DB)** | true (chỉ cho phía chấm / giảng viên) | `GRADING` |
| `OTHER` | true | true | `ALL` |

`audience` = `GRADING` nếu `type='ANSWER_KEY'`; `STAFF` nếu `visible_to_students=false`; còn lại `ALL`. Đổi `type` hoặc `visible_to_students` cập nhật `audience` mọi đoạn trong **cùng giao dịch** của `PATCH`. `use_for_rag=false`: vẫn trích và lưu đoạn (văn bản, để tìm trong thư viện) nhưng **không nhúng**.

**Giới hạn:** `DOC_MAX_BYTES` 50 MiB; đuôi ∈ {`.pdf`, `.docx`, `.pptx`}; `DOC_MAX_PAGES` 400 (kiểm sau khi `docling` trả); tên tệp ≤ 255 ký tự, không `/`, `\`, `..`; 10 `presign` / phút / người; tải song song ở giao diện ≤ 3 tệp. (Bản tạm; Q3.)

**Upload (theo `ARCHITECTURE.md` §5 "File").** `presign` ghi `ep:upload:{upload_id}` = `{user_id, course_id, filename, size, mime, sha256, blob_key}` (TTL 15 phút) và trả URL `PUT` hết hạn sau 10 phút, **ký kèm header `Content-Length` = `size_bytes`** (`PresignHeader`; MinIO từ chối sai kích thước — TLR-8); `blob_key = courses/{course_id}/documents/{upload_id}/{tên đã làm sạch}`. `complete` (`Idempotency-Key`): `upload_id` phải của chính người gọi và lớp này (else 404 `UPLOAD_NOT_FOUND`); `Stat` object: không có → 422 `UPLOAD_INCOMPLETE`, `size` ≠ khai → 422 + xoá object; đọc 8 KiB đầu: PDF `%PDF-`, DOCX / PPTX `PK\x03\x04` (kiểm sâu hơn để `docling` quyết) → sai 422 `FILE_TYPE_MISMATCH` + xoá object; trong giao dịch, sau `SELECT pg_advisory_xact_lock(hashtextextended(course_id::text || sha256, 0))` (hai `complete` song song khác `Idempotency-Key` cùng tệp chỉ một thắng; không cần migration — TLR-9): trùng `sha256` cùng lớp (kể cả tài liệu chia sẻ vào) → 409 `DOCUMENT_DUPLICATE {existing_id}`; trùng ở lớp khác mà người gọi là Staff của lớp đó → 409 `DOCUMENT_DUPLICATE_ELSEWHERE {class_code, document_id}` (lớp người gọi không thuộc → bỏ qua); chèn `documents` + `jobs` (`kind=document.ingest`) một giao dịch (handler `job.enqueue` của kind này chỉ `XADD ep:ingest`, 4.2); 202. `sha256` khai ở `presign` được **tính lại** ở worker (không khớp → `HASH_MISMATCH`).

### 4.2 `internal/ingest` — việc nền

**Kích hoạt và nhận việc (TLR-1).** **Một** lối: `jobs` kind `document.ingest` (không còn topic outbox `document.uploaded`). Handler `job.enqueue` của kind này **chỉ** `XADD ep:ingest {job_id, document_id}` rồi trả về; **không** gọi `docling` trong consumer outbox của worker — consumer đó chạy tuần tự một goroutine, nên một PDF 143 trang (≈ 100 s) hay bản scan 400 trang (≈ 21 phút) sẽ chặn xoá cache roster (riêng tư), cache "Hôm nay" (≤ 5 s), `document.changed`, mail. Một **consumer ingest riêng** (theo mẫu `judge.Queue`: Redis Stream `ep:ingest`, `INGEST_WORKERS` goroutine, claim idle ≥ `INGEST_EXTRACT_TIMEOUT` + 5 phút — không phải `OUTBOX_CLAIM_IDLE` 60 s) nhận việc bằng `UPDATE documents d SET status='PROCESSING', updated_at=now() WHERE d.id=$1 AND (d.status='QUEUED' OR (d.status='PROCESSING' AND d.updated_at < now() - interval '5 minutes')) AND NOT EXISTS (SELECT 1 FROM documents x WHERE x.course_id=d.course_id AND x.status='PROCESSING' AND x.updated_at > now() - interval '5 minutes' AND x.id <> d.id) RETURNING …` (≤ 1 tài liệu `PROCESSING` mỗi lớp). **Gia hạn thuê:** trong lúc poll và nhúng, mỗi 60 s `UPDATE documents SET updated_at=now() WHERE id=$1 AND status='PROCESSING'`; thuê = 5 phút **kể từ nhịp cuối**, không theo thời gian trích (tệp lớn không bị nhận lại và gửi `docling` lần hai). Không nhận được dòng → **không** đánh dấu job xong, để job cho lượt đang chạy; chỉ khi tài liệu đã `READY` / `FAILED` thì job khớp theo — tránh job `SUCCEEDED` 100 % khi tài liệu còn `PROCESSING` (`jobs.Runner` chạy lại việc `RUNNING`). `retry` (`FAILED → QUEUED`) tạo job mới và `XADD`; `reindex` không đổi `status`. Hàng `ep:ingest` dùng chung với việc AI trả lời Threads (`FEAT-private-chat-pii` 4.9.5, TLR-9 của đó).

**Tiến độ.** Dùng `jobs.Runner` có sẵn; `job.progress` (SSE) với `progress` theo giai đoạn: 5 (đã nhận) → 10–45 (đọc, theo trạng thái `docling`) → 50 (chia đoạn) → 55–95 (nhúng, tỉ lệ theo lô) → 100 (ghi, `READY`); chỉ tăng. `result = {document_id}`; lỗi → `error = {code, message}`.

**`docling-serve` (hợp đồng chốt theo PoC, `proposals.md` #7).** Image dẫn xuất (`infra/docling/Dockerfile`): `FROM ghcr.io/docling-project/docling-serve-cpu:v1.36.0@sha256:225c8586…b58f` + `vie.traineddata` (tessdata_fast, 519 KB, Apache-2.0) ở `/usr/share/tesseract/tessdata/`; env `DOCLING_SERVE_ENG_LOC_NUM_WORKERS=1`, `DOCLING_SERVE_LOAD_MODELS_AT_BOOT=false`, `DOCLING_SERVE_MAX_NUM_PAGES=400`, `DOCLING_SERVE_MAX_FILE_SIZE=52428800` (= giới hạn của spec); `mem_limit: 3g`; `restart: unless-stopped` (backend mặc định `docling_parse` làm chết tiến trình — tránh bằng `pypdfium2` — nhưng OOM vẫn có thể; server giữ hàng việc trong bộ nhớ nên chết là mất việc đang chạy); healthcheck `GET /ready`; thuộc profile compose `ingest`. **Gọi bất đồng bộ, một lần cho cả tệp:** (1) worker đọc object từ `platform/blob` và **stream** vào thân multipart (`io.Pipe`, không ghi đĩa; không dùng `source` + URL ký sẵn vì docling chặn SSRF tới IP riêng của MinIO) tới `POST /v1/convert/file/async` kèm các trường `pdf_backend=pypdfium2`, `do_ocr=false`, `do_table_structure=true`, `table_mode=fast`, `include_images=false`, `image_export_mode=placeholder`, `to_formats=["md"]`, `md_page_break_placeholder=<!-- page -->` (gửi dạng chuỗi, không để curl / client hiểu `<` là đọc tệp); (2) poll `GET /v1/status/poll/{task_id}` mỗi 2 s tới `task_status ∈ {success, failure}`; (3) `GET /v1/result/{task_id}` và **kiểm `status` trong thân kết quả** (`success` / `partial_success` → tiếp tục; khác → `FAILED` kèm `errors[].error_message` cắt ≤ 1.000 ký tự — `documents_error_chk`) vì `task_status=success` vẫn có thể đi với kết quả `failure`. **Lượt OCR:** lượt 1 `do_ocr=false`; nếu văn bản ra < 100 ký tự / trang (bản scan; ngưỡng là suy luận của Tech Lead) thì lượt 2 `do_ocr=true`, `ocr_preset=tesseract`, `ocr_lang=["vie"]` (**không** `vi`; RapidOCR mặc định mất dấu tiếng Việt, EasyOCR tốn 4,3 GiB RAM); sau lượt 2 vẫn < 50 ký tự → `NO_TEXT` (Q7). `page_count` = số dấu `<!-- page -->` + 1 (có thể thấp hơn số trang thật khi có trang trống). **Hạn:** `options.document_timeout` ở server = `INGEST_EXTRACT_TIMEOUT` − 30 s; hạn phía worker `INGEST_EXTRACT_TIMEOUT` = 25 phút (400 trang × 3,1 s OCR ≈ 21 phút); lấy kết quả ngay khi `success` (docling xoá sau 300 s). **Lỗi:** 5xx, kết nối đứt, task 404 (server chết), quá hạn → lỗi tạm: thử lại 3 lần (lùi 5 s / 30 s / 2 phút) rồi `EXTRACT_UNAVAILABLE`; loại không hỗ trợ, `NO_TEXT`, `TOO_MANY_PAGES`, `HASH_MISMATCH` → không thử lại. Giới hạn trang ở server (`MAX_NUM_PAGES=400`) làm docling trả `status=failure` kèm thông điệp của chính nó, nên lỗi khớp mẫu "page" + "limit"/"max" được ánh xạ thành `TOO_MANY_PAGES` (không ra `FAILED` chung chung); dev đo một lần bằng tệp 401 trang giả và ghim chuỗi vào test docling giả (TLR-7; chuỗi chính xác của v1.36.0 chưa đo — suy luận). Tắt profile `ingest` thì tải lên vẫn 202 và tài liệu ở `QUEUED`. **Ngưỡng chấp nhận (thay "≤ 60 s mỗi tệp"; PM + chủ dự án, #7):** RAM ≤ 3 GiB; PDF có chữ ≤ 1 s / trang (đo 0,67–0,79); bản scan OCR ≤ **6 s / trang** (PoC đo 3,1, máy đo cổng 4,52; PM đổi từ 4 s, `#16`: OCR Tesseract tốn CPU và đổi theo máy, ingest là việc nền nên sinh viên không phải chờ; 1 s / trang chỉ áp cho PDF có chữ).

**Làm sạch và chia đoạn (chốt theo PoC).** Bỏ ký tự điều khiển, chuẩn hoá Unicode về NFC, gộp khoảng trắng; **đếm theo rune** (`utf8.RuneCountInString`; bảng thư viện không có tokenizer cl100k); đoạn ≤ `CHUNK_CHARS` = **800** rune, **không gối** (overlap 0); ranh giới theo thứ tự: tiêu đề Markdown `#…` → đoạn `\n\n` → câu (`. ? ! ;` + khoảng trắng) → khoảng trắng, không cắt giữa một rune; mẩu < 200 rune gộp vào mẩu kề **cùng trang** nếu tổng ≤ 800 rune (không bao giờ gộp qua ranh giới trang — `page_no` = trang chứa ký tự đầu và trích dẫn trang phải đúng; P-11-79) — trần 800 và ranh giới trang thắng sàn 200: mẩu cuối trang không gộp được (tổng > 800 hoặc không có mẩu kề cùng trang) hoặc tài liệu chỉ có một mẩu thì giữ < 200 rune (tài liệu < 50 ký tự → `NO_TEXT`, 0 đoạn; `#12`); bỏ đoạn trùng văn bản. Mỗi đoạn: `ord` (từ 0), `page_no` = trang chứa ký tự đầu (đếm theo `<!-- page -->`), `heading` = tiêu đề gần nhất (≤ 200), `token_count` = NULL (không có tokenizer; chi phí thật ở `llm_audit`). **Chuỗi gửi đi nhúng = `heading + "\n" + text`**; cột `text` lưu nguyên văn. Ước lượng: `Mordern` ≈ 61 đoạn, `QMB12ch6b` ≈ 11, `Quyche` ≈ 10. 800 rune ≈ 360–404 token tiếng Việt / 170–196 token tiếng Anh (độ chắc chắn trung bình: số liệu gốc từ nghiên cứu tiếng Anh; E-eval của P8 nên đo lại trên tiếng Việt).

**Nhúng.** `llm.Embed` làn **BATCH**, lô `llm.EmbedBatch` (100), 1536 chiều (sai → `ErrDimsMismatch` → `EMBED_FAILED`); chuỗi nhúng là `heading + "\n" + text`; chỉ khi `use_for_rag`. Hook che (FEAT-private-chat-pii 4.3) áp cho đầu vào nhúng; văn bản đoạn lưu **không** đổi.

**Ghi.** Một giao dịch: `DELETE FROM content_chunks WHERE document_id=$1`, chèn đoạn, cập nhật `status=READY`, `page_count`, `error=NULL` **chỉ khi** `status` vẫn `PROCESSING` và `sha256` không đổi; outbox `document.changed`. Đoạn của tài liệu chưa `READY` không bao giờ được truy xuất (mọi truy vấn nối `documents.status='READY'`).

**Lập chỉ mục lại.** Việc `jobs` kind `document.reindex` (một tài liệu) / `document.reindex_all` (lớp), xếp vào hàng `ep:ingest`: đọc `text` các đoạn đã lưu, nhúng lại từng lô, `UPDATE embedding` trong giao dịch từng lô; không gọi `docling`; idempotent theo `(document_id, ord)`; bật `use_for_rag` cho tài liệu chưa nhúng tự phát `reindex` của tài liệu đó. Chạy ở worker, làn BATCH, 202 + job.

**Quy mô.** `INGEST_WORKERS` (biến mới, mặc định 1 ở máy dev; docling `ENG_LOC_NUM_WORKERS=1` xếp hàng nên nhiều hơn không nhanh hơn) goroutine consumer; ràng buộc "≤ 1 tài liệu `PROCESSING` mỗi lớp" nằm trong câu nhận việc ở trên.

### 4.3 `internal/rag` — truy xuất tất định

```go
type Query struct {
    CourseID    uuid.UUID
    Vec         []float32   // đã nhúng một lần ở tầng gọi
    Text        string      // cho nhánh từ khoá
    DocumentIDs []uuid.UUID // rỗng = cả lớp; có = chỉ các tài liệu này
    K           int         // RAG_TOP_K
}
type Hit struct{ ChunkID, DocumentID uuid.UUID; Title string; PageNo *int; Heading *string; Text string; Cosine, Score float64 }
func (s *Service) SearchStudent(ctx context.Context, q Query) ([]Hit, error) // audience {ALL} + visible_to_students
func (s *Service) SearchStaff(ctx context.Context, q Query) ([]Hit, error)   // audience {ALL, STAFF}
```

Hai hàm công khai, **không** có tham số `Audience` để truyền sai (TLR-12); không có hàm nào cho `GRADING`. `Hit.Cosine` luôn có giá trị: cả hai nhánh đều đòi `embedding IS NOT NULL`, nên bật `use_for_rag` cho tài liệu chưa nhúng không làm hỏng lượt chat — đoạn chưa nhúng đơn giản chưa ra (thư viện có câu riêng ở 4.4 nên vẫn tìm được). Tầng gọi định nghĩa `cos_top1` = **max(cosine)** của các `Hit` (không theo thứ hạng RRF) và `no_context` = không có `Hit` hoặc max(cosine) < `RAG_SIM_FLOOR` (TLR-3; `FEAT-private-chat-pii` 4.8).

Một câu SQL (hợp đồng; mọi điều kiện nằm **trong** từng nhánh, trước `ORDER BY … LIMIT` — D47 mục 7; `ORDER BY` nhánh vectơ chỉ theo khoảng cách để HNSW của P10 dùng được):

```sql
WITH q AS (SELECT $1::vector AS v,
                  CASE WHEN $2 LIKE '%"%' THEN websearch_to_tsquery('simple', vn_fold(normalize($2, NFC)))
                       ELSE vn_bigram_query($2) END AS t),
vec AS (
  SELECT c.id, ROW_NUMBER() OVER (ORDER BY c.embedding <=> q.v) AS r
  FROM content_chunks c JOIN documents d ON d.id = c.document_id, q
  WHERE c.course_ids @> ARRAY[$3]::uuid[]
    AND d.status = 'READY' AND d.use_for_rag AND d.type <> 'ANSWER_KEY'
    AND ($4 = false OR d.visible_to_students)
    AND c.audience = ANY($5::chunk_audience[]) AND c.embedding IS NOT NULL
    AND (cardinality($6::uuid[]) = 0 OR c.document_id = ANY($6))
  ORDER BY c.embedding <=> q.v LIMIT 40),
kw AS ( /* cùng bộ điều kiện, kể cả `c.embedding IS NOT NULL` (TLR-3) */
  SELECT c.id, ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.tsv, q.t) DESC) AS r
  FROM content_chunks c JOIN documents d ON d.id = c.document_id, q
  WHERE <điều kiện như trên> AND c.tsv @@ q.t
  ORDER BY ts_rank_cd(c.tsv, q.t) DESC LIMIT 40),
fused AS (SELECT id, SUM(1.0 / (60 + r)) AS s FROM (SELECT id, r FROM vec UNION ALL SELECT id, r FROM kw) x GROUP BY id ORDER BY s DESC LIMIT $7)
SELECT c.id, c.document_id, d.title, c.page_no, c.heading, c.text, 1 - (c.embedding <=> (SELECT v FROM q)) AS cosine, f.s
FROM fused f JOIN content_chunks c ON c.id = f.id JOIN documents d ON d.id = c.document_id ORDER BY f.s DESC;
```

- `$5` = `{ALL}` ở `SearchStudent`, `{ALL, STAFF}` ở `SearchStaff`; **không** có `Audience` nào cho `GRADING`: gói `rag` không xuất hàm tìm đoạn `GRADING` (P7 tạo `internal/rag/grading`, chỉ `internal/grading` được nhập — `TestNoPublicGradingSearch`). `d.type <> 'ANSWER_KEY'` là chốt thứ hai khi `audience` bị gán sai.
- Trộn RRF k = 60, mỗi nhánh 40, lấy `RAG_TOP_K` = 8 (PoC: 2,4–2,8 ms ở 20.000 đoạn). Từ khoá dùng cột `tsv` lưu sẵn + GIN của `00010` (1,3–3,1 ms; chỉ mục biểu thức phải tính lại `to_tsvector` mất 0,2–4 s). Câu tự nhiên dựng bằng `vn_bigram_query` (OR các cặp âm tiết liền nhau — đúng đoạn ở hạng 1, trong khi AND 0 kết quả, OR từng âm tiết hạng 106); câu có ngoặc kép dùng `websearch_to_tsquery`. HNSW ở P10 (`00015`, đặt `hnsw.iterative_scan = relaxed_order`); ở T1 tìm chính xác theo lớp 2,7–4,1 ms.
- Phiên bản tri thức cho cache: `ep:rag:ver:{course_id}` tăng bởi `document.changed` (tạo / xoá / đổi cờ / đổi loại / chia sẻ / sửa đoạn).
- Tài liệu chia sẻ (`share-from`, P2) nằm ở `course_ids` của đoạn → truy xuất được ở cả hai lớp, không nhúng lại. Thu hồi chia sẻ chưa có thao tác nào (nợ, mục 10).
- **Hai test của P2 phải đổi (TLR-2; spec cho phép sửa vì `P8` thêm đường đọc chunk hợp lệ):** `store/course_test.go` ghim danh sách cột `content_chunks` (thêm `tsv`); `integration/course_guard_test.go` `TestNoUnscopedChunkQuery` đổi `require.Equal(t, 1, reads)` thành **danh sách tên truy vấn đọc được phép** (`rag` vectơ, `rag` từ khoá, thư viện, danh sách đoạn của Staff, đọc chữ để lập chỉ mục lại), mỗi truy vấn vẫn bắt buộc có `course_ids @> ARRAY[$course]` — kể cả danh sách đoạn của Staff và đọc chữ khi lập chỉ mục lại (lọc theo `document_id`), vừa qua test vừa là chốt chặn thứ hai.

### 4.4 `internal/library` (sinh viên)

- **Danh sách / tìm** (ghi khoá Redis «đã mở» cho mục «Hôm nay» `NEW_DOCUMENT` khi 200 / 304 — `FEAT-course-foundation` 4.7, P-11-122) (`GET …/library?q=&type=&week=&category=&cursor=&limit=`): tài liệu `READY` + `visible_to_students` + `type <> 'ANSWER_KEY'` của lớp (`d.course_id = $c` hoặc có `document_courses` tới lớp); `q` (≥ 2 ký tự; **dưới 2 ký tự bị bỏ qua** — coi như không có `q`, không 422, `#12`) khớp `vn_fold(title)`, `vn_fold(filename)`, `vn_fold(category)` bằng `LIKE` **hoặc** từ khoá trên đoạn (`tsv @@ vn_bigram_query(q)`, cả đoạn không nhúng); nhóm theo tài liệu, kèm đoạn trích 1 dòng (`ts_headline`); sắp theo độ khớp rồi `(updated_at DESC, id DESC)`; phân trang con trỏ; `ETag` = băm của **thân phản hồi đã tuần tự hoá** (như lịch, 4.7; không dùng `max(updated_at)` vì sửa đoạn không đổi `documents.updated_at` nên sinh viên sẽ nhận 304 với đoạn trích cũ — `#12`).
- **Chi tiết** (`GET …/library/{id}`): metadata + `preview_url` (chỉ PDF; URL ký sẵn GET 5 phút, `Content-Disposition: inline` — `blob.PresignGet` hiện chỉ ký `attachment`, thêm tuỳ chọn `inline`) + `can_ask_ai` (= `use_for_rag` và đã nhúng). DOCX / PPTX: chỉ tải.
- **Tải** (`GET …/library/{id}/download`): kiểm quyền → `{url}` ký sẵn 5 phút (attachment) → `UPDATE documents SET download_count = download_count + 1` (một câu, nguyên tử). Không được phép / không có → 404; object mất → 404 `FILE_GONE`.
- **Hỏi AI về tài liệu**: tạo phiên chat có `document_id` (FEAT-private-chat-pii US-P3-05 AC17) chỉ khi `can_ask_ai`; truy xuất của phiên dùng `Query.DocumentIDs = {id}`.

### 4.5 `internal/document` (Staff)

`PATCH` (`{title?, type?, category?, week_no?, use_for_rag?, visible_to_students?, version}`): khoá lạc quan; `ANSWER_KEY` + `visible_to_students=true` → 422 `ANSWER_KEY_NOT_VISIBLE`; cập nhật `audience` cùng giao dịch; bật `use_for_rag` tự phát `reindex`; `audit_log`; tài liệu chia sẻ từ lớp khác (`documents.course_id ≠ lớp`) → 409 `DOCUMENT_SHARED_READONLY`. **Sửa đoạn** (`PATCH …/chunks/{chunkId} {text}`, 1–4.000 ký tự): nhúng lại **một** đoạn (`llm.Embed`, làn NEAR_REALTIME) và ghi trong một giao dịch cùng `audit_log` (trước / sau); nhúng lỗi → 503, giữ nguyên. **Xoá** (`DELETE`, Giảng viên): xoá `documents` (đoạn, `document_courses` theo `CASCADE`; `chat_sessions.document_id` của tài liệu đó thành NULL theo `ON DELETE SET NULL` — phiên tìm trong cả lớp, TLR-11 của `FEAT-private-chat-pii`), outbox `document.deleted` (worker xoá object, tăng `ep:rag:ver`), `audit_log`. **Thống kê** (`GET …/documents/stats`): một truy vấn tổng hợp `{total, by_type, by_status, chunks, embedded_chunks, pages, bytes, has_course_policy, last_upload_at}`; `has_course_policy` = có `COURSE_POLICY` `READY` (của lớp hoặc chia sẻ vào).

### 4.6 Tool `search_library`

`search_library({query})` (không tham số danh tính; `trusted_context` có lớp): dùng đúng bộ lọc của 4.4 cho sinh viên, trả ≤ 5 `{document_id, title, type, week_no, page_no?, snippet, href}`; đăng ký ở cả `PrivateRegistry` và `PublicRegistry` (FEAT-private-chat-pii 4.5). Không trả `ANSWER_KEY`, tài liệu ẩn, tài liệu lớp khác.

### 4.7 `internal/calendar`

**Truy vấn UNION (không nhân bản).** Ba nguồn gộp lúc đọc:

| Nguồn | Điều kiện | `type` | `starts_at` / `ends_at` | `href` |
| --- | --- | --- | --- | --- |
| `class_sessions` | lớp | `CLASS_SESSION` | `starts_at` / `ends_at` | — |
| `exams` (PE) | `effective_status` ≥ `SCHEDULED` (không `DRAFT`) | `EXAM` | `opens_at` / `closes_at` | SV `/exams/{id}/take`; Staff `/exams/{id}` |
| `calendar_events` | lớp | `EXAM` hoặc `OTHER` | cột cùng tên | — |

Phản hồi mỗi dòng: `{id:"<source>:<uuid>", source:"class_session|weekly_exam|calendar_event", type, title, starts_at, ends_at, location, href, editable, personal_state}`; `editable=true` chỉ với `calendar_event` và người gọi là Staff; `personal_state` ∈ `NOT_STARTED`/`IN_PROGRESS`/`SUBMITTED` chỉ cho sinh viên và chỉ dòng `weekly_exam` (từ `exam_attempts` của chính họ; lượt `GRADING`/`GRADED` → `SUBMITTED`), `null` ở nơi khác. Tiêu đề buổi học: `Buổi {session_no}` + ` · {topic}` nếu có. Tham số: `from`, `to` (RFC 3339, bắt buộc; `to − from ≤ 62 ngày`), `cursor`, `limit` (≤ 100); sắp theo `(starts_at, id)`; **không** có cột nào trong `calendar_events` cho buổi học hay bài thi PE. `ETag` = băm của **thân phản hồi đã tuần tự hoá** (truy vấn vẫn chạy; chỉ tiết kiệm băng thông; luôn đúng): phủ cả `personal_state` (lấy từ `exam_attempts`, không thuộc ba nguồn) và trạng thái hiệu lực của bài thi (`EffectiveStatus` tính theo giờ ở Go, không đổi `updated_at`), và không phải sửa khi thêm nguồn thứ tư ở P7 (TLR-4); `If-None-Match` trùng → 304. `DEADLINE` (bài tập) thêm ở P7 bằng nguồn thứ tư.

**Sự kiện giảng viên.** `POST/PUT/DELETE …/calendar/events` (Staff): `type` ∈ {`EXAM`, `OTHER`}; `title` 1–120; `location` ≤ 80; `description` ≤ 1.000; `starts_at` trong ±2 năm quanh hiện tại; `ends_at > starts_at` hoặc NULL; `PUT` có `version` (409 `VERSION_CONFLICT`); mọi ghi `audit_log` + outbox `calendar.changed` (vô hiệu `ep:today:*` của thành viên lớp ≤ 5 s — thêm vào `today.Topics()`); lớp `ARCHIVED` → 409.

**Đổi giờ → AI đổi ngay.** `get_exam_schedule` / `get_upcoming_events` (FEAT-private-chat-pii 4.5) gọi `calendar.Service` đọc DB trực tiếp, kết quả lịch không vào cache câu trả lời; hỏi lại ngay sau khi sửa → giờ mới.

**Tool.** `get_exam_schedule()`: bài thi PE đã lên lịch (từ `now`) + `calendar_events` `EXAM` từ `now`, tối đa 10; `get_upcoming_events({days})`: mọi nguồn trong `days` (**kẹp** về 1–30: 60 → 30, ≤ 0 → mặc định 7; mặc định 7; không lỗi, câu trả lời dùng số ngày đã kẹp — `#12`), tối đa 20; phạm vi = `trusted_context.course_id`; rỗng → `NoData` ("Chưa có lịch thi nào được công bố." / "Bạn không có sự kiện nào trong {n} ngày tới."); giờ hiển thị `Thứ Hai, 21/09 · 14:00` theo `Asia/Ho_Chi_Minh` (lưu UTC).

### 4.8 Feed ICS và token

- **Token.** `POST /me/calendar/ics-token`: 32 byte `crypto/rand` → `base64.RawURLEncoding` (43 ký tự) → URL `{APP_PUBLIC_URL}/api/v1/calendar/feed.ics?token=<token>`; **chỉ lưu `hex(sha256(token))` vào `users.ics_token`** (cột `text` có chỉ mục duy nhất từng phần từ `00001`, hiện **chưa có mã nào dùng** — `grep ics_token backend-go` chỉ thấy truy vấn `SELECT *`, test che trường và `schema_test` — nên đổi ngữ nghĩa sang "băm" không cần migration); trả URL **một lần**; gọi lần nữa = xoay (cập nhật cột; token cũ không còn khớp); `DELETE` đặt `NULL`; `GET` trả `{exists}`. Token thô không vào DB, log, `audit_log` (log truy cập che giá trị query `token`). Tìm theo băm bằng chỉ mục duy nhất; mọi lỗi → cùng một 404 và cùng thân, giới hạn `ep:rl:ics:{ip}:{phút}` 60 / phút → 429.
- **Nội dung.** Gộp sự kiện của **mọi lớp người đó `ACTIVE`**, cửa sổ từ `now − 30 ngày` tới `now + 365 ngày`, tối đa 2.000 sự kiện: buổi học, bài thi PE đã lên lịch trở đi, `calendar_events`. Mỗi `VEVENT`: `UID:{source}-{uuid}@edupilot`, `DTSTAMP` (giờ `updated_at` lớn nhất hoặc hiện tại), `DTSTART` / `DTEND` dạng UTC `YYYYMMDDTHHMMSSZ` (`DTEND` bù `+1 giờ` nếu rỗng), `SUMMARY` (tiêu đề; thêm tiền tố `{mã lớp} · ` — ví dụ `761987 · Thi giữa kỳ` — khi người dùng có ≥ 2 lớp; `#12`), `LOCATION`, `URL`. `VCALENDAR`: `VERSION:2.0`, `PRODID:-//EduPilot//Calendar//VI`, `CALSCALE:GREGORIAN`, `X-WR-CALNAME:EduPilot`. Định dạng: CRLF, gập dòng ở 75 octet (tiếp dòng bằng một khoảng trắng, không cắt giữa ký tự UTF-8), thoát `\\`, `;`, `,`, xuống dòng. Không bài thi `DRAFT`, không `description`, không tên người. `ETag`, `Cache-Control: private, max-age=300`. Không thêm thư viện: viết tay (bảng `ARCHITECTURE.md` §3 không có thư viện ICS).

### 4.9 Nhắc 24 giờ

- `reminder.tick` (cron của worker, mỗi `REMINDER_TICK` = 5 phút; chỉ một bản chạy nhờ `SET ep:reminder:tick:leader NX PX 120000`): với mỗi nguồn (buổi học, bài thi PE `SCHEDULED`/`OPEN`, `calendar_events`) có `starts_at ∈ (now, now + REMINDER_LEAD]` (24 giờ), lấy người nhận = sinh viên `ACTIVE` của lớp, lô 200 người mỗi giao dịch: `INSERT INTO reminder_log (user_id, course_id, source_type, source_id, starts_at, kind) … ON CONFLICT DO NOTHING RETURNING id`; **chỉ khi chèn được**: tạo `notifications` (`type='REMINDER'`, `dedupe_key = 'remind:{source}:{id}:{epoch(starts_at)}'`, `link` `/exams/{id}/take` cho bài thi, `/calendar` còn lại) và — nếu loại bật, `remind_deadline_by_mail=true`, email đã xác minh — một lần `mail.Enqueue` trong giao dịch của lô (tạo dòng `mail_outbox` **và** outbox `mail.send` — chèn thẳng `mail_outbox` thì thư không đi; `template='calendar_reminder'`, chỉ có tên sự kiện, giờ, liên kết `APP_PUBLIC_URL/calendar`).
- Khoá chống trùng: `UNIQUE (user_id, source_type, source_id, starts_at, kind)`. Đổi `starts_at` ⇒ khoá mới ⇒ nhắc lại một lần; nguồn bị xoá / bỏ lịch ⇒ không còn trong truy vấn ⇒ không nhắc.
- Tắt từng loại: `user_settings.preferences.reminders = {exam, class_session, other}` (mặc định `true`, `false`, `true`; Q2) qua `PUT /me/settings` (mở rộng lược đồ `preferences`; khoá lạ → 422). Loại tắt ⇒ không chuông, không mail. Lớp `ARCHIVED` / người `DISABLED` ⇒ không nhắc. Nhắc chỉ cho sinh viên (Q2).

### 4.10 Danh sách FR

| FR | Nội dung | AC |
| --- | --- | --- |
| FR-1 | Upload qua URL ký sẵn: kiểm đầu vào, hoàn tất 202 + việc, tệp sai loại, trùng nội dung | 01-AC1…AC4 |
| FR-2 | Việc nền: trích (docling), chia đoạn, nhúng BATCH, tiến độ SSE, audience | 01-AC5…AC8 |
| FR-3 | Idempotent, chịu worker chết, lỗi đọc hiểu được, thử lại | 01-AC9, AC10 |
| FR-4 | `rag.SearchStudent` / `SearchStaff` lọc trong SQL; `TestAnswerKeyNeverRetrieved`; cách ly lớp; chia sẻ không nhúng lại | 01-AC11…AC13 |
| FR-5 | Vô hiệu cache theo sự kiện; lập chỉ mục lại; phân quyền ingest; docling dev; migration `tsv` + GIN; ingest không làm chat chậm | 01-AC14…AC19 |
| FR-6 | `/documents`: bảng, tải tại chỗ, `ANSWER_KEY`, đổi cờ, nhắc `COURSE_POLICY`, sửa đoạn, thống kê, xoá | 02-AC1…AC8 |
| FR-7 | `/library`: tìm, chi tiết, xem trước, tải, đếm lượt | 02-AC9, AC10 |
| FR-8 | Hỏi AI về tài liệu; `search_library`; giao diện thư viện | 02-AC11…AC13 |
| FR-9 | Phân quyền và nhánh lỗi mạng của tài liệu / thư viện | 02-AC14, AC15 |
| FR-10 | `00011_calendar`; UNION; sự kiện; ETag; trạng thái cá nhân | 03-AC1…AC5 |
| FR-11 | Đổi giờ → lịch, "Hôm nay", AI đổi ngay; tool lịch | 03-AC6, AC10 |
| FR-12 | Token ICS băm, feed đúng chuẩn, chống dò | 03-AC7…AC9 |
| FR-13 | Nhắc 24 giờ, không trùng, tắt theo loại, lỗi mail, quy mô | 03-AC11…AC13 |
| FR-14 | Giao diện `/calendar`; phân quyền; `gate-p8.sh`; seed | 03-AC14…AC17 |

## 5. Dữ liệu

### 5.1 `calendar_events` (`00011`)

| Cột | Kiểu | Null | Mặc định | Ràng buộc |
| --- | --- | --- | --- | --- |
| `id` | uuid | NOT NULL | `uuidv7()` | PK |
| `course_id` | uuid | NOT NULL | | FK `courses`; `UNIQUE (course_id, id)` |
| `type` | `calendar_event_type` (`EXAM`, `OTHER`) | NOT NULL | | |
| `title` | text | NOT NULL | | `CHECK (char_length(title) BETWEEN 1 AND 120)` |
| `starts_at` | timestamptz | NOT NULL | | |
| `ends_at` | timestamptz | NULL | | `CHECK (ends_at IS NULL OR ends_at > starts_at)` |
| `location` | text | NULL | | `CHECK (char_length(location) <= 80)` |
| `description` | text | NULL | | `CHECK (char_length(description) <= 1000)` |
| `ref_type` | text | NULL | | để dành cho P7 (`ASSIGNMENT`); `CHECK ((ref_type IS NULL) = (ref_id IS NULL))` |
| `ref_id` | uuid | NULL | | |
| `created_by` | uuid | NOT NULL | | FK `users` |
| `version` | integer | NOT NULL | `1` | `CHECK (version >= 1)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL | `now()` | trigger `set_updated_at` |

Chỉ mục: `calendar_events_course_starts_idx (course_id, starts_at, id)`.

### 5.2 `reminder_log` (`00011`)

| Cột | Kiểu | Null | Mặc định | Ràng buộc |
| --- | --- | --- | --- | --- |
| `id` | uuid | NOT NULL | `uuidv7()` | PK |
| `user_id` | uuid | NOT NULL | | FK `users` |
| `course_id` | uuid | NOT NULL | | FK `courses` |
| `source_type` | `reminder_source` (`CLASS_SESSION`, `WEEKLY_EXAM`, `CALENDAR_EVENT`) | NOT NULL | | |
| `source_id` | uuid | NOT NULL | | không FK (nguồn có thể bị xoá) |
| `starts_at` | timestamptz | NOT NULL | | giờ lúc nhắc |
| `kind` | text | NOT NULL | `'T24H'` | `CHECK (kind = 'T24H')` |
| `created_at` | timestamptz | NOT NULL | `now()` | |

`UNIQUE (user_id, source_type, source_id, starts_at, kind)`; chỉ mục `(starts_at)` cho dọn dẹp (nợ PR: xoá dòng cũ hơn 30 ngày).

### 5.3 Dùng lại các bảng có sẵn

`documents` (`sha256` là khoá nội dung — phase file / plan gọi "`content_hash`"), `content_chunks` (`audience`, `course_ids`, `embedding NULL` khi không nhúng), `document_courses`, `class_sessions`, `notifications` (`dedupe_key`), `user_settings` (`remind_deadline_by_mail`, `preferences` jsonb), `mail_outbox`, `jobs`, `outbox`. **`users.ics_token`**: cột `text` có chỉ mục duy nhất từng phần; ở P8 nội dung của nó là **SHA-256 hex (64 ký tự)**, ép bằng `CHECK` ở `00011` (5.7).

### 5.4 Khoá Redis (tiền tố `ep:`)

| Khoá | Kiểu | TTL | Dùng |
| --- | --- | --- | --- |
| `ep:upload:{upload_id}` | HASH | 15 phút | bản ghi `presign` |
| `ep:rl:upload:{uid}:{phút}` | String (INCR) | 120 s | 10 `presign` / phút |
| `ep:ingest` | Stream (nhóm `ingest`) | — | hàng việc dài: ingest tài liệu, lập chỉ mục lại, AI trả lời Threads (dùng chung với `FEAT-private-chat-pii` 4.9.5) |
| `ep:rag:ver:{course_id}` | String (INCR) | — | phiên bản tri thức (cache chat) |
| `ep:rl:ics:{ip}:{phút}` | String (INCR) | 120 s | 60 yêu cầu / phút / IP |
| `ep:reminder:tick:leader` | String `NX PX` | 120 s | một bộ nhắc |
| `ep:today:*` | (có sẵn) | 60 s | xoá theo `calendar.changed` |

### 5.5 Outbox topic

`document.changed`, `document.deleted`, `calendar.changed` (việc ingest và lập chỉ mục lại chạy bằng `jobs` + hàng `ep:ingest`, không bằng topic outbox) (+ `today.Topics()`); đọc: `exam.scheduled`, `exam.unscheduled`, `exam.opened`, `exam.closed` (PE) để vô hiệu cache lịch.

### 5.6 Biến môi trường

`DOCLING_URL` (có sẵn), `DOC_MAX_BYTES` (52428800), `DOC_MAX_PAGES` (400), `CHUNK_CHARS` (800), `INGEST_EXTRACT_TIMEOUT` (25m), `RAG_TOP_K` (8), `INGEST_WORKERS` (**biến mới**, mặc định 1), `INGEST_CLAIM_IDLE` (`INGEST_EXTRACT_TIMEOUT` + 5m), `REMINDER_TICK` (5m), `REMINDER_LEAD` (24h), `APP_PUBLIC_URL` (có sẵn).

### 5.7 Đổi lược đồ có sẵn (chủ dự án đồng ý, `proposals.md` #6, #7)

```sql
-- 00011_calendar.sql (cùng hai bảng ở 5.1, 5.2)
ALTER TABLE users ADD CONSTRAINT users_ics_token_hash_chk CHECK (ics_token IS NULL OR ics_token ~ '^[0-9a-f]{64}$');

-- 00010_chunk_search.sql
CREATE FUNCTION vn_bigram_query(q text) RETURNS tsquery /* IMMUTABLE; vn_fold(normalize(q, NFC)) → 'a <-> b | c <-> d'; 1 âm tiết → chính nó */;
ALTER TABLE content_chunks ADD COLUMN tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', vn_fold(normalize(text, NFC)))) STORED;
CREATE INDEX content_chunks_tsv_gin ON content_chunks USING gin (tsv);
```

`normalize(…, NFC)` là bắt buộc: `vn_fold` trên chữ tổ hợp NFD để lọt dấu. Hai `ALTER` trái nguyên tắc "tạo một lần ở dạng cuối" của D45 nên cần sự đồng ý đã có; không sửa tệp migration đã merge (luật 6). `down` của `00010` xoá chỉ mục, cột, hàm; của `00011` xoá constraint rồi hai bảng.

## 6. API

Tiền tố `/api/v1`; lỗi `{code, message, details?, retry_after?}`; phân trang con trỏ (`limit` ≤ 100); **[K]** = `Idempotency-Key` bắt buộc. Mọi thao tác có trong `openapi.yaml` và contract test.

| # | Route | Chế độ / vai | Thân → phản hồi | Mã lỗi chính |
| --- | --- | --- | --- | --- |
| 1 | `POST /courses/{cid}/uploads/presign` | `Staff` | `{purpose:"document", filename, mime_type, size_bytes, sha256}` → `{upload_id, method, url, headers, blob_key, expires_in}` | 403, 409 `COURSE_ARCHIVED`, 422 `FILE_TYPE_NOT_ALLOWED` / `FILE_TOO_LARGE`, 429 |
| 2 | `POST /courses/{cid}/uploads/complete` **[K]** | `Staff` | `{upload_id, title, type, use_for_rag?, visible_to_students?, category?, week_no?}` → 202 `{job_id, document}` | 404 `UPLOAD_NOT_FOUND`, 409 `DOCUMENT_DUPLICATE` / `…_ELSEWHERE`, 422 `UPLOAD_INCOMPLETE` / `FILE_TYPE_MISMATCH` |
| 3 | `GET /courses/{cid}/documents` | `Staff` | lọc `type`, `status`, `q` → `{items,next_cursor}` | 403 |
| 4 | `GET /courses/{cid}/documents/{id}` | `Staff` | tài liệu + trạng thái + lỗi | 403, 404 |
| 5 | `PATCH /courses/{cid}/documents/{id}` | `Staff` | `{title?,type?,category?,week_no?,use_for_rag?,visible_to_students?,version}` → 200 | 409 `VERSION_CONFLICT` / `DOCUMENT_SHARED_READONLY` / `COURSE_ARCHIVED`, 422 `ANSWER_KEY_NOT_VISIBLE` |
| 6 | `DELETE /courses/{cid}/documents/{id}` | `Teacher` | 204 | 403, 404, 409 `DOCUMENT_SHARED_READONLY` |
| 7 | `GET /courses/{cid}/documents/{id}/chunks` | `Staff` | `{items:[{id,ord,page_no,heading,text,audience}],next_cursor}` | 404 |
| 8 | `PATCH /courses/{cid}/documents/{id}/chunks/{chunkId}` | `Staff` | `{text}` → 200 | 409 `DOCUMENT_SHARED_READONLY`, 422, 503 |
| 9 | `POST /courses/{cid}/documents/{id}/retry` | `Staff` | 202 `{job_id}` (chỉ `FAILED`) | 409 `DOCUMENT_NOT_FAILED` |
| 10 | `POST /courses/{cid}/documents/{id}/reindex` | `Staff` | 202 `{job_id}` | 409 `DOCUMENT_NOT_READY` |
| 11 | `POST /courses/{cid}/documents/reindex` | `Teacher` | 202 `{job_id}` | 403 |
| 12 | `GET /courses/{cid}/documents/stats` | `Staff` | thống kê (4.5) | 403 |
| 13 | `GET /courses/{cid}/library` | `Member` + STUDENT | lọc `q`, `type`, `week`, `category` → `{items,next_cursor}` + `ETag` | 403, 304 |
| 14 | `GET /courses/{cid}/library/{docId}` | `Member` + STUDENT | metadata + `preview_url?` + `can_ask_ai` | 404 |
| 15 | `GET /courses/{cid}/library/{docId}/download` | `Member` + STUDENT | `{url}` (5 phút) | 404 `FILE_GONE` |
| 16 | `GET /courses/{cid}/calendar?from=&to=` | `Member` | `{items,next_cursor}` + `ETag` | 403, 304, 422 `RANGE_TOO_LARGE` |
| 17 | `POST /courses/{cid}/calendar/events` | `Staff` | `{type,title,starts_at,ends_at?,location?,description?}` → 201 | 409 `COURSE_ARCHIVED`, 422 `EVENT_TIME_INVALID` |
| 18 | `PUT /courses/{cid}/calendar/events/{id}` | `Staff` | `{…, version}` → 200 | 404, 409 `VERSION_CONFLICT`, 422 |
| 19 | `DELETE /courses/{cid}/calendar/events/{id}` | `Staff` | 204 | 404 |
| 20 | `GET /calendar/feed.ics?token=` | token | `text/calendar` + `ETag` | 404 (đồng nhất), 429 |
| 21 | `POST /me/calendar/ics-token` | JWT | 201 `{url}` (một lần) | 401 |
| 22 | `DELETE /me/calendar/ics-token` | JWT | 204 | 401 |
| 23 | `GET /me/calendar/ics-token` | JWT | `{exists}` | 401 |

`GET /jobs/{id}` và SSE `job.progress` có sẵn (PG). Liên kết tới `document_id` ở chat dùng route trang `/library/{id}`.

## 7. Giao diện

Bám `DESIGN.md` §13, §14.14–§14.16, D59 (một Panel mỗi vùng), `shared/` primitive; `PageState` cho tải / rỗng / lỗi; không `fetch` trần.

| Route | Khung nhìn đầu | Primitive | Tải / rỗng / lỗi | Mobile |
| --- | --- | --- | --- | --- |
| `/documents` (Staff) | một Panel: chỉ hiện lớp phủ thả khi kéo tệp vào vùng nội dung. Hàng ghi loại, tuần, Trợ lý AI, Sinh viên, trạng thái khác «Sẵn sàng» và ngày cập nhật. Đổi qua «⋯» theo quyền từng lệnh; mở hàng vào ngăn đoạn. «Tải tài liệu lên» mở trình chọn tệp; tải chung/thả mặc định Bài giảng. Nút nhắc thiếu quy chế đặt sẵn Quy chế môn học cho lượt đó, không đổi mặc định lượt sau (S10-15…18, P-11-310). | `Panel`, `DataTable`, `Field`, `StatusText`, `InlineNotice`, `Drawer` (danh sách / sửa đoạn), `ConfirmIrreversible` (xoá) | khung xương · "Lớp chưa có tài liệu." + `Tải tài liệu lên` · lỗi + `Thử lại` | danh sách hẹp theo SRS giao diện §5.3; giữ thao tác bàn phím, quyền và vùng chạm |
| `/library` (SV) | ô tìm trước; giữ lọc tuần/chủ đề/loại; loại tệp ở dòng phụ. Cả hàng là liên kết có `›`, thẳng mép giữa hàng có và không có menu; bỏ «Xem». Menu «Hỏi Trợ lý AI» chỉ khi `can_ask_ai` (S11-8, P-11-326). | `Panel`, `Field` (tìm), `SegmentedControl`/`Select`, `ActionList` | khung xương · "Chưa có tài liệu nào." · lỗi `Thử lại` (giữ từ khoá) | 375 px; vùng chạm ≥ 44 px |
| `/library/[id]` (SV) | chi tiết: tên, meta, xem trước PDF (hoặc nút `Tải xuống` với DOCX / PPTX); «Hỏi Trợ lý AI» chỉ khi `can_ask_ai` (S11-9, P-11-326) | `Panel`, `ActionList` | như trên · "Không tìm thấy tài liệu." | 375 px |
| `/calendar` | tuần (≥ 720 px) hoặc danh sách (< 720 px) + tháng. Staff: `Tạo lịch buổi học` chính, `Thêm sự kiện` phụ. Mọi vai đang có quyền ICS: mục `Thêm vào lịch` trong «⋯» (P-11-177/315). | `Panel`, `SegmentedControl`, `ActionList`, `Field`, `StatusText` | khung xương · "Chưa có gì trong lịch." + hành động theo vai · lỗi `Thử lại` | 375 px mặc định danh sách; nút mở menu ≥ 44 px |

**Lời văn** (sinh viên không thấy RAG, chunk, embedding, `ANSWER_KEY`, provider; Staff không cần từ kỹ thuật của AI): trạng thái `Đang xử lý n %` / `Sẵn sàng` / `Lỗi`; cờ `Dùng cho AI`, `Hiện cho sinh viên`; `ANSWER_KEY`: "Không hiển thị cho sinh viên" · "Không dùng cho AI của sinh viên"; xoá: "Xoá {tên}? {n} đoạn và {m} lớp đang dùng tài liệu này sẽ mất nó."; loại: Bài giảng · Quy chế môn học · Đề tham khảo · Đáp án (Staff) · Tài liệu khác; ngày giờ `Thứ Hai, 21/09 · 14:00`. Không viết câu giải thích dưới tiêu đề khối hoặc dưới từng dòng (luật chữ trên UI); tooltip chỉ ở cú pháp / lý do nút khoá. `Thêm vào lịch` mở vùng nhỏ có URL, `Sao chép`, `Đặt lại liên kết`, và đúng một dòng "Mất liên kết thì đặt lại." Công tắc nhắc theo loại nằm ở `/settings` (không thêm màn mới): nhóm "Nhắc trước 24 giờ" với ba công tắc "Bài thi", "Buổi học", "Sự kiện khác", không câu giải thích (`#12`). **Không** vẽ nút `Luyện đề này` (P9). Màu lịch tiết chế: chữ trung tính, tín hiệu đỏ chỉ cho bài thi trong 48 giờ tới.

**Hành vi:** đổi cờ / loại / xoá sự kiện dùng lạc quan + "Đã … · Hoàn tác" 5 s (xoá tài liệu là việc không đảo ngược → `ConfirmIrreversible`); tải lên thất bại giữ tên tệp và cho `Tải lại`; `useSSE` cho `job.progress`.

## 8. Phi chức năng

| Hạng mục | Yêu cầu | Đo |
| --- | --- | --- |
| docling trên máy dev | RAM ≤ 3 GiB; PDF có chữ ≤ 1 s / trang, scan OCR ≤ 6 s / trang (#7, `#16`) | `docker stats`, `check-docs-seed.mjs timing` |
| Việc nặng ngoài request (luật 12) | tải lên 202 + job + SSE; consumer idempotent; thử lại ≤ 3 + dead-letter | `TestIngestRedeliveryNoDuplicateChunks`, `TestIngestKillWorkerMidRun` |
| Truy xuất tất định (D47) | Mỗi lần `Search` dùng một câu SQL, không gọi LLM; viết lại câu hỏi theo D47(1) nằm ngoài `Search`. `Search` p95 ≤ 100 ms ở 20.000 đoạn (PoC đo 2,4–2,8 ms thuần SQL; chưa tính nhúng câu hỏi) | benchmark `rag` |
| Ingest không làm chat chậm | TTFT `mixed` ≤ `chat` × 1,2 và ≤ 1,5 s | `chat.js mixed` |
| Riêng tư / quyền | `ANSWER_KEY` không tới sinh viên; ADMIN không đọc nội dung; token ICS băm, không log; feed chỉ dữ liệu chủ token | `TestAnswerKeyNeverRetrieved`, `TestICSTokenStoredHashed` |
| Phân trang (luật 13) | mọi danh sách `cursor`, `limit ≤ 100`, không OFFSET, không N+1 | test `Cursor`, `EXPLAIN` |
| Idempotency (luật 14) | **[K]** ở #2; nhắc nhờ khoá duy nhất; khoá lạc quan `version` ở #5, #18 | các test AC |
| Cache (luật 15) | `ETag` cho lịch / thư viện; cache chat vô hiệu bằng `document.changed`; lịch và `get_*_events` đọc DB trực tiếp | `TestDocumentChangedBumpsRagVersion` |
| Gateway không trạng thái (luật 10) | tệp qua object storage + URL ký sẵn; không ghi đĩa cục bộ; leader nhắc bằng Redis | `TestIngestNoLocalDisk` (kiểm không tạo tệp tạm ngoài bộ nhớ) |
| Lịch | `GET calendar` p95 ≤ 300 ms (SLO đọc); feed ≤ 2.000 sự kiện ≤ 500 ms | k6 `today.js`-kiểu, `BenchmarkICS` |
| Nhắc | 1.000 sinh viên × 1 sự kiện ≤ 60 s; không trùng | `TestReminderBatches200` |

## 9. Kiểm thử

**9.1 Biến shell** như `FEAT-private-chat-pii` 9.1 và thêm `C2` (lớp 2, `761988`), `TOK` = token ICS vừa tạo, `$PW`.

**9.2 Tầng.**

| Tầng | Gói / tệp | Phủ |
| --- | --- | --- |
| Đơn vị | `internal/ingest`, `internal/document`, `internal/library`, `internal/calendar` | kiểm đầu vào, chia đoạn, audience, ICS định dạng / gập dòng / thoát, nhắc, tool |
| Tích hợp | `internal/rag` (`-tags integration`), `internal/ingest`, `internal/document`, `internal/calendar` | truy xuất lọc SQL, `TestAnswerKeyNeverRetrieved`, idempotent / kill worker, nhắc song song, token băm (Postgres + Redis + MinIO thật; docling giả) |
| docling thật | `scripts/check-docs-seed.mjs` (cần `--profile ingest`) | 3 PDF seed `READY` |
| Hợp đồng | `internal/contract` | 23 thao tác, 4xx, projection sinh viên |
| E2E | `frontend/e2e/documents.spec.ts`, `library.spec.ts`, `calendar.spec.ts` | luồng F6, F13, 375 px, ngắt mạng |
| Tải | `benchmarks/load/chat.js` `mixed` | ingest không làm chat chậm |
| Cổng | `scripts/gate-p8.sh` | tổng hợp |

**9.3 Dữ liệu seed cần (lớp 1 `761987`, lớp 2 `761988`).** Ba tệp `seed/documents/*.pdf` hiện có: `Quyche.pdf` (bản scan: đi lượt OCR) → `COURSE_POLICY` ("Quy chế học phần", tuần —), `Mordern_Network_Security_Threats.pdf` → `LECTURE` (tuần 3), `QMB12ch6b.pdf` → `LECTURE` (tuần 6, chủ đề tham khảo); cộng hai PDF tối giản sinh bằng script không thêm thư viện (`seed/documents/generated/`): `de-giuaky.pdf` (`EXAM_PAPER`) và `dapan-giuaky.pdf` (`ANSWER_KEY`, chứa canary `CANARY-7Q2X`); sự kiện lịch: lớp 1 "Thi giữa kỳ" và "Thi cuối kỳ" (`EXAM`, tương lai), lớp 2 một sự kiện `OTHER`; chia sẻ bài giảng sang lớp 2 (không nhúng lại; "quy chế môn học chưa tải" ở lớp 2 — dữ liệu ARCH §9). Nguồn: `ARCHITECTURE.md` §9 (6 bài giảng, 1 quy chế trường, 1 quy chế môn học, 2 đề cũ, 2 đáp án) được **rút gọn** cho đủ chạy trên PDF hiện có; PM duyệt (Q13).

## 10. Câu hỏi mở và quyết định đã chốt

**Câu hỏi mở:** `QUESTIONS.md` (Q1…Q14): sáu câu **[CHỦ DỰ ÁN]** (Q2…Q7) đã được chủ dự án trả lời 2026-10-10 (theo mặc định BA; Q7 theo #7); các câu **[PM]** theo `proposals.md` #3, #4, #6, #7 hoặc mặc định BA.

**Quyết định cần PM (theo yêu cầu của prompt BA):** **token ICS.** Kiểm trên mã thật: `users.ics_token` (`00001`) là `text` có chỉ mục duy nhất từng phần (`users_ics_token_key WHERE ics_token IS NOT NULL`), **không CHECK**; không có mã ứng dụng nào ghi hay đọc giá trị (chỉ `SELECT *` do sqlc sinh, test `schema_test` ghim sự tồn tại cột, test che trường trong `user/list_test.go`, `course/members_test.go`). Cột vì vậy **không bảo đảm** lưu rõ hay băm; luật "token ở dạng băm" (`AGENTS.md`) bắt buộc băm. **Đề xuất:** (a) không đổi lược đồ — P8 ghi `hex(sha256(token))` (64 ký tự) vào cột này; token thô chỉ hiện một lần lúc tạo / xoay; mất thì đặt lại; (b) tuỳ chọn thêm `CHECK (ics_token IS NULL OR ics_token ~ '^[0-9a-f]{64}$')` ở `00011` (đổi từ `00009`, `#13`) bằng `ALTER TABLE users ADD CONSTRAINT` (không đổi cột; vẫn là ALTER nên cần PM duyệt vì D45). BA mặc định (a); nếu PM chọn (b) thì thêm vào AC1 của US-P8-03. Hệ quả của (a): người dùng không xem lại được link, phải bấm `Đặt lại liên kết` và đăng ký lại trong ứng dụng lịch.

**Đã chốt:** số migration `00010` (`tsv` + GIN) và `00011` (lịch + `CHECK` băm token; `#13`); không thêm bảng tài liệu; lịch gộp bằng UNION (không nhân bản); hạn bài tập ở P7; `Luyện đề này` ở P9; không làm đường nạp tạm của P3 L0 (plan).

**Nợ ghi nhận (`PROGRESS.md`):** (a) thu hồi chia sẻ tài liệu — P2 chỉ có `share-from` (TLR-5); (b) dọn object mồ côi `courses/*/documents/{upload_id}/` không có dòng `documents` sau 24 giờ — PR (TLR-8).

**Đề xuất đổi tài liệu nền (PM quyết; xem `docs/sprints/6/proposals.md`):**
1. `ARCHITECTURE.md` §4: `00013 calendar` → `00011 calendar` (số thật); thêm cột `calendar_events(description, created_by, version)`, bảng `reminder_log` (cột ở 5.2).
2. `ARCHITECTURE.md` §5: thêm route `uploads/presign|complete` (nhóm Tài liệu), `documents/{id}/chunks`, `retry`, `reindex`, `stats`, `library/{id}`, `/me/calendar/ics-token`; sửa nhóm "Thư viện" ghi `PATCH documents` là Staff.
3. `ARCHITECTURE.md` §7: thêm route `/library/[id]`.
4. PRD M9: bảng loại tài liệu khớp enum `document_type` (mục 4.1) — `COURSE_MATERIAL`, `REGULATION`, `GRADE_REPORT` không có.
5. PRD §2 "Ngoài phạm vi" còn ghi "chạy code sinh viên trong sandbox" và `DECISIONS.md` D3 "không chấm mã nguồn" mâu thuẫn D54 / D55 / M15 — xem `docs/sprints/6/proposals.md` #1 (nợ PROGRESS) — **BA đã vá** ở commit `4c46d8d` (#1, #3).
6. `FEAT-llm-gateway` US-P1-01 mục "Ngoài phạm vi" ghi việc lập chỉ mục lại "chạy ở P8": US-P8-01 AC15 nhận việc này (cần PM xác nhận không phải Could).
7. `ARCHITECTURE.md` §6 bảng `docling-serve`: "Trích văn bản" = `POST /v1/convert/file/async` + poll + result (multipart, không `source` + URL ký sẵn), "Sức khoẻ" = `/ready`, thêm danh sách tuỳ chọn ở 4.2; §4 thêm dòng `00010 chunk_search` và ghi `users.ics_token` có `CHECK` ở `00011` (PM sửa khi merge, #4 / #7).

## 11. Truy vết

| PRD | FLOWS | Phase / lát | US | FR | Test chính |
| --- | --- | --- | --- | --- | --- |
| M9 (upload, loại, cờ, `ANSWER_KEY`, nhắc `COURSE_POLICY`) | F6 | P8 L1, L2 | US-P8-01, US-P8-02 | FR-1…FR-6 | `TestAnswerKeyNeverRetrieved`, `TestPresignValidation`, `documents.spec.ts` |
| M9 AC "RAG không trả `ANSWER_KEY`" | F6, F3 | P8 L1 | US-P8-01 | FR-4 | `TestAnswerKeyNeverRetrieved`, `TestRetrievalFiltersInSQL` |
| M10 (thư viện, xem trước, tải, hỏi AI) | F6 bước 5, F3 | P8 L2 | US-P8-02 | FR-7, FR-8 | `TestLibrary*`, `TestDocScopedChatOnlyThatDoc`, `library.spec.ts` |
| M11 (lịch, ICS, nhắc 24 giờ) | F13 | P8 L3 | US-P8-03 | FR-10…FR-14 | `TestCalendarUnionSources`, `TestICSTokenStoredHashed`, `TestReminderOncePerEvent`, `calendar.spec.ts` |
| M11 AC "đổi hạn → AI đổi ngay" | F13, F3 | P8 L3 | US-P8-03 | FR-11 | `TestChangeReflectedInCalendarAndTool` |
| G6 (đường nạp không làm chat chậm) | – | P8 L1 | US-P8-01 | FR-5 | `chat.js mixed` |
