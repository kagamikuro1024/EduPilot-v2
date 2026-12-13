# SRS FEAT-thread-discussion Threads: trao đổi thật của lớp
Phiên bản 0.1 · 2026-12-13 · Trạng thái: **DRAFT**, mới có mục 1, 5, 6 để PM xem trước. Mục 2, 3, 4, 7–11 viết ở lượt sau.

Yêu cầu: `US.md` (US-TH-01…07). Câu hỏi và chỗ lệch với mã: `QUESTIONS.md`. Hiện trạng: `origin/main` @ `2b3287e9` và PR #34.

## 1. Mục đích và phạm vi

Cho lớp trao đổi thật trong một câu hỏi: trả lời theo nhánh một cấp, giảng viên chọn câu hay nhất, tag người, tag `@AI`. Feature **mở rộng** `internal/thread` đang chạy, không viết lại.

| Giữ nguyên, chỉ tham chiếu | Nguồn |
| --- | --- |
| Tường lửa, khủng hoảng, ẩn rồi đăng, chuyển sang chat riêng | `FEAT-private-chat-pii` SRS 4.9 |
| Cổng riêng tư `THREADS_PRECHECK`: đường đi, ngưỡng, dự phòng | `FEAT-decision-model` SRS 3.2, 3.6 |
| Cổng D2 (phạm vi, định tuyến, xin lời giải; một lời gọi) | việc D1, D2 của dev; Q-TH-15 |
| Hạn mức người và giới hạn phút | P-11-158 (PR #34) |
| Trần hệ thống | PR C |
| Báo cáo, ẩn, ghim, kho tri thức, thông báo gộp | `FEAT-escalation-notify` SRS 4.4, 4.7, 4.10, 4.11 |

Ngoài phạm vi: như mục 6 của bản đề xuất (lượt thích, tệp đính kèm, ẩn danh, tag cả lớp, thư khi được tag, AI tự tham gia).

## 5. Dữ liệu

### 5.1 Migration

Một tệp `000NN_thread_discussion.sql`, **NN là số kế tiếp trên `main` lúc bắt đầu sprint** (Q-TH-14). Không sửa tệp cũ. Dùng `ALTER` trên `forum_posts`, `forum_threads`: cần ghi là ngoại lệ có chủ ý trong `ARCHITECTURE.md` như `00012`, `00015`, `00020` (mục 10).

Mọi cột mới đều cho phép `NULL`, nên bài cũ không phải chuyển đổi: `parent_id IS NULL` nghĩa là bài cấp đầu.

### 5.2 `forum_posts`: nhánh và trạng thái `@AI`

| Cột mới | Kiểu | Nghĩa |
| --- | --- | --- |
| `parent_id` | `uuid NULL` | bình luận đầu nhánh; `NULL` = bài cấp đầu |
| `reply_to_id` | `uuid NULL` | bài được trả lời; bằng `parent_id` khi trả lời thẳng đầu nhánh |
| `ask_state` | `thread_ai_state NULL` | `NULL` = bài không gọi AI; `PENDING` / `ANSWERED` / `SKIPPED` (dùng lại enum có sẵn) |
| `ask_skip_reason` | `text NULL` | lý do, bảng 5.5 |
| `ai_quota_day` | `date NULL` | ngày của lượt đã giữ, để hoàn đúng ngày; `NULL` = không giữ lượt hoặc đã hoàn |

| Ràng buộc | Nội dung |
| --- | --- |
| `forum_posts_thread_id_key` | `UNIQUE (course_id, thread_id, id)`, làm đích cho ba khoá ngoại dưới |
| `forum_posts_parent_fkey` | `(course_id, thread_id, parent_id)` → chính bảng: cha luôn cùng câu hỏi, cùng lớp |
| `forum_posts_reply_to_fkey` | `(course_id, thread_id, reply_to_id)` → chính bảng |
| `forum_posts_branch_chk` | `(parent_id IS NULL) = (reply_to_id IS NULL)` và `parent_id <> id` |
| `forum_posts_ask_chk` | `ask_state IS NULL OR kind = 'HUMAN'`; `(ask_state = 'SKIPPED') = (ask_skip_reason IS NOT NULL)`, coi `ask_state` rỗng là không `SKIPPED`; lý do thuộc bảng 5.5 |
| Trigger `forum_posts_branch_guard` | `BEFORE INSERT OR UPDATE OF parent_id, reply_to_id`: cha phải là bài cấp đầu; bài được trả lời phải là chính cha hoặc là con của cha đó. Chặn cấp thứ ba ở tầng DB (US-TH-01 AC9) |

Dùng trigger vì `CHECK` không đọc được hàng khác. Phương án khoá ngoại với cột sinh cần thêm hai cột chỉ để giữ ràng buộc.

### 5.3 Chỉ mục

| Chỉ mục | Định nghĩa | Dùng cho |
| --- | --- | --- |
| `forum_posts_one_ai_key` (thay) | `UNIQUE (thread_id) WHERE kind='AI' AND verification_state<>'REJECTED' AND parent_id IS NULL` | câu AI đầu vẫn duy nhất mỗi câu hỏi |
| `forum_posts_one_ai_reply_key` (mới) | `UNIQUE (reply_to_id) WHERE kind='AI' AND verification_state<>'REJECTED' AND reply_to_id IS NOT NULL` | mỗi bài gọi AI có một câu AI (US-TH-05 AC3) |
| `forum_posts_root_idx` (mới) | `(thread_id, created_at, id) WHERE parent_id IS NULL` | phân trang bài cấp đầu |
| `forum_posts_branch_idx` (mới) | `(parent_id, created_at, id) WHERE parent_id IS NOT NULL` | 3 trả lời đầu và trang sau |

Hệ quả cần nhớ: **câu AI đầu = câu AI có `parent_id IS NULL`**; không cần cột phân loại riêng. Hai chỉ mục phân trang bắt đầu bằng `thread_id` / `parent_id`, không phải `course_id`, theo tiền lệ `forum_posts_thread_idx`: câu hỏi đã thuộc đúng một lớp.

### 5.4 `forum_threads`: câu hay nhất

| Cột mới | Kiểu | Nghĩa |
| --- | --- | --- |
| `best_post_id` | `uuid NULL` | câu đang được chọn |
| `best_by` | `uuid NULL` → `users` | người chọn |
| `best_at` | `timestamptz NULL` | lúc chọn |
| `ai_quota_day` | `date NULL` | như 5.2, cho câu AI đầu |

- Khoá ngoại `(course_id, id, best_post_id)` → `forum_posts (course_id, thread_id, id)`: câu được chọn luôn thuộc đúng câu hỏi.
- Ba cột `best_*` cùng rỗng hoặc cùng có giá trị.
- Chọn, bỏ chọn, tự bỏ chọn đều tăng `forum_threads.version`.
- `forum_threads_skip_chk` nhận thêm `QUOTA` và `OUT_OF_SCOPE`. PR #34 đang mượn `LLM_UNAVAILABLE` cho trường hợp hết lượt để khỏi phải có migration; sprint này đã có migration nên ghi đúng lý do, Staff không còn thấy «AI đang gián đoạn» khi thật ra sinh viên hết lượt.

### 5.5 Lý do AI không trả lời một bài `@AI`

| `ask_skip_reason` | Khi nào | Sinh viên thấy | `Thử lại` | Hoàn lượt |
| --- | --- | --- | --- | --- |
| `QUOTA` | hết 5 lượt của người tag, hoặc không đọc được hạn mức | «Hết lượt AI hôm nay» | không | không giữ |
| `THREAD_CAP` | câu hỏi đủ 10 câu AI trong ngày | «Hết lượt AI hôm nay» | không | không giữ |
| `OUT_OF_SCOPE` | cổng D2 chắc chắn ngoài phạm vi, luật nhờ làm hộ, hoặc model trả mã ngoài phạm vi | «Không có trong tài liệu» | không | không |
| `NO_CONTEXT`, `LOW_SCORE` | tài liệu không có, hoặc dưới sàn | «Không có trong tài liệu» | không | không |
| `LLM_UNAVAILABLE` | nhà cung cấp lỗi sau lần thử cuối | «AI chưa trả lời được» | có | có |
| `SYSTEM_CAP` | hết trần hệ thống | «AI chưa trả lời được» | có | có |

Không đọc được hạn mức (Redis lỗi) ghi `LLM_UNAVAILABLE`, không ghi `QUOTA`, để người dùng thử lại được.

### 5.6 `forum_mentions`

| Cột | Kiểu | Nghĩa |
| --- | --- | --- |
| `id` | `uuid` PK, `uuidv7()` | |
| `course_id`, `thread_id` | `uuid NOT NULL` | FK `(course_id, thread_id)` → `forum_threads` `ON DELETE CASCADE` |
| `post_id` | `uuid NULL` | `NULL` = tag trong nội dung câu hỏi; FK `(course_id, thread_id, post_id)` → `forum_posts` `ON DELETE CASCADE` |
| `user_id` | `uuid NOT NULL` | FK `(course_id, user_id)` → `enrollments`: DB từ chối người của lớp khác |
| `slot` | `smallint NULL` | vị trí 1–5 trong nội dung; `NULL` khi đã bỏ tag |
| `created_at`, `removed_at` | `timestamptz` | `(slot IS NULL) = (removed_at IS NOT NULL)` |

- `UNIQUE NULLS NOT DISTINCT (thread_id, post_id, user_id)`: một người một hàng cho mỗi bài. Bỏ tag chỉ đặt `removed_at`, không xoá hàng, nhờ vậy thêm lại không báo lần hai (US-TH-04 AC15).
- `UNIQUE NULLS NOT DISTINCT (thread_id, post_id, slot) WHERE removed_at IS NULL`. `CHECK (slot BETWEEN 1 AND 5)` giữ trần 5 người ở tầng DB.
- Chỉ mục `(course_id, user_id)` cho việc xoá dữ liệu một người ở phase PR.
- Không cột nào chứa họ tên, MSSV, hay mã `enrollments.id`.

### 5.7 Cách lưu tag trong nội dung

Nội dung lưu dấu giữ chỗ: `@{1}` … `@{5}` cho người, `@{ai}` cho AI. Ví dụ: `@{1} xem giúp mình, @{ai} cho ví dụ đi`.

Vì sao không đặt mã thành viên vào nội dung: 0,35 % mã UUIDv7 bị tường lửa nhận nhầm là CCCD (L-7). Số thứ tự thì không trùng mẫu nào.

Một nội dung có **bốn cách đọc**, do một hàm duy nhất tạo ra:

| Cách đọc | Thay `@{n}` bằng | Thay `@{ai}` bằng | Dùng ở |
| --- | --- | --- | --- |
| Hiển thị | họ tên hiện tại kèm hậu tố | «AI» | giao diện (máy khách dựng từ `mentions`), đoạn xem trước, hàng chờ kiểm duyệt |
| Nhận diện thông tin cá nhân | giữ nguyên dấu | giữ nguyên dấu | `Detect` và bản «[đã ẩn]», để vị trí không lệch |
| Dò câu riêng tư bằng luật | «mình» | bỏ | `IsPersonalPattern` (US-TH-04 AC12) |
| Trung tính | «bạn học» | bỏ | cổng `THREADS_PRECHECK`, cổng D2, nhúng, lời nhắc AI, dò khủng hoảng, kho tri thức, báo cáo lớp |

Đổi so với lời nhắc trong L-6 («một bạn trong lớp»): dùng chung một từ «bạn học» cho mọi chỗ gửi ra ngoài.

Mọi nơi đang đọc `body` phải qua hàm này, nếu không sẽ lộ dấu `@{1}` ra màn hình: danh sách (đoạn xem trước đang cắt 160 ký tự bằng SQL, phải cắt **sau** khi thay), hàng chờ kiểm duyệt, `ThreadKnowledgeSource`, `InsightThreadQuestions`, `ThreadAnswerLoad`. Cần test kiến trúc quét các truy vấn này, cùng kiểu `TestForumQueriesFilterHidden`.

### 5.8 Hậu tố trùng tên

Không lưu cột. Một truy vấn cho mỗi phản hồi: lấy các thành viên `ACTIVE` và `REMOVED` của lớp có họ tên trùng nhau (so sau khi bỏ khoảng trắng thừa và không phân biệt hoa thường, **có** phân biệt dấu), xếp theo `enrollments.created_at, id`, đánh A, B, C…. Lớp không trùng tên thì truy vấn trả rỗng.

`PENDING` không được tính: người lạ xin vào lớp với tên trùng không được làm đổi tên người khác. Giới hạn đã biết: người xin vào sớm nhưng được duyệt muộn có thể đẩy hậu tố của người đã có. Hiếm và không gây sai dữ liệu, vì tag lưu theo người.

### 5.9 Kho tri thức: sửa giả định một câu AI

Không đổi bảng. `knowledge_items` vốn đã khoá theo `(source_type, source_id = post_id)`. Phải đổi truy vấn nguồn:

| Hiện tại | Đổi thành |
| --- | --- |
| `ThreadKnowledgeSource` trả **một** câu AI mới nhất của câu hỏi | trả **mọi** câu AI của câu hỏi, kể cả đã loại, ẩn, xoá, kèm cờ còn dùng được |
| `syncKnowledge` nạp hoặc gỡ một mục | duyệt từng câu: đủ điều kiện thì nạp, không thì gỡ |
| Phần «Câu hỏi» luôn là tiêu đề + nội dung câu hỏi | câu AI đầu giữ như cũ; câu trong nhánh là tiêu đề + bài đã tag, bản «trung tính». Bài đã tag bị xoá hoặc ẩn thì chỉ còn tiêu đề |

Nạp chỉ chạy khi nội dung thật sự đổi, để ẩn một bình luận không làm nhúng lại mọi câu đã xác nhận của câu hỏi đó.

### 5.10 Đếm và số liệu cũ

- `reply_count` = số bài chưa xoá, chưa ẩn, không phải câu AI đã loại, tính cả trong nhánh. Giảm khi xoá, ẩn, loại; tăng lại khi bỏ ẩn (sửa B-3). Migration tính lại một lần cho dữ liệu cũ.
- Bài trong nhánh được tính là hoạt động của sinh viên ở hồ sơ 360 như bình luận hiện nay (`CrmRiskActivity`), không đổi truy vấn.

### 5.11 Redis

| Khoá | Nghĩa | TTL |
| --- | --- | --- |
| `ep:quota:thread_ai:{yyyymmdd}:{user}` (PR #34) | lượt AI của một người, gộp câu hỏi mới và `@AI` | 36 giờ |
| `ep:quota:thread_ask:{yyyymmdd}:{thread}` (mới) | số câu `@AI` của một câu hỏi; trần `THREAD_ASK_AI_PER_THREAD_DAILY` = 10 | 36 giờ |
| `ep:thread:ans:{id}` (đã có) | số lần thử của việc nền; với `@AI` thì `id` là bài đã tag; **xoá khi `Thử lại`** | 1 giờ |
| `ep:rl:mention:{user}:{phút}` (mới) | 30 lần tìm mỗi phút | 70 giây |

Giữ lượt theo thứ tự: người trước, câu hỏi sau. Câu hỏi hết trần thì hoàn lượt người ngay. Hoàn lượt: đặt `ai_quota_day = NULL` trong cùng giao dịch ghi `SKIPPED`, sau đó mới trừ ở Redis. Cách này hoàn **nhiều nhất một lần**; worker chết đúng giữa hai bước thì người dùng mất một lượt, chấp nhận được.

### 5.12 Việc nền và sự kiện

| Tên | Payload | Ghi chú |
| --- | --- | --- |
| việc `thread.ask_ai` (mới) | `{post_id, course_id}` | cùng hàng `ep:ingest` và cách đăng ký như `thread.answer`. Đọc lại bài lúc chạy: đã xoá hoặc ẩn thì dừng và hoàn lượt. Hết trần hệ thống thì kết thúc `SYSTEM_CAP`, **không** hoãn sang hôm sau như việc nền khác của PR C, vì câu trả lời tới trễ một ngày không còn ích |
| `thread.ai_answered` (đã có) | thêm `post_id` | đếm lại số câu chờ duyệt |
| `thread.post_decided` (đã có) | không đổi | |
| `thread.best_changed` (mới) | `{thread_id, course_id, post_id}` | làm mới «Hôm nay»; không gửi thông báo, vì thông báo ghi trong giao dịch |

### 5.13 Thông báo (loại và khoá khử trùng)

| Loại | Người nhận | Khoá |
| --- | --- | --- |
| `THREAD_MENTIONED` (mới) | người được tag | lúc đăng: `thread_post:{post}`; lúc sửa: `mention:{post}` |
| `THREAD_COMMENT_REPLIED` (mới) | người được trả lời | `thread_post:{post}` |
| `THREAD_REPLY` (đã có) | chủ câu hỏi | đổi `reply:{post}` → `thread_post:{post}` |
| `THREAD_ASK_ANSWERED` (mới) | người đã tag `@AI` | `ask:{post AI}` |
| `THREAD_BEST` (mới) | tác giả câu được chọn | `best:{post}` |

Ba loại đầu dùng **chung một khoá** cho mỗi bài, nên chỉ mục duy nhất `(user_id, dedupe_key)` sẵn có bảo đảm một sự kiện một thông báo, kể cả khi mã tính sai. Tag trong nội dung câu hỏi dùng `thread_new:{thread}` và `mention:{thread}`.

### 5.14 Đường lùi

| Cách lùi | Khi nào |
| --- | --- |
| Lùi ảnh gateway, worker; **giữ** migration | Cách chính. Mã cũ chạy được trên lược đồ mới: bài trong nhánh hiện thành danh sách phẳng, dấu `@{1}` hiện nguyên văn |
| `goose down` | Chỉ khi chưa có bài trong nhánh, tag hay câu hay nhất. Có dữ liệu thì `Down` dừng với lỗi rõ ràng, không xoá âm thầm |

Trước khi áp trên máy chủ thật: sao lưu, chạy `up` → `down` → `up` trên bản sao, đo thời gian khoá bảng.

## 6. API

Tiền tố `/api/v1/courses/{id}`. Guard `Member` = STUDENT, TA, TEACHER đang `ACTIVE`; `Staff` = TA, TEACHER. ADMIN `403` ở mọi dòng. Lỗi chung không nhắc lại: `401`, `403` (guard), `409 COURSE_ARCHIVED` cho mọi đường ghi.

### 6.1 Danh sách đường

| # | Đường | Quyền | Trả | Lỗi riêng |
| --- | --- | --- | --- | --- |
| 1 | `POST /threads/{tid}/posts` (đổi) | `Member` | `201` `ThreadPost` | `404`; `409 REPLY_TARGET_GONE`, `EXAM_IN_PROGRESS`; `422 PII_DETECTED`, `CRISIS_SUPPORT`, `MENTION_INVALID`; `429 RATE_LIMITED`; `503` |
| 2 | `GET /threads/{tid}` (đổi) | `Member` | `200` `ThreadView` theo nhánh | `404`; `422 INVALID_CURSOR` |
| 3 | `GET /posts/{pid}/replies?cursor=&limit=` (mới) | `Member` | `200 {items, next_cursor}` | `404` khi `pid` không phải bài cấp đầu hoặc không thấy được |
| 4 | `PUT /threads/{tid}/best-answer` (mới) | `Staff` | `200 {best_answer, version}` | `404`; `409 VERSION_CONFLICT`, `POST_STATE_CONFLICT` |
| 5 | `DELETE /threads/{tid}/best-answer?version=` (mới) | `Staff` | `204` | `404`; `409 VERSION_CONFLICT` |
| 6 | `POST /threads/mentionable` (mới) | `Member` | `200 {items, ai}` | `404`; `422`; `429 RATE_LIMITED` |
| 7 | `POST /posts/{pid}/ask-ai/retry` (mới) | `Member`, chỉ người đã tag | `202` `ThreadPost` | `403`; `404`; `409 POST_STATE_CONFLICT`, `EXAM_IN_PROGRESS`; `429 DAILY_LIMIT_REACHED`, `RATE_LIMITED` |
| 8 | `POST /threads`, `PUT /threads/{tid}`, `PUT /posts/{pid}` (đổi) | như hiện nay | như hiện nay | thêm `422 MENTION_INVALID`; hai đường `PUT` thêm `409 EXAM_IN_PROGRESS`, `EDIT_LOCKED_BEST` |
| 9 | `GET /threads` (đổi) | `Member` | thêm trường, 6.6 | |

Đường 1 và 8 (`POST`) bắt buộc `Idempotency-Key` như hiện nay. Đường 4, 5, 7 an toàn khi gửi lại nên không cần khoá.

### 6.2 Đăng bài (đường 1)

```json
{ "body": "@{1} xem giúp mình, @{ai} cho ví dụ đi",
  "reply_to_id": "…",
  "mentions": [ { "slot": 1, "member_id": "…" } ],
  "redact": false }
```

- `reply_to_id` bỏ trống = bình luận cấp đầu. Máy khách **không** gửi đầu nhánh; máy chủ tự suy ra.
- `member_id` là `enrollments.id`, lấy từ đường 6. Không nhận `user_id`.
- Gọi AI hay không chỉ do dấu `@{ai}` trong nội dung quyết định.

Thứ tự xử lý:

| Bước | Việc | Dừng với |
| --- | --- | --- |
| 1 | Câu hỏi thấy được; lớp chưa lưu trữ | `404`, `409` |
| 2 | Độ dài 1–8.000 ký tự, tính cả dấu `@{n}` | `422` |
| 3 | Khủng hoảng | `422 CRISIS_SUPPORT` |
| 4 | Khoá giờ thi | `409 EXAM_IN_PROGRESS` |
| 5 | Giới hạn phút | `429` |
| 6 | Tag: mỗi dấu có đúng một mục và ngược lại; `slot` 1–5; người `ACTIVE` của lớp | `422 MENTION_INVALID` |
| 7 | Tường lửa: luật, rồi cổng `THREADS_PRECHECK` | `422 PII_DETECTED` |
| 8 | Giữ lượt AI nếu có `@{ai}` | không dừng; hết lượt thì ghi `SKIPPED` |
| 9 | Một giao dịch: khoá bài đích và đầu nhánh, lưu bài, tag, thông báo, việc nền, outbox | `409 REPLY_TARGET_GONE` |
| 10 | Giao dịch hỏng thì hoàn lượt | |

Khủng hoảng đứng **trước** khoá giờ thi để người cần giúp luôn nhận được lời hỗ trợ, cùng thứ tự với chat riêng. Đường đăng câu hỏi hiện làm ngược lại (khoá thi trước); đề nghị đổi cho thống nhất (mục 10).

`REPLY_TARGET_GONE` khi bài đích đã xoá, đang ẩn, hoặc là câu AI đã loại. Bài đích chưa từng thuộc câu hỏi này thì `404`.

### 6.3 Đọc câu hỏi (đường 2, 3)

`GET /threads/{tid}?cursor=&limit=&focus=`: `limit` là số bài **cấp đầu**, mặc định 30, tối đa 100.

```json
{ "thread": { "…": "như hiện nay", "best_post_id": "…" },
  "best_answer": { "…ThreadPost": "", "root_id": "…" },
  "posts": [ { "…ThreadPost": "",
               "replies": [ "…tối đa 3 ThreadPost" ],
               "reply_total": 8, "replies_cursor": "…", "pending_rest": 1 } ],
  "focus": { "root_id": "…", "branch": { "…": "" } },
  "next_cursor": "…" }
```

| Trường | Luật |
| --- | --- |
| `posts` | chỉ còn bài cấp đầu, theo thời gian tăng dần. **Đổi hợp đồng**: trước đây là danh sách phẳng. Giao diện và API lên cùng lượt |
| `replies_cursor` | truyền cho đường 3; `null` khi đã hết |
| `pending_rest` | chỉ Staff: số câu AI chờ duyệt nằm ngoài 3 trả lời đầu |
| `focus` | có khi gửi `focus={post_id}` (mở từ thông báo): trả nhánh chứa bài đó, gồm mọi trả lời tới bài đó, tối đa 100. Bài không còn thấy được → `null`, vẫn `200` |
| `best_answer` | `null` khi chưa chọn; vẫn xuất hiện ở vị trí gốc trong `posts` |

Số câu truy vấn cố định, không theo số nhánh: câu hỏi, bài cấp đầu, 3 trả lời đầu của mọi nhánh trong trang (cửa sổ `row_number`), tag, hậu tố trùng tên, câu hay nhất; thêm một câu nếu có `focus`.

### 6.4 `ThreadPost`: trường thêm

| Trường | Kiểu | Luật |
| --- | --- | --- |
| `root_id` | `uuid` hoặc `null` | đầu nhánh |
| `reply_to` | `{id, kind, full_name, suffix, gone}` hoặc `null` | bài đích đã mất thì `full_name` là `null`, `gone` là `true` |
| `gone` | `"DELETED"`, `"HIDDEN"` hoặc `null` | dòng giữ chỗ: `author` `null`, `body` rỗng, `citations` rỗng, không `hidden`, không `version` dùng được |
| `mentions` | `[{slot, full_name, suffix, role, is_me}]` | `member_id` chỉ có khi bài là của người đọc, để sửa lại được |
| `ask` | `{state, notice, can_retry}` hoặc `null` | `PENDING`, `ANSWERED`: mọi người thấy. `SKIPPED`: chỉ người đã tag và Staff, người khác nhận `null`. `notice` là `OUT_OF_TURNS`, `NOT_FOUND`, `UNAVAILABLE`. Staff có thêm `skip_reason` |
| `is_best` | `bool` | |
| `author.suffix` | `"A"`, `"B"`… hoặc `null` | |

Khi nào có dòng giữ chỗ: bài cấp đầu đã xoá, đang ẩn với người đọc, hoặc là câu AI đã loại, **và** nhánh còn ít nhất một trả lời người đọc thấy được. Không còn thì bài biến mất khỏi `posts`. Câu AI đã loại trả `gone: "HIDDEN"` cho sinh viên. Trả lời trong nhánh không bao giờ để lại dòng giữ chỗ.

### 6.5 Câu hay nhất (đường 4, 5)

`PUT {post_id, post_version, version}`: `version` là của câu hỏi, `post_version` là của bài mà Staff **đang nhìn thấy**, để không chọn nhầm nội dung vừa bị tác giả sửa.

| Tình huống | Kết quả |
| --- | --- |
| Bài của người, hoặc câu AI đã xác nhận / đã sửa | chọn; báo tác giả nếu là người khác |
| Câu AI `PENDING` | gọi đúng phần lõi của `Decide(Verify)` trong cùng giao dịch, rồi chọn |
| Chọn lại câu đang được chọn | `200`, không đổi gì, không cần khớp `version` |
| `version` hoặc `post_version` cũ | `409 VERSION_CONFLICT` kèm `{current_version, best_post_id}` |
| Bài xoá, ẩn, hoặc câu AI đã loại | `409 POST_STATE_CONFLICT` |
| `DELETE` khi không có câu nào | `204` |

`Decide` hiện tự mở và đóng giao dịch nên phải tách phần lõi nhận giao dịch từ ngoài. Tự bỏ chọn nằm trong cùng giao dịch của xoá, ẩn, tự ẩn, loại.

### 6.6 Gợi ý tag (đường 6), thử lại (đường 7), danh sách (đường 9)

**Đường 6.** `{q, thread_id?}` trong thân, không trên URL (L-8). `q` tối đa 60 ký tự; dưới 2 ký tự thì chỉ trả người có mặt trong câu hỏi và Staff.

```json
{ "items": [ { "member_id": "…", "full_name": "…", "suffix": null, "role": "STUDENT", "in_thread": true } ],
  "ai": true }
```

- Tối đa 8 mục; xếp: có mặt trong câu hỏi → Staff → còn lại theo tên. Không có chính mình.
- `ai: false` khi `@AI` chưa bật; giao diện khi đó không gợi ý `@AI`.
- Tìm trên mọi thành viên `ACTIVE` của lớp, với mọi vai (Q-TH-7, chủ dự án chốt).

**Đường 7.** Chỉ chạy khi `ask_state = SKIPPED` và lý do cho thử lại. Đang `PENDING` thì trả `202` như đã nhận, để bấm đúp không lỗi. Giữ một lượt mới; hết lượt thì `429`, trạng thái bài không đổi. Trừ giới hạn phút như một bình luận.

**Đường 9.** Mỗi hàng thêm `has_best_answer` và, chỉ cho Staff, `ai_pending_count`.

| Trường hoặc lọc | Đổi thành |
| --- | --- |
| `answer_state` | theo **câu AI đầu**, không theo câu AI mới nhất |
| `state=pending` | có bất kỳ câu AI nào chờ duyệt (giữ) |
| `state=verified` | câu AI đầu đã xác nhận, hoặc đã có câu hay nhất |
| `state=none` | không có câu AI đầu còn hiệu lực **và** chưa có câu hay nhất |

### 6.7 Mã lỗi mới

| Mã | HTTP | Câu hiện |
| --- | --- | --- |
| `REPLY_TARGET_GONE` | 409 | «Bình luận này không còn nữa.» |
| `MENTION_INVALID` | 422 | «Không tag được người này.» |
| `EDIT_LOCKED_BEST` | 409 | «Câu trả lời đang được chọn nên không sửa được.» |

Dùng lại: `EXAM_IN_PROGRESS`, `VERSION_CONFLICT`, `POST_STATE_CONFLICT`, `EDIT_LOCKED_VERIFIED`, `PII_DETECTED`, `CRISIS_SUPPORT`, `RATE_LIMITED`, `DAILY_LIMIT_REACHED`.

Câu hỏi gốc đã có câu hay nhất: `PUT /threads/{tid}` trả `EDIT_LOCKED_BEST` với câu «Câu hỏi đã có câu trả lời được chọn nên không sửa được.»

### 6.8 Biến cấu hình mới

| Biến | Mặc định | Nghĩa |
| --- | --- | --- |
| `THREAD_ASK_AI_ENABLED` | `false` | công tắc `@AI` (Q-TH-12). Tắt: dấu `@{ai}` bị từ chối `422 MENTION_INVALID` |
| `THREAD_ASK_AI_PER_THREAD_DAILY` | `10` | trần câu `@AI` mỗi câu hỏi mỗi ngày; `0` = không trần |

Trần 5 người, 3 trả lời đầu, 8 gợi ý, 30 lần tìm mỗi phút là hằng trong mã, không thành biến.

## 10. Ghi trước cho lượt sau

| # | Điểm cần PM hoặc thẩm định quyết |
| --- | --- |
| T-1 | `Cascade` hiện nhận **một** chính sách và trả **một** kết luận. Cổng D2 hỏi ba câu trong một lời gọi nên hợp đồng `internal/llm` phải đổi; việc này thuộc D2, Threads chỉ dùng |
| T-2 | `Decide` ép mọi lời gọi ngoài `BATCH` về làn `INTERACTIVE`. `@AI` chạy ở worker nên sẽ tranh làn với chat riêng: cho phép `NEAR_REALTIME`, hoặc chấp nhận vì lời gọi ngắn |
| T-3 | Đổi thứ tự «khủng hoảng trước khoá giờ thi» cho đường đăng câu hỏi (6.2): sửa SRS `FEAT-private-chat-pii` 4.9.3 và US-P3-06 AC20 |
| T-4 | Câu AI đầu có đi qua cổng D2 không? Đề nghị **có**, cùng luật với `@AI`, để một câu xin lời giải không được giải trọn chỉ vì đăng thành câu hỏi mới |
| T-5 | `ALTER` hai bảng `forum_*`: ngoại lệ có chủ ý, ghi vào `ARCHITECTURE.md` mục 4 |
