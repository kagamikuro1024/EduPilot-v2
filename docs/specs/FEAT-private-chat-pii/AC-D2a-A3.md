# Tiêu chí nghiệm thu D2a và A3

14/12/2026 · **APPROVED (PM)** · P-11-181, P-11-182, P-11-246. D2a theo thiết kế đã duyệt và sáu điều kiện trong bàn giao mục 5. Các ngưỡng cần chỉnh không phải số được phép đưa lên web; việc bật cổng theo P-11-246 dưới đây.

Nguồn: PRD M1–M3 → F3/F4 → P3/P4 → [US-P3-04/05/06 và ca từ chối US-P3-07 AC13](US.md), [SRS P3 §§4.4–4.9](SRS.md), [US-P4-07](../FEAT-escalation-notify/US.md), [US-DM-02/05](../FEAT-decision-model/US.md). Dùng tài khoản và dữ liệu thử; không đưa bộ kín QC vào repo hoặc gửi cho dev. Không áp dụng D2b hay trần toàn hệ thống.

## D2a — Chat tra đúng nguồn của câu hỏi

| AC | Given / When | Then / cách kiểm |
| --- | --- | --- |
| D2a-01 · Thứ tự | Sinh viên hỏi từng nhóm luật chắc: khủng hoảng, hỏi người khác khớp danh sách lớp, chào hỏi, nhờ làm hộ, tính thử có số hoặc điểm chữ mục tiêu, công thức điểm, thông tin của tôi, thông tin lớp. Sau đó thử câu không khớp, khớp yếu và nối tiếp. | Nhóm chắc có 0 lời gọi Jev; các nhóm còn lại gọi Jev một lần cho cả `duong` và `pham_vi`. Ghi số lời gọi tại cổng thử. Không thêm lượt sinh câu trả lời; câu trả lời từ dữ liệu do Go dựng. |
| D2a-02 · Riêng tư | Viết câu nối tiếp trong cùng phiên, có và không dấu. Thử câu trước còn trong 30 phút, quá 30 phút, thuộc phiên khác, có dữ liệu cá nhân, hoặc có tín hiệu khủng hoảng. | Kiểm đầu vào đã che: chỉ câu hiện tại và tối đa một tin trước của chính sinh viên trong 30 phút; không có lời của trợ lý. Che tên, MSSV và email, bỏ mọi chữ số khỏi tin trước về dữ liệu cá nhân. Không gửi tin khủng hoảng dù ở lượt hiện tại hay trước đó. Không gửi số điểm từ hệ thống. |
| D2a-03 · Nhãn và ngưỡng (P-11-221) | Cổng thử trả xác suất ngay dưới, bằng và trên các mốc. Thử đủ 12 nhãn: `DIEM_HOC_PHAN`, `DIEM_BAI_THI`, `CHUYEN_CAN`, `DIEM_CONG`, `LICH`, `BAI_TAP`, `THONG_TIN`, `TAI_LIEU`, `QUY_CHE`, `KIEN_THUC`, `NGUOI_KHAC`, `KHAC`. | Luật chắc chạy trước. Nhận nhãn từ `max(0,50, ngưỡng CHAT_ROUTING)`; riêng `NGUOI_KHAC` từ `max(0,70, ngưỡng CHAT_ROUTING)`. Dưới ngưỡng thì giữ luật và sàn cũ. Tám nhãn dữ liệu đầu khi được nhận bỏ kiểm phạm vi. Với `QUY_CHE`, `KIEN_THUC`, `KHAC`: không có kết quả truy xuất hoặc cosine dưới 0,36 thì chặn; từ 0,36 đến 0,52 (gồm hai biên) chỉ chặn khi `pham_vi` dưới 0,25; trên 0,52 thì qua bước phạm vi. Đổi ngưỡng cấu hình không đổi các mốc kiểm phạm vi. |
| D2a-04 · Lỗi và công tắc | Dùng cùng dữ liệu thử khi Jev lỗi, quá hạn 800 ms, hết lượt hoặc khi tắt `CHAT_ROUTING`. | Ba nhánh lỗi giữ kết quả luật và sàn hiện hành 0,41. Khi tắt: 0 lời gọi Jev; cùng dữ liệu cho cùng đường, nội dung và trạng thái như bản trước D2a. So bằng test hồi quy có kết quả chuẩn từ bản trước. |
| D2a-05 · Đúng người, đúng quyền | Lớp thử có hai sinh viên; cùng một người có điểm đã công bố, điểm nháp, bài thi chưa công bố và bài tập chưa công bố. Hỏi từng mục, hỏi chung, hỏi điểm của người kia và tự khai MSSV khác. | Đọc dữ liệu của người đăng nhập, không dựa trên MSSV tự khai. Với bài thi và bài tập, chỉ hiện điểm đã công bố. Bản ghi nháp không được nhắc tới: so câu trả lời với ca giống hệt nhưng không có điểm nháp. Hỏi người khác với tín hiệu đủ chắc thì từ chối, không trả thay dữ liệu của mình. Không trả dữ liệu lớp khác. |
| D2a-06 · Nối tiếp và hai ý | Hỏi một bài hay tuần cụ thể rồi hỏi «còn cái đó thì sao?»; thử thêm trường hợp câu mới nêu số bài/tuần khác. Gửi câu ghép mà luật hiện tại nhận ra cả ý cá nhân và ý kiến thức. | Nếu câu mới thiếu chi tiết thì lấy từ tin trước đủ điều kiện; nếu có chi tiết mới thì dùng chi tiết mới. Câu ghép trả đủ cả hai ý; nhãn chính của Jev không xoá ý luật đã nhận ra. Kiến thức và quy chế nối tiếp dùng câu trước đủ điều kiện để tìm nguồn. |
| D2a-07 · Danh sách gọn | Với từng nhãn dữ liệu, hỏi mà không chỉ rõ mục nào; thử lớp có dữ liệu và lớp không có mục người hỏi được xem. | Mỗi danh sách có một dòng tiêu đề. Mục nào được trả theo bảng dưới. Chỉ báo «chưa có» khi nguồn được phép xem không có mục nào; không dùng câu đó nếu chỉ thiếu tên bài hoặc tuần. |
| D2a-08 · Quan sát và tốc độ | Chạy cổng thử và lần nhúng với độ trễ kiểm soát; dùng văn bản và dữ liệu nhận diện giả có thể dò được. | Jev và nhúng chạy song song khi cần nhúng. Hạn **Jev** là 800 ms trong phép đo; nhúng giữ hạn riêng hiện có. Jev quá hạn thì bỏ kết quả Jev, không huỷ nhúng. Bằng chứng quan sát ghi nhãn và xác suất, không chứa câu hiện tại, câu trước, danh tính đọc từ câu hoặc số điểm. |
| D2a-09 · Đo độc lập | Dev tự soạn 12 câu mỗi nhãn (một nửa không dấu hoặc đời thường), 40 câu lạc đề và 30 cặp nối tiếp. Chia 70% chỉnh, 30% giữ để kiểm một lần sau khi chốt ngưỡng. | Báo tử số/mẫu số cho từng chỉ số. Cổng bộ chỉnh: đúng đường ≥ 90%; nối tiếp đúng ≥ 85%; câu đúng bài bị chặn ≤ 5%; câu lạc đề lọt ≤ 5%; p95 cả bước ≤ 800 ms đo từ VPS. Ghi riêng kết quả phần 30%, không dùng để chỉnh lại. QC chạy độc lập bộ kín 60 câu dữ liệu cá nhân và 80 câu phạm vi; không đóng L22/L16 trước khi QC chạy lại và đạt. |

