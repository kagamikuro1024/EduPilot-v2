# EduPilot v2 — Danh mục luồng end-to-end

Mỗi luồng ở đây là một hành trình trọn vẹn của người thật, đi qua nhiều module. Đây là nguồn cho test E2E (Playwright) và là danh sách kiểm khi nghiệm thu: **một luồng chỉ "xong" khi đi được từ bước đầu đến bước cuối, kể cả các nhánh lỗi.**

## 0. Kết quả lần rà soát ngày 2026-09-20

Rà từng luồng theo câu hỏi "một trường dùng thật thì chỗ nào gãy?" tìm ra 17 lỗ hổng. Tất cả đã được vá vào PRD, ARCHITECTURE và phase file tương ứng.

| # | Lỗ hổng | Vì sao nghiêm trọng | Vá ở |
| --- | --- | --- | --- |
| 1 | Sinh viên tự đăng ký bằng MSSV của người khác rồi được nối vào danh sách lớp | **Xem được điểm và chuyên cần của người khác.** Lỗi bảo mật nặng nhất của bản trước | F1, P2 |
| 2 | Không có xác minh email, quên mật khẩu, khoá khi dò mật khẩu, mời giảng viên, thu hồi phiên | Không vận hành nổi với người dùng thật; JWT 24 giờ không thu hồi được | F1, P2 |
| 3 | Sinh viên không nộp bài trong app được; không có trang bài tập cho sinh viên; giảng viên không có màn tạo bài tập | Luồng chấm bài không có điểm bắt đầu tự nhiên | F9, P7 |
| 4 | Không có phúc khảo; chốt điểm rồi không sửa được | AI chấm mà không có đường khiếu nại thì không trường nào chấp nhận | F10, F11, P6, P7 |
| 5 | Trang Observability cho GIẢNG VIÊN xem prompt (đã che) của chat riêng | Mâu thuẫn với cam kết "chỉ khi escalate giảng viên mới đọc được hội thoại" | F16, P10 |
| 6 | Đang làm bài QUIZ tính điểm vẫn hỏi chat AI được | Gian lận ngay trong chính hệ thống | F12, P9 |
| 7 | Không có trần chi phí LLM | Một đợt chấm hoặc một vòng lặp lỗi có thể đốt hết ngân sách | F15, P1 |
| 8 | Không có công cụ tạo lịch buổi học | Điểm danh cần buổi học; không ai nhập tay 15 buổi × nhiều lớp | F7, P5 |
| 9 | Điểm giữa kỳ / cuối kỳ chỉ nhập từng ô | Thực tế giảng viên có file Excel | F10, P6 |
| 10 | Hết học kỳ: không lưu trữ, không nhân bản sang kỳ sau, không chính sách giữ dữ liệu | Hệ thống dùng được một kỳ rồi thành bãi rác | F18, PR |
| 11 | Chưa xử lý pháp lý dữ liệu cá nhân | Luật BVDLCN 91/2025/QH15 có hiệu lực từ 01/01/2026; gọi LLM nước ngoài là chuyển dữ liệu xuyên biên giới | `PRODUCTION_READINESS.md`, PR |
| 12 | Threads không có báo cáo vi phạm, ẩn bài, xoá bài của mình; không xử lý tin nhắn cho thấy sinh viên gặp khủng hoảng | Diễn đàn công khai của trường bắt buộc phải kiểm duyệt được | F4, F3, P4 |
| 13 | Không giám sát, cảnh báo, sao lưu tự động, runbook, môi trường staging, quét file | Không ai trực hệ thống thì phải có máy trực | PR |
| 14 | Ticket không ai nhận thì nằm im | Sinh viên chờ vô hạn, đúng vấn đề gốc của đề tài | F5, P4 |
| 15 | Người đăng thread không được báo khi có trả lời | Hỏi xong phải tự quay lại kiểm tra | F4, P4 |
| 16 | Chỉ đăng nhập bằng mật khẩu | Trường thường yêu cầu đăng nhập bằng tài khoản trường | F1, PR (tuỳ chọn) |
| 17 | Không có kế hoạch thí điểm, hướng dẫn người dùng, tuyên bố giới hạn của AI | Sản phẩm tốt vẫn thất bại khi triển khai thiếu chuẩn bị | `PRODUCTION_READINESS.md` |

## 1. Bản đồ luồng

| Mã | Luồng | Người | Module | Phase hoàn tất |
| --- | --- | --- | --- | --- |
| F1 | Tài khoản: đăng ký, xác minh, đăng nhập, quên mật khẩu, mời giảng viên | Tất cả | M0 | P2 |
| F2 | Mở lớp → phân công → mã tham gia → vào lớp | Admin, GV, SV | M0, M14 | P2 |
| F3 | Hỏi riêng tư (điểm, quy chế, lịch thi) | SV | M1 | P3 → P6 |
| F4 | Hỏi bài công khai → AI trả lời → xác nhận → thành tri thức | SV, GV | M2, M1 | P4 |
| F5 | AI không chắc → escalate → giảng viên trả lời → mail | SV, GV | M3 | P4 |
| F6 | Tài liệu: tải lên → xử lý nền → RAG + thư viện | GV, SV | M9, M10 | P8 |
| F7 | Buổi học → điểm danh → phát biểu → sinh viên tra cứu | GV, SV | M5, M1 | P5 |
| F7b | Sinh viên tự điểm danh (QR xoay vòng + cờ bất thường), web và app Android | GV, TA, SV | M5 | 10.8 |
| F8 | Theo dõi sinh viên → ghi chú → can thiệp | GV | M6, M13-C | P5 |
| F9 | Bài tập: tạo → nộp → chấm nháp → duyệt → công bố | GV, SV | M8 | P7 |
| F10 | Quy chế môn học → công thức → sổ điểm → chốt → xuất | GV | M7 | P6 |
| F11 | Phúc khảo | SV, GV | M8, M7, M3 | P7 |
| F12 | Ngân hàng câu hỏi → luyện đề / bài QUIZ | GV, SV | M4, M8 | P9 |
| F13 | Lịch và nhắc việc | Tất cả | M11 | P8 |
| F14 | Hôm nay | SV, GV | M14 | P2 → P10 |
| F15 | Cấu hình LLM, ngân sách, tích hợp | Admin | M12, M8 | P1, P7 |
| F16 | Quan sát hệ thống AI | Admin | M13-A | P10 |
| F17 | Báo cáo lỗ hổng kiến thức → cập nhật giáo trình | GV | M13-B | P10 |
| F18 | Kết thúc học kỳ: lưu trữ, xuất, nhân bản, xoá theo chính sách | Admin, GV | M0 | PR |
| F19 | Thi hằng tuần: soạn đề → lên lịch → sinh viên làm (trắc nghiệm / code C/C++) → chấm → đóng → tự công bố → xem kết quả → phúc khảo | GV, TA, SV | M15 (+ M4, M7 nối ở P6) | PE |

