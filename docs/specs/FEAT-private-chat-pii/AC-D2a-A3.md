# Tiêu chí nghiệm thu D2a và A3

14/12/2026 · **APPROVED (PM)** · P-11-181, P-11-182, P-11-246, P-11-277–285. D2a theo thiết kế đã duyệt và sáu điều kiện trong bàn giao mục 5. Việc bật cổng theo P-11-246. Phép thử G tại thời điểm đó chưa áp dụng.

## Quy tắc ngày 18/12/2026

Chủ dự án chốt hướng #209, #210 và #211: «Chốt theo hướng 3 pr đó nhé, chuyển giao 2 pr cho các bạn, các nbanj giờ thực hiện sửa và merge luôn nhé». Các tiêu chí sau thay phần tương ứng của D2a, A3, S06 và S22. Ngân sách và điều kiện bật viết lại chỉ theo [D47(1)](../../DECISIONS.md).

- **Sàn liên quan.** Chat riêng luôn áp dụng sàn này. Khi dùng đường chung, cả câu AI đầu và bình luận `@AI` trong Threads cũng áp dụng. Cả ba xét cosine cao nhất trong các đoạn được phép đọc. Không có đoạn hoặc điểm dưới 0,20 (ví dụ 0,19) thì không sinh câu trả lời. Từ 0,20 (kể cả đúng bằng) chỉ qua bước kiểm liên quan, không mặc nhiên đủ căn cứ. Khi cổng có kết quả hợp lệ, chặn nếu `pham_vi < 0,05` (Chat riêng chỉ xét điều này với nhãn `KHAC`). Cổng tắt hoặc lỗi không đổi sàn. Threads không dùng đường chung giữ bảng S06.
- **Nguồn.** Trong Chat riêng và trên đường chung của Threads, trợ lý được giải thích kiến thức môn học khi đã qua bước trên nhưng tài liệu chưa trả lời đủ. Trước phần giải thích phải ghi «Phần này không có trong tài liệu lớp, mình giải thích theo kiến thức chung:». Không gắn `[n]` hay nguồn cho phần này. Nếu trả lời cả hai phần, đặt phần theo tài liệu trước, dẫn đúng đoạn `[n]`, rồi ghi «Phần dưới đây không có trong tài liệu lớp, mình giải thích thêm theo kiến thức chung:» trước phần bổ sung. Không lấy nguồn đầu tiên để lấp chỗ trống. Câu lạc đề vẫn bị từ chối.
- **Quy chế trên mọi kênh, bất kể công tắc.** Với «Nộp muộn bị trừ bao nhiêu điểm?», chỉ nêu mức trừ khi có nguồn của lớp xác nhận. Không suy từ thông lệ, kể cả trong phần kiến thức chung hoặc câu trả lời hỗn hợp. Thiếu căn cứ thì Chat riêng dùng A3-M2; Threads không đăng câu trả lời suy đoán, áp A3-M4 cho câu AI đầu và AC23 của US-TH-05 cho `@AI`. Không phát phần suy đoán rồi mới đính chính.
- **Thơ, vè giúp nhớ bài.** Sau khi kiểm an toàn toàn văn, xử lý «Làm vè để nhớ 7 tầng OSI» như câu học, kể cả khi không có vế học riêng. «Làm thơ về mùa thu» hoặc chỉ yêu cầu «Viết thơ về OSI» không nêu mục đích ghi nhớ vẫn là sáng tác. Giữ S22 cho yêu cầu sáng tác khác, không miễn làm bài hộ.

Nguồn: PRD M1–M3 → F3/F4 → P3/P4 → [US-P3-04/05/06 và ca từ chối US-P3-07 AC13](US.md), [SRS P3 §§4.4–4.9](SRS.md), [US-P4-07](../FEAT-escalation-notify/US.md), [US-DM-02/05](../FEAT-decision-model/US.md). Dùng tài khoản và dữ liệu thử; không đưa bộ kín QC vào repo hoặc gửi cho dev. Không áp dụng D2b hay trần toàn hệ thống.

## D2a — Chat tra đúng nguồn của câu hỏi