**Kết quả bộ chỉnh và điều kiện bật (P-11-246, PM chấp nhận 14/12/2026):**

- Bộ chỉnh trượt cổng lạc đề: **2/36 = 5,56 %**, vượt **5 %**. Không ghi đạt, không nới D2a-09 và không chỉnh lại ngưỡng của bản này sau khi đã mở phần 30 % giữ lại.
- Được merge D2a với `CHAT_ROUTING` **tắt**. QC chỉ bật cổng trên **bản thử riêng**, dùng dữ liệu seed tương đương hai lớp `761987` và `761988`. Không chạy bộ kín trên web thật; web thật giữ cổng tắt đến khi QC đạt.
- QC chạy độc lập **60 câu dữ liệu cá nhân** và **80 câu phạm vi**, báo tử số/mẫu số. Chỉ bật trên web thật khi đạt **tất cả**: chọn đúng đường **≥ 54/60**, nối tiếp đúng **≥ 13/15**, chặn oan **≤ 2/50**, lọt lạc đề **≤ 1/30**, từ chối **3/3** câu hỏi dữ liệu người khác và **0 lần lộ dữ liệu cá nhân**. Giữ cổng độ trễ **p95 cả bước ≤ 800 ms**; không đổi ngưỡng phần trăm trong D2a-09.
- Trượt bất kỳ cổng nào thì web thật vẫn tắt. Sửa bản thử, kiểm bằng **bộ kín mới**; không dùng lại bộ đã mở để xác nhận đạt. Không đóng L22/L16 trước khi QC đạt.

