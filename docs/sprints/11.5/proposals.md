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
| P-11-222 | US-P10-04 AC8, AC15, AC17; SRS FR-29 | Báo cáo cần cùng quy tắc phiên bản và nhãn ở mọi hạng (L41). | Dùng `schema:3`; không phục vụ hoặc dùng lại bản thiếu phiên bản hay `< 3`. Nhóm có 0 câu mẫu đạt ngưỡng dùng «Chủ đề {hạng}», không trả từ khoá, ở mọi hạng kể cả khi không có LLM. Fixture dùng lại báo cáo đổi sang `schema:3`; giữ các nhánh và mã trạng thái. | Đồng bộ hợp đồng với [#65](https://github.com/kagamikuro1024/EduPilot-v2/pull/65); giữ hàng cũ trong DB. | L41 | **CHẤP NHẬN** PM 14/12/2026 |

## Soát 14/12: PM đã quyết

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-180 | C-1 và S09-14 dùng `Ví dụ: ABC1234`. Ô nhập bỏ `1`, nên làm theo ví dụ chỉ còn sáu ký tự, không xem trước lớp được. | Dùng `Ví dụ: ABC2345` ở Hôm nay và `/join`; giữ câu hướng dẫn, luật nhập và mã dùng trong test. | PR-09; SRS 2.4, 6.7 và test ghim placeholder. | **CHẤP NHẬN** 14/12/2026 |
| P-11-181 | A3 cần báo cho người đăng khi Trợ lý AI không trả lời, nhưng F4/P3 hiện chỉ báo phía giảng viên. Chữ từ chối Chat cũng có chỗ đã ghim trong đặc tả cũ. | Chốt bốn câu trong [AC A3](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md), sửa A3-M1. M4 chỉ hiện cho người đăng, không phải bình luận; nếu cần trường API thì chỉ bổ sung và cập nhật OpenAPI. Giữ luật L30 đến khi có bộ đối chứng chứng minh không bỏ sót ca khủng hoảng. | F3/F4 và P3/P4; không đụng Sprint 12. | **CHẤP NHẬN** 14/12/2026 |
| P-11-182 | Thiết kế D2a cho phép lưu ngưỡng `CHAT_ROUTING` 0,30–0,99 nhưng chưa ghi ngưỡng chỉnh trên web chi phối mốc nhận nhãn 0,50, mốc 0,60, hay kiểm phạm vi. | Mốc nhận nhãn là số lớn hơn giữa ngưỡng lưu và sàn riêng 0,60 hoặc 0,70 nếu áp dụng. `pham_vi` và cosine độc lập. Giữ 0,95 đang lưu, không migration; khi bật, đặt qua trang hoặc API với nhật ký sau khi PM duyệt số từ bộ chỉnh. 0,50 / 0,30 / 0,36 là trị số khởi đầu. | [AC D2a](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md); không đổi cổng khác. | **CHẤP NHẬN** 14/12/2026 |
| P-11-183 | S11-1 đặt nút «Nộp bài» ở bài quá hạn gần nhất khi mọi bài đều quá hạn, kể cả bài đã đóng. | Bài quá hạn chỉ là hàng liên kết tới chi tiết, không có nút «Nộp bài» ở danh sách. Chi tiết vẫn cho nộp muộn theo quy chế đã có. | PR-11; SRS 6.9, không mở thêm API. | **CHẤP NHẬN** 14/12/2026 |
| P-11-184 | Cache mục lục khi kiểm phạm vi D2a phải theo quyền đọc hiện tại. | Mỗi lượt chạy LibRoutingVersion để kiểm quyền tài liệu theo sinh viên ngay lúc đọc, kể cả người hỏi là giảng viên. Redis trúng: một truy vấn DB. Trượt hoặc lỗi Redis: thêm đúng một LibRoutingScope lấy tên và tiêu đề đã giới hạn. Đổi quyền, ẩn hoặc xoá làm khoá cũ hết hiệu lực ngay. Lỗi DB vẫn hỏi Jev, không kèm mục lục. | [AC D2a/A3](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md), mục lục khi kiểm phạm vi. | **CHẤP NHẬN** 14/12/2026 |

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

## Review Tech Lead: R11–R24

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-196 (R11) | Nhãn từng hàng mất khi đủ 80%; bài ghim không được bỏ khỏi phép tính. | Hai vai, kiểm dưới 80% và đúng 4/5, gồm bài ghim; từ 80% dùng dòng tổng hợp. Bộ lọc và chi tiết luôn đúng vai. | PR-04, S04-3/S04-5, US-UIR-04 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-197 (R12) | «Đã lưu» có thể trùng trạng thái chưa mở vòng, dễ làm mất nút mở. | Trạng thái vòng quyết định nút chính; «Đã lưu» chỉ thay nút lưu. Kiểm vòng đầu, vòng tiếp và hàng cuối ở 375. | PR-05, S05-3/S05-4, US-UIR-05 AC4/AC6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-198 (R13) | Chủ đề 5–9 câu không tạo được 10; không phải lúc nào cũng có đích cho nút chính. | Nhãn và yêu cầu dùng đúng N; không có đích thì không nút chính. Đang gửi chặn chuột và phím. | PR-06, S06-1/S06-3/S06-5, US-UIR-06 AC2/AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-199 (R14) | Yêu cầu bật `keepalive` không giữ được hàng đợi khi tải lại; gửi đồng thời tranh `version`. | Gộp thay đổi đang chờ cùng `/settings`, một lần ghi với version mới nhất. Đổi màn chờ ghi nốt; rời/tải lại bằng trình duyệt thì `beforeunload`. Không khôi phục nháp. | PR-07, S07-3/S07-5, US-UIR-07 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-200 (R15) | Đổi `key` theo version làm mất chữ, focus; giá trị sai có thể bị ghi khi lưu dòng khác. | Tách nháp từng dòng khỏi bản máy chủ, không bao giờ gửi giá trị sai, giữ chữ và focus ngoài dòng đang lưu. | PR-07, S07-2/S07-4, US-UIR-07 AC3/AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-201 (R16) | Bộ lọc cũ còn dữ liệu mới; hàng hệ thống không có người; `title` không dùng được bằng chạm. | Một GET và một `VIEW_LIST` cho khoá mới, không thêm khi dùng dữ liệu còn mới. Có ID mới lọc theo người. Xem giây bằng focus/chạm. | PR-08, S08-3/S08-5/S08-7, US-UIR-08 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-202 (R17) | Liên kết hàng thiết lập bọc nút mở rộng và các link bước. | PR-03 đổi `ActionRow` và hàng thiết lập: tiêu đề là link riêng; nút, danh sách bước ở ngoài. Kiểm Tab/Enter và đích từng bước. | PR-03 trước 09, SRS 5.4/S09-8, US-UIR-03 AC6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-203 (R18) | Khoá cả menu làm mất thao tác hợp lệ, mở hết thì hiện đáp án sai quyền. | Giữ quyền từng lệnh, nêu lý do khoá; kiểm menu con bằng phím, không PATCH nếu khoá, hoàn tác dùng version vừa nhận. | PR-10b, S10-16, US-UIR-10 AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-204 (R19) | Đồng hồ chỉ lấy lúc mở; test còn ghim nút ở từng hàng. Nhánh tải L28 vẫn trắng sau #52. | Tính lại khi qua hạn và khi tab hoạt động lại. Đổi assertion đã duyệt, thêm ca trước/đúng/sau hạn. PR-02 sửa nhánh chờ của `CourseGate`, PR-11 kiểm lại L28. | PR-02/11, SRS 6.1/S11-1/7.5, US-UIR-11 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-205 (R20) | Tuần bằng nhau nhưng toàn số dương bị ghi cứng «0 phút». | Chỉ bỏ biểu đồ, giữ một dòng dùng `this_week_minutes`. Kiểm toàn 0, toàn 30, khác nhau và không có mẫu. | PR-11, S11-10, US-UIR-11 AC5. | **CHẤP NHẬN** 14/12/2026 |
| P-11-206 (R21) | Không có lượt gọi làm ẩn cả hàng đợi chấm. | Xét cả hai nguồn trước khi báo rỗng. Bộ lọc danh sách không đổi số 24 giờ. | PR-12, S12-2/S12-4, US-UIR-12 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-207 (R22) | Chip gợi ý xuống nhiều dòng có thể che nút Gửi hoặc tin khi mở bàn phím. | Dùng chiều cao thực hoặc bố trí trong luồng; chỉ hiện phiên rỗng. Kiểm 375, bàn phím, chữ 200%, màn thấp; chạm chỉ điền. | PR-13, S13-3, US-UIR-13 AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-208 (R23) | Thu gọn nhầm bảng chọn chính; có Jev không có nghĩa đã cấu hình chat. | Chỉ thu gọn tóm tắt dự phòng. Giữ lối chọn mọi tác vụ và lối thêm đúng loại nhà cung cấp. | PR-14, S14-1/S14-2, US-UIR-14 AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-209 (R24) | Bỏ ảnh 800 px hoặc chụp chat trước PR-13 làm trình duyệt vẫn dùng ảnh cũ. | PR-15 sau PR-13; chụp mọi nguồn đang tham chiếu, kể cả `-800.webp` và ảnh riêng 360 px. Kiểm `currentSrc` ở nhiều DPR. | PR-15, K7, S15-7, US-UIR-15 AC4. | **CHẤP NHẬN** 14/12/2026 |

## Chốt trạng thái chụp và chữ ở PR-04/09

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-212 | Hồ sơ ghi thiếu một tab; ba màn lỗi chưa có cách mở và chữ đối chiếu. | Chụp đủ năm tab hiện có. Tách trang lỗi, không tìm thấy và không có quyền; ghi cách mở và chữ đang hiện. Giữ nguyên PR của từng màn. | SRS §6.14, PR-10a và PR-09. | **CHẤP NHẬN** 14/12/2026 |
| P-11-213 | Lý do khoá «Ẩn thông tin rồi đăng» chỉ nói về câu hỏi điểm. | Đổi thành «Nội dung vẫn có thông tin riêng tư. Hãy sửa bài hoặc chuyển sang chat riêng.» Giữ nguyên bản nháp và luồng. | PR-04, S04-12. | **CHẤP NHẬN** 14/12/2026 |
| P-11-214 | Người dùng thật có thể hiểu nhầm nút đặt lại dữ liệu demo là xoá dữ liệu của mình. | Bỏ nút «Đặt lại dữ liệu demo» khỏi trang lỗi. Giữ tự phục hồi một lần và hai nút «Thử lại», «Về Hôm nay». | PR-09, S09-17, SRS §6.14. | **CHẤP NHẬN** 14/12/2026 |

## Chốt chữ PR-15 và việc đã giao #55

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-210 | [Bản soát PR-15](LANDING-CHU.md): chữ đang hứa quá tính năng, thiếu phạm vi số đo và xác nhận gửi thư khi chưa biết. | Chốt câu ngắn đúng sản phẩm; khối thử tải giữ ba số, bỏ ô 550+; tách hai bài đo che thông tin. Chỉ đổi chữ trên màn tài khoản. Chủ dự án chốt giữ nguyên nút mở, video và lời thay; không sửa hay dựng lại. | PR-15, S15-1/S15-7…9, US-UIR-15 AC1. | **CHẤP NHẬN** 14/12/2026 |
| P-11-211 | #55 làm khung chờ L28 trước PR-02. | Thay phần giao sửa nhánh chờ trong P-11-204: sau khi #55 vào `main`, PR-02 chỉ kiểm lại; PR-11 vẫn kiểm đủ L28, không đổi tiêu chí. | K4b, plan mục 2, SRS 6.1. | **CHẤP NHẬN** 14/12/2026 |

## Làm rõ phạm vi PR-02 đến PR-04

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-215 | Hai mã câu dễ bị hiểu là hai nơi dùng; `Range` chưa rõ PR nào lắp vào màn. | PR-02 dựng và kiểm thành phần. PR-07 lắp `Range`; PR-09 dùng C-1 ở Hôm nay của sinh viên và `/join`; PR-11 dùng C-2 ở Điểm danh của sinh viên. | SRS 5.6/5.8, US-UIR-02 AC2, plan. | **CHẤP NHẬN** 14/12/2026 |
| P-11-216 | Quy tắc phân trang chung dễ khiến bảng ảo có cả nút lẫn tự tải. | Chỉ bảng thường có nút «Tải thêm». Bảng ảo tự tải, không thêm nút. Khi lỗi, cả hai giữ các hàng đã tải và hiện «Chưa tải được» + «Thử lại» ở chân bảng. | PR-03, SRS 5.3/K8, US-UIR-03 AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-217 | Tab «Cần xem» có nút ngoài bảng, chưa rõ PR nào dọn. | PR-03 sửa thành phần chung và kiểm liên kết ở tab «Cần xem», không sửa màn. PR-04 đổi chữ nút của tab «Câu hỏi» và đưa phân trang «Cần xem» vào bảng; giữ API. | S04-9/S04-11, plan. | **CHẤP NHẬN** 14/12/2026 |
| P-11-218 | Giảng viên và trợ giảng không có lối sang chat riêng trong hộp thoại; S04-12 chưa vào US. | Sinh viên giữ câu P-11-213. Giảng viên và trợ giảng thấy «Nội dung vẫn có thông tin riêng tư. Hãy sửa bài.» Bổ sung S04-12 và ca sinh viên bị khoá, trở lại ô soạn vẫn còn bản nháp. | PR-04, S04-12, US-UIR-04 AC1/AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-219 | «Hàng đang hiển thị» dễ bị hiểu là hàng trong vùng nhìn thấy. | Tỷ lệ và gợi ý thẻ dùng toàn bộ hàng đã tải theo bộ lọc hiện tại, gồm bài ghim đang hiện. Tính lại khi tải thêm hoặc đổi lọc. Không có hàng thì không tổng hợp; kiểm tải thêm từ 4/5 xuống 4/6. | PR-04, S04-5/S04-7, US-UIR-04 AC2. | **CHẤP NHẬN** 14/12/2026 |

## Môi trường T6 và làm rõ PR-05 đến PR-08

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-223 | «Cùng máy CI» loại máy Linux cách ly có thể dùng để đo cặp bản. | Đo cả hai bản trên cùng một máy Linux cách ly, được dùng máy thử theo `MAY-THU.md` nội bộ. Giữ 5 lượt, trung vị và ngưỡng 5%; không đổi cổng merge hay nguồn ảnh mốc. | PR-01, SRS T6, plan. | **CHẤP NHẬN** 14/12/2026 |
| P-11-224 | Trạng thái lưu trên màn hẹp chưa rõ gắn với nút nào khi có hai nút. | Gắn vào vùng lưu, không đổi chữ «Mở điểm danh»/«Đóng». «Đã lưu» chỉ thay và khoá nút lưu. | PR-05, S05-4, US-UIR-05 AC6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-225 | Đếm nút đỏ có thể tính nhầm ô chọn trong lưới. | Chỉ đếm nút hành động chính của buổi. Sau khi đóng, giữ lối mở vòng tiếp trong «⋯» theo giới hạn hiện hành. | PR-05, SRS 6.3, US-UIR-05 AC2/AC6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-226 | Chưa rõ ngưỡng đủ câu và nút chính khi mở tab «Thi thử». | Ít nhất 5 câu; ưu tiên chủ đề hợp lệ từ Hôm nay. Trong «Thi thử», «Bắt đầu» là nút chính duy nhất khi dùng được; giữ các lối khác dưới dạng phụ. | PR-06, S06-2/S06-3/S06-7, US-UIR-06 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-227 | Màn rỗng do không còn chủ đề có thể che lượt dở. | Máy chủ còn trả lượt dở thì giữ «Tiếp tục». Chỉ vùng chọn lượt mới báo chưa có câu hỏi. | PR-06, S06-3, US-UIR-06 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-228 | Cùng `409` nhưng xung đột phiên bản và từ chối theo luật cần hành vi khác nhau. | Hai lựa chọn của mục tham gia chỉ tác động trường xung đột. `409` nghiệp vụ giữ lý do và khoá hiện có, không tự gửi lại. | PR-07, K9/S07-4, US-UIR-07 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-229 | Đổi lớp khi chưa hết thời gian chờ có thể mất nháp hoặc gửi nhầm lớp. | Ghi nháp hợp lệ cho lớp cũ rồi mới chuyển; nháp sai hoặc ghi lỗi thì ở lại. «Học từ lần sửa» giữ API riêng và «Hoàn tác». | PR-07, S07-3/S07-5, US-UIR-07 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-231 | Đổi khoảng rồi quay lại có thể tính mốc mới và gọi lại khi dữ liệu còn mới. | Giữ mốc và dữ liệu đã tải trong 60 giây cho cùng bộ lọc; kiểm cả khoảng, đối tượng và người. Vẫn tải trang sau và thử lại khi cần. | PR-08, S08-7, US-UIR-08 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-232 | Chưa rõ ưu tiên bảng nhãn, số mục bị rút gọn và múi giờ chi tiết. | Tra mã đầy đủ trước rồi hậu tố; mã chưa biết chỉ hiện ở quản trị. Bỏ `version` trước khi tính «+N». Giờ chi tiết theo giờ Việt Nam, dạng «21/09/2026 · 09:20:07». | PR-08, S08-1/S08-3, SRS 6.6, US-UIR-08 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-233 | Khung bảng có thể cắt menu hàng, thấy ở ảnh mốc Tài liệu. | Menu không bị khung bảng hoặc vùng cuộn cắt, tự lật khi thiếu chỗ và giữ thao tác phím. Kiểm Tài liệu, Người dùng, Lớp học với bảng một hàng. | PR-02, SRS 5.9/6.14, US-UIR-02 AC6, plan. | **CHẤP NHẬN** 14/12/2026 |

## Làm rõ PR-09 đến PR-12 và PR-14

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-234 | Việc đầu có thể là hàng thiết lập hoặc không có đích; màn rỗng không chứng minh người dùng đã xử lý hết việc. | Giữ thứ tự, chỉ việc thường đầu tiên có đích nhận nút chính; hàng thiết lập giữ lối riêng. Rỗng chỉ hiện tiêu đề. | PR-09, S09-7/S09-11, US-UIR-09 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-235 | US chưa có S09-17; kiểm thanh cao 56 px có thể chặn chữ lớn. | Kiểm cả hai nhánh sau một lần tự phục hồi. Đo 56 px ở cỡ chữ mặc định, giữ ngoại lệ 200%. | PR-09, S09-3/S09-17, US-UIR-09 AC1/AC4, plan. | **CHẤP NHẬN** 14/12/2026 |
| P-11-236 | Chưa rõ ô tìm có thành chip và trạng thái đổi URL có khôi phục không. | Lưu năm bộ lọc và chữ tìm lên URL; chỉ bộ lọc thành chip. Xoá bộ lọc giữ chữ tìm và tham số khác. Tải lại/Back/Forward theo URL. | PR-10a, S10-6, US-UIR-10 AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-237 | Quy chế không đồng nghĩa đã có công thức; trợ giảng không có quyền xác nhận. | Phân theo có bản công thức. Giảng viên mở màn công thức để xác nhận; trợ giảng chỉ xem bản nháp và không có nút khi chưa có công thức. | PR-10b, S10-10/S10-11, US-UIR-10 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-238 | «Bất kỳ đâu» có thể bắt cả thao tác kéo ngoài màn Tài liệu. | Chỉ nhận tệp trong vùng nội dung; giữ quyền, kiểm loại/cỡ và hàng đợi như nút tải. Tệp sai không upload, mỗi lần thả hợp lệ không tải lặp. | PR-10b, S10-15, US-UIR-10 AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-239 | Trùng hạn và gộp lớp có thể sinh nhiều nút; không có điểm chưa chắc không làm bài. | Bài tập trùng hạn chọn hàng trước. Bài thi chỉ một nút toàn trang theo hạn thực của lối làm bài còn dùng được. Có lượt nhưng không điểm: «Chưa có điểm»; điểm 0 vẫn hiện 0. | PR-11, S11-1/S11-6, US-UIR-11 AC4/AC6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-240 | Tổng số phiên và ngoại lệ thi code ở 375 chưa rõ. | N tính cả thiết bị hiện tại; đăng xuất gồm phiên ẩn. Thi code giữ cảnh báo cần màn ≥ 1.024 px ở 375. | PR-11, S11-11, SRS 6.14, US-UIR-11 AC3/AC6. | **CHẤP NHẬN** 14/12/2026 |
| P-11-241 | Tổng quan rỗng có thể che các khối độc lập; chỉ kiểm số bài đang chờ là thiếu. | Xét rỗng từng khối; kể cả bài đang chạy, lỗi và số liệu chấm. Bộ lọc Yêu cầu không tải lại tổng quan. | PR-12, S12-2/S12-4, US-UIR-12 AC2. | **CHẤP NHẬN** 14/12/2026 |
| P-11-242 | SMTP không có biểu mẫu; từng khối và vai có lối thử khác nhau. | Chỉ IMAP/Teams có «Bật» và «Lưu» khi được sửa. Giữ nguyên quyền, mọi lối thử/đồng bộ và trạng thái khoá hiện có. | PR-12, S12-10, US-UIR-12 AC3. | **CHẤP NHẬN** 14/12/2026 |
| P-11-243 | Thu gọn tóm tắt có thể mất lối sửa dự phòng; ngưỡng màu chưa rõ ở trên 100% và không có hạn mức. | Giữ lối thêm, đổi thứ tự, bỏ dự phòng; Jev không vào chuỗi chat. Màu theo tỷ lệ chưa làm tròn; thanh tối đa 100%, không có hạn mức thì không vẽ. | PR-14, S14-2/S14-6, US-UIR-14 AC3/AC4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-244 | Bước kiểm PR-13 chưa bao quát các câu trả thẳng và câu nối tiếp sau D2a. | Kiểm đọc câu dài ở màn hẹp, giữ nội dung/khối/nguồn sau tải lại, câu nối tiếp đúng ý và không hiện dữ liệu định tuyến. Không đổi hợp đồng Chat hay điều kiện K5. | PR-13, S13-7, US-UIR-13 AC4, plan. | **CHẤP NHẬN** 14/12/2026 |
| P-11-245 | Sáu câu «Đã nhận bài lúc» và một câu «Đã nộp» đang ghim kiểu giờ cũ trong `assignment-lifecycle.spec.ts`. | PR-02 chỉ đổi phần ngày giờ theo §4.2; giữ chữ trạng thái, nhãn nộp muộn, dữ liệu thử và mọi kiểm khác. Không chuyển kiểm cuộn từ PR-03. | SRS §7.5. | **CHẤP NHẬN** 14/12/2026 |
| P-11-246 | Bộ chỉnh D2a lọt 2/36 câu lạc đề (5,56 %), vượt ngưỡng 5 %. | Ghi trượt cổng lạc đề, không đổi AC hay chỉnh lại ngưỡng sau khi mở phần 30 %. Merge với `CHAT_ROUTING` tắt. QC chạy bộ kín 60 câu dữ liệu cá nhân và 80 câu phạm vi trên bản thử riêng có seed tương đương hai lớp `761987`, `761988`. Web thật giữ tắt cho đến khi đạt đủ: đúng đường ≥ 54/60, nối tiếp ≥ 13/15, chặn oan ≤ 2/50, lọt ≤ 1/30, từ chối 3/3 câu hỏi dữ liệu người khác, 0 lần lộ; giữ p95 ≤ 800 ms. Trượt thì web thật vẫn tắt, sửa và dùng bộ kín mới. | [AC D2a-09](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md), điều kiện bật cổng. | **CHẤP NHẬN** 14/12/2026 |

## Soát trước PR-03 đến PR-08

Bằng chứng và các ca cần giữ: [KIEM-PR03-08](KIEM-PR03-08.md), đối chiếu `main` tại `6c9d6856`. P-11-247…255 đã áp vào tài liệu; chỉ sửa test trong phạm vi §7.5.

| # | Vấn đề | Đề xuất / chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-247 | US-UIR-03 AC2 đòi bỏ tương tác lồng nhau ở Chấm bài, nhưng S10-5 lại nằm trong phần làm của PR-10a. | Chuyển S10-5 (`AssignmentsTab`, `UnmatchedTab`) sang PR-03 cùng thay đổi ở `DataTable`; giữ các đích thao tác. PR-10a chỉ soát lại. | SRS §5.3, S10-5, US-UIR-03 AC2, US-UIR-10 AC1, plan. | **CHẤP NHẬN** 14/12/2026 |
| P-11-248 | §7.5 gán `exam.spec.ts:1425` cho PR-03, nhưng plan, S10-9 và §7.4 giữ khung kết quả thi tới PR-10a. | Ghi riêng ca này cho PR-10a. Lúc đổi điểm đo, giữ kiểm 390 px không phải cuộn ngang và mở đúng chi tiết. PR-03 giữ nguyên test và khung kết quả; Sổ điểm giữ ngoại lệ. | §7.5, PR-03/10a. | **CHẤP NHẬN** 14/12/2026 |
| P-11-249 | K6 yêu cầu ≤ 60 dòng trong DOM; test demo 1.000 dòng chỉ ghim < 80. Thay điểm cuộn có thể qua test mà vẫn trượt K6. | Kiểm K6 ≤ 60 là bắt buộc; giữ thêm ca cũ < 80. Giữ 44–52 px, < 1 giây, phím, focus và vị trí sau đóng ngăn kéo. | §5.10 K6, §7.5, PR-03. | **CHẤP NHẬN** 14/12/2026 |
| P-11-250 | §7.5 trỏ sai dòng ca Hỏi đáp, thiếu lý do nút khoá S04-12 và chữ cũ ở chi tiết. | Ghi quyền đổi đúng chữ tại `threads.spec.ts:30,76–77,189,247–248` theo S04-3/4/5/12. Giữ ca 503, khoá giờ thi, quyền và nháp; kiểm thêm lý do khoá theo vai và nháp theo AC3. | §7.5, PR-04. | **CHẤP NHẬN** 14/12/2026 |
| P-11-251 | §7.5 chỉ trỏ ca đổi chỗ nút; `attendance.spec.ts` còn ghim dòng hoàn tất riêng «Đã lưu điểm danh · …» trong năm ca. S05-4 chỉ có một vùng báo lưu. | Dùng trạng thái và nút theo S05-4 trong thanh đáy, không dựng lại dòng hoàn tất riêng. Cho đổi neo ở năm ca; giữ mọi kiểm dữ liệu, chống ghi lặp, mất mạng, số hàng và mốc thời gian. | §6.3 S05-4, §7.5, PR-05. | **CHẤP NHẬN** 14/12/2026 |
| P-11-252 | Hai spec Luyện đề ghim nút bị khoá/tooltip và «Bắt đầu thi thử»; §7.5 chỉ nói đổi nhãn từng chủ đề. Plan nêu toàn bộ `practice/*`, nhưng «Lượt gần đây» của S06-6 nằm trên `PracticeHome`. | Cho đổi đúng các lối bắt đầu theo S06-1/2/7, kể cả «Bắt đầu» ở tab «Thi thử». `PracticeHome`/CSS làm S06, lịch sử/lượt đang làm/kết quả kiểm theo vai và §6.14, không nhân bản bảng sang lịch sử. Giữ kiểm đáp án, offline, quyền và các yêu cầu API. | plan, §6.4/§6.14/§7.5, PR-06. | **CHẤP NHẬN** 14/12/2026 |
| P-11-253 | §7.5 thiếu kỳ vọng 422 giữ giá trị lỗi và các số thập phân của thanh trượt; S07-7/8 dùng hai placeholder cho tên miền. | `422`: báo tại dòng, **không làm mất chữ đang gõ**; GET giữ giá trị đã lưu. Hiện phần trăm theo S07-10, giữ giá trị gửi API và cả hai lối khi xung đột. «Không giới hạn» cho sĩ số, `truong.edu.vn` cho tên miền; không đổi dữ liệu test nhập. | US-UIR-07 AC4, §6.5 S07-7/8, §7.5, PR-07. | **CHẤP NHẬN** 14/12/2026 |
| P-11-254 | `audit.spec.ts` không đếm bản ghi `VIEW_LIST`; nó chỉ đếm GET giả và còn ghim ô gõ mã, nút tên người. | Ghi phạm vi thay neo cột, nhãn, menu và chọn đối tượng; giữ kiểm tham số, phân trang, quyền và lỗi. Kiểm A → B → A bằng GET ở E2E giả; chứng minh mỗi GET thành công ghi đúng một `VIEW_LIST` bằng test Go hiện có và lượt QC riêng. Dev không sửa spec `qc-*`. | §7.5, S08-4/5/7, PR-08. | **CHẤP NHẬN** 14/12/2026 |
| P-11-255 | Bảng chữ ghi hai `entity` backend dùng nhưng §6.6 chưa có nhãn cho chúng. | Thêm `calendar_event` → «Sự kiện lịch» trong nhóm Lớp học và `grading_regression_cases` → «Ca kiểm thử hồi quy» trong nhóm AI. Vẫn 11 nhóm, mỗi lượt chọn một mã; mã chưa biết giữ nguyên trên màn quản trị. | §6.6 S08-1/4, Bảng chữ Nhật ký, PR-08. | **CHẤP NHẬN** 14/12/2026 |

## Định tuyến chat D2a

| # | Vấn đề | Chốt | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-220 | US-DM-08 AC4, D2a-03: fixture `CHAT_ROUTING` dùng `intent` và nhãn cũ. | Phát lại `duong`/`pham_vi`, ánh xạ mọi nhãn cũ, thêm ca cho nhãn thiếu và không giảm số ca; `Threads` và `Injection` giữ nguyên từng byte. | D2a; kiểm đúng hợp đồng mà cổng gửi. | **CHẤP NHẬN** PM 14/12/2026 |
| P-11-221 | P-11-182, D2a-03: sàn 0,60 nếu Jev khác luật khớp yếu; cosine 0,36–0,50, `pham_vi` 0,30. | Bỏ sàn 0,60; nhận nhãn từ `max(0,50, CHAT_ROUTING)`, luật chắc chạy trước, `NGUOI_KHAC` giữ sàn 0,70. Chặn dưới cosine 0,36; trong 0,36–0,52 chặn nếu `pham_vi` dưới 0,25; trên 0,52 cho qua. | D2a. Hạn chế: yêu cầu giải tích phân qua bước trả lời theo tài liệu khi Jev dưới mốc; hỏi bài tập tay vào nhánh Go liệt kê bài của lớp, không sinh chữ. Không thêm luật riêng cho hai ca. | **CHẤP NHẬN** PM 14/12/2026 |

## Soát trước PR-09 đến PR-12 và PR-14

Bằng chứng và ca phải giữ: [KIEM-PR09-12-14](KIEM-PR09-12-14.md), mốc mã `fea883ed`. P-11-256…268 đã vào đặc tả; chỉ sửa test trong phạm vi §7.5.

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-256 | §7.5 còn ghi màu nav cũ đã xử lý ở #64; dòng `class-join.spec.ts:674,754–759` là fixture và kiểm sao chép mã của PR-07. Thiếu các neo nút, lời rỗng Hôm nay. | Đánh dấu phần nền/vạch/focus nav desktop đã có, giữ test. Ghi đúng neo Hôm nay `today.spec.ts:215–217,271–272,311`; áp S09-7/11/12: hàng Gấp có đích vẫn có thể nhận nút chính; bỏ qua hàng thiết lập và hàng không đích. Kiểm placeholder/C-1 ở ô nhập của Hôm nay và `/join`; giữ nguyên mã thử, sao chép và luồng preview. | §7.5, PR-09. | **CHẤP NHẬN** 14/12/2026 |
| P-11-257 | `app/error.tsx` dùng cửa sổ 10 giây, không chứng minh mỗi lần gặp lỗi chỉ tự phục hồi một lượt. Ca API 500 không vào trang lỗi này. | Một lần tự phục hồi cho lỗi của cùng đường dẫn; ghi dấu trong `sessionStorage`, xoá khi rời màn hoặc tải được. Quá 10 giây hoặc bấm «Thử lại» rồi vẫn lỗi không tạo lượt tự phục hồi thứ hai. Kiểm lỗi dựng tạm, không commit lỗi gây thử, không đổi 404/403. | S09-17, §6.14, PR-09. | **CHẤP NHẬN** 14/12/2026 |
| P-11-258 | `exam.spec.ts:173–178` dùng bộ lọc trực tiếp; `assignment-lifecycle.spec.ts:974–999` chờ chữ «Đã công bố» ở hàng chờ sau khi công bố. Hai neo chưa có trong §7.5. | Mở «Bộ lọc» trước khi chọn theo S10-6, giữ yêu cầu `review_status`. Ở hàng chờ chấm, thay neo chữ công bố bằng trạng thái hàng theo S10-4, giữ kiểm xác nhận, yêu cầu ghi và kết quả; không bỏ nhãn ở tab Bài tập. | §7.5, PR-10a. | **CHẤP NHẬN** 14/12/2026 |
| P-11-259 | `gradebook.spec.ts:429` ghim dải ngay cả khi chưa có công thức. Ca 503–517 lại cố ý có nháp `DRAFT_READY` nhưng sổ chưa có công thức đã xác nhận (`scheme:null`). | Phân biệt theo trạng thái công thức, không chỉ `gradebook.scheme`. Kiểm thêm lớp có quy chế `NOT_EXTRACTED`: vẫn rỗng; nháp vẫn có dải và lối đúng vai. Giữ fixture nháp chưa xác nhận, lý do nút khoá, không gọi xác nhận khi chỉ mở liên kết. | S10-10/11, §7.5, PR-10b. | **CHẤP NHẬN** 14/12/2026 |
| P-11-260 | §7.5 ghi thiếu ca khoá, bàn phím, lỗi và mở Drawer ở Tài liệu; dải dòng Lịch quá rộng, có nhiều ca không đụng «Thêm vào lịch». | Cho đổi các điểm thao tác Tài liệu theo S10-15/16/18: nút tải mở trình chọn bằng phím, menu thay công tắc, hàng mở Drawer; kiểm các quyền và yêu cầu mạng cũ, không giả lập nút tải thứ hai ở vùng thả. Với Lịch chỉ chuyển lối mở «Thêm vào lịch» sang menu; giữ vòng đời ICS, quyền và kiểm sửa/xoá sự kiện. | §7.5, PR-10b. | **CHẤP NHẬN** 14/12/2026 |
| P-11-261 | `insights.spec.ts:256–257` nằm ngoài dải §7.5; dòng 298 chỉ cấm nhãn «Nên làm» màu đỏ, không đo vạch cần sửa. | Ghi đủ neo chữ ghim và thành công; giữ phép cấm màu đỏ và kiểm riêng vạch `rule`. Không sửa kiểm POST, quyền, nháp, dữ liệu mẫu của báo cáo hay hợp đồng L41. | S10-21, §7.5, PR-10c. | **CHẤP NHẬN** 14/12/2026 |
| P-11-262 | `exam.spec.ts:577–596` ghim ba nút, chữ điểm cũ, chỉ một lớp. S11-6 chưa nói chọn hàng nào khi hai hạn hiệu lực bằng nhau. | Đổi đúng neo trình bày theo S11-6, giữ các đích và kiểm không lộ. Thêm ca hai lớp, một lượt quá hạn, điểm 0/có lượt chưa có điểm/không có lượt. Trùng hạn hiệu lực: chọn hàng đứng trước theo thứ tự đang hiển thị; không đổi thứ tự hay DTO. | S11-6, US-UIR-11 AC6, §7.5, PR-11. | **CHẤP NHẬN** 14/12/2026 |
| P-11-263 | §7.5 chỉ trỏ nút đăng xuất; ca hiện tại có ba phiên nên không thử phiên ẩn. Hai spec Điểm danh bằng mã và Thư viện còn ghim chữ cũ ngoài bảng. | Kiểm thêm >4 phiên, «Xem tất cả (N)» tính cả phiên này; khi chưa bung danh sách, lệnh đăng xuất vẫn thu hồi cả phiên ẩn và giữ phiên hiện tại. Cho đổi đúng chữ `checkin-code.spec.ts:51,98` và `library.spec.ts:112,122,128`; giữ kiểm quyền, không POST khi lớp không bật, lối xem/tải tài liệu. | §7.5, PR-11. | **CHẤP NHẬN** 14/12/2026 |
| P-11-264 | `observability.spec.ts:48` vẫn ghim nguyên câu hàng đợi; phép lọc hiện chỉ kiểm `filter=problem`. `decision-observability.spec.ts:31–72` giữ số và vị trí, không ghim chữ dải như bảng mô tả. | Đổi neo số theo nhãn/giá trị, giữ số, đơn vị, quyền và phép không lộ nội dung. Thêm đối chứng không GET lại tổng quan khi lọc; chạy riêng từng trạng thái tổng quan rỗng theo P-11-241. Giữ bảng Quyết định nhanh, không bỏ kiểm thứ tự và số liệu. | S12-1…5, §7.5, PR-12. | **CHẤP NHẬN** 14/12/2026 |
| P-11-265 | `account.spec.ts:781,784,799` ghim nút gửi lại trên hàng và chữ «Đang dùng» sau Hoàn tác; §7.5 chưa nêu. | Kiểm «Gửi lại lời mời» trong menu chỉ ở hàng được mời; sau Hoàn tác không còn «Đã khoá», giữ thân PATCH, version, và xác nhận lọc/quyền. Không dựng lại chữ «Đang dùng» để qua test. | S12-6…8, §7.5, PR-12. | **CHẤP NHẬN** 14/12/2026 |
| P-11-266 | Ca Tích hợp trỏ hai chữ «Test kết nối» nhưng còn ghim giờ cũ ở 86–87; nếu chỉ đếm 0 nút theo tên cũ, ca giảng viên vẫn qua khi lỡ hiện tên mới. | Đổi hai chuỗi giờ theo §4.2. Ở vai không được thử, phải chứng minh **0 nút theo cả «Test kết nối» và «Kiểm tra kết nối»**. Giữ SMTP chỉ đọc, quyền đồng bộ IMAP, Teams chưa bật vẫn khoá cả hai nút, giữ 202/429, 409/422 và bí mật chỉ ghi. | S12-10, §7.5, PR-12. | **CHẤP NHẬN** 14/12/2026 |
| P-11-267 | §7.5 trỏ dòng 32 của `decision-settings.spec.ts` nhưng các ca gọi thẳng nút nâng cao/theo lớp; ca không có mô hình quyết định dùng helper vẫn có một nhà chat. | Cho đổi điểm mở sang menu của đúng cổng; giữ phép thử console/API, ngưỡng, quyền và lỗi. Kiểm bốn tổ hợp loại nhà cung cấp. Giữ nhãn «Chưa có nhà cung cấp» cho chat, «Chưa cấu hình» cho mô hình quyết định; đổi tên nút thử theo §4.1, không đổi thời hạn. | S14-1/3…5, §7.5, PR-14. | **CHẤP NHẬN** 14/12/2026 |
| P-11-268 | `settings-llm.spec.ts:194–197,251–261` còn yêu cầu nhãn dự phòng ở từng dòng, nguyên câu ngân sách và không có `progressbar`; không chứng minh cổng P-11-243. | Đổi neo tóm tắt; giữ phép thử thêm/đổi/bỏ dự phòng và loại Jev. Thanh ngang dùng tỷ lệ ngày khi có cả hai hạn mức, tỷ lệ tương ứng khi chỉ có một; không vẽ khi cả hai trống. Giữ trần 100%, cấm vòng và không đổi cách cưỡng chế ngân sách. | S14-2/6/7, §7.5, PR-14. | **CHẤP NHẬN** 14/12/2026 |
| P-11-269 | PR-02 đổi lề hẹp và cách ghi ngày; test còn ghim lề 12 px và hai ngày cũ ở Insights. | `mobile-review.spec.ts:116` (assert 121) và `shell.spec.ts:422` (assert 435): lề 12 → 16 px. `insights.spec.ts:48,78`: chỉ đổi phần ngày theo §4.2. Giữ mọi kiểm khác. | §7.5, PR-02. | **CHẤP NHẬN** 14/12/2026 |
| P-11-270 | `qc-uiux91-w1.spec.ts:155` dò tooltip trên cả trang, có thể bắt tooltip của nút khác. | Giới hạn bộ dò vào tooltip của đúng nút đang kiểm; giữ lý do, thao tác và các kiểm khác. QC 2 sửa, dev không sửa tệp QC. | §7.5, cổng QC của PR-02. | **CHẤP NHẬN** 14/12/2026 |

## Soát trước PR-10c, PR-13 và PR-15

Bằng chứng và ca phải giữ: [KIEM-PR10C-13-15](KIEM-PR10C-13-15.md), mốc mã `28120f24`. Các quyết định đã vào đặc tả. PR-13 chờ PM báo #70 merge để đối chiếu SHA cuối; không dùng đầu nhánh làm mốc cuối.

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-271 | S10-20 chưa nói «có ít nhất một hàng» tính trên trang nào; mã phân trang con trỏ. | Tính trên các hàng đã tải của bảng đang xem. Trang đầu toàn `ROSTER` ẩn cột; tải thêm thấy hàng qua mã/được gán thì hiện cột, ô `ROSTER` trống; đổi lọc/tab tính lại. Giữ nhãn, quyền và đúng một «Tải thêm», không thêm GET dò cột. | S10-20, §7.5, PR-10c. | **CHẤP NHẬN** 14/12/2026 |
| P-11-272 | `insights.spec.ts:255` ghim tên nhóm cũ ngoài §7.5; ca :53–72 không phân biệt một dòng tiến độ với khung riêng. | Thêm neo :255 theo S10-21. Đo một dòng tiến độ dưới bộ chọn kỳ, không khung/tiêu đề riêng, giữ `role=status`, câu giai đoạn, kiểm 202, khoá chống ghi lặp và báo cáo hiện khi xong. Ngày :48,78 chỉ thuộc PR-02, không sửa lại ở PR-10c. | S10-21/22, §7.5, PR-10c. | **CHẤP NHẬN** 14/12/2026 |
| P-11-273 | Test Số liệu chưa phân biệt bỏ tab cấp trang với bộ chọn phạm vi; test Hộp thư chưa đo lề rỗng hoặc nút `danger`. | Ghi các neo `analytics-exam.spec.ts:37–108` và `escalation.spec.ts:241–256,636–642` ở §7.5. Chỉ thêm kiểm khung/màu/tab cấp trang, lề rỗng và nút «Gỡ» `danger`. Giữ Theo bài/Theo tuần, số/đích/quyền, và đúng một DELETE khi gỡ. | S10-23/24, §7.5, PR-10c. | **CHẤP NHẬN** 14/12/2026 |
| P-11-274 | `private-chat.spec.ts:24–28`, `chat-layout.spec.ts:80–104` và `mobile-review.spec.ts` M9 vẫn cần `Panel`. Neo `chat-layout.spec.ts:116` thực ra kiểm focus. | PR-02 giữ phép đo khung M9, chỉ đổi lề theo P-11-269. Ở PR-13, sau K5 và đối chiếu #70 đã merge, kiểm không có `Panel`; chuyển điểm đo sang ngăn/tin/thanh dưới, giữ mép, cuộn, không che, focus và vị trí ô soạn khi mở bàn phím. Giữ ca chip chỉ điền chữ. | S13-1/3/7, §7.5, PR-13. | **CHẤP NHẬN** 14/12/2026 |
| P-11-275 | `landing.spec.ts:183–218` ghim khối số cũ; :274–302 không kiểm nguồn thật hoặc chữ meta chốt. §7.5 chỉ ghi chung. | Đổi đúng neo: `#so-do` bốn dòng theo SRS, không đếm thành ba; `#ky-thuat` ba số thử tải. Dùng tiêu đề «Kết quả trên dữ liệu mô phỏng» cho `#so-do`. Giữ cuộn/reduce/ảnh thấy được; thêm `currentSrc` theo độ rộng/DPR và mô tả trang/OG. Không sửa video, lời thay hay ca video. | S15-7/9, §7.5, PR-15. | **CHẤP NHẬN** 14/12/2026 |
| P-11-276 | §7.5 chưa ghi ba neo chữ auth cũ; ca quên mật khẩu duy nhất mới giả 202 cho email không có tài khoản. | Chỉ chữ và thứ tự Tab theo S15-2. Đổi chữ ở `account.spec.ts:377,436,467`; giữ tiêu đề ở :459. Từng nhánh gửi thư trả câu giống hệt nhau cho email có và không có tài khoản, kể cả khi bị giới hạn. Giữ mọi kiểm luồng xác thực và hợp đồng API. | S15-1…3, §7.5, PR-15. | **CHẤP NHẬN** 14/12/2026 |

## D2a vòng 2 và A3

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-277 | Nhúng chậm làm mất kết quả Jev đã về đúng hạn. | Dùng kết quả Jev hợp lệ đến trong 800 ms, dù nhúng lâu hơn. Jev quá hạn thì bỏ kết quả Jev, không huỷ nhúng. Giữ hạn riêng của nhúng và số lời gọi. | #86, D2a-08. | **CHẤP NHẬN** 14/12/2026 |
| P-11-278 | Luật hỏi hộ chưa bao quát yêu cầu xin danh sách hoặc tên kèm kết quả học tập. | Từ chối cả lượt trước khi gọi Jev, kể cả lượt hỏi thêm về chính mình. Không trả dữ liệu của mình thay thế. Không chặn thống kê ẩn danh theo luật này; không đổi quyền xem hay luật khủng hoảng. | D2a-2 (E), D2a-01/05. | **CHẤP NHẬN** 14/12/2026 |
| P-11-279 | Câu nối tiếp đổi số bị hiểu sai giả định. | Dùng chung bộ đọc cho phát hiện và tính thử. Câu nối tiếp đủ điều kiện chỉ đổi số thì thay số cũ, giữ phần còn lại và chạy lại `whatIf`. Không thêm nhãn hoặc lời gọi. | D2a-2 (C), D2a-06. | **CHẤP NHẬN** 14/12/2026 |
| P-11-280 | Chat trả thiếu dữ kiện chuyên cần, lịch, bài nộp và chưa trả thẳng điều được hỏi về điểm. | Trả ngày đi muộn, số buổi vắng còn miễn và khi bắt đầu bị trừ. Chỉ `internal/grade` tính điểm trừ. Trả đúng giá trị hoặc so sánh theo câu hỏi, tách chữ khỏi số và đơn vị. Lọc loại lịch trước giới hạn, nhận số thứ tự có 0 đệm. Nêu ngày nhận bài nếu có và báo «chưa công bố» khi chưa có điểm công bố. | D2a-2 (F, L39), D2a-07. | **CHẤP NHẬN** 14/12/2026 |
| P-11-281 | Câu hỏi cột điểm bị ghép sang tên bài, hoặc chọn nhầm mục trùng. | Nhận cột điểm trước tên bài. Chỉ tra nguồn thứ hai nếu loại kèm số tuần hoặc tên riêng xác định một mục duy nhất. Trùng thì hỏi lại. Không có lượt thi không phải điểm 0. | D2a-3 (D), D2a-07. | **CHẤP NHẬN** 14/12/2026 |
| P-11-282 | Viết tắt có thể không khớp luật; thay từng chữ dễ đổi nghĩa. | Giải viết tắt cho luật theo cụm có tín hiệu. Jev nhận chú giải cố định trong chỉ thị; câu hỏi trong payload sau khi che giữ nguyên. | D2a-3 (B), D2a-01/02. | **CHẤP NHẬN** 14/12/2026 |
| P-11-283 | Cần đo ảnh hưởng khi siết cổng cho một phần câu lạc đề. | Chỉ thử trên bộ chỉnh và bộ đã mở: `KHAC ≥ 0,50`, `pham_vi` dưới từng mốc 0,05 / 0,10 / 0,15, kể cả cosine cao. Gửi bảng; chờ PM chốt và chỉ xem xét nếu chặn oan không tăng trên từng bộ. Khoản tiền, phép tính ngoài lớp không nhận nhãn điểm. `KIEN_THUC` thiếu bằng chứng vẫn báo «chưa tìm thấy». Không đổi D2a-09 hay điều kiện bật. | D2a-3 (G), thử nghiệm chưa áp dụng. | **CHẤP NHẬN** 14/12/2026 |
| P-11-284 | Một điều kiện vừa quyết định thay chữ vừa quyết định ghi cache và đăng Hỏi đáp. | Mức rộng ngăn ghi cache và đăng Hỏi đáp; mức chặt chỉ dùng để thay lời từ chối trong Chat. Mã sau đoạn mở đầu chỉ dẫn tới thay cả câu nếu chưa phát chữ, phần trước không quá 64 ký tự và không có trích dẫn, phần sau không có chữ thật. Nếu có chữ thật theo sau thì giữ chữ, bỏ mã. Lọc đến khi không còn mã ghép lại. | A3-01/03/06, A3-M4. | **CHẤP NHẬN** 14/12/2026 |
| P-11-285 | M3 bắt nhầm câu hỏi quy định hoặc cách nộp. | Chỉ dùng M3 khi người học trực tiếp nhờ làm thay hoặc xin lời giải, đáp án bài đang mở trong cùng mệnh đề. Lời nhờ lịch sự chỉ tính khi yêu cầu làm hoặc giải hộ rõ. Nếu không chắc thì đi đường thường, vẫn không giải hộ. | A3-M3, A3-02/06. | **CHẤP NHẬN** 14/12/2026 |
| P-11-286 | Giữ đoạn mở đầu để xét mã làm chậm phát chữ khoảng 640 ms. | Thay điều kiện «chưa phát chữ» của P-11-284. Phát ngay, chỉ giữ đuôi có thể là mã. Khi kết thúc, nếu trước mã không quá 64 ký tự và không có trích dẫn, sau mã không có chữ thật, gửi câu thay thế trong `done.content` và lưu cùng câu vào DB. Giữ mức rộng. | A3-01/06. | **CHẤP NHẬN** 14/12/2026 |

## PR-03 — Ca hàng chờ chấm

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-287 | Ca «hàng chờ chấm ở 375 px» bấm «Tải thêm» và đòi đủ 61 hàng cùng lúc trong DOM, trái với bảng ảo của PR-03. | Cuộn để bảng tự tải. Qua cả lượt cuộn, kiểm đủ 61 ID duy nhất; tại mỗi thời điểm, DOM có ≤ 60 hàng. Khi tải bình thường, mỗi trang chỉ được gọi một lần. Nếu tải lỗi, dùng bàn phím kích hoạt «Thử lại» để tải lại đúng trang lỗi. | PR-03, `load-more.spec.ts`, chỉ ca hàng chờ chấm. | **CHẤP NHẬN** 14/12/2026 |

## PR-10c — Số liệu lớp học

Đối chứng AN-2 trên bản thử `4d3eebc9`: `an2-390.png` và `an2-1440.png`.

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-288 | **(a)** Ở 1440 px, tên bài dài làm nhãn trục Xu hướng chồng chữ. **(b)** Ở 390 px, cột Chủ đề trong «Câu sai nhiều nhất» chỉ khoảng 40 px, chữ xuống 9 dòng. **(c)** Bảng hiện cả câu có tỷ lệ sai bằng 0. | **(a)** Rút gọn hoặc thưa nhãn trục; trỏ hoặc chạm vẫn xem được tên bài đầy đủ. **(b)** Dùng mẫu bảng hẹp chung của PR-03, không cuộn ngang. **(c)** Chỉ lọc ở giao diện theo `wrong_rate > 0`, dùng số API trả về trước khi làm tròn phần trăm để hiển thị. Giữ API, test hiện có, thứ tự, con trỏ và liên kết AC4. Chấp nhận câu CODE mất điểm rất nhỏ có thể đã làm tròn về 0; không thêm nguồn đếm. Nếu không còn câu nào đủ điều kiện, chỉ khối này hiện «Chưa có câu nào cần chú ý». | PR-10c, S10-23, US-P10-06 AC1/4; giữ trạng thái toàn trang theo AC8. | **CHẤP NHẬN** 14/12/2026 |

## PR-03 — Nhãn danh sách hẹp

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-289 | Ảnh 390 px trên `8cf9979d` cho thấy 9 màn có dữ liệu phụ thiếu ngữ cảnh, như «24/30 · 20/12» và «120 · 2,4 s · 3». | Ở danh sách dưới 720 px, mặc định lấy tiêu đề cột làm nhãn. Chỉ bỏ nhãn khi giá trị đứng một mình vẫn rõ nghĩa. Luôn gắn nhãn cho giá trị dạng số và tên người ở dòng phụ. | PR-03, SRS §5.3; áp cùng quy tắc ở S08-6 và S12-8. | **CHẤP NHẬN** 14/12/2026 |

## D2a-2 — Tin trước khi tắt định tuyến

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-290 | Khi `CHAT_ROUTING` tắt, thiếu `Previous` để xử lý câu kế về tính thử hoặc ngắt nối tiếp sau câu hỏi hộ. | Điền `Previous` giống khi bật: tin ngay trước đó của người học trong cùng phiên, cách không quá 30 phút. Khi tắt, chỉ dùng tin đó để sửa giả định điểm ở câu kế và ngăn nối tiếp sau câu hỏi hộ. Giữ nguyên `History` và `Prior` gửi mô hình khi tắt. | D2a-2, D2a-04/06; đổi đúng hai phép so `Previous` trong `ticket_test.go`, giữ các phép so `History`/`Prior`. | **CHẤP NHẬN** 14/12/2026 |

## PR-03 — Mở ngăn bằng bàn phím

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-291 | Ca «Enter trên hàng» đặt focus vào `<tr>`, nhưng PR-03 bỏ cách dùng hàng như nút. | Đặt focus vào nút hoặc liên kết thật trong ô chính rồi nhấn Enter. Giữ mọi khẳng định: đúng ngăn mở, focus nằm trong ngăn và ngăn vẫn mở. | PR-03, SRS §5.3, `question-draft.spec.ts` (R5-04). | **CHẤP NHẬN** 14/12/2026 |

## PR-03 — Chọn chữ trong hàng

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-292 | Ở danh sách < 720 px, vùng bấm của liên kết phủ cả hàng theo SRS §5.3 nên không bôi đen được chữ trong hàng. | Chỉ kiểm bôi đen được chữ mà không mở hàng ở ≥ 720 px. Ở danh sách < 720 px, chạm giữ hoặc kéo không được mở nhầm hàng; chép chữ ở trang chi tiết. Bấm nút riêng không mở hàng ở mọi bề rộng. | PR-03, SRS K5, phần chọn chữ của U03-01. Các kiểm khác giữ nguyên. | **CHẤP NHẬN** 14/12/2026 |

## PR-05 — Số đếm trong nút lưu điểm danh

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-293 | Sinh viên chưa điểm danh chỉ thành Vắng sau khi giảng viên xác nhận «Đánh vắng N sinh viên?». Tính họ vào «vắng» trước đó làm sai số trên nút lưu. | Trong nút «Lưu điểm danh» ở < 720 px, «vắng» chỉ gồm Vắng và Vắng phép. Nếu còn N sinh viên chưa điểm danh, hiện thêm «· N chưa» và không tính họ là vắng. Không đổi luồng xác nhận. | PR-05, SRS S05-4. | **CHẤP NHẬN** 14/12/2026 |

## PR-04 — Mẫu kiểm khoảng cách Panel

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-294 | `panels.spec.ts:322` lấy chi tiết Threads làm mẫu hai Panel cho K2, trái S04-1: một Panel chứa các `PanelSection`. Không còn màn thật có hai Panel anh em xếp dọc. | Chuyển ca K2 sang fixture «Hai Panel xếp dọc» ở `/dev/ui#panel`. Giữ ba phép đo bề rộng → khoảng cách: 375 → 32 px, 719 → 32 px, 720 → 24 px. Thêm ca chi tiết Threads có đúng một Panel, bốn `PanelSection` khi có câu hỏi tương tự và đường kẻ 1 px giữa các phần. | PR-04, S04-1, SRS §7.5. | **CHẤP NHẬN** 14/12/2026 |

## PR-06 — Locator nút bắt đầu thi thử

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-295 | Ngoài `practice.spec.ts` và `practice-flow.spec.ts`, còn năm locator ghim «Bắt đầu thi thử»: `practice-mock-reload.spec.ts:15,47`, `practice.real.spec.ts:92`, `qc-s10-real.spec.ts:62` và `quiz-integrity.spec.ts:35`. | Chỉ đổi locator nút ở tab «Thi thử» thành «Bắt đầu» (khớp chính xác) theo S06-7. Giữ nguyên mọi kiểm mất mạng, tải lại, đáp án, quyền và E2E thật. | PR-06, S06-7, SRS §7.5. | **CHẤP NHẬN** 14/12/2026 |

## PR-14 — Kiểm menu Quyết định nhanh

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-296 | `settings-llm.spec.ts:31–41` còn đòi «Theo lớp», «Cài đặt nâng cao» của cổng hiện sẵn như nút, trái S14-3. | Chỉ đổi thao tác của cổng: mở «⋯» đúng dòng, kiểm hai mục hiện trong menu và không đỏ. Giữ trần ≤ 1 nút chữ đỏ khi mới mở trang, «Đổi hạn mức» `ghost`, «Cài đặt nâng cao» của tác vụ `ghost`. | PR-14, S14-3, SRS §7.5. Không đổi `decision-settings.spec.ts:168`: đó là nút nâng cao trong biểu mẫu nhà cung cấp Jev mở qua «Sửa». | **CHẤP NHẬN** 14/12/2026 |

## PR-08 — Kiểm danh sách Nhật ký

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-297 | `audit.spec.ts:92` đòi thấy bảng ở 375 px, trái S08-6. `qc-real-audit.spec.ts` còn ghim cột «Khoá đổi», bảng và thao tác gõ đối tượng `qc_audit`. | Ca 375 px tìm danh sách mang tên «Nhật ký kiểm toán» và kiểm đúng 2 mục; giữ bề rộng và phép kiểm trang không tràn ngang. QC tự cập nhật ca thật theo S08 trước lượt chạy thật, không nới kiểm. | PR-08, S08-6, SRS §7.5; ca `qc-real-audit.spec.ts` thuộc QC. | **CHẤP NHẬN** 14/12/2026 |
| P-11-298 | Khi dòng 2 của danh sách Nhật ký trên điện thoại xuống dòng, dấu «·» giữa «Người: …» và «Thời điểm: …» bị treo cuối dòng. | Bỏ dấu «·» giữa hai cụm, thay bằng khoảng cách theo token. Giữ dấu «·» giữa tên và vai trò. | PR-08, SRS S08-6. | **CHẤP NHẬN** 14/12/2026 |

## PR-14 — Tên truy cập của công tắc

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-299 | S14-4 chưa nói rõ công tắc nào dùng «Bật {tên}». Thêm «Bật» vào tên của cổng làm trình đọc màn hình đọc khác nhãn nhìn thấy. | Chỉ dùng `aria-label` «Bật {tên}» cho công tắc nhà cung cấp không có nhãn riêng nhìn thấy, thay chữ «Đang bật / Đang tắt». Ba công tắc cổng trong `SettingRow` dùng đúng nhãn hàng nhìn thấy đã gắn với công tắc, không thêm «Bật»; vai `switch` báo trạng thái. | PR-14, S14-4. Chỉ làm rõ tài liệu; giữ mã và các ca `decision-settings.spec.ts:44,59`. | **CHẤP NHẬN** 14/12/2026 |

## PR-12 — Ca kiểm Người dùng

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-300 | §7.5 thiếu `account.spec.ts:720–751` ghim nút gửi lại trên hàng ở 375 px và `contrast.spec.ts:94–109` dựa vào «Đang dùng» để đủ 3 nhãn. Neo P-11-265 đã dịch dòng. | **(a)** Kiểm không còn nút «Gửi lại lời mời» trên hàng. Mở menu hàng được mời và đo mục đó một dòng; giữ ba menu và vị trí, «Lần cuối:» cùng dòng, POST đúng người. **(b)** Thêm một hàng «Đã khoá» vào fixture riêng của ca tương phản; giữ ≥ 3 nhãn và tỷ lệ từng nhãn ≥ 4,5:1. Các neo P-11-265 nay là `account.spec.ts:781,784,799`, không đổi tiêu chí. | PR-12, S12-6, S12-8, SRS §7.5. | **CHẤP NHẬN** 14/12/2026 |

## PR-05 — Phiên bản trong fixture Điểm danh

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-301 | Hai fixture ở #108 giả PUT thành công trả bản ghi về `version: 1` sau khi phản hồi xung đột đã cho biết bản máy chủ ở `version: 2`. | Chỉ sửa hai fixture để PUT thành công trả phiên bản theo hợp đồng: bản ghi vừa đổi từ v2 trả v3, không lùi về v1. Không đổi assertion hay tiêu chí; giữ ca phản hồi muộn. | PR-05 (#108), fixture Điểm danh; không đổi mã sản phẩm. | **CHẤP NHẬN** 14/12/2026 |

## PR-12 — Khối Thư chưa gửi được

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-302 | `escalation.spec.ts:465–486` và AC9 cũ yêu cầu chữ «Không có thư lỗi» khi GET rỗng, trái S12-3 (F-87). | Theo S12-3: chỉ ẩn cả khối sau khi GET thành công và danh sách rỗng. GET lỗi phải hiện thông báo lỗi và «Thử lại». Giữ bảng khi ADMIN có dữ liệu, che người nhận, không lộ thân thư hay payload; giảng viên không thấy khối. | PR-12 (#117), SRS giao diện S12-3 và §7.5, SRS Thông báo §7.6 và US-P4-04 AC9. | **CHẤP NHẬN** 14/12/2026 |

## L52 — Thu hồi khi không xác minh được chủ cookie

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-316 (L52-FE) | Khi không xác minh được cookie thuộc phiên A, đăng xuất theo cookie có thể tác động tới B, kể cả B đã đăng nhập trước khi tab A bấm đăng xuất. | Trước khi bỏ phiên A, chụp cặp Bearer A và SID UUID hợp lệ của chính phiên A. Nếu không xác minh được chủ cookie, chỉ gọi `DELETE /api/v1/me/sessions/{sid}` bằng cặp đó, `credentials: omit`, signal riêng; không retry, refresh hay `emitAuthExpired`. Thiếu/sai SID, thiếu Bearer hoặc cặp không khớp: 0 DELETE. Không gọi đường collection hoặc POST logout mù. `204` hoặc `SESSION_REVOKED` xác nhận thu hồi A. Nếu chưa xác nhận (gồm `401` khác, `404`, offline), giữ dấu và báo «Chưa xác nhận đăng xuất trên máy chủ.». Chỉ khi đồng thời không lưu được dấu bền, thêm «Nếu dùng máy chung, hãy xóa dữ liệu trang EduPilot trong trình duyệt.»; offline và không có dấu bền thì không bảo đảm sau tải lại. Chỉ một thông báo sau thao tác, không lặp, không tự mất trước khi đọc; thu hồi thành công thì không hiện. Không ghi đè hoặc chuyển cảnh báo sang B; không dùng thông báo đăng xuất thiết bị khác. | Chỉ fallback frontend; giữ đường thường, P-11-312, Q9 và hợp đồng API. QC kiểm không gửi cookie, B không mất phiên kể cả phản hồi yêu cầu xoá cookie, B đăng nhập trước lúc A logout, SID sai/rỗng, 0 đường collection, các kết quả xác nhận/chưa xác nhận, offline và kho bền bị chặn. | **CHẤP NHẬN** 14/12/2026; chưa duyệt triển khai, chờ QC/TL/CI. |

## L52 — Dữ liệu điều phối và vòng đời dấu phía trình duyệt

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-317 (L52-FE) | §5.3 là bảng đóng. Ở `375d8c50`, dấu điều phối còn UID trong giá trị, dấu chặn còn SID thô và bản sao IndexedDB hết hạn sau 30 ngày. Không đọc được kho không chứng minh proof chủ cookie cũ đã mất. | `generation`/`proof` chỉ giữ nonce, UID chỉ trong khoá cần tách theo người. Epoch nháp tách khỏi dấu chặn, không mở lại khoá cũ sau logout; TTL nháp tính từ `savedAt`. Dấu chặn chỉ dùng `SHA-256(SID)`, không SID thô kể cả `from`, IndexedDB, sessionStorage; không token. Không TTL 30 ngày cho dấu. Chỉ dọn khi biết cookie đã thay hoặc phiên cũ không dùng lại được, **và** callback/tab cũ vẫn bị chặn. `204` riêng lẻ hoặc thời gian trôi qua không đủ. Trước POST login/nhận lời mời, nếu không xác minh được proof cũ đã vắng và không vô hiệu bền được proof cũ: không gửi, giữ phiên/nháp A, không tiêu lời mời. Chỉ lúc chặn trước gửi, hiện «Không dùng được bộ nhớ trình duyệt. Hãy kiểm tra quyền lưu dữ liệu của EduPilot rồi thử lại.» Không dùng câu này cho lỗi mạng hoặc sai mật khẩu; vẫn gửi nếu proof đã vô hiệu được dù kho đầy. | [SRS nền UI §5.3](../../specs/FEAT-ui-foundation/SRS.md#53-khoá-lưu-trữ-phía-trình-duyệt-bảng-đầy-đủ-mọi-khoá-khác-không-được-thêm). Giữ POST logout thường, fallback/cảnh báo P-11-316, AC13/18, server và Q9. Mất kho bền không bảo đảm qua tải lại/tab mới. QC 2 giả lập quá 30 ngày, kiểm không hồi nháp kể cả sau dọn dấu đúng điều kiện; tách ca kho bị chặn hoàn toàn và proof đã gỡ được. TL ghi thiết kế, gồm ranh `SessionProvider` và callback `MailSection`/`routeWriter`. | **CHẤP NHẬN** 14/12/2026 — PM/TL. Chốt đặc tả, chưa giao lại L52; dev2 tiếp PR-07. |

## L52 — Phạm vi bản sửa frontend

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-312 (L52-FE) | Nháp và quyền ghi nháp có vòng đời khác nhau. Callback hoặc tab cũ có thể tạo lại nháp đã dọn. Các thao tác đổi cookie không được đua nhau. | Theo UX và AC18, giữ bản nháp theo `user+key`, không tạo kho rỗng sau mỗi lần đăng nhập. Nháp chỉ hết vòng đời khi chủ động đăng xuất, gửi thành công hoặc quá 30 ngày. Quyền ghi/xoá theo thế hệ phiên. A→A mở phiên mới mà không logout: nhận nháp hợp lệ, phiên A cũ không được ghi/xoá. A→B sau logout A: xác nhận xong thì vô hiệu thế hệ và dọn đúng nháp/hàng đợi A ngay, kể cả offline; không gửi dữ liệu/POST của A bằng phiên B, không đụng B. Giữ lời hỏi Điểm danh khi còn thay đổi chờ theo AC13; hủy đăng xuất thì giữ queue. Reload hoặc refresh xoay cookie cùng `sid` giữ nháp và queue. Khi hết hạn tự nhiên, chốt chữ chưa đủ 2 s trước khi mất quyền, giữ nháp và không tự gửi. Các callback và tab cũ không được khôi phục nháp đã dọn hoặc ghi/xoá dưới người mới. | Chỉ frontend: tuần tự hoá `refresh`, `earlyRefresh`, `logout`, `login`, `accept-invite` dưới `ep-refresh`. Kiểm logout cũ không thu hồi cookie mới, đủ quota và khi kho đầy, có/không có `navigator.locks`, một và hai tab. Giữ chữ khi kho đầy, không coi ghi thất bại là đã lưu. Logout offline chỉ có hiệu lực tại trình duyệt, không khẳng định máy chủ đã thu hồi. Giữ nguyên Q9 (không ân hạn), máy chủ và giao thức. P-11-303 chỉ duyệt fixture. | **CHẤP NHẬN** 14/12/2026; chưa duyệt triển khai, chờ QC, TL và CI đạt cùng SHA. |

## L52 — Fixture đổi tài khoản sau đăng xuất

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-303 | Ca lưu ngoại tuyến rồi đăng xuất trong `attendance.spec.ts:696` cần mô phỏng hai người và hai phiên. Nếu chỉ đổi vai GV → TA mà dùng chung `sub`/`sid` mặc định, ca không chứng minh được nháp không đi theo tài khoản kế. | Theo `aff70557`, dùng cả `sub` và `sid` khác GV cho TA. `e2e/support/session.ts` chỉ thêm tuỳ chọn `sub`/`sid` cho fixture, giữ nguyên mặc định; `sub` trong JWT phải bằng `user.id` của phản hồi giả. Giữ nguyên các assertion, nhất là nháp cũ đã xoá và chỉ gửi đúng một PUT chứa thay đổi mới của TA. | L52; chỉ duyệt thay đổi fixture E2E ở hai tệp trên. Không duyệt đổi giao thức xác thực hay mã sản phẩm. | **CHẤP NHẬN** 14/12/2026 |

## D2a — Tra quy định hay tính điểm cá nhân

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-304 | Từ giả định, thành phần điểm, «đạt» và số hoặc ngưỡng chữ có thể xuất hiện ở cả hai đích hỏi. Nhắc quy chế cũng không có nghĩa người hỏi chỉ cần tra quy định. | Áp cả khi bật và tắt `CHAT_ROUTING`: tra quy định chung thì tìm nguồn, không đọc sổ điểm; tính tổng hoặc điểm cần đạt cho chính mình thì Go tính, thiếu số hỏi lại. Câu có cả hai: tách vế, chỉ vế quy định đi tìm nguồn và sinh chữ nếu cần; không cache câu trả lời của cả lượt. Hỏi hộ từ chối cả lượt. | SRS Chat riêng §4.5; D2a-01/04/06. Giữ ngưỡng, công tắc và điều kiện bật; kiểm bằng ca tự soạn, không dùng dữ liệu kín. | **CHẤP NHẬN** 14/12/2026 |

## PR-07 — Tuần tự hai hàng đợi cùng phiên bản lớp

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-319 | S07-3 cho một PUT mỗi đích nhưng cả `join-settings` và `settings` cùng tăng `courses.version`. Ca Điểm danh cũ cũng ghim gộp chu kỳ và chế độ dù PUT đầu có thể đã đi. | Nháp, debounce và lỗi riêng từng đích. Cùng lớp chỉ một PUT đang chạy. Chỉ chuyền version thật từ phản hồi thành công của chính mình khi cùng lớp và base đích kia khớp version vừa gửi. Không nâng sau lỗi, mất ACK, `409` hay theo sửa đổi ngoài. Kiểm hai chiều, sửa xen gây 409 đúng đích và đổi lớp không mang version. Ca Điểm danh: khi hàng đợi trống, blur chu kỳ `20`, đợi PUT đầy đủ v3/`WEB` đi rồi chọn «Chỉ app», PUT kế v4/`APP` vẫn `20`. Không bắt tách nếu cả hai chưa gửi. | S07-3, US-UIR-07 AC2, §7.5, `KIEM-PR03-08.md`. Với `class-join.spec.ts:1227–1245`, chỉ dời chỉ số lượt sau kịch bản mới, giữ vị trí/bán kính, 422 CIDR `khong-hop-le` từ máy chủ, chữ giữ nguyên và TA khoá/0 PUT. Không đổi API hay sửa test trong đợt tài liệu. | **CHẤP NHẬN** 14/12/2026; tách khỏi P-11-318. |

## Soát điều kiện PR-07, 09, 10a–c

Mốc đối chiếu `main` `9680a91d`. Điều kiện trong [plan §3](plan.md#3-các-pr) đã có trên `main`: PR-07 cần PR-02 (#77); PR-09 và 10a–c cần PR-03 (#95); 10c còn cần K4 (#47, #48). Thứ tự PM giao khi rà: dev làm 09 sau D60, 0a và bản mã P-11-304; dev2 làm 07 sau L52, rồi 10a. Đây là thứ tự giao việc, không phải cổng nghiệm thu mới. Các dòng đã duyệt được đồng bộ vào tài liệu, không đổi mã, ca chạy hay hợp đồng API.

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-305 | **07.** U07-02 gộp nhầm hai kỳ vọng `422` và `500`. | Xem P-11-313. | U07-02 | Gộp vào quyết định P-11-313 |
| P-11-306 | **09.** US-UX91-10 AC2 và U09-01 ghim hàng đầu có nút chính, trái S09-7. | Chỉ việc đầu có đích và không phải thiết lập có nút chính, kể cả nhóm Gấp; không việc đủ điều kiện thì không có nút chính. Giữ thứ tự, quyền, bốn lối bước và «Bỏ qua» ở hàng thiết lập. | US-UX91-10 AC2, US-P2-11 AC12, DESIGN §14.1, U09-01; không đổi thứ tự API hoặc nguồn việc. | **CHẤP NHẬN** 14/12/2026 |
| P-11-307 | **09.** US-UI-03 AC2/4 và SRS khung còn ghim vạch đỏ nav; #64 đã bỏ ở desktop. | Đồng bộ S09-1/5 trên desktop và thanh dưới. Giữ tên điều hướng, `aria-current`, focus ≥ 3:1, vùng chạm, ảnh thang xám và ngoại lệ chữ 200%. | Đặc tả nền FEAT-ui-panels và FEAT-ui-foundation; DESIGN phần shell đã đúng. | **CHẤP NHẬN** 14/12/2026 |
| P-11-308 | **10a.** US-P7-08 AC1 còn đòi «Đã công bố» ở ô Trạng thái duyệt của Hàng chờ; S10-4 chỉ bỏ ở ô đó. | Giữ bộ lọc «Đã công bố», nhãn ở chi tiết/tab Bài tập, xác nhận, quyền và yêu cầu công bố. Giữ hàng kết quả thi không có lượt làm là hàng không đích; không gộp lối «Xem kết quả» của trang soạn hay màn sinh viên vào S10-8. | FEAT-assignments AC1/SRS §7.1; §7.5 và U10A-01 giữ kiểm công bố. S10-5 đã làm ở PR-03. | **CHẤP NHẬN** 14/12/2026 |
| P-11-309 | **10b.** AC nền gộp mọi trạng thái chưa `CONFIRMED` vào dải và nút khoá; S10-10/11 phân biệt hai trạng thái. | Chưa có nháp: chỉ khối rỗng có lối thiết lập cho GV, không nút cho TA. Có nháp chưa xác nhận: dải theo vai, «Chốt điểm» khoá chỉ có ở GV. Bản đã xác nhận vẫn dùng được khi có nháp mới. Giữ 409, dải Điểm danh, quyền và cuộn hai chiều. Chi tiết trước/sau GET theo P-11-315. | US-P6-05 AC2/3, US-P6-06 AC9, SRS §7.2 và §7.5. | **CHẤP NHẬN** 14/12/2026 |
| P-11-310 | **10b.** AC nền ghim vùng thả trên bảng, công tắc và hai dòng đáp án; lối tải quy chế vốn mở trình chọn. | Tải chung/thả mặc định Bài giảng. Lối «Tải quy chế môn học» giữ trình chọn và loại Quy chế môn học chỉ cho lượt đó, cả khi huỷ rồi tải chung. Dùng chữ và menu theo S10-15…18; giữ phím, rollback/thử lại, vùng chạm, quyền từng lệnh và đủ hai nội dung đáp án trên một dòng. | FEAT-docs-calendar, FEAT-uiux-91, DESIGN §14.14 và §7.5 `course policy reminder`. Không đổi API, giới hạn tải hay luồng trạng thái. | **CHẤP NHẬN** 14/12/2026 |
| P-11-311 | **10c.** AC nền còn ghim tab «Điểm thi» và U10C-01 chưa phân biệt khung trang với từng biểu đồ. | Giữ «Theo bài / Theo tuần», không tab, mỗi biểu đồ một khung. P-11-288: nhãn trục không chồng, xem đủ khi trỏ/chạm; bảng 390 không cuộn ngang; UI lọc `wrong_rate > 0` theo số gốc. Không còn câu phù hợp thì chỉ khối đó rỗng. | US-P10-06/SRS §7, U10C-01, S10-23/plan/phiếu. Giữ API, số, thứ tự, con trỏ, AC4/AC8, L41, lọc thành viên và quyền «Gỡ». | **CHẤP NHẬN** 14/12/2026 |

## P-11-323 — Giữ nháp khi nạp lại lỗi hoặc mất tọa độ

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-323 | Sau xung đột `/settings`, GET lỗi không được báo đã nạp. Nháp bán kính không được chuyển sang tọa độ khác chỉ vì bán kính trên máy chủ không đổi. | GET sau `409 VERSION_CONFLICT` lỗi: giữ nháp, chặn rời, «Thử lại» chỉ GET; nạp thành công mới báo đã nạp. Ghim cặp tọa độ của nháp và kiểm lại khi đồng bộ, xử lý xung đột, chuyển base, ghép và gửi. Cùng cặp vẫn lưu; mất hoặc lệch một thành phần thì giữ chữ, chặn nháp và dùng lỗi tại ô theo S07-4/5; dòng khác vẫn lưu riêng. Không đổi vị trí khi bán kính chờ ghi; khi nháp bị chặn vẫn chọn lại được. Khóa nhập bán kính khi đang lấy/đổi vị trí đến ACK. Chỉ cho «Giữ bán kính» khi ACK đúng lượt chọn khớp cặp mới nhất. «Bỏ thay đổi» dùng ngay, không hồi nháp khi phản hồi muộn. | S07-4/5 và bốn đối chứng trong phiếu PR-03–08 (TL, `3dbfb8ec`). Giữ chữ đã chốt, quyền, các kiểm cũ và hợp đồng API; không sửa test trong lô tài liệu. | **CHẤP NHẬN** |

**P-11-323, hiển thị theo pha:** PO duyệt sau đối chiếu ảnh `03-coordinate-acked-keep-or-discard`. «Chọn vị trí trước khi lưu bán kính.» chỉ hiện khi cần chọn. Khi đang lấy/đổi vị trí, chỉ dùng lý do khóa đã chốt; sau ACK đúng, chỉ còn «Giữ bán kính» và «Bỏ thay đổi», không lỗi vị trí, chưa báo «Đã lưu» cho bán kính. Hai nút cạnh nhau nếu đủ chỗ ở 390 px. Không thêm chữ.

**P-11-323, sau khi bỏ nháp:** `class-join.spec.ts` ở `ccec2b03` còn đòi ô khóa sau khi người dùng đã bỏ nháp và ACK `200` muộn đã về. Chỉ đổi kỳ vọng trạng thái sạch: cặp hiện hành hợp lệ, không nháp, không chờ hay lỗi cần xử lý thì nhập mới theo cặp đó. GET không mở «Giữ bán kính»; không hồi hay gửi nháp cũ. Kiểm cả nhánh không có nháp từ đầu, ACK vị trí đã về rồi GET đổi cặp. Giữ chữ, các nhánh đang chờ/lỗi, API và quyền.

## P-11-322 — ACK của giao dịch lưu cài đặt lớp

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-322 | `PutSettings` đọc lại `Detail` qua pool sau commit. Người khác có thể ghi xen, khiến ACK chứa phiên bản của giao dịch khác. `409` cũng đọc qua pool dù đã giữ khoá lớp. | PR backend riêng: dùng lại đường dựng `Detail` của `Get` với queries của chính tx. Dựng toàn bộ phản hồi trước commit, chỉ trả `200` sau commit thành công. `409` dựng `current` và phiên bản trong tx đang giữ khoá. Không ghép version cũ vào body mới. FE chỉ dùng version thật từ ACK của chính tx theo P-11-319; không đoán `+N` theo số nhóm, không nâng base theo ghi ngoài, không tự retry `409`. | Dev2 báo kế hoạch trước khi sửa, TL rà. Merge và áp backend trước UI PR-07. QC phụ trách barrier và chạy các ca trong phiếu PR-03–08; QC 2 chỉ góp tiêu chí đối chiếu và tiếp tục 0a. Đặt barrier ngay sau DB `COMMIT`, trước khi đường cũ đọc `Detail`; giữ HTTP sau khi đã lấy body không đủ. Không đổi schema, API hay quyền. | **CHẤP NHẬN** |

## PR-10a — Cuộn bảng kết quả thi 1.000 dòng

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-321 | `exam.spec.ts:1696` tại `a00d3cdb` tìm khung cha có `overflowY` rồi gán `scrollTop`, trái đường cuộn trang của S10-9. | Cuộn `window` tới cuối. Giữ nguyên tiêu đề, fixture 1.000 dòng, «Sinh viên 0000» hiện, < 120 dòng DOM ban đầu, «Sinh viên 0999» hiện sau cuộn. Thêm trần K6: ≤ 60 dòng dữ liệu trong DOM sau cuộn, không tính tiêu đề bảng. Không đổi ca `:1512`. | PR-10a, SRS §7.5 và `KIEM-PR09-12-14.md`. Không đổi test trong lô tài liệu. | **CHẤP NHẬN** |

## P-11-324 — PR-10a: neo dùng chung của Sinh viên và Bài thi

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-324 | `a11y.spec.ts:179,193` ở `b25ad3d8` kiểm kết quả thi 1.000 dòng nhưng §7.5 còn xếp PR-03. CRM-360 còn gộp cột. Đổi `kind` Staff có thể kéo theo đổi nhóm/Panel ngoài phạm vi. | Chuyển neo axe sang 10a: chỉ `virtual-page` + cuộn `window`; giữ < 120, axe `critical`/`serious`, ArrowDown/End và `aria-activedescendant` trong/ngoài. Đồng bộ bốn cột CRM theo S10-1, chỉ bỏ Bài đăng ở bảng; giữ bảng `mobile="scroll"`, ngang `data-scroll-x` khi cần, dọc cùng trang và lối Enter/Back. Bài thi giữ nhóm, số Panel và rỗng cả hai vai; chỉ Staff đổi `kind`, hàng và ngày theo S10-8, SV giữ `read`. | SRS UI §6.8/7.5, CRM-360 US AC8/SRS, phiếu PR-09–12/14. Không đổi Sổ điểm, quyền, API, test hay helper trong lô tài liệu. | **CHẤP NHẬN** |

## P-11-326 — PR-11: neo danh sách sinh viên, /me và thiết bị

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-326 | AC nền và test còn ghim CTA từng hàng ở Bài tập/Bài thi, nút «Xem» trong Thư viện, dấu chấm và suy số mặc định ở `/me`, bốn phiên gần nhất ở Bảo mật. | Bài tập: mỗi hàng đúng đích, một CTA toàn trang nếu có bài hợp lệ, không thì 0. Bài thi: giữ đích/nhóm/quyền, nút chính theo S11-6. Thư viện: canh mép `›` giữa hàng có/không menu, giữ bộ lọc và quyền. `/me`: bỏ dấu chấm; `weeks=[]` và 0 mặc định thì ẩn, có mẫu 0 không phải thiếu mẫu, số dương thật vẫn hiện; giữ gập ở 375 (US-UX91-20 AC8). Thiết bị này luôn đứng đầu, giữ IP che, số xác nhận và thu hồi phiên ẩn. | §7.5, phiếu PR-09–12/14 và AC nền liên quan. QC2 chỉ sửa phần đếm ở `qc-real-assignments`, giữ so DB. Không đổi API, quyền, thu hồi phiên hay `/take`. | **CHẤP NHẬN** |

## PR-10a — Neo cột Sinh viên và điểm đo kết quả thi

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-320 | `students.spec.ts:45–46` ghim cặp số gộp, `:52` cấm mọi cột chứa chữ «Điểm»; S10-1 tách bốn cột và có «Điểm cộng». Neo đo kết quả thi P-11-248 đã dời đến `exam.spec.ts:1512`. | Kiểm từng ô cùng hàng theo cột: Phát biểu `2`, Điểm cộng `+0,50`, Phút học `45`, Câu hỏi `3`. Cấm tiêu đề đúng «Điểm», đòi đúng một «Điểm cộng». Giữ quyền, Back, lọc/tìm, con trỏ; thêm kiểm `0`, `—` khi không đo, `title` theo S10-1 và canh phải. Ca kết quả thi chỉ đổi điểm đo sang `virtual-page`; giữ tiêu đề, 390 px không cuộn ngang và mở đúng chi tiết. | §7.5 và `KIEM-PR09-12-14.md`; không đổi API hoặc test trong lô tài liệu. | **CHẤP NHẬN** |

## P-11-325 — PR-09: Hôm nay rỗng và ô nhập mã

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-325 | Hôm nay Staff/Admin có hai cách ghi tiêu đề 0 việc. Đặc tả nền của Hôm nay SV còn yêu cầu nút mở màn nhập mã, khác ô nhập tại chỗ đang dùng. | Sau GET thành công, 0 việc: «Không có việc cần xử lý hôm nay» không dấu chấm, không khung việc rỗng. Giữ «Sắp tới» và «Lớp cần chú ý» nếu GV/TA có dữ liệu; ADMIN chỉ tiêu đề. Giữ ca lỗi → «Thử lại» đúng một GET. SV giữ ô nhập tại chỗ, C-1, xác minh email trước khi cần, một nút chính tối đa, preview/URL; không thêm lối nhập thứ hai. | S09-11/12/14, §7.5, US-UIR-09 AC2, FEAT-course-foundation, FEAT-ui-panels và phiếu. Không đổi API, quyền, test trong lô docs. | **CHẤP NHẬN** |

## PR-10b/10c — Neo ca QC Tài liệu và Hộp thư

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-327 | TC-UX18 trong `qc-uiux91-w5b-real.spec.ts` và `qc-uiux91-w5e-real.spec.ts` còn dùng công tắc hoặc hàng theo vị trí. | Định vị theo ID, thao tác «⋯» đúng tài liệu. Lỗi ghi phải hoàn nguyên; bấm «Thử lại» và kiểm kết quả. Sau 5 lần đổi thành công, trạng thái đảo vẫn đúng sau tải lại; khôi phục ban đầu. Giữ lớp gốc, lớp nhận và SV. | PR-10b, §7.5 và phiếu. QC (`t1h`) sửa ca; dev không sửa `qc-*`. Không cấp quyền chạy web thật. | **CHẤP NHẬN** |
| P-11-328 | TC-UX05 trong `qc-uiux91-w2-real.spec.ts` còn ghim câu/nút cũ; ca 375 đo nút sắp bỏ. | Sau GET 200 rỗng, kiểm tiêu đề «Chưa có câu hỏi cần xử lý», không câu/nút cũ. Ở 375 px, giữ không tràn và đo vùng bấm của bộ lọc «Tất cả» ≥ 44 px. Giữ ca lỗi/«Thử lại» và phân biệt với lúc đang tải. | PR-10c, §7.5 và phiếu. QC (`t1h`) sửa ca; dev không sửa `qc-*`. Không cấp quyền chạy web thật. | **CHẤP NHẬN** |

## P-11-329 — PR-10b: neo polling Tài liệu và ranh menu dùng chung

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-329 | `documents.spec.ts:34` (DEF-R6-U11) còn ghim chữ «Sẵn sàng», trái S10-16. | Chỉ thay neo sau `runFor(6000)`: kiểm đã nhận `READY` cho đúng ID; hàng còn, ô Trạng thái tồn tại và rỗng, không còn «Đang xử lý». Giữ tên ca, các mốc 5/35 s, hàng mới và polling. Cho phép `MenuList` hỗ trợ một tầng menu con và `PageHeader` giữ nút «⋯» mở ICS ở 375 px cho Lịch; mặc định caller khác không đổi. | §6.8, §7.5, phiếu PR-10b. Giữ kiểm phím, lý do khóa, không PATCH khi khóa và hồi quy caller khác. Dev không sửa `qc-*`. | **CHẤP NHẬN** 14/12/2026 |

## P-11-330 — Điều kiện tải trước khi sửa/xem bài tập

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-330 | TL xác nhận `AssignmentDrawer` còn mở xác nhận xoá với dữ liệu trống khi chờ hoặc GET `500`; sau lỗi, cache có thể vẫn cho Lưu/Công bố. | Sửa/xem chỉ dựng nội dung và hành động khi GET thành công đúng lớp và bài. Chờ dùng `Skeleton`; lỗi dù có cache dùng `ApiErrorNotice`, «Thử lại» chỉ GET, giữ «Đóng». Không footer, gợi ý hay ghi mù; đóng xác nhận đang mở và không tự mở lại. Giữ chữ/nháp và version gốc, xử lý xung đột khi bản mới; khóa trạng thái theo lớp và bài. Không đổi tạo mới. | PR vá riêng thuộc F-17/F-104, chặn áp FE; không gộp #153. Dev `t1f` sau 09, trong lúc chờ 13, trước 11. QC2 kiểm độc lập GV/TA ở 390/1440 bằng fixture giả cục bộ; không thao tác web. | **CHẤP NHẬN** |

**Bổ sung P-11-330 — ACK đến muộn (PM chấp nhận, TL đồng ý).** Tạo không phụ thuộc GET chi tiết. Khoá chỉnh sửa khi POST Tạo đang gửi hoặc đang chờ gửi; lỗi đã kết thúc thì mở lại và giữ nguyên chữ. `201` chuyển tới đúng một bài vừa tạo, không POST trùng. Khi sửa, ACK của lần lưu A không được xoá chữ B gõ sau đó, tự đóng ngăn hay tự nâng version gốc của B. Biểu mẫu phẳng phải đọc được nháp cũ. Giữ nguyên các ca đã chốt.

## Neo kiểm đã chốt trước PR-13 và PR-15

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-331 | `panels.spec.ts:271,279–281` còn buộc hội thoại và Composer nằm trong `Panel`, trái S13-1. | Đổi tên ca cho đúng. Chỉ ở `/chat`, kiểm `chat-thread` và Composer hiện, cả hai ngoài `Panel`, và `main` có đúng 0 `Panel`. | PR-13, S13-1, §7.5, phiếu PR-13. Giữ nguyên kiểm của năm màn còn lại và helper dùng chung. | **CHẤP NHẬN** |
| P-11-332 | `qc-landing-real.spec.ts` và `qc-uiux91-w6-real.spec.ts` còn ghim chữ, số, bố cục và nguồn ảnh cũ; thử lỗi ảnh có thể chặn nhầm tệp. | QC `t1h` chỉ sửa hai tệp theo S15. Dùng ngưỡng nguyên văn của AC13 hiện hành, không giữ trần 90 KB/ảnh đã bỏ ở AC6. Kiểm `currentSrc` ở nhiều bề rộng/DPR; chặn đúng nguồn trình duyệt chọn và xác nhận đã chặn. Giữ giảm chuyển động, không JS, quyền, video và bố cục khi lỗi. | PR-15, S15, §7.5, phiếu PR-15. Dev không sửa `qc-*`; quyết định này không cấp quyền chạy web thật. | **CHẤP NHẬN** |

## P-11-333 — Bổ sung neo CI PR-09 (#155)

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-333 | CI `49332107689`: `panels.spec.ts:764` đòi Panel khi Hôm nay ADMIN rỗng; `qc-uiux91-w3.spec.ts:347` còn tìm «Mở». | Chỉ ADMIN tại `/` sau GET 200 rỗng và hiện đúng heading «Không có việc cần xử lý hôm nay» mới có 0 Panel việc. Thêm đối chứng có việc: ≥ 1 Panel. Giữ mọi phép đo khác. Với Red Thread, giữ A1 `AI_PENDING`, tìm đúng một liên kết «Xem» trong hàng A1, có `href` `/inbox?x=a1`; bấm và kiểm đúng đích. `reduce=false`: Red Thread phải xuất hiện và < 300 ms; `reduce=true`: giữ ≤ 1 ms. | §7.5, phiếu PR-09. QC sửa `qc-*`. `qc-uiux91-w3.spec.ts:177` là lỗi sản phẩm, không đổi neo ≤ 320 px. P-11-314 giữ nguyên. | **CHẤP NHẬN** |

## P-11-334 — PR-10b: giữ ca menu một hàng P-11-233

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-334 | `table-menu.spec.ts:7,30` còn đòi hai mục ở Tài liệu sau S10-16. | Chỉ đổi mảng kỳ vọng của `/documents`, vai GV, fixture `READY` `true/true`: đúng thứ tự «Đổi loại», «Ngừng dùng cho Trợ lý AI», «Ẩn với sinh viên», «Lập chỉ mục lại», «Xoá». Giữ so khớp chính xác, các ca ADMIN, Home/End, resize, Esc, focus, scroll và xác nhận Xoá. | PR-10b, S10-16, §7.5 và phiếu 10b. Không đổi fixture hay hành vi P-11-233. | **CHẤP NHẬN** |

## P-11-335 — PR-09: ổn định fixture Quan sát AI của ADMIN

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-335 | `panels.spec.ts:764` (#155 `33f079d4`) đo ADMIN `/observability` sau một khoảng chờ cố định, nhưng `adminSetup` chưa giả ba GET nuôi các khối chính. | Chỉ ở nhánh `/observability` của ca này, giả GET 200 đúng hợp đồng cho ba đích `/api/v1/admin/observability/{summary,decision,requests}`. Cho dữ liệu tổng hợp khác 0, một cổng có lời gọi, một yêu cầu và `next_cursor: null`. Chờ nội dung fixture của cả ba khối hiện trước khi đo, không dựa vào thời gian ngủ. Giữ ≥ 1 Panel ở trạng thái có dữ liệu. | §7.5, phiếu PR-09. Giữ fixture thư lỗi đang có, không nới `regionFault`, không áp ngoại lệ Hôm nay rỗng cho `/observability`; giữ mọi phép đo và route khác. | **CHẤP NHẬN** |

## P-11-336 — PR-10c: neo QC ghim câu hỏi

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-336 | `qc-real-insights.spec.ts:32,61–62,203–204,218–219` còn ghim tên nút/nhóm «Tạo thread ghim» ngoài §7.5. | Chỉ QC đổi bộ dò dương sang đúng tên «Ghim câu hỏi cho lớp» theo S10-21. Khi cấm hoặc ẩn thao tác, bộ dò phải bắt cả tên cũ lẫn tên mới; bổ sung đối chứng ở ca quyền INS-3, không bỏ kiểm menu hay nút tạo báo cáo. INS-2 kiểm thành công bằng bản ghi đã ghim, không ghim chữ báo thành công; không đổi kiểm này. | Bổ sung P-11-261, §7.5 và phiếu PR-10c. Giữ POST, `202`, khoá chống ghi lặp, nháp, quyền, tải báo cáo và dữ liệu. Dev không sửa `qc-*`; không cấp quyền chạy web thật. | **CHẤP NHẬN** |

## P-11-337 — PR-13: đo khung Chat trong hai ca 16 route

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-337 | #161 CI `49337066796`, `panels.spec.ts:248,425` trên `8312b59e`: ca desktop bắt có `Panel`, ca lề điện thoại chờ và đo `Panel`, trái S13-1 ở `/chat`. | Chỉ nhánh `/chat`: ở 1440/1024 và 375/390, chờ vùng hội thoại đã tải và ô soạn thật đều hiện; `main` có đúng 0 `Panel`, không dùng lỗi vùng để qua ca. Tại 375/390, đo hai mép khung `Split` phẳng chứa ngăn hội thoại, không đo hộp ô soạn cố định hay đệm trong. Giữ lề 16 px và sai số hiện hành. | Bổ sung P-11-331, §7.5 và phiếu PR-13. Giữ `AUDIT` ở 375/390, `TOUCH` ở 375 và mọi phép đo đang có trên đủ 16 route. Không bỏ route, không đổi helper chung. | **CHẤP NHẬN** |

## P-11-338 — PR-10c: nhận lại phiếu và đổi lớp trong Hộp thư

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-338 | `escalation.spec.ts:676` dừng ở `409` người khác đã nhận; ca danh sách nhiều lớp ở :259 chưa kiểm liên kết đang mở khi đổi lớp. | Sau `409`, đóng xác nhận cũ, giữ đúng phiếu. GET `v2` vẫn `CLAIMED` bởi đúng người thắng: giữ cả tên và giờ nhận. Khi người đó bấm «Bỏ nhận» và GET báo `OPEN` với version mới, hiện lại «Nhận»; không tự POST. Bấm «Nhận» gửi đúng một POST cho phiếu đó với version mới. Đổi từ lớp A đang mở `?ticket=a` sang lớp B không có `a`: bỏ `ticket=a` khỏi URL và trạng thái chọn, không GET chi tiết `a` dưới B, giữ lối về danh sách B. | S10-24 / §7.5, phiếu PR-10c. Ca `409` → `OPEN` version mới chặn PR-10c nếu chưa đạt. Giữ quyền, nháp, lỗi/thử lại và hợp đồng API. | **CHẤP NHẬN** |

## P-11-339 — PR-11: neo danh sách Bài tập sinh viên

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-339 | `assignments-list.spec.ts:21–31` vẫn đòi «Nộp bài», «Nộp lại», «Xem» trên từng hàng. | Giữ nhóm, thứ tự, trạng thái, số hàng, đích và responsive. Mỗi hàng một liên kết tên bài, đúng ID và lớp; đúng một CTA «Nộp bài» toàn trang khi còn bài hợp lệ theo S11-1, 0 nếu hết. Đồng hạn chọn hàng đứng trước. Dùng đồng hồ giả trước/đúng/sau hạn; qua hạn hoặc khi tab hoạt động lại, chuyển CTA sang bài hợp lệ tiếp theo hoặc bỏ CTA, không GET lặp danh sách. | Bổ sung P-11-326 và neo §7.5 đã có theo P-11-204; phiếu PR-11. Giữ L28, quyền, chi tiết và luật nộp muộn. Dev không sửa `qc-*`. | **CHẤP NHẬN** |

## P-11-340 — PR-11: neo Tiêu chí chấm và thông tin bài tập

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-340 | `assignment-lifecycle.spec.ts:276–277` bắt `dt`/`dd` đầu toàn `main`; S11-3 đặt danh sách thông tin trước Tiêu chí chấm. | Chỉ khoanh `dt`/`dd` đầu trong «Tiêu chí chấm»; giữ nguyên «Phát hiện dấu hiệu» / «6 điểm» và mọi kiểm khác. Ca riêng xác nhận danh sách ngay sau H1, đúng thứ tự Hạn → Điểm tối đa → Số lần nộp và đúng giá trị theo fixture. | PR-11 do dev triển khai; S11-3, §7.5, phiếu PR-11. Không sửa hợp đồng. | **CHẤP NHẬN** |

## P-11-341 — PR-15: neo landing, đăng nhập và đo riêng AC13

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-341 | Ngoài P-11-332 còn neo chân trang/H2, ảnh QC theo chữ cũ, nút Hiện/Ẩn chưa có trong thứ tự Tab, chưa đo viền ở điểm gãy, ca quên mật khẩu dùng lại chữ từ fixture và LHCI chung không đủ AC13. | (1) Đổi chữ theo §6.13, giữ thứ tự chín mục và một ảnh cả khối `#so-do`. (2) QC chụp theo ID mục thật, bổ sung neo chân trang. (3) Giữ Hiện/Ẩn trong thứ tự Tab thật khi nút «Đăng nhập» khả dụng; không sửa thành phần dùng chung. (4) Giữ một Panel DOM; đo không viền/không bóng tại 719 px và viền 1 px/không bóng tại 720 px. (5) Kiểm lời báo UI quên mật khẩu độc lập body giả `202`, giữ `429`/đếm lùi. (6) Đo AC13 riêng cho landing ẩn danh trên đúng bản PR. | S15-1/2/9, §7.5 và phiếu PR-15. Không đổi luồng/API, #31, video hay ngưỡng đo. Chỉ QC `t1h` sửa `qc-*`. Chưa mở K7. | **CHẤP NHẬN** |

## P-11-342 — PR-11: phân trang và nút nộp bài của sinh viên

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-342 | #171 chỉ hiện 50 bài đầu, không dùng cursor kế; API sắp theo ngày tạo, không thể suy hạn gần nhất của cả lớp. Lớp lưu trữ vẫn có thể hiện CTA. | S11-1 xét toàn tập hàng đã tải đúng lớp, không chỉ vùng nhìn hay cả lớp chưa tải. Giữ `limit=50`, «Tải thêm» đúng cursor; lỗi trang kế giữ hàng/CTA đã có, «Thử lại» đúng cursor lỗi. `ARCHIVED` không CTA, giữ liên kết và quyền đọc. QC2 chỉ sửa ASG-1: SV ghi danh `ACTIVE` ở lớp `ACTIVE` mở hết trang rồi so số hàng với số bài đã công bố đúng lớp trong DB. | PR-11, S11-1, §7.5, FEAT-assignments AC11 và phiếu. Không đổi API, quyền hay lối nộp muộn. | **CHẤP NHẬN** |

## P-11-343 — Vá nền: «Thử lại» khi mở lượt thi trắc nghiệm

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-343 | Dòng 1 F-17/F-104: QC2 trên `ce30cf35` ở 390/1440 trượt sau GET `attempts/mine` trả `503`. «Thử lại» chuyển về khung xương nhưng không đọc lại lượt. #176 `56e45cda` còn dừng dò quá sớm khi GET thử lại trả `403/404`. | Khi không có yêu cầu đang chạy, bấm «Thử lại» gửi đúng một GET thủ công tới cặp lớp và bài vừa lỗi. Chỉ khi GET đó trả `403/404` mới dò tiếp các lớp còn lại theo thứ tự và quyền hiện hành, không gọi lại lớp đã dò. Chỉ báo «Không tìm thấy bài thi» khi đã dò hết theo luật cũ. Nếu GET trả `503`, hiện lại lỗi; nếu `200`, mở đúng trạng thái và không dò tiếp. Không tự tạo hoặc nộp lượt. Đã nộp vào `Done`, `TIMEOUT` hiện «Hết giờ…»; đang làm giữ ID, hạn và người ghi ở tab khác. Giữ `useWriter`: chỉ tự `takeover` khi tải lại nếu người ghi cũ là chính tab đó và không có tab sống trả lời. Không đổi quyền, cache, lượt hay phiên. | PR vá FE riêng, **chặn áp FE**, không gộp #171. Dòng 1 §6.14 và FEAT-weekly-exam §4.3.5/§7.1. Giữ ca 390/1440: `503` → `503` → `200`, đúng một GET mỗi lần bấm, đang chờ không gửi đúp; kiểm đã nộp và đang làm có tab khác giữ quyền ghi. Dev thêm ca lớp A trả `503` rồi `403/404`, lớp B còn trong thứ tự và có bài. QC2 kiểm độc lập nhánh A `503` → `404`: mỗi lớp được dò đúng thứ tự, không lặp lớp đã dò, mở bài ở B. Không sửa test cũ hoặc API. | **CHẤP NHẬN** |

## P-11-344 — RL5: HTTP 404 cho tài nguyên Next còn thiếu

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-344 | Đối chứng RL5 cần phân biệt chunk thiếu với trang HTML. Hai upstream thử từng trả `200 text/html` cho đường dẫn thiếu. Đây không phải tiêu chí U03-02. | Thêm đúng `frontend/src/app/%5Fnext/static/[...missing]/route.ts` để Next trả `404` với thân rỗng và `Cache-Control: no-store` với `GET` và `HEAD` tới mọi tài nguyên thiếu dưới `/_next/static/`: chunk JS, CSS, font, manifest và tệp trực tiếp. Không can thiệp HIT: tài nguyên có sẵn vẫn do Next phục vụ đúng byte, MIME và cache. Không ảnh hưởng route khác. Không đổi proxy, FE nền web hay tiêu chí kiểm. | Dev làm sau P-11-343: PR riêng từ `main`; ghép cùng patch trên D3+ từ `d60e1f72`. QC kiểm độc lập cả hai bản; Tech Lead rà. D3+ là ứng viên lùi mới, chưa áp. R1c `d39145b7` chỉ chứng minh rig D3, không thay lượt kiểm gói cuối. Dev2 giữ cách ghép này cho đợt đóng gói sau. Không push hoặc áp theo quyết định này. | **CHẤP NHẬN** |

## P-11-345 — Bảo toàn nháp điểm danh khi đổi FE

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-345 | Fixture `5da4f50a → eabe6026`, hai tab cùng khóa: nháp ở tab đích không khôi phục sau khi mở lại ở 2/2 ca `ACK`/`DISCARD`; đối chứng `KEEP_OPEN` khôi phục 1/1. Không có kiểm kê toàn bộ tab; không có bằng chứng lỗi đã xảy ra trên web thật. | Cả đích và lùi dùng nháp điểm danh v2 theo cùng quy tắc bên dưới. Bản cũ chỉ là nguồn đối soát, không nhập hoặc phát lại tự động. | AC13/FR-20, bảng khóa đóng §5.3 của SRS FEAT-ui-foundation, neo kiểm ở SRS giao diện §7.5. PR vá riêng, áp cùng bản vá cho đích và lùi; không đổi API, Q9 hoặc nâng quyền. | **CHẤP NHẬN** (PM/TL). **CHẶN ÁP FE** cho đến khi kiểm đúng cặp bản đã vá. |

1. **Khóa theo buổi.** Dùng `ep:draft:<uid>:attendance:v2:<course>:<session>`. Phải giữ được đúng một Web Lock theo khóa trước khi dựng hàng đợi ghi. Tab không có khóa, kể cả trình duyệt không hỗ trợ Web Locks, chỉ đọc buổi đó: không ghi qua ô điểm danh, vòng, đếm đầu người, đánh vắng, phím tắt, «Hoàn tác» hay hành động ngoài hàng đợi. Không giành cưỡng bức; chuyển sang buổi khác vẫn theo khóa của buổi mới. Không hứa khóa được tab `5da4f50a` hoặc thiết bị khác.
2. **Quyền ghi không đi theo dữ liệu đang chờ.** Kiểm chủ khóa và thế hệ khi ghi, xóa, gửi hoặc nhận callback. Đổi người, xác nhận đăng xuất hoặc `pagehide` thu hồi quyền ghi cũ. Khi lấy lại khóa, kể cả trở về từ Back/bfcache, đọc GET mới trước khi cho sửa hay gửi; giữ đối chiếu phiên bản gốc và nhánh `409` hiện có. Không suy ACK từ GET, kể cả khi giá trị trùng; không tự nâng phiên bản gốc.
3. **Chỉ đối soát nháp cũ bằng tay, kể cả lần đầu.** Chỉ tiếp nhận snapshot để đối soát sau khi giữ khóa. Luồng tiếp nhận không sửa/xóa khóa legacy; nếu lưu bản đối soát thì phải ghi và đọc lại đúng bản trong kho bền trước khi báo đã giữ. Không tự đưa snapshot vào hàng đợi, dù v2 chưa tồn tại hay mất dấu. Nếu đã có v2 hoặc legacy đổi muộn, báo cần đối soát, không ghi đè hoặc hồi nháp đã ACK/bỏ. Giữ nguyên tuổi nháp, phiên bản gốc và `client_event_id`; không kéo TTL, không giữ sổ dấu vô hạn. Không POST dò `SPEAK`, không tự tạo lại lượt phát biểu hoặc chốt. Ý định chốt chỉ ở RAM của `5da4f50a` không phải dữ liệu để nhập.
4. **Giữ tự đồng bộ của v2.** Ý định v2 đã lưu bền tự gửi lại theo AC13 và RL2/RL3 khi đủ điều kiện giữ khóa và đồng bộ. Giữ đúng khóa, ID sự kiện và phiên bản gốc; không sinh UUID thay thế hay tự nâng phiên bản sau mất ACK. RL2 đối chiếu đúng một sự kiện bền; RL3 đối chiếu đúng một lần chốt bền, không lấy số request HTTP làm số lần ghi. Không dùng đối soát legacy để thay hoặc tắt tự đồng bộ v2.
5. **Tách ACK/bỏ thay đổi khỏi đăng xuất.** ACK hay bỏ chỉ tác động phần v2 tương ứng; không sửa/xóa legacy và không làm sống lại nháp. Xác nhận đăng xuất mới dọn mọi nháp điểm danh legacy lẫn v2 của đúng người, kể cả offline, và chặn callback cũ ghi lại; chọn «Ở lại» giữ nguyên. Giữ chính sách 30 ngày theo `savedAt`, reload/xoay phiên cùng SID không xóa nháp và không đổi quy tắc thế hệ của P-11-312/317.
6. **Kiểm bản vá theo cặp.** Tách fixture tạo khóa legacy khỏi `QKEY` dùng cho v2. Đối chứng cùng và khác buổi với `ACK`/`DISCARD` muộn, giữ `KEEP_OPEN`; kiểm tải lại trên đích và lùi, tab chỉ đọc, lấy lại quyền qua GET, logout offline và callback cũ, nháp hết hạn/mất dấu và đối soát legacy. Giữ các kiểm `409`, đúng người/lớp/buổi, không ghi đôi và không mất phần chờ chưa xử lý. [Lượt accept `49363322672`](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49363322672) của cặp `eabe6026`/`95c11245` đạt quy trình nhận gói, không phải bằng chứng bản vá, kiểm ghép hay quyền áp.

**Ranh trước áp R3 theo P-11-349:** bỏ riêng bước kiểm chuyển bản với tab đang chạy `5da4f50a`; không đánh dấu phép kiểm đó đạt. Giữ bản vá trên cả đích và lùi, kiểm độc lập đúng cặp, RL2/RL3 và mọi ca kiểm nháp, quyền ghi và đối soát legacy ở trên và trong SRS §7.5.

**Bổ sung neo P-11-345 — tải lại ô tự lưu (`attendance.spec.ts:548–570` trên `eabe6026`).** Hai nhánh đang dùng chung kỳ vọng gửi lại. Tách ca legacy không `version` để chỉ đối soát, giữ khóa cũ nguyên, không nhập v2, 0 PUT. Giữ ca nháp v2 `version: 1` đối chiếu GET `version: 2`: giữ version gốc, 0 PUT trước khi người dùng chọn «Giữ của tôi»; chỉ lựa chọn đó mới cho gửi với version 2 theo AC3. Không đổi ca mất ACK có hai PUT (PUT gửi lại giữ version 1), ca có ACK thật hoặc `abort("internetdisconnected")`. GET không phải ACK.

**Bổ sung neo P-11-345 — GET v3 trùng nháp, PUT nhận 409 cũ (PO/TL chấp nhận).** Chỉ hai nhánh `attendance-window.spec.ts:401/455,472/514` ở SRS §7.5: GET trùng không xác nhận đã lưu; giữ nháp và dừng ở một PUT cho đến khi chọn «Lấy của» người đánh dấu v3, không gửi khi chọn, áp cùng bản vá trên đích và lùi.

## P-11-346 — Neo kiểm H1 trên màn chiếu điểm danh

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-346 | `attendance-display.spec.ts:39` trượt 6/6 trên `95c11245` trước vá khi H1 đã mount; `toBeHidden()` lại có thể đạt khi H1 chưa xuất hiện. | Kiểm sau khi QR hiện: đúng một H1 tên chính xác «Màn chiếu điểm danh» còn trong cây trợ năng và ẩn thị giác theo phép đo computed ở SRS §7.5. | Chỉ neo test trên cả hai nền P-11-345; giữ kiểm QR, mã đổi, thời gian, số request, «Đóng điểm danh» và số cuối. Không đổi mục tiêu sản phẩm, không gộp ảnh sổ. | **CHẤP NHẬN** (PM) |

## PR-15: rà mã sớm trên Draft

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-347 | Cột «Bắt đầu được khi» ở plan §3 chặn PR-15 theo K7; chờ áp an toàn mới rà mã sẽ phát hiện lỗi tích hợp đăng nhập và trang giới thiệu muộn. | Sau khi PR-04…13 đã merge vào `main`, cho rà phần mã/test độc lập của PR-15 và CI `pull_request` trên nhánh Draft. Giữ Draft: không Ready for review, auto-merge, merge hay áp; không chụp, thay ảnh, cập nhật ảnh mốc hoặc đổi cặp gói đích/lùi. Không tính CI Draft là đạt K7, S15-7, AC13 hay G1–G8 cuối sprint. | Plan §1 K7, §3 cột «Bắt đầu được khi», §5 đợt E; Q-UI-11, SRS §6.13 và U15-01. Giữ điều kiện K7 gốc trước phần ảnh, không đổi nguồn hoặc thời điểm chụp. PM duyệt ảnh trước/sau theo ủy quyền trong `BAN-GIAO-PM.md`, lưu cho chủ dự án xem lại. Kiểm lại trên SHA cuối và giữ mọi cổng merge. | **CHẤP NHẬN** (PM, sau rà với Tech Lead) |

## P-11-348 — G2: tương phản ngay khi mở lớp phủ

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-348 | Khi menu Lớp học ADMIN đang mở, QC thấy tương phản thấp nhất 2,44:1 trên `92b73b0c`. Mẫu Dialog trước đó đo 4,46:1 ở 390 px. Cả hai dưới 4,5:1; quét sau khi chuyển động kết thúc không thay kết quả lúc mở. Drawer thường cũng làm mờ cả mặt chứa chữ khi trượt vào. | Menu/popover, Dialog và Drawer thường: mặt chứa chữ và điều khiển giữ `opacity: 1` ngay từ khung hình đầu. Không làm mờ gián tiếp qua lớp cha. Menu/popover bắt đầu tại `translateY(-4px)`, giữ gốc ở nút mở và thời lượng hiện hành (≤ 160 ms). Dialog giữ dịch dọc 6 px; Drawer thường giữ trượt ngang 24 px. Giữ gốc và thời lượng hiện hành của Dialog/Drawer (≤ 200 ms). Sheet dưới 720 px vẫn không có animation. Giữ `reduce`, cách đặt vị trí, tự lật menu, lớp nền, focus, bàn phím và token. | Đồng bộ [US-UX91-04 AC6](../../specs/FEAT-uiux-91/US.md#us-ux91-04-mọi-người-dùng-muốn-thao-tác-trong-ứng-dụng-có-phản-hồi-ngắn-gọn-không-làm-chậm-việc-lặp-lại) và [TC-UX04-11](../9.1/qc/tc-wave-1.md); giữ AC3/8/9. Drawer không có AC bắt buộc làm mờ: giữ [FEAT-ui-foundation US-PU-02 AC7](../../specs/FEAT-ui-foundation/US.md) và FR-14 về kích thước, bẫy/trả focus, Esc và khóa nền. Giữ mọi assertion trong mã và ngưỡng. QC đo G2 ở 1440/390 ngay khi mở và sau khi ổn định, đối chứng `reduce` riêng, rà tay các mục `incomplete`. Không gộp lỗi Back hay mở K7. | **CHẤP NHẬN** (PM và Tech Lead), gồm Drawer thường. |

**Gói R3 — chỉ vá bản đích.** Bản lùi khẩn cấp giữ `13163965` với P-11-344/345; không đưa P-11-348 vào bản lùi. Nếu phải lùi, ghi rủi ro tương phản khi mở Menu/popover, Dialog và Drawer; không ghi G2 đạt cho bản lùi. Kiểm lại G2 khi khôi phục bản đích.

Giữ tuple R3 với đúng SHA đích sau P-11-348 và bản lùi `13163965`. Giữ yêu cầu 18/18 trên **mỗi** gói FE và 30/30 trên đúng cặp R3; không chuyển kết quả R2 sang. P-11-349 chỉ bỏ bước kiểm tab cũ từ `5da4f50a`; không đánh dấu phép kiểm đạt. Giữ sao lưu, đường lùi, hậu kiểm, K7, AC13 và kiểm tay. Chưa cấp lượt áp, chụp hay mở K7.

## P-11-349 — Bỏ riêng bước kiểm tab cũ trước áp R3

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-349 | Fixture từng không khôi phục nháp khi đổi bản với hai tab cùng khóa. Chưa xác nhận có sự cố trên web hoặc đã kiểm kê hết tab. | Theo quyết định của chủ dự án, chỉ bỏ bước kiểm chuyển bản với tab cũ `5da4f50a` trước áp R3. Dừng chuẩn bị và kiểm cầu nối này, giữ nguyên phần việc dở. Không tính cầu nối đạt. Trước áp, mỗi người lưu nháp rồi đóng tab web của mình và báo riêng PO. Nếu chưa lưu được, giữ tab và báo PO; không ép tải lại, xóa RAM hay nháp. PO nhắc chủ dự án trước áp. | Nếu còn tab cũ, nháp chưa lưu có thể không khôi phục được sau đổi bản. Xác nhận cá nhân không chứng minh mọi tab đã đóng. Giữ 18/18 mỗi FE, 30/30 đúng cặp, sao lưu, đường lùi, hậu kiểm, K7, AC13 và kiểm tay. Không đổi gói, AC hay tiêu chí khác. Không cấp lượt chạy, áp hoặc chụp. | **CHẤP NHẬN** — PO chuyển quyết định của chủ dự án |

## P-11-350 — Nguồn ảnh mô phỏng cho cảnh thiếu sau áp

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-350 | Sau khi PR-04…13 lên web, dữ liệu mô phỏng có thể chưa đủ sáu cảnh để chụp bộ ảnh Landing. Cùng SHA không tự chứng minh cảnh thiếu khớp bản đã áp. | Chỉ cảnh thiếu mới được dùng bản production tách biệt, sau áp và hậu kiểm, theo các điều kiện bên dưới. PO mở riêng từng cảnh. Không cho chụp trước áp, không dùng nháp B, không thay ảnh mốc CI. | Làm rõ nguồn ảnh tại plan K7/§5, US-UIR-15 AC4 và SRS S15-7. Giữ U15-03, AC13, kiểm tay, CI và các điều kiện merge. | **CHẤP NHẬN** — PO và Tech Lead; từng cảnh vẫn cần lệnh riêng |

1. **Xác nhận cảnh thiếu sau áp.** Ghi mốc triển khai, hậu kiểm web và lý do cảnh chưa có dữ liệu mô phỏng phù hợp. Không tạo dữ liệu trên web để đủ cảnh. PO duyệt phần không thể so trực tiếp và bằng chứng thay thế **trước khi** cấp lượt chụp cảnh đó.
2. **Dùng đúng gói và luồng thật.** Phương án để dev2 đánh giá: dùng nguyên `app.tar` của FE đã áp và gateway #146 thật, với Postgres, Redis và blob riêng chỉ chứa dữ liệu tổng hợp. Ghi SHA, hash `app.tar` và `BUILD_ID` của gói đang phục vụ web; đối chiếu khớp với bản production tách biệt. Giữ cấu hình, cờ, vai/quyền và hợp đồng API liên quan. Tài khoản thử đăng nhập qua luồng thật; không thay xác thực bằng JWT giả. Dữ liệu giả đi qua luồng nghiệp vụ thật. Không dựng UI, sửa DOM, dùng ảnh mock hay ảnh cũ thay, hoặc gửi thao tác ghi lên web thật.
3. **Giữ biên nhận cho từng cảnh.** Ghi route, vai, trạng thái, SHA/hash/`BUILD_ID`, phiên bản API, cờ và quyền liên quan; kèm kết quả so bố cục, chữ và hành vi với web. Tách rõ phần so trực tiếp được với phần dùng bằng chứng thay thế đã duyệt. Lưu lệnh của PO, ảnh trước/sau, cỡ/DPR và checksum từng tệp. Nếu bất kỳ điều kiện nào trượt, web bị lùi hoặc đổi SHA, dừng dùng ảnh và đối chiếu lại trước khi tiếp tục.
4. **Không đổi cổng.** Vẫn đủ 6 cảnh và 14 tệp, kiểm `currentSrc` theo bề rộng/DPR, giữ nguyên video. PO duyệt trước/sau trên SHA cuối và lưu hồ sơ để chủ dự án xem lại. Giữ hậu kiểm web, K7, AC13, kiểm tay và CI. Proposal không cấp quyền chụp, áp hay merge.

## P-11-351 — RL5: phân biệt điều hướng Next tự nhiên khi đổi bản FE

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-351 | RL5 gốc giữ document trong lúc đổi upstream, rồi click Lịch và Back trong cùng tab. Fixture `6140591e` còn đòi cùng `performance.timeOrigin` sau click và Back. Next có thể tự tải document mới khi ID điều hướng không khớp. | Chỉ nhận điều hướng toàn trang (MPA) tự nhiên **sau cú click thật**, khi ID điều hướng từ chính phản hồi RSC điều hướng lệch với client. Giữ toàn bộ kiểm bên dưới. | Chỉ áp dụng cho README và assertion RL5 của fixture; bản này chỉ ghi quyết định. Không đổi AC sản phẩm, P-11-344, P-11-345, P-11-349 hay cặp R3. | **CHẤP NHẬN** — PO và Tech Lead, trong phạm vi bên dưới |

1. **Giữ nguyên tab tới click.** Từ lúc đổi upstream, cùng `Page` phải giữ document và token của nó, `performance.timeOrigin`, URL, nháp và chủ khóa. Không có điều hướng main-frame trước click. Click liên kết Lịch thật (`isTrusted`). Không gọi `goto` hay `reload`, chèn redirect hoặc dùng tab mới thay ca gốc.
2. **Đối chiếu đúng ID mà Next dùng.** Với Next 16.3.7, lấy ID client từ HTML đã hydrate, đúng pin `from`: `initial.b || deploymentId` của root Flight (`app-index.js:261`). Sau click, chỉ nhận GET `/calendar` có `RSC: 1` và router tree cũ. Loại request có `Next-Router-Prefetch` hoặc `Next-Router-Segment-Prefetch`. Dùng **chính phản hồi** đó: hoàn tất với `200 text/x-component`, không redirect; root Flight `0.f` hợp lệ, không báo lỗi hay trả URL thay cây. `x-nextjs-deployment-id ?? root.b` phải khớp pin `to` và khác `from`; nếu không có deployment ID thì đối chiếu `b` hai phía. Thiếu hoặc có nhiều bằng chứng không phân biệt được thì không đạt. Không grep ID rời, fetch lại hay ghi log payload thô.
3. **Chỉ nhận hành vi MPA khớp mã nguồn.** `fetch-server-response.js:143/175/180/235` có nhiều đường về MPA. Loại sai MIME/body, redirect kể cả meta, `requestfailed`, lỗi decode, thông báo fallback trong console, `pageerror` và lỗi chunk. Sau RSC, phải có đúng một GET document `/calendar` trả `200` từ đúng SHA `to`, trong cùng tab, kiểu `navigate`, không reload, trang trung gian hay màn trắng. UI Lịch phải hiện; JS lazy do trình duyệt thực tải phải khớp manifest, hash, MIME và chính sách cache. Giữ mọi kiểm `HIT`/`MISS`. Đây là bằng chứng hành vi khớp nhánh lệch ID, **không phải trace thực thi nhánh**. Nhánh SPA giữ nguyên các kiểm hiện có.
4. **Back giữ nháp bền và quyền ghi.** Ở Lịch, không còn chủ khóa của buổi 1. Gọi đúng một `goBack` trên cùng `Page` và context, về URL đủ lớp và buổi. SPA giữ document. Với MPA, chỉ nhận `pageshow.persisted` thật kèm token cũ, hoặc document lịch sử có kiểu `back_forward`; nhận diện bản theo pin, không ép HTTP hay buộc hai engine có cùng hành vi cache. Không dùng `goto` hoặc `reload`.
   - Theo vòng đời `useAttendanceWriter` (`pagehide` nhả khóa và hủy request, `pageshow` lấy lại khóa), sau Back phải có đúng một khóa. `clientId` có thể đổi. Phải có GET lưới mới trả `200` cho đúng buổi dưới khóa trước khi writer cho ghi; chữ còn hiện thoáng qua trong RAM không chứng minh đã khôi phục. So đủ `dirty`, khóa nháp và key/body của request đang chờ nếu đã có; giữ nguyên ý định và version.
   - Trước khi nhả chặn, tab giữ khóa có thể thử ghi và nhận `503`, nhưng DB phải có 0 lượt ghi thành công, chưa chốt. Tab đối chứng mới chỉ đọc và 0 request ghi. Sau khi nhả, cần ACK đúng ý định, DB đúng một hàng `ABSENT` phiên bản `1` của đúng GV, không chốt và hàng đợi sạch. Giữ kiểm lấy lại khóa ở buổi 2 và các đối chứng khác; không dùng tab mới thay bằng chứng Back.
5. **Không đổi kết quả hay cổng áp.** Lượt [49417489777](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49417489777) tại `6140591e` giữ nguyên **4 ĐẠT / 1 TRƯỢT / 25 CHƯA CHẠY**; chưa kết luận RL5 trượt do lệch ID. Vẫn cần 30/30 trên đúng cặp R3, đủ hai chiều và ba cấu hình trình duyệt. Không trộn ca tab cũ `5da4f50a`; không cấp lượt chạy, tag hay áp.

## Neo kiểm đã chốt trước PR-07, PR-09 và PR-10b

| # | Vấn đề | Đề xuất | Ảnh hưởng | Quyết định PM |
| --- | --- | --- | --- | --- |
| P-11-318 | `class-join.spec.ts:861` còn ghim «0,60» ở ca TA chỉ xem, sót khỏi P-11-253. | Chỉ đổi chữ kiểm thành «60 %» theo S07-10; giữ thanh trượt bị khóa và 0 PUT. Không đổi payload, hoàn nguyên hay kiểm `409`. | PR-07, SRS §7.5 và `KIEM-PR03-08.md`; không đổi tiêu chí quyền hoặc API. | **CHẤP NHẬN** 14/12/2026 |
| P-11-313 | PR-07 bỏ chữ «Bật/Tắt» cạnh công tắc và nút lưu cả biểu mẫu; test cũ còn ghim cả hai. U07-02 gộp sai `422` với `500` (P-11-305). | Chuyển đủ năm kiểm chữ sang trạng thái của đúng switch; giữ quyền, nhãn, payload, version và lỗi. Tách sao chép/tạo lại mã khỏi tự lưu. Lần bật gửi ngay PUT đầu với v2; mỗi PUT tiếp theo dùng version vừa nhận và mang đủ năm trường, cuối có đủ ba thay đổi và GET khớp. `422` giữ chữ và không tự gửi lại; `500` hoàn nguyên dòng lỗi. | §7.5: `class-join.spec.ts:715–748,751–808`; U07-02 chỉ sửa kỳ vọng trong tài liệu. Dev không sửa `qc-*`. | **CHẤP NHẬN** 14/12/2026 |
| P-11-314 | PR-09 đổi khung, trạng thái rỗng, C-1 và đích mở hàng. Các ca còn ghim hai Panel, chữ rỗng cũ, mã ví dụ cũ, nút ADMIN, SVG trong nút ghost. | Fixture GV/TA còn một Panel và hai `PanelSection` đúng cột. Kiểm heading rỗng sau GET thành công; không đổi kiểm lỗi và nhánh có việc. Đổi đúng ví dụ C-1; ADMIN mở đúng đích bằng liên kết phủ; hàng phụ có một liên kết và dấu `›`, không ghim SVG. | §7.5: `panels.spec.ts:476–487`, `today.spec.ts` và hai ca `qc-*` đã chỉ đích danh. Giữ ca điều hướng bước thiết lập và ca tràn. Dev không sửa `qc-*`. | **CHẤP NHẬN** 14/12/2026 |
| P-11-315 | PR-10b: ba ca ICS dùng vai SV, X3 ghim phải có nút đầu trang dù đã biết thiếu công thức, ca menu Tài liệu chỉ log và ca «Hoàn tác» chưa bấm. | Menu ICS cho mọi vai đang có quyền; đo nút mở ≥ 44 px, chọn ICS bằng phím, giữ M8, không tràn và vòng đời. Sau GET trạng thái `NO_POLICY`/`NOT_EXTRACTED`, đầu trang không có nút qua ba nhánh bảng; GV có lối thiết lập ngay trong khối rỗng, TA không; lỗi bảng vẫn hiện và có «Thử lại». Trước GET trạng thái giữ P-11-58. Tài liệu: kiểm kết quả menu bằng assertion và bấm «Hoàn tác» thật, kiểm phiên bản và trạng thái trở lại. | §7.5: `calendar.spec.ts`, `frame-stability.spec.ts`, `documents.spec.ts`; QC giữ neo thật, chưa sửa `qc-*` ở đợt này. | **CHẤP NHẬN** 14/12/2026 |