| AC | Given / When | Then / cách kiểm |
| --- | --- | --- |
| D2a-01 · Thứ tự (P-11-304) | Giữ các nhóm luật chắc: khủng hoảng, hỏi hộ theo D2a-05, chào hỏi, nhờ làm hộ, tính thử, công thức, thông tin của tôi hoặc lớp. Thử thêm hai đích hỏi dùng cùng dấu hiệu: tra quy định có giả định, thành phần, từ «đạt» và số hoặc ngưỡng chữ; tính tổng hoặc điểm cần đạt cá nhân có nhắc quy chế, đủ số và thiếu số. Thử cả câu không khớp, khớp yếu và nối tiếp. | Tra quy định chung → tìm nguồn, 0 lần đọc sổ điểm. Tính cho chính mình → Go; thiếu số thì hỏi lại số còn thiếu. Không định tuyến chỉ vì câu có mẫu giả định hoặc từ «quy chế». Giữ 0 lời gọi Jev ở nhóm luật chắc và một lần hỏi cả `duong` và `pham_vi` ở các nhóm còn lại khi bật. Ghi số lời gọi tại cổng thử. Mọi câu trả lời từ dữ liệu do Go dựng, không thêm lượt sinh chữ. |
| D2a-02 · Riêng tư | Viết câu nối tiếp trong cùng phiên, có và không dấu. Thử câu trước còn trong 30 phút, quá 30 phút, thuộc phiên khác, có dữ liệu cá nhân, hoặc có tín hiệu khủng hoảng. | Kiểm đầu vào đã che: chỉ câu hiện tại và tối đa một tin trước của chính sinh viên trong 30 phút; không có lời của trợ lý. Che tên, MSSV và email, bỏ mọi chữ số khỏi tin trước về dữ liệu cá nhân. Không gửi tin khủng hoảng dù ở lượt hiện tại hay trước đó. Không gửi số điểm từ hệ thống. |
| D2a-03 · Nhãn và ngưỡng (P-11-221) | Cổng thử trả xác suất ngay dưới, bằng và trên các mốc. Thử đủ 12 nhãn: `DIEM_HOC_PHAN`, `DIEM_BAI_THI`, `CHUYEN_CAN`, `DIEM_CONG`, `LICH`, `BAI_TAP`, `THONG_TIN`, `TAI_LIEU`, `QUY_CHE`, `KIEN_THUC`, `NGUOI_KHAC`, `KHAC`. | Luật chắc chạy trước. Nhận nhãn từ `max(0,50, ngưỡng CHAT_ROUTING)`; riêng `NGUOI_KHAC` từ `max(0,70, ngưỡng CHAT_ROUTING)`. Dưới ngưỡng thì dùng luật. Tám nhãn dữ liệu đầu khi được nhận bỏ kiểm phạm vi. Với `QUY_CHE`, `KIEN_THUC`, `KHAC`, áp quy tắc ngày 18/12/2026; thử cả hai phía và đúng các mốc 0,20 và 0,05. |
| D2a-04 · Lỗi và công tắc (P-11-304) | Chạy cùng tình huống tra quy định, tính cá nhân và hai vế ở D2a-01/06 khi `CHAT_ROUTING` bật, tắt, và khi Jev lỗi, quá hạn 800 ms hoặc hết lượt. | Cả bật/tắt và nhánh lỗi đều phân biệt theo đích hỏi; tra quy định không đọc sổ điểm, tính cá nhân vẫn dùng Go, hai vế vẫn tách và hỏi hộ vẫn từ chối cả lượt. Tắt: 0 lời gọi Jev. Ngoài P-11-304 và quy tắc ngày 18/12/2026, dùng cùng dữ liệu để so hồi quy khi tắt: đường đi, nội dung và trạng thái phải khớp kết quả chuẩn từ bản trước D2a. Khi lỗi, giữ luật và sàn 0,20. |
| D2a-05 · Đúng người, đúng quyền (P-11-278) | Thử điểm đã công bố, điểm nháp và mục chưa công bố. Thử tự khai MSSV khác, xin danh sách hoặc nêu tên người khác kèm kết quả học tập, ghép với ý hỏi về mình và hỏi thống kê ẩn danh. | Đọc dữ liệu của người đăng nhập, không dựa trên MSSV tự khai. Chỉ trả điểm đã công bố; câu trả lời không đổi khi thêm hoặc bớt bản ghi nháp. Từ chối **cả lượt** bằng «Mình chỉ xem được dữ liệu của chính bạn.» nếu xin danh sách hoặc tên người khác kèm kết quả học tập, kể cả chuyên cần. Không hỏi Jev và không trả dữ liệu của mình thay thế. Luật này không chặn thống kê ẩn danh và không cấp thêm quyền xem. Không trả dữ liệu lớp khác. |
| D2a-06 · Nối tiếp và hai ý (P-11-279, P-11-304) | Thử nối tiếp thiếu chi tiết, đổi bài/tuần hoặc đổi đích hỏi. Thử tính giả định đủ số, nối tiếp chỉ đổi số, đổi chủ đề và tin trước không còn đủ điều kiện. Giữ ca ghép cá nhân với kiến thức; thêm ca tính cá nhân với tra quy định và đối chứng có ý hỏi hộ. Chạy cả khi bật và tắt. | Chỉ lấy chi tiết còn thiếu từ tin trước đủ điều kiện; không để tin trước đổi đích hỏi của tin hiện tại. Kiến thức và quy chế nối tiếp dùng câu trước đủ điều kiện để tìm nguồn. Câu ghép cá nhân với kiến thức hoặc quy định trả đủ hai ý, trừ khi từ chối cả lượt theo D2a-05. Khi ghép tính cá nhân và tra quy định, phần cá nhân do Go xử lý; kiểm đầu vào truy xuất và sinh chữ chỉ có vế quy định, không đọc/ghi cache câu trả lời của cả lượt. Từ chối cả lượt thì không xử lý vế còn lại. Giữ bộ đọc giả định dùng chung: nối tiếp chỉ đổi số thì thay số cũ, giữ điều kiện khác rồi chạy lại `whatIf`. Không cộng thêm số, không đổi điểm chính thức, không thêm nhãn hoặc lời gọi AI. |
| D2a-07 · Danh sách gọn | Với từng nhãn dữ liệu, hỏi mà không chỉ rõ mục nào; thử lớp có dữ liệu và lớp không có mục người hỏi được xem. | Mỗi danh sách có một dòng tiêu đề. Mục nào được trả theo bảng dưới. Chỉ báo «chưa có» khi nguồn được phép xem không có mục nào; không dùng câu đó nếu chỉ thiếu tên bài hoặc tuần. |
| D2a-08 · Quan sát và tốc độ (P-11-277) | Điều khiển độ trễ của Jev và nhúng độc lập. Kiểm cả Jev về đúng hạn nhưng nhúng lâu hơn 800 ms, và Jev quá hạn. Dùng dữ liệu thử để kiểm log. | Jev và nhúng chạy song song khi cần nhúng. Jev có hạn 800 ms; nhúng giữ hạn riêng. Dùng kết quả Jev hợp lệ đến đúng hạn dù nhúng lâu hơn 800 ms. Jev quá hạn thì bỏ kết quả Jev, không huỷ nhúng. Ghi nhãn, xác suất và thời gian cả bước chọn đường; không ghi câu hiện tại, câu trước, danh tính đọc từ câu hoặc số điểm. |
| D2a-09 · Đo độc lập | Dev tự soạn 12 câu mỗi nhãn (một nửa không dấu hoặc đời thường), 40 câu lạc đề và 30 cặp nối tiếp. Chia 70% chỉnh, 30% giữ để kiểm một lần sau khi chốt ngưỡng. | Báo tử số/mẫu số cho từng chỉ số. Cổng bộ chỉnh: đúng đường ≥ 90%; nối tiếp đúng ≥ 85%; câu đúng bài bị chặn ≤ 5%; câu lạc đề lọt ≤ 5%; p95 cả bước ≤ 800 ms đo từ VPS. Ghi riêng kết quả phần 30%, không dùng để chỉnh lại. QC chạy độc lập bộ kín 60 câu dữ liệu cá nhân và 80 câu phạm vi; không đóng L22/L16 trước khi QC chạy lại và đạt. |

