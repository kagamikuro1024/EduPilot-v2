# SRS FEAT-thread-discussion Threads: trao đổi thật của lớp
Phiên bản 1.2 · 2026-12-14 · Trạng thái: **APPROVED (PM 14/12/2026). Được bắt đầu code từ 20:14 ngày 14/12/2026 (UTC+7).** Bản 1.0 thêm đợt 0 và khớp Sprint 11.5 (§7.8); 27 ý `TLR-n` giữ nguyên trừ chỗ PM quyết lại. Bản 1.1 nhận S01–S05 và S07–S16; bản 1.2 khép ba ý S11, S14, S16 theo [sổ quyết định Sprint 12](../../sprints/12/proposals.md).

Yêu cầu: `US.md` (US-TH-01…07; US-TH-08, 09 đặc tả ở `SRS-DOT-0.md`). Câu hỏi và chỗ lệch với mã: `QUESTIONS.md`. Hiện trạng: `origin/main` @ `2b3287e9` và PR #34.

Tham khảo: [Đề xuất về nguồn cho câu AI đầu và bình luận `@AI`](../../ai-review/DE-XUAT.md) chưa duyệt, không thay các yêu cầu dưới đây.

## 1. Mục đích và phạm vi

Cho lớp trao đổi thật trong một câu hỏi: trả lời theo nhánh một cấp, giảng viên chọn câu hay nhất, tag người, tag `@AI`. Feature **mở rộng** `internal/thread` đang chạy, không viết lại.

