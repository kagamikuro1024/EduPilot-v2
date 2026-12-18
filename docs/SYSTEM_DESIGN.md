# EduPilot v2 — Thiết kế hệ thống

Viết theo bốn bước của system-design-primer: (1) ca sử dụng, ràng buộc, giả định + ước lượng; (2) thiết kế tổng thể; (3) đào sâu thành phần lõi; (4) tìm nút cổ chai và mở rộng.
Nguyên tắc xuyên suốt của tài liệu đó cũng là của tài liệu này: **mọi thứ đều là đánh đổi** — không thêm thành phần nào nếu không chỉ ra được nút cổ chai nó giải quyết.

## 1. Ràng buộc và giả định

### 1.1. Ba tầng tải

| Tầng | Quy mô | Vai trò trong đồ án |
| --- | --- | --- |
| T0 Demo | 1 lớp, 30 SV, 1 GV | Seed, demo bảo vệ |
| **T1 Mục tiêu thiết kế** | 1 học phần đại cương: 1.000 SV, 20 lớp, 5 TA, 3.000 câu hỏi/tuần (đúng bài toán gốc của Project III) | **Phải chạy được mà KHÔNG đổi kiến trúc; chứng minh bằng test tải ở P10** |
| T2 Lộ trình | Toàn trường: 10.000 SV, 50 học phần | Chỉ viết lộ trình mở rộng, không xây |

### 1.2. Ước lượng T1 (tính tay, làm tròn)

| Đại lượng | Cách tính | Kết quả |
| --- | --- | --- |
| Người dùng đồng thời lúc cao điểm (đêm trước hạn/thi) | 30% × 1.000 | 300 |
| Kết nối SSE thông báo mở cùng lúc | = người dùng đồng thời | 300 |
| Câu hỏi chat lúc cao điểm | 20% lượng tuần dồn vào 2 giờ = 600 câu / 2 h; đỉnh gấp 10 lần trung bình | ≈ 0,08 → 1 QPS |
| **Luồng LLM đồng thời** | 1 QPS × 10 s mỗi câu (định luật Little) | **≈ 10, đỉnh 50** |
| Token chat mỗi tuần | 3.000 × (3.000 vào + 500 ra) | ≈ 10,5 triệu |
| Heartbeat thời gian học | 300 / 30 s | 10 req/s |
| Bài nộp đợt hạn chót | 1.000 bài trong 1 ngày × 2 lượt chấm × ≈ 20 s | 40.000 giây-LLM → 5 worker ≈ 2,2 giờ |
| Token chấm một đợt | 1.000 × 2 × 6.000 | ≈ 12 triệu |
| File bài nộp mỗi kỳ | 1.000 × 4 bài × 2 MB | ≈ 8 GB |
| Vector | 100 tài liệu × 200 chunk × 1536 × 4 byte | ≈ 120 MB (T2: ≈ 6 GB) |
| Dòng `chat_messages` mỗi kỳ | 3.000 × 2 × 15 tuần | ≈ 90.000 |
| Dòng `study_time_daily` mỗi kỳ | 1.000 × 5 khu vực × 105 ngày | ≈ 525.000 |
| Tỷ lệ đọc : ghi | Dashboard, lịch, thư viện, sổ điểm đọc nhiều; ghi chủ yếu là chat và heartbeat | ≈ 20 : 1 |

### 1.3. Kết luận từ con số

Lưu lượng HTTP và dữ liệu đều **nhỏ** đối với một gateway Go và một Postgres. Hệ thống này không chết vì QPS. Nó chết vì năm thứ sau, và toàn bộ thiết kế xoay quanh chúng:

1. **LLM chậm, có hạn mức, tốn tiền** — tài nguyên khan hiếm duy nhất. Chấm 1.000 bài có thể ăn hết hạn mức và làm chat của sinh viên treo đúng đêm trước hạn.
2. **Kết nối sống lâu** (SSE, stream token từ provider) — mỗi luồng giữ tài nguyên 10 s trở lên ở tiến trình Go và ở kết nối DB.
3. **Trạng thái nằm trong tiến trình hoặc trên đĩa cục bộ** — hiện file upload nằm ở volume `shared_uploads`; chừng nào còn thế thì không nhân bản gateway được.
4. **Truy vấn không giới hạn** — danh sách không phân trang, N+1, thiếu index theo `(course_id, …)` — nhanh với 30 SV, sập với 1.000.
5. **Việc nặng chạy trong request** — trích tài liệu, chấm bài, tạo báo cáo, gửi mail.

## 2. Thiết kế tổng thể

```mermaid
flowchart TD
  U[Trình duyệt] --> RP[Reverse proxy Caddy<br/>TLS, nén, giới hạn kết nối]
  RP --> FE[Next.js]
  RP --> GW[Go gateway ×N<br/>KHÔNG trạng thái]
  GW --> PGB[PgBouncer] --> PG[(Postgres + pgvector)]
  GW --> RD[(Redis: cache, Streams,<br/>pub/sub, rate limit, idempotency)]
  GW --> OS[(Object storage<br/>MinIO / S3)]
  GW -->|trong cùng tiến trình| AI[internal/agent + internal/rag + internal/privacy]
  AI --> SCH[internal/llm/scheduler<br/>làn ưu tiên + hạn mức + cầu dao] --> LLM[internal/llm<br/>openai-go] --> EXT[Nhà cung cấp LLM]
  AI --> PG
  AI --> OS
  RD --> WK[Go worker ×K] --> SCH
  WK --> DOC[docling-serve<br/>trích PDF/DOCX]
  WK --> MAIL[SMTP / IMAP]
```

Quyết định kiến trúc (và cái bị từ chối):

| Chọn | Không chọn | Vì sao |
| --- | --- | --- |
| Modular monolith Go (1 gateway + 1 worker, chia gói theo module) | Microservices theo module | Một người làm; ranh giới gói đủ để tách sau. Microservices thêm vận hành mà không gỡ nút cổ chai nào ở T1 |
| Postgres duy nhất cho dữ liệu nghiệp vụ, ACID | NoSQL | Dữ liệu quan hệ, cần transaction (điểm, điểm danh), cần join; T2 mới ≈ vài chục GB |
| pgvector trong cùng Postgres | Vector DB riêng | 120 MB–6 GB vector; lọc theo `course_id` + `audience` ngay trong SQL là yêu cầu bảo mật |
| Redis Streams làm hàng đợi | RabbitMQ / Kafka | Đã có Redis; consumer group + ack + pending đủ cho at-least-once; thêm broker là thêm một thứ để hỏng |
| SSE | WebSocket | Chỉ cần server → client; SSE đi qua proxy dễ, tự kết nối lại, có `Last-Event-ID` |
| Object storage (MinIO khi tự host, S3 khi lên mây) | Volume dùng chung | Điều kiện tiên quyết để gateway không trạng thái |
| Reverse proxy ngay từ đầu | Phơi thẳng gateway | TLS, nén, giới hạn kết nối, và là chỗ cắm cân bằng tải khi nhân bản — đúng ý primer: reverse proxy có ích cả khi chỉ có một máy chủ |

## 3. Thành phần lõi

### 3.1. LLM Scheduler — bảo vệ tài nguyên khan hiếm nhất (`internal/llm/scheduler`)