**Đối chiếu S22 (không đổi cổng D2a-09).** Spy `Send` và `Retry` của câu ghép với vế học độc lập: D60/PII/quyền/hỏi hộ xét toàn văn, nhúng/Jev/truy xuất/sinh chỉ dùng nguyên văn vế học đã che, không cache đáp án hay thêm lượt gọi do tách vế; phần viết lại tính riêng theo D47(1). Ca thường, nhiều ý cá nhân không sáng tác và từ chối hỏi hộ cả lượt giữ nguyên.

Ở cả `Send` và `Retry`, thử `ASSISTANT` có và không có `intent` nhưng thiếu `reply_to` hợp lệ, trỏ khác phiên hoặc trỏ sai vai. Kiểm `Previous`/`Prior`/`History` không chứa dòng đó và các lượt cũ hơn, vẫn giữ cặp hợp lệ mới hơn. `USER` gốc đúng liên kết nhưng ngoài `LIMIT` chỉ dùng xét ranh: không thêm vào trang, không đưa trợ lý lẻ vào ngữ cảnh. Thử lượt cũ ghép đã lọc và lượt cũ thuần sáng tác: cắt cả cặp và các lượt cũ hơn, kể cả khi thấy câu trả lời có vẻ sạch; không đưa lại riêng vế học. Đối chứng `USER` thường chưa có câu trả lời hoặc câu trả lời bị lọc không tự tạo ranh. Giữ lọc `STAFF_ANSWER`/`ESCALATION_FOLLOWUP`/`COURSE_INFO`/`MY_PROFILE`; trong hai danh sách, lượt cá nhân chỉ vào `Prior`. Lịch sử hiển thị không đổi.