## 2. Chi tiết từng luồng

### F1. Tài khoản
- **Đường chính (sinh viên):** đăng ký bằng email + mật khẩu + MSSV tự khai → nhận mail xác minh (link một lần, hạn 24 h) → xác minh → đăng nhập → `/` hiện ô nhập mã lớp.
- **Đường chính (giảng viên / TA):** Admin tạo tài khoản → hệ thống gửi **link mời** một lần (hạn 72 h) → giảng viên tự đặt mật khẩu. Admin không bao giờ biết mật khẩu của ai.
- **Quên mật khẩu:** nhập email → luôn trả cùng một thông báo (không lộ email có tồn tại không) → link đặt lại một lần, hạn 30 phút → mọi phiên cũ bị thu hồi.
- **Phiên:** access token 15 phút + refresh token xoay vòng trong cookie `httpOnly; Secure; SameSite=Lax`; bảng `auth_sessions` cho phép thu hồi; đổi mật khẩu / khoá tài khoản thu hồi mọi phiên. Trang `/settings` liệt kê thiết bị đang đăng nhập.
- **Chống dò:** 5 lần sai → chờ tăng dần; 10 lần → khoá 15 phút + mail cảnh báo; rate limit theo IP.
- **QUY TẮC AN TOÀN SỐ 1 — MSSV tự khai không bao giờ mở được dữ liệu.** Việc nối một tài khoản vào một dòng trong danh sách lớp import chỉ xảy ra khi **email đã xác minh trùng với email trong danh sách**. MSSV trùng mà email khác → vào trạng thái `PENDING`, giảng viên duyệt tay và thấy rõ cảnh báo lệch.
- **Tuỳ chọn (PR):** đăng nhập bằng tài khoản Microsoft của trường qua OIDC (chỉ xin `openid profile email`); có dùng được hay không tuỳ chính sách tenant của trường.
- **Nhánh lỗi:** link hết hạn / đã dùng → trang giải thích + gửi lại; mail không tới → gửi lại sau 60 s; email chưa xác minh → đăng nhập được nhưng không vào lớp được.
- **E2E:** `account.spec.ts` — đăng ký → xác minh qua Mailpit → đăng nhập; quên mật khẩu thu hồi phiên cũ; mạo danh MSSV bị chặn.

### F2. Mở lớp → vào lớp
Đường chính như sơ đồ ở PRD M0. Bổ sung sau rà soát:
- Đổi giảng viên giữa kỳ: giảng viên mới nhận thông báo + toàn bộ ticket đang mở; giảng viên cũ mất quyền ngay; mọi thứ ghi `audit_log`.
- Giảng viên tự thêm / bớt TA cho lớp mình (Admin cũng làm được).
- Sinh viên bị mời ra khỏi lớp: mất quyền truy cập ngay, dữ liệu học tập giữ nguyên cho sổ điểm; vào lại bằng mã thì nối lại đúng bản ghi cũ.
- Lớp đã lưu trữ: mã tham gia tự tắt.
- **E2E:** `class-join.spec.ts`, và test tích hợp `TestCourseIsolation`.

### F3. Hỏi riêng tư
1. Sinh viên gõ câu hỏi trong `/chat` (lớp đang chọn) → 2. gateway gắn `trusted_context` từ phiên → 3. che tên / MSSV → 4. phân loại ý định + guardrails → 5. agent gọi tool cá nhân hoặc RAG → 6. tính độ tin cậy → 7. stream câu trả lời đã khôi phục placeholder → 8. sinh viên bấm Hữu ích / Không hữu ích / `Nhờ giảng viên hỗ trợ`.
- **Nhánh:** dưới ngưỡng → F5. Hệ thống quá tải → thông báo thời gian chờ + thử lại. Mọi LLM chết → trả lời trích xuất + nhãn. Công thức điểm chưa xác nhận mà hỏi cách tính điểm → nói rõ chưa có thông tin chính thức + F5. Hỏi về người khác → từ chối + ghi log. Mất mạng giữa chừng → tải lại vẫn thấy phần đã sinh.
- **Định tuyến ý định có decision (sprint 10.5; cờ mặc định tắt):** bước 4 vẫn bắt đầu bằng luật tất định. Chỉ khi luật không khớp ý định cụ thể (rơi về hỏi đáp môn) mới hỏi decision model, **song song** với lần nhúng duy nhất; độ tin cậy ≥ ngưỡng thì dùng nhãn của decision, dưới ngưỡng hoặc decision lỗi / hết hạn thì **giữ kết quả luật**. Luật ý định cụ thể và tin khủng hoảng **không bị ghi đè**. Không thêm lời gọi sinh chữ; sự kiện SSE đầu không đổi (sơ đồ ở «Decision cascade» dưới F19).
- **Liêm chính học thuật:** câu hỏi trùng nội dung bài tập đang mở → chỉ gợi ý kiểu Socratic, không đưa lời giải. Đang trong phiên làm bài QUIZ tính điểm → chat từ chối câu hỏi nội dung, chỉ trả lời câu hỏi thủ tục (xem F12).
- **An toàn con người:** tin nhắn cho thấy sinh viên đang khủng hoảng hoặc có ý tự hại → **chỉ luật tất định xử lý, tin này không rời máy chủ (không decision, không LLM)**; AI không tư vấn chuyên môn, trả lời ngắn gọn ân cần, đưa thông tin hỗ trợ do trường cấu hình (phòng công tác sinh viên / đường dây hỗ trợ), và gợi ý nói chuyện với giảng viên. Không tự động báo cho ai nếu sinh viên không đồng ý, trừ khi trường có chính sách khác được ghi rõ trong thông báo quyền riêng tư.
- **Quyền của sinh viên với hội thoại:** xoá phiên chat của mình (xoá mềm, xoá hẳn theo chính sách giữ dữ liệu); xuất dữ liệu cá nhân (PR).
- **E2E:** `private-chat.spec.ts`.

