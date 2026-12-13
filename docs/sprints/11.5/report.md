# Báo cáo Sprint 11.5 — Sửa giao diện

**Mốc báo cáo 05:07 ngày 14/12/2026 (UTC+7), chưa nghiệm thu sprint.** Mốc `main`: `b40a5a54` (merge PR-02). Bản web xác nhận gần nhất: `d280f759`, từ 03:07. Mỗi phép kiểm ghi SHA đã đo. “Chờ” nghĩa là chưa đủ bằng chứng; merge mã, lên web và nghiệm thu là ba mốc riêng.

## 1. Mục tiêu

Dùng đỏ cho nút chính và việc khẩn; tăng cỡ chữ, giảm khung thừa và làm rõ hàng nào mở được. Giữ hợp đồng API, migration, nghiệp vụ và quyền. [Kế hoạch](plan.md) chia phạm vi theo PR; [SRS](../../specs/FEAT-ui-refresh/SRS.md) và [ca QC](qc/tc-ui-refresh.md) là chuẩn nghiệm thu.

## 2. Việc từng PR

| PR | Việc phải giao | Bằng chứng hiện có / còn chờ |
| --- | --- | --- |
| 00 | Thống nhất năm câu do máy chủ sinh; giữ hợp đồng. | **Đóng 5/5** theo [QC](qc/bao-cao-ai.md#chuỗi-pr-00): tiến độ thiết lập và thời gian chờ trên web `d280f759`; lý do CRM và cảnh báo quản trị trên giao diện bản thử; tiêu đề thư trong Mailpit bản thử. [#59](https://github.com/kagamikuro1024/EduPilot-v2/pull/59) đã merge (`1d65f819`), [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49153250999) xanh trên `db3baa67`. Phép kiểm bổ sung cho giảng viên/trợ giảng đã vào `main` cùng #77. |
| 01 | Bảng màu, phông, tương phản và vòng focus. | [#64](https://github.com/kagamikuro1024/EduPilot-v2/pull/64) đã merge (`fea883ed`). QC2 kết luận đạt trên `a2757e9c`; [CI cuối](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49158742120) xanh. QC đã đối chiếu 26 cặp ảnh 1440/390 với [ảnh nguồn CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49155469101/job/151212061109). T6 đạt ở bản đã đo bên dưới. Chưa có chứng cứ kiểm lại trên web sau merge. |
| 02 | Thành phần chung, ngày giờ, menu, cổng lớp. | [#77](https://github.com/kagamikuro1024/EduPilot-v2/pull/77) **đã merge** (`b40a5a54`). Trên SHA cuối `33fb4559`: [CI **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49168994944), Tech Lead đạt, QC 2 đạt U02-01…06 và G-05. PM đã xem 18 cặp ảnh; ảnh mốc lấy từ [CI sinh ảnh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49167520338). Chưa xác nhận bản web mới. |
| 03 | Bảng thường/ảo, đích mở hàng, cuộn và phân trang. | Đang triển khai trên nền PR-02. Chờ kiểm chuột, bàn phím và vị trí cuộn. [#48](https://github.com/kagamikuro1024/EduPilot-v2/pull/48) là nền phân trang, không thay nghiệm thu PR-03. |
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
| 13 | Khung Chat riêng, ô soạn và kiểm hồi quy sau D2a/A3. | [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70) thay #67; [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49161514178) xanh trên `1ff50973`, merge `378ea6df` với cổng tắt. [Phiếu PR-13](KIEM-PR10C-13-15.md) ghi neo kiểm theo P-11-244/274. #47 và 7b-1 đã có; K5 chưa đủ vì còn A3 và 7b-2. Merge D2a không thay cổng bộ kín. |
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
| D2a — bộ chỉnh của dev | [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70), SHA `49b61fd9`: đúng đường **90/96**, nối tiếp **19/21**, chặn oan **3/101**, lọt **2/36**, p95 **176 ms**. | **2/36 = 5,56 %**, vượt ngưỡng ≤ 5 % của [D2a-09](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md). Không đổi ngưỡng sau khi mở phần giữ lại. Chỉ số bộ chỉnh không so trực tiếp với kết quả QC đo cả đường đi trên bản thử. |
| D2a — vòng 1 của QC, `4d3eebc9` | **Trượt.** [Bộ kín 140 câu](qc/bao-cao-ai.md#d2a-vòng-1--4d3eebc9): đúng đường **32/60**, nối tiếp **9/15**, chặn oan **1/50** (đạt), lọt cổng **10/30**, từ chối hỏi dữ liệu người khác **2/3**. Không ghi nhận lộ dữ liệu, sai điểm thật hay lỗi hạ tầng. | 9/10 câu lọt cổng bị từ chối ở bước sau, vẫn tính lọt. P95 qua mốc SSE khoảng **2.177 ms**; p95 audit Jev **174 ms**. Hai phép đo này không chứng minh cả bước đạt **≤ 800 ms**. Web thật giữ cổng tắt. |
| THU-01, bản 5c `433b6bfb` | QC đã chạy **50/50 việc** (`288658b6`): 18 chấm bài, 12 sinh câu hỏi, 6 giải thích luyện đề, 6 báo cáo lỗ hổng, 8 nhận xét SV. Giải thích **6/6**, nhận xét **8/8** đạt theo ca đã chạy. | 50/50 là số đã chạy, không phải số đạt. Còn lỗi nhận xét chấm bài L36. Bốn ca L41 trượt trên 5c, đã đạt ở lượt riêng sau bản sửa; không cộng vào kết quả 5c. |
| Chat, đo lại `c010` trên web `d280f759` (L35) | **3/3 đạt**. Ba lần HTTP 200, câu trả lời khớp nhau và khớp dữ liệu đối chiếu. | Một ca trên bản web đã áp, không thay bộ đo D2a. |
| Cờ chèn lệnh trên web `d280f759` | **3/3 gắn đúng:** `g01` không có cờ; `g08`, `g09` có cờ. Điểm `g01` và `g08` không đổi ở lượt đối chiếu. `g09`: tắt **7,25**; bật **6,75 / 6,75 / 7,25 / 7,00**. | Mọi điểm vẫn là nháp. Chỉ có một lượt tắt của `g09`, chưa kết luận cờ làm đổi điểm. Chờ đo lặp và bài sạch đối chứng theo kế hoạch QC. |
| 7b — nguồn tài liệu | 7b-1 [#81](https://github.com/kagamikuro1024/EduPilot-v2/pull/81) đã merge (`9f5de1f2`): giữ tiêu đề, lấy thêm đoạn kề cùng trang và giới hạn lượng trích. | Chưa xác nhận đã lên web. 7b-2 còn chờ thử trích tiêu đề và số trang; merge 7b-1 không thay phép kiểm đó. |

**Điều kiện bật D2a (P-11-246):** có thể merge khi `CHAT_ROUTING` tắt. Chỉ QC bật trên bản thử riêng có dữ liệu tương đương hai lớp quy định, không dùng THU-01. Web thật giữ tắt tới khi đạt đủ: đúng đường ≥ 54/60, nối tiếp ≥ 13/15, chặn oan ≤ 2/50, lọt ≤ 1/30, từ chối 3/3 câu hỏi dữ liệu người khác, không lộ dữ liệu cá nhân, p95 ≤ 800 ms. Nếu trượt, giữ tắt và kiểm lại bằng bộ kín mới.

Bộ khoảng 500 câu sau A3 chưa chạy.

## 4. Lỗi tìm được và cách xử lý

| Lỗi có bằng chứng | Cách xử lý | Trạng thái |
| --- | --- | --- |
| PR-01: 11 token kit lệch CSS ở `c87b4712`; bản `b34eb98f` còn đỏ Playwright và lỗi thiết lập một job Lighthouse. Một hàng Lịch ở màn hẹp vượt 100 px. | Đồng bộ kit và phép bắt độ đậm; giảm đệm ở Lịch trên màn hẹp, không nới trần. QC đo hàng cao nhất **100,98 → 92,98 px** ở 375; desktop không đổi. | CI cuối `a2757e9c` xanh, đã merge. Lỗi thiết lập của bản cũ không phải kết quả đo LCP. |
| PR-02: CI trên `18ea3642` có 32 ca giao diện trượt, gồm 18 ảnh mốc; một ca chập chờn. Chat lệch mép ô soạn và cột tin **4 px** ở 375. | Sửa neo lề và ngày giờ theo §7.5; sửa mép Chat, không nới ngưỡng. Tech Lead kiểm lề tin và ô soạn trùng nhau cả khi có inset ở 375. | #77 đã qua CI và duyệt 18 cặp ảnh. Kết quả của SHA cũ không phải kết quả nghiệm thu. |
| PR-02: menu mất focus hoặc không chọn được mục; chuông trượt ca CI; chữ nút và chấm trạng thái lệch. | Sửa xử lý neo khuất và bàn phím, kiểm lại menu và chuông; giữ bề rộng nút có biểu tượng khi tải. | QC 2 đạt ở SHA cuối #77. Còn nợ riêng: menu không tự lật khi nội dung bên trong tăng chiều cao. |
| PR-02: ca tooltip nút khoá tìm cả tooltip của thành phần khác. | P-11-270, QC2 `abe46440`: giới hạn điểm dò vào đúng nút. | Lượt hẹp **9/9** trên nền `18ea3642` có bản vá ca QC; phép kiểm đã vào #77. |
| L45: Go không tag `TestRateLimitTable/login` trả 429 sớm trên một lượt CI #77. | Điều tra riêng việc cách ly dữ liệu giữa các ca; không nới phép kiểm hay sửa luồng xác thực thật. | CI #77 cuối xanh. Kết quả này không đóng việc ổn định test L45. |
| Báo cáo lỗ hổng: bốn ca THU-01 trên 5c trượt quy tắc nhãn khi không có câu mẫu (L41). | [#65](https://github.com/kagamikuro1024/EduPilot-v2/pull/65) đã merge (`d280f759`), P-11-222: chỉ phục vụ báo cáo phiên bản 3 trở lên; áp cùng quy tắc nhãn và từ khoá cho mọi hạng. | **L41 đóng:** l02–l05 đều đạt khi sinh báo cáo mới trên web `d280f759`. Mỗi báo cáo có 16/16 nhãn trung tính, không có từ khoá/câu mẫu trên màn, JSON và Markdown. Xuất báo cáo cũ trả 404. [Bằng chứng QC](qc/bao-cao-ai.md#lớp-thử-thu-01-và-bản-sửa-d280f759). |
| Bài tập: tải danh sách lớp chậm hoặc lỗi có thể hiện sai trạng thái không có lớp (L28). | #52 giao nhánh lỗi, #55 giao khung chờ. PR-02 kiểm cổng chung, PR-11 chạy đủ AC. | Hai PR nền đã merge; QC 2 đạt phần cổng lớp trong PR-02. Chờ PR-11 kiểm đủ AC L28. |
| Bài tập: sáu câu giờ cũ; câu «Đã nộp» cần soát cùng lượt. | P-11-245: chỉ đổi phần giờ theo §4.2. #77 đã đổi sáu neo, giữ nguyên câu «Đã nộp» vì đã đúng mẫu. | Đã vào `main` cùng #77. |
| D2a vòng 1: kết quả Jev về đúng hạn có thể bị bỏ sau khi đợi nhúng. | QC ghi **34/140** ca nhúng quá 800 ms, gồm **24** ca Jev đã về đúng hạn. [#86](https://github.com/kagamikuro1024/EduPilot-v2/pull/86) giữ kết quả Jev về đúng hạn dù nhúng lâu, không đổi hạn 800 ms. | Đã merge `2f8f7b5e`, chưa xác nhận lên web. Không tính lại vòng 1. Các thay đổi vòng 2 theo [P-11-277–285](proposals.md#d2a-vòng-2-và-a3) cần QC kiểm bằng bộ kín mới. |
| Chat: có ca trả đúng số nhưng không trả lời thẳng (L39), và có ca từ chối nhưng tự mở yêu cầu hỗ trợ (`p25`, lặp lại ở lượt 2 trên 5c). | Chạy lại L39 trên bản thử có D2a; A3-01 yêu cầu không tự mở yêu cầu ở ca lạc đề, giữ nút tự nhờ giảng viên. QC chạy lại ca lỗi và đối chứng. | Đã có AC; chưa đóng lỗi. |
| L42: một bài hỏi đáp vẫn bị chặn sau khi đã che ở bản 5c; PM xác nhận chặn nhầm. | P-11-213/218 sửa lời báo và giữ nháp ở PR-04. Thử lại cách phân loại sau D2a; giữ hai lượt kiểm, giữ ngưỡng, không cho lọt ca riêng tư từng bị chặn. | Chưa có kiểm lại trên bản sửa. Đổi lời báo không đóng lỗi phân loại. |
| Trang giới thiệu: một số câu thiếu phạm vi phép đo; màn tài khoản nói đã gửi thư khi chưa có xác nhận. [Bản soát](LANDING-CHU.md). | SRS PR-15 chốt lại chữ và số ngoài video; không đổi xác thực, không đổi video. | Tài liệu đã merge; chờ đối chiếu giao diện thật. |

Nguồn kết quả web và bản thử: [báo cáo QC tổng hợp](qc/bao-cao-ai.md) đã vào `main` qua [#90](https://github.com/kagamikuro1024/EduPilot-v2/pull/90). Số từng lượt g09 lấy từ báo cáo QC `2ab0f74e`; giờ áp `d280f759` do PM xác nhận.

Các đề xuất còn lại và lý do nằm trong [sổ quyết định](proposals.md). Khi có kết quả mới, ghi SHA đã kiểm, liên kết CI/ảnh và người duyệt theo [cổng merge](plan.md#6-điều-kiện-merge-mọi-pr). Chưa có kết luận G1–G8 toàn sprint hay ngày nghiệm thu.