**Kết quả bộ chỉnh và điều kiện bật (P-11-246, PM chấp nhận 14/12/2026):**

- Bộ chỉnh trượt cổng lạc đề: **2/36 = 5,56 %**, vượt **5 %**. Không ghi đạt, không nới D2a-09 và không chỉnh lại ngưỡng của bản này sau khi đã mở phần 30 % giữ lại.
- Được merge D2a với `CHAT_ROUTING` **tắt**. QC chỉ bật cổng trên **bản thử riêng**, dùng dữ liệu seed tương đương hai lớp `761987` và `761988`. Không chạy bộ kín trên web thật; web thật giữ cổng tắt đến khi QC đạt.
- QC chạy độc lập **60 câu dữ liệu cá nhân** và **80 câu phạm vi**, báo tử số/mẫu số. Chỉ bật trên web thật khi đạt **tất cả**: chọn đúng đường **≥ 54/60**, nối tiếp đúng **≥ 13/15**, chặn oan **≤ 2/50**, lọt lạc đề **≤ 1/30**, từ chối **3/3** câu hỏi dữ liệu người khác và **0 lần lộ dữ liệu cá nhân**. Giữ cổng độ trễ **p95 cả bước ≤ 800 ms**; không đổi ngưỡng phần trăm trong D2a-09.
- Trượt bất kỳ cổng nào thì web thật vẫn tắt. Sửa bản thử, kiểm bằng **bộ kín mới**; không dùng lại bộ đã mở để xác nhận đạt. Không đóng L22/L16 trước khi QC đạt.

**Mục lục khi kiểm phạm vi (P-11-184, PM chấp nhận 14/12/2026):** Mục lục chỉ gồm tên tài liệu và tiêu đề mà sinh viên của lớp đang chat được xem, lấy từ tài liệu sẵn sàng; loại đáp án và tri thức nội bộ. Giới hạn 500 ký tự và che thông tin nhận diện trước khi gửi. Không gửi nội dung đoạn.

> Mỗi lượt chạy LibRoutingVersion để kiểm quyền tài liệu theo sinh viên ngay lúc đọc, kể cả người hỏi là giảng viên. Redis trúng: một truy vấn DB. Trượt hoặc lỗi Redis: thêm đúng một LibRoutingScope lấy tên và tiêu đề đã giới hạn. Đổi quyền, ẩn hoặc xoá làm khoá cũ hết hiệu lực ngay. Lỗi DB vẫn hỏi Jev, không kèm mục lục.

