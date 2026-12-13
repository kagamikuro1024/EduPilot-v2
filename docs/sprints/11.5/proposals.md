# Sprint 11.5: góp ý

Số đánh tiếp dãy `P-11-*` (sổ Sprint 11 dừng ở P-11-166). Mã mới của dãy này lấy từ **P-11-180**.

**P-11-167…179: CHẤP NHẬN, PM 14/12/2026, áp dụng từ Sprint 11.5.** Người đề xuất: BA. Tiêu chí ở spec gốc đã sửa, kèm câu cũ. Mã đang chạy vẫn theo câu cũ cho tới khi PR tương ứng vào `main`.

| # | Tiêu chí ở spec gốc | Câu cũ | Câu mới | Lý do | PR | Quyết định PM |
| --- | --- | --- | --- | --- | --- | --- |
| P-11-167 | US-UX91-10 AC2 | việc còn lại dùng nút `ghost` có mũi tên | cả hàng là liên kết có `›`, không nút; vẫn một nút đỏ | F-45, D4 | 09 | **CHẤP NHẬN** 14/12/2026 |
| P-11-168 | US-UX91-10 AC4 | chấm xám cho việc thường | không chấm; đỏ và hổ phách chỉ ở nhóm «Gấp» | F-14, F-46 | 09 | **CHẤP NHẬN** 14/12/2026 |
| P-11-169 | US-UX91-12 AC4, AC5 | ≥ 720: nút lưu và trạng thái trên đầu bảng | thanh đáy ở mọi bề rộng | F-53, D3 | 05 | **CHẤP NHẬN** 14/12/2026 |
| P-11-170 | US-UX91-13 AC1 | một Panel hội thoại | không khung ngoài; hai ngăn cách bằng kẻ 1 px | F-72, D3 | 13 | **CHẤP NHẬN** 14/12/2026 |
| P-11-171 | US-UX91-13 AC5 | gợi ý là hàng chữ, không nút bo | chip dưới ô soạn; tối đa 3, chỉ điền, không gửi | F-73 | 13 | **CHẤP NHẬN** 14/12/2026 |
| P-11-172 | US-UX91-14 AC3, AC8 | liên kết «Duyệt» cuối hàng | `›`; cả hàng bấm được | F-09 | 10a | **CHẤP NHẬN** 14/12/2026 |
| P-11-173 | US-UX91-15 AC2 | tô đoạn trích nền `red-soft` | nền `yellow-soft`; vẫn giữ ≈ 1 s | D1 | 01 | **CHẤP NHẬN** 14/12/2026 |
| P-11-174 | US-UX91-17 AC3, US-P10-01 AC2 | số hôm nay là một dòng chữ | lưới nhãn / giá trị; mỗi số vẫn đúng một chỗ, không ô số lớn | F-88, Q-UI-9 | 12 | **CHẤP NHẬN** 14/12/2026 |
| P-11-175 | US-P10-14 AC10 | cột «Thực thể», «Hành động», «Khoá đổi», mã thô | «Đối tượng», «Việc», «Mục đã đổi», mã dịch sang tiếng Việt; ba bộ lọc giữ | F-95, Q-UI-10 | 08 | **CHẤP NHẬN** 14/12/2026 |
| P-11-176 | FEAT-course-foundation, story mã tham gia, AC15 | nút «Lưu cài đặt» là hành động chính | tự lưu từng dòng, không nút; `version` giữ | F-67 | 07 | **CHẤP NHẬN** 14/12/2026 |
| P-11-177 | FEAT-docs-calendar, story lịch, AC14 | nút chính «Thêm sự kiện»; «Thêm vào lịch» là tiện ích phụ | chính «Tạo lịch buổi học», phụ «Thêm sự kiện», «Thêm vào lịch» trong «⋯» | F-63; mã đang chạy đã có nút chính mới | 10b | **CHẤP NHẬN** 14/12/2026 |
| P-11-178 | FEAT-llm-gateway (nhà cung cấp) AC2, AC10; US-DM-06 AC2; FEAT-assignments (tích hợp) AC2, AC9 | «Test kết nối» | «Kiểm tra kết nối» | bảng từ, SRS 4.1 | 12, 14 | **CHẤP NHẬN** 14/12/2026 |
| P-11-179 | FEAT-account-security US-P2-04 AC9 | hiện mọi phiên | 4 phiên gần nhất + «Xem tất cả (N)» | S11 | 11 | **CHẤP NHẬN** 14/12/2026 |