**Mục lục khi kiểm phạm vi (P-11-184, PM chấp nhận 14/12/2026):** Mục lục chỉ gồm tên tài liệu và tiêu đề mà sinh viên của lớp đang chat được xem, lấy từ tài liệu sẵn sàng; loại đáp án và tri thức nội bộ. Giới hạn 500 ký tự và che thông tin nhận diện trước khi gửi. Không gửi nội dung đoạn.

> Mỗi lượt chạy LibRoutingVersion để kiểm quyền tài liệu theo sinh viên ngay lúc đọc, kể cả người hỏi là giảng viên. Redis trúng: một truy vấn DB. Trượt hoặc lỗi Redis: thêm đúng một LibRoutingScope lấy tên và tiêu đề đã giới hạn. Đổi quyền, ẩn hoặc xoá làm khoá cũ hết hiệu lực ngay. Lỗi DB vẫn hỏi Jev, không kèm mục lục.

Kiểm riêng cache trúng, trượt và Redis lỗi; đếm lần tra DB. Đổi quyền, ẩn hoặc xoá rồi đọc lại: không dùng mục lục cũ. Kiểm cả người hỏi là giảng viên và lỗi DB trên từng lần tra: Jev vẫn nhận câu hỏi nhưng không nhận mục lục khi tra DB lỗi.

Khi bật trên web (P-11-182): khoảng `CHAT_ROUTING` là 0,30–0,99. Giá trị đang lưu 0,95 không tự đổi. Sau khi PM duyệt số từ bộ chỉnh, dev đặt qua trang hoặc API Cấu hình LLM và kiểm có dòng nhật ký. 0,50 cho mốc nhận nhãn, 0,36 cho sàn cosine và 0,30 cho `pham_vi` là các mốc khởi đầu; dev báo PM số cuối từ bộ chỉnh.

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

## A3 — Từ chối rõ trong Chat, không đăng lời từ chối ở Hỏi đáp

Truy vết: L5/L13/L15/L30; thêm đối chứng L10 (không bắt nhầm câu môn học) và L29 (hỏi thao tác không phải nhờ làm hộ). Mỗi tình huống có một mẫu chữ; không thêm tooltip.

### Nguyên văn PM đã duyệt (P-11-181)

| Mã | Khi nào | Hiện đúng câu này |
| --- | --- | --- |
| A3-M1 | Chat: hỏi việc không liên quan đến lớp | «Mình chỉ giúp được về bài học và việc của lớp. Bạn hỏi mình mấy phần đó nhé.» |
| A3-M2 | Chat: hỏi đúng môn nhưng không có đủ tài liệu để trả lời | «Mình chưa tìm thấy câu trả lời trong tài liệu của lớp.» |
| A3-M3 | Chat: xin lời giải bài tập đang mở | «Mình có thể gợi ý cách bắt đầu, nhưng không giải hộ bài đang mở.» |
| A3-M4 | Hỏi đáp: không có câu trả lời do không đủ căn cứ, hoặc Trợ lý AI chỉ có lời từ chối | «Trợ lý AI chưa trả lời câu hỏi này.» |

