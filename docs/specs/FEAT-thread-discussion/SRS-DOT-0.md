# SRS đợt 0: cổng phạm vi cho Threads, luật hết lượt, trần toàn hệ thống
Phiên bản 1.2 · 2026-12-14 · Trạng thái: **APPROVED (PM 14/12/2026). Được bắt đầu code từ 20:14 ngày 14/12/2026 (UTC+7).** Bản 1.2 bổ sung S06 theo D2a đã merge; xem [sổ quyết định Sprint 12](../../sprints/12/proposals.md).

Chủ dự án dời hai việc vào Sprint 12 ngày 14/12: **D2b** và **C**. Làm trước mọi đợt khác vì `@AI` phụ thuộc.
Yêu cầu: US-TH-08 (D2b), US-TH-09 (C) trong `US.md`. Nguồn: thiết kế D2 của dev (PM duyệt 14/12), kế hoạch hạn mức (b), SRS 3.2.
**Mã đối chiếu:** phần nền `main` @ `4ea50e8a` (#43); S06 theo D2a [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70) @ `378ea6df`. Chỉ đọc mã; Threads chưa có cổng phạm vi đợt 0a.

## 1. Đã có gì, thiếu gì

| Phần | Hiện trạng | Thiếu |
| --- | --- | --- |
| Cổng `Cascade` (`llm/cascade.go`) | trả kết luận và đường đi | **không** trả nguyên nhân, nên hết lượt và lỗi thật đi chung một đường |
| Trần decision | đếm ở Redis `ep:decision:real:{yyyymmdd}`; trần đặt trên web (`daily_call_limit`, #43, đã vào `main`), trống thì 300 | cảnh báo |
| Làn của decision | `decide()` ép mọi làn khác `BATCH` về `INTERACTIVE` | `NEAR_REALTIME` cho worker |
| Cảnh báo ADMIN | `decision.Alerter` chạy ở worker, 5 phút một lần, chỉ có `DECISION_FAIL_CLOSED` | hai mức 80 % và hết |
| Câu AI đầu ở Threads (`thread/answer.go`) | nhúng → tìm tài liệu → sàn → sinh chữ | cổng phạm vi |
| `503 POST_CHECK_UNAVAILABLE` | #47 đã vào `main` (`ffd2b16b`, P-11-166): đăng, sửa câu hỏi và bình luận | kiểm lại |
| Hạn mức người | 30 câu chat, 5 lượt AI Threads mỗi ngày (PR #34) | – |
| Trần hệ thống | chưa có. Nhánh `feat/llm-guardrail` (`8d0d36e5`) có bản dở **chưa biên dịch**, dùng tham khảo được | toàn bộ |

**K9 đã đạt:** D2a (#70, `378ea6df`), #47 (`ffd2b16b`) và Jev (#43, `4ea50e8a`, migration `00032`) đã vào `main`. **K1 đã xong** lúc 20:14 ngày 14/12/2026 (UTC+7). Không bật trần trước khi cả gateway và worker có 0c.
**Không migration, không thư viện mới** ở cả đợt 0.

## 2. D2b

### 2.1 `Cascade` trả nguyên nhân

Hàm dự phòng của người gọi nhận thêm `Cause`, và `Cascade` trả `Cause` cùng đường đi.

| `Cause` | Khi nào |
| --- | --- |
| `NONE` | cổng kết luận được, hoặc cổng tắt |
| `UNSURE` | có trả lời nhưng ở vùng phân vân |
| `QUOTA` | đụng trần riêng trong ngày; hết ngân sách tiền; hoặc mẫu `429` của lượt này thuộc chuỗi đã xác nhận (§2.2) |
| `ERROR` | còn lại: quá 800 ms, `5xx`, mất kết nối, trả lời thiếu, và `429` chưa được xác nhận kéo dài |

- `llm_audit` không đổi cột: `cascade_path` như cũ, `error_kind` = `REAL_DAILY_CAP`, `BUDGET`, `RATE_LIMIT`….
- Hai cổng còn lại (`INJECTION_FLAG`, `CHAT_ROUTING`) bỏ qua `Cause`: hành vi không đổi, có test.
- `QUOTA` không tính vào tỷ lệ của cảnh báo `DECISION_FAIL_CLOSED`.

### 2.2 «429 kéo dài» (S03, S21)

**Một trạng thái Redis cho mỗi cặp provider/model Jev thật.** Mọi caller dùng chung, kể cả gateway và worker. Không dùng map cục bộ. Giữ ngân sách 800 ms hiện có.

**Trước khi gửi (`begin`).** Sau che dữ liệu, kiểm ngân sách, lấy permit và qua breaker, ngay trước HTTP, ghi `begin` có ID riêng và deadline của lượt. Redis kiểm trần riêng, cấp lượt và ghi pending trong cùng thao tác nguyên tử. Không qua bước trước gửi hoặc Redis xác nhận đã hết trần: không tăng đếm; hết trần xác nhận thì trả `QUOTA`. Không xác nhận được `begin`, kể cả mất ACK sau khi Redis có thể đã cấp lượt: 0 HTTP tới Jev, trả `ERROR`, không suy thành `QUOTA`. Phân biệt lượt Redis đã giữ với HTTP thực gửi. `CheckPublish` vẫn đi Structured theo S19, không coi lỗi `begin` là `ErrDailyCap`.

**Khi có kết quả (`finish`).** Redis xử lý nguyên tử theo thứ tự Redis nhận thao tác, không theo thứ tự gửi HTTP. Chỉ kết thúc `begin` hợp lệ còn hạn, đúng ID, một lần. Pending còn hạn không chặn xét mẫu hiện tại và không tự tính là lỗi. Nếu `begin` quá hạn mà không có `finish` đã ghi nhận, bỏ chuỗi `429` nghi vấn trước khi xét mẫu mới. Bỏ qua `finish` muộn hoặc trùng. Dọn pending theo lô có giới hạn, không kéo dài deadline 800 ms. Không TTL cho mốc `429`.

| Kết quả | Xử lý |
| --- | --- |
| `429` hiện tại, chưa có mốc hoặc chưa đủ 10 phút | Lập mốc nếu chưa có; giữ mốc đầu nếu đã có. Lượt hiện tại là `ERROR`. |
| `429` hiện tại cách mốc ít nhất 10 phút | Trả `QUOTA` cho lượt hiện tại nếu Redis xác nhận, không gán `QUOTA` cho lượt khác. Mốc tiếp tục tồn tại qua phút 60. |
| Jev thành công | Xoá mốc. Vẫn gọi Jev khi chuỗi đã đủ điều kiện `QUOTA` để phát hiện hồi phục. |
| `5xx` đã ghi nhận | Không thêm, không xoá mốc; `ERROR`. |
| Không có lần gọi, không có pending quá hạn | Không thêm, không xoá mốc. |
| Không xác nhận được `finish` của `429` | `ERROR`; không dùng đồng hồ hoặc trạng thái cục bộ để suy `QUOTA`. |

### 2.3 Đăng bài ở Threads: bảy tình huống

Bảng này thay bảng ở SRS 3.2. Dòng 5 khác bản 13/12, PM đồng ý 14/12 (Q-TH-18).

| # | Tình huống | Xử lý | Kết quả |
| --- | --- | --- | --- |
| 1 | Cổng tắt cho lớp | chỉ dùng luật | đăng nếu luật cho qua |
| 2 | Jev chắc chắn | theo Jev | đăng, hoặc hộp thoại hai lối |
| 3 | Jev phân vân | `CheckPublish`: tối đa một lần thực gửi mô hình sinh chữ, trong hạn 6 giây | đăng, hoặc hộp thoại hai lối |
| 4 | `QUOTA`: hết trần riêng, hoặc `429` kéo dài | chỉ dùng luật, **không** hỏi mô hình sinh chữ | **vẫn đăng** |
| 5 | `ERROR`, gồm `429` lẻ của Jev | dự phòng như dòng 3 | như dòng 3 |
| 6 | Dòng 3 hoặc 5, dự phòng lỗi | chặn, không retry hay chuyển đích sau khi đã gửi | `503 POST_CHECK_UNAVAILABLE`, «Chưa đăng được, thử lại sau.»; chữ giữ nguyên, không lưu, không `pii_events` |
| 7 | Dòng 3 hoặc 5, `ErrDailyCap` trước khi thực gửi (mục 3) | chỉ dùng luật | **vẫn đăng** nếu luật cho qua (T-6) |

Áp cho mọi đường lưu bài công khai: đăng và sửa câu hỏi, bình luận, trả lời. Luật tất định và khủng hoảng luôn chạy trước; khủng hoảng không bao giờ tới cổng.

Theo [ngoại lệ gateway §4.2](../FEAT-llm-gateway/SRS.md#42-nhà-cung-cấp-ánh-xạ-lỗi-thử-lại) (S19), được bỏ đích hở mạch **trước** khi gửi, không đổi audit, mạch ngắt hay permit. Kiểm bản đã che là lượt mới; không mở lại hạn hoặc thêm lần dự phòng cho lượt cũ.

### 2.4 Cảnh báo ADMIN

| Mức | Khi nào | Loại thông báo | Tiêu đề | Nội dung |
| --- | --- | --- | --- | --- |
| Sắp hết | dùng ≥ 80 % trần riêng | `DECISION_QUOTA_WARN` | «Quyết định nhanh: đã dùng 80 % lượt hôm nay» | «2.410 / 3.000 lượt.» |
| Hết | dùng 100 %, hoặc «429 kéo dài» | `DECISION_QUOTA_OUT` | «Quyết định nhanh: hết lượt hôm nay» | «3.000 / 3.000 lượt.», hoặc «Nhà cung cấp từ chối từ 10:20.» |

- Trong `Alerter.Tick` sẵn có, 5 phút một lần. Số đã dùng = min(bộ đếm, trần), vì bộ đếm vẫn tăng sau khi hết.
- Khoá khử trùng `dec:<loại>:<yyyymmdd>`, ngày theo giờ Việt Nam: mỗi mức tối đa một lần mỗi ngày. Vượt thẳng lên hết thì chỉ gửi «Hết».
- Liên kết `/observability`. Không thư, không màn mới. Mô hình giả (`decision-fake`) thì không báo.

### 2.5 Câu AI đầu đi qua cổng phạm vi

`thread.Service.Answer`, trong việc nền:

```mermaid
flowchart TD
  A[Câu hỏi mới] --> R{Rào an toàn trên bản gốc cho qua?}
  R -- không --> X[SKIPPED]
  R -- có --> B{Luật nhờ làm hộ và sáng tác}
  B -- không phạm hoặc thơ/vè giúp nhớ bài --> C[Lấy vectơ và kết quả phạm vi nếu cổng bật]
  B -- nhờ làm hộ khác bị chặn --> X
  B -- có yêu cầu sáng tác --> P{Có vế học độc lập?}
  P -- không --> X
  P -- có --> V[Chỉ lấy nguyên văn vế học đã che]
  V --> C
  C --> E[Tìm tài liệu được phép]
  E --> F{Có kết quả phạm vi dùng được?}
  F -- có --> D{Ngưỡng theo đường xử lý}
  F -- không --> H{Luật và sàn theo đường xử lý}
  D -- chặn --> X
  H -- chặn --> X
  D -- qua --> G[Tối đa một lần sinh chữ]
  H -- qua --> G
```

| Điểm | Luật |
| --- | --- |
| Nhờ làm hộ, sáng tác (L33) | Giữ luật `agent.DetectIntent` / `asksChore` trước khi nhúng, hỏi Jev hoặc sinh chữ, kể cả khi tắt cổng, lỗi hoặc hết lượt. Không mở ngoại lệ cho nhờ làm hộ khác. Thơ/vè để nhớ nội dung cụ thể của môn là câu học. Nhờ sáng tác khác mà không có vế học độc lập: bài đã hợp lệ vẫn hiện, worker không gọi gì. Ngoài ngoại lệ giúp nhớ bài, giữ các ca thơ, truyện, văn, lời bài hát và đóng vai, kể cả về môn học. Không bắt nhầm câu học chỉ vì trùng chữ. |
| Câu ghép có yêu cầu sáng tác (S22) | Chỉ tách nếu có vế học đứng độc lập. Kiểm D60, PII, quyền và hỏi hộ trên bản gốc trước; một rào từ chối thì không cứu vế học bằng cách cắt chữ. Sau khi qua rào, chỉ dùng nguyên văn vế học đã che cho nhúng, Jev, truy xuất và sinh chữ; không viết lại ý. Không đọc hoặc ghi cache câu trả lời của lượt ghép. Không dùng ngoại lệ này cho câu chỉ có nhiều ý cá nhân mà không nhờ sáng tác. |
| Câu hỏi gửi Jev (S17) | Câu AI đầu dùng đúng một `pham_vi` qua `Cascade` khi cổng bật và lượt đủ điều kiện, không `duong`. Giữ ngữ cảnh môn học được phép; không gửi tác giả, ID, lịch sử hay log thô. Truy xuất, kể cả `search_library`, giữ quyền `STUDENT` dù giảng viên đăng. |
| Đầu vào | Câu thường dùng tiêu đề và thân đã che tên, MSSV, email. Câu ghép S22 chỉ dùng phần học đã che. Không thay tiêu đề, thân hiển thị hay giao thức. |
| Không dùng đường chung (S06, S20) | Khi có kết quả phạm vi dùng được: không có tài liệu được phép hoặc cosine cao nhất `< 0,36` thì chặn; `0,36 ≤ cosine ≤ 0,52` chỉ chặn khi `pham_vi < 0,25`; `cosine > 0,52` thì qua bước phạm vi. Không lấy cosine của đoạn đứng đầu theo RRF. `pham_vi` hợp lệ `0,50` là `FAST`: với cosine `0,38` phải qua; cùng cosine đó, đường cũ chặn theo sàn `0,41`. Không dùng ngưỡng nhãn `duong` hay tạo khoảng phân vân số cho `pham_vi`. |
| Đường chung (`THREAD_AI_SHARED_PIPELINE`) | Câu AI đầu và `@AI` áp [quy tắc ngày 18/12/2026](../FEAT-private-chat-pii/AC-D2a-A3.md#quy-tắc-ngày-18122026): không có đoạn được phép hoặc cosine cao nhất < 0,20 thì chặn. Nếu có kết quả hợp lệ, `pham_vi < 0,05` cũng chặn. Không áp bảng 0,36 / 0,52. |
| Nguồn cho câu AI đầu và `@AI` | Phần dựa trên tài liệu phải có ít nhất một trích dẫn hợp lệ. Chỉ đường chung mới cho phép kiến thức chung ngoài tài liệu, có nhãn riêng và không gắn nguồn. Khi tắt, không đăng phần này. Mọi đường đều cấm đoán quy chế: thiếu căn cứ thì không đăng câu trả lời quy chế, kể cả khi kèm kiến thức chung. |
| Ngưỡng nhãn chỉ ở Chat riêng | Mã #70 nhận `duong` khi độ chắc đạt `max(0,50, ngưỡng CHAT_ROUTING)`; riêng `NGUOI_KHAC` dùng `max(0,70, ngưỡng CHAT_ROUTING)`. Threads không hỏi `duong`, không dùng hai sàn nhãn đó để chặn câu công khai. |
| Cổng và công tắc | dùng công tắc `CHAT_ROUTING` của hệ thống và của lớp. Không thêm cổng thứ tư: tên cổng bị ràng buộc trong DB, thêm là phải migration. `TestDecideCallersAllowlist` thêm một dòng `thread.…`, kèm proposal sửa D60 |
| Làn | `NEAR_REALTIME`, chờ giấy phép trong hạn 800 ms; không tranh làn với chat |
| Cổng tắt hoặc không có quyết định dùng được | Áp luật và sàn tương ứng khi cổng tắt, Cascade thật trả `UNSURE`, hoặc không có quyết định dùng được (ví dụ lỗi, hết lượt, quá hạn). Sàn đường chung là `0,20`, đường cũ là `0,41`. Kiểm `UNSURE` và không có quyết định bằng hai ca riêng, không suy ra `UNSURE` từ điểm `pham_vi`. Không hỏi mô hình sinh chữ để quyết phạm vi, không báo lỗi cổng cho người dùng. Luật chặn nhờ sáng tác vẫn chạy trước. |
| Vectơ và câu hỏi tương tự | Câu thường giữ đường cũ. Với câu ghép đã cắt, không dùng vectơ toàn bài cho RAG/cosine. Tính như thiếu vectơ đúng vế: tối đa một HTTP nhúng vế học mỗi lần xử lý, dùng tạm cho RAG/cosine; chỉ được dùng cache nhúng theo đúng chữ đã che và tuyến nhúng. Không ghi vectơ này vào cột embedding của toàn bài. `ThreadSimilar`/`ThreadSetSimilarOf` vẫn dùng embedding toàn bài đang lưu từ kiểm đăng đúng bản; nếu thiếu thì không gửi thêm HTTP để bù, không lấy vectơ vế học gán `similar_of`. Không đổi schema. |
| Lý do ghi khi bị chặn | đợt 0: `LOW_SCORE`. Từ đợt 1a (migration cho phép): `OUT_OF_SCOPE`, và câu hỏi đó không thành việc của Staff (T-8) |
| Trừ lượt | có, như dưới sàn |
| Câu hỏi thứ hai «xin lời giải?» | để đợt 3 (US-TH-05 AC15). Hàm của D2a nhận thêm câu mà không phải sửa |

**Ranh kiểm đăng (S22).** `CheckPublish`/`CheckPost` tiếp tục kiểm toàn văn khi tạo, sửa và kiểm lại bản đã che, gồm cả nhúng để kiểm riêng tư. Không dùng phần đã cắt thay đầu vào kiểm đăng. Đếm riêng HTTP lúc kiểm đăng và lúc `Answer`. Vectơ toàn bài chỉ dùng lại theo đúng phiên bản bài đã kiểm.

**Ngân sách từng lần xử lý `Answer` hợp lệ — chỉ đợt 0a (S20).** Tối đa một HTTP Jev cho `pham_vi` nếu cổng bật, một HTTP nhúng nếu thiếu vectơ đúng đầu vào, một HTTP sinh chữ nếu qua bước phạm vi. Có vectơ đúng đầu vào thì 0 HTTP nhúng; cổng tắt thì 0 Jev; luật chặn nhờ làm hộ thì 0 cả ba. Nhúng và Jev có thể chạy song song. Không nhân số lần gửi bằng retry hoặc chuyển đích trong gateway; không đổi hành vi người gọi khác. Giữ ngưỡng, hạn 800 ms và fallback S06. Quy tắc đếm này không áp cho `@AI` đợt 3; ranh lọc ngữ cảnh đợt 3 theo US-TH-05 AC6.

**Bài ẩn và kết quả đến muộn (S09).** Mỗi lần xử lý đọc `version` của câu hỏi từ DB, không lấy hoặc thêm `version` vào payload job. Worker xác nhận câu hỏi đang ẩn thì kết thúc job đó và ACK, không giữ trong pending list (PEL) chờ bỏ ẩn. Không ghi bài AI, không chốt `SKIPPED` giả, không gửi chuông hay sự kiện trả lời; câu hỏi còn `PENDING` nếu trước đó đang chờ. Nếu HTTP đã gửi, chỉ áp kết quả khi dưới khoá xác nhận câu vẫn `PENDING`, chưa xoá, đang hiện và cùng `version` đã đọc. Kết quả bản cũ không được áp dù câu đã hiện lại. Việc xếp lại khi bỏ ẩn thực sự theo [SRS §3.3](SRS.md#33-ai-trong-nhánh) (S09).

**Lỗi tạm và giao lại (S20).** `unavailable` đếm lỗi tạm theo khoá `appredis.Key("thread", "ans", uuid, version)` với UUID dạng chuỗi và `version` viết thập phân. TTL trượt 1 giờ, gia hạn sau mỗi lỗi được ghi nhận. Lỗi thứ ba trong cùng vòng đời khoá mới có thể chốt `SKIPPED` (`LLM_UNAVAILABLE`), vẫn qua kiểm `version`, trạng thái và hiển thị dưới khoá. Bản cũ không tăng bộ đếm bản mới. Hoãn do trần không tăng bộ đếm lỗi. Không suy ra tổng HTTP ≤ 3 khi Redis lỗi, khoá hết TTL, tiến trình dừng trước ghi nhận hoặc giao song song; không bỏ việc để giữ số đó.

Hai job cùng đọc bản mới xử như giao song song: áp trần theo từng lần xử lý, không đòi một HTTP suốt đời câu, không thêm reservation. Đếm mọi HTTP thực gửi theo loại Jev/nhúng/sinh cho từng lần xử lý và tổng, tính vào nhóm trần tương ứng theo §3. CAS dưới khoá chỉ cho một lần chốt kết quả; nhánh thắng ghi đúng một bài AI, một chuông và một outbox trả lời nếu đủ điều kiện. Cả câu chỉ tính một lượt người, không giữ thêm lượt khi xếp lại. Giao lại sau `ANSWERED` hoặc `SKIPPED`: 0 lần gửi và 0 tác dụng phụ. Không đổi giao thức hay thêm dịch vụ.

### 2.6 Tệp

`llm/cascade.go`, `llm/decide.go`, `decision/alert.go`, `notify/notify.go`, `thread/decision.go`, `thread/answer.go`; phần đọc `pham_vi` và bảng ngưỡng ở `agent/` (D2a) tách thành hàm dùng chung.

## 3. C: trần lời gọi toàn hệ thống

### 3.1 Đếm gì

Một lượt = **một yêu cầu thật sự gửi đi** tới nhà cung cấp sinh chữ hoặc nhúng: tính cả lần thử lại, lần chuyển dự phòng, từng lô nhúng, nút `Test kết nối`.

| Không tính | Vì sao |
| --- | --- |
| Lời gọi decision | có trần riêng (PM 13/12) |
| Kết quả lấy từ bộ nhớ đệm, câu mẫu do Go trả | không gửi gì đi |

Ngày tính theo giờ Việt Nam. Thu lượt ngay trước từng lần thực gửi `Chat`, `Stream`, từng `Embed` trong vòng lặp và probe sinh chữ/nhúng. Không thu lượt của decision, kể cả probe. Nếu bị trần chặn, nhả permit, trả `ErrDailyCap` ra khỏi cả chuỗi: không gửi, thử lại, chuyển dự phòng hay báo breaker (S01).

### 3.2 Ba nhóm, ba mức

| Nhóm | Gồm | Được gọi khi |
| --- | --- | --- |
| **Sinh viên** | chat, đăng bài và câu AI ở Threads, luyện đề của sinh viên | phần sinh viên < **1.200** *và* tổng < **1.350** |
| **Việc nền** | nạp tài liệu, nạp tri thức, chấm bài, rút lưu ý chấm, gom chủ đề, trích và sinh câu hỏi, trích công thức | tổng < **1.350** |
| **Giảng viên, trợ giảng, quản trị** | chat, gợi ý rubric, tóm tắt sinh viên, sửa đoạn tài liệu, `Test kết nối`, Threads của chính họ | tổng < **1.500** |

**Vì sao cần số 1.350.** Chỉ có 1.200 và 1.500 thì chưa giữ được phần cho giảng viên: sinh viên dùng 1.200 và việc nền dùng 300 là hết sạch. Giữ riêng **150 lượt cuối** cho giảng viên thì lúc nào họ cũng còn lượt. Đây cũng là mốc «gần hết» để hoãn việc nền. PM chốt 14/12 (Q-TH-20); là biến cấu hình.

**Nhóm lấy từ đâu (S02):** Máy chủ lấy vai hiện hành của thành viên trong lớp khi nhận đăng bài hoặc tag; không lấy vai do người dùng gửi. Lưu nhóm trần cùng việc Threads và giữ nhóm đó qua mọi lần thay danh tính, kể cả đường dự phòng kiểm riêng tư. Người đăng rời lớp hoặc đổi vai sau đó không đổi nhóm của việc đã nhận. Việc nền ngoài Threads dùng nhóm «Việc nền»; không dùng mặc định đó cho câu AI của Threads.

### 3.3 Biến

| Biến | Mặc định | Máy chủ thật |
| --- | --- | --- |
| `LLM_DAILY_CALLS_MAX` | `0` (tắt) | `1500` |
| `LLM_DAILY_CALLS_STUDENT_MAX` | `0` | `1200` |
| `LLM_DAILY_CALLS_STAFF_RESERVE` | `0` | `150` |

`MAX=0` tắt cả ba trần, kể cả khi `STUDENT_MAX` hoặc `STAFF_RESERVE` còn dương. Không gọi Redis **cho trần**; việc đã hoãn vẫn chạy đúng giờ. Chỉ khi `MAX>0` mới so từng biến phụ với `MAX`; biến phụ lớn hơn `MAX` thì báo lỗi khi khởi động. Mọi biến sai định dạng hoặc âm đều báo lỗi, kể cả khi `MAX=0` (S18).

### 3.4 Redis

| Khoá | Nghĩa | TTL |
| --- | --- | --- |
| `ep:llm:calls:{yyyymmdd}` | tổng | 48 giờ |
| `ep:llm:calls:{yyyymmdd}:student` | phần sinh viên | 48 giờ |
| `ep:defer:{hàng}` | tập có thứ tự: việc hoãn, điểm = giờ chạy lại | không |

Kiểm và tăng trong **một** script, nên 50 lời gọi song song không vượt trần. **Redis lỗi thì không gọi** (coi như nhà cung cấp lỗi, không coi là hết lượt).

### 3.5 Khi hết

Cổng LLM trả lỗi `ErrDailyCap` kèm giờ mở lại. Lỗi này dừng cả chuỗi: không thử lại, không chuyển dự phòng, không tính vào cầu dao.

| Chỗ | Hành vi |
| --- | --- |
| Chat | kiểm **trước khi lưu tin**: `429 AI_DAILY_LIMIT`, «Trợ lý AI đã dừng trả lời hôm nay. Thử lại vào ngày mai.» Chữ giữ trong ô. Câu mà luật trả lời được không cần mô hình (chào hỏi, thông tin lớp) vẫn trả lời. Khủng hoảng **không bao giờ** bị chặn |
| Chat, hết giữa lượt | như nhà cung cấp lỗi; hoàn lượt người theo luật sẵn có (lượt không gọi lần nào) |
| Đăng bài ở Threads | vẫn đăng; tường lửa chỉ dùng luật (dòng 7 của 2.3) |
| Câu AI ở Threads | kết thúc ngay, hoàn lượt người, **không** hoãn sang hôm sau (Q-TH-21). Đợt 0 ghi `LLM_UNAVAILABLE` |
| Nút AI của giảng viên, luyện đề | `429 AI_DAILY_LIMIT`, câu như chat, hiện tại chỗ |
| Việc nền | hoãn, mục 3.6 |

Khác với hết lượt của riêng mình: `429 DAILY_LIMIT_REACHED`, «Bạn đã dùng hết 30 câu hỏi hôm nay.» (PR #34, không đổi).

### 3.6 Hoãn việc nền

Chạy lại từ **00:00 ngày kế tiếp**, rải đều trong 30 phút đầu. Không tính là lỗi, không trừ lần thử, không vào dead-letter.

| Hàng | Cách hoãn |
| --- | --- |
| Chấm bài (`grading_results`) | Chuyển về `QUEUED`, đặt `not_before`, hoàn lần thử vừa tính khi claim, bỏ lease trong cùng lần cập nhật. |
| Outbox và `jobs` (tri thức, gom chủ đề, trích và sinh câu hỏi, trích công thức) | Trong cùng giao dịch: đưa job về `QUEUED`, đặt `next_attempt_at` cho **outbox**, bỏ dấu đã đưa vào hàng, không tăng `attempts`. Chỉ xác nhận tin cũ sau commit; nếu tin đó được giao lại trước giờ hẹn, không chạy job và không đánh dấu outbox đã xử lý. |
| `ep:ingest` (nạp tài liệu) | `ZADD ep:defer:ingest`, rồi mới `XACK` |
| `ep:grading.reflect` | như trên, `ep:defer:reflect` |

- Worker dời việc đến giờ từ `ep:defer:*` về hàng gốc, mỗi phút một lần, một worker làm nhờ khoá leader. `ZADD` trước `XACK`, `XADD` trước `ZREM`: chết giữa chừng thì việc chạy hai lần (handler vốn idempotent), không mất.
- Tệp đã trích xong mà hết lượt lúc nhúng thì giữ phần đã trích, hôm sau chỉ nhúng phần còn thiếu.
- Hoãn do trần là nhánh riêng, không dùng `ErrDeferred` (đã giao việc dài), không đánh dấu `FAILED` hay đã xử lý xong. Lưu mốc hoãn đầu cùng việc qua các lần giao lại; nếu hôm sau vẫn hết thì hoãn tiếp. Quá 3 ngày từ mốc đầu, xử lý lỗi như bình thường. Không dùng số lần thử để tính 3 ngày (S04).

### 3.7 Giao diện

Không màn mới. Ba chỗ đổi:

| Chỗ | Chữ |
| --- | --- |
| Chat, nút AI của giảng viên, luyện đề | câu `429` ở 3.5, dùng `InlineNotice` sẵn có |
| Tài liệu đang chờ, bài đang chờ chấm | nhãn trung tính «Dời sang mai» thay «Đang xử lý», «Đang chấm», chỉ Staff thấy. API thêm cờ `deferred`. Sinh viên thấy trạng thái như cũ |
| Chuông ADMIN | «Trợ lý AI: đã dùng 80 % lượt hôm nay», «Trợ lý AI: hết lượt hôm nay», cùng cơ chế 2.4 (Q-TH-22) |

### 3.8 Tệp

`llm/dailycap.go` (mới), `llm/{gateway,identity,outage}.go`, `llmrt/runtime.go`, `llmhttp/verify.go`, `config`; `chat/{send,gen}.go`; `thread/{service,edit,answer,decision}.go`; `platform/outbox/consumer.go` và `queries/outbox.sql`, `jobs/runner.go`; `ingest/{queue,process}.go`; `grading/{queue,reflect_queue,suggest}.go`; `exam`, `practice`, `crm/aisummary.go`, `document/manage.go`; `apierr`, `openapi.yaml`; frontend `shared/i18n/vi.ts`, `shared/data/ApiError.ts`, `features/chat/RealChat.tsx`, nhãn ở Tài liệu và Chấm bài.

## 4. Test

| Tên | Phủ |
| --- | --- |
| `TestPostGateFallbackMatrix` | Bảy dòng §2.3; spy hai đích, đếm lần thực gửi. Đích đầu `429`, `5xx`, lỗi mạng hoặc JSON sai: tổng một lần, đích hai không nhận; 503 giữ chữ, không lưu, không `pii_events`. Đích đầu hở trước khi gửi: chỉ đích còn dùng được nhận một lần. `ErrDailyCap` trước gửi: 0 lần, về luật. Kiểm lại bản che là lượt mới; thêm đối chứng `CLASSIFY` khác vẫn retry/chuyển đích. |
| `TestCascadeCause` | bốn nguyên nhân; hai cổng kia không đổi kết quả |
| `TestDecisionSustained429` | Giữ phút 0, 10, 59, 61, im lặng không có pending quá hạn, `5xx` và hồi phục. S21: hai caller gateway/worker cùng provider/model; `t0 429 → t6 Jev thành công nhưng mất finish → t12 429` phải `ERROR`; tải chồng liên tục có pending còn hạn vẫn xác nhận được chuỗi. Thử finish muộn/trùng và thứ tự Redis. Phân biệt Redis từ chối vì hết trần, mất ACK begin sau khi đã giữ lượt, và Redis không xác nhận trước gửi; đếm riêng lượt giữ và HTTP Jev tại provider. `CheckPublish` lỗi begin vẫn đi Structured S19, không dùng nhánh chỉ luật vì lỗi Redis. |
| `TestDecisionQuotaAlert` | 79 %, 80 %, 100 %, nhảy thẳng, chạy lại, sang ngày, đổi trần giữa ngày |
| `TestDecideLaneNearRealtime` | làn ghi ở `llm_audit`; chat không phải chờ |
| `TestThreadScopeGate` | Đường chung: thử 0,19 / 0,20 / 0,21 với `pham_vi` 0,04 / 0,05, cả khi không có kết quả cổng. Đường cũ: giữ ca không có tài liệu, các biên `0,36`/`0,52`/`0,25`, cổng tắt/lỗi/quá 800 ms/hết lượt và ngoại lệ sáng tác. Giữ vai và trường đã che, không tác giả hay `duong`. Cosine `0,38` + `pham_vi` hợp lệ `0,50` (`FAST`) qua; cosine `0,38` với `UNSURE` thật hoặc không có kết quả dùng được: tách hai ca, cả hai theo sàn cũ và chặn. Kiểm có/không vectơ, không sinh chữ khi chặn (S06/S20). |
| Answer 0a — T0A-12/15 (S09/S20) | Giữ ca lỗi tạm 1/2/3, TTL trượt 1 giờ, Redis lỗi/hết TTL, dừng trước ghi nhận, nhận trước ACK, giao song song và hoãn do trần. Kiểm khoá Redis tách hai `version`; lỗi bản cũ không chốt bản mới. Giữ HTTP của job A, ẩn câu rồi nhả A ở hai ca riêng: khi còn ẩn và sau bỏ ẩn. Cả hai không áp kết quả A cũ. Job thấy đang ẩn phải kết thúc và ACK, không đọng PEL hay ghi skip giả. Kiểm xoá khi ẩn, tự ẩn, giữ bài làm hiện lại, đổi tự ẩn thành ẩn tay, bỏ ẩn lặp, trạng thái cuối và enqueue lỗi rollback. Kiểm chỉ enqueue một lần cho lần hiện lại hợp lệ, đúng owner gốc, chưa lấy thêm lượt; không thêm `version` vào payload. Hai job đọc cùng bản mới: đếm mọi HTTP theo loại từng lần và tổng; CAS chỉ một kết quả, một bài, một chuông và một outbox trả lời nếu đủ điều kiện; một lượt người. Giao lại sau trạng thái cuối: 0 HTTP, 0 tác dụng phụ. Không ép tổng HTTP ≤ 3; giữ kiểm sáng tác và riêng tư. |
| `TestThreadNoCreative` · T0A-15/18 | Giữ ca thuần sáng tác, câu học gần giống và bật/tắt/lỗi cổng. S22: spy ở nhúng, `pham_vi`, truy xuất và sinh chữ: câu ghép chỉ đưa nguyên văn vế học đã che. Kiểm cả khi có/không có embedding toàn bài và sau sửa; vectơ toàn bài không vào RAG/cosine, vectơ vế học không vào cột toàn bài hay `similar_of`. Đếm HTTP kiểm đăng toàn văn riêng. Spy S17 giữ đúng một `pham_vi`, quyền `STUDENT`, không ID/`duong`. Đối chiếu Chat `Send`, `Retry` và lượt sau; kiểm rào bản gốc không bị vượt. |
| `TestSystemCapAlert` | 80 %, 100 %, không trùng trong ngày. Selector nghiệm thu giữ tên này và chọn đủ các package thực có ca, không chấp nhận lượt không chạy ca. |
| `TestDailyCapConcurrent` | 50 lời gọi song song; ba nhóm; phần giữ cho giảng viên |
| `TestDailyCapCounts` | Còn 1 lượt, 2 lô: chỉ lô đầu gửi. Lô sau lỗi rồi thử lại: mỗi lần gửi đều tính. Hết trần nhả permit, không fallback hay báo breaker. Probe sinh chữ/nhúng có tính, decision và probe decision vẫn chạy khi tổng đã đầy (S01). |
| `TestDailyCap` — nhóm của Threads | Tổng 1.200 lượt đều của SV: bài SV đăng được, worker không gửi lời gọi sinh chữ/nhúng và hoàn lượt; GV cùng lớp, cùng worker vẫn chạy. Đổi vai/rời lớp hoặc thay danh tính không đổi nhóm đã lưu (S02). |
| `TestDailyCapRedisDown` | không gọi ra ngoài; không báo là hết lượt |
| `TestDailyCapDefer` | Bốn hàng ở 3.6; dừng worker giữa hai cập nhật job/outbox và giao lại; chấm bài hoàn attempt đã claim và bỏ lease; hoãn tiếp không đổi mốc đầu; ngày thứ tư chuyển sang lỗi (S04). |
| `TestDailyCapCrisis` | hết lượt, tin khủng hoảng vẫn được trả lời |
| `TestDailyCapOff` | Lùi với `MAX=0`, hai biến phụ vẫn dương: khởi động được, không truy cập Redis cho trần; việc đã hoãn không chạy sớm và tiếp tục đúng giờ. Giữ ca sai định dạng hoặc âm khi `MAX=0`, và từng biến phụ vượt `MAX` khi `MAX>0`. |
| QC kiểm tay bằng trình duyệt omp ở cả 1440 và 375 px (S27) | sinh viên thấy câu hết lượt, chữ còn; giảng viên vẫn hỏi được; bài Threads vẫn đăng |

## 5. Lên máy chủ thật

| Bước | Việc |
| --- | --- |
| 1 | Áp bản có ba biến bằng 0. Chỉ bật trần khi cả gateway và worker có 0c. |
| 2 | Lúc 00:00 giờ Việt Nam, bật trần thử từ đầu ngày: `MAX=20`, `STAFF_RESERVE=10`, trần SV thấp hơn phần có thể dùng. Thử SV dừng trước, GV vẫn hỏi được, một tài liệu bị hoãn. |
| 3 | Lúc 00:00 giờ Việt Nam của ngày chuyển sang trần chính thức, đặt 1.500 / 1.200 / 150. Kiểm tài liệu hoãn đã nạp xong sau giờ chạy lại. |
| 4 | Đối chiếu bộ đếm với số lần thực gửi trong ngày, tách probe sinh chữ/nhúng, decision và từng lô. Không dùng số dòng `llm_audit` làm số lần gửi (S05). |
| 5 | D2b: thử `CHAT_ROUTING` ở lớp trên bản thử riêng, đo lại tỷ lệ chặn oan của câu hỏi Threads. Chỉ bật trên web khi D2a đạt cổng P-11-246 và phép đo Threads đạt; K9 chỉ xác nhận mã D2a đã merge. |
| Lùi | C: đặt `MAX=0` và khởi động lại; không cần đổi hai biến phụ. Không gọi Redis cho trần; việc đang hoãn vẫn chạy đúng giờ (S18). D2b: tắt công tắc. |

## 6. Tài liệu nền phải sửa

| Tệp | Cũ | Mới |
| --- | --- | --- |
| `DECISIONS.md` | – | quyết định mới: trần hệ thống, ba nhóm, phần giữ cho giảng viên, hoãn việc nền |
| `DECISIONS.md` D60 | «đúng ba cổng», nơi gọi cố định | ba cổng, `CHAT_ROUTING` được gọi từ chat **và** câu AI ở Threads; thêm luật hết lượt ở 2.3 |
| `ARCHITECTURE.md` env, `.env.example` | – | ba biến ở 3.3 |
| `SYSTEM_DESIGN.md` hạn mức | – | bảng 3.2, cách hoãn 3.6 |
| `FEAT-llm-gateway` SRS 4.3, 5.5, 6.1, 8.1 | ngân sách theo tiền | thêm trần theo lượt gọi |
| `FEAT-private-chat-pii` SRS 4.1, 4.7, 4.9 | – | `AI_DAILY_LIMIT`; câu AI đầu qua cổng phạm vi |
| `FEAT-decision-model` SRS 3.2, 3.6 | dự phòng không phân biệt nguyên nhân | bảng 2.3, cảnh báo 2.4 |
| `openapi.yaml` | – | `429 AI_DAILY_LIMIT` cho `createLLMProvider`, `updateLLMProvider`, `editDocumentChunk`; thêm `503` cho cả hai thao tác nhà cung cấp. Kiểm HTTP thật từng mã ở từng thao tác, không miễn kiểm (S28). Giữ cờ `deferred`. |
| `FLOWS.md` F3, F4 | – | nhánh «hết lượt của hệ thống» |