## Soát 14/12: PM đã quyết

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-180 | C-1 và S09-14 dùng `Ví dụ: ABC1234`. Ô nhập bỏ `1`, nên làm theo ví dụ chỉ còn sáu ký tự, không xem trước lớp được. | Dùng `Ví dụ: ABC2345` ở Hôm nay và `/join`; giữ câu hướng dẫn, luật nhập và mã dùng trong test. | PR-09; SRS 2.4, 6.7 và test ghim placeholder. | **CHẤP NHẬN** 14/12/2026 |
| P-11-181 | A3 cần báo cho người đăng khi Trợ lý AI không trả lời, nhưng F4/P3 hiện chỉ báo phía giảng viên. Chữ từ chối Chat cũng có chỗ đã ghim trong đặc tả cũ. | Chốt bốn câu trong [AC A3](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md), sửa A3-M1. M4 chỉ hiện cho người đăng, không phải bình luận; nếu cần trường API thì chỉ bổ sung và cập nhật OpenAPI. Giữ luật L30 đến khi có bộ đối chứng chứng minh không bỏ sót ca khủng hoảng. | F3/F4 và P3/P4; không đụng Sprint 12. | **CHẤP NHẬN** 14/12/2026 |
| P-11-182 | Thiết kế D2a cho phép lưu ngưỡng `CHAT_ROUTING` 0,30–0,99 nhưng chưa ghi ngưỡng chỉnh trên web chi phối mốc nhận nhãn 0,50, mốc 0,60, hay kiểm phạm vi. | Mốc nhận nhãn là số lớn hơn giữa ngưỡng lưu và sàn riêng 0,60 hoặc 0,70 nếu áp dụng. `pham_vi` và cosine độc lập. Giữ 0,95 đang lưu, không migration; khi bật, đặt qua trang hoặc API với nhật ký sau khi PM duyệt số từ bộ chỉnh. 0,50 / 0,30 / 0,36 là trị số khởi đầu. | [AC D2a](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md); không đổi cổng khác. | **CHẤP NHẬN** 14/12/2026 |
| P-11-183 | S11-1 đặt nút «Nộp bài» ở bài quá hạn gần nhất khi mọi bài đều quá hạn, kể cả bài đã đóng. | Bài quá hạn chỉ là hàng liên kết tới chi tiết, không có nút «Nộp bài» ở danh sách. Chi tiết vẫn cho nộp muộn theo quy chế đã có. | PR-11; SRS 6.9, không mở thêm API. | **CHẤP NHẬN** 14/12/2026 |

## Review Tech Lead: R01–R05

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-186 (R01) | Buộc PR đầu đạt cổng ở những phần chưa tới lượt sửa. | Kiểm G theo bảng G × PR, trên phần sửa; không sinh vi phạm mới. PR-15 kiểm toàn bộ. | US §6, SRS 2.1/5.10/6.0, plan §6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-187 (R02) | Quét toàn kho quá sớm bắt màu, chữ và khung cuộn còn chờ. | Bật từng phép khi xử lý xong vi phạm cuối cùng; không thêm ngoại lệ vĩnh viễn. | SRS 7.4, plan §6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-188 (R03) | `load-more.spec.ts:82` ghim câu cũ nhưng chưa được phép đổi. | Đổi riêng câu thành «Chưa tải được»; giữ trang 1, «Thử lại» và kết quả tải tiếp. | PR-03, US-UIR-03 AC3, SRS 7.5. | **CHẤP NHẬN** 14/12/2026 |
| P-11-189 (R04) | Đổi mọi `fmtClock` thành `formatFull` làm cảnh báo giờ đóng mất giờ khi cắt chuỗi, và trình bày lần nộp như hạn. | `formatTime` cho cảnh báo giờ đóng, `formatWhen` cho việc đã xảy ra, `formatFull` cho lịch/hạn; kiểm giờ đóng thi. | PR-02, US-UIR-02 AC4, SRS 4.2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-190 (R05) | Bảng ảo chưa nhận `rowHref`, bỏ lối mở cũ sẽ mất chuột/Enter; hàng chờ có hai đích trùng. | Đổi `DataTableVirtual.tsx`, `RealStudents`, `QueueTab` cùng PR-03; mỗi hàng một lối mở cho cùng đích, bỏ «Duyệt» trùng. | PR-03 nhận phần điều hướng của P-11-172 từ 10a; US-UIR-03 AC5, SRS 5.3/6.8. | **CHẤP NHẬN** 14/12/2026 |

## Review Tech Lead: R06–R10

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-191 (R06) | Tab đếm cả điều khiển phụ, hàng thiếu đích vẫn có mũi tên; đầu bảng có thể lệch khi lọc. | Một điểm Tab cho đích hàng, giữ điểm Tab của điều khiển độc lập. Không đích thì không mũi tên, không bấm. Tính lại độ lệch đầu bảng, kiểm dòng 60, lọc, 375 px, 1.000 dòng và bảng rộng. | PR-03, SRS 5.3/K4/K6, US-UIR-03 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-192 (R07) | Viền `rule` không đủ để nhận biết ô nhập trên nền trắng. | Viền ô nhập dùng `control-border` đạt ≥ 3:1; `rule` chỉ trang trí. Kiểm viền thực ở trạng thái trống chưa focus, cả 375 px. | PR-01 token, PR-02 ô nhập; SRS 3.1/3.5/5.6, US-UIR-02 AC1. | **CHẤP NHẬN** 14/12/2026 |
| P-11-193 (R08) | Quét nhầm `hint` của nút, bỏ lọt ngày dùng `toLocaleString`; đổi múi giờ có thể lệch ngày lịch. | Chỉ kiểm `EmptyState.hint`; bắt ngày/giờ, không bắt số. Giữ ngày lịch từ API, kiểm trên máy đặt múi giờ khác. | PR-02, SRS 4.2/5.8/7.4, US-UIR-02 AC2/AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-194 (R09) | Xoá `bareMobile` còn prop chuyển tiếp và nơi gọi; `noDot` còn ở lịch. | Gỡ props và mọi nơi gọi ở PR-02. Bỏ khung chat ở PR-13, không đưa prop cũ trở lại. | PR-02/13, SRS 5.2/5.4/6.11, US-UIR-02 AC5. | **CHẤP NHẬN** 14/12/2026 |
| P-11-195 (R10) | Không có bản mốc và phép đo cố định; chưa kiểm tràn 375 trước merge. | So trung vị 5 lượt `/` và `/chat` với commit cha trên cùng máy CI, ghi byte phông. Kiểm tràn 375 trước merge. | PR-01 T4/T6, G1 và plan §6. | **CHẤP NHẬN** 14/12/2026 |