- **Ba làn ưu tiên:** `INTERACTIVE` (chat, giải thích đáp án) > `NEAR_REALTIME` (phân loại kênh, trích công thức, gợi ý rubric) > `BATCH` (chấm bài, sinh câu hỏi, báo cáo). Làn BATCH chỉ được dùng tối đa 50% hạn mức khi có việc INTERACTIVE đang chờ.
- **Hạn mức theo provider:** token bucket cho RPM và TPM, đọc từ `llm_models`; semaphore số luồng đồng thời. Trạng thái bucket nằm ở Redis để nhiều bản gateway và worker dùng chung.
- **Back pressure:** hàng chờ INTERACTIVE có giới hạn độ dài. Đầy thì trả lỗi "đang quá tải" kèm thời gian chờ ước tính, KHÔNG xếp hàng vô hạn. UI hiện thông báo chờ và nút thử lại/nhờ giảng viên.
- **Cầu dao (circuit breaker):** lỗi liên tiếp hoặc 429 → mở cầu dao provider đó 30 s, chuyển sang fallback (M12). Thử lại có backoff luỹ thừa + jitter.
- **Thời hạn (deadline):** mọi lời gọi mang deadline từ `context.Context` của request gốc, đi thẳng xuống `internal/llm` — không còn hop mạng nội bộ nào ở giữa. Người dùng đóng tab thì huỷ luồng LLM, không đốt token vô ích.
- **Suy giảm có kiểm soát:** mọi provider đều chết → chat trả lời trích xuất từ chunk đã truy xuất kèm nhãn "AI tạm thời không khả dụng", và mời escalate.
- **Giảm cầu:** cache câu trả lời cuối theo lớp cho câu hỏi học thuật; không cache câu hỏi cá nhân; dedupe các yêu cầu giống hệt đang bay.
- **Decision model (D60):**
  - `Decide` đi qua Scheduler, dùng token bucket và trần lượt riêng của Jev; không tính vào trần sinh chữ.
  - Làn: `INTERACTIVE` cho Chat và tường lửa Threads khi gửi bài, `NEAR_REALTIME` cho cổng phạm vi của worker Threads, `BATCH` cho cờ chèn lệnh.
  - `Cascade` trả nguyên nhân theo [SRS đợt 0 §2.1–2.3](specs/FEAT-thread-discussion/SRS-DOT-0.md#21-cascade-trả-nguyên-nhân):
    - Chat và cổng phạm vi Threads: tắt hoặc không dùng được kết quả thì về luật và sàn cũ;
    - Tường lửa Threads: hết lượt thì chỉ dùng luật. Phân vân hoặc lỗi thì hỏi `Structured` qua 9router nếu còn trần hệ thống. Nếu `Structured` cũng lỗi: `503 POST_CHECK_UNAVAILABLE`, không lưu, giữ nháp, không hiện hộp thoại hai lối; cảnh báo `DECISION_FAIL_CLOSED`. Cảnh báo trần riêng ở 80% và khi hết;
    - Cờ chèn lệnh: lỗi thì bỏ qua lớp decision, giữ hành vi chấm.
  - Bật / tắt: `decision_gates` (toàn hệ thống) ∧ `course_decision_gates` (theo lớp), mặc định tắt. Đọc từ ảnh chụp trong bộ nhớ, không truy DB trên đường nóng. Cổng tắt thì luồng đúng như trước D60.
- **Lưu ý chấm (D62, sprint 10.6):**
  - `grading.reflect` = **một** `Structured` làn `BATCH`, task `GRADING`, chỉ khi giảng viên bấm; trần 3 lần / giờ / bài tập (`REFLECT_MAX_PER_HOUR`).
  - Đầu vào ≤ 60 ca (≈ 3–6 nghìn token vào), không có văn bản bài.
  - `regrade-stale` dùng lại hàng đợi `grading.jobs`, cùng làn và cùng trần như "Chấm tất cả": ≤ 200 bài × 2 lượt mỗi lần bấm (`REGRADE_MAX_BATCH`).
  - Khối lưu ý thêm ≈ 170–350 token vào mỗi lượt chấm (+3–6 %, PoC research §5.1); `v0` = prompt cũ từng byte.
  - Không lời gọi nào của tính năng này vào làn `INTERACTIVE`. M4 (gợi ý câu tương tự lúc soạn) chỉ có ≤ 1 lần **nhúng**, dùng lại cache `ep:emb` của precheck tường lửa; M6 có 0 lời gọi thêm.

**Đường nóng hỏi–đáp theo D47 (sửa theo D60, 2026-11-14).** Luật tốc độ chốt ở `DECISIONS.md` D47 ràng buộc phần này và `internal/rag`/`internal/agent`. Thứ tự xử lý một tin nhắn:
1. Phát `received` (≤ 300 ms, trước mọi bước phân loại; `chat/gen.go`).
2. Luật khủng hoảng (regex, **0 lời gọi model**, P-11-11).
3. Phân loại một lần: luật + embedding, **song song** với tối đa một lời gọi `Decide` (choice ý định). Nếu `confidence ≥ 0,95` dùng nhãn của decision; dưới ngưỡng hoặc lỗi dùng **luật**, không gọi LLM. Kết quả mang xuống dưới.
4. Tìm bằng câu gốc, dùng lại lần nhúng ở bước 3. **D47(1), 18/12/2026:** chỉ bật `RAG_QUERY_REWRITE` sau khi [#210](https://github.com/kagamikuro1024/EduPilot-v2/pull/210) được duyệt và triển khai. Khi bật, có thể gọi `Structured` một lần song song với tìm gốc để viết lại câu hỏi đã che danh tính. Mỗi bản Việt/Anh hợp lệ, không trùng chỉ nhúng và tìm thêm một lần, cùng bộ lọc quyền. Viết lại và tìm thêm dùng chung hạn giờ; lỗi hoặc hết giờ thì dùng kết quả gốc. Không phân loại lại.
5. Đúng **một** suất `INTERACTIVE` sinh câu trả lời có stream.

Khi tắt cờ: 1 lần sinh câu trả lời + ≤ 1 nhúng + ≤ 1 decision. Khi bật, tính riêng tối đa 1 lượt viết lại và 2 lượt nhúng thêm, không dùng nguyên ước lượng mục 1.2. Vẫn đo TTFT trước / sau bằng provider `decision` giả có độ trễ thật (426 / 682 ms). Không vòng lặp agent mở. Mỗi truy vấn SQL tất định: `ORDER BY` vectơ chỉ theo khoảng cách để dùng được HNSW, lọc `course_id` trong cùng truy vấn.

**Chi phí và hạn mức của decision ở T1** (D60; số PoC 2026-11-14) `[ƯỚC TÍNH]`:
- Khoảng 330 token vào / lời gọi × $0,10 / 1 triệu token ⇒ ≈ $0,000033 / tin nhắn.
- Chat T1 ≈ 1 tin / s trong 8 giờ ⇒ ≈ 29.000 lời gọi ≈ **$1 / ngày**.
- **Free Tier 200 RPM (≈ 3,3 / s) không đủ cho đỉnh 5 QPS** của kịch bản k6 (b); Tier 1 là 1.500 RPM.
- Free Tier còn dùng dữ liệu gửi vào để cải thiện sản phẩm ⇒ chỉ dùng cho dữ liệu mô phỏng đã che; môi trường thật dùng gói trả phí (`PRODUCTION_READINESS.md` §1).
- Đo / eval / demo dùng provider `decision` giả (D60 (6)).

### 3.2. Gateway không trạng thái

- Không giữ gì trong bộ nhớ tiến trình ngoài cache chỉ-đọc có TTL ngắn: phiên = JWT; rate limit, ánh xạ placeholder, idempotency, hạn mức = Redis; file = object storage.
- **Thông báo SSE qua nhiều bản:** `NotificationService` ghi DB rồi `PUBLISH notify:<user_id>`; bản gateway nào đang giữ kết nối của người đó thì đẩy xuống. Mất kết nối → client gửi `Last-Event-ID`, gateway đọc bù từ bảng `notifications`.
- **Stream chat tiếp tục được:** token đang sinh được nối vào `chat_messages.partial_content` mỗi ≈ 1 s. Tải lại trang giữa chừng vẫn thấy phần đã sinh và trạng thái cuối, không mất câu trả lời đã tốn tiền.
- Giới hạn và timeout ở mọi tầng: đọc/ghi HTTP, kích thước body, số SSE mỗi người (2), thời gian stream tối đa (120 s), pool pgx có `MaxConns` nhỏ + PgBouncer transaction mode.

### 3.3. Dữ liệu: nhất quán ở đâu, lỏng ở đâu

| Dữ liệu | Mô hình nhất quán | Cách làm |
| --- | --- | --- |
| Điểm, công thức điểm, điểm danh, điểm cộng, bài nộp, ticket | **Mạnh (CP)** | Một Postgres primary, transaction, khoá lạc quan bằng cột `version` (trả 409 khi hai giảng viên sửa cùng ô) |
| Thông báo, mail, việc chấm bài | **At-least-once + idempotent** | Transactional outbox (ghi nghiệp vụ + outbox trong cùng transaction; worker phát đi); consumer khử trùng bằng khoá |
| Analytics, at-risk, thời gian học, báo cáo lỗ hổng, usage LLM | **Nhất quán sau cùng** | Tổng hợp nền; hiển thị "cập nhật lúc …" |
| Cache câu trả lời, cache deadline | Cache-aside + **vô hiệu theo sự kiện** | Đổi hạn/tài liệu/công thức → publish sự kiện → xoá khoá liên quan. TTL chỉ là lưới an toàn |
| Heartbeat | Write-behind có chủ ý | Cộng dồn ở Redis, worker ghi DB mỗi phút. Mất vài phút số liệu khi Redis sập là chấp nhận được vì dữ liệu này chỉ để tham khảo (D17) |

Quy tắc lược đồ để T1 không gãy:

- Mọi bảng nghiệp vụ có `course_id`; index phức hợp bắt đầu bằng `course_id`. Đây là khoá phân mảnh tự nhiên nếu T2 cần partition.
- Mọi danh sách **phân trang bằng con trỏ** (`?cursor=&limit=`, tối đa 100). Cấm `OFFSET` trên bảng lớn, cấm trả danh sách không giới hạn.
- Cấm N+1: handler danh sách chỉ dùng truy vấn JOIN/batch của sqlc. Bật log truy vấn chậm > 200 ms.
- Bảng chỉ-thêm lớn (`llm_audit`, `pii_events`, `audit_log`, `chat_messages`): index theo `(course_id, created_at)`; T2 partition theo tháng.
- Vector: lọc `course_id` + `audience` trong cùng truy vấn với tìm kiếm HNSW; T2 dùng partial index theo khoá học lớn.
- File: DB chỉ lưu khoá object + metadata. Tải lên/xuống bằng **URL ký sẵn** để byte không đi qua gateway.
- Điểm số `numeric`, thời gian `timestamptz` (lưu UTC, hiển thị `Asia/Ho_Chi_Minh`).

### 3.4. Việc nền (Redis Streams)

| Stream | Nhà sản xuất | Khoá idempotent | Ghi chú |
| --- | --- | --- | --- |
| `outbox.dispatch` | Mọi service qua bảng `outbox` | `outbox.id` | Phát thông báo, mail, sự kiện vô hiệu cache |
| `grading.jobs` | Bài nộp mới, "Chấm tất cả" | `(submission_id, version)` | Làn BATCH; số worker đồng thời cấu hình được |
| `ingest.jobs` | Upload tài liệu | `documents.content_hash` | Thay cho gọi đồng bộ hiện tại |
| `mail.inbound` | Poller IMAP | `message_uid` | Một poller duy nhất nhờ khoá phân tán Redis |
| `insight.jobs`, `reindex.jobs`, `reminder.jobs`, `heartbeat.rollup` | API / cron | tự nhiên theo việc | Cron chạy ở worker giữ khoá leader |
| `ep:grading.reflect` | `POST …/guidance/reflect` (TEACHER) | `(assignment_id, max(reviewed_at), guidance_version)`, khoá Redis NX 1 giờ | Làn BATCH; một lời gọi `Structured`; ghi lưu ý `DRAFT` trong một giao dịch, không có nháp nửa vời (D62) |
| `ep:thread_ai` (Sprint 12, đợt 3) | `thread.answer`, `thread.ask_ai` | Theo hợp đồng từng việc ở [SRS Threads §5.12](specs/FEAT-thread-discussion/SRS.md#512-việc-nền-và-sự-kiện) | 2 consumer. `ep:ingest` giữ việc nạp tài liệu; worker mới vẫn xử lý `thread.answer` còn sót ở đó. Khi lùi, chuyển nguồn việc mới trước rồi mới vét hàng theo SRS §5.14. |

Mọi consumer: consumer group, ack sau khi xong, thử lại 3 lần có backoff, quá thì vào `<stream>.dead` và hiện trên `/observability`. Việc dài trả **202 + job id**; tiến độ đẩy qua SSE.

### 3.5. Quy ước API chịu được mạng xấu

- `Idempotency-Key` bắt buộc cho POST có tác dụng phụ (gửi trả lời ticket, công bố điểm, chốt điểm, nộp bài thi thử). Lưu Redis 24 h. Bấm đúp hay mạng rớt rồi gửi lại không tạo bản ghi đôi.
- `PUT` cho thao tác ghi cả lưới (điểm danh) — idempotent tự nhiên.
- `ETag` / `If-None-Match` cho dữ liệu đọc nhiều ít đổi (lịch, thư viện, công thức điểm).
- Lỗi có cấu trúc `{code, message, details, retry_after?}` để UI biết tự thử lại hay hỏi người dùng.

### 3.6. Bảo mật (mục Security của primer)

TLS ở reverse proxy; mọi đầu vào được validate; chỉ truy vấn tham số hoá (sqlc); quyền tối thiểu: gateway và worker dùng user DB riêng, user của worker chỉ có quyền trên bảng nó cần; secret mã hoá khi lưu; rate limit theo người dùng và theo IP; tải file chỉ qua URL ký sẵn ngắn hạn sau khi kiểm quyền; CORS theo danh sách; log không PII. `docling-serve` không nhận được danh tính người dùng, chỉ nhận URL ký sẵn có hạn ngắn. Mã tham gia lớp: 31^7 ≈ 2,7 × 10^10 khả năng + giới hạn 5 lần / 10 phút + lỗi đồng nhất → dò mã là bất khả thi; tạo lại mã vô hiệu mã cũ ngay; vai trò chỉ do Admin cấp, `/register` không bao giờ tạo được TEACHER.

## 4. Nút cổ chai và lộ trình mở rộng

| Giai đoạn | Hạ tầng | Gỡ nút cổ chai nào | Thay đổi code |
| --- | --- | --- | --- |
| **S1 — T0/T1 (xây trong đồ án)** | 1 VPS 4 vCPU / 8 GB, Docker Compose: Caddy, gateway ×1, worker ×1, `docling-serve` ×1, Postgres, PgBouncer, Redis, MinIO | – | – |
| S2 — T1 lúc cao điểm | Tăng `replicas` gateway/worker; Caddy cân bằng tải | Luồng đồng thời, SSE | **Không** (nhờ 3.2) |
| S3 — tiến tới T2 | Postgres managed + read replica cho analytics/insight; Redis managed; S3; CDN cho tĩnh | Đọc nặng của dashboard; đĩa | Chỉ thêm DSN chỉ-đọc cho gói analytics |
| S4 — T2 | Partition bảng chỉ-thêm theo tháng; partial index vector; tách worker chấm bài khỏi gateway chat (hai deployment cùng một binary, khác cờ); nhiều khoá API/provider | Kích thước bảng; tranh chấp LLM | Nhỏ, cục bộ |

Cái **cố ý không làm**: sharding, master-master, Kubernetes, service discovery, Kafka, đa vùng. Con số ở 1.2 không biện minh cho chúng; mỗi thứ là thêm chế độ hỏng mà một người phải vận hành.

### Tính sẵn sàng

Chuỗi nối tiếp proxy → gateway → Postgres → Redis trên một máy: mục tiêu thực tế là 99,5% trong học kỳ (≈ 50 phút ngừng mỗi tuần, đủ cho bảo trì ngoài giờ). LLM bên ngoài nằm ngoài tầm kiểm soát nên được nối **song song** (fallback provider) và có đường suy giảm. Sao lưu Postgres hằng đêm + thử khôi phục một lần trước khi bảo vệ.

## 5. Mục tiêu dịch vụ (SLO) và cách đo

| Chỉ số | Mục tiêu ở tải T1 | Đo bằng |
| --- | --- | --- |
| API đọc p95 / ghi p95 | ≤ 300 ms / ≤ 500 ms | k6 + OpenTelemetry |
| Sự kiện SSE trạng thái đầu tiên | ≤ 300 ms (D47 mục 4) | k6 kịch bản SSE |
| TTFT chat p95 | ≤ 1,5 s cache hit; ≤ 4 s RAG | k6 kịch bản SSE |
| Chuông thông báo | ≤ 5 s | Test tích hợp |
| Dashboard / hồ sơ 360 | ≤ 3 s với 1.000 SV | k6 trên dữ liệu T1 |
| Chấm 1.000 bài | ≤ 3 giờ **và** TTFT chat không xấu đi quá 20% trong lúc chấm | Kịch bản hỗn hợp |
| Không mất việc | 0 việc thất lạc khi giết worker giữa chừng | Test hỗn loạn nhỏ |
| Tỷ lệ lỗi 5xx | < 0,5% | k6 |

Bộ sinh dữ liệu `scripts/seed-t1.mjs` tạo 1.000 SV / 20 lớp / một học kỳ dữ liệu để các phép đo trên có nghĩa. Kịch bản k6 nằm ở `benchmarks/load/`. LLM dùng provider giả có độ trễ mô phỏng (phân phối 5–15 s) để test tải không tốn tiền.
Luật tốc độ D47 (`DECISIONS.md`) ràng buộc hai dòng đầu bảng này: một lần sinh câu trả lời, viết lại câu hỏi theo mục (1), truy xuất tất định bằng SQL, phân loại một lần mỗi tin nhắn, không vòng lặp agent mở, cache câu trả lời cuối theo lớp và vô hiệu khi tài liệu đổi, danh tính từ claim JWT, render token theo frame và dữ liệu đầu render ở server. Khi trượt SLO, kiểm lại các điều kiện này trước khi thêm hạ tầng.

## 6. Ánh xạ sang phase

| Hạng mục | Phase |
| --- | --- |
| Object storage + URL ký sẵn, Caddy, PgBouncer, timeout/giới hạn, log truy vấn chậm | PG |
| LLM Scheduler (làn, hạn mức, cầu dao, deadline, suy giảm) | P1 |
| Phân trang con trỏ, `Idempotency-Key`, `ETag`, khoá lạc quan — chuẩn cho MỌI API ngay từ đầu (D45) | PG |
| Hạ tầng outbox + SSE qua Redis pub/sub + `Last-Event-ID` | PG (nghiệp vụ thông báo dùng nó ở P4) |
| Stream chat tiếp tục được | P3 |
| Heartbeat write-behind | P5 |
| `ingest.jobs`, `grading.jobs` làn BATCH | P7, P8 |
| `ep:grading.reflect`, ghim `guidance_version` vào `grading.jobs`, chặn công bố lô trộn | 10.6 (D62) |
| `seed-t1`, k6, test hỗn loạn, SLO | P10 (khung k6 dựng từ PG để đo mốc) |
