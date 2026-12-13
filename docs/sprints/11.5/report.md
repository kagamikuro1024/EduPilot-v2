# Báo cáo Sprint 11.5 — Sửa giao diện

**Bản theo dõi 14/12/2026, chưa nghiệm thu sprint.** Đối chiếu `main` tại `30679c4e`; mỗi phép kiểm ghi SHA đã đo. “Chờ” nghĩa là chưa đủ bằng chứng; tài liệu đã merge không tính là giao diện đã xong.

## 1. Mục tiêu

Dùng đỏ cho nút chính và việc khẩn; tăng cỡ chữ, giảm khung thừa và làm rõ hàng nào mở được. Giữ hợp đồng API, migration, nghiệp vụ và quyền. [Kế hoạch](plan.md) chia phạm vi theo PR; [SRS](../../specs/FEAT-ui-refresh/SRS.md) và [ca QC](qc/tc-ui-refresh.md) là chuẩn nghiệm thu.

## 2. Việc từng PR

| PR | Việc phải giao | Bằng chứng hiện có / còn chờ |
| --- | --- | --- |
| 00 | Thống nhất năm câu do máy chủ sinh; giữ hợp đồng. | [#59](https://github.com/kagamikuro1024/EduPilot-v2/pull/59) đã merge (`1d65f819`); [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49153250999) xanh trên `db3baa67`. QC2 `f23cb655`: U00-02 đạt với API giả; G-03/G-04 đạt phần đã chạy. **U00-01 chưa kiểm đủ** nguyên văn `reason` do máy chủ trả ở việc `AI_CONFIRM`; PM giao bổ sung assertion ở PR-02. Không ghi lỗi sản phẩm cho ca thiếu bằng chứng này. |
| 01 | Bảng màu, phông, tương phản và vòng focus. | [#64](https://github.com/kagamikuro1024/EduPilot-v2/pull/64) đang mở. QC2 ghi T1–T5 đạt trong phạm vi được giao trên `c87b4712`; T6 đạt trên `b34eb98f` (bảng dưới). [CI mới](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49157922072) trên `afd83a43` chưa xong tại lúc soát; chờ CI xanh và duyệt 26 cặp ảnh CI. |
| 02 | Thành phần chung, ngày giờ, menu, cổng lớp. | [#55](https://github.com/kagamikuro1024/EduPilot-v2/pull/55) đã giao khung chờ cổng lớp; PR-02 chỉ kiểm lại phần đó. Chờ PR triển khai, gồm P-11-245 và kiểm menu ở bảng một hàng. |
| 03 | Bảng thường/ảo, đích mở hàng, cuộn và phân trang. | Chờ PR triển khai và kiểm chuột, bàn phím, vị trí cuộn. [#48](https://github.com/kagamikuro1024/EduPilot-v2/pull/48) là nền phân trang đã có, không thay nghiệm thu PR-03. |
| 04 | Hỏi đáp: nhãn theo vai, danh sách, phân trang và giữ nháp khi khoá. | Chờ PR triển khai và kiểm trên hai vai. |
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
| 13 | Khung Chat riêng, ô soạn và kiểm hồi quy sau D2a/A3. | [#69](https://github.com/kagamikuro1024/EduPilot-v2/pull/69) đã chốt tài liệu P-11-244. D2a [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70) thay #67, chưa merge. K5 vẫn chờ D2a, A3 và 7b; #47 đã vào `main`. |
| 14 | Cấu hình LLM: thu gọn, sửa dự phòng và hiển thị mức dùng. | [#43](https://github.com/kagamikuro1024/EduPilot-v2/pull/43) đã có cấu hình Jev; chờ PR-14 và kiểm sửa dự phòng, ngưỡng mức dùng. |
| 15 | Trang giới thiệu, đăng nhập, chụp lại ảnh sản phẩm. | [#58](https://github.com/kagamikuro1024/EduPilot-v2/pull/58) đã chốt chữ và phạm vi số liệu. Giữ nguyên nút mở video, video và lời thay. Chờ K7, ảnh mới và duyệt toàn sprint. |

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
| D2a và A3 | Bộ chỉnh do dev ghi ở [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70), SHA `49b61fd9`: chọn đúng đường **90/96**; nối tiếp **19/21**; chặn oan **3/101**; lạc đề lọt **2/36**; p95 **176 ms**. | **2/36 = 5,56 %**, trên ngưỡng ≤ 5 % của [D2a-09](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md). Đây là số dev báo, không phải nghiệm thu. Chờ xác nhận trên bản cuối, bộ kín 60/80 câu và bộ khoảng 500 câu sau A3. |
| THU-01, bản 5c `433b6bfb` | QC đã chạy **50/50 việc** (`288658b6`): 18 chấm bài, 12 sinh câu hỏi, 6 giải thích luyện đề, 6 báo cáo lỗ hổng, 8 nhận xét SV. Giải thích **6/6**, nhận xét **8/8** đạt theo ca đã chạy. | 50/50 là số đã chạy, không phải số đạt. Còn L36 ở nhận xét chấm bài, chưa đo cờ Jev trong ca chấm; L41 trượt 4 ca trên 5c, chờ kiểm lại sau #65. |

## 4. Lỗi tìm được và cách xử lý

| Lỗi có bằng chứng | Cách xử lý | Trạng thái |
| --- | --- | --- |
| PR-01: QC2 ghi 11 token của kit lệch CSS trên `c87b4712`. [CI `b34eb98f`](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49155469101) còn bỏ sót hai mẫu độ đậm, đỏ hai shard Playwright và lỗi thiết lập một job Lighthouse. | Đồng bộ kit và phép bắt độ đậm; giữ nguyên các kiểm. Dùng kết quả đúng SHA của từng lượt. | T6 đạt riêng; chờ cổng CI trên đầu PR mới và ảnh mốc. Không coi lỗi thiết lập là LCP trượt. |
| Báo cáo lỗ hổng: bốn ca THU-01 trên 5c trượt quy tắc nhãn khi không có câu mẫu (L41). | [#65](https://github.com/kagamikuro1024/EduPilot-v2/pull/65), P-11-222: dùng báo cáo phiên bản 3, áp cùng quy tắc nhãn và từ khoá cho mọi hạng. | Đã merge `d280f759`; [CI #65](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49154641017) qua trên `95abfa7a`. Chờ QC chạy lại bốn ca trên bản sửa, chưa chốt nghiệm thu L41. |
| Bài tập: tải danh sách lớp chậm hoặc lỗi có thể hiện sai trạng thái không có lớp (L28). | #52 giao nhánh lỗi, #55 giao khung chờ; PR-02 kiểm cổng chung, PR-11 chạy đủ AC. | Hai PR nền đã merge; chờ kết quả kiểm lại. |
| Bài tập: bảy kỳ vọng ghim ngày giờ kiểu cũ. | P-11-245: PR-02 chỉ đổi phần ngày giờ trong `assignment-lifecycle.spec.ts` theo §4.2; không đổi câu trạng thái hay ca thử. | Đặc tả đã vá; chờ triển khai và E2E. |
| Chat: có ca trả đúng số nhưng không trả lời thẳng (L39), và có ca từ chối nhưng tự mở yêu cầu hỗ trợ (`p25`, lặp lại ở lượt 2 trên 5c). | L39 chờ D2a. A3-01 yêu cầu không tự mở yêu cầu ở ca lạc đề; giữ nút tự nhờ giảng viên. QC chạy lại ca lỗi và đối chứng. | Đã có AC; chưa đóng lỗi. |
| Trang giới thiệu: một số câu thiếu phạm vi phép đo; màn tài khoản nói đã gửi thư khi chưa có xác nhận. [Bản soát](LANDING-CHU.md). | SRS PR-15 chốt lại chữ và số ngoài video; không đổi xác thực, không đổi video. | Tài liệu đã merge; chờ đối chiếu giao diện thật. |

Các đề xuất còn lại và lý do nằm trong [sổ quyết định](proposals.md). Khi có kết quả mới, ghi SHA đã kiểm, liên kết CI/ảnh và người duyệt theo [cổng merge](plan.md#6-điều-kiện-merge-mọi-pr). Chưa có kết luận G1–G8 toàn sprint hay ngày nghiệm thu.