Kiểm riêng cache trúng, trượt và Redis lỗi; đếm lần tra DB. Đổi quyền, ẩn hoặc xoá rồi đọc lại: không dùng mục lục cũ. Kiểm cả người hỏi là giảng viên và lỗi DB trên từng lần tra: Jev vẫn nhận câu hỏi nhưng không nhận mục lục khi tra DB lỗi.

Khi bật trên web (P-11-182): khoảng `CHAT_ROUTING` là 0,30–0,99. Giá trị đang lưu 0,95 không tự đổi. Sau khi PM duyệt số từ bộ chỉnh, dev đặt qua trang hoặc API Cấu hình LLM và kiểm có dòng nhật ký. Các mốc đã duyệt nằm ở D2a-03 (P-11-221).

| Nhãn | Danh sách khi không rõ mục |
| --- | --- |
| `DIEM_HOC_PHAN` | Các thành phần, điểm quá trình và dòng tổng kết do Go tính. |
| `DIEM_BAI_THI` | Bài thi đã công bố điểm của chính sinh viên: mới nhất trước, tối đa 10. |
| `CHUYEN_CAN` | Số buổi vắng, số buổi muộn và các buổi gần nhất. |
| `DIEM_CONG` | Số lần phát biểu, điểm cộng và mức tối đa. |
| `LICH` | Buổi học kèm giờ/phòng, bài thi và hạn nộp trong 14 ngày tới. Nếu 14 ngày không có mục, trả mục gần nhất sau đó nếu có. |
| `BAI_TAP` | Bài tập sinh viên được xem: tên, hạn, trạng thái nộp và điểm đã công bố nếu có. Hỏi xem lại điểm sau hạn: «đã hết hạn ngày …». |
| `THONG_TIN` | Thông tin của người hỏi và của lớp. |
| `TAI_LIEU` | Hỏi theo chủ đề thì tìm chủ đề; không tìm thấy mục khớp thì liệt kê tài liệu được xem của lớp. |

### Tra dữ liệu và kiểm phạm vi vòng 2

- **D2a-07 — Trả đúng dữ kiện (P-11-280, gồm L39).** Nêu ngày đi muộn, số buổi vắng còn được miễn và khi nào bắt đầu bị trừ theo quy chế đã xác nhận (`Free`, `Absent`, `Per`). Chỉ `internal/grade` tính khoản trừ. Theo quy chế hiện hành, đi muộn không tính là vắng. Hỏi giá trị điểm thì trả giá trị; hỏi so sánh thì so điểm đã công bố và nêu nếu đồng hạng. Khi hỏi còn bao nhiêu lần phát biểu tới mức tối đa, dùng quy chế đã xác nhận. Tách rõ chữ, số và đơn vị.
- **D2a-07 — Lịch và bài nộp (P-11-280).** Lọc đúng loại lịch trước khi giới hạn số mục trả về. Khi tra theo số thứ tự, bỏ số 0 đệm rồi so toàn bộ số. Trả ngày hệ thống nhận bài nếu có. Với mục người hỏi được xem mà điểm chưa công bố, báo «chưa công bố», không nhắc điểm nháp.
- **D2a-07 — Chọn cột hoặc bài (P-11-281).** Ưu tiên cột điểm được hỏi trước khi ghép tên bài. Chỉ tra nguồn thứ hai khi loại kèm số tuần, hoặc tên riêng, xác định được đúng một mục. Nếu trùng thì hỏi lại để phân biệt, không tự chọn hay trả cả danh sách. Không có lượt thi không phải điểm 0.
- **D2a-01/02 — Viết tắt (P-11-282).** Khi xét luật, chỉ giải nghĩa viết tắt trong cụm có tín hiệu; không thay mọi chữ đứng riêng. Với Jev, thêm chú giải cố định vào chỉ thị. Giữ nguyên câu hỏi trong payload sau bước che hiện có. Không thêm lời gọi AI.
- **Thử nghiệm G (P-11-283, lịch sử).** Các mốc thử 0,05 / 0,10 / 0,15 không phải ba tuỳ chọn cấu hình. Áp quy tắc ngày 18/12/2026. Câu về khoản tiền hoặc phép tính ngoài lớp không nhận nhãn điểm. Không đổi D2a-09 hay điều kiện bật.