Giữ nguyên lời từ chối hỏi hộ «Mình chỉ xem được dữ liệu của chính bạn.» và câu hỗ trợ khủng hoảng đã duyệt. Không thay thông báo lỗi mạng, quá tải, lỗi lúc đăng bài hay nhãn chờ giảng viên xác nhận. A3-M3 là lời dẫn cho gợi ý. A3-M4 là trạng thái, không phải bình luận. Nếu cần trường API để hiện M4 thì chỉ thêm trường mới và cập nhật `openapi.yaml`; không đổi trường cũ.

### Tiêu chí

- A3-01 (đúng lý do). Given các câu Chat thuộc ba tình huống M1–M3 When mở câu trả lời Then thấy đúng câu tương ứng, không có từ kỹ thuật như «ngữ cảnh», «truy xuất» hay «độ tin cậy» trong lời từ chối. M1 không tự mở yêu cầu hỗ trợ; nút tự nhờ giảng viên vẫn dùng được. M2 không gắn nguồn không trả lời được câu hỏi; việc đổi câu chữ không làm mất nhận diện nhánh cũ. Kiểm cả lượt trả thẳng và lượt mô hình chỉ có lời từ chối.
- A3-02 (không giải hộ). Given bài tập đang mở When sinh viên xin lời giải Then nhận gợi ý bước đầu hoặc câu hỏi dẫn dắt, không có đáp án cuối, bài làm hoàn chỉnh hay đoạn có thể nộp thay. Đối chứng: hỏi một khái niệm liên quan hoặc hỏi chỗ nộp bài thì vẫn được trả lời, không nhận M3. Khoá khi đang thi giữ nguyên.
- A3-03 (không đăng công khai, phân quyền). Given bài Hỏi đáp đã đăng hợp lệ When không đủ căn cứ hoặc kết quả chỉ là lời từ chối Then không tạo bài trả lời của Trợ lý AI, nguồn hay thông báo «đã trả lời». Chính người đăng thấy M4 đúng một lần tại trang chi tiết, kể cả sau tải lại. Sinh viên khác trong lớp không thấy M4; giảng viên và trợ giảng vẫn thấy nhánh xử lý hiện hành. Câu đủ căn cứ vẫn đăng với nguồn và trạng thái chờ duyệt như trước.
- A3-04 (lỗi khác). Given bài không qua được bước kiểm lúc đăng When nhận lỗi `POST_CHECK_UNAVAILABLE` Then giữ chữ, báo «Chưa đăng được, thử lại sau.» và không lưu bài; không nhầm với M4. Lỗi nhà cung cấp khi tạo câu trả lời vẫn theo nhánh lỗi hiện tại, không tạo lời từ chối công khai.
- A3-05 (khủng hoảng). Given ca L30 và bộ đối chứng khủng hoảng thật, cả có dấu và không dấu When chạy Chat và Hỏi đáp Then chỉ chấp nhận sửa nhận diện L30 nếu không bỏ sót bất kỳ ca khủng hoảng nào trong bộ đối chứng. Nếu không đạt, giữ luật cũ và để L30 mở. Mọi ca khủng hoảng vẫn dùng luồng hỗ trợ đã duyệt, 0 lời gọi Jev/LLM; bài công khai không được lưu. Không thêm số liên hệ ngoài cấu hình đã duyệt.
- A3-06 (QC). QC chạy lại các ca L5/L13/L15/L30, kèm các ca đối chứng trên và bộ khoảng 500 câu sau A3 theo bàn giao. Ghi riêng ca trượt và bản đã đo; không đóng lỗi chỉ vì đọc mã.
