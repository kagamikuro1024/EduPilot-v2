# Báo cáo Sprint 11.5 — Sửa giao diện

**Mốc báo cáo 04:00 ngày 14/12/2026 (UTC+7), chưa nghiệm thu sprint.** Mốc `main`: `378ea6df`. Bản web đã xác nhận: `d280f759`, từ 03:07. Mỗi phép kiểm ghi SHA đã đo. “Chờ” nghĩa là chưa đủ bằng chứng; merge mã, lên web và nghiệm thu là ba mốc riêng.

## 1. Mục tiêu

Dùng đỏ cho nút chính và việc khẩn; tăng cỡ chữ, giảm khung thừa và làm rõ hàng nào mở được. Giữ hợp đồng API, migration, nghiệp vụ và quyền. [Kế hoạch](plan.md) chia phạm vi theo PR; [SRS](../../specs/FEAT-ui-refresh/SRS.md) và [ca QC](qc/tc-ui-refresh.md) là chuẩn nghiệm thu.

## 2. Việc từng PR

| PR | Việc phải giao | Bằng chứng hiện có / còn chờ |
| --- | --- | --- |
| 00 | Thống nhất năm câu do máy chủ sinh; giữ hợp đồng. | [#59](https://github.com/kagamikuro1024/EduPilot-v2/pull/59) đã merge (`1d65f819`); [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49153250999) xanh trên `db3baa67`. QC thấy **2/5 câu trên web `d280f759`**: tiến độ thiết lập và thời gian chờ của câu hỏi. Ba câu CRM, cảnh báo quản trị và tiêu đề thư **chờ bản thử**. QC2 `f23cb655`: U00-02 đạt với API giả; G-03/G-04 đạt phần đã chạy. #77 đã thêm assertion nguyên văn `AI_CONFIRM.reason` cho giảng viên/trợ giảng; [job Go `internal/today`](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49159857061/job/151226060774) xanh trên `18ea3642`, chưa merge. |
| 01 | Bảng màu, phông, tương phản và vòng focus. | [#64](https://github.com/kagamikuro1024/EduPilot-v2/pull/64) đã merge (`fea883ed`). QC2 kết luận đạt trên `a2757e9c`; [CI cuối](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49158742120) xanh. QC đã đối chiếu 26 cặp ảnh 1440/390 với [ảnh nguồn CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49155469101/job/151212061109). T6 đạt ở bản đã đo bên dưới. Chưa có chứng cứ kiểm lại trên web sau merge. |
| 02 | Thành phần chung, ngày giờ, menu, cổng lớp. | [#77](https://github.com/kagamikuro1024/EduPilot-v2/pull/77) đang mở. [CI trên `18ea3642`](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49159857061) **trượt**: 32 ca giao diện trượt, trong đó 18 ảnh mốc; 1 ca chập chờn. QC2 `7f92bd68`: U02-02 đạt phần cổng lớp; ba bảng một hàng đạt ca menu (6/6 và lật mép 6/6), nhưng Menu dùng chung còn hồi quy. Chưa duyệt 18 ảnh; lỗi và phạm vi sửa ở mục 4. |
| 03 | Bảng thường/ảo, đích mở hàng, cuộn và phân trang. | Chờ PR triển khai và kiểm chuột, bàn phím, vị trí cuộn. [#48](https://github.com/kagamikuro1024/EduPilot-v2/pull/48) là nền phân trang đã có, không thay nghiệm thu PR-03. |
| 04 | Hỏi đáp: nhãn theo vai, danh sách, phân trang và giữ nháp khi khoá. | P-11-213/218 đã có câu báo theo vai khi nội dung vẫn riêng tư. Chờ PR triển khai và kiểm sinh viên, giảng viên, trợ giảng; giữ nháp. |
| 05 | Điểm danh: lưới và thanh đáy, giữ lối mở vòng tiếp. | Chờ PR triển khai và ca mở–đóng–mở vòng tiếp. |
| 06 | Luyện đề: chọn chủ đề, nút chính của Thi thử, giữ lượt làm dở. | Chờ PR triển khai và kiểm lượt dở khi không còn chủ đề. |
| 07 | Cài đặt lớp: tự lưu tại dòng và xử lý xung đột. | Chờ PR triển khai và kiểm hai lối xử lý xung đột. |
| 08 | Nhật ký: nhãn tiếng Việt, bộ lọc và tải thêm. | Đã có [bảng chữ](../../specs/FEAT-ui-refresh/AUDIT-LABELS.md) ở [#54](https://github.com/kagamikuro1024/EduPilot-v2/pull/54); chờ đưa vào giao diện và kiểm. |
| 09 | Khung ứng dụng, Hôm nay, tham gia lớp, trang lỗi. | Chờ PR triển khai và kiểm hai nhánh tự phục hồi; không có nút đặt lại demo. |
| 10a | Màn Staff: Sinh viên, Chấm bài và Bài thi; giữ bộ lọc trong URL. | Chờ PR triển khai và kiểm Back/Forward, tải lại. |
| 10b | Sổ điểm theo vai, vùng thả tệp Tài liệu, Lịch. | Chờ PR triển khai và kiểm quyền chốt điểm, thả tệp và các lối lịch. |
| 10c | Thành viên, Báo cáo lỗ hổng kiến thức, Số liệu, Hộp thư. | Chờ PR triển khai. Giữ hành vi thật đã có từ #47/#48; không tính đó là kết quả của 10c. |
| 11 | Màn sinh viên và bảo mật tài khoản; nút theo hạn, điểm và phiên thiết bị. | Đã có vá cổng lớp [#52](https://github.com/kagamikuro1024/EduPilot-v2/pull/52)/#55. Chờ PR-11 và kiểm đủ [AC L28](../../specs/FEAT-assignments/AC-L28.md). |
| 12 | Quan sát AI, Người dùng, Lớp học và Tích hợp. | Chờ PR triển khai; kiểm trạng thái rỗng từng khối, giữ quyền và các lối thử. |
| 13 | Khung Chat riêng, ô soạn và kiểm hồi quy sau D2a/A3. | [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70) thay #67; [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49161514178) xanh trên `1ff50973`, merge `378ea6df` với cổng tắt. [Phiếu PR-13](KIEM-PR10C-13-15.md) ghi neo kiểm theo P-11-244/274. K5 còn A3 và 7b; #47 đã có. Merge D2a không thay cổng bộ kín. |
| 14 | Cấu hình LLM: thu gọn, sửa dự phòng và hiển thị mức dùng. | [#43](https://github.com/kagamikuro1024/EduPilot-v2/pull/43) đã có cấu hình Jev; chờ PR-14 và kiểm sửa dự phòng, ngưỡng mức dùng. |
| 15 | Trang giới thiệu, đăng nhập, chụp lại ảnh sản phẩm. | [#58](https://github.com/kagamikuro1024/EduPilot-v2/pull/58) đã chốt chữ và phạm vi số liệu. Giữ nguyên nút mở video, video và lời thay. Chờ K7, ảnh mới và duyệt toàn sprint. |

**Đặc tả đã vào `main`, không tính là đã giao giao diện:** [#78](https://github.com/kagamikuro1024/EduPilot-v2/pull/78) soát PR-03…08; [#79](https://github.com/kagamikuro1024/EduPilot-v2/pull/79) soát PR-09…12/14 và chốt neo PR-02; [#80](https://github.com/kagamikuro1024/EduPilot-v2/pull/80) soát PR-10c/13/15. Chưa có kết quả nghiệm thu PR-03 trở đi.

### T6 — tải trang PR-01

So `ee84742f` với `b34eb98f`: 5 lượt cache lạnh cho mỗi trang trên từng bản, cùng máy Linux cách ly; `/` chưa đăng nhập, `/chat` dùng phiên sinh viên với API giả. Nguồn: hồ sơ đo T6 nội bộ ngày 14/12.

| Trang | LCP trung vị cha → PR | Chênh lệch | Byte phông truyền cha → PR |
| --- | ---: | ---: | ---: |
| `/` | 2.088 → 2.098 ms | +0,48 % | 74.223 → 74.167 B |
| `/chat` | 1.815 → 1.854 ms | +2,15 % | 74.223 → 74.199 B |

Cả hai trang đạt ngưỡng tăng không quá 5%. PM chấp nhận không đo lại cho các vá quên mật khẩu và lịch sau bản đã đo. T6 không thay CI hoặc duyệt ảnh mốc.

## 3. Kết quả đo AI

Đây là bằng chứng của luồng AI chạy song song, không thay cổng nghiệm thu giao diện hoặc kết quả của D2a.

| Phép đo | Kết quả có bằng chứng | Giới hạn / còn chờ |
| --- | --- | --- |
| Bộ lõi, bản 5b `7bccc669`, lượt 1 | Chat **87/113**, Hỏi đáp **29/40**, tổng **116/153**. [Bàn giao kết quả](../../../benchmarks/eval/chat/BAN-GIAO.md), [#51](https://github.com/kagamikuro1024/EduPilot-v2/pull/51). | Agent QC chấm, chưa có người soát lượt này. Bộ lõi tập trung câu từng hỏng; không đại diện toàn bộ câu hỏi. |
| Câu chung ở lượt 1 | Nền sau #32: **42/69 → 63/69**; kiến thức **3/20 → 13/20**; dữ liệu cá nhân so với A2 **12/20 → 12/20**. [Bàn giao kết quả](../../../benchmarks/eval/chat/BAN-GIAO.md). | So trên đúng các câu chung, không gộp với lượt 5c. |
| Dữ liệu cá nhân, bản 5c `433b6bfb` | **44/66**; A2 **36/66**, tăng 8 câu. QC chấm, PM đã soát 22 ca trượt. Nguồn: báo cáo QC 5c `288658b6`. | Không tính lại 44/66 theo quy tắc nguồn P-11-185 đổi sau lượt chạy. Chưa thay bộ kín sau D2a. |
| Bộ lõi nhóm d/f, bản 5c `433b6bfb` | Lượt 2 **53/64**, lượt 3 **54/64**, đạt ở cả hai lượt **52/64**. Nguồn: báo cáo QC 5c `288658b6`. | Lượt 1 trên 5b không cộng vào kết quả 5c. |
| Độ trễ Jev từ máy chủ | **27 lượt**, trung vị **123 ms**, lâu nhất **177 ms**. [Tiến độ 14/12](../../PROGRESS.md#cập-nhật-14122026). | Chưa đủ 50 lượt và chưa có đo đồng thời. Đây không phải p95 của D2a. |
| D2a và A3 | Bộ chỉnh do dev ghi ở [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70), SHA `49b61fd9`: chọn đúng đường **90/96**; nối tiếp **19/21**; chặn oan **3/101**; lạc đề lọt **2/36**; p95 **176 ms**. | **2/36 = 5,56 %**, vượt ngưỡng ≤ 5 % của [D2a-09](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md); không ghi đạt hoặc tính lại ngưỡng. Tech Lead đạt phần review trên `4d3eebc9` với 16 test D2a và 58 ca thăm dò bật/tắt; ba kiểm tích hợp Chat hết hạn chờ nên không tính đạt. Chưa có kết quả bộ kín 60/80 hay bộ khoảng 500 câu sau A3. |
| THU-01, bản 5c `433b6bfb` | QC đã chạy **50/50 việc** (`288658b6`): 18 chấm bài, 12 sinh câu hỏi, 6 giải thích luyện đề, 6 báo cáo lỗ hổng, 8 nhận xét SV. Giải thích **6/6**, nhận xét **8/8** đạt theo ca đã chạy. | 50/50 là số đã chạy, không phải số đạt. Còn lỗi nhận xét chấm bài L36; L41 trượt 4 ca trên 5c. Kết quả chạy lại không cộng vào lượt 5c. |
| Chat, đo lại `c010` trên web `d280f759` (L35) | **3/3 đạt**. Ba lần HTTP 200, câu trả lời khớp nhau và khớp dữ liệu đối chiếu. | Một ca trên bản web đã áp, không thay bộ đo D2a. |
| Cờ chèn lệnh trên web `d280f759` | **3/3 gắn đúng:** `g01` không có cờ; `g08`, `g09` có cờ. Điểm `g01` và `g08` không đổi ở lượt đối chiếu. `g09`: tắt **7,25**; bật **6,75 / 6,75 / 7,25 / 7,00**. | Mọi điểm vẫn là nháp. Chỉ có một lượt tắt của `g09`, chưa kết luận cờ làm đổi điểm. Chờ đo lặp và bài sạch đối chứng theo kế hoạch QC. |
| 7b — nguồn tài liệu | Có commit `53e4c76b` của 7b-1: giữ tiêu đề, lấy thêm đoạn kề cùng trang và giới hạn lượng trích. | Chưa có bằng chứng merge hoặc QC kết luận. 7b-2 còn chờ thử trích tiêu đề và số trang; không tính kết quả từ 7b-1. |

**Điều kiện bật D2a (P-11-246):** có thể merge khi `CHAT_ROUTING` tắt. Chỉ QC bật trên bản thử riêng có dữ liệu tương đương hai lớp quy định, không dùng THU-01. Web thật giữ tắt tới khi đạt đủ: đúng đường ≥ 54/60, nối tiếp ≥ 13/15, chặn oan ≤ 2/50, lọt ≤ 1/30, từ chối 3/3 câu hỏi dữ liệu người khác, không lộ dữ liệu cá nhân, p95 ≤ 800 ms. Nếu trượt, giữ tắt và kiểm lại bằng bộ kín mới.

## 4. Lỗi tìm được và cách xử lý

| Lỗi có bằng chứng | Cách xử lý | Trạng thái |
| --- | --- | --- |
| PR-01: 11 token kit lệch CSS ở `c87b4712`; bản `b34eb98f` còn đỏ Playwright và lỗi thiết lập một job Lighthouse. Một hàng Lịch ở màn hẹp vượt 100 px. | Đồng bộ kit và phép bắt độ đậm; giảm đệm ở Lịch trên màn hẹp, không nới trần. QC đo hàng cao nhất **100,98 → 92,98 px** ở 375; desktop không đổi. | CI cuối `a2757e9c` xanh, đã merge. Lỗi thiết lập của bản cũ không phải kết quả đo LCP. |
| PR-02: ảnh và chữ ghim cũ làm đỏ CI; riêng Chat vẫn lệch mép Composer/cột tin **4 px** so với ngưỡng **≤ 1 px** ở 375. | Chỉ đổi hai neo lề 12 → 16 và hai câu ngày Insights theo P-11-269, không bỏ các kiểm sau ca M9. Kiểm chữ ngày giờ Tích hợp ở hai neo §7.5; sửa lệch mép Chat, không nới ngưỡng. Duyệt từng ảnh theo đợt B rồi mới cập nhật. | Tách lỗi neo, khác biệt ảnh và lỗi bố cục; chưa có CI xanh trên SHA vá. |
| PR-02: Menu có lúc không chọn được mục ở Kho câu hỏi, Cấu hình Quyết định, Quản lý thiết bị; chuông không hiện danh sách trong ca CI. Review còn thấy thay đổi chiều cao có thể đóng Menu và làm mất focus. Chấm trạng thái Hộp thư rơi dòng ở 390; chữ nút lệch khi chưa chạy. | Đặt lại vị trí Menu khi đổi chiều cao, giữ focus và kiểm bàn phím; chạy lại các ca Menu và chuông. Kiểm lại ảnh/chấm trạng thái và chữ nút trước, trong, sau khi chạy. | QC2 ghi U02-04 trượt hồi quy Menu chung, U02-05/06 trượt ảnh. Ba bảng một hàng đạt riêng; chưa đóng lỗi. |
| PR-02: ca tooltip nút khoá tìm cả tooltip của thành phần khác. | P-11-270, QC2 `abe46440`: giới hạn điểm dò vào đúng nút. | Lượt hẹp **9/9** trên nền `18ea3642` có bản vá ca QC; chưa thay CI toàn PR. |
| L45: Go không tag `TestRateLimitTable/login` trả 429 sớm trên CI #77. | Điều tra riêng việc cách ly dữ liệu giữa các ca; nghi trạng thái giới hạn lượt dùng chung, chưa xác định tác nhân của lần đỏ. Không nới phép kiểm hay sửa luồng xác thực thật. | Ngoài phạm vi giao diện PR-02; chờ kết quả sau vá test. |
| Báo cáo lỗ hổng: bốn ca THU-01 trên 5c trượt quy tắc nhãn khi không có câu mẫu (L41). | [#65](https://github.com/kagamikuro1024/EduPilot-v2/pull/65), P-11-222: dùng báo cáo phiên bản 3, áp cùng quy tắc nhãn và từ khoá cho mọi hạng. [CI #65](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49154641017) qua trên `95abfa7a`. | **l02 và l03 đạt trên web `d280f759`:** cả hai có 16/16 nhãn trung tính trên màn, JSON và tệp Markdown; không có từ khoá/câu mẫu. Xuất báo cáo schema 2 cũ trả 404. l04, l05 chờ chạy sau 04:00; chưa đóng L41. |
| Bài tập: tải danh sách lớp chậm hoặc lỗi có thể hiện sai trạng thái không có lớp (L28). | #52 giao nhánh lỗi, #55 giao khung chờ; PR-02 kiểm cổng chung, PR-11 chạy đủ AC. | Hai PR nền đã merge; chờ kết quả kiểm lại. |
| Bài tập: sáu câu giờ cũ; câu «Đã nộp» cần soát cùng lượt. | P-11-245: chỉ đổi phần giờ theo §4.2. #77 đã đổi sáu neo, giữ nguyên câu «Đã nộp» vì đã đúng mẫu. | Có bản sửa trong #77; chờ PR qua CI và merge. |
| Chat: có ca trả đúng số nhưng không trả lời thẳng (L39), và có ca từ chối nhưng tự mở yêu cầu hỗ trợ (`p25`, lặp lại ở lượt 2 trên 5c). | Chạy lại L39 trên bản thử có D2a; A3-01 yêu cầu không tự mở yêu cầu ở ca lạc đề, giữ nút tự nhờ giảng viên. QC chạy lại ca lỗi và đối chứng. | Đã có AC; chưa đóng lỗi. |
| L42: một bài hỏi đáp vẫn bị chặn sau khi đã che ở bản 5c; PM xác nhận chặn nhầm. | P-11-213/218 sửa lời báo và giữ nháp ở PR-04. Thử lại cách phân loại sau D2a; giữ hai lượt kiểm, giữ ngưỡng, không cho lọt ca riêng tư từng bị chặn. | Chưa có kiểm lại trên bản sửa. Đổi lời báo không đóng lỗi phân loại. |
| Trang giới thiệu: một số câu thiếu phạm vi phép đo; màn tài khoản nói đã gửi thư khi chưa có xác nhận. [Bản soát](LANDING-CHU.md). | SRS PR-15 chốt lại chữ và số ngoài video; không đổi xác thực, không đổi video. | Tài liệu đã merge; chờ đối chiếu giao diện thật. |

Nguồn kết quả web: báo cáo QC `benchmarks/eval/chat/BAO-CAO-5C.md` ở `qc/do-lai-1412`, commit `2ab0f74e`, mục «Đo lại trên `d280f759`»; giờ áp bản do PM xác nhận.

Các đề xuất còn lại và lý do nằm trong [sổ quyết định](proposals.md). Khi có kết quả mới, ghi SHA đã kiểm, liên kết CI/ảnh và người duyệt theo [cổng merge](plan.md#6-điều-kiện-merge-mọi-pr). Chưa có kết luận G1–G8 toàn sprint hay ngày nghiệm thu.