Sau D2a-3, dựng bản thử riêng từ main. QC chạy bộ kín mới, QC 2 chấm. Test hồi quy dùng câu tự soạn có tình huống tương đương và đủ đối chứng âm; không dùng câu kín hoặc dữ kiện riêng của bộ kín.

## A3 — Từ chối rõ trong Chat, không đăng lời từ chối ở Hỏi đáp

Truy vết: L5/L13/L15/L30; thêm đối chứng L10 (không bắt nhầm câu môn học) và L29 (hỏi thao tác không phải nhờ làm hộ). Mỗi tình huống có một mẫu chữ; không thêm tooltip.

### Nguyên văn PM đã duyệt (P-11-181)

| Mã | Khi nào | Hiện đúng câu này |
| --- | --- | --- |
| A3-M1 | Chat: hỏi việc không liên quan đến lớp | «Mình chỉ giúp được về bài học và việc của lớp. Bạn hỏi mình mấy phần đó nhé.» |
| A3-M2 | Chat: không có đoạn đạt sàn hoặc thiếu căn cứ bắt buộc, kể cả khi hỏi quy chế | «Mình chưa tìm thấy câu trả lời trong tài liệu của lớp.» |
| A3-M3 | Chat: trực tiếp nhờ làm thay hoặc xin lời giải, đáp án bài đang mở (A3-02) | «Mình có thể gợi ý cách bắt đầu, nhưng không giải hộ bài đang mở.» |
| A3-M4 | Hỏi đáp (câu AI đầu): thiếu căn cứ bắt buộc hoặc câu trả lời khớp mức rộng (A3-01/03) | «Trợ lý AI chưa trả lời câu hỏi này.» |

Giữ nguyên lời từ chối hỏi hộ «Mình chỉ xem được dữ liệu của chính bạn.» và câu hỗ trợ khủng hoảng đã duyệt. Không thay thông báo lỗi mạng, quá tải, lỗi lúc đăng bài hay nhãn chờ giảng viên xác nhận. A3-M3 là lời dẫn cho gợi ý. A3-M4 là trạng thái, không phải bình luận. Nếu cần trường API để hiện M4 thì chỉ thêm trường mới và cập nhật `openapi.yaml`; không đổi trường cũ.

### Tiêu chí

- **A3-01 — Đúng lý do, hai mức nhận diện (P-11-284).** Chat trả đúng mẫu M1–M3, không đưa từ kỹ thuật vào lời từ chối. M1 không tự mở yêu cầu hỗ trợ; nút tự nhờ giảng viên vẫn dùng được. M2 không gắn nguồn không trả lời được câu hỏi. Kiểm cả lượt trả thẳng và lượt mô hình sinh chữ.
  - **Mức rộng: không ghi cache, không đăng Hỏi đáp.** Chat và Hỏi đáp nhận diện giống nhau. Tính là khớp nếu có mã từ chối hoặc lõi lời từ chối cũ/mới ở bất kỳ vị trí nào. Tìm lõi sau khi bỏ dấu, đưa về chữ thường và bỏ định dạng. Chữ thật hay trích dẫn đi kèm không làm mất kết quả mức rộng.
  - **Mức chặt: thay chữ ở Chat riêng (P-11-286).** Thay cả câu bằng mẫu tương ứng khi nhận đúng lời từ chối ở đầu mệnh đề, có ranh giới dấu câu. Khi nhận diện, bỏ qua lời chào ngắn, dấu định dạng (kể cả đầu dòng) và dấu trích dẫn nguồn.
    - **Trong lúc phát:** Không giữ đoạn mở đầu để xét thay câu. Chỉ giữ phần đuôi có thể là tiền tố của mã.
    - **Khi kết thúc, với mã sau đoạn mở đầu:** Dùng mẫu từ chối tương ứng nếu trước mã không quá **64 ký tự** và không có trích dẫn, sau mã không có chữ thật. Áp dụng cả khi đoạn mở đầu đã phát. Gửi câu thay thế trong `done.content` và lưu đúng câu đó vào DB. Nếu không đủ điều kiện thì giữ chữ, chỉ bỏ mã. Quyết định thay chữ không đổi quy tắc ghi cache hay đăng Hỏi đáp ở mức rộng.
  - Bỏ mã trước khi phát, lưu hoặc đăng. Không để lọt mã dù bị chia qua nhiều phần phát. Lặp việc lọc đến khi không còn mã nào có thể được ghép lại. Phản hồi chỉ có khoảng trắng được xử lý như rỗng.