| Giữ nguyên, chỉ tham chiếu | Nguồn |
| --- | --- |
| Tường lửa, khủng hoảng, ẩn rồi đăng, chuyển sang chat riêng | `FEAT-private-chat-pii` SRS 4.9 |
| Cổng riêng tư `THREADS_PRECHECK`: đường đi, ngưỡng, dự phòng | `FEAT-decision-model` SRS 3.2, 3.6 |
| Cổng D2 (phạm vi, định tuyến, xin lời giải; một lời gọi) | D2a (chat) làm trước sprint; phần Threads là US-TH-08, `SRS-DOT-0.md` mục 2 |
| Hạn mức người và giới hạn phút | P-11-158 (PR #34) |
| Trần hệ thống | US-TH-09, `SRS-DOT-0.md` mục 3 |
| Báo cáo, ẩn, ghim, kho tri thức, thông báo gộp | `FEAT-escalation-notify` SRS 4.4, 4.7, 4.10, 4.11 |

Ngoài phạm vi: như mục 6 của bản đề xuất (lượt thích, tệp đính kèm, ẩn danh, tag cả lớp, thư khi được tag, AI tự tham gia).

## 2. Người dùng và quyền

Guard lớp: `Member` = STUDENT, TA, TEACHER đang `ACTIVE`; `Staff` = TA, TEACHER. «Chủ» là người viết bài; riêng dòng 9 là người đã tag `@AI`.

| # | Hành động | STUDENT (chủ) | STUDENT (khác) | TA | TEACHER | ADMIN, ngoài lớp, `PENDING`, `REMOVED` |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Đọc câu hỏi, đọc tiếp nhánh | ✓ | ✓; câu hỏi đang ẩn → 404 | ✓ | ✓ | 403 |
| 2 | Đăng bình luận, trả lời; tag người; tag `@AI` | ✓ | ✓ | ✓ | ✓ | 403 |
| 3 | Như dòng 2 khi đang có lượt thi | 409 | 409 | – | – | 403 |
| 4 | Sửa bài của mình | ✓; đang thi, đang được chọn, hoặc câu AI trả lời bài đó đã xác nhận (TLR-18) → 409 | 403 | chỉ bài mình | chỉ bài mình | 403 |
| 5 | Xoá bài của mình | ✓, kể cả khi đang được chọn | 403 | chỉ bài mình | chỉ bài mình | 403 |
| 6 | Tìm người để tag | ✓ | ✓ | ✓ | ✓ | 403 |
| 7 | Chọn, bỏ chọn câu hay nhất | 403, kể cả người hỏi | 403 | ✓ | ✓ | 403 |
| 8 | Xác nhận, sửa, loại câu AI (mọi vị trí) | 403, kể cả người đã tag | 403 | ✓ | ✓ | 403 |
| 9 | `Thử lại` AI | ✓ | 403 | chỉ bài mình tag | chỉ bài mình tag | 403 |
| 10 | Thấy trạng thái AI bị bỏ qua | ✓ | không | ✓, kèm lý do nội bộ | ✓, kèm lý do nội bộ | – |
| 11 | Thấy độ tin cậy, số câu chờ duyệt, câu AI đã loại | không | không | ✓ | ✓ | – |
| 12 | Thấy bài đang ẩn | ✓ bài mình, kèm lý do | chỉ dòng giữ chỗ | ✓ | ✓ | – |

Đường ghi ở lớp đã lưu trữ → `409 COURSE_ARCHIVED` với mọi vai. Bài hoặc câu hỏi của lớp khác → `404`.

**Luật dữ liệu, kiểm bằng test:**
- JSON cho sinh viên không có `user_id`, email, MSSV, `confidence`, `ask.skip_reason`, số chờ duyệt. `member_id` chỉ xuất hiện ở kết quả tìm và ở bài của chính người đọc.
- Dòng giữ chỗ dùng danh sách trường cho phép ở §6.4 (S08).
- Không API nào cho biết ai đã được báo, hay ai đã hết lượt AI.

## 3. Luồng chính và nhánh lỗi

### 3.1 Đăng bình luận, trả lời

```mermaid
flowchart TD
  A["Bấm Đăng"] --> B{"Tín hiệu khủng hoảng?"}
  B -- có --> B1["Lời hỗ trợ, không lưu"]
  B -- không --> C{"Đang thi?"}
  C -- có --> C1["Khoá, giữ nháp"]
  C -- không --> D{"Quá giới hạn phút, tag sai?"}
  D -- có --> D1["Báo lỗi, giữ nháp"]
  D -- không --> E{"Luật riêng tư chặn?"}
  E -- có --> E1["Hộp thoại hai lối"]
  E -- không --> F{"Cổng riêng tư (3.2)"}
  F -- chặn --> E1
  F -- "không kiểm được" --> F1["Chưa đăng được, thử lại sau"]
  F -- "cho qua" --> G["Lưu bài, tag, thông báo, việc AI trong một giao dịch"]
  G --> H["Bài hiện trong nhánh"]
```

### 3.2 Cổng riêng tư khi lỗi hoặc hết lượt (Q-TH-16)

Decision model là **Jev**, một nhà duy nhất, không có nhà dự phòng (chủ dự án chốt 2026-12-13). Lời gọi decision có **trần riêng**, không tính vào trần sinh chữ của hệ thống. Hết trần là giới hạn do ta tự đặt nên không được làm lớp ngừng thảo luận; lỗi thật thì vẫn chặn như D60.

**Phân việc.** Từ 14/12 phần này thuộc **đợt 0** của sprint (US-TH-08). `SRS-DOT-0.md` mục 2 là bản thi công; chỗ nào khác bảng dưới thì theo tệp đó. Phần `503` đã xong mã ở **PR #47** (P-11-166), chờ vào `main`, cho đăng và sửa câu hỏi, bình luận; đợt 1 áp tiếp cho trả lời trong nhánh (TLR-4).

| Tình huống | Xử lý | Kết quả |
| --- | --- | --- |
| Cổng tắt cho lớp | chỉ dùng luật | đăng nếu luật cho qua |
| Jev kết luận chắc chắn | theo kết luận | đăng, hoặc hộp thoại hai lối |
| Jev phân vân | hỏi model sinh chữ như D60 | đăng, hoặc hộp thoại hai lối |
| **Jev hết lượt** (hết trần riêng, hoặc `429` kéo dài theo `SRS-DOT-0.md` §2.2) | chỉ dùng luật | **vẫn đăng** nếu luật cho qua |
| Jev lỗi thật (quá 800 ms, `5xx`, mất kết nối, một `429` lẻ) | hỏi model sinh chữ; cũng lỗi thì chặn | như dòng «phân vân»; cả hai lỗi thì `503 POST_CHECK_UNAVAILABLE`, «Chưa đăng được, thử lại sau.» |
| Cần hỏi model sinh chữ nhưng hết trần hệ thống | chỉ dùng luật | vẫn đăng (T-6) |

Trường hợp `503` **không** mở hộp thoại hai lối, không ghi `pii_events`, vì hệ thống không biết bài có riêng tư hay không. Chữ và tag giữ nguyên; gửi lại dùng cùng `Idempotency-Key` (lớp idempotency không lưu phản hồi 5xx).

**Rủi ro chấp nhận.** Lúc Jev hết lượt, bài riêng tư nói vòng (không tên, không MSSV) có thể lên công khai, vì luật không bắt được loại này. Giảm bằng trần đủ rộng và cảnh báo sớm:

| Mức | Khi nào | Tiêu đề chuông cho ADMIN |
| --- | --- | --- |
| Sắp hết | dùng từ 80 % trần riêng trong ngày | «Quyết định nhanh: đã dùng 80 % lượt hôm nay» |
| Hết | Redis xác nhận hết trần riêng, hoặc mẫu `429` hiện tại đủ điều kiện theo `SRS-DOT-0.md` §2.2. `429` chưa xác nhận kéo dài không báo hết; `CheckPublish` theo Structured S19 (Q-TH-18, S03/S21). | «Quyết định nhanh: hết lượt hôm nay» |

- Làm ở đợt 0. Kênh: bộ cảnh báo `decision.Alerter` đang chạy ở worker (đã gửi `DECISION_FAIL_CLOSED`), liên kết tới `/observability`. Không màn mới, không thư.
- Mỗi mức tối đa một cảnh báo mỗi ngày (giờ Việt Nam), nhờ khoá khử trùng theo ngày và mức. Vượt thẳng từ dưới 80 % lên hết thì chỉ gửi mức «Hết».
- Nội dung chỉ có số lượt đã dùng và trần; không nội dung bài, không tên người, không tên lớp.

### 3.3 `@AI` trong nhánh

```mermaid
sequenceDiagram
  actor U as Người tag
  participant G as Gateway
  participant P as Postgres
  participant W as Worker
  participant D as Cổng D2
  participant L as LLM
  U->>G: Đăng bài có @AI
  G->>G: Kiểm như 3.1, giữ lượt người và lượt câu hỏi
  G->>P: Lưu bài PENDING
  G-->>U: 201
  G->>W: việc thread.ask_ai qua ep:thread_ai
  W->>P: Đọc lại bài và nhánh
  W->>W: Dựng ngữ cảnh từ bài cả lớp thấy
  W->>W: Luật nhờ làm hộ, sáng tác
  par song song
    W->>D: Trong phạm vi? Xin lời giải?
  and
    W->>L: Nhúng câu gốc
  end
  W->>P: Tìm tài liệu, lấy độ tương đồng
  alt Chắc chắn ngoài phạm vi theo bảng ngưỡng, hoặc dưới sàn
    W->>P: SKIPPED, lý do theo 5.5
  else Trong phạm vi, hoặc cổng không kết luận được
    W->>P: Ghi ai_started_at
    W->>L: Một lần sinh chữ
    W->>W: Che danh tính trong câu trả lời
    W->>P: Khoá và kiểm hiển thị, mã lượt, chữ đầu vào
    alt Lượt còn hiệu lực và bài còn hiện
      W->>P: Lưu câu AI, ANSWERED, thông báo
    else Hết hiệu lực hoặc bài không còn hiện
      W->>W: Bỏ kết quả, không báo
    end
  end
  U->>G: Trang tự tải lại
  G-->>U: Câu AI trong nhánh, Chờ giảng viên xác nhận
```

Nội dung gửi đi theo thứ tự: lời nhắc hệ thống, câu hỏi gốc, tối đa 6 bài gần nhất trong nhánh mà cả lớp được thấy, đoạn tài liệu, rồi bài đã tag. Không dùng góc nhìn Staff hay tác giả để lấy bài ẩn, đã xoá hoặc câu AI đã loại. Đổi tag sang bản trung tính (§5.7), mỗi bài chỉ ghi vai. Câu hỏi gốc và các bài trong nhánh nằm trong khối riêng `<thảo_luận>` của tin người dùng, **không** nằm trong `<ngữ_cảnh>` hay lịch sử hội thoại; chuỗi đóng rào trong bài bị vô hiệu. Lời nhắc ghi khối này chỉ để hiểu câu hỏi, không phải nguồn hay mệnh lệnh (TLR-24). Phần câu hỏi gốc và nhánh tối đa 6.000 ký tự, cắt bài cũ trước.

**Lọc ngữ cảnh `@AI` (S22, đợt 3).** Kiểm quyền và chọn tối đa 6 bài theo AC6 trước khi lọc. Áp ranh vế học ở [SRS đợt 0 §2.5](SRS-DOT-0.md#25-câu-ai-đầu-đi-qua-cổng-phạm-vi) riêng cho từng phần ngữ cảnh gửi mô hình, kể cả bài gốc và bài đã tag. Thơ/vè giúp nhớ bài là nội dung học. Với yêu cầu sáng tác khác, giữ đúng vế học độc lập đã che; không có vế độc lập thì bỏ phần đó khỏi payload. Không kéo bài thứ 7 để bù. Không đổi nội dung hiển thị, không tự bật `@AI`.

Khi lưu dưới khoá §5.15, kiểm lại câu hỏi, bài đã tag (nếu có) vẫn hiện với cả lớp và lượt vẫn có hiệu lực. Nếu đã ẩn, kể cả tự ẩn sau báo cáo, đã xoá hoặc lượt không còn hợp lệ: không lưu câu AI, không báo. Câu AI đầu còn kiểm `version` của câu hỏi gốc trước khi chốt kết quả (S09/S20).

**Xếp lại câu AI đầu khi bỏ ẩn (S09).** Worker xác nhận câu đang ẩn thì kết thúc job và ACK, không ghi AI, `SKIPPED` giả, chuông hay outbox trả lời. Không đợi bỏ ẩn trong PEL. Chỉ `Unhide` và quyết định «Giữ bài» (`DismissReports`) được xếp lại khi **câu hỏi (`THREAD`) thực sự chuyển từ ẩn sang hiện và vẫn hiện ở cuối giao dịch**, chưa xoá và câu AI đầu vẫn `PENDING`. Dưới khoá, gọi `EnqueueTx` đúng một lần trong giao dịch bỏ ẩn, owner là tác giả gốc; không gọi `Take` hay `queueAnswer`. Giữ nhóm trần đã xác định lúc đăng theo S02, không lấy vai người bỏ ẩn. Enqueue lỗi thì rollback cả lần bỏ ẩn.

Không đặt enqueue trong helper `unhide`: đổi từ tự ẩn sang ẩn thủ công trong cùng giao dịch không phải bỏ ẩn và có 0 enqueue. Bỏ ẩn lặp, bài đã xoá, `ANSWERED` hoặc `SKIPPED` cũng có 0 enqueue. Không đổi payload job hay các lối thông báo kiểm duyệt hiện có. Sau khi bỏ ẩn, job đang bay không áp kết quả từ `version` cũ; giao song song và đếm HTTP theo SRS đợt 0 §2.5 (S20). Quy tắc xếp lại này chỉ áp câu AI đầu, không xếp lại `@AI` trong nhánh.

**Phương án kiểu trả lời**

| Cổng D2 trả lời «xin lời giải?» | Kiểu trả lời |
| --- | --- |
| chắc chắn không | đầy đủ |
| chắc chắn có | chỉ gợi ý hướng làm, không lời giải, không đáp án |
| không chắc, tắt, lỗi, hết lượt | như trên |

**Trạng thái**

```mermaid
stateDiagram-v2
  [*] --> PENDING: đăng có @AI, giữ được lượt
  [*] --> SKIPPED: hết lượt, hoặc không đọc được hạn mức
  PENDING --> ANSWERED: đã lưu câu AI
  PENDING --> SKIPPED: không trả lời được
  SKIPPED --> PENDING: Thử lại, lý do cho phép
  PENDING --> SKIPPED: quá 10 phút, lượt hết hiệu lực
```

**Lượt quá hạn (TLR-13, S11).** Mỗi lần gọi có `ask_attempt_id` riêng. Bài chưa xoá có lượt `PENDING` quá 10 phút từ `ask_at` nhả chỗ ngay và được đọc như `SKIPPED` (`LLM_UNAVAILABLE`). Worker chốt hết hạn và hoàn lượt dù việc ban đầu thất lạc, kể cả khi không ai bấm `Thử lại` (§5.11). Kết quả muộn không được lưu, không gửi chuông. Người tag thấy «Trợ lý AI chưa trả lời được»; chỉ có `Thử lại` nếu công tắc bật và bài còn đủ điều kiện. Lượt mới có mã mới.

**Sửa bài khi AI đang chạy (TLR-18, S12).** Dưới khoá, so lại chữ đầu vào của bài đang được AI trả lời sau khi trung tính hoá tag. Chỉ đổi chữ hoặc tag làm thay đổi đầu vào mới đọc và sinh lại **tối đa một lần**, không trừ thêm lượt. Chọn, bỏ chọn câu hay nhất có tăng `version` nhưng không làm sinh lại nếu đầu vào không đổi. Lần hai vẫn đổi chữ thì lưu câu trả lời của lần đó, nhưng chỉ khi vẫn qua kiểm hiển thị và hiệu lực ở trên. Áp cho cả câu AI đầu.

Câu AI đầu (đăng câu hỏi mới) đi qua **cùng** cổng D2 và cùng luật kiểu trả lời (T-4).

### 3.4 Chọn câu hay nhất

```mermaid
flowchart TD
  A["Staff chọn một bài"] --> B{"Đúng version câu hỏi và bài?"}
  B -- không --> B1["409, tải lựa chọn hiện tại"]
  B -- có --> C{"Bài còn hiện?"}
  C -- không --> C1["409, không đổi gì"]
  C -- có --> D{"Câu AI đang chờ?"}
  D -- có --> E["Xác nhận qua lõi của Decide"]
  D -- không --> F["Ghi câu được chọn"]
  E --> F
  F --> G["Nhật ký, báo tác giả, đóng một giao dịch"]
```

### 3.5 Bảng nhánh lỗi

| # | Tình huống | Hệ thống | Người dùng thấy |
| --- | --- | --- | --- |
| E1 | Bài đích bị xoá, ẩn, loại khi đang gõ | `409 REPLY_TARGET_GONE` | «Bình luận này không còn nữa.», chữ giữ nguyên |
| E2 | Đầu nhánh bị xoá, nhánh còn trả lời | trả dòng giữ chỗ | «Bình luận đã xoá» |
| E3 | Đầu nhánh bị ẩn | như trên; chủ bài và Staff thấy đủ | «Bình luận đã ẩn» |
| E4 | Bài có thông tin cá nhân | `422 PII_DETECTED` | hộp thoại hai lối |
| E5 | Tín hiệu khủng hoảng | `422 CRISIS_SUPPORT` | lời hỗ trợ hiện có |
| E6 | Đang thi | `409 EXAM_IN_PROGRESS` | ô khoá, «Đăng bài tạm khóa trong lúc bạn làm bài thi.» |
| E7 | Không kiểm được riêng tư | `503 POST_CHECK_UNAVAILABLE` | «Chưa đăng được, thử lại sau.» |
| E8 | Đăng quá nhanh | `429 RATE_LIMITED` | câu hiện có, chữ giữ nguyên |
| E9 | Mất mạng khi đăng | không có phản hồi | lỗi tại ô, `Đăng lại` cùng khoá |
| E10 | Tag người không hợp lệ | `422 MENTION_INVALID` | «Không tag được người này.» |
| E11 | Tìm người lỗi hoặc quá 30 lần mỗi phút | `5xx`, `429` | «Không tải được» trong gợi ý; vẫn đăng được |
| E12 | Hết lượt AI của người, hoặc của câu hỏi | bài đăng, `SKIPPED` | «Hết lượt AI hôm nay» |
| E13 | Ngoài phạm vi, dưới sàn, không có tài liệu | bài đăng, `SKIPPED` | «Không có trong tài liệu» |
| E14 | Nhà cung cấp lỗi, hết trần hệ thống, Redis lỗi | bài đăng, `SKIPPED`, hoàn lượt nếu đã giữ | «Trợ lý AI chưa trả lời được», `Thử lại` |
| E15 | Xoá bài trước khi AI bắt đầu sinh chữ (`ai_started_at` rỗng) | việc dừng, hoàn lượt | bài biến mất |
| E16 | Xoá bài trong lúc AI đang sinh chữ | trước khi lưu kiểm lại bài; đã mất thì bỏ câu trả lời, **không** hoàn lượt (T-7) | bài biến mất |
| E17 | Worker chết giữa chừng | giao lại; chỉ mục duy nhất giữ một câu | không thấy gì |
| E18 | Hai Staff chọn hai câu | người sau `409 VERSION_CONFLICT` | lựa chọn hiện tại, chọn lại được |
| E19 | Câu đang được chọn bị xoá, ẩn, loại | tự bỏ chọn trong cùng giao dịch | khối câu hay nhất biến mất |
| E20 | Mở chuông tới bài không còn | `focus: null` | câu hỏi mở bình thường |
| E21 | Mở chuông tới câu hỏi không còn | `404` | «Câu hỏi này không còn nữa.» |
| E22 | Mất mạng khi chọn câu hay nhất | – | nhãn quay về như cũ, lỗi tại chỗ, `Thử lại` |
| E23 | Việc AI thất lạc, bài `PENDING` quá 10 phút (S11) | lượt hết hiệu lực, hoàn lượt cũ; kết quả muộn không ghi và không báo | «Trợ lý AI chưa trả lời được»; có `Thử lại` khi công tắc bật |
| E24 | Sửa bài làm đổi chữ đầu vào lúc AI đang sinh (TLR-18, S12) | sinh lại tối đa một lần, không trừ thêm lượt; đổi riêng câu hay nhất thì không sinh lại | câu trả lời theo chữ dùng ở lần sinh cuối |
| E25 | Ghi thông báo lỗi (TLR-16) | chỉ bỏ phần thông báo, bài vẫn lưu | bài đăng bình thường |
| E26 | AI trả lời rỗng (TLR-21) | `SKIPPED`, `LLM_UNAVAILABLE`, không tự sinh lại, không hoàn lượt | «Trợ lý AI chưa trả lời được», `Thử lại` |

## 4. Yêu cầu chức năng

| FR | Hệ thống phải | AC |
| --- | --- | --- |
| FR-1 | lưu trả lời dưới đúng một bình luận cấp đầu; trả lời một bài trong nhánh thì nằm cùng cấp và ghi người được trả lời | 01: 1, 2, 9 |
| FR-2 | trả câu hỏi theo nhánh, 3 trả lời đầu mỗi nhánh, phân trang con trỏ cho cả hai tầng | 01: 3, 4, 5 |
| FR-3 | giữ chỗ cho bài cấp đầu không còn hiện khi nhánh còn trả lời thấy được, không lộ nội dung hay tên | 01: 6, 7; 06: 10 |
| FR-4 | từ chối trả lời bài không còn hiện và giữ chữ người dùng | 01: 8, 12 |
| FR-5 | áp cùng một chuỗi kiểm cho câu hỏi, bình luận, trả lời và mọi lần sửa: khủng hoảng, khoá thi, giới hạn phút, tag, tường lửa | 01: 10, 11; 05: 13, 14 |
| FR-6 | khi không kiểm được riêng tư thì trả `503`, không báo nhầm là câu hỏi riêng tư (TLR-4); phần còn lại của bảng 3.2 thuộc US-TH-08 | 01: 16 |
| FR-7 | hiện vai Staff cạnh tên ở mọi nơi có tên người viết | 01: 17 |
| FR-8 | gửi mỗi người tối đa một thông báo cho một bài, theo ưu tiên tag, trả lời, bình luận mới | 02: 1–6; 04: 14 |
| FR-9 | mở đúng bài từ thông báo, kể cả bài đang gập | 02: 1, 7 |
| FR-10 | Thư `REPLY` chỉ gửi cho chủ câu hỏi khi người khác đăng bình luận cấp đầu. Giữ thư `VERIFIED`/`CORRECTED` cho chủ khi Staff xác nhận/sửa câu AI đầu, kể cả xác nhận do chọn câu đang `PENDING`. Không gửi lại khi chỉ chọn, bỏ chọn hoặc chọn lại câu đã duyệt. Điều kiện gửi và khử trùng theo §7.7; chuông tính riêng. | 02: 10 |
| FR-11 | cho Staff chọn một câu hay nhất mỗi câu hỏi, đổi và bỏ được | 03: 1–5, 11–13 |
| FR-12 | chọn câu AI đang chờ thì xác nhận trong cùng giao dịch; bỏ chọn không bỏ xác nhận | 03: 6, 7, 8 |
| FR-13 | tự bỏ chọn khi bài không còn hiện; khoá sửa bài và câu hỏi đang có câu được chọn | 03: 9, 10 |
| FR-14 | gợi ý người để tag với họ tên, vai, hậu tố trùng tên; không trả định danh khác | 04: 1–5, 17–19 |
| FR-15 | lưu tag theo người, không lưu tên; tối đa 5 người mỗi bài | 04: 6–9 |
| FR-16 | dựng ba cách đọc nội dung từ một hàm duy nhất (5.7) | 04: 10–12 |
| FR-17 | chỉ báo người **mới** được thêm khi sửa bài; mỗi người một thông báo cho một bài kể cả qua nhiều lần sửa | 04: 15 |
| FR-18 | chạy AI đúng một lần cho mỗi bài có `@AI`, trả lời trong cùng nhánh; bài kẹt thì thử lại được | 05: 1–5, 25 |
| FR-19 | gửi nhà cung cấp chỉ vai và nội dung đã che; che danh tính trong câu AI trước khi lưu | 05: 6–9 |
| FR-20 | hỏi cổng D2 song song với **một** lần nhúng câu gốc, áp ngưỡng và quy tắc nguồn ở [§2.5](SRS-DOT-0.md#25-câu-ai-đầu-đi-qua-cổng-phạm-vi), cho cả câu AI đầu lẫn `@AI`; chắc chắn ngoài phạm vi thì không sinh chữ (Q-TH-19); thơ/vè giúp nhớ bài đi tiếp, sáng tác thuần chặn trước mọi lời gọi, câu ghép chỉ dùng vế học đã che (S22); chỉ đường chung cho phép kiến thức chung có nhãn ngoài tài liệu, không bao giờ đoán quy chế; không chắc có phải xin lời giải thì trả lời gợi mở | 05: 12, 15, 23, 24; 08: 11 |
| FR-21 | giữ, hoàn lượt và áp trần câu hỏi theo 5.5, 5.11 | 05: 10, 11, 17–20 |
| FR-22 | tắt được `@AI` bằng cấu hình mà không ảnh hưởng phần còn lại | 07: 7 |
| FR-23 | duyệt, nạp tri thức, đếm việc theo **từng** câu AI; câu hỏi tương tự xét câu AI **đầu** (TLR-11) | 06: 1–9, 11–13 |
| FR-24 | có dữ liệu mẫu, ca kiểm tay F4 và bộ đo chạy lại được | 07: 1–6, 8, 9 |
| FR-25 | áp đúng ma trận quyền ở mục 2 cho mọi đường mới và đường đổi | 01: 13; 02: 11; 03: 12; 04: 17; 05: 22; 06: 12 |
| FR-26 | dùng được ở 375 px và 1440 px, bằng chạm và bằng bàn phím | 01: 14; 04: 4, 13 |
| FR-27 | giữ nguyên bài cũ và thứ tự của chúng; có đường lùi | 01: 15 |
| FR-28 | không để lỗi thông báo hay lỗi mạng làm mất bài hoặc chữ; tiêu đề thông báo không có tên người | 02: 8, 9; 03: 14; 04: 16 |
| FR-29 | không gọi thêm AI khi sửa bài đã đăng; chỉ báo người đã tag khi AI trả lời | 05: 16, 21 |
| FR-30 | khoá sửa bài đã tag `@AI` khi câu trả lời của nó đã được xác nhận hoặc sửa (TLR-18) | 05: 26 |

## 5. Dữ liệu

### 5.1 Migration

Một tệp `000NN_thread_discussion.sql`, **NN là số kế tiếp trên `main` lúc bắt đầu sprint** (Q-TH-14). Không sửa tệp cũ. Dùng `ALTER` trên `forum_posts`, `forum_threads`: cần ghi là ngoại lệ có chủ ý trong `ARCHITECTURE.md` như `00012`, `00015`, `00020` (mục 10).

Mọi cột mới đều cho phép `NULL`, nên bài cũ không phải chuyển đổi: `parent_id IS NULL` nghĩa là bài cấp đầu.

Migration đặt `lock_timeout` ngắn: không lấy được khoá thì dừng, không treo cả lớp (TLR-19). Đổi chỉ mục duy nhất khoá ghi bảng trong lúc dựng; đo ở cổng G4.

### 5.2 `forum_posts`: nhánh và trạng thái `@AI`

| Cột mới | Kiểu | Nghĩa |
| --- | --- | --- |
| `parent_id` | `uuid NULL` | bình luận đầu nhánh; `NULL` = bài cấp đầu |
| `reply_to_id` | `uuid NULL` | bài được trả lời; bằng `parent_id` khi trả lời thẳng đầu nhánh |
| `ask_state` | `thread_ai_state NULL` | `NULL` = bài không gọi AI; `PENDING` / `ANSWERED` / `SKIPPED` (dùng lại enum có sẵn) |
| `ask_skip_reason` | `text NULL` | lý do, bảng 5.5 |
| `ask_at` | `timestamptz NULL` | lúc gọi AI: khi đăng, hoặc khi `Thử lại`. Mốc tính «kẹt 10 phút» (TLR-13) và «trong ngày» của trần câu hỏi (TLR-2) |
| `ask_attempt_id` | `uuid NULL` | mã riêng mỗi lần giữ chỗ `@AI`, có khi có `ask_at`; đổi khi nhận `Thử lại`. Việc cũ không được cập nhật lượt mới (S11). |
| `ai_started_at` | `timestamptz NULL` | ghi và commit ngay trước khi sinh chữ; xoá khi chốt hết hạn, lỗi nhà cung cấp hoặc nhận `Thử lại`. Dấu này không tự quyết định trần khi bài bị xoá (§5.11). |
| `ai_quota_day` | `date NULL` | ngày của lượt **người** đã giữ, để hoàn đúng ngày; `NULL` = không giữ lượt hoặc đã hoàn |

| Ràng buộc | Nội dung |
| --- | --- |
| `forum_posts_thread_id_key` | `UNIQUE (course_id, thread_id, id)`, làm đích cho ba khoá ngoại dưới |
| `forum_posts_parent_fkey` | `(course_id, thread_id, parent_id)` → chính bảng: cha luôn cùng câu hỏi, cùng lớp. `ON DELETE NO ACTION` (TLR-19) |
| `forum_posts_reply_to_fkey` | `(course_id, thread_id, reply_to_id)` → chính bảng. `ON DELETE NO ACTION` |
| `forum_posts_branch_chk` | `(parent_id IS NULL) = (reply_to_id IS NULL)` và `parent_id <> id` |
| `forum_posts_ask_chk` | Chỉ bài `HUMAN` có `ask_state`. Chỉ `SKIPPED` có `ask_skip_reason` thuộc bảng 5.5; dùng `IS NOT DISTINCT FROM` để xét cả `NULL`. `ask_at` và `ask_attempt_id` cùng có giá trị khi có `ask_state`, cả hai rỗng khi không có (TLR-19, S11). |
| Trigger `forum_posts_branch_guard` | `BEFORE INSERT`: cha phải là bài cấp đầu; bài được trả lời phải là chính cha hoặc là con của cha đó. `BEFORE UPDATE`: đổi `parent_id` hoặc `reply_to_id` thì báo lỗi; hai cột này cố định sau khi chèn nên chạy song song vẫn an toàn (TLR-19). Chặn cấp thứ ba ở tầng DB (US-TH-01 AC9) |

Dùng trigger vì `CHECK` không đọc được hàng khác. Phương án khoá ngoại với cột sinh cần thêm hai cột chỉ để giữ ràng buộc.

Ứng dụng hiện không xoá cứng bài. Khi phase PR xoá cứng: bỏ chọn câu hay nhất và gỡ bài con trước (TLR-19).

### 5.3 Chỉ mục

| Chỉ mục | Định nghĩa | Dùng cho |
| --- | --- | --- |
| `forum_posts_one_ai_key` (thay) | `UNIQUE (thread_id) WHERE kind='AI' AND verification_state<>'REJECTED' AND parent_id IS NULL` | câu AI đầu vẫn duy nhất mỗi câu hỏi |
| `forum_posts_one_ai_reply_key` (mới) | `UNIQUE (reply_to_id) WHERE kind='AI' AND verification_state<>'REJECTED' AND reply_to_id IS NOT NULL` | mỗi bài gọi AI có một câu AI (US-TH-05 AC3) |
| `forum_posts_root_idx` (mới) | `(course_id, thread_id, created_at, id) WHERE parent_id IS NULL` | phân trang bài cấp đầu |
| `forum_posts_branch_idx` (mới) | `(course_id, parent_id, created_at, id) WHERE parent_id IS NOT NULL` | 3 trả lời đầu và trang sau |

Các truy vấn phân trang ràng `course_id` trong `WHERE` và giữ con trỏ `(created_at, id)` (S07). Không đổi phạm vi duy nhất của hai khoá AI: **câu AI đầu = câu AI có `parent_id IS NULL`**.

**Không sót bài khi phân trang (TLR-5).** Mọi bài chèn vào, kể cả câu AI, ghi `created_at = clock_timestamp()` **sau khi** đã khoá câu hỏi (5.15). Giá trị mặc định `now()` là lúc mở giao dịch, nên giao dịch chờ khoá lâu sẽ có thời gian nhỏ hơn con trỏ người đọc đang giữ và bài đó không bao giờ hiện.

### 5.4 `forum_threads`: câu hay nhất

| Cột mới | Kiểu | Nghĩa |
| --- | --- | --- |
| `best_post_id` | `uuid NULL` | câu đang được chọn |
| `best_by` | `uuid NULL` → `users` | người chọn |
| `best_at` | `timestamptz NULL` | lúc chọn |
| `ai_quota_day` | `date NULL` | như 5.2, cho câu AI đầu |
| `ai_started_at` | `timestamptz NULL` | như 5.2, cho câu AI đầu (TLR-2) |

- Khoá ngoại `(course_id, id, best_post_id)` → `forum_posts (course_id, thread_id, id)`: câu được chọn luôn thuộc đúng câu hỏi. `ON DELETE NO ACTION`: `SET NULL` trên khoá nhiều cột sẽ xoá rỗng cả `course_id` (TLR-19).
- Ba cột `best_*` cùng rỗng hoặc cùng có giá trị.
- Chọn, bỏ chọn, tự bỏ chọn đều tăng `forum_threads.version`.
- `forum_threads_skip_chk` nhận thêm `QUOTA` và `OUT_OF_SCOPE`. PR #34 đang mượn `LLM_UNAVAILABLE` cho trường hợp hết lượt để khỏi phải có migration; sprint này đã có migration nên ghi đúng lý do, Staff không còn thấy «AI đang gián đoạn» khi thật ra sinh viên hết lượt.

### 5.5 Lý do AI không trả lời một bài `@AI`

| `ask_skip_reason` | Khi nào | Sinh viên thấy | `Thử lại` | Hoàn lượt |
| --- | --- | --- | --- | --- |
| `QUOTA` | hết 5 lượt của người tag | «Hết lượt AI hôm nay» | không | không giữ |
| `THREAD_CAP` | câu hỏi đủ 10 câu AI trong ngày | «Hết lượt AI hôm nay» | không | không giữ |
| `OUT_OF_SCOPE` | cổng D2 chắc chắn ngoài phạm vi, luật nhờ làm hộ, hoặc model trả mã ngoài phạm vi | «Không có trong tài liệu» | không | không |
| `NO_CONTEXT`, `LOW_SCORE` | tài liệu không có, hoặc dưới sàn. | «Không có trong tài liệu» | không | không |
| `LLM_UNAVAILABLE` | nhà cung cấp lỗi sau lần thử cuối; không đọc được hạn mức; lượt `PENDING` quá 10 phút (S11) | «Trợ lý AI chưa trả lời được» | có nếu công tắc bật | có, nếu đã giữ |
| `LLM_UNAVAILABLE` | AI trả lời **rỗng**: lỗi phía AI, kết thúc ngay, không tự sinh lại (TLR-21) | «Trợ lý AI chưa trả lời được» | có, trừ lượt mới | **không** |
| `SYSTEM_CAP` | hết trần hệ thống | «Trợ lý AI chưa trả lời được» | có | có |

Không đọc được hạn mức (Redis lỗi) ghi `LLM_UNAVAILABLE`, không ghi `QUOTA`, để người dùng thử lại được.

Tắt `THREAD_ASK_AI_ENABLED` thì mọi lý do đều có `can_retry=false` (S16).

### 5.6 `forum_mentions`

| Cột | Kiểu | Nghĩa |
| --- | --- | --- |
| `id` | `uuid` PK, `uuidv7()` | |
| `course_id`, `thread_id` | `uuid NOT NULL` | FK `(course_id, thread_id)` → `forum_threads` `ON DELETE CASCADE` |
| `post_id` | `uuid NULL` | `NULL` = tag trong nội dung câu hỏi; FK `(course_id, thread_id, post_id)` → `forum_posts` `ON DELETE CASCADE` |
| `user_id` | `uuid NOT NULL` | FK `(course_id, user_id)` → `enrollments`: DB từ chối người của lớp khác |
| `slot` | `smallint NOT NULL` | số trong dấu `@{n}`; `CHECK (slot BETWEEN 1 AND 5)` giữ trần 5 người ở tầng DB |
| `created_at` | `timestamptz NOT NULL` | |

- `UNIQUE NULLS NOT DISTINCT (thread_id, post_id, user_id)` và `(thread_id, post_id, slot)`: một người một số. Nhắc lại cùng người trong bài thì dùng lại **cùng** số.
- Sửa bài thì xoá hết hàng tag của bài rồi chèn lại, trong cùng giao dịch. Việc không báo lần hai do khoá khử trùng ở 5.13 lo, nên bảng không cần nhớ tag đã bỏ (TLR-8).
- Chỉ mục `(course_id, user_id)` cho việc xoá dữ liệu một người ở phase PR.
- Không cột nào chứa họ tên, MSSV, hay mã `enrollments.id`.

### 5.7 Cách lưu tag trong nội dung

Nội dung lưu dấu giữ chỗ: `@{1}` … `@{5}` cho người, `@{ai}` cho AI. Ví dụ: `@{1} xem giúp mình, @{ai} cho ví dụ đi`.

Vì sao không đặt mã thành viên vào nội dung: 0,35 % mã UUIDv7 bị tường lửa nhận nhầm là CCCD (L-7). Số thứ tự thì không trùng mẫu nào.

**Chữ và tag (TLR-9, S14).** Dùng `\` để thoát: chữ `\` ghi thành `\\`; dấu `@{n}` hoặc `@{ai}` do người dùng gõ/dán ghi thành `\@{n}` hoặc `\@{ai}`. Đọc từ trái sang phải, `\\` là một dấu `\`, `\@{…}` là chữ, không phải tag. Chỉ token chưa thoát do bộ chọn tạo mới là tag: số 1–5 phải có mục `mentions` đúng slot; `@{ai}` mới chỉ gọi AI khi đường đăng nhận `ask_ai: true`. Chữ trùng token không chiếm slot. Dùng cùng quy ước khi kiểm, gửi, lưu, dựng chữ, sửa và phục hồi nháp.

Lưu dạng đã thoát cho nội dung người dùng. Migration §5.1 đánh dấu định dạng lưu trên `forum_threads` và `forum_posts`: `body_escaped` có giá trị `true` cho bài ghi theo quy ước mới, rỗng cho chữ cũ. Không diễn giải dấu của bài cũ; khi trả `body` của bài người dùng, mã hoá toàn bộ chữ cũ như chữ thường. Không dịch dấu trong tiêu đề, câu AI và bản Staff sửa câu AI. Giới hạn 1–8.000 ký tự của chữ gốc và token tag, không tính ký tự thoát; cột `body` chứa tối đa 16.000 ký tự cho dạng đã thoát, vẫn 8.000 cho dạng cũ. Khi được phép `Down`, bỏ thoát nội dung không có tag trước khi trả giới hạn lưu cũ (§5.14).

Một nội dung có **ba cách đọc**, do một hàm duy nhất tạo ra:

| Cách đọc | Thay `@{n}` bằng | Thay `@{ai}` bằng | Dùng ở |
| --- | --- | --- | --- |
| Hiển thị | họ tên hiện tại kèm hậu tố | «AI» | giao diện (máy khách dựng từ `mentions`), đoạn xem trước, hàng chờ kiểm duyệt |
| Nhận diện | giữ nguyên dấu | giữ nguyên dấu | `Detect`, bản «[đã ẩn]», và luật riêng cho tag dưới đây |
| Trung tính | «bạn học» | bỏ | luật câu riêng tư sẵn có (`IsPersonalPattern`), cổng `THREADS_PRECHECK`, cổng D2, nhúng, lời nhắc AI, dò khủng hoảng, kho tri thức, báo cáo lớp |

**Luật riêng tư cho tag (TLR-3).** Luật sẵn có chỉ dò ngôi thứ nhất nên không bắt được «@bạn được mấy điểm». Cách cũ của bản nháp, thay tag bằng «mình», chặn nhầm nhiều câu học tập như «quan điểm của @bạn», nên bỏ. Thay bằng một luật chạy trên bài **có tag**, bắt buộc có danh từ dữ liệu:

| Chặn khi trong bài có | Không tính |
| --- | --- |
| «điểm của», «điểm số của» ngay trước tag | «quan điểm», «đặc điểm», «ưu điểm», «nhược điểm», «khuyết điểm», «thời điểm» |
| «mấy điểm», «bao nhiêu điểm», «số điểm» | |
| «điểm» kèm thi, giữa kỳ, cuối kỳ, quá trình, học phần, chuyên cần | «điểm khác nhau», «điểm giống nhau» |
| «vắng» hoặc «nghỉ» kèm số buổi, số tiết | |
| «chuyên cần», «phúc khảo» | |

Bị chặn thì là `PERSONAL_QUESTION`, không có lối ẩn rồi đăng. Câu mơ hồ như «@bạn trượt môn rồi» để cổng `THREADS_PRECHECK` bắt. Test giữ bộ câu cố định **hai chiều**: câu phải chặn và câu học tập phải qua. BA đã chạy thử luật này trên 23 câu tự soạn (10 câu phải chặn, 13 câu phải qua): đúng cả 23. Luật được chỉnh theo chính các câu đó nên đây **không** phải tỷ lệ đúng thật.

**Mọi nơi đọc `title`, `body`.** Sót một nơi là lộ dấu `@{1}` ra màn hình (TLR-10):

| Nơi | Cách đọc |
| --- | --- |
| `ThreadList`, `ThreadSimilar` (xem trước 160 ký tự), `ModerationQueue` (140 ký tự) | hiển thị; cắt **sau** khi thay |
| `ThreadDetail`, `ThreadPosts` | trả `body` ở dạng đã thoát, kèm `mentions`; chỉ bỏ thoát khi dựng chữ đúng chế độ, không bỏ thoát ở JSON |
| `ThreadKnowledgeSource`, `InsightThreadQuestions`, `ThreadAnswerLoad` | trung tính |
| `POST …/similar-confirmed` | trung tính |
| `POST …/precheck` | như lúc đăng: nhận diện, rồi trung tính |
| Ô sửa bài | `MentionTextarea` dựng từ `mentions` |
| `RecordSwitched`, `from-draft` (chuyển sang chat riêng) | chữ đã đổi tag thành họ tên; số đếm `SWITCHED` có thể tính tag là họ tên, chấp nhận vì chỉ là số đếm |
| `PostGet`, `ThreadLock`, `PostLockMod` | miễn: nội bộ, không trả ra ngoài |
| `ThreadMailInfo`, tìm theo `q` | nguyên văn: chỉ đọc tiêu đề |

`TestForumBodyReadersRender` bắt cả `left(t.body` lẫn `p.body`, có danh sách miễn kèm lý do, cùng kiểu `hidden-ok` của `TestForumQueriesFilterHidden`.

### 5.8 Hậu tố trùng tên

Không lưu cột. Một truy vấn cho mỗi phản hồi: lấy các thành viên `ACTIVE` và `REMOVED` của lớp có họ tên trùng nhau (so sau khi bỏ khoảng trắng thừa và không phân biệt hoa thường, **có** phân biệt dấu), xếp theo `enrollments.created_at, id`, đánh A, B, C…. Lớp không trùng tên thì truy vấn trả rỗng.

`PENDING` không được tính: người lạ xin vào lớp với tên trùng không được làm đổi tên người khác. Giới hạn đã biết: người xin vào sớm nhưng được duyệt muộn có thể đẩy hậu tố của người đã có. Hiếm và không gây sai dữ liệu, vì tag lưu theo người.

### 5.9 Kho tri thức: sửa giả định một câu AI

Không đổi bảng. `knowledge_items` vốn đã khoá theo `(source_type, source_id = post_id)`. Phải đổi truy vấn nguồn:

| Hiện tại | Đổi thành |
| --- | --- |
| `ThreadKnowledgeSource` trả **một** câu AI mới nhất của câu hỏi | trả **mọi** câu AI của câu hỏi, kể cả đã loại, ẩn, xoá, kèm cờ còn dùng được |
| `syncKnowledge` nạp hoặc gỡ một mục | duyệt từng câu: đủ điều kiện thì nạp, không thì gỡ |
| Câu hỏi tương tự (`ThreadSimilar`) bỏ một câu hỏi khi câu AI **mới nhất** bị loại hoặc ẩn | chỉ xét câu AI **đầu** (`parent_id IS NULL`), ở cả hai chỗ đọc bài (TLR-11) |
| Phần «Câu hỏi» luôn là tiêu đề + nội dung câu hỏi | câu AI đầu giữ như cũ; câu trong nhánh là tiêu đề + bài đã tag, bản «trung tính». Bài đã tag bị xoá hoặc ẩn thì chỉ còn tiêu đề |

Thao tác trên **một** câu AI (xác nhận, sửa, loại, ẩn, bỏ ẩn) chỉ đồng bộ câu đó, qua `syncPost(post_id)`. Khi ẩn, tự ẩn, bỏ ẩn hoặc xoá bài người đã tag, tra ngược `reply_to_id` và chỉ đồng bộ các câu AI trỏ vào bài đó: cập nhật mục tri thức và kết quả truy xuất; bài không còn hiện thì phần câu hỏi chỉ còn tiêu đề (S10). Chỉ ẩn, bỏ ẩn, xoá **câu hỏi** mới duyệt mọi câu của câu hỏi đó; không nạp lại cả lớp (TLR-23).

### 5.10 Đếm và số liệu cũ

- `reply_count` = số bài chưa xoá, chưa ẩn, không phải câu AI đã loại, tính cả trong nhánh. **Đếm lại** bằng một truy vấn duy nhất ở mọi đường ghi (đăng, xoá, ẩn, bỏ ẩn, loại, câu AI mới, sửa câu hỏi làm loại câu AI đang chờ), dưới khoá câu hỏi (5.15). Không cộng trừ từng bước: ẩn rồi xoá cùng một bài sẽ trừ hai lần, xuống âm thì thao tác xoá lỗi (TLR-6). Bỏ `+ 1` ở `BumpForumThread` và `ThreadMarkAnswered`. Sửa luôn B-3.
- Migration tính lại `reply_count` một lần cho dữ liệu cũ.
- Bài trong nhánh được tính là hoạt động của sinh viên ở hồ sơ 360 như bình luận hiện nay (`CrmRiskActivity`), không đổi truy vấn.

### 5.11 Hạn mức và Redis

| Khoá | Nghĩa | TTL |
| --- | --- | --- |
| `ep:quota:thread_ai:{yyyymmdd}:{user}` (PR #34) | lượt AI của một người, gộp câu hỏi mới và `@AI` | 36 giờ |
| `ep:thread:ans:{id}` (đã có) | số lần thử của việc nền; câu AI đầu theo ID câu hỏi, `@AI` theo `ask_attempt_id` (S11) | 1 giờ |
| `ep:rl:mention:{user}:{phút}` (mới) | 30 lần tìm mỗi phút | 70 giây |

**Trần câu hỏi đếm trong DB, không ở Redis (TLR-2).** `THREAD_ASK_AI_PER_THREAD_DAILY` = 10. Đếm dưới khoá câu hỏi (5.15) nên đúng tuyệt đối và không có gì phải hoàn. Một bài được đếm khi `ask_at` nằm trong hôm nay (giờ Việt Nam) và có một trong ba điều kiện:

| Bài | Vì sao đếm |
| --- | --- |
| `ANSWERED`, kể cả đã xoá | AI đã trả lời |
| `PENDING`, chưa xoá, chưa quá 10 phút | đang giữ chỗ |
| Xoá một lượt còn hiệu lực, đang `PENDING` và đã bắt đầu sinh chữ | Giữ chỗ T-7 cho ngày của `ask_at`, dù sau đó đã qua 10 phút. Giữ `PENDING` trên hàng đã xoá chỉ để đếm; hàng này không còn chạy, không cho thử lại. |

`SKIPPED` và lượt quá hạn trước khi xoá không đếm. Chỉ có `ai_started_at` không đủ để đếm lại. Kiểm thứ tự dưới khoá câu hỏi và bài (§5.15): nếu đã hết hạn khi xử lý xoá, chốt lượt thành `SKIPPED`, xoá `ai_started_at` và hoàn lượt theo mã **trước** khi ghi xoá. Nếu xoá lúc lượt còn hiệu lực và đã sinh thì giữ T-7, không hoàn sau mốc 10 phút.

**Thứ tự giữ lượt.** Giữ lượt người ở Redis trước giao dịch; trong giao dịch, sau khi khoá câu hỏi, mới đếm trần câu hỏi. Hết trần thì ghi `SKIPPED`, `THREAD_CAP` và hoàn lượt người ngay. Staff không giữ lượt người nhưng vẫn chịu trần câu hỏi.

**Hoàn lượt người:**

| Tình huống | Hoàn |
| --- | --- |
| Không lưu được bài; hết trần câu hỏi | có |
| Nhà cung cấp lỗi sau lần thử cuối; hết trần hệ thống | có |
| Xoá khi lượt còn hiệu lực, chưa bắt đầu sinh chữ | có |
| Xoá khi lượt còn hiệu lực, đã bắt đầu sinh chữ (T-7) | không, kể cả sau mốc 10 phút |
| Lượt `PENDING` đã quá 10 phút trước khi xoá hoặc thử lại, hoặc vẫn còn bài | có, kể cả đã bắt đầu sinh chữ; chốt `SKIPPED`, xoá `ai_started_at`, hoàn theo mã trước khi nhận lượt mới |
| Câu trả lời rỗng (TLR-21) | không; `ai_started_at` giữ nguyên, `Thử lại` trừ một lượt mới |
| Ngoài phạm vi, dưới sàn, không có tài liệu | không |

Worker quét định kỳ theo lô các bài **chưa xoá** còn `PENDING` và quá hạn. Dưới khoá, kiểm lại mã lượt và hạn trước khi chốt, không cần việc ban đầu còn trong hàng hay ai bấm thử lại. Đường xoá, thử lại và worker dùng chung quy tắc chốt; không quét lại hàng đã xoá giữ chỗ T-7.

Khi hoàn, đặt `ai_quota_day = NULL` trong cùng giao dịch đổi trạng thái, lấy ngày **cũ** rồi mới trừ ở Redis. Cập nhật có điều kiện theo `ask_attempt_id` và trạng thái; việc cũ giao lại không hoàn hay thay lượt mới. Hoàn nhiều nhất một lần, giữ giới hạn TLR-20 nếu worker chết giữa commit DB và Redis.

`COMMIT` của giao dịch đăng bài chạy bằng `context.WithoutCancel`: người dùng ngắt kết nối đúng lúc đó không làm máy chủ hoàn lượt của bài đã lưu (TLR-21).

### 5.12 Việc nền và sự kiện

| Tên | Payload | Ghi chú |
| --- | --- | --- |
| việc `thread.ask_ai` (mới) | `{post_id, course_id, ask_attempt_id, quota_group}` | Hàng `ep:thread_ai`. Chỉ chạy đúng lượt còn hiệu lực, đọc lại bài khi chạy; đã xoá hoặc ẩn thì dừng. Hoàn lượt theo 5.11. Nhóm trần lấy từ vai khi nhận bài (S02). Hết trần hệ thống thì `SYSTEM_CAP`, không hoãn sang hôm sau. |
| `thread.ai_answered` (đã có) | thêm `post_id` | đếm lại số câu chờ duyệt |
| `thread.post_decided` (đã có) | không đổi | |

**Hàng riêng `ep:thread_ai` (TLR-14).** Dùng cho cả `thread.answer` và `thread.ask_ai`, 2 consumer, tái dùng `ingest.Queue` với tên hàng truyền vào. Hàng `ep:ingest` hiện chỉ có một worker, nên một tệp PDF lớn làm mọi câu hỏi AI đứng chờ. Không tăng `INGEST_WORKERS`: nhiều PDF cùng lúc dễ hết RAM máy chủ. Worker mới vẫn xử lý tin `thread.answer` còn sót ở `ep:ingest`.

Chọn câu hay nhất không phát sự kiện riêng: nó không đổi gì ở «Hôm nay», và chọn câu AI đang chờ đã phát `thread.post_decided` (TLR-22).

### 5.13 Thông báo (loại và khoá khử trùng)

| Loại | Người nhận | Khoá |
| --- | --- | --- |
| `THREAD_MENTIONED` (mới) | người được tag, lúc đăng và lúc sửa | `reply:{post}`; tag trong nội dung câu hỏi: `thread_new:{thread}` |
| `THREAD_COMMENT_REPLIED` (mới) | người được trả lời | `reply:{post}` |
| `THREAD_REPLY` (đã có) | chủ câu hỏi | giữ `reply:{post}` |
| `THREAD_ASK_ANSWERED` (mới) | người đã tag `@AI` | `ask:{post AI}` |
| `THREAD_BEST` (mới) | tác giả câu được chọn | `best:{post}` |

Ba loại đầu dùng chung khoá cũ `reply:{post}` cho mỗi bài. Khi sửa bài có từ trước, chủ câu hỏi đã nhận chuông không nhận lần nữa; chỉ người mới được tag và chưa từng được báo về bài đó nhận chuông (S13).

Đăng và sửa dùng **cùng** khoá (TLR-8). Nhờ vậy bỏ tag rồi thêm lại không báo lần hai, và người đã được báo vì được trả lời không nhận thêm thông báo khi được tag ở lần sửa sau.

**Thông báo không được làm mất bài (TLR-16).** Phần ghi thông báo nằm trong một savepoint của giao dịch. Lỗi ở đó chỉ lùi savepoint, bài vẫn lưu. Hiện mã nuốt lỗi nhưng Postgres đã đánh dấu cả giao dịch hỏng, nên bài mất theo.

### 5.14 Đường lùi

| Cách lùi | Khi nào |
| --- | --- |
| Lùi ảnh gateway, worker; **giữ** migration | Cách chính. Bản cũ hiện bài trong nhánh thành danh sách phẳng, không dịch dấu tag. Thực hiện theo thứ tự dưới bảng (S16). |
| `goose down` | Chỉ khi chưa có bài trong nhánh, tag, câu hay nhất hay bài có `ask_state`. Có dữ liệu thì `Down` dừng với lỗi rõ ràng, không xoá âm thầm |

**Hạn chế vận hành khi lùi ảnh nhưng giữ `00033` (G7 của lượt rà #198).** Trong thời gian chạy bản cũ, không xác nhận câu AI và không sửa bài. `ThreadKnowledgeSource` cũ có thể lấy nhầm câu AI trong nhánh; `PostEdit` cũ không đặt lại `body_escaped`. Đây là hướng dẫn vận hành, không đổi quyền hay hành vi API.

1. Tắt `@AI` mới, gồm cả `Thử lại`. Việc đã nhận vẫn chạy.
2. Chuyển mọi nguồn phát `thread.answer` mới về `ep:ingest`, kể cả relay xử lý việc mới. Xác nhận không tiến trình cũ hay giao dịch đang dở còn có thể nhận việc mới cho `ep:thread_ai`. Worker mới tiếp tục đọc cả hai hàng.
3. Chuyển hết việc đã nhận còn trong outbox dành cho `ep:thread_ai`, rồi vét tin chờ và tin đang chạy. Chỉ hạ worker sau lần kiểm cuối xác nhận không còn việc đã nhận có thể vào hàng này. Câu hỏi mới đăng trong lúc vét vẫn dùng `ep:ingest`.

Trước khi dựng lại ràng buộc cũ của `forum_threads`, `Down` đổi `QUOTA` → `LLM_UNAVAILABLE` và `OUT_OF_SCOPE` → `LOW_SCORE`, vì ràng buộc cũ không nhận hai lý do này (TLR-15).

Trước khi áp trên máy chủ thật: sao lưu. Trên bản sao lược đồ cũ chạy `Up`, mới thêm dữ liệu thử `QUOTA` và `OUT_OF_SCOPE`; `Down` kiểm hai ánh xạ, rồi `Up` lại. Ghi thời gian khoá bảng. Dùng ca riêng để kiểm `Down` từ chối khi đã có dữ liệu tính năng mới (S07).

### 5.15 Thứ tự khoá (TLR-1)

**Mọi đường ghi khoá hàng `forum_threads` trước, rồi tới các hàng `forum_posts` theo `id` tăng dần.** Đường chỉ nhận `post_id` thì đọc `thread_id` không khoá trước, rồi khoá theo thứ tự trên và kiểm lại bài.

Áp cho: đăng, sửa, xoá, ẩn, bỏ ẩn, báo cáo, xác nhận, sửa, loại câu AI, chọn và bỏ chọn câu hay nhất, `Thử lại`, và lúc worker lưu hoặc chốt lượt quá hạn.

Lý do: hiện xoá, ẩn, loại khoá bài trước, còn sửa câu hỏi khoá câu hỏi trước. Sprint này bắt cả hai cập nhật câu hỏi lẫn bài, nên giữ nguyên thì hai chiều gặp nhau, Postgres huỷ một bên và người dùng nhận lỗi 500. Test chạy song song từng cặp đường ghi (`TestThreadLockOrder`).

## 6. API

Tiền tố `/api/v1/courses/{id}`. Guard `Member` = STUDENT, TA, TEACHER đang `ACTIVE`; `Staff` = TA, TEACHER. ADMIN `403` ở mọi dòng. Lỗi chung không nhắc lại: `401`, `403` (guard), `409 COURSE_ARCHIVED` cho mọi đường ghi.

### 6.1 Danh sách đường

| # | Đường | Quyền | Trả | Lỗi riêng |
| --- | --- | --- | --- | --- |
| 1 | `POST /threads/{tid}/posts` (đổi) | `Member` | `201` `ThreadPost` | `404`; `409 REPLY_TARGET_GONE`, `EXAM_IN_PROGRESS`; `422 PII_DETECTED`, `CRISIS_SUPPORT`, `MENTION_INVALID`; `429 RATE_LIMITED`; `503 POST_CHECK_UNAVAILABLE` |
| 2 | `GET /threads/{tid}` (đổi) | `Member` | `200` `ThreadView` theo nhánh | `404`; `422 INVALID_CURSOR` |
| 3 | `GET /posts/{pid}/replies?cursor=&limit=` (mới) | `Member` | `200 {items, next_cursor}` | `404` khi câu hỏi không thấy được, `pid` không phải bài cấp đầu, hoặc nhánh không còn trả lời nào người đọc thấy được. Đầu nhánh đã xoá hoặc ẩn **vẫn** đọc tiếp được (TLR-7) |
| 4 | `PUT /threads/{tid}/best-answer` (mới) | `Staff` | `200 {best_answer, version}` | `404`; `409 VERSION_CONFLICT`, `POST_STATE_CONFLICT` |
| 5 | `DELETE /threads/{tid}/best-answer?version=` (mới) | `Staff` | `204` | `404`; `409 VERSION_CONFLICT` |
| 6 | `POST /threads/mentionable` (mới) | `Member` | `200 {items, ai}` | `404`; `422`; `429 RATE_LIMITED` |
| 7 | `POST /posts/{pid}/ask-ai/retry` (mới) | `Member`, chỉ người đã tag | `202` `ThreadPost` | `403`; `404`; `409 POST_STATE_CONFLICT` (kể cả công tắc tắt), `EXAM_IN_PROGRESS`; `429 DAILY_LIMIT_REACHED`, `RATE_LIMITED`; `503` khi Redis lỗi hoặc không tra được khoá thi (S28) |
| 8 | `POST /threads`, `PUT /threads/{tid}`, `PUT /posts/{pid}` (đổi) | như hiện nay | như hiện nay | thêm `422 MENTION_INVALID`, `503 POST_CHECK_UNAVAILABLE`; hai đường `PUT` thêm `409 EXAM_IN_PROGRESS`, `EDIT_LOCKED_BEST`; `PUT /posts/{pid}` thêm `409 EDIT_LOCKED_VERIFIED` (TLR-18) |
| 8a | `POST /threads/precheck`, `POST /threads/similar-confirmed` (đổi) | như hiện nay | như hiện nay | nhận thêm `mentions` để đọc đúng dấu (TLR-10) |
| 9 | `GET /threads` (đổi) | `Member` | thêm trường, 6.6 | |

Đường 1 và 8 (`POST`) bắt buộc `Idempotency-Key` như hiện nay. Đường 4, 5, 7 an toàn khi gửi lại nên không cần khoá.

### 6.2 Đăng bài (đường 1)

```json
{ "body": "@{1} xem giúp mình, @{ai} cho ví dụ đi",
  "reply_to_id": "…",
  "mentions": [ { "slot": 1, "member_id": "…" } ],
  "ask_ai": true,
  "redact": false }
```

- `reply_to_id` bỏ trống = bình luận cấp đầu. Máy khách **không** gửi đầu nhánh; máy chủ tự suy ra.
- `member_id` là `enrollments.id`, lấy từ đường 6. Không nhận `user_id`.
- Trong bình luận/trả lời mới, chỉ tag AI do bộ chọn tạo với `ask_ai: true` mới yêu cầu AI. `POST /threads` và đường sửa `PUT` không nhận `ask_ai`. Khi sửa bài đã tag AI, có thể giữ token cũ để hiện đúng, nhưng không tạo lượt mới. Dấu AI mới gõ/dán phải thoát như chữ thường.

Ví dụ `POST` → `GET` → `PUT` với `body` sau (dạng JSON):

```json
{ "body": "\\\\ \\@{1} @{1} \\@{ai} @{ai}",
  "mentions": [{ "slot": 1, "member_id": "…" }],
  "ask_ai": true }
```

`GET` trả đúng chuỗi `body` đã thoát cùng thông tin tag; giao diện dựng một dấu `\`, chữ `@{1}`, tag người số 1, chữ `@{ai}` và tag AI thật. Khi lưu qua `PUT`, giữ cùng quy ước `body` và `mentions`, không gửi `ask_ai`. Tag AI cũ không tạo việc lần hai.

Thứ tự xử lý:

| Bước | Việc | Dừng với |
| --- | --- | --- |
| 1 | Câu hỏi thấy được; lớp chưa lưu trữ | `404`, `409` |
| 2 | Độ dài 1–8.000 ký tự trước khi thoát, tính cả ký tự của token tag; không đếm ký tự chỉ thêm để thoát (§5.7) | `422` |
| 3 | Khủng hoảng | `422 CRISIS_SUPPORT` |
| 4 | Khoá giờ thi | `409 EXAM_IN_PROGRESS` |
| 5 | Giới hạn phút | `429` |
| 6 | Tag: mỗi mục trong `mentions` phải có dấu tag chưa thoát `@{slot}` theo §5.7; `slot` 1–5; mỗi người một số; người `ACTIVE` của lớp, hoặc đã được tag sẵn trong bài đang sửa | `422 MENTION_INVALID` |
| 7 | Tường lửa: luật, rồi cổng `THREADS_PRECHECK` (3.2) | `422 PII_DETECTED`, `503 POST_CHECK_UNAVAILABLE` |
| 8 | Giữ lượt AI của người nếu có `ask_ai` | không dừng; hết lượt thì ghi `SKIPPED` |
| 9 | Một giao dịch: khoá câu hỏi, rồi đầu nhánh và bài đích (5.15); đếm trần câu hỏi; lưu bài, tag, việc nền, outbox; thông báo trong savepoint | `409 REPLY_TARGET_GONE` |
| 10 | Giao dịch hỏng thì hoàn lượt | |

Khủng hoảng đứng **trước** khoá giờ thi để người cần giúp luôn nhận được lời hỗ trợ, cùng thứ tự với chat riêng. Đường đăng câu hỏi hiện làm ngược lại, nên đổi theo thứ tự này (T-3). Mọi đường sửa cũng theo bảng này.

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
| `focus` | có khi gửi `focus={post_id}` (mở từ thông báo): trả nhánh chứa bài đó, gồm các trả lời từ đầu nhánh tới bài đó, **tối đa 100**. Giới hạn đã biết: bài đích nằm sau vị trí 100 thì trang mở câu hỏi và mở nhánh, không cuộn tới bài (TLR-7). Bài không còn thấy được → `null`, vẫn `200` |
| `best_answer` | `null` khi chưa chọn; vẫn xuất hiện ở vị trí gốc trong `posts` |

Số câu truy vấn cố định, không theo số nhánh: câu hỏi, bài cấp đầu, 3 trả lời đầu của mọi nhánh trong trang (cửa sổ `row_number`), tag, hậu tố trùng tên, câu hay nhất; thêm một câu nếu có `focus`. Dòng giữ chỗ, `reply_total` và `pending_rest` tính bằng **cùng** điều kiện thấy được của người đọc.

**Tải tiếp và `focus` (S15).** Mỗi lần tải xét quyền hiện tại. Khi biết có bỏ ẩn hoặc đổi quyền đọc, bỏ con trỏ và tải từ trang đầu; không hứa thấy bài nằm trước con trỏ khi còn dùng trang cũ. Ghép nhánh `focus`, `posts` và trang tiếp theo theo ID bài; không nhân bản mục khi đầu nhánh cũng xuất hiện ở trang 2. Con trỏ của nhánh đi từ đoạn đã đọc liên tục, không nhảy qua các trả lời chưa tải.

### 6.4 `ThreadPost`: trường thêm

| Trường | Kiểu | Luật |
| --- | --- | --- |
| `root_id` | `uuid` hoặc `null` | đầu nhánh |
| `body` | `string` | Với bài người dùng còn thấy được, trả dạng đã thoát để dựng lại cả chữ và tag, không trả dạng đã bỏ thoát (§5.7, §6.2). Câu AI và bản Staff sửa câu AI trả chữ thường. |
| `reply_to` | `{id, kind, full_name, suffix, gone}` hoặc `null` | Bài đích không còn thấy được thì chỉ trả `{id, gone: true}`. |
| `gone` | `"DELETED"`, `"HIDDEN"` hoặc `null` | Dòng giữ chỗ chỉ trả `id`, `gone`; ở đầu nhánh thêm `replies`, `reply_total`, `replies_cursor` và `pending_rest` (chỉ Staff). `replies` cũng lọc theo quyền. Không có tên, nội dung, tag, bài đích, trạng thái AI, lý do ẩn hay trường dùng để thao tác. |
| `mentions` | `[{slot, full_name, suffix, role, is_me}]` | `member_id` chỉ có khi bài là của người đọc, để sửa lại được. Phản hồi `201` của đường 1 và `POST /threads` **không** có `full_name`, `suffix` trong `mentions`, vì lớp idempotency lưu nguyên phản hồi; máy khách vừa gửi nên đã biết tên (TLR-17) |
| `ask` | `{state, notice, can_retry}` hoặc `null` | `PENDING`, `ANSWERED`: mọi người thấy. `SKIPPED`: chỉ người đã tag và Staff, người khác nhận `null`. `notice` là `OUT_OF_TURNS`, `NOT_FOUND`, `UNAVAILABLE`. Staff có thêm `skip_reason` |
| `is_best` | `bool` | |
| `author.suffix` | `"A"`, `"B"`… hoặc `null` | |

Khi nào có dòng giữ chỗ: bài cấp đầu đã xoá, đang ẩn với người đọc, hoặc là câu AI đã loại, **và** nhánh còn ít nhất một trả lời người đọc thấy được. Không còn thì bài biến mất khỏi `posts`. Câu AI đã loại trả `gone: "HIDDEN"` cho sinh viên. Trả lời trong nhánh không bao giờ để lại dòng giữ chỗ.

Dùng cùng phép chiếu theo quyền đọc ở chi tiết, `focus`, bản sao câu hay nhất và trang tải tiếp. Trả `best_answer: null` nếu người đọc không thấy câu đã chọn; không để bản sao thay thế phép chiếu. Khi trả `reply_to` của bài còn hiện mà bài đích đã mất với người đọc, chỉ giữ ID đích và `gone`, không mang tên hay tag của bài đích (S08).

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

**Đường 7.** Sau kiểm quyền, nếu công tắc tắt thì trả `409 POST_STATE_CONFLICT`, không giữ lượt, không tạo việc. Nếu bật, chỉ nhận khi `SKIPPED` với lý do cho thử lại hoặc lượt `PENDING` đã quá 10 phút (chốt và hoàn lượt cũ trước). `PENDING` còn hiệu lực trả `202` như đã nhận. Dưới khoá, chỉ thay lượt nếu mã cũ còn khớp: cấp `ask_attempt_id` mới, đặt `ask_at`, bỏ `ai_started_at`; nếu yêu cầu khác đã làm rồi, hoàn ngay lượt vừa giữ và trả `202`. Hết lượt mới thì `429`, không mở lượt mới. Trừ giới hạn phút như bình luận (S11, S16).

**Đường 9.** Mỗi hàng thêm `has_best_answer`, `awaiting_staff` và, chỉ cho Staff, `ai_pending_count`. `awaiting_staff` đúng khi câu AI đầu bị bỏ qua vì lý do khác `OUT_OF_SCOPE`; giao diện dùng nó cho nhãn «Đang chờ giảng viên». Câu hỏi `OUT_OF_SCOPE` cũng không được đếm ở «Hôm nay» (`TodayStaffPending`) và ở mục «Trợ lý AI chưa trả lời được» của báo cáo lớp (`InsightThreadQuestions`) (T-8, TLR-12).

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
| `POST_CHECK_UNAVAILABLE` | 503 | «Chưa đăng được, thử lại sau.» |

Dùng lại: `EXAM_IN_PROGRESS`, `VERSION_CONFLICT`, `POST_STATE_CONFLICT`, `EDIT_LOCKED_VERIFIED`, `PII_DETECTED`, `CRISIS_SUPPORT`, `RATE_LIMITED`, `DAILY_LIMIT_REACHED`.

Câu hỏi gốc đã có câu hay nhất: `PUT /threads/{tid}` trả `EDIT_LOCKED_BEST` với câu «Câu hỏi đã có câu trả lời được chọn nên không sửa được.»

### 6.8 Biến cấu hình mới

| Biến | Mặc định | Nghĩa |
| --- | --- | --- |
| `THREAD_ASK_AI_ENABLED` | `false` | Tắt: từ chối `ask_ai: true` với `422 MENTION_INVALID` và đường thử lại với `409 POST_STATE_CONFLICT`; ẩn gợi ý và nút `Thử lại`. Việc đã nhận vẫn chạy; chữ `@{ai}` gõ tay vẫn là chữ thường (S16). |
| `THREAD_ASK_AI_PER_THREAD_DAILY` | `10` | trần câu `@AI` mỗi câu hỏi mỗi ngày, đếm trong DB (5.11); `0` = không trần |

Trần 5 người, 3 trả lời đầu, 8 gợi ý, 30 lần tìm mỗi phút là hằng trong mã, không thành biến.

## 7. Giao diện

Route `/threads`, `/threads/[id]`; `Page kind="read"` giữ như hiện nay. Không route mới, không modal mới.

### 7.1 Trang chi tiết, thứ tự từ trên xuống

| Vùng | Nội dung | Ghi chú |
| --- | --- | --- |
| 1. Câu hỏi | tên, vai nếu là Staff, thời gian, nội dung | vai là phần thêm (FR-7) |
| 2. Câu trả lời hay nhất | nhãn xanh «Câu trả lời hay nhất», người viết, nội dung, nguồn, `Xem trong thảo luận` | chỉ có khi đã chọn; nằm cùng `Panel` với câu hỏi, cách bằng một đường kẻ 1 px |
| 3. Thảo luận | bình luận cấp đầu, mỗi bình luận kèm nhánh | `Tải thêm` ở cuối khi còn trang |
| 4. Ô `Bình luận` | như hiện nay | ở cuối danh sách |
| 5. Câu hỏi tương tự | như hiện nay | |

```
Nguyễn An · 10:20                                        ⋯
Hàm băm khác mã hoá ở điểm nào?
Trả lời

    Trần Bình · Giảng viên · 10:31                       ⋯
    Trả lời Nguyễn An
    Băm là một chiều…
    Trả lời

    Lê Chi · 10:40                                       ⋯
    @AI cho mình một ví dụ với SHA-256
    Trợ lý AI đang trả lời
    Trả lời

    Xem thêm 5 trả lời · 1 chờ xác nhận
```

Tên trong khung trên là ví dụ. «· 1 chờ xác nhận» chỉ Staff thấy.

### 7.2 Từng thành phần

| Thành phần | Luật |
| --- | --- |
| Lùi nhánh | `--ep-space-6` ở ≥ 720 px, `--ep-space-4` ở 375 px. Chỉ lùi, không kẻ dọc: đường kẻ dọc 1 px đang dành cho câu AI |
| «Trả lời {tên}» | dòng `meta`, chỉ hiện khi trả lời một bài **trong** nhánh; trả lời thẳng đầu nhánh thì không hiện. Bấm thì cuộn tới bài đó |
| `Trả lời` | nút chữ dưới nội dung, vùng chạm 44 px. Không hiện ở dòng giữ chỗ, câu AI đã loại, lớp lưu trữ |
| Ô trả lời | mở tại chỗ dưới bài được bấm; một ô tại một thời điểm; nút chính `Đăng`, nút phụ `Huỷ`. `Huỷ` đóng ô, giữ nháp. Khoá nháp `thread:{course}:{thread}:reply:{post}` |
| Tag trong bài đã đăng | chữ đậm, màu `--ep-ink`, không nền, không liên kết. Tag chính mình và `@AI` cùng kiểu |
| Bài mở từ chuông | vạch màu mực (`--ep-ink`) 1 px bên trái; cuộn tới và đặt tiêu điểm. Với câu AI thì vạch mực thay vạch của câu AI. Không dùng đỏ: từ Sprint 11.5 đỏ chỉ còn nghĩa nút chính, khẩn, lỗi, xoá (PM quyết 14/12, Q-UI-13 của FEAT-ui-refresh) |
| Chọn câu hay nhất | mục trong menu `⋯`: `Chọn câu hay nhất`; câu AI đang chờ: `Xác nhận và chọn`; câu đang được chọn: `Bỏ chọn`. Không thêm nút nổi cho mỗi bài. Sau khi bỏ chọn có dòng `Hoàn tác` (chọn lại). Sau `Xác nhận và chọn` thì **không** có `Hoàn tác`, vì xác nhận không tự gỡ |
| Nhãn ở danh sách | «Đã có câu trả lời» màu xanh, thay nhãn AI. Staff thấy thêm «n chờ xác nhận» |
| Câu AI (PM quyết 14/12, Q-UI-4, Q-UI-5 của FEAT-ui-refresh) | người viết ghi «Trợ lý AI». Câu chưa duyệt: sinh viên thấy «Chờ giảng viên xác nhận», Staff thấy «Chờ xác nhận». Nhãn và tên này do Sprint 11.5 làm trước ở câu AI đầu; Sprint 12 dùng lại cho câu AI trong nhánh, không tạo nhãn mới |
| Vai ở danh sách | sau tên: «Giảng viên», «Trợ giảng»; sinh viên không ghi |

### 7.3 Ô nhập có tag

Dùng chung cho câu hỏi, bình luận, trả lời, sửa bài. Là primitive **mới** `MentionTextarea` ở `frontend/src/shared/ui/`, bọc `Textarea` sẵn có. Không thêm thư viện.

| Việc | Luật |
| --- | --- |
| Chữ trong ô | Hiện «@Họ Tên». Ô nhập nhớ vùng tag do bộ chọn tạo. Gửi và kiểm theo §5.7; dấu trùng do gõ/dán không chiếm số slot. |
| Sửa vào giữa một tag | tag trở lại chữ thường, và được kiểm như tên gõ tay |
| Xoá lùi ở cuối tag | xoá cả tag |
| Nháp | Lưu chữ và tag theo §5.7, kèm bảng tên và `member_id`; tải lại giữ nguyên cả tag thật lẫn dấu do người dùng gõ/dán. |
| `Chuyển sang chat riêng` | đổi tag thành họ tên rồi mới chuyển. Chat riêng tự che tên khi gửi AI |
| `Ẩn thông tin rồi đăng` | giữ tag hợp lệ, chỉ ẩn phần bị phát hiện |
| Danh sách gợi ý | nằm ngay dưới ô nhập, rộng bằng ô; tối đa 8 dòng, mỗi dòng 44 px: họ tên, hậu tố, vai. `@AI` đứng đầu khi được bật |
| Ở 375 px | nằm **trên** ô nhập để bàn phím không che |
| Bàn phím | `combobox` và `listbox` như `CommandPalette`; mũi tên, `Enter`, `Tab` chọn, `Esc` đóng. `Enter` không gửi bài khi gợi ý đang mở |
| Thời điểm tìm | 200 ms sau phím cuối; huỷ yêu cầu cũ |
| `@AI` trong ô sửa | không gợi ý; dựng được tag cũ từ `body` đã thoát, không tạo lượt mới khi lưu |
| `@AI` trong ô câu hỏi mới | chữ thường, vì AI vốn trả lời câu hỏi mới |

### 7.4 Trạng thái

| Trạng thái | 1440 px và 375 px |
| --- | --- |
| Đang tải trang | `Skeleton` trong cùng `Panel`, như hiện nay |
| Đang tải thêm | nút `Tải thêm` khoá; nội dung cũ giữ nguyên |
| Lỗi tải trang | `InlineNotice` và `Thử lại` |
| Lỗi tải thêm | dòng lỗi tại nút, `Thử lại` |
| Chưa có bình luận | chỉ có ô `Bình luận`, không câu trống |
| Đang kiểm khi đăng | nút `Đăng` khoá; quá 800 ms thì ghi «Đang kiểm tra» |
| Đang thi | mọi ô khoá với một câu ở ô `Bình luận`; nút `Trả lời`, `Sửa` ẩn |
| AI đang trả lời | «Trợ lý AI đang trả lời», không vòng xoay |
| AI không trả lời | một trong ba câu ở 5.5, kèm `Thử lại` khi được |
| Mất mạng | dải mất mạng chung; nháp giữ |
| Lớp lưu trữ | chỉ đọc, không ô nhập, không menu ghi |
| Dòng giữ chỗ | chữ `--ep-ink-3`, không menu, không nút |

Khung ngang ở 375 px, sau Sprint 11.5: lề trang 16 px, không khung, lùi nhánh 16 px, nên phần chữ của trả lời còn khoảng 327 px. Không tràn ngang, kể cả khi bài có bảng hoặc khối mã (cuộn trong khối).

### 7.5 Cập nhật

- Có bài của **mình** đang `PENDING`: tải lại mỗi 3 giây, dừng khi xong hoặc sau 2 phút. Quá 10 phút thì máy chủ trả «Trợ lý AI chưa trả lời được», hiện ở lần tải sau. Tab ẩn thì ngừng.
- Không cập nhật trực tiếp khi người khác đăng. Tải lại khi tab lấy lại tiêu điểm như hiện nay. Nếu biết có bỏ ẩn hoặc đổi quyền đọc, làm mới từ trang đầu theo §6.3.
- Đăng trả lời hiện ngay và có thể quay lại; máy chủ từ chối thì ô mở lại với đủ chữ.

### 7.6 Chữ trên giao diện

| Chỗ | Chữ |
| --- | --- |
| Nút | `Trả lời`, `Đăng`, `Huỷ`, `Thử lại`, `Tải thêm` (tải trang sau, theo 11.5), `Xem thêm n trả lời` (mở nhánh), `Xem trong thảo luận` |
| Menu của Staff | `Chọn câu hay nhất`, `Xác nhận và chọn`, `Bỏ chọn` |
| Chuông | «Có người trả lời bình luận của bạn» · «Bạn được nhắc tới trong một câu hỏi» · «Trợ lý AI đã trả lời bạn» · «Câu trả lời của bạn được chọn là hay nhất» |

Không câu mô tả, không tooltip mới. Nút `⋯` giữ tên cho trình đọc màn hình.

### 7.7 Thông báo

Loại và khoá ở 5.13. Liên kết: `/threads/{id}?post={post}`; trang đọc `post` rồi gọi API với `focus`. Câu hỏi không có bài đích thì bỏ tham số.

| Sự kiện | Người nhận chuông, theo thứ tự |
| --- | --- |
| Bình luận cấp đầu mới | người được tag; rồi chủ câu hỏi |
| Trả lời mới | người được tag; rồi người được trả lời; rồi chủ câu hỏi |
| Câu hỏi mới có tag | người được tag |
| Sửa bài, thêm người | người mới được thêm và chưa từng được báo về bài đó (TLR-8) |
| AI trả lời trong nhánh | người đã tag; Staff theo thông báo gộp sẵn có |
| Staff xác nhận, sửa câu AI trong nhánh | người đã tag |
| Câu được chọn | tác giả |

Mỗi người một chuông cho một bài; không ai được báo về việc của chính mình; người không còn `ACTIVE` không được báo. Câu AI là bài đích thì không có người được trả lời.

**Thư gửi chủ câu hỏi (PO và Tech Lead chốt 14/12/2026):**

| Sự kiện thư | Khi gửi |
| --- | --- |
| `REPLY` | Người khác đăng bình luận cấp đầu. Chủ được tag trong cùng bình luận vẫn chỉ nhận một thư. |
| `VERIFIED`, `CORRECTED` | Staff xác nhận hoặc sửa câu AI đầu, kể cả khi chọn câu AI đang `PENDING` làm hệ thống xác nhận câu đó. Không gửi thêm khi câu đã duyệt chỉ được chọn, bỏ chọn hoặc chọn lại. |

Không thư cho bài trong nhánh con, kể cả khi Staff duyệt; không thư khi AI mới sinh câu, `REJECT`, chỉ có tag hoặc người dùng tự tạo sự kiện cho mình. Chỉ gửi nếu chủ còn `ACTIVE`, email đã xác minh và bật `notify_answer_by_mail`; chống trùng theo `post:event:user`. Các điều kiện thư không thay đường chuông.

### 7.8 Khớp với Sprint 11.5

Sprint 11.5 (`FEAT-ui-refresh`) sửa màn này trước, ở PR-04. Phần giao diện của Sprint 12 chỉ bắt đầu khi **PR-04 đã lên `main`**.

| Điểm | Theo 11.5 | Ở Sprint 12 |
| --- | --- | --- |
| Khung | một `Panel`, các phần là `PanelSection`, cách bằng đường kẻ 1 px; < 720 không khung | «Câu trả lời hay nhất» là **một `PanelSection`** ngay sau câu hỏi. Không thêm `Panel` |
| Thứ tự | câu hỏi · các bài trả lời · «Bình luận» · «Câu hỏi tương tự» | chèn «Câu trả lời hay nhất» vào vị trí thứ hai; còn lại giữ |
| Đỏ | nút chính, khẩn, lỗi, xoá | mỗi màn một nút đỏ. Ô «Bình luận» luôn mở nên `Đăng` ở đó là nút đỏ; khi đang mở ô trả lời thì `Đăng` của ô trả lời đỏ, nút ở ô «Bình luận» về dạng phụ |
| Xanh | đã xác nhận | nhãn «Câu trả lời hay nhất», «Đã có câu trả lời» |
| Nút trong bài | `Button` cỡ `sm`: 32 px, cảm ứng 44 | `Trả lời`, `Xem thêm n trả lời`, `Thử lại` |
| Hàng danh sách | cả hàng là một liên kết, có `›`, cắt 2 dòng | nhãn mới nằm ở dòng meta, không làm hàng cao thêm |
| Vạch trái của bài AI | 1 px: `rule` khi chờ, xanh khi đã xác nhận | dùng lại cho câu AI trong nhánh |
| Người viết, nhãn | «Trợ lý AI»; hai nhãn chờ theo vai, qua `answerLabel(state, staff)` | dùng đúng hàm đó |
| Cỡ chữ | nội dung 16, phụ 14, meta 13 | tên 16 / 500; «Trả lời {tên}» và thời gian là meta |
| Ngày giờ | `formatWhen` | như vậy |
| Khoá tìm trong test | giữ `data-part` cũ | thêm `best-answer`, `branch`, `reply`, `mention-list` |
| Thành phần mới | khai báo ở `/dev/ui` và `registry.ts` | `MentionTextarea` |
| Cổng máy | `ui-antipatterns.sh` bản mới, K1–K10 | trong G6 của plan |
| Ảnh mốc | thêm `thread-detail` sau PR-03 | lấy lại ảnh này và `threads` ở mỗi đợt, duyệt theo plan 11.5 mục 5 |

## 8. Phi chức năng

| Nhóm | Yêu cầu | Cách kiểm |
| --- | --- | --- |
| Đọc | `GET /threads/{tid}` p95 ≤ 300 ms với 200 bài, 40 nhánh; số truy vấn cố định | k6, `EXPLAIN`, đếm truy vấn trong test |
| Ghi | p95 ≤ 500 ms, **không kể** thời gian của cổng riêng tư (Jev tối đa 800 ms; model sinh chữ tối đa 6 giây) | k6, cổng tắt |
| Gợi ý | p95 ≤ 300 ms với lớp 1.000 người | k6 |
| Chuông | ≤ 5 giây | test tích hợp |
| AI | câu trả lời hiện trong 5 giây sau khi lưu; không chờ việc trích PDF (TLR-14) | QC kiểm tay; test tích hợp chạy cùng lúc với một việc nạp tệp |
| Lời gọi mỗi lượt `@AI` | ≤ 1 decision, ≤ 1 nhúng câu gốc, ≤ 1 lần sinh câu trả lời; khi bật viết lại theo [D47(1)](../../DECISIONS.md), thêm ≤ 1 lượt viết lại và ≤ 2 lượt nhúng, cùng làn `NEAR_REALTIME`; thử lại khi lỗi tối đa 3 lần trong hiệu lực lượt; đầu vào đổi giữa chừng thì sinh lại tối đa một lần (TLR-18, S11–S12) | đếm ở nhà cung cấp giả |
| Làn | mọi lời gọi của `@AI` ở `NEAR_REALTIME`, kể cả decision (T-2; phần decision làm ở US-TH-08) | đọc `llm_audit` |
| Chi phí | không tăng trần: 55 sinh viên × 5 lượt = 275 lượt sinh chữ mỗi ngày | tính |
| Trần decision | riêng; mức cụ thể lấy từ số đo D1 (Q-TH-17); cảnh báo ADMIN ở 80 % và khi hết (3.2) | `TestDecisionQuotaAlert` |
| Riêng tư | không họ tên **sinh viên**, MSSV, email, `member_id` trong lời gọi ra ngoài, trong log, trong URL. Giới hạn đã biết: tên Staff do người dùng gõ tay không được che (L-5, TLR-26) | test chặn yêu cầu, quét log |
| Lưu tên | không bảng nào **của Threads** (`forum_*`) lưu họ tên người được tag (TLR-17) | quét các bảng `forum_*` |
| Đồng thời | một thứ tự khoá cho mọi đường ghi (5.15) | `TestThreadLockOrder` |
| Idempotent | đăng bài theo `Idempotency-Key`; việc AI theo chỉ mục duy nhất | chạy song song |
| Phân trang | con trỏ ở cả hai tầng; không `OFFSET` | |
| Không trạng thái | hạn mức, giới hạn phút ở Redis | |
| Cache | không cache phía máy chủ cho trang câu hỏi | |
| Truy cập | dùng được hết bằng bàn phím; tên nút đọc được; tương phản theo `DESIGN.md` | axe, QC kiểm tay |

Số đo phải ghi cỡ mẫu và cấu hình. Chưa có số thì ghi «chưa đo».

## 9. Kiểm thử

### 9.1 Kiểm tự động và kiểm tay

| Tầng | Tên | Phủ |
| --- | --- | --- |
| Migration | `up` → `down` → `up` trên bản sao; `down` từ chối khi có dữ liệu; chạy được khi có `QUOTA`, `OUT_OF_SCOPE` (TLR-15) | 5.1, 5.14 |
| DB | `TestReplyBranchGuard`: cấp ba, cha khác câu hỏi, cha khác lớp, đổi cha sau khi chèn | 01: 2, 9 |
| Tích hợp | `TestThreadLockOrder`: chạy song song từng cặp đường ghi, không lỗi `40P01` (TLR-1) | 5.15 |
| Tích hợp | `TestThreadPagingNoGap`: giao dịch chờ khoá (TLR-5); `focus` con 8/12, đầu nhánh ở trang 2, thay quyền giữa trang; không trùng, đọc đủ sau làm mới (S15) | 01, 02 |
| Tích hợp | `TestReplyCountRecount`: ẩn rồi xoá, loại rồi ẩn, bỏ ẩn (TLR-6) | 5.10 |
| Tích hợp | `TestNotifyFailureKeepsPost`: tiêm lỗi ở lệnh chèn thông báo (TLR-16) | 02: 8 |
| Tích hợp | `TestReply*`, `TestReplyNotify`, `TestOneEventOneNotification`: quyền dòng giữ chỗ ở mọi góc đọc; bài cũ đã báo chủ, sửa tag chủ và người mới thì chỉ báo người mới (S08, S13) | 01, 02 |
| Tích hợp | `TestBestAnswer*`, gồm lỗi tiêm giữa hai phần của giao dịch | 03 |
| Tích hợp | `TestMention*`: vòng POST → GET → PUT ở §6.2; dấu gõ/dán trùng slot, nhắc lại người, nháp, bài cũ không tag, độ dài 8.000/8.001 trước thoát (S14). Giữ kiểm mã có đuôi 12 chữ số và đổi chỗ tag. | 04 |
| Đơn vị | `TestMentionPersonalRule`: bộ câu hai chiều (TLR-3) | 04: 10, 12 |
| Tích hợp | `TestAskAI*`: giữ ca giao lại, song song, hoàn lượt, Redis lỗi, bài ẩn lúc chờ, đổi chữ và câu rỗng. So xoá sau hết hạn với xoá lúc còn hiệu lực đã sinh: trần không vượt 10, lượt người hoàn đúng, worker chốt cả khi việc thất lạc, giao lại không tác dụng. Tắt rồi thử lại; đăng câu hỏi mới ngay sau lần kiểm hàng rỗng, tin mới chỉ đi `ep:ingest` (S11, S16). | 05 |
| Tích hợp | `TestManyAI*`: tri thức, đếm, sửa câu hỏi, câu hỏi tương tự; ẩn, tự ẩn, bỏ ẩn, xoá bài người đã tag, kiểm mục tri thức và truy xuất (S10) | 06 |
| Đợt 0 | các test ở `SRS-DOT-0.md` mục 4 | 08, 09 |
| Tích hợp | `TestPostCheckUnavailable`: `FAIL_CLOSED` trả `503`, không `pii_events`, không báo riêng tư (TLR-4) | 01: 16 |
| Kiến trúc | `TestForumBodyReadersRender`: mọi truy vấn đọc `body` đi qua hàm 5.7 | 5.7 |
| Kiến trúc, đã có | `TestAllWritePathsUseFirewall`, `TestNotificationsOnlyViaNotify`, `TestForumQueriesFilterHidden`, `TestDecideCallersAllowlist` | phải còn xanh |
| Quyền | `TestThreadDiscussionRBAC`: từng đường mới × sáu loại người | 07: 8 |
| Hợp đồng | `internal/contract` kiểm HTTP thật mọi mã phản hồi theo `openapi.yaml`, gồm cả hai nguyên nhân `503` ở đường 7 (S26, S28) | 6 |
| F4 (S27) | QC kiểm tay bằng trình duyệt omp ở cả 1440 và 375 px, đủ đường chính và từng nhánh lỗi. Giữ `threads.spec.ts` cũ xanh trong CI. Unit/integration test cùng PR; không viết hay chạy E2E mới. | 07: 2, 3 |
| Tải | `benchmarks/load/threads-detail.js` | 8 |

### 9.2 Bộ đo `@AI`

Theo US-TH-07 AC4–AC9. Nhãn phải ghi nguyên văn: «nhãn do agent gán, PM (agent) quyết câu khó, chưa có người soát». Mặc định chạy với nhà cung cấp giả; chạy thật một lượt trước khi bật.

### 9.3 Dữ liệu mẫu

Theo US-TH-07 AC1, ở lớp demo, qua `scripts/seed.mjs`. Mọi tên là tên mô phỏng (D44). `seedtool` dời cả câu hỏi và mọi bài của nó **cùng một khoảng** thời gian; hiện nó rải từng bài, nên trả lời có thể có trước bài cha (TLR-25).

## 10. Câu hỏi mở, quyết định, và sửa tài liệu nền

### 10.1 Quyết định của PM cho SRS này (2026-12-13)

| # | Nội dung | Trả lời |
| --- | --- | --- |
| T-1 | Cổng D2 hỏi nhiều câu trong một lời gọi, nên hợp đồng `Cascade` phải đổi | D2a làm phần nhiều câu; US-TH-08 làm phần nguyên nhân |
| T-2 | Làn của lời gọi decision từ worker | cho phép `NEAR_REALTIME` |
| T-3 | Kiểm khủng hoảng trước khoá giờ thi khi đăng câu hỏi | đồng ý |
| T-4 | Câu AI đầu cũng qua cổng D2 | có |
| T-5 | `ALTER` hai bảng `forum_*` là ngoại lệ có chủ ý | đồng ý |
| T-6 | Cổng phân vân, cần hỏi model sinh chữ nhưng hết trần hệ thống | PM: đồng ý. Chỉ dùng luật, vẫn đăng |
| T-7 | Xoá bài **trong lúc** AI đang sinh chữ: US-TH-05 AC17 hoàn lượt, còn Q-TH-11 chỉ hoàn khi xoá trước khi AI chạy. Hoàn cả hai thì tag rồi xoá liền là gọi AI không mất lượt | PM: **không** hoàn khi AI đã bắt đầu sinh chữ. US-TH-05 AC17, E16 |
| T-8 | Câu hỏi mới bị cổng D2 coi là ngoài phạm vi có thành việc của Staff không | PM: **không**. US-TH-06 AC8, US-TH-05 AC24 |

### 10.2 Dòng cần sửa ở tài liệu nền

PM sửa khi sprint bắt đầu. BA không sửa thẳng các tệp này.

| Tệp | Cũ | Mới |
| --- | --- | --- |
| `FLOWS.md` F4 bước 4 | «AI trả lời kiểu Socratic kèm nguồn, ghi `Chờ xác nhận`» | «AI trả lời kèm nguồn, sinh viên thấy `Chờ giảng viên xác nhận`: câu khái niệm thì đầy đủ, xin lời giải thì chỉ gợi ý hướng làm; ngoài phạm vi lớp thì không trả lời → 4b. cả lớp bình luận, trả lời nhau theo nhánh một cấp, tag người, tag `@AI` để hỏi tiếp» |
| `FLOWS.md` F4 bước 5 | «→ `Xác nhận` / `Chỉnh sửa` / `Loại`» | thêm «; chọn **câu trả lời hay nhất** (chọn câu AI đang chờ = xác nhận câu đó)» |
| `FLOWS.md` F4 bước 7 | «**người đăng được báo** khi có câu trả lời và khi câu trả lời được xác nhận» | «người đăng, người được trả lời, người được tag, người đã tag `@AI` và tác giả câu được chọn được báo; mỗi người một lần cho một việc» |
| `FLOWS.md` F4, đoạn decision | «LLM cũng lỗi → **chặn** (fail-closed) và hiện hộp thoại hai lối» | «decision (Jev) hết lượt → chỉ dùng luật, vẫn đăng; decision lỗi → LLM `Structured`, LLM cũng lỗi → **chặn**, báo «Chưa đăng được, thử lại sau», không hiện hộp thoại hai lối» |
| `FLOWS.md` F4 nhánh | – | thêm: đang thi thì khoá đăng câu hỏi, bình luận, trả lời và sửa; bài cha bị xoá thì giữ chỗ; hết lượt AI thì bài vẫn đăng |
| `FLOWS.md` F4 | «`threads.spec.ts`» | Giữ `threads.spec.ts` trong CI; QC kiểm tay US-TH-07 AC2–3 ở 1440 và 375 px (S27). |
| `PRD.md` M2 dòng 1 | «Giữ luồng Project III (AI Socratic + citation, …)» | «Giữ luồng Project III (AI + citation, …). AI trả lời đầy đủ câu khái niệm, chỉ gợi ý hướng làm khi được xin lời giải» |
| `PRD.md` M2 | – | thêm: «Trao đổi: trả lời theo nhánh một cấp; tag người trong lớp; tag `@AI` trong nhánh (gộp hạn mức với câu hỏi mới); Staff chọn một câu trả lời hay nhất. Không lượt thích, không điểm, không xếp hạng.» |
| `PRD.md` M2 AC | «câu trả lời bị Reject không hiện…» | thêm: «một việc báo mỗi người tối đa một lần; không bảng nào của Threads lưu họ tên người được tag; nội dung gửi AI chỉ có vai» |
| `PRD.md` mục 2, bảng quyền | «Threads: Verify / Correct / Reject» | «Threads: Verify / Correct / Reject, chọn câu hay nhất» |
| `ARCHITECTURE.md` §4 | – | thêm dòng `000NN thread_discussion`: cột nhánh và `@AI` ở `forum_posts`, câu hay nhất ở `forum_threads`, bảng `forum_mentions`, thay `forum_posts_one_ai_key`. Ngoại lệ `ALTER` có chủ ý |
| `ARCHITECTURE.md` §5, dòng «Threads (P3)» | sáu đường hiện có | thêm `GET …/posts/{pid}/replies`, `PUT/DELETE …/threads/{tid}/best-answer`, `POST …/threads/mentionable`, `POST …/posts/{pid}/ask-ai/retry`; `GET …/threads/{tid}` trả theo nhánh |
| `ARCHITECTURE.md` §6, dòng `THREADS_PRECHECK` | «**chặn** bài (không lưu), cảnh báo `DECISION_FAIL_CLOSED`» | «Jev hết lượt: chỉ dùng luật; Jev và LLM `Structured` đều lỗi: **chặn**, `503 POST_CHECK_UNAVAILABLE`, cảnh báo `DECISION_FAIL_CLOSED`» |
| `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, hàng Redis Streams | việc AI của Threads đi chung `ep:ingest` | hàng riêng `ep:thread_ai`, 2 consumer, cho `thread.answer` và `thread.ask_ai` |
| `ARCHITECTURE.md` env | – | thêm `THREAD_ASK_AI_ENABLED`, `THREAD_ASK_AI_PER_THREAD_DAILY` |
| `DECISIONS.md` D60 | «đúng ba cổng»; lỗi cả hai thì chặn | sửa cùng việc 8b và D2: provider là Jev thay `gemini-decision-1`, không nhà dự phòng; cổng D2; trần riêng, cảnh báo ADMIN ở 80 % và khi hết; `Cascade` trả nguyên nhân; tôn trọng `NEAR_REALTIME` (TLR-4); phân biệt hết lượt với lỗi thật |
| `DESIGN.md` §14.3 | – | thêm: «Row shows the author role for staff. A chosen answer replaces the AI status with `Đã có câu trả lời`.» |
| `DESIGN.md` §14.4 | «Primary job: understand one discussion and its verified answer.» | «Primary job: understand one discussion, its best answer, and who replies to whom.» |
| `DESIGN.md` §14.4 | «Thread content first.» | «Thread content first, then the chosen answer, then the discussion. Replies indent exactly one level; three show by default. One reply box open at a time.» |
| `DESIGN.md` §14.4 | «overflow `Loại`» | «overflow `Loại khỏi tri thức`, `Chọn câu hay nhất`». Mã đã ghi `Loại khỏi tri thức` từ DEF-R7-12 |
| `design/INTEGRATION.md` | – | thêm primitive `MentionTextarea` |
| `FEAT-private-chat-pii` 4.9.3, US-P3-06 AC20 | khoá giờ thi chỉ áp cho đăng câu hỏi, đứng trước khủng hoảng | áp cho mọi đường đăng và sửa, đứng **sau** khủng hoảng |
| `FEAT-escalation-notify` US-P4-04 AC4, US-P4-06 AC8 | thư cho chủ khi có bình luận hoặc câu AI được xác nhận/sửa | `REPLY` chỉ cho bình luận cấp đầu do người khác đăng; giữ `VERIFIED`/`CORRECTED` của câu AI đầu. Điều kiện và khử trùng theo §7.7; không đổi luật chuông. |

## 11. Truy vết

| PRD | FLOWS | Story | FR | Test chính |
| --- | --- | --- | --- | --- |
| M2 | F4 bước 3, kiểm duyệt | US-TH-01a, US-TH-01b | FR-1…FR-7, FR-27 | `TestReply*`, `TestThreadLockOrder`, `TestThreadPagingNoGap`, `TestPostCheckUnavailable`, kiểm tay trả lời |
| M2 | F4 bước 7 | US-TH-02 | FR-8…FR-10, FR-28 | `TestReplyNotify`, `TestOneEventOneNotification`, `TestNotifyFailureKeepsPost` |
| M2 | F4 bước 5–7 | US-TH-03 | FR-11…FR-13 | `TestBestAnswer*`, kiểm tay chọn câu hay nhất |
| M1, M2 | F4 bước 1–2 | US-TH-04 | FR-14…FR-17 | `TestMention*`, `TestForumBodyReadersRender`, kiểm tay tag người |
| M1, M2 | F4 bước 4 | US-TH-05 | FR-18…FR-22, FR-29, FR-30 | `TestAskAI*`, kiểm tay tag `@AI`, bộ đo |
| M2, M14 | F4 bước 5–6, F14 | US-TH-06 | FR-23 | `TestManyAI*`, kiểm tay duyệt nhiều câu AI |
| M2 | F4 | US-TH-07 | FR-24 | QC kiểm tay AC2–3, báo cáo đo |
| M1, M2 | F4 | mọi story | FR-25, FR-26 | `TestThreadDiscussionRBAC`, QC kiểm tay ở 1440 px và 375 px |
