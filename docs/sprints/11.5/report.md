# Báo cáo Sprint 11.5 — Sửa giao diện

**Bản theo dõi 14/12/2026, chưa nghiệm thu sprint.** Đối chiếu `main` tại `e0e74ccc`, trạng thái PR và CI theo SHA bên dưới. “Chờ” nghĩa là chưa có bằng chứng đủ để kết luận; PR tài liệu đã merge không tính là giao diện đã làm xong.

## 1. Mục tiêu

Dùng đỏ cho nút chính và việc khẩn; tăng cỡ chữ, giảm khung thừa và làm rõ hàng nào mở được. Giữ hợp đồng API, migration, nghiệp vụ và quyền. [Kế hoạch](plan.md) chia phạm vi theo PR; [SRS](../../specs/FEAT-ui-refresh/SRS.md) và [ca QC](qc/tc-ui-refresh.md) là chuẩn nghiệm thu.

## 2. Việc từng PR

| PR | Việc phải giao | Bằng chứng hiện có / còn chờ |
| --- | --- | --- |
| 00 | Thống nhất năm câu do máy chủ sinh; giữ hợp đồng. | [#59](https://github.com/kagamikuro1024/EduPilot-v2/pull/59) đã merge (`1d65f819`); [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49153250999) xanh trên `db3baa67`. Chưa ghi kết quả QC riêng. |
| 01 | Bảng màu, phông, tương phản và vòng focus. | [#64](https://github.com/kagamikuro1024/EduPilot-v2/pull/64) đang mở. [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49155469101) trên `b34eb98f` có 4 job đỏ. Chờ CI xanh, số đo T6 và duyệt 26 cặp ảnh CI. |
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
| 13 | Khung Chat riêng, ô soạn và kiểm hồi quy sau D2a/A3. | [#69](https://github.com/kagamikuro1024/EduPilot-v2/pull/69) đã chốt tài liệu P-11-244. Chờ K5: D2a, A3 và 7b. #47 đã vào `main`. |
| 14 | Cấu hình LLM: thu gọn, sửa dự phòng và hiển thị mức dùng. | [#43](https://github.com/kagamikuro1024/EduPilot-v2/pull/43) đã có cấu hình Jev; chờ PR-14 và kiểm sửa dự phòng, ngưỡng mức dùng. |
| 15 | Trang giới thiệu, đăng nhập, chụp lại ảnh sản phẩm. | [#58](https://github.com/kagamikuro1024/EduPilot-v2/pull/58) đã chốt chữ và phạm vi số liệu. Giữ nguyên nút mở video, video và lời thay. Chờ K7, ảnh mới và duyệt toàn sprint. |

## 3. Kết quả đo AI

Đây là bằng chứng của luồng AI chạy song song, không thay cổng nghiệm thu giao diện hoặc kết quả của D2a.

| Phép đo | Kết quả có bằng chứng | Giới hạn / còn chờ |
| --- | --- | --- |
| Bộ lõi, bản 5b `7bccc669`, lượt 1 | Chat **87/113**, Hỏi đáp **29/40**, tổng **116/153**. [Bàn giao kết quả](../../../benchmarks/eval/chat/BAN-GIAO.md), [#51](https://github.com/kagamikuro1024/EduPilot-v2/pull/51). | Agent QC chấm, chưa có người soát. Bộ lõi tập trung câu từng hỏng; không đại diện toàn bộ câu hỏi. Chờ lượt 2–3 nhóm d/f. |
| Câu chung ở lượt 1 | Nền sau #32: **42/69 → 63/69**; kiến thức **3/20 → 13/20**; dữ liệu cá nhân so với A2 **12/20 → 12/20**. [Bàn giao kết quả](../../../benchmarks/eval/chat/BAN-GIAO.md). | So trên đúng các câu chung. Chờ kiểm lại bộ 66 câu dữ liệu cá nhân. |
| Độ trễ Jev từ máy chủ | **27 lượt**, trung vị **123 ms**, lâu nhất **177 ms**. [Tiến độ 14/12](../../PROGRESS.md#cập-nhật-14122026). | Chưa đủ 50 lượt và chưa có đo đồng thời. Không dùng số lớn nhất thay p95 của D2a. |
| D2a và A3 | [AC và ngưỡng](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md) đã duyệt; [#67](https://github.com/kagamikuro1024/EduPilot-v2/pull/67) vẫn mở. | Chờ số đo đã duyệt trên bản cuối, bộ kín 60 câu dữ liệu cá nhân và 80 câu phạm vi; sau A3 chờ bộ khoảng 500 câu. Chưa có kết quả cho 50 việc AI của giảng viên ở lớp thử. |

## 4. Lỗi tìm được và cách xử lý

| Lỗi có bằng chứng | Cách xử lý | Trạng thái |
| --- | --- | --- |
| PR-01: selftest không bắt hai mẫu độ đậm sai (32/34 phép); hai shard Playwright đỏ và một job Lighthouse lỗi ở bước thiết lập. [CI `b34eb98f`](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49155469101). | Sửa phép bắt độ đậm theo SRS §7.4; phân loại hai shard và lỗi thiết lập Lighthouse trước khi chạy lại trên SHA mới. Giữ ngưỡng ảnh mốc và T6. | Chờ bản sửa và CI xanh; không kết luận LCP trượt từ lỗi thiết lập. |
| Bài tập: tải danh sách lớp chậm hoặc lỗi có thể hiện sai trạng thái không có lớp (L28). | #52 giao nhánh lỗi, #55 giao khung chờ; PR-02 kiểm cổng chung, PR-11 chạy đủ AC. | Hai PR nền đã merge; chờ kết quả kiểm lại. |
| Bài tập: bảy kỳ vọng ghim ngày giờ kiểu cũ. | P-11-245: PR-02 chỉ đổi phần ngày giờ trong `assignment-lifecycle.spec.ts` theo §4.2; không đổi câu trạng thái hay ca thử. | Đặc tả đã vá; chờ triển khai và E2E. |
| Chat: lượt lõi có một ca từ chối đúng nhưng tự mở yêu cầu hỗ trợ thừa (`p25`). | A3-01 yêu cầu không tự mở yêu cầu ở ca lạc đề; giữ nút tự nhờ giảng viên. QC chạy lại ca này và đối chứng. | Đã có AC; chưa đóng lỗi. |
| Trang giới thiệu: một số câu thiếu phạm vi phép đo; màn tài khoản nói đã gửi thư khi chưa có xác nhận. [Bản soát](LANDING-CHU.md). | SRS PR-15 chốt lại chữ và số ngoài video; không đổi xác thực, không đổi video. | Tài liệu đã merge; chờ đối chiếu giao diện thật. |

Các đề xuất còn lại và lý do nằm trong [sổ quyết định](proposals.md). Khi có kết quả mới, ghi SHA đã kiểm, liên kết CI/ảnh và người duyệt theo [cổng merge](plan.md#6-điều-kiện-merge-mọi-pr). Chưa có kết luận G1–G8 toàn sprint hay ngày nghiệm thu.