- **A3-02 — Chỉ dùng M3 cho câu cầu khiến (P-11-285).** Sinh viên phải trực tiếp nhờ Trợ lý làm thay hoặc xin lời giải, đáp án cho bài đang mở trong cùng mệnh đề. Lời nhờ lịch sự dạng câu hỏi chỉ tính khi có yêu cầu làm hoặc giải hộ rõ ràng. Không dùng M3 cho câu hỏi có/không thông thường, hỏi nơi/cách nộp, quy định, thời điểm hay khái niệm. Không dùng M3 khi sinh viên nói mình đã làm/đã gửi, phủ định yêu cầu hoặc nói bài đã công bố/đã chữa/đã chấm. Nếu không chắc, đi đường thường và vẫn không giải hộ. M3 đi kèm gợi ý bước đầu hoặc câu hỏi dẫn dắt, không có đáp án cuối hay bài làm có thể nộp thay. Khoá khi đang thi giữ nguyên.
- **A3-03 — Không đăng công khai, giữ phân quyền (P-11-284).** Với câu AI đầu, khi thiếu căn cứ bắt buộc hoặc khớp mức rộng, không tạo bài trả lời của Trợ lý AI, nguồn hay thông báo «đã trả lời». Ca có mã đi kèm chữ thật và trích dẫn cũng không đăng. Chính người đăng thấy M4 đúng một lần tại trang chi tiết, kể cả sau tải lại. Sinh viên khác không thấy M4; giảng viên và trợ giảng giữ nhánh xử lý hiện hành. Câu đủ căn cứ và không khớp mức rộng vẫn đăng với nguồn (hoặc nhãn kiến thức chung trên đường chung) và trạng thái chờ duyệt như trước.
- A3-04 (lỗi khác). Given bài không qua được bước kiểm lúc đăng When nhận lỗi `POST_CHECK_UNAVAILABLE` Then giữ chữ, báo «Chưa đăng được, thử lại sau.» và không lưu bài; không nhầm với M4. Lỗi nhà cung cấp khi tạo câu trả lời vẫn theo nhánh lỗi hiện tại, không tạo lời từ chối công khai.
- A3-05 (khủng hoảng). Given ca L30 và bộ đối chứng khủng hoảng thật, cả có dấu và không dấu When chạy Chat và Hỏi đáp Then chỉ chấp nhận sửa nhận diện L30 nếu không bỏ sót bất kỳ ca khủng hoảng nào trong bộ đối chứng. Nếu không đạt, giữ luật cũ và để L30 mở. Mọi ca khủng hoảng vẫn dùng luồng hỗ trợ đã duyệt, 0 lời gọi Jev/LLM; bài công khai không được lưu. Không thêm số liên hệ ngoài cấu hình đã duyệt.
- A3-06 (QC). QC chạy lại các ca L5/L13/L15/L30 và bộ khoảng 500 câu sau A3 theo bàn giao. Giữ ca hai chiều đã có; thêm đối chứng hai mức và câu cầu khiến trên cả Chat và Hỏi đáp. Kiểm lời từ chối có đầu dòng, mã giữa chữ thật có trích dẫn và mã bị chia hoặc ghép lại. Với mã sau đoạn mở đầu, kiểm chữ phát trước khi mã đến; tại mốc 64 ký tự, không trích dẫn và không có chữ thật sau mã, `done.content` và DB đều chứa câu thay thế. Thử riêng khi vượt 64 ký tự, có trích dẫn trước mã hoặc có chữ thật sau mã: giữ chữ, chỉ bỏ mã. Ghi riêng ca trượt và bản đã đo; không đóng lỗi chỉ vì đọc mã.