### F4. Hỏi bài công khai
1. Soạn bài ở `/threads`; kiểm PII khi đang gõ.
2. Bấm đăng: kiểm khủng hoảng, khoá giờ thi rồi tường lửa. Có nội dung cá nhân thì hiện hộp thoại hai lối.
3. Bài được lưu.
4. AI trả lời kèm nguồn; sinh viên thấy `Chờ giảng viên xác nhận`. Câu khái niệm được trả lời đầy đủ; câu xin lời giải chỉ được gợi ý. Ngoài phạm vi môn học thì chuyển 4b. Cả lớp có thể bình luận, trả lời theo nhánh một cấp, tag người hoặc tag `@AI` để hỏi tiếp khi được bật.
   - 4b. AI không trả lời câu ngoài phạm vi; cả lớp vẫn thảo luận.
5. Giảng viên / TA nhận thông báo gộp; có thể `Xác nhận`, `Chỉnh sửa`, `Loại` hoặc chọn câu hay nhất. Chọn câu AI đang chờ cũng xác nhận câu đó.
6. Tri thức đã sửa được nạp lại vào vector DB.
7. Báo chuông cho người đăng, người được trả lời, người được tag, người đã tag `@AI` hoặc tác giả câu được chọn theo từng sự kiện; mỗi người một lần. Thư chỉ gửi cho chủ câu hỏi khi có bình luận cấp đầu do người khác đăng hoặc khi Staff xác nhận/sửa câu AI đầu; chọn lại không gửi thêm. Điều kiện gửi thư xem [SRS Threads §7.7](specs/FEAT-thread-discussion/SRS.md#77-thông-báo).

- **Tường lửa có decision (D60; cờ mặc định tắt):** luật đã chặn thì Jev không gỡ chặn. Hết lượt Jev: chỉ dùng luật, vẫn đăng nếu luật cho qua. Jev phân vân hoặc lỗi: hỏi `Structured`; nếu `Structured` cũng lỗi, không lưu và báo `503 POST_CHECK_UNAVAILABLE` («Chưa đăng được, thử lại sau.»), giữ nháp, không hiện hộp thoại hai lối. Nếu đã hết trần mô hình sinh chữ của hệ thống thì chỉ dùng luật. Không gọi Jev cho khủng hoảng, khi đang gõ hay lúc chuyển nháp sang chat riêng.
- **Câu tương tự đã có đáp án được xác nhận (sprint 10.6, M4; cờ `THREAD_SUGGEST`, mặc định tắt):** ở bước 1, khi sinh viên soạn tiêu đề ≥ 3 từ, dưới ô hiện tối đa 3 thread **công khai** cùng lớp có câu trả lời AI đã `Xác nhận` / `Chỉnh sửa`, chưa bị ẩn (một lần nhúng, 0 lời gọi sinh chữ, độ tương tự ≥ 0,80); chỉ nguồn là bài đã đăng công khai, không dùng nội dung từ chat riêng. Không có kết quả hoặc lỗi → không hiện gì; không bắt buộc, vẫn đăng bình thường, tường lửa và gộp thread tương tự giữ nguyên. Đáp án cũ lỗi thời (tài liệu đổi) hoặc thread bị ẩn thì biến mất khỏi gợi ý. Bài `Loại` / `Chỉnh sửa` còn ghi thành ca kiểm thử hồi quy theo tham chiếu (M2) khi ADMIN bật.
- **Kiểm duyệt:** ai cũng `Báo cáo` được một bài (lý do chọn sẵn) → việc cho giảng viên; giảng viên / TA `Ẩn bài` (người đăng thấy lý do); sinh viên sửa / xoá bài của mình (sửa thì chạy lại tường lửa); 3 báo cáo → tự ẩn chờ duyệt.
- **Nhánh:** đang thi thì khoá đăng câu hỏi, bình luận, trả lời và sửa; giữ nháp. Bài cha bị xoá giữ chỗ nếu còn trả lời mà người đọc thấy được. Hết lượt AI thì bài vẫn đăng. AI không đủ tin cậy thì không tự trả lời; câu AI bị `Loại` không hiện với sinh viên và không vào RAG.
- **Kiểm F4:** giữ `threads.spec.ts` trong CI. QC dùng trình duyệt omp kiểm tay đường chính và từng nhánh lỗi US-TH-07 AC2–3 ở cả 1440 và 375 px (S27).

### F5. Escalation
1. `confidence` < ngưỡng lớp, hoặc sinh viên bấm nhờ hỗ trợ → 2. ticket OPEN (idempotent) + outbox → 3. chuông tới giảng viên và TA của lớp → 4. một người `Nhận` → 5. trả lời trong app → 6. câu trả lời vào chat riêng + chuông + **mail** cho sinh viên → 7. sinh viên hỏi tiếp (mở lại) hoặc xác nhận đã rõ → đóng; 7 ngày không phản hồi → tự đóng → 8. tuỳ chọn lưu thành tri thức (đã che thông tin cá nhân).
- **Không ai nhận:** sau 24 giờ làm việc → nhắc lại cho cả nhóm; sau 72 giờ → việc nổi lên đầu "Hôm nay" kèm số giờ đã chờ, và báo Admin nếu lớp không có ai hoạt động. Sinh viên luôn thấy trạng thái ticket ("Đang chờ giảng viên · đã gửi 3 giờ trước").
- **Nhánh:** hai người cùng nhận → người sau nhận 409 và thấy ai đã nhận; mail gửi lỗi → thử lại 3 lần, vẫn lỗi thì hiện trong `/observability`, câu trả lời trong app không bị ảnh hưởng.
- **E2E:** `escalation.spec.ts`.

### F6. Tài liệu
1. Giảng viên kéo thả file ở `/documents`, chọn loại + cờ → 2. client xin URL ký sẵn, đẩy thẳng lên object storage → 3. `ingest.jobs`: kiểm loại và kích thước, **quét mã độc (PR)**, trích văn bản, làm sạch, chia đoạn, nhúng → 4. tiến độ qua SSE; READY / FAILED kèm lý do đọc hiểu được → 5. xuất hiện trong RAG và / hoặc `/library` theo cờ.
- **Nhánh:** trùng nội dung → báo đã có, đề nghị chia sẻ sang lớp này; file scan không có lớp chữ → OCR, không đọc được thì FAILED rõ lý do; xoá tài liệu → xoá chunk + vô hiệu cache + câu trả lời cũ vẫn giữ citation nhưng đánh dấu "nguồn đã gỡ"; `COURSE_POLICY` → kích hoạt F10.
- **E2E:** `documents.spec.ts` + test `answer_key_never_retrieved`.

### F7. Điểm danh và phát biểu
1. **Tạo lịch buổi học** một lần: chọn thứ / giờ / phòng / ngày bắt đầu–kết thúc, loại trừ ngày nghỉ → sinh hàng loạt `class_sessions` (sửa từng buổi được: nghỉ, học bù) → 2. đến giờ, "Hôm nay" của giảng viên hiện việc điểm danh buổi đang diễn ra → 3. `/attendance`: chỉ chạm người vắng, ghi phát biểu ngay trên dòng → 4. `Lưu điểm danh` → 5. sinh viên xem ở `/me` hoặc hỏi AI.
- **Nhánh:** mất mạng → xếp hàng cục bộ; hai người cùng điểm danh → khoá lạc quan; sửa sau buổi học → được, ghi audit; sinh viên thấy sai → hỏi trong chat → F5 (ticket kèm ngữ cảnh buổi học).
- **E2E:** `attendance.spec.ts` (có bước ngắt mạng).

### F7b. Sinh viên tự điểm danh (sprint 10.8)
Spec: `docs/specs/FEAT-attendance-selfcheck/`. Nguyên tắc: **chỉ gắn cờ, không tự phạt; không tự ghi vắng; giảng viên quyết**.
1. Giảng viên bật **Điểm danh bằng mã** cho lớp (mặc định tắt; vị trí / mạng trường tuỳ chọn) → 2. đến buổi, `/attendance` → `Mở điểm danh` → **màn chiếu** hiện QR đổi mỗi 10 s + số đã điểm danh + đồng hồ → 3. sinh viên quét bằng camera điện thoại → trang `/checkin` tự gửi, ký bằng khoá thiết bị → «Đã điểm danh 07:03»; trong **app Android** bấm «Quét mã điểm danh» (camera trong WebView), không quét được thì nhập **mã ngắn** hiện dưới QR → 4. giảng viên (tuỳ) nhập **số đầu người**, mở **vòng 2** bất ngờ (không báo trước), **gọi tên ngẫu nhiên** 5 người → 5. `Đóng` (hoặc hết giờ tự đóng): người đã điểm danh thành **Có mặt / Muộn**, người chưa điểm danh **chưa có dòng** → 6. lưới hiện «Cần xem» (cờ: cùng máy, máy mới, quét trễ, ngoài khu vực, vắng lượt kiểm lại…) → giảng viên xem, `Đã xem` hoặc sửa tay (hoàn tác, `audit_log`) → 7. giảng viên bấm `Đánh vắng các SV chưa điểm danh` (xác nhận) → `Lưu điểm danh` → 8. sinh viên xem ở `/me` (chỉ giờ điểm danh, không thấy cờ) hoặc hỏi AI.
- **Nhánh:** mã hết hạn / sai → quét lại; cửa sổ đã đóng; không thuộc lớp; nhập mã ngắn sai quá 5 lần / phút → chờ; gửi lại cùng lượt → trả bản cũ; mất mạng → thử lại; lớp tắt tính năng → điểm danh tay như F7; giảng viên quên đóng → worker tự đóng ≤ 60 s (không ghi vắng); còn người chưa xử lý mà bấm hoàn tất → báo «Còn n sinh viên chưa điểm danh»; chứng thực app hỏng / bootloader mở → vẫn ghi, gắn cờ; từ chối quyền vị trí → vẫn ghi, gắn cờ; dữ liệu thô tự xoá sau 30 ngày.
- **E2E:** `attendance-checkin.spec.ts`, `attendance-display.spec.ts`, `checkin-code.spec.ts` (nhập mã khi không có `#token`); tải `benchmarks/load/checkin.js`; Android: `docs/sprints/10.8/qc/android-checklist.md`.

### F8. Theo dõi sinh viên
`/students` lọc "Cần chú ý" → mở hồ sơ → đọc câu nhận định rủi ro + lý do → thêm ghi chú riêng → tuỳ chọn tạo nhận xét AI → hành động: nhắn riêng cho sinh viên qua ticket do giảng viên mở (dùng lại F5 theo chiều ngược), hoặc tạo buổi ôn tập (F13).
- **Ràng buộc:** sinh viên không bao giờ thấy ghi chú hay nhãn rủi ro của mình; mọi lần xem hồ sơ ghi `audit_log`.

### F9. Bài tập: tạo → nộp → chấm → công bố
1. Giảng viên tạo bài ở **Chấm bài → tab Bài tập**: tiêu đề, mô tả, hạn, loại (ESSAY / QUIZ), cho nộp muộn + quy tắc trừ, thành phần điểm liên kết, đáp án chuẩn, rubric (AI gợi ý), kênh nhận bài cho phép → 2. công bố bài → sự kiện lịch + việc trên "Hôm nay" của sinh viên → 3. **sinh viên nộp trong app** ở `/assignments/[id]` (kéo thả file, thấy xác nhận + dấu thời gian + nộp lại được trước hạn); hoặc bài về qua Mail / ZIP / Forms / Teams → 4. khớp sinh viên → 5. `grading.jobs` làn BATCH → kết quả nháp → 6. giảng viên duyệt cạnh nhau → `Duyệt bài` → 7. `Công bố` (TEACHER) → sổ điểm + mail nhận xét + sinh viên thấy điểm, nhận xét theo tiêu chí, bằng chứng trích từ bài mình ở `/assignments/[id]`.
- **Nhánh:** nộp sau hạn → LATE + trừ theo quy tắc, hoặc bị chặn nếu bài không cho nộp muộn; file sai loại / quá cỡ → báo ngay trước khi tải; không khớp sinh viên → hàng Chưa khớp; AI gắn cờ → lên đầu hàng chờ; worker chết giữa chừng → việc được nhận lại, không chấm đôi; sinh viên KHÔNG BAO GIỜ thấy điểm nháp.
- **Cờ chèn lệnh có decision (sprint 10.5; cờ mặc định tắt):** ở bước 5, cờ `INJECTION_SUSPECTED` = regex **OR** `Structured` (gộp vào hai lượt chấm) **OR** decision (làn BATCH, bài đã che, bài ≥ 20 từ). Chỉ gắn cờ + tô câu nghi; **không đổi điểm**, không xoá chữ khỏi đầu vào, không chặn việc chấm. Bài trống / ngắn không gọi. Decision lỗi / hết hạn → tầng này vắng, cờ theo hai tầng còn lại; chấm vẫn hoàn tất. Sinh viên không thấy cờ.
- **Vòng học từ lần giảng viên sửa — «Lưu ý chấm» (sprint 10.6, D61 / D62; cờ theo lớp, mặc định tắt):** (a) mỗi lượt chấm **ghim** `guidance_version` (bản hướng dẫn của bài tập tại lúc worker nhận việc; `v0` = chưa có lưu ý, prompt như cũ) và lưu **nhận xét gốc của AI bất biến** (`ai_comments`) cạnh `ai_scores`; (b) khi đã có ≥ 5 bài đã duyệt và ≥ 3 điểm tiêu chí bị sửa ≥ 0,5, giảng viên bấm `Rút lưu ý` → job nền (BATCH, `llm.Structured`) rút các lưu ý **dạng nháp** từ điểm AI / điểm giảng viên / nhận xét gốc của AI — **không đọc văn bản bài làm**, đầu ra qua bộ dò thông tin cá nhân, mỗi lưu ý hiện `n lần sửa` ủng hộ (≥ 2); (c) giảng viên (**chỉ TEACHER**) `Duyệt` / `Bỏ` / sửa chữ từng lưu ý rồi `Áp dụng` → bản mới `v+1`; (d) `/grading` báo «N bài chấm theo bản cũ · Chấm lại» → chấm lại các **bài nháp chưa sửa**; bài **giảng viên đã duyệt** hoặc đã sửa tay **không bao giờ bị chấm lại hàng loạt** (không ghi đè điểm người đã chốt); (e) công bố: bài đã duyệt **miễn so phiên bản** (hộp công bố nêu «k bài chấm theo bản cũ: a đã sửa tay, b duyệt nguyên nháp»), bài còn nháp phải cùng bản (lưới an toàn `409 MIXED_GUIDANCE`); bài đã công bố không bao giờ bị chấm lại, muốn đổi qua phúc khảo. Không lưu ý nào tự áp; tổng, trừ muộn, làm tròn vẫn do code. Sinh viên không thấy gì.
- **Nhánh lỗi của vòng lưu ý:** chưa đủ bài đã duyệt → «Cần thêm bài đã duyệt» (`409 NOT_ENOUGH_DATA`); LLM lỗi / sai schema → thử lại ≤ 3 lần rồi dead-letter, không có nháp nửa vời, chấm và duyệt không bị ảnh hưởng; 0 lưu ý hợp lệ → «Không có lưu ý mới»; lưu ý nhắc tên / MSSV, nhắc điểm tổng / trừ muộn, hoặc chỉ có 1 ca ủng hộ → bị bỏ trước khi giảng viên thấy; hai tab `Áp dụng` → người sau `409`; worker chết giữa lô chấm lại → nhận lại, không chấm đôi; xoá dữ liệu một sinh viên → lưu ý còn ít ủng hộ hiện «Cần xem lại», không tự đổi cách chấm.
- **Ca kiểm thử hồi quy (M2, cờ ADMIN):** mỗi lần giảng viên sửa tiêu chí ≥ 1 điểm, phúc khảo `ADJUSTED` hoặc thread bị `CORRECTED` / `REJECTED` ghi một ca **theo tham chiếu** (không văn bản); khi đổi prompt / model chạy `cmd/regress run` trong DB và so đường cơ sở, «Có lùi» thì không đổi.
- **Chi tiết:** `docs/specs/FEAT-grading-guidance/` (US-GD-01…11).
- **E2E:** `assignment-lifecycle.spec.ts`.

### F10. Sổ điểm
1. Tải quy chế môn học → 2. AI trích bản nháp + danh sách "chưa rõ" → 3. giảng viên điền, `Xác nhận công thức` → 4. điểm đổ về từ: bài tập đã công bố, QUIZ, **nhập file XLSX** (giữa kỳ, cuối kỳ: ánh xạ cột, xem trước, báo dòng lỗi), sửa ô trực tiếp → 5. xem trước + giải trình → 6. `Chốt điểm` → snapshot → 7. xuất XLSX theo mẫu cột cấu hình được.
- **Sửa sau khi chốt:** `Mở khoá có lý do` (TEACHER, bắt buộc ghi lý do) → sửa → chốt lại → snapshot phiên bản mới; phiên bản cũ giữ nguyên; sinh viên bị ảnh hưởng được báo.
- **Nhánh:** chưa có quy chế / chưa xác nhận → banner, khoá chốt, AI từ chối suy diễn; quy chế mới → bản nháp mới + so sánh; hai người sửa cùng ô → 409.
- **Ghi rõ trên giao diện và file xuất:** điểm chính thức là điểm trong hệ thống quản lý đào tạo của trường; EduPilot là công cụ hỗ trợ tính và giải trình.
- **E2E:** `gradebook.spec.ts`.

### F11. Phúc khảo
1. Ở `/assignments/[id]` (điểm đã công bố) sinh viên bấm `Yêu cầu xem lại`, chọn tiêu chí và ghi lý do (trong hạn phúc khảo của bài, mặc định 7 ngày) → 2. ticket loại `GRADE_APPEAL` kèm bài làm, rubric, kết quả AI, điểm đã duyệt → 3. giảng viên xem lại trong màn duyệt → giữ nguyên hoặc sửa, bắt buộc ghi phản hồi → 4. sinh viên nhận chuông + mail → 5. nếu sửa: sổ điểm cập nhật, audit, và nếu lớp đã chốt điểm thì đi qua "mở khoá có lý do".
- **Ràng buộc:** mỗi bài một lần phúc khảo; AI không tham gia quyết định phúc khảo; số liệu phúc khảo đổ vào M13-A như một chỉ số chất lượng chấm.
- **E2E:** `grade-appeal.spec.ts`.

### F12. Luyện đề và bài QUIZ
Trích / sinh câu hỏi (nền) → duyệt → sinh viên luyện theo chủ đề hoặc thi thử → phân tích điểm yếu → "Hôm nay" gợi ý ôn. Bài QUIZ tính điểm dùng cùng màn làm bài.
- **Sinh câu hỏi học từ lần bị loại (sprint 10.6, M6; cờ `QUESTION_HINTS`, mặc định tắt):** khi giảng viên / TA `Loại` một câu AI sinh, có thể chọn nhanh một lý do (mơ hồ, sai đáp án, trùng lặp, lạc đề, độ khó bất thường, sai định dạng; bỏ qua được). Lần `Tạo câu hỏi` sau, nếu lớp đã có ≥ 5 câu bị loại kèm lý do trong 90 ngày, prompt sinh thêm tối đa 3 câu nhắc cố định ứng với các lý do hay gặp nhất (không chèn nội dung câu bị loại). Câu sinh ra vẫn ở `Chờ duyệt`, các kiểm bằng code (một đáp án đúng, trích dẫn bắt buộc) không đổi; lỗi thống kê / cờ tắt → prompt như trước. Số liệu duyệt nguyên / sửa / loại (E5) so trước / sau.
- **Chống gian lận mức cơ bản (không phải giám thị):** xáo câu và đáp án theo từng sinh viên; một lần làm; cửa sổ thời gian; đáp án và giải thích chỉ hiện sau khi bài đóng với cả lớp; **trong lúc có phiên QUIZ tính điểm đang mở, chat riêng của sinh viên đó từ chối câu hỏi nội dung** và tool `search_library` không trả tài liệu loại đề / đáp án; ghi nhận rời tab như một tín hiệu cho giảng viên xem, không tự trừ điểm.
- **E2E:** `practice.spec.ts`, `quiz-integrity.spec.ts`.

### F13. Lịch và nhắc việc
Sự kiện sinh từ bài tập, buổi học, và sự kiện giảng viên tạo (thi, ôn tập) → tháng / tuần / danh sách → nhắc 24 giờ (chuông + mail, không gửi trùng, tắt được từng loại) → ICS. Đổi hạn → lịch, "Hôm nay", câu trả lời AI đổi ngay.

### F14. Hôm nay
Mỗi module đăng ký nguồn việc; bảng đầy đủ nguồn việc sau rà soát:

| Vai trò | Nguồn việc |
| --- | --- |
| Sinh viên | Chưa có lớp → nhập mã · email chưa xác minh · hạn nộp < 24 h chưa nộp · **bài thi đang làm dở / đang mở / sắp mở trong 48 h (F19)** · QUIZ / thi trong 48 h · điểm vừa công bố · phúc khảo có phản hồi · chủ đề sai nhiều · câu trả lời của giảng viên chưa đọc · tài liệu mới (≤ 72 giờ, chưa mở thư viện lớp đó) |
| Giảng viên / TA | Buổi học đang diễn ra chưa điểm danh · buổi có lượt điểm danh bằng mã cần xem (cờ chưa bỏ, ≤ 7 ngày) · ticket chờ (kèm số giờ) · phúc khảo chờ · bài chấm "cần xem kỹ" · bài đã duyệt chưa công bố · câu trả lời AI chờ xác nhận · bài bị báo cáo · bài nộp chưa khớp · yêu cầu vào lớp chờ duyệt · email lệch MSSV chờ duyệt · công thức điểm chưa xác nhận · thiết lập lớp mới · câu hỏi chờ duyệt (từ PE) · phúc khảo bài thi chờ · bài thi chấm xong nhưng đang hoãn công bố · bài code chấm lỗi hệ thống · cặp bài code nghi giống nhau cần xem (F19) · sinh viên mới vào diện cần chú ý |
| Admin | Provider LLM lỗi · sắp chạm trần ngân sách · hàng dead-letter có việc (`outbox.dead_at` ≤ 7 ngày) · sao lưu gần nhất thất bại (**thuộc phase PR**: chưa có sao lưu tự động, xem `PRODUCTION_READINESS.md`; chưa đăng ký) · lớp không có giảng viên hoạt động |

### F15. Cấu hình LLM, ngân sách, tích hợp
Thêm provider → test → gán model theo tác vụ → fallback. **Ngân sách:** trần chi phí theo ngày và theo tháng, cấu hình toàn hệ thống và theo lớp; 80% → cảnh báo Admin; 100% → làn BATCH dừng nhận việc mới (việc xếp hàng, không mất), làn INTERACTIVE chuyển sang model rẻ nhất đã cấu hình; không bao giờ tắt hẳn chat mà không báo. **LLM nội địa / tự host:** loại provider "OpenAI-compatible" cho phép trỏ vào máy chủ trong nước hoặc trong trường — đây là lối thoát khi trường không chấp nhận gửi dữ liệu ra nước ngoài.

### F16. Quan sát hệ thống AI
Dải trạng thái → bảng yêu cầu → Drawer chi tiết → trace Jaeger. **Phân quyền sau rà soát:** nội dung prompt (dù đã che) chỉ ADMIN xem được, mỗi lần mở ghi `audit_log` kèm lý do; TEACHER chỉ thấy số liệu tổng hợp của lớp mình. Thêm trang `/admin/audit` xem nhật ký kiểm toán: **thuộc sprint 11** (US-P10-14; ADMIN; lọc thực thể / người / thời gian; chỉ tên khoá đổi, không giá trị; chính việc xem ghi `audit_log`). Trang `/admin/health` (hàng đợi, dead-letter, sao lưu, dung lượng) **thuộc phase PR** (cần nguồn sao lưu / đĩa chưa có; P-11-30), không nằm trong F16 của P10.
- **E2E:** `audit.spec.ts` (`/admin/audit`); Go: `TestAuditRBAC`.

### F17. Báo cáo lỗ hổng kiến thức
Như PRD M13-B. Bổ sung: báo cáo chỉ dùng câu hỏi của lớp đang chọn; trang không có câu giải thích về quyền riêng tư (luật chữ UI, P-11-128): quyền riêng tư nằm ở dữ liệu, báo cáo chỉ chứa câu đã che; chủ đề có dưới 3 sinh viên hỏi không hiện câu mẫu (tránh suy ngược ra cá nhân).
- **E2E:** `insights.spec.ts`; Go: `TestKnowledgeGap`.

### F18. Kết thúc học kỳ
1. Giảng viên chốt điểm → 2. Admin hoặc giảng viên `Lưu trữ lớp`: lớp thành chỉ-đọc, mã tham gia tắt, việc nền dừng, sinh viên vẫn xem được điểm và tài liệu đến hết hạn giữ dữ liệu → 3. `Xuất toàn bộ dữ liệu lớp` (ZIP: sổ điểm, điểm danh, bài nộp, nhận xét) cho giảng viên lưu hồ sơ → 4. `Nhân bản sang học kỳ mới`: tài liệu, ngân hàng câu hỏi, rubric, cấu trúc bài tập, bản nháp công thức; KHÔNG mang theo sinh viên, điểm, hội thoại → 5. job giữ dữ liệu: hội thoại và `llm_audit` xoá sau thời hạn cấu hình (mặc định 12 tháng sau khi lưu trữ); heartbeat thô 7 ngày; sổ điểm và audit giữ theo quy định lưu trữ của trường.

### F19. Thi hằng tuần (trắc nghiệm + lập trình C/C++)
Yêu cầu của thầy hướng dẫn (D54–D57). Điểm do **máy chấm** (Quiz Engine cho trắc nghiệm, sandbox cho code), **không qua LLM**; điểm **tự công bố khi bài thi đóng với cả lớp** (D56).
1. **Soạn đề.** Giảng viên / TA tạo câu trong `/questions`: trắc nghiệm (một / nhiều đáp án, đúng–sai) hoặc bài code (đề, giới hạn, test mẫu + test ẩn — nhập từng test hoặc tệp zip, lời giải mẫu). AI chỉ **gợi ý nháp** (câu trắc nghiệm; đầu vào test) vào hàng chờ duyệt (D57). Với bài code, người soạn chạy **lời giải mẫu** qua sandbox: mọi test phải đạt thì mới `Duyệt` được.
2. **Dựng bài thi.** Giảng viên vào `/exams` → `Tạo bài thi`: chọn câu đã duyệt từ ngân hàng, điểm từng câu, khung giờ mở–đóng, thời lượng, xáo trộn, thang điểm; `Xem trước` như sinh viên; `Lên lịch` (chỉ Giảng viên). Lên lịch → sinh viên có thông báo + việc ở "Hôm nay"; câu hỏi và test của bài bị khoá sửa.
3. **Làm bài.** Đến giờ mở, sinh viên bấm `Bắt đầu làm bài`: đồng hồ **phía máy chủ** (`deadline = min(giờ bắt đầu + thời lượng, giờ đóng)`), câu và đáp án **xáo theo từng lượt làm**, mỗi sinh viên **một lượt**. Trắc nghiệm dùng được ở 375 px; code cần màn hình ≥ 1024 px: soạn mã, chọn C / C++, `Chạy thử` với test mẫu (10 lần / 10 phút), `Nộp lời giải` **nhiều lần, lần cuối tính điểm**; kết quả lúc làm bài chỉ có biên dịch + test mẫu — **không** có kết quả test ẩn. Câu trả lời và mã nguồn tự lưu lên máy chủ; mất mạng không mất bài. Trong giờ thi, **chat AI bị khoá** cho người đó; hệ thống ghi số lần rời tab / dán (chỉ giảng viên xem, không tự trừ điểm).
4. **Nộp.** `Nộp bài` (xác nhận có số: còn N câu chưa trả lời) hoặc hết giờ → hệ thống tự nộp (trắc nghiệm chấm ngay; code lấy lần nộp cuối).
5. **Chấm.** Bài đã nộp vào hàng chấm riêng (không chung làn LLM): sandbox biên dịch, chạy từng test với giới hạn, so khớp; điểm = tổng trọng số test đạt. Tiến độ qua SSE.
6. **Đóng → công bố.** Hết khung giờ của cả lớp → bài **đóng**; chấm xong mọi bài → **tự công bố** (trừ khi giảng viên đã `Hoãn công bố`). Sinh viên thấy điểm, đúng / sai từng câu + đáp án đúng, kết quả test mẫu, và số test ẩn đạt / tổng; không thấy input / kết quả mong đợi của test ẩn.
7. **Giảng viên xem kết quả** ở `/exams/[id]/results`: bảng điểm lớp, phân bố, câu sai nhiều, cặp bài code nghi giống nhau (chỉ gợi ý), log rời tab / dán; xuất CSV; sửa điểm có lý do (ghi `audit_log`); đổi đáp án / bỏ câu; chấm lại khi test sai.
8. **Phúc khảo.** Trong `appeal_days` (mặc định 7) kể từ lúc công bố, sinh viên gửi **một** yêu cầu kèm lý do → việc cho Giảng viên ở "Hôm nay" → giữ nguyên hoặc sửa điểm, bắt buộc phản hồi → sinh viên được báo.
- **Nhánh lỗi:**
  - **Mất mạng giữa bài:** bản gõ giữ ở máy (khóa `exam:<attempt_id>`), dải báo "Chưa lưu lên máy chủ"; có mạng lại tự gửi; tới hết giờ vẫn mất mạng → chỉ phần đã lên máy chủ được tính (+ giảng viên có thể `Gia hạn` cả bài).
  - **Hết giờ khi đang gõ:** máy khách gửi lần lưu cuối ở giây cuối; máy chủ nhận trong `EXAM_GRACE_SECONDS` (10 s) sau hạn; sau đó tự nộp. Bài code chưa từng nộp mà có bản nháp thì bản nháp được nộp thay (đánh dấu tự động).
  - **Sandbox chết / quá tải:** `Chạy thử` báo "chưa chạy được, thử lại sau N giây"; `Nộp lời giải` vẫn được nhận và xếp hàng; chấm lỗi hệ thống (`IE`) **không bao giờ** thành 0 điểm — bài ở lại "đang chấm", giảng viên thấy việc "bài chấm lỗi hệ thống" và chấm lại; chưa chấm xong thì **không** tự công bố.
  - **Test sai do giảng viên:** sửa test → `Chấm lại` (job 202, idempotent theo `(bài nộp, phiên bản test)`) → điểm cập nhật; nếu đã công bố thì sinh viên được báo điểm đổi (có thể giảm hoặc tăng; có lý do + `audit_log`).
  - **Làm ở hai tab / hai thiết bị:** chỉ **một** nơi được ghi; nơi kia nhận "Bài đang mở ở nơi khác" kèm `Làm tiếp ở đây` (chuyển quyền; ghi sự kiện cho giảng viên).
  - **Nộp trùng:** `Idempotency-Key` → cùng kết quả; nộp lần hai (khác khoá) → 409 "Bạn đã nộp bài này".
  - **Lỗi biên dịch:** hiện lời gọn của trình biên dịch (đã cắt, bỏ đường dẫn); không trừ gì thêm ngoài việc lần nộp đó 0 test đạt; sinh viên sửa và nộp lại trong giờ.
  - **Sinh viên không làm:** không có lượt làm; giảng viên thấy "Vắng"; sinh viên thấy "Bạn không làm bài này".
  - **Mạng / máy chủ khởi động lại giữa giờ thi:** đồng hồ không đổi (tính từ DB); tải lại trang quay đúng câu đang làm.
- **Liêm chính (không phải giám thị):** khoá chat AI trong giờ làm bài (`ep:exam_lock`), một lượt làm, xáo câu / đáp án, đáp án chỉ hiện sau khi cả lớp đã đóng, log rời tab / dán (chỉ Giảng viên), so độ giống mã sau khi đóng (chỉ gợi ý, không gửi mã ra ngoài). Nói rõ với sinh viên ở màn bắt đầu.
- **E2E:** `exam.spec.ts` (trắc nghiệm + code, mất mạng giữa chừng, hết giờ tự nộp, xem điểm sau khi đóng, hai tab, rò đáp án).

## Decision cascade (dùng chung F3, F4, F9) — sprint 10.5, P-11-10 / P-11-11
Jev là lớp **thêm** xác suất, không bao giờ là cổng duy nhất, **không dùng cho điểm, mức rubric, escalate**. Giữ ba cổng: `CHAT_ROUTING` (F3 và cổng phạm vi ở F4 theo S17), `THREADS_PRECHECK` (F4), `INJECTION_FLAG` (F9). Mọi cờ mặc định tắt; chỉ dữ liệu đã che. Giữ `CHAT_ROUTING` tắt trên web thật đến khi bộ kiểm mới đạt.
```mermaid
flowchart TD
  I[Tin / bài / bài nộp] --> K{Khủng hoảng?}
  K -- có --> C[Chỉ luật tất định: không decision, không LLM]
  K -- không --> R[Luật tất định chạy trước]
  R --> D[Decision model - Scheduler, đã che]
  D -->|đủ tin cậy| F[Dùng kết quả decision - FAST]
  D -->|vùng lưỡng lự| L[LLM Structured hoặc giữ luật - FALLBACK]
  D -->|lỗi / hết hạn / 400 safety| L
  D -->|hết lượt ở tường lửa Threads| Q[Giữ luật, không hỏi mô hình sinh chữ]
  L -->|lỗi| X[Fail-closed theo cổng - FAIL_CLOSED]
```
| Cổng | Decision hỏi | Đủ tin cậy / lưỡng lự | Fallback | Cả hai lỗi |
| --- | --- | --- | --- | --- |
| F3 định tuyến chat | nhãn ý định (khi luật rơi về mặc định) | ≥ ngưỡng → dùng nhãn | giữ kết quả luật (không LLM) | giữ kết quả luật |
| F4 tường lửa Threads | «riêng tư / nêu tên người» | chỉ thêm chặn; «không» chỉ nhận khi xác suất «có» ≤ ε | Hết lượt: giữ luật. Phân vân hoặc lỗi: `Structured` nếu còn trần hệ thống | `503 POST_CHECK_UNAVAILABLE`; không lưu, giữ nháp |
| F9 cờ chèn lệnh | «bài nộp có chèn lệnh» | chỉ thêm cờ | cờ theo `Structured` (gộp lượt chấm) và regex | cờ theo các tầng còn lại; lỗi không tự gắn cờ (vẫn không đổi điểm) |

**Nhánh lỗi chung:** decision lỗi, quá hạn hoặc bị lọc an toàn đi fallback theo cổng; không thử lại trên đường chat. Tường lửa Threads phân biệt `429` lẻ với hết lượt đã xác nhận theo [SRS đợt 0 §2.2–2.3](specs/FEAT-thread-discussion/SRS-DOT-0.md#22-429-kéo-dài-s03). Mỗi lần ghi `Path` (`FAST` / `FALLBACK` / `FAIL_CLOSED`) vào nhật ký LLM để ADMIN xem ở `/observability`; hết lượt không tính vào `FAIL_CLOSED`.
**E2E:** `cascade.spec.ts` (provider `fake`: decision lỗi → fallback; cả hai lỗi → chặn Threads; tin khủng hoảng không có lời gọi decision), `TestCascadeThreadsHTTP` (HTTP thật + Postgres, nhánh a, b, c, f + `cascade_path`); chi tiết `docs/specs/FEAT-decision-model/US.md`.
