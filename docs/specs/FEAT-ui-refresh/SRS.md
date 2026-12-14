# FEAT-ui-refresh: Đặc tả sửa giao diện (Sprint 11.5)

Phiên bản 1.2 · 2026-12-14 · Trạng thái: **APPROVED (PM 14/12/2026). Chủ dự án cho code 14/12.** Mã gốc `49333eca`; bản [soát trước khi code](../../sprints/11.5/plan.md#2-soát-mã-trước-khi-code) dùng `main` @ `7973e9a8`. Đọc `US.md` trước (quyết định D1–D6, câu hỏi Q-UI-*).

v1.1: P-11-180 sửa ví dụ mã lớp; P-11-183 bỏ nút nộp bài quá hạn trong danh sách. Phạm vi L28 cập nhật theo AC được PM duyệt.

v1.2: P-11-245 bổ sung vào §7.5 các kỳ vọng giờ của bài tập được đổi ở PR-02; xem [sổ quyết định](../../sprints/11.5/proposals.md) cho các điều chỉnh đã duyệt.

| Mục | Nội dung | Mốc |
| --- | --- | --- |
| 1 | Bảng truy vết | M1 |
| 2 | Quy ước chung, câu thêm mới | M1 |
| 3 | Token | M2 |
| 4 | Bảng từ và ngày giờ | M2 |
| 5 | Thành phần dùng chung | M2 |
| 6 | Từng màn, màn phải rà | M3 |
| 7 | Sửa DESIGN.md, UX.md, script, test | M3 |

## 1. Bảng truy vết

Mỗi phát hiện trong bản đánh giá có một dòng. Cột «PR» là thứ tự trong kế hoạch (`US.md` mục 5).

### Token

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-01 | Cao | Đỏ là màu mặc định, `var(--ep-red)` 121 chỗ | Đúng: 121 chỗ trong CSS | **Làm** | Giữ đỏ ở nút chính theo D1; các chỗ khác phân loại ở SRS 3.2 | 01 |
| F-02 | Cao | Nền phụ ánh hồng | Đúng: 79 chỗ `surface-subtle`, 3 chỗ `surface-strong` | **Làm** | Xám trung tính (không dùng #F5F4ED ngà vàng) | 01 |
| F-03 | Cao | Bóng ánh đỏ ở mọi Panel | Đúng | **Làm** | D3: `none` cho bề mặt tĩnh | 01 |
| F-04 | TB | Bảy độ đậm, chữ quá nhỏ | Đúng: 400/500/550/600/650/680/700. Thêm: font **không nạp 500**, nên 52 chỗ ghi 500 đang hiện như 400 | **Làm** | D2; nạp 400/500/600 thay 400/600/700 | 01 |
| F-05 | TB | Letter-spacing từ −0,04 đến 0,18em | Đúng | **Làm một phần** | Chỉ còn 0 và −0,01em cho h1. Mã tham gia lớp giữ giãn chữ vì phải đọc từng ký tự | 01 |
| F-06 | Thấp | Nhiều mức bo góc | Đúng | **Làm một phần** | Bỏ mức 14 (gộp vào 12). Không nâng lên 16: luật repo là 6–12 | 01 |
| F-07 | TB | Nền ngà, màu cam, tiêu đề serif, nút chính màu mực | – | **Bỏ (trái quyết định)** | D1, D2 | – |

### Thành phần chung

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-08 | Cao | Panel dùng cho mọi thứ; bảng trong Panel cuộn riêng | Đúng: Sinh viên, Điểm danh, Chấm bài, Sổ điểm, Kết quả thi cuộn riêng | **Làm một phần** | Bỏ bóng, bỏ cuộn riêng, bỏ khung trên điện thoại. Không thêm `variant="plain"`: giữ «mỗi vùng tối đa một Panel» (D3) | 02, 03 |
| F-09 | Cao | Kiểu hành động trong danh sách lẫn lộn | Đúng | **Làm** | Cả hàng bấm được, có `›` | 03, 09 |
| F-10 | TB | Nút vô hiệu nền hồng | Đúng, do token | **Làm một phần** | Nền xám, chữ xám. Không dùng mờ 40 %: chữ trắng trên đỏ nhạt khó đọc hơn | 02 |
| F-11 | TB | Bộ chọn phân đoạn nền đen | Đúng | **Làm** | Mục chọn nền trắng có viền trên rãnh xám | 02 |
| F-12 | TB | Công tắc không theo một cột | Đúng ở Cài đặt lớp, Tích hợp, Cấu hình LLM | **Làm** | Thành phần `SettingRow` | 02, 07, 12, 14 |
| F-13 | TB | Thanh trượt và công tắc màu đỏ | Thanh trượt: đúng. Công tắc: **sai**, bật đã là màu mực | **Làm một phần** | Chỉ sửa thanh trượt | 02 |
| F-14 | Thấp | Chấm đầu dòng ở mọi danh sách | Đúng | **Làm** | Chấm chỉ khi cần chú ý | 03, 09 |

### Rỗng, tải, lỗi

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-15 | Cao | Trạng thái rỗng một dòng giữa khung lớn | Đúng (đệm 64 px) | **Làm một phần** | Bớt đệm, căn trái; câu thứ hai chỉ khi cần (D4, bảng 2.4) | 02 |
| F-16 | TB | Hai lời mời cho cùng một việc | Đúng: Cấu hình LLM, Tài liệu, Sổ điểm | **Làm** | – | 10, 14 |
| F-17 | TB | Màn tải và lỗi chưa đánh giá | Không kiểm được từ ảnh | **Làm** | Dev rà theo SRS mục 6 | mọi PR |

### Tiếp cận

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-18 | Cao | `nested-interactive` ở Chấm bài trên điện thoại | Đúng: tab Bài tập đặt `<a>` trong `<div role="button">`. Tab «Chưa khớp» có nút trong hàng bấm được, cùng lỗi | **Làm** | Sửa gốc ở `DataTable` và chuyển hai nơi gọi theo S10-5 (P-11-247) | 03 |
| F-19 | TB | 97 và 121 vùng bấm < 32 px ở Điểm danh | **Sai**: ô nằm trong `<label>` 44 × 44 | **Bỏ (sai / đã có)** | – | – |
| F-20 | TB | Vùng bấm nhỏ ở Nhật ký 33, Ngân hàng câu hỏi 21, Cấu hình LLM 12 | Đúng: nút `sm` 30 px, ô tích 16 px trong cột 40 | **Làm** | `sm` lên 32; cả ô bảng nhận bấm | 02, 03 |
| F-21 | TB | Vòng focus màu đỏ | Đúng | **Làm** | Vòng màu mực | 01 |
| F-22 | Thấp | Đổi ink-3 theo nền ngà | – | **Bỏ (trái quyết định)** | Nền giữ trắng (D1) | – |

### Responsive

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-23 | Cao | Tiêu đề dài tràn ngang ở chi tiết Hỏi đáp | Đúng: `h1` thiếu `overflow-wrap` | **Làm** | Sửa ở `PageHeader`, mọi màn cùng hưởng | 02, 04 |
| F-24 | TB | Thanh trên xuống hai dòng, nhãn đáy của ADMIN bị ngắt | Đúng | **Làm** | Thanh trên một dòng, có dấu `…`; thanh đáy dùng «Quan sát», «Cấu hình» ở 360/390 px | 09 |
| F-25 | TB | Panel thụt hai lớp trên điện thoại | Đúng | **Làm** | D3, mốc ở Q-UI-3 | 02 |
| F-26 | TB | Tab bị cắt không có dấu hiệu cuộn (Người dùng) | **Sai**: đã có mép mờ (thấy rõ trong ảnh) | **Bỏ (sai / đã có)** | – | – |
| F-27 | Thấp | Nút của hàng xuống dòng, thụt lề khác nhau | Đúng | **Làm** | Hết khi cả hàng bấm được | 03, 09 |

### Ngôn từ, định dạng

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-28 | Cao | Sinh viên thấy «AI · Chờ xác nhận» | Đúng | **Làm** | «Chờ giảng viên xác nhận» (D5, Q-UI-4) | 04 |
| F-29 | TB | Lẫn tiếng Anh và mã thô | Đúng: Thread, Test kết nối, p95, Token, `llm_request`, `quy-che` | **Làm** | Bảng từ SRS 4; phần chữ ở backend: Q-UI-6 | 02, 08, 14 |
| F-30 | TB | Ngày giờ không đồng nhất | Đúng: ít nhất 7 tệp tự định dạng ngoài `shared/lib/datetime.ts` | **Làm một phần** | Dùng một hàm. Giữ quy ước UX.md «Chủ Nhật, 13/12 · 23:39», không viết tắt «CN» | 02 |
| F-31 | TB | Ô ngày hiện `mm/dd/yyyy` | Đúng trên trình duyệt tiếng Anh; trình duyệt tiếng Việt hiện `dd/mm/yyyy` | **Bỏ (trái quyết định)** | Ô ngày gốc của trình duyệt, không chỉnh được; tự dựng ô ngày thì mất bộ chọn của điện thoại | – |
| F-32 | Thấp | Placeholder `ptit.edu.vn` | Đúng: 2 chỗ | **Làm** | `truong.edu.vn` | 07, 12 |

### Khung ứng dụng

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-33 | TB | Thanh bên dài: 17 mục, nhãn 12 px, mục chọn hồng và vạch đỏ | Một phần: thật ra 16 mục | **Làm một phần** | Nền xám, bỏ vạch đỏ, nhãn nhóm 13. Không thu nhóm «Hệ thống» (Q-UI-8) | 09 |
| F-34 | Thấp | Logo có chữ đỏ | Đúng | **Bỏ (trái quyết định)** | D1 giữ đỏ ở logo | – |
| F-35 | Thấp | Số trên chuông màu đỏ | Đúng | **Bỏ (trái quyết định)** | Chưa đọc là việc cần xử lý, đúng nghĩa của đỏ | – |

### Trang giới thiệu

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-36 | Cao | Nhịp nền trắng, hồng, đen; 9 mục | Đúng | **Làm một phần** | Bỏ hồng và đen; giữ 9 mục (Q-UI-11) | 15 |
| F-37 | TB | Gạch chân đỏ và vàng ở hero | Đúng | **Làm một phần** | Bỏ gạch màu. Không serif; cỡ chữ theo DESIGN §11.1 | 15 |
| F-38 | TB | Ảnh sản phẩm nhỏ và nhiều | Đúng | **Làm một phần** | Bỏ bóng, bo 12, chụp lại sau khi ứng dụng đổi. Giữ ba màn kể chuyện đã duyệt | 15 |
| F-39 | TB | Lưới 8 thẻ có viền trên nền hồng | Đúng | **Làm** | – | 15 |
| F-40 | Thấp | Mục kỹ thuật nói tiếng của dev | Đúng | **Làm một phần** | Q-UI-11 | 15 |

### Đăng nhập

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-41 | TB | Biểu mẫu lệch trái | **Sai**: cột 440 px nằm giữa, ảnh cũng vậy | **Bỏ (sai / đã có)** | – | – |
| F-42 | TB | Thẻ có viền và bóng | Đúng | **Làm một phần** | Bỏ bóng. Giữ một viền ở ≥ 720, bỏ ở điện thoại (D3) | 02, 15 |
| F-43 | Cao | Nút «Đăng nhập» chưa nhập thì nền hồng | Đúng, do token | **Làm một phần** | Thành xám ở PR-01. Không đổi sang luôn bật: test tài khoản đang giữ cách hiện tại | 01 |
| F-44 | Thấp | Hai liên kết xếp dọc, cách xa | Đúng | **Làm** | «Quên mật khẩu?» cùng hàng nhãn Mật khẩu | 15 |

### Giảng viên: Hôm nay, Hộp thư, Sinh viên

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-45 | Cao | Hôm nay: hành động lẫn lộn, chữ «Mở» không rõ | Đúng | **Làm** | Việc đầu tiên có nút đỏ ghi rõ việc; hàng khác bấm cả hàng | 09 |
| F-46 | TB | Chín mục cùng trọng lượng, nhãn nhóm 12 px | Một phần: nhãn đã 14 / 600 | **Làm một phần** | Khoảng nhóm 24 → 32; chấm chỉ ở nhóm «Gấp» | 09 |
| F-47 | TB | Hai cột đều có khung | Đúng | **Làm một phần** | Cột phải bỏ khung, tách bằng khoảng trắng | 09 |
| F-48 | Thấp | Chuỗi mũi tên, chữ «Thread» | Đúng, chữ do backend sinh | **Làm** | Q-UI-6: PR chỉ đổi chữ | 00, 09 |
| F-49 | TB | Hộp thư: rỗng giữa khung, bộ lọc đen | Đúng | **Làm một phần** | Giữ bộ chọn phân đoạn mới, không đổi sang tab: đây là lọc. Không thêm câu | 02 |
| F-50 | Cao | Sinh viên: bảng cuộn riêng | Đúng (560 px) | **Làm** | – | 03 |
| F-51 | TB | Sinh viên: «0 · 0,00», «100 phút · 0 câu hỏi»; cột Rủi ro trống | Đúng với cột số. Rủi ro **sai**: đã chỉ hiện khi có | **Làm một phần** | Tách cột, căn phải | 10 |
| F-52 | Thấp | Sinh viên: chip lọc xa ô tìm | Đúng | **Làm** | – | 10 |

### Giảng viên: Điểm danh, Sổ điểm, Chấm bài

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-53 | Cao | Điểm danh: ô nhỏ, bảng cuộn riêng, thanh lưu | Ô nhỏ: **sai**. Cuộn riêng: đúng | **Làm một phần** | Cuộn cùng trang; thanh lưu dính đáy ở mọi bề rộng | 05 |
| F-54 | TB | Điểm danh: phím tắt trong đầu cột | Đúng | **Bỏ (trái quyết định)** | Giữ ở máy tính: đây là nơi duy nhất người dùng biết có phím tắt, và không tốn câu chữ nào | – |
| F-55 | TB | Điểm danh: hai nút cạnh tranh | Một phần: chỉ «Lưu» là nút chính | **Làm** | Nút chính theo trạng thái buổi | 05 |
| F-56 | TB | Sổ điểm: cảnh báo, rỗng và 3 nút cùng một việc | Đúng | **Làm** | – | 10 |
| F-57 | TB | Chấm bài: hàng không có dấu hiệu bấm, «Đã công bố» lặp | Một phần: tiêu đề đã là liên kết | **Làm** | Hàng có `›`; trạng thái chỉ khi khác «Đã công bố» | 03, 10 |

### Giảng viên: các màn còn lại

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-58 | TB | Ngân hàng câu hỏi: 6 bộ lọc trải ngang, meta 12 px | Đúng (5 ô chọn + ô tìm) | **Làm** | Nút «Bộ lọc», bộ lọc đang áp thành chip | 10 |
| F-59 | TB | Bài thi: cột hẹp, «Xem kết quả» trôi bên phải | Một phần: cả hàng đã là liên kết | **Làm một phần** | Đổi sang trang rộng, thêm `›`, sửa ngày giờ | 10 |
| F-60 | TB | Hỏi đáp: ô lọc Chủ đề gõ mã, không giới hạn số dòng | Đúng | **Làm một phần** | Cắt 2 dòng. Ô chọn lấy chủ đề từ các hàng đã tải; API không có danh sách chủ đề nên giữ cho gõ | 04 |
| F-61 | TB | Tài liệu: hai khung, nút trùng vùng thả | Đúng | **Làm** | Giữ nút, cho thả vào cả trang | 10 |
| F-62 | TB | Tài liệu: mỗi hàng một ô chọn và hai công tắc | Đúng | **Làm** | Hiện chữ; sửa trong menu «⋯» | 10 |
| F-63 | Thấp | Lịch: cột hôm nay hồng, chữ cắt, ba nút | Một phần: sự kiện tuần đã 2 dòng, 14 px | **Làm một phần** | Hôm nay: ngày trong vòng tròn màu mực; gộp hai nút phụ | 10 |
| F-64 | – | Số liệu lớp học: câu tóm tắt rồi mới tới biểu đồ | Đúng, nhưng số liệu tab này là giả (N-1) | **Bỏ** | Q-UI-1: ẩn tab; làm khi có số liệu thật | – |
| F-65 | Thấp | Số liệu, Lỗ hổng: bỏ khung, đổi màu thanh | Thanh đã là `ink-2` | **Làm một phần** | Bỏ khung thừa | 10 |
| F-66 | TB | Thành viên: cột «Vào lớp» lặp ở mọi hàng | Đúng | **Làm** | Chỉ hiện khi khác «Danh sách lớp» | 10 |
| F-67 | Cao | Cài đặt lớp: hai cách lưu | Đúng | **Làm** | Tự lưu hết, báo «Đã lưu»; API hiện có đủ dùng | 07 |
| F-68 | TB | Cài đặt lớp: công tắc lệch, thanh trượt đỏ, ngày, placeholder | Đúng | **Làm** | Trừ ô ngày (xem trên) | 07 |

### Sinh viên

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-69 | TB | Hôm nay: cột giữa, lời chào nhỏ | Đúng | **Làm một phần** | Cỡ chữ theo token mới. Giữ cột giữa cho trang đọc (DESIGN §23) | 09 |
| F-70 | TB | Hôm nay: chấm thừa | Đúng | **Làm** | – | 09 |
| F-71 | TB | Sinh viên mới: placeholder như mã thật, thiếu câu lấy mã ở đâu | Đúng | **Làm** | Thay câu «Mã gồm 7 chữ và số.» bằng câu chỉ chỗ lấy mã (bảng 2.4) | 09 |
| F-72 | Cao | Chat: khung ngoài, ô soạn, nút Gửi | Đã sửa một phần ở #33 (ô có viền, cột 820, phiên trống nằm giữa) | **Làm một phần** | Còn: bỏ khung ngoài, nền cột phiên. Nút Gửi giữ đỏ (D1) | 13 |
| F-73 | TB | Chat: gợi ý là danh sách chữ có kẻ | Đúng | **Làm** | Chip dưới ô soạn | 13 |
| F-74 | – | Chat: giữ dòng «Phiên chat này chỉ bạn đọc được.» | Đúng | **Làm** | Giữ nguyên chữ | 13 |
| F-75 | TB | Hỏi đáp: câu hỏi và trả lời là hai khung | Đúng | **Làm** | Một khung, cách bằng đường kẻ. Sprint 12 dựng tiếp trên bố cục này | 04 |
| F-76 | TB | Bài tập: nút đỏ ở nhiều hàng | Đúng | **Làm** | Cả hàng bấm được; hạn gần nhất có nút chính | 11 |
| F-77 | TB | Chi tiết bài tập: dòng dài, đề 14 px, vùng thả hồng, trạng thái trôi | Đúng | **Làm** | – | 11 |
| F-78 | Cao | Luyện đề: 13 nút giống nhau, 5 nút khoá | Đúng | **Làm** | – | 06 |
| F-79 | Thấp | Luyện đề: «Lượt gần đây» thành bảng | Đúng | **Làm** | Bảng 3 cột | 06 |
| F-80 | TB | Bài thi: «Bạn không làm bài này» cạnh «Đã có điểm» | Đúng | **Làm một phần** | Ghi «Không làm bài». Không ghi «0 điểm»: API không trả | 11 |
| F-81 | TB | Điểm danh: lớp không dùng mã vẫn có mục | Đúng, cố ý (P-11-137) | **Làm một phần** | Q-UI-7: không ẩn mục; thêm một câu ở trạng thái rỗng | 11 |
| F-82 | TB | Thư viện: tự focus, viền đỏ | Một phần: điện thoại đã không tự focus | **Làm một phần** | Viền hết đỏ ở PR-01 | 01 |
| F-83 | Thấp | Thư viện: nhãn PDF và nút «Xem» lặp | Đúng | **Làm** | – | 11 |
| F-84 | Thấp | Kết quả của tôi: khung, dấu chấm thừa, biểu đồ phẳng | Đúng | **Làm** | – | 11 |
| F-85 | TB | Tài khoản: 11 dòng «Trình duyệt khác» | Đúng | **Làm một phần** | Hiện 3 dòng, «Xem tất cả». Không gộp: mỗi dòng là một phiên có nút đăng xuất riêng | 11 |

### Quản trị

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-86 | TB | Hôm nay: rỗng kép | Đúng | **Làm một phần** | Bỏ khung. Không thêm ô số: cần API | 09 |
| F-87 | Cao | Quan sát AI: mọi mục bọc Panel | Đúng | **Làm một phần** | Bỏ bóng, gộp mục; giữ tối đa một khung mỗi vùng | 12 |
| F-88 | Cao | Quan sát AI: «24 giờ qua» là chuỗi chữ | Đúng, là quyết định cũ | **Làm một phần** | Q-UI-9: lưới nhãn / giá trị, không ô số lớn | 12 |
| F-89 | TB | Quan sát AI: bộ lọc lệch cạnh tiêu đề | Đúng | **Làm** | – | 12 |
| F-90 | TB | Quan sát AI: đầu bảng hồng, rỗng lớn, «Xem thêm» | Đúng | **Làm một phần** | Màu và rỗng sửa theo token. Giữ nút tải thêm | 01, 12 |
| F-91 | Thấp | Lớp học: đầu bảng hồng | Đúng | **Làm** | Kèm lỗi N-2 | 01, 03 |
| F-92 | TB | Người dùng: «Đang dùng» lặp | Đúng | **Làm** | Chỉ hiện trạng thái bất thường | 12 |
| F-93 | Thấp | Người dùng: nhãn ô tìm lệch | Đúng | **Làm** | – | 12 |
| F-94 | TB | Người dùng trên điện thoại: tiền tố thừa, menu lệch | Đúng | **Làm** | Hàng hai dòng, menu góc phải | 12 |
| F-95 | Cao | Nhật ký: mã thô | Đúng | **Làm một phần** | Q-UI-10: dịch mã, không có tên người bị tác động | 08 |
| F-96 | TB | Nhật ký: giờ có giây, ô lọc gõ mã | Đúng | **Làm** | Ô chọn tên tiếng Việt | 08 |
| F-97 | TB | Nhật ký: gộp hàng giống nhau | Đúng | **Bỏ** | Q-UI-10: phân trang làm sai số đếm | – |
| F-98 | Cao | Cấu hình LLM: thẻ trong thẻ, nút lặp | Đúng | **Làm** | – | 14 |
| F-99 | TB | Cấu hình LLM: «Mặc định máy chủ» 6 lần | Đúng | **Làm** | – | 14 |
| F-100 | TB | Cấu hình LLM: hàng Quyết định nhanh lệch | Đúng | **Làm** | `SettingRow` | 14 |
| F-101 | TB | Cấu hình LLM: Test kết nối, p95, Token, Đổi hạn mức | Đúng | **Làm** | – | 14 |
| F-102 | TB | Tích hợp: cột hẹp, nút Lưu nhỏ, «Bật» xa công tắc | Đúng | **Làm một phần** | `SettingRow`, nút chính cỡ thường. Giữ bề rộng trang đọc | 12 |
| F-103 | TB | Quản trị trên điện thoại | Đúng | **Làm** | Trùng mục Responsive | 09 |

### Màn chưa xem được

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-104 | – | 9 nhóm màn ở bảng «Màn chưa xem được» | – | **Làm** | Dev chụp và rà, SRS mục 6 | theo màn |

## 2. Quy ước chung

### 2.1 Mỗi PR phải có

- Ảnh trước và sau ở 1440 và 390 cho mọi màn PR chạm tới.
- Kiểm các cổng G áp dụng theo [plan mục 6](../../sprints/11.5/plan.md#6-điều-kiện-merge-mọi-pr) trên phần PR sửa. Với phần chưa đến lượt, không được sinh vi phạm mới so với commit cha. PR-15 kiểm đủ G1–G8 trên toàn bộ màn thuộc sprint (P-11-186).
- `bash scripts/ui-antipatterns.sh` sạch với các phép đang bật; phép mới chỉ quét toàn kho ở PR ghi trong 7.4 (P-11-187).
- Ảnh mốc lấy từ CI, không sinh trên máy dev.
- Không nới assertion cho xanh. Assertion ghim giá trị cũ chỉ đổi theo bảng ở mục 7, ghi mã mục trong commit.

### 2.2 Đọc bảng truy vết

«Đúng» nghĩa là BA thấy nguyên nhân trong mã. Phát hiện chỉ nhìn được khi chạy thì dev xác nhận bằng ảnh «trước».

### 2.3 Chỗ chạm việc khác

| Tệp | Việc khác | Thứ tự |
| --- | --- | --- |
| `features/chat/RealChat.tsx`, ảnh `chat-390.png` | #47 (gộp #42), việc A3 và D2a | PR-13 làm **sau** khi các việc này lên `main` |
| `features/settings/llm/*` | #43, **đã vào `main`** (`4ea50e8a`) | PR-14 không còn chờ; đọc mã từ `4ea50e8a`, vì #43 viết lại khối mô hình quyết định |
| `features/threads/*` | Sprint 12 | Sprint 11.5 làm **trước**; Sprint 12 dựng trên bố cục mới |
| `backend-go/internal/mail/templates.go`, `today/providers.go` | Sprint 12 | PR-00 (mục 4.3) làm trước Sprint 12 |

### 2.4 Câu giải thích thêm mới (PM đã duyệt 14/12)

Luật D4: mỗi màn tối đa một câu. Bảng này là danh sách **đầy đủ**; câu không có ở đây thì không được thêm.

| # | Màn | Nguyên văn | Vì sao thiếu thì không được |
| --- | --- | --- | --- |
| C-1 | Hôm nay của sinh viên chưa có lớp, và `/join` | «Hỏi giảng viên để lấy mã lớp.» | Màn đầu tiên của sinh viên mới. Không có mã thì không đi tiếp được, và không chỗ nào nói mã lấy ở đâu. Thay câu «Mã gồm 7 chữ và số.». Placeholder: `Ví dụ: ABC2345` (P-11-180; ô nhập không nhận `1`). |
| C-2 | Điểm danh của sinh viên, lớp không dùng mã | «Giảng viên điểm danh trực tiếp trên lớp.» | Tiêu đề «Lớp này không điểm danh bằng mã» khiến sinh viên không biết mình có được điểm danh hay không |

Đã cân nhắc rồi bỏ: Hộp thư trống (không có việc gì phải làm), Sổ điểm chưa có công thức (nút «Thiết lập công thức» đã nói việc), Lỗ hổng kiến thức trống (đã có nút).

### 2.5 Làm trước sprint, không tính vào PR nào ở đây

PM đã giao dev ngày 14/12, PR riêng. **Đã có trên `main`:** #47 (`ffd2b16b`) và #48 (`433b6bfb`). L28 vẫn mở ở mốc soát.

| Mã | Việc | PR |
| --- | --- | --- |
| N-1 | Ẩn tab «Hoạt động» ở `/analytics` | #47 (P-11-165) |
| N-2 | Nút tải thêm ở Thành viên lớp, Người dùng, Lớp học, điểm đã chốt (`FinalizeGrades.tsx:128`), chuyên cần trong hồ sơ (`RealProfile.tsx:124`), hàng chờ chấm trên điện thoại (`QueueTab.tsx`) | #48, đặt trên #47 |
| N-3 | Phiên đăng nhập thật không bao giờ dựng màn `Demo*`: chọn «Tất cả lớp của tôi», chưa có lớp, hoặc `/me/courses` lỗi. Áp cho `/threads`, `/threads/[id]`, `/documents`, `/calendar`, `/chat`, `/library`, `/analytics` | #47 (P-11-165): cổng chung `shared/session/CourseGate.tsx` |
| N-3b | `/assignments` trống dưới tiêu đề khi đang tải hoặc lỗi danh sách lớp (`StudentAssignmentList.tsx:37`). Khung ứng dụng đã xử lý sinh viên chưa vào lớp; sinh viên không có lựa chọn «Tất cả lớp của tôi». | [L28](../FEAT-assignments/AC-L28.md), nhánh lỗi chưa có trong mã đối chiếu |
| N-4 | Thanh trên của quản trị bỏ mã môn «INT1006» lấy từ mock, chỉ còn «Toàn hệ thống» | #47 (P-11-165) |

**Nợ ghi vào `PROGRESS.md`:** số liệu thật cho tab «Hoạt động» (cần backend); xoá hẳn `Demo*` và phần `@/mock` chỉ nó dùng.

## 3. Token

Giữ tên `--ep-*`. Chỉ `shared/styles/tokens.css` được ghi mã màu. Tỉ lệ tính theo WCAG 2, trên nền trắng / `surface-subtle` / `surface-strong`.

### 3.1 Màu

| Token | Cũ | Mới | Tương phản | Dùng cho |
| --- | --- | --- | --- | --- |
| `--ep-canvas`, `--ep-surface` | trắng | giữ | – | nền trang, ô nhập |
| `--ep-surface-subtle` | `oklch(97% .008 25)` ≈ `#FAF3F2` | `#F5F5F5` | – | đầu bảng, rê chuột, nút khoá, rãnh bộ chọn |
| `--ep-surface-strong` | `oklch(96% .012 25)` ≈ `#FAEFEE` | `#EFEFEF` | – | mục đang chọn, ô nhấn |
| `--ep-ink` | `#231F20` | giữ | 16,3 / 15,0 / 14,2 | chữ chính |
| `--ep-ink-2` | ≈ `#514443` | `#4D4D4D` | 8,5 / 7,8 / 7,4 | chữ phụ |
| `--ep-ink-3` | ≈ `#746968` | `#666666` | 5,7 / 5,3 / 5,0 | meta, placeholder |
| `--ep-rule` | ≈ `#E3D8D7` | `#DEDEDE` | trang trí | đường kẻ và viền không dùng để nhận biết điều khiển |
| `--ep-control-border` | chưa có | `#858585` | 3,7 / 3,4 / 3,2 (cần ≥ 3) | viền ô nhập, ô tích, nút tròn, rãnh công tắc tắt, viền mục đang chọn của bộ chọn (P-11-192) |
| `--ep-primary` | chưa có | `var(--ep-red)` | chữ trắng 5,6 | nền nút chính. **Chỗ duy nhất phải sửa** nếu muốn nút màu mực (khi đó 16,3) |
| `--ep-primary-hover` | chưa có | `var(--ep-red-hover)` | chữ trắng 7,6 | |
| `--ep-on-primary` | chưa có | `#FFFFFF` | – | chữ trên nút chính |
| `--ep-red` | `#CE1628` | giữ | 5,6 / 5,1 / 4,8 | lỗi, khẩn, xoá |
| `--ep-red-soft` | `#FDEEF0` | giữ giá trị, **thu hẹp chỗ dùng** | mực trên nền này 14,5; đỏ 5,0 | chỉ nền thông báo lỗi và cờ chèn lệnh |
| `--ep-amber` | ≈ `#B97A00` | giữ | 3,6 | **chỉ** chấm, vạch, icon |
| `--ep-amber-text` | chưa có | `#8A5A00` | 5,9 / 5,4 / 5,2 | chữ cảnh báo. Sổ điểm đang dùng `--ep-amber` cho chữ nhỏ, chỉ đạt 3,6 |
| `--ep-green`, `--ep-blue`, `--ep-yellow`, `--ep-yellow-soft` | – | giữ | 5,9 / 12,6 / – / mực 14,8 | `yellow-soft` nhận thêm: đoạn trích đang tô trong bài làm, quy chế |
| `--ep-selection` | dùng `red-soft` | `#DADADA` | mực 11,7 | `::selection` |
| `--ep-focus` | vòng đỏ | `0 0 0 2px var(--ep-surface), 0 0 0 4px var(--ep-ink)` | 16,3 | mọi vòng focus |

### 3.2 Đỏ: giữ ở đâu, bỏ ở đâu

Hiện có 121 chỗ `var(--ep-red)`. Sau PR-01 và PR-02, danh sách **Giữ** là danh sách cho phép của phép kiểm mới (mục 7).

**Giữ**

| Nghĩa | Chỗ |
| --- | --- |
| Nút chính | `Button .primary`, `Composer .send`, `Landing .btn--primary`: đổi sang `--ep-primary` |
| Lỗi | mọi lớp `.error`, `.errors`, `.problem`, `.fieldErr`, `.fieldError`, `.cellErr`, `.cellError`, `.rowFail`, `.fieldNote`, `.unclear`, `.warn` (Thành viên), `.full` (ô code), `[aria-invalid]`, `.drop[data-invalid]`, `Feedback .n_danger`, `Composer .error` |
| Xoá, sai, quá hạn | `Menu .danger`; `StatusText` và `ActionRow` có `tone="red"`; `ExamTimer .low`; đáp án sai (`.optWrong`, `.feedbackWrong`, `Results .opt[data-mine]`); `Chart` có `tone="red"` |
| Vắng, muộn | `AttendanceGrid .statusText`, `.mStatusAbsent`, nút tròn của Muộn / Vắng phép / Vắng. Giữ quyết định US-UX91-12 |
| Bài thi trong 48 giờ | `Calendar .exam` |
| Chưa đọc | số trên chuông (`AppShell .unreadDot`), số trên thanh đáy (`.bottomBadge`) |
| Cờ chèn lệnh | `SubmissionReview .injected` |

**Bỏ**

| Chỗ | Sửa thành |
| --- | --- |
| `base.css` con trỏ nhập, `ChatScreen .caret` | `--ep-ink` |
| Gạch chân khi rê: `.ep-link`, `.retry`, `.undoBtn`, `.cite`, `.link`, `.paneLink`, `CitationList`, `insights .samples`, `login .row svg` | `--ep-ink` |
| Chữ nút `Button .text`, `Exam .fix`, `ChatScreen .linkBtn[aria-pressed]` | `--ep-ink`, gạch chân khi rê |
| Viền ô nhập khi focus, ô tích, `accent-color` của nút tròn, thanh trượt, ô tích trong bảng | `--ep-ink` |
| Gạch dưới tab | `--ep-ink` |
| Vạch và icon nav đang chọn, mục «Thêm», mục đáy đang chọn | bỏ vạch; nền `--ep-surface-strong`, icon `--ep-ink` |
| Số việc trên thanh bên (`AppShell .badge`), chấm thông báo chưa đọc (`.noteUnread`) | `--ep-ink` |
| Hàng đang chọn: `ActionList .selected`, `ChatScreen .historyOn`, `GradeScheme .blockSel`, `SubmissionReview .crit[data-active]` và dòng 148 | nền `--ep-surface-strong`, bỏ vạch |
| Câu đang xem: `Take .navCurrent`, `Practice .navCurrent`; lựa chọn `Take .optionOn` | vạch và viền `--ep-ink` |
| Thanh tiến độ: `Documents`, `Questions`, `GradeScheme`, `DevUi` `.barFill`, `Practice .progressFill` | `--ep-ink` |
| Kéo tệp vào: `.dropOver`, `.over`, `.drop[data-over]` | viền `--ep-ink`, nền `--ep-surface-subtle` |
| Đoạn trích: `SubmissionReview .evidenceMark` và dòng 33, `GradeScheme .mark` | nền `--ep-yellow-soft` |
| Vạch trái trang trí `red-soft`: `insights`, `observability` | `--ep-rule` |
| `Calendar .today` | bỏ nền; số ngày trong vòng tròn mực (mục 6) |
| `security .here` («Thiết bị này»), `CheckinScreen .check` | `--ep-ink-2`; `--ep-green` |
| `Similarity .hit` | vạch `--ep-ink` |
| Mọi `outline: 2px solid var(--ep-red)` | `--ep-ink` |
| Trang giới thiệu | mục 6, PR-15 |

### 3.3 Chữ

| Token / lớp | Cũ | Mới |
| --- | --- | --- |
| `app/layout.tsx` `weight` | 400, 600, 700 | **400, 500, 600**. Ghi số byte phông thực tải theo T4; không suy từ số mức độ đậm. |
| `--ep-text-page` / `.ep-page-title` | 28 / 680 / −0,02em | 28 / 600 / −0,01em |
| `--ep-text-section` / `.ep-section-title` | 20 / 600 / −0,01em | 20 / 600 / 0 |
| `--ep-text-item` / `.ep-item-title` | 16 / 600 | 16 / **500** |
| `--ep-text-body` | 15 | **16** |
| `--ep-text-label` / `.ep-label` | 14 / 500 | giữ |
| `--ep-text-meta` / `.ep-meta` | 12 / 500 | **13 / 400** |
| `.ep-data` | 24 / 650 | 24 / 600 / 0 |
| `b, strong` | mặc định trình duyệt | 600 (thêm vào `base.css`) |

Ba độ đậm, theo vai:

| Độ đậm | Dùng cho |
| --- | --- |
| 600 | `h1`, `h2`, số liệu chính, chữ nhấn trong câu |
| 500 | tên mục trong danh sách, nhãn ô nhập, nút, đầu bảng, tab và mục đang chọn |
| 400 | còn lại: thân bài, ô bảng, meta, trạng thái |

- Các giá trị 550, 650, 680, 700: 550 → 500; 650, 680 → 600; 700 → 600, riêng `DataTable .active` và `RealLibrary .kind` → 500.
- 141 chỗ `600` và 52 chỗ `500`: xếp lại theo bảng vai. `shared/ui` và `shared/shell` ở PR-01; tệp của từng màn ở PR của màn đó.
- Giãn chữ: chỉ `h1` là −0,01em, còn lại 0. **Ngoại lệ:** mã tham gia lớp và mã điểm danh (giãn để đọc từng ký tự), trang giới thiệu (DESIGN §11.1).
- Chỗ duy nhất được nhỏ hơn 13 px: số trong huy hiệu tròn 18 px.

### 3.4 Bo góc, bóng

| Token | Cũ | Mới |
| --- | --- | --- |
| `--ep-radius-xs / sm / md / lg / pill` | 4 / 6 / 8 / 12 / 999 | giữ |
| `--ep-radius-panel` | 14 | **xoá**; `Panel` dùng `lg` (12) |
| `--ep-elevation-1` | bóng ánh đỏ | **xoá** |
| `--ep-shadow-composer` | bóng ánh đỏ | **xoá**; ô soạn có viền từ #33 |
| `--ep-shadow-popover` | `0 10px 30px rgba(71,32,37,.12)` | `0 4px 16px rgb(0 0 0 / .10)`, luôn kèm viền 1 px. Chỉ cho menu, popover, hộp thoại, lý do nút khoá |

Không đổi: khoảng cách, bề rộng trang (đọc 800, làm việc tối đa 1.600), thời lượng chuyển động.

### 3.5 Tiêu chí kiểm (PR-01)

| # | Kiểm | Đạt khi |
| --- | --- | --- |
| T1 | Màu tính được của token | khớp bảng 3.1; `surface-subtle`, `surface-strong`, `rule`, `ink-2`, `ink-3` có R = G = B |
| T2 | `contrast.spec.ts` | thêm `amber-text`, `on-primary / primary`, `control-border` (≥ 3:1) trên ba nền; PR-02 kiểm thêm màu viền thực của ô trống chưa focus theo 5.6 |
| T3 | Đổi `--ep-primary` sang `var(--ep-ink)` trong test | nút chính, nút Gửi, nút trang giới thiệu đổi theo, không chỗ nào khác đổi |
| T4 | Phông | nạp 400, 500, 600; không gọi Google; chữ 500 khác chữ 400. Ghi tổng byte phông thực tải của `/` và `/chat` ở bản mốc và bản PR trong lượt T6. |
| T5 | Một màn thường (Sinh viên, không có cảnh báo) | điểm đỏ chỉ ở logo, số trên chuông và cột Rủi ro |
| T6 | LCP `/` chưa đăng nhập và `/chat` đã đăng nhập | Từng trang: trung vị 5 lượt của PR không chậm hơn trung vị 5 lượt ở commit cha quá 5%. Đo cả hai bản trên cùng một máy Linux cách ly; có thể dùng máy thử theo `MAY-THU.md` nội bộ, không đụng stack web. Giữ cùng dữ liệu, trình duyệt/mạng, phiên của từng trang và cache lạnh mỗi lượt. Ghi SHA hai bản, trung vị mỗi trang và byte phông (P-11-195, P-11-223). |

## 4. Bảng từ và ngày giờ

### 4.1 Chữ trên giao diện

| Cũ | Mới | Chỗ |
| --- | --- | --- |
| `Thread`, `thread` | câu hỏi | `KnowledgeGap.tsx:177` «Ghim câu hỏi cho lớp»; `TopicForms.tsx:49–64` «Đã đăng và ghim câu hỏi.»; trạng thái rỗng của Hỏi đáp: «Câu hỏi này chưa có nội dung», «Không tìm thấy câu hỏi này», «Không có câu hỏi nào khớp bộ lọc» |
| `AI` (tên người trả lời) | Trợ lý AI | `RealThreadDetail.tsx:142`, và mọi câu AI ở Hỏi đáp, Chat |
| `Chờ xác nhận` (sinh viên) | Chờ giảng viên xác nhận | Hỏi đáp. Giảng viên và trợ giảng vẫn thấy «Chờ xác nhận» |
| `AI chưa đủ chắc chắn về câu này` | giữ | Chat; đã theo DESIGN §14.2, nói được việc sinh viên cần biết |
| `Test kết nối` | Kiểm tra kết nối | `DecisionSection.tsx:100`, `ProviderSection.tsx:90`, `IntegrationsSettings.tsx:355`, `labels.ts:72` |
| `p95`, `p50`, `Độ trễ p95` | Phản hồi (95 %), Phản hồi (50 %) | Quan sát AI, Cấu hình LLM |
| `Model` (đầu cột) | Mô hình | `AdminView.tsx:48` |
| `Token vào / ra` | giữ | Đơn vị tính tiền của nhà cung cấp; dịch ra thì quản trị không đối chiếu được hoá đơn |
| `Tenant`, `Client ID`, `Client secret` | giữ | Tên ô trong trang quản trị của Microsoft |
| `imap.ptit.edu.vn` | `imap.truong.edu.vn` | Tích hợp |
| `Ví dụ ptit.edu.vn. Để trống…` | xoá câu; placeholder `truong.edu.vn` | Cài đặt lớp |
| `Cấu hình LLM` ở thanh đáy | Cấu hình | `nav.ts`, thêm `short`. Thanh bên giữ tên đầy đủ |
| `Tải thêm` / `Xem thêm` | Tải thêm | mọi danh sách phân trang |

### 4.2 Ngày giờ

Một nguồn: `shared/lib/datetime.ts`. Cấm `toLocaleDateString`, `toLocaleTimeString` và `toLocaleString` có tuỳ chọn ngày ở nơi khác.

| Hàm | Ra | Dùng khi |
| --- | --- | --- |
| `formatWhen` (có sẵn) | «Hôm nay, 09:20», «Hôm qua, 16:40», «Thứ Hai, 14:00», «Thứ Hai, 21/09 · 14:00» | việc đã xảy ra: gửi, nộp, sửa, đăng nhập, nhật ký |
| `formatFull` (**mới**) | luôn đủ: «Thứ Hai, 21/09 · 14:00»; khác năm thì thêm năm | lịch, hạn: cần cả ngày và giờ, trừ cảnh báo giờ đóng bài trong `ExamTake` |
| `formatDay`, `formatTime`, `longDate` (có sẵn) | «21/09», «09:20», «Thứ Tư, 14/10» | chỉ ngày; chỉ giờ; tiêu đề ngày |

| Phải đổi | Sang |
| --- | --- |
| `ExamTake.tsx`: «Bài thi đóng lúc …, bạn chỉ còn … phút» | `formatTime(closes_at)`, bỏ `.slice(0, 5)` (P-11-189) |
| `ExamEditor.tsx`: lịch mở, khoảng mở–đóng, hạn gia hạn; `ExamPreview.tsx`: hạn đóng; `ExamsHome.tsx`: mở đến, mở lúc; `examApi.ts`: `windowLine` | `formatFull` |
| `ExamTake.tsx`: bài đã lên lịch mở lúc nào, đóng với cả lớp lúc nào; `StudentResult.tsx`: hạn phúc khảo; `PracticeHome.tsx`: `deadline_at` | `formatFull` |
| `ResultDrawer.tsx`: lúc nộp, lần chạy, thời điểm sự kiện; `ResultsPage.tsx`: cột «Nộp lúc»; `AppealsPanel.tsx`: lúc gửi; `SimilarityPage.tsx`: lúc duyệt | `formatWhen` |
| `StudentAssignment.tsx`: `at`, lúc nộp; `StudentAssignmentList.tsx`: lúc nộp; `AppealBlock.tsx`: lúc gửi; `AppealPanel.tsx`, `QueueTab.tsx`, `SubmissionReview.tsx`, `UnmatchedTab.tsx`: lúc gửi, nộp hoặc nhận | `formatWhen` |
| `AssignmentDrawer.tsx`, `AssignmentsTab.tsx`, `StudentAssignment.tsx`, `StudentAssignmentList.tsx`, `RealMe.tsx`: hạn nộp; `RealCalendar.tsx`: ngày và giờ bắt đầu; `RealAttendance.tsx`: ngày và giờ bắt đầu buổi | `formatFull`; nếu ngày đã hiện, giờ kết thúc dùng `formatTime` |
| `RealAttendance.tsx`: giờ điểm danh và giờ lưu tại buổi đang xem; `RealCalendar.tsx`: giờ trong ô ngày; `SessionsDrawer.tsx`: cột «Giờ» và giờ trong ngày đã chọn; `CheckinScreen.tsx` và `RealMe.tsx`: giờ điểm danh riêng | `formatTime` vì ngày đã có trong ngữ cảnh |
| `IntegrationsSettings.tsx`: lần kiểm tra đã chạy | `formatWhen` |
| `AdminAudit.tsx:22` | `formatWhen`; bỏ giây |
| `AdminView.tsx`: cột «Ngày» (`day`, dạng `YYYY-MM-DD`) | Định dạng ngày lịch trong `datetime.ts`; giữ nguyên ngày ghi trong chuỗi. Không dựng nửa đêm theo giờ máy rồi đổi múi giờ (P-11-193). |
| `AdminView.tsx`: giờ của yêu cầu, `RequestDrawer.tsx`: giờ chi tiết | `formatWhen` |
| `KnowledgeGap.tsx:14–15` | `formatDay`, `formatTime` |

Số: giữ `toLocaleString("vi-VN")` cho số đếm. Ô `type="date"` và `datetime-local` giữ bộ chọn của trình duyệt (F-31 trong bảng truy vết).

Xoá `fmtWhen`, `fmtClock`, `DOW` ở `examApi.ts` sau khi đổi nơi gọi. Xoá `fmtLong`, `fmtHM` ở `calendarApi.ts` sau khi đổi nơi gọi; giữ hàm tính lưới tuần và giá trị của bộ chọn ngày giờ.

Kiểm: `datetime.test` thêm `formatFull` ở hôm nay, khác năm, chuỗi rỗng (`—`), và máy đặt múi giờ khác Việt Nam. `exam.spec.ts`: khi bài thi còn 7 phút tới 11:05 giờ Việt Nam, thời lượng 45 phút, trước khi bắt đầu phải hiện «Bài thi đóng lúc 11:05, bạn chỉ còn 7 phút.»; không có tên thứ hay ngày trong chỗ giờ đóng.

### 4.3 PR-00: đổi chữ ở backend

Một PR Go, chỉ đổi chuỗi. Không đổi trường, khoá, mã lỗi, `openapi.yaml`. Test dưới đây chỉ được đổi **đúng chữ đó**.

| Tệp | Cũ | Mới | Test ghim chữ cũ |
| --- | --- | --- | --- |
| `today/providers.go:279` | `Thread cũ nhất đã chờ %s.` | `Câu hỏi cũ nhất đã chờ %s.` | không có |
| `today/providers.go:347` | `%d/4 bước xong: chia sẻ mã lớp → tải quy chế môn học → tạo lịch buổi học → tải tài liệu.` | `Xong %d/4 bước.` | `today/staff_test.go:211` → `Xong 0/4 bước.` |
| `crm/risk.go:183` | `không hỏi AI hay đăng bài ở Threads trong %d tuần` | `không hỏi Trợ lý AI hay đăng câu hỏi trong %d tuần` | `crm/risk_test.go:103`, `:112` |
| `decision/alert.go:93` | `Kiểm duyệt Threads` | `Kiểm duyệt Hỏi đáp công khai` | không có |
| `mail/templates.go:136` | `Câu hỏi của bạn trên Threads có trả lời mới` | `Câu hỏi của bạn có trả lời mới` | `mail/p404_test.go:57` |

Bốn bước thiết lập lớp không mất: hàng ở Hôm nay đã có `steps` và nút «Xem 4 bước». Dữ liệu giả ở `today.spec.ts:256`, `panels.spec.ts:413`, `support/screens.ts:28` đổi theo cho khớp máy chủ. PR này không phụ thuộc PR nào, làm lúc nào cũng được.

## 5. Thành phần dùng chung

Quy ước: `< 720` nghĩa là màn hẹp hơn 720 px (mốc duy nhất, Q-UI-3). «Cảm ứng» là `pointer: coarse`. Mọi thành phần có mặt ở `/dev/ui` với đủ trạng thái trong bảng của nó, và `registry.ts` khai báo đủ.

### 5.1 Button

| Biến thể | Nền / chữ / viền | Rê chuột | Dùng |
| --- | --- | --- | --- |
| `primary` | `--ep-primary` / `--ep-on-primary` / không | `--ep-primary-hover` | một nút mỗi vùng làm việc |
| `secondary` | trắng / mực / `rule` | viền `ink-3` | hành động phụ |
| `ghost` | trong suốt / `ink-2` | nền `surface-subtle`, chữ mực | hành động trong hàng, thanh công cụ |
| `text` | trong suốt / **mực** (cũ: đỏ) | gạch chân | «Huỷ», «Để sau», «Bỏ chọn» |
| prop mới `danger` | giữ nền của biến thể, chữ `--ep-red` | như trên, chữ `--ep-red-hover` | xoá, gỡ, đăng xuất thiết bị. Dùng với `text`, `ghost`, `secondary` |

| Trạng thái | Luật |
| --- | --- |
| Cỡ | 36 px; `sm` **32** (cũ 30), chữ `sm` 13; `< 720` hoặc cảm ứng: 44 |
| Chữ | 14 / 500 (cũ 600) |
| Khoá | nền `surface-subtle`, chữ `ink-3`, viền `rule`, **mọi biến thể như nhau**; có `disabledReason` thì giữ focus được và hiện lý do như hiện nay |
| Đang chạy | giữ bề rộng, vòng quay + nhãn cũ, `aria-busy` |
| Nhấn, focus | như hiện nay; vòng focus mực |

Nơi gọi phải thêm `danger`: `KnowledgeBox.tsx:64` (Gỡ), `ProfileNotes.tsx:178` (Xoá), `CodePanel.tsx:200` (Xoá test), `DevicesSection.tsx:73` (Đăng xuất mọi thiết bị khác). Mọi `variant="text"` khác tự thành chữ mực.

### 5.2 Panel

| | Mới |
| --- | --- |
| ≥ 720 | nền trắng, viền 1 px `rule`, bo 12, đệm 24, **không bóng** |
| `< 720` | **không viền, không bo, không nền, đệm 0**; nội dung nằm thẳng trên trang. Lề trang 12 → **16** |
| `bareMobile`, `Split.barePanel` | PR-02 gỡ cả prop, CSS cũ, đường chuyển tiếp trong `Layout.tsx` và nơi dùng trong `RealChat.tsx`. PR-13 mới bỏ khung ngoài của chat ở mọi bề rộng (P-11-194); giữ luật màn thấp cảm ứng (`max-height: 500px`). |
| Lồng nhau | cấm. `InlineNotice` nằm trong Panel mà chỉ để báo rỗng thì thay bằng `EmptyState` |
| Hai Panel liền nhau `< 720` | cách 32 px, không thêm đường kẻ: tiêu đề mục đã tách |
| `fault`, `Split`, `PanelSection` | giữ |

Khi nào **không** cần Panel: một vùng chỉ có một danh sách hoặc một câu ngắn, đứng một mình trên trang đọc. Màn cụ thể ở mục 6.

### 5.3 DataTable

| Trạng thái | Mới |
| --- | --- |
| Cuộn | bảng cao theo nội dung, **cuộn cùng trang**. PR-03 đổi `virtual` sang ảo hoá theo cửa sổ (`useWindowVirtualizer` của `@tanstack/react-virtual`, thư viện đã có). PR-05 bỏ `stickyHeight` khi chuyển lưới Điểm danh; bỏ prop và chỗ chuyển tiếp sau khi hết nơi dùng. |
| Đầu bảng | nền `surface-subtle`, 13 / 500 `ink-2`, dính dưới thanh trên: `top: var(--ep-topbar-safe)` |
| Bảng rộng hơn khung | chỉ lúc đó (`data-scroll-x`) mới có `overflow-x: auto`; khi ấy đầu bảng không dính, cột đầu vẫn dính trái. Không đặt `overflow` khi chưa cần, vì nó làm mất dính |
| **Ngoại lệ: Sổ điểm** | giữ khung cuộn hai chiều riêng (`virtual={{ height }}`): nhiều cột, sửa trong ô, cần cả đầu bảng lẫn cột tên cùng dính. Xem Q-UI-12 |
| Hàng | 48 px, `dense` 44; rê và focus: nền `surface-subtle`; đang mở: nền `surface-strong`, tên 500 |
| Ô tích | cả ô cột là vùng bấm (≥ 40 × 48); vẽ 16 px, viền `control-border`, tích nền mực |
| Đang tải | như hiện nay |
| Rỗng | `EmptyState` căn trái dưới đầu bảng; không có dữ liệu và không có lọc thì **không vẽ đầu bảng** |
| Phân trang (P-11-216) | Bảng thường: còn trang thì hàng cuối có nút «Tải thêm» (#48). Bảng ảo: tự tải khi cuộn tới gần cuối, không có nút «Tải thêm». Nếu tải lỗi, cả hai giữ các hàng đã có và hiện «Chưa tải được» + «Thử lại» ở chân bảng. Nơi gọi bỏ nút riêng trong PR của màn; tab «Cần xem» theo S04-9. |

**Hàng bấm được** (sửa `nested-interactive` tại gốc):

| | Luật |
| --- | --- |
| Nơi đến là một trang | `rowHref`. Nội dung ô `primary` được bọc trong **một `<a>` thật**: mở tab mới, trình đọc màn hình đọc được |
| Mở ngăn kéo, khung tại chỗ | `onRowClick`. Ô `primary` được bọc trong một `<button>` |
| Cả hàng ở máy tính | `onClick` trên `<tr>` cho chuột; bỏ qua khi bấm vào `a, button, input, select, label` và khi đang bôi đen chữ. **Bỏ `tabIndex` trên `<tr>`**: bàn phím đi qua liên kết hoặc nút ở ô đầu |
| Dấu hiệu | chỉ hàng có đích mới có `›` 16 px `ink-3`, `aria-hidden`; `chevron={false}` có thể ẩn trên hàng có đích. Hàng không có đích không bấm được, không sinh link hoặc nút mở hàng; ví dụ kết quả thi không có `attempt_id` (P-11-191). |
| Danh sách `< 720` | `<li>` là khung; liên kết hoặc nút ở dòng tên phủ cả hàng bằng `::after { inset: 0 }`; điều khiển khác nằm trên (`position: relative; z-index: 1`). **Xoá** `div role="button"` và `<Link>` bọc cả hàng |
| Nơi gọi | Ô `primary` không tự trả về `<a>` hay `<button>`. PR-03 chuyển `RealStudents.tsx`, `QueueTab.tsx`, `DataTableVirtual.tsx` (P-11-190), `AssignmentsTab.tsx` và `UnmatchedTab.tsx` (S10-5, P-11-247); PR-10a chỉ soát lại hai tab của S10-5. `RealDocuments.tsx`, `AdminAudit.tsx` vẫn theo PR của màn. |

PR-03 truyền `rowHref` tới `DataTableVirtual.tsx`, cùng hành vi mở hàng như bảng thường: một liên kết thật cho trang đích hoặc một nút cho ngăn kéo, không dùng cả hai cho cùng đích. `RealStudents.tsx` dùng liên kết tới hồ sơ; `QueueTab.tsx` dùng liên kết tới bài cần duyệt, bỏ liên kết «Duyệt» trùng ở cuối hàng. Không đổi đích hoặc tương tác riêng trong ô Sổ điểm.

`< 720`, dạng danh sách (P-11-289): dòng 1 là tên 16 / 500; dòng 2 là các giá trị 14 `ink-2` cách nhau bằng « · ». Mặc định lấy tiêu đề cột làm nhãn; dùng `mobileLabel` khi cần nhãn riêng. Chỉ bỏ nhãn nếu giá trị đứng một mình vẫn rõ nghĩa. Giá trị dạng số và tên người ở dòng phụ **luôn có nhãn**.

### 5.4 ActionRow

PR-02 gỡ `noDot` ở `ActionList.tsx` và nơi gọi trong `RealCalendar.tsx`; việc dùng dòng lịch theo mục 6 vẫn thuộc PR của màn (P-11-194).

| | Mới |
| --- | --- |
| Chấm | chỉ khi `tone` là `red` hoặc `amber`; nằm **trong dòng tiêu đề**, trước chữ. `neutral`, `green`, `blue`: không chấm. Xoá `noDot` |
| Cả hàng bấm được | có `href` hoặc `onSelect` thì cuối hàng có `›`, trừ khi có `action`. Hàng có nội dung tương tác phụ chỉ phủ phần tiêu đề và vùng trống của hàng; không phủ vùng điều khiển hay danh sách mở rộng. |
| `action` | một nút có tên việc rõ; là anh em với liên kết, không lồng. `< 720`: nút nằm dòng dưới, **thẳng lề trái với tiêu đề**. Nút mở rộng và các link trong phần mở rộng cũng ở ngoài liên kết của hàng. |
| Tiêu đề, bối cảnh, meta | 16 / 500, 14 / 400, 13 / 400 |
| Đang chọn | nền `surface-strong`, `aria-pressed` / `aria-current` |
| Chữ dài | `overflow-wrap: anywhere`; `clamp={2}` để cắt hai dòng tiêu đề và trích đoạn |

### 5.5 SettingRow (mới, `shared/ui/SettingRow.tsx`)

Một dòng cài đặt: **nhãn trái, điều khiển phải, cùng một cột cho cả trang**.

| Prop | Nghĩa |
| --- | --- |
| `label` | bắt buộc, 14 / 500; nối với điều khiển bằng `htmlFor` |
| `children` | công tắc, ô chọn, ô nhập ngắn, thanh trượt |
| `value` | giá trị đọc được cạnh thanh trượt («3 buổi»), 14, chữ số đều, canh phải trong cột 64 px |
| `status` | `saving`, `saved`, `error`; không truyền thì không vẽ |
| `locked` | lý do bị khoá, hiện như `disabledReason` của nút |

| Trạng thái | Hiện |
| --- | --- |
| Thường | cao tối thiểu 48, kẻ 1 px giữa các dòng, dòng cuối không kẻ |
| Đang lưu | «Đang lưu» 13 `ink-3`, bên trái điều khiển |
| Đã lưu | «Đã lưu» trong 2 giây rồi biến mất; `role="status"` |
| Lỗi | «Chưa lưu được» `--ep-red` + nút chữ «Thử lại»; điều khiển quay về giá trị cũ. Riêng ô nhập Cài đặt lớp bị từ chối `422`: giữ chữ đang gõ, báo lỗi tại dòng theo US-UIR-07 AC4 (P-11-253). |
| Khoá | điều khiển mờ, vẫn focus được để đọc lý do |
| `< 720` | công tắc và ô ngắn: vẫn một dòng. Thanh trượt, ô nhập dài: điều khiển xuống dòng dưới, rộng hết hàng |

Không có chỗ cho câu mô tả. Không kèm chữ «Bật / Tắt» cạnh công tắc: công tắc đã nói.

### 5.6 Công tắc, ô tích, thanh trượt, ô nhập

| Thành phần | Mới |
| --- | --- |
| `Switch` | bật: mực (giữ). Tắt: rãnh `--ep-control-border` (cũ `rule`, gần như không thấy). Nhãn của `Switch` dùng bố cục `SettingRow`. Xoá prop `description` |
| `Checkbox`, nút tròn | viền `control-border`, chọn: mực |
| `Range` (mới, trong `Field.tsx`) | PR-02 dựng và kiểm ở `/dev/ui`; PR-07 thay thanh trượt Cài đặt lớp theo S07-10. `accent-color: var(--ep-ink)`; hộp bấm 36, cảm ứng 44; `aria-valuetext` có đơn vị (P-11-215). |
| `Input`, `Select`, `Textarea` | cỡ 16; viền `control-border`, rê `ink-3`, focus viền mực + vòng focus; lỗi viền đỏ + câu lỗi 13. Kiểm tương phản ≥ 3:1 của viền thực trên ô trống chưa focus so với nền kề, gồm 375 px (P-11-192). |
| `Field.helper` | giữ prop, nhưng chỉ cho câu có trong bảng 2.4 hoặc luật nhập mà thiếu thì nhập sai (ví dụ độ dài mật khẩu). «Để trống nếu không giới hạn.» → placeholder «Không giới hạn» |

### 5.7 SegmentedControl và Tabs

| Thành phần | Mới |
| --- | --- |
| Bộ chọn phân đoạn | rãnh nền `surface-subtle`, không viền, bo 8, đệm 2. Mục đang chọn: nền trắng, viền 1 px `control-border`, chữ mực 500. Mục khác: `ink-2`, 400. Cao 32, cảm ứng 44. Mép mờ khi tràn: giữ |
| `Tabs` | gạch dưới 2 px **mực**; đang chọn 500, khác 400. Để tránh nhảy bề rộng khi đổi độ đậm, giữ chỗ bằng bản 500 ẩn |
| `FilterChips` | giữ; đang chọn: viền mực, nền `surface-strong` |
| Khi nào dùng | đổi **khung nhìn** của cùng đối tượng: `Tabs`. **Lọc** một danh sách: bộ chọn phân đoạn (2–4 mục) hoặc `FilterChips` |

### 5.8 EmptyState

| Prop | Luật |
| --- | --- |
| `title` | 16 / 500, ≤ 40 ký tự, không dấu chấm cuối |
| `hint` (mới) | một câu 14 `ink-2`. **Chỉ dùng cho câu có trong bảng 2.4** |
| `action` | tối đa một nút `secondary`; không trùng nút ở đầu trang |

Chỉ C-1 và C-2 được dùng làm nội dung `EmptyState.hint` trên màn người dùng. Đây là hai mã câu, không phải hai nơi dùng. PR-02 dựng và kiểm thành phần ở `/dev/ui`; PR-09 áp C-1 cho Hôm nay của sinh viên chưa có lớp và `/join`, PR-11 áp C-2 cho Điểm danh của sinh viên (P-11-193, P-11-215). Khi quét `hint`, chỉ kiểm prop của `EmptyState` trong mã màn người dùng, không đếm prop cùng tên ở thành phần khác hay ví dụ trong `/dev/ui`.

Căn **trái**, đệm dọc 24 (cũ: giữa, 64). Nằm đúng chỗ nội dung sẽ hiện. Không icon. Trạng thái rỗng do lọc: tiêu đề «Không có … khớp» + «Bỏ lọc».

Chưa chọn một lớp cụ thể, áp cho mọi màn theo lớp:

| Tình huống | Hiện |
| --- | --- |
| Đang chọn «Tất cả lớp của tôi» mà màn chỉ xem được một lớp | «Chọn một lớp để xem» |
| Không có lớp nào | «Chưa có lớp nào» |
| Không tải được danh sách lớp | `ApiErrorNotice` + «Thử lại» |

### 5.9 PageHeader, StatusText, InlineNotice, Menu, Dialog

| Thành phần | Mới |
| --- | --- |
| `PageHeader` | `h1` có `overflow-wrap: anywhere`; meta 13 / 400. Cao và vị trí nút: giữ |
| `StatusText` | 14 / 400. Chấm chỉ ở `red`, `amber`, `green`, `blue`; `neutral` là chữ `ink-2` không chấm. Chữ xanh chỉ cho `green` |
| Trạng thái bình thường | **không hiện** ở từng hàng: «Đang dùng», «Đã công bố», «Danh sách lớp». Chỉ hiện khi khác mặc định |
| `InlineNotice` | giữ. Nền hồng chỉ ở `danger`. Không dùng để báo rỗng |
| `Menu`, `Dialog`, `Drawer` | bóng mới, viền 1 px; mục xoá chữ đỏ. Nút «⋯» ở danh sách `< 720`: góc phải trên, cố định |
| Menu trong bảng (P-11-233) | Khung bảng và vùng cuộn không cắt mục menu. Menu tự lật sang phía còn chỗ khi thiếu chỗ ở hướng mở mặc định. Mở bằng bàn phím đưa focus vào mục dùng được đầu tiên; giữ ↑/↓, Home/End và Enter. Esc đóng và trả focus về nút mở. PR-02 kiểm bảng chỉ một hàng ở Tài liệu, Người dùng và Lớp học, gồm ca nút mở sát mép dưới. |
| Khung xương | màu mới theo token; không đổi chuyển động |
| `DefinitionList` | nhãn 14 `ink-2`, giá trị 14 / 400. Thêm `columns={2}` ở ≥ 720 cho khối thông tin ngắn (chi tiết bài tập, 24 giờ qua) |

### 5.10 Tiêu chí kiểm (PR-02, PR-03)

| # | Kiểm | Đạt khi |
| --- | --- | --- |
| K1 | `/dev/ui` ở 1440 và 390 | có đủ trạng thái của thành phần PR sửa ở 5.1–5.9; axe 0 lỗi |
| K2 | Panel, route PR sửa trong `frame.spec.ts` | không `box-shadow`; `< 720`: viền 0, đệm 0, mép nội dung 16 |
| K3 | Không phần tử tương tác lồng nhau | quét phần PR sửa ở 390 theo vai: không `a, button, [role=button], input` nằm trong `a, button, [role=button]`; PR-15 quét toàn bộ route thuộc sprint |
| K4 | Hàng có đích | Mỗi đích của hàng có một điểm Tab để Enter mở; ô tích, menu và nút độc lập vẫn Tab tới được. Link thật mở tab mới bằng Ctrl / ⌘ + bấm. Hàng không đích không có mũi tên và không có điểm Tab để mở hàng. |
| K5 (P-11-292) | Bấm nút riêng trong hàng; ở ≥ 720 px, bôi đen chữ; ở danh sách < 720 px, chạm giữ hoặc kéo trên hàng. | Bấm nút riêng không mở hàng ở mọi bề rộng. Ở ≥ 720 px, bôi đen được chữ mà không mở hàng. Ở danh sách < 720 px, chạm giữ hoặc kéo không mở nhầm hàng. Vùng bấm phủ cả hàng theo §5.3 nên không bôi đen chữ tại đây; chép chữ ở trang chi tiết. |
| K6 | Bảng 1.000 dòng | ≤ 60 dòng trong DOM, cuộn cùng trang, đầu bảng dính dưới thanh trên trừ bảng rộng ở 5.3. Tính lại độ lệch đầu bảng khi kích thước đổi, kể cả khi bộ lọc phía trên đổi chiều cao. Kiểm mở dòng 60 rồi quay lại, đổi bộ lọc và bề rộng 375 px: không nhảy sang hàng khác. |
| K7 | Không khung cuộn dọc trong trang | trừ Sổ điểm, ô `Split` (Hộp thư, Chat, duyệt bài), `Drawer`, ô code |
| K8 | Phân trang ở bảng thường và bảng ảo | Bảng thường có «Tải thêm»; bảng ảo tự tải gần cuối, không có nút tải. Khi trang 2 lỗi, cả hai giữ trang 1 và hiện «Chưa tải được» + «Thử lại» ở chân bảng. Thử lại tải được trang 2. |
| K9 | `SettingRow` | Ở `/dev/ui`, lưu xong thấy «Đã lưu» rồi mất; lỗi mẫu 409 và 500 quay về giá trị cũ, có «Thử lại». Cài đặt lớp xử lý từng loại 409 theo S07-4. |
| K10 | Bộ chọn phân đoạn | phím ← → đổi mục; mục đang chọn phân biệt được khi chụp ảnh thang xám |

## 6. Từng màn

### 6.0 Cách đọc

- **Mã đối chiếu: `main` @ `49333eca` (14/12/2026).** Số dòng và tên lớp CSS trong mục 5, 6, 7 đúng ở commit này. Khi bắt đầu code, chạy phép soát ở `docs/sprints/11.5/plan.md` mục 2 trước; chỗ nào đã đổi thì làm theo **ý của dòng**, không theo số dòng.
- Đường dẫn tính từ `frontend/src/features/`, trừ khi ghi khác.
- Ảnh trước: `docs/ui-review/anh/<vai>__<đường dẫn>__<desktop|mobile>.webp`. Cột «Ảnh trước» ghi phần `<vai>__<đường dẫn>`; không có thì dev chụp.
- Bảng của màn chỉ ghi phần riêng. Tiêu chí chung G1–G8 áp theo phạm vi trong [bảng G × PR](../../sprints/11.5/plan.md#bảng-g-theo-pr); PR-15 kiểm đủ trên mọi màn thuộc sprint.
- Chữ in trong «…» là nguyên văn trên giao diện. Không thêm câu nào ngoài bảng 2.4.

| # | Tiêu chí chung, mọi màn PR chạm tới |
| --- | --- |
| G1 | 1440 và 390: `frame.spec.ts` 0 sai lệch ở bốn trạng thái có dữ liệu, rỗng, đang tải, lỗi. Kiểm không tràn ngang ở 1440, 390 và 375 trước merge; cho cuộn ngang **bên trong** bảng rộng theo 5.3. |
| G2 | axe 0 lỗi ở hai bề rộng, gồm khi menu, ngăn kéo, hộp thoại đang mở |
| G3 | Không phần tử tương tác lồng nhau (K3) |
| G4 | Đỏ chỉ ở chỗ có trong danh sách «Giữ» của 3.2; tối đa một nút chính mỗi vùng làm việc |
| G5 | Tối đa một khung mỗi vùng; không bóng; `< 720` không khung |
| G6 | Mọi ngày giờ qua `datetime.ts`; mọi chữ theo bảng 4.1 |
| G7 | Đi hết màn bằng bàn phím; thứ tự Tab theo thứ tự nhìn; vòng focus thấy rõ |
| G8 | Không đổi lời gọi API: danh sách yêu cầu mạng trước và sau giống nhau, trừ chỗ bảng ghi rõ |

### 6.1 Chưa chọn được một lớp (PR-02 làm thành phần, PR của màn áp)

Người dùng **đăng nhập thật** không bao giờ thấy màn `Demo*` hay số liệu trong `@/mock`. Phần này do `CourseGate` của #47 làm (N-3), đúng ba câu ở dòng đầu bảng. Sprint **dùng lại `CourseGate`** cho các màn ở dòng hai và thống nhất chữ; không viết cổng thứ hai.

| Màn | «Tất cả lớp của tôi» | Không có lớp nào | `/me/courses` lỗi |
| --- | --- | --- | --- |
| `/threads`, `/threads/[id]`, `/documents`, `/calendar`, `/library`, `/chat`, `/analytics` | «Chọn một lớp để xem» | «Chưa có lớp nào» | thông báo lỗi + «Thử lại» |
| `/students`, `/attendance`, `/gradebook`, `/gradebook/scheme`, `/grading`, `/questions`, `/insights`, `/class/members`, `/class/settings`, `/practice`, `/me`, `/assignments`, `/exams` của giảng viên | như trên. Thay các câu đang khác nhau: «Chọn một lớp để chấm bài» (`grading/GradingQueue.tsx`), «Chưa chọn lớp» (mọi màn dùng `useClassCourse`, ví dụ `members/ClassSettings.tsx`, `exam/ExamsHome.tsx`) | như trên | như trên |
| `/`, `/inbox`, `/exams` của sinh viên | giữ: các màn này gộp được nhiều lớp | Hôm nay SV: ô nhập mã (6.7). Còn lại: như trên | như trên |

Luật chung:

| | |
| --- | --- |
| Khung | tiêu đề trang vẫn hiện, **không** có nút nào ở đầu trang; một trạng thái rỗng, không nút. Bộ chọn lớp ở thanh trên là nơi bấm |
| Đang tải danh sách lớp | khung xương, không nháy chữ «Chưa có lớp nào» |
| Mở thẳng `/threads/{id}` khi đang chọn «Tất cả lớp» | nếu URL có `?course=` hợp lệ thì dùng lớp đó như hiện nay; không có thì «Chọn một lớp để xem» |
| `/assignments` của sinh viên | Theo [AC L28](../FEAT-assignments/AC-L28.md). #52 có lối thử lại khi lỗi; #55 làm nhánh chờ trong `CourseGate`. Sau khi #55 vào `main`, PR-02 chỉ kiểm lại tiêu đề «Bài tập» và khung xương chung; chưa có lớp hợp lệ thì không tải danh sách bài. Không đổi màn «Bạn chưa vào lớp nào»; sinh viên không có «Tất cả lớp của tôi». PR-11 kiểm đủ L28 ở 375 và 1440 (P-11-211). |

Kiểm: chạy ba tình huống theo vai có hỗ trợ. Với Bài tập của sinh viên, dùng các ca riêng trong AC L28. Không gọi API bài tập lớp khi chưa có lớp hợp lệ; không chữ nào lấy từ `@/mock`.

### 6.2 PR-04: Hỏi đáp công khai

Tệp: `threads/RealThreads.tsx`, `RealThreadDetail.tsx`, `RealThreads.module.css`, `threadsApi.ts`, `usePostGate.tsx` (chỉ lý do khoá ở S04-12). (`ThreadParts.tsx`, `threadsActions.ts`, `ThreadsBackground.tsx` chỉ màn mô phỏng dùng: không sửa.) Ảnh trước: `student__threads`, `student__threads_<id>`, `teacher__threads`.

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S04-1 (F-23, F-75) | Chi tiết có 2–3 khung; tiêu đề dài tràn ngang | **Một** `Panel`, bốn `PanelSection` theo thứ tự: câu hỏi · các bài trả lời · ô «Bình luận» · «Câu hỏi tương tự» (chỉ khi có). Các phần cách nhau bằng đường kẻ 1 px. Bỏ `h3` tự dựng, dùng `title` của `PanelSection` | tiêu đề 200 ký tự không dấu cách, ở 390: không tràn |
| S04-2 | Trang không lấy được tiêu đề thì ghi «Thread» | tiêu đề dự phòng «Câu hỏi» | test lỗi 404 |
| S04-3 (F-28) | `ANSWER_LABEL.PENDING` là «Chờ xác nhận» cho mọi người | hàm `answerLabel(state, staff)`: sinh viên «Chờ giảng viên xác nhận», Staff «Chờ xác nhận». Truyền vai cho hàng thường, hàng ghim, bộ lọc «Trạng thái», bài AI và trang chi tiết. | hai vai, dưới 80% và đúng 4/5, gồm ít nhất một bài ghim |
| S04-4 (Q-UI-4) | Người viết ghi «AI» | «Trợ lý AI»; «Đã loại một câu trả lời AI.» → «Đã loại câu trả lời của Trợ lý AI»; với Staff: «Trợ lý AI chưa trả lời: …» | |
| S04-5 (P-11-219) | Dòng đầu danh sách «N câu chờ xác nhận» | Tính tỷ lệ trên toàn bộ hàng đã tải của bộ lọc đang dùng, gồm bài ghim đang hiện, kể cả hàng ngoài vùng nhìn thấy. Tính lại khi tải thêm hoặc đổi lọc. Từ 80%: hiện dòng «N câu chờ giảng viên xác nhận» (sinh viên) hoặc «N câu chờ xác nhận» (Staff), không lặp nhãn chờ ở từng hàng. Dưới 80%: chỉ hiện nhãn ở từng hàng chờ. Không có hàng thì không hiện dòng tổng hợp. | kiểm 0 hàng, 3/5, 4/5, 1/1; khi tải thêm từ 4/5 xuống 4/6, bỏ dòng tổng hợp và hiện lại bốn nhãn chờ |
| S04-6 (F-60) | Hàng không giới hạn số dòng | tên 16 / 500 cắt 2 dòng; trích đoạn 14 / 400 `ink-2` cắt 2 dòng; meta 13. Cả hàng là một liên kết phủ (`::after`), có `›` | hàng có trích đoạn 500 ký tự cao ≤ 148 px ở 390 |
| S04-7 (F-60, P-11-219) | Ô «Chủ đề» đòi gõ mã `quy-che` | Giữ ô nhập. `<datalist>` lấy thẻ từ cùng tập hàng ở S04-5, gồm bài ghim đang hiện; bỏ trùng, xếp theo chữ cái. Placeholder `Ví dụ: tcp`. Không gọi API mới. | gõ «t» thấy gợi ý; gõ thẻ ngoài gợi ý vẫn lọc được |
| S04-8 | Biểu mẫu đặt câu hỏi: «Thẻ» có placeholder `quy-che, tcp` | `Ví dụ: tcp, mã hoá` | |
| S04-9 (P-11-217) | Hai tab có nút «Xem thêm» riêng | PR-04: tab «Câu hỏi» đổi nút thành «Tải thêm». Tab «Cần xem» dùng phân trang của `DataTable` theo 5.3, bỏ nút riêng dưới bảng. Giữ API. | Mỗi tab chỉ có một nút «Tải thêm» khi còn trang; «Cần xem» báo lỗi ở chân bảng theo K8. |
| S04-10 | Vạch trái của bài AI | giữ 1 px: `rule` khi chờ, xanh khi đã xác nhận. Không nền, không khung | |
| S04-11 (P-11-217) | Hàng của tab «Cần xem» (Staff) bọc cả hàng bằng liên kết ở điện thoại | PR-03 sửa `rowHref` ở thành phần chung và kiểm liên kết trên tab; không sửa màn Threads. PR-04 giữ hành vi mở hàng này. | K3, K4 |
| S04-12 (P-11-213, P-11-218) | Lý do khoá «Ẩn thông tin rồi đăng» nói riêng về câu hỏi điểm | Khi nút bị khoá vì nội dung vẫn riêng tư, đổi lý do tại chỗ hiện có. Sinh viên: «Nội dung vẫn có thông tin riêng tư. Hãy sửa bài hoặc chuyển sang chat riêng.» Giảng viên và trợ giảng: «Nội dung vẫn có thông tin riêng tư. Hãy sửa bài.» Giữ bản nháp, các bước và quyền vào chat riêng. | Đúng câu theo vai, nút vẫn khoá. Sinh viên trở lại ô soạn thấy nguyên bản nháp. |

Không đổi: tường lửa, các lối trong hộp thoại, nháp tự lưu, khoá giờ thi, thứ tự bài, menu `⋯`. Nút «Xác nhận» của Staff giữ là nút phụ vì nút chính của trang là «Đăng».

**Sprint 12 dựng trên màn này**: giữ nguyên `data-part="thread-posts"`, `ai-post`, `reply-form`, `thread-list`, `pinned-row`, `similar-confirmed`.

### 6.3 PR-05: Điểm danh

Tệp: `attendance/RealAttendance.tsx`, `RealAttendance.module.css`, `shared/domain/AttendanceGrid.{tsx,module.css}`, `shared/ui/Layout.tsx` (chỉ khi `docked` cần nới). Ảnh trước: `teacher__attendance`, `ta__attendance`.

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S05-1 (F-53) | Lưới cuộn trong khung riêng (`stickyHeight="calc(100dvh - 18rem)"`) | bỏ; lưới cuộn cùng trang, đầu bảng dính dưới thanh trên, cột tên dính trái khi bảng rộng hơn khung | 60 sinh viên ở 1440 × 900: một thanh cuộn; cuộn tới cuối vẫn thấy đầu bảng |
| S05-2 (F-53) | Nút lưu ở đầu trang khi ≥ 720, ở thanh đáy khi < 720 | **một thanh đáy ở mọi bề rộng** (`att-save-bar`, `data-ep-header-dock`). `≥ 720`: `position: sticky; bottom: 0` trong cột nội dung, nền trắng, kẻ trên 1 px, trạng thái lưu bên trái, nút bên phải. `< 720`: như hiện nay. Đầu trang **không còn** nút lưu và không còn nút «Mở điểm danh» | H6 của `frame.ts`; hàng cuối không bị thanh che |
| S05-3 (F-55) | «Mở điểm danh» và «Lưu điểm danh» tranh nhau | theo bảng trạng thái dưới | chụp đủ 5 trạng thái |
| S05-4 (P-11-224, P-11-251, P-11-293) | Trạng thái lưu nằm trong thanh công cụ | Chỉ hiện trong vùng lưu ở thanh đáy: «Chưa có thay đổi», «Đang lưu…», «Đã lưu 09:20», «Chờ mạng · 3 thay đổi», «Chưa lưu». Không có dòng hoàn tất riêng. Ở `< 720`, số đếm và trạng thái đi cùng nút lưu, kể cả khi nút đó là nút phụ. Số «vắng» chỉ gồm Vắng và Vắng phép. Nếu còn N sinh viên chưa điểm danh, thêm «· N chưa», không cộng họ vào «vắng». Khi đánh vắng hàng loạt, chỉ chuyển số đếm sau khi giảng viên xác nhận «Đánh vắng N sinh viên?» và các hàng thành Vắng. Không đổi chữ «Mở điểm danh» hoặc «Đóng». Khi hoàn tất và chưa sửa thêm, chỉ đổi nút lưu thành «Đã lưu» và khoá. | `role="status"` chỉ đọc khi đổi chữ. Ở 375, lúc đang lưu, chờ mạng hoặc vừa lưu vẫn còn lối mở vòng đầu. Kiểm đủ Vắng, Vắng phép và chưa điểm danh: mở hộp xác nhận chưa làm đổi số; sau khi đánh vắng thành công, cập nhật số «vắng» và bỏ «· N chưa» nếu không còn sinh viên chưa điểm danh. |
| S05-5 | Nút tròn viền `rule` gần như không thấy | viền `control-border`; «Có mặt» chọn: mực; Muộn, Vắng phép, Vắng chọn: **đỏ** (PM quyết 14/12, giữ US-UX91-12) | |
| S05-6 (F-31) | | giữ phím tắt trong đầu cột ở ≥ 1100 | |

| Trạng thái buổi | Nút chính | Nút phụ trong thanh |
| --- | --- | --- |
| Lớp không dùng mã | «Lưu điểm danh» | – |
| Dùng mã, chưa mở vòng nào | «Mở điểm danh» | «Lưu điểm danh» |
| Đang mở một vòng | không có; «Đóng» nằm ở dòng cửa sổ như hiện nay | «Lưu điểm danh» |
| Đã đóng | «Lưu điểm danh» | – |
| Đã lưu, chưa sửa thêm | Giữ nút chính theo trạng thái vòng; chỉ đổi nút «Lưu điểm danh» thành «Đã lưu», khoá. | Giữ các lối còn lại theo trạng thái vòng |

`< 720`: nút lưu giữ dạng «Lưu điểm danh · 29 có mặt · 1 vắng» khi không còn sinh viên chưa điểm danh. Khi còn, thêm số «chưa» theo S05-4. Khi có hai nút, nút chính chiếm phần còn lại. Mỗi buổi có tối đa một nút hành động chính; không đếm các ô chọn trong lưới (P-11-225). Sau khi đóng, giữ «Mở vòng n» trong «⋯» và giới hạn số vòng hiện có. Ở 375 px, dùng Tab và mũi tên tới hàng cuối: thanh đáy không che ô đang focus.

### 6.4 PR-06: Luyện đề

Tệp: `practice/PracticeHome.tsx`, `Practice.module.css`. Ảnh trước: `student__practice`, `student__practice_history`.

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S06-1 (F-78) | Mỗi chủ đề một nút «Luyện N câu» | Mỗi chủ đề đủ câu là một hàng bấm được: tên · «Có {số câu có sẵn} câu»; bên phải «Luyện N câu» và `›`. N = min(10, số câu có sẵn); nhãn đọc «Luyện {chủ đề}, N câu», nhãn nút chính nếu có và `count` gửi đi cùng N. | chủ đề có 5, 9, 24 câu lần lượt tạo 5, 9, 10 câu |
| S06-2 (F-78, P-11-226) | Chủ đề thiếu câu là nút khoá | Chủ đề có dưới 5 câu: hàng thường không bấm được, không `›`, meta «Chưa đủ câu». Xếp sau chủ đề đủ câu, giữ thứ tự máy chủ trong từng nhóm. | 4 câu: Tab bỏ qua; 5 câu: mở lượt 5 câu. |
| S06-3 (P-11-226, P-11-227) | Nhiều nút đỏ; thiếu chủ đề làm ẩn cả lượt dở | Ở tab «Theo chủ đề», nút chính là «Tiếp tục» của lượt dở đầu tiên; nếu không có, dùng «Luyện N câu» của khuyến nghị hợp lệ; nếu không có cả hai thì không có nút chính. Các lượt dở khác và khuyến nghị còn lại là hàng bấm được. Ưu tiên chủ đề từ `?topic=` nếu có ít nhất 5 câu; nếu không, dùng khuyến nghị máy chủ. Nếu không còn chủ đề mà máy chủ vẫn trả lượt dở, giữ «Tiếp tục»; chỉ vùng chọn lượt mới báo «Giảng viên chưa mở câu hỏi». | Kiểm có lượt dở, chỉ có khuyến nghị, không có cả hai; kiểm lượt dở khi danh sách chủ đề rỗng. |
| S06-4 | «Nên luyện ngay» có chấm đỏ và câu «phản hồi ngay sau mỗi câu» | bỏ chấm, bỏ câu | |
| S06-5 | Đang tạo lượt | Hàng vừa bấm hiện «Đang mở…» và `aria-busy`. Các lối tạo lượt bị khoá cả bằng chuột và phím, không chỉ đặt `aria-disabled`. Giữ `Idempotency-Key`; lỗi ngay dưới hàng vừa chọn. | bấm đúp, Enter hoặc Space khi đang gửi đều không thêm `POST` |
| S06-6 (F-79) | «Lượt gần đây» là danh sách | `DataTable` ba cột: Chủ đề · Kết quả («Đúng 7/10», «Đang làm») · Ngày; `rowHref` | |
| S06-7 (P-11-226) | Tab «Thi thử» | Giữ biểu mẫu. Khi dùng được, «Bắt đầu» là nút chính duy nhất của trang. Lối vào lượt dở và khuyến nghị, nếu có, là hành động phụ. | Chuyển sang «Thi thử» khi có lượt dở: vẫn tiếp tục lượt đó được, không có hai nút chính. |

### 6.5 PR-07: Cài đặt lớp

Tệp: `members/ClassSettings.tsx`, `ThresholdSection.tsx`, `RiskSection.tsx`, `AttendanceSection.tsx`, `StudyTimeSetting.tsx`, `GuidanceFlagsSection.tsx`, `ClassSettings.module.css`. Ảnh trước: `teacher__class_settings`.

**Một cách lưu cho cả trang: sửa là lưu.**

| Điều khiển | Lưu khi |
| --- | --- |
| Công tắc, bộ chọn phân đoạn, ô ngày | đổi là đưa ngay vào hàng đợi lưu |
| Thanh trượt | 400 ms sau lần kéo cuối |
| Ô số, ô chữ | rời ô, hoặc 800 ms sau phím cuối; giá trị sai thì **không gửi**, lỗi hiện tại ô |

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S07-1 (F-67) | «Cài đặt tham gia» có nút «Lưu cài đặt», mục khác tự lưu | bỏ biểu mẫu, bỏ nút và dòng «Đã lưu cài đặt.»; từng dòng dùng `SettingRow` với `status` | K9 cho mọi dòng |
| S07-2 | `PUT /join-settings` gửi cả bộ năm trường; đổi `key` theo `version` làm mất nháp | Giữ API. Tách bản máy chủ và nháp từng dòng; giữ khoá form theo lớp, không theo `version`. Khi ghi, ghép trường hợp lệ đã chọn lưu lên bản máy chủ mới nhất. Trường đang nhập sai không được gửi; bản máy chủ và giá trị của dòng khác không đổi. Một dòng lưu xong không làm mất chữ hoặc focus ở dòng khác. | Gõ sĩ số «abc» trong lúc lưu tên miền; trả lần lượt `200` và `409`: không gửi giá trị sai, GET vẫn ra sĩ số cũ, «abc» và focus còn. |
| S07-3 (P-11-229, P-11-319) | `join-settings` và `settings` cùng ghi `courses.version` | Hai đích giữ riêng nháp, debounce và lỗi. Tuần tự PUT giữa hai đích: mỗi lớp tối đa một PUT đang chạy. Chỉ chuyển phiên bản thật từ phản hồi thành công của chính trang sang đích kia khi cùng lớp và base của đích kia bằng phiên bản dùng để gửi PUT vừa thành công. Không đoán `version + 1`, không nâng base sau lỗi, mất ACK hoặc `409`; S07-4 giữ nguyên cho từng đích. Gộp thay đổi hợp lệ chưa gửi cùng `/settings` vào một PUT kế. «Học từ lần sửa» giữ API riêng và «Hoàn tác». | Giữ PUT đầu, đổi ba mục cùng `/settings`: PUT kế gộp đủ, dùng phiên bản vừa nhận và GET khớp. Kiểm cả `join-settings → settings` và `settings → join-settings` không tự `409`; người khác ghi xen thì `409` theo đúng đích. Đổi lớp không mang version hay nháp lớp cũ sang. |
| S07-4 (P-11-228, P-11-323) | `409` do xung đột và `409` do luật nghiệp vụ | Chỉ `409 VERSION_CONFLICT` là xung đột. Mục tham gia: «Giữ thay đổi của tôi» chỉ ghép trường xung đột vào bản mới nhất; «Dùng bản mới» chỉ bỏ nháp của trường đó. Sau xung đột `/settings`, GET lỗi thì giữ nháp, báo lỗi tại dòng và «Thử lại» chỉ gọi GET, không tự gửi PUT. Chỉ khi GET thành công và bản mới đã nạp mới báo «Vừa có người đổi. Đã nạp lại giá trị mới.». Với `409` nghiệp vụ, giữ lý do và điều kiện khoá hiện có, không tự gửi lại. Không ghi đè nháp dòng khác; `422`/`500` theo US-UIR-07 AC4. | Xung đột một trường không làm mất nháp dòng khác. GET lỗi: không báo đã nạp, giữ chữ, «Thử lại» chỉ GET. `COURSE_HAS_STUDENTS`: báo lý do lớp đã có sinh viên, không báo có người sửa và không tự gửi lại. |
| S07-5 (P-11-229, P-11-323) | Rời trang khi còn thay đổi chưa ghi | Khi đổi màn/lớp trong ứng dụng, đưa nháp hợp lệ chưa hết mốc 400/800 ms vào hàng đợi lớp cũ và đợi ghi xong. Lỗi, nháp sai, GET sau `409` chưa nạp được hoặc nháp bán kính mất hay lệch tọa độ: giữ chữ, báo tại dòng và chặn rời trong ứng dụng. Các dòng hợp lệ khác vẫn lưu riêng khi chỉ nháp bán kính bị chặn. Rời trang hoặc tải lại bằng trình duyệt khi còn thay đổi chưa ghi: xác nhận bằng `beforeunload`. Không hứa khôi phục nếu người dùng vẫn chọn rời. | Vừa gõ đã đổi lớp: chỉ lưu vào lớp cũ rồi mới chuyển. GET lỗi hoặc nháp bán kính mất hay lệch tọa độ: ở lại. Tải lại lúc đang chờ: có hộp xác nhận; chọn ở lại, đợi hết hàng, GET khớp. |
| S07-6 (F-12, F-68) | Công tắc không thẳng cột | mọi dòng là `SettingRow`; mỗi nhóm một `Section` | mép phải của mọi điều khiển trùng nhau, sai ≤ 1 px |
| S07-7 (P-11-253) | «Để trống nếu không giới hạn.» hai lần | xoá; placeholder «Không giới hạn» chỉ ở sĩ số; ô ngày: thêm nút chữ «Bỏ hạn» chỉ hiện khi đã có ngày | |
| S07-8 (F-32, P-11-253) | «Ví dụ ptit.edu.vn. …» | placeholder tên miền `truong.edu.vn` | |
| S07-9 | «Học từ lần sửa»: chữ «Bật / Tắt» cạnh công tắc | xoá; dòng «Hoàn tác» giữ | |
| S07-10 (F-13) | Thanh trượt đỏ | `Range`; giá trị bên phải («3 buổi», «70 %»). Thanh ngưỡng giữ hai nhãn đầu mút «Ít chuyển», «Chuyển nhiều» | |
| S07-11 | Mã tham gia | giữ cỡ và giãn chữ; «Sao chép mã» là nút phụ, «Tạo lại mã» là nút chữ trơn; màn này **không có** nút đỏ | |
| S07-12 | Trợ giảng | mọi điều khiển khoá; câu «Chỉ giảng viên được thay đổi.» hiện **một lần**, đầu mục tham gia | không `PUT` nào |

**Điều kiện của ACK (P-11-322):** phiên bản dùng để chuyển base ở S07-3 phải thuộc chính giao dịch đã ghi, cùng phần cài đặt trong body và `ETag`. `PUT /settings` dựng `Detail` bằng queries của tx trước commit; chỉ trả `200` sau commit thành công. `409 VERSION_CONFLICT` đọc `current` và version trong tx đang giữ khoá, không dùng pool để đọc lại. Không đổi hợp đồng API hoặc quyền; FE không đoán `+N` từ số nhóm cài đặt. Áp PR backend riêng trước UI PR-07.

**Vị trí và bán kính (S07-4/5, P-11-323).** Mỗi nháp bán kính giữ cặp `(lat, lng)` đã lưu tại lúc nhập; cặp này không tự đổi theo bản máy chủ. So cả hai thành phần khi đồng bộ, xử lý xung đột, chuyển base, ghép nháp và ngay trước khi gửi PUT. Cùng cặp thì vẫn lưu theo luồng thường. Thiếu tọa độ hoặc khác chỉ một thành phần cũng chặn nháp: giữ nguyên chữ, không gửi giá trị nháp kể cả trong PUT của dòng khác, không báo nháp đã lưu hay đã bị bỏ. Chặn rời theo S07-5; dòng hợp lệ khác vẫn lưu riêng.

Không cho đổi vị trí khi nháp bán kính còn chờ ghi, kể cả chưa hết debounce; khi nháp đã bị chặn vì mất hay lệch vị trí, vẫn cho chọn lại. Không ghép chung hai thay đổi vị trí và nháp bán kính. Ba pha của nháp bị chặn:

| Pha | Hiện ở ô bán kính |
| --- | --- |
| Cần chọn vị trí | Lỗi «Chọn vị trí trước khi lưu bán kính.» tại ô, có «Bỏ thay đổi». |
| Đang lấy/đổi vị trí, chưa có ACK | Khóa nhập, gắn lý do «Đang lưu vị trí.» vào ô, không hiện lỗi yêu cầu chọn, không thêm dòng riêng. «Bỏ thay đổi» vẫn dùng được. |
| ACK đúng lượt chọn lại, khớp cặp mới nhất đã biết | Chỉ còn hai lối «Giữ bán kính» và «Bỏ thay đổi», không còn lỗi vị trí, không báo «Đã lưu» cho bán kính. Hai nút cạnh nhau nếu đủ chỗ ở 390 px. |

ACK muộn không mở lối giữ nếu GET mới hơn đã đổi cặp. Chỉ khi người dùng chọn «Giữ bán kính» mới dùng cặp vừa xác nhận cho lần lưu nháp; không tự gửi khi ACK vị trí về. «Bỏ thay đổi» dùng được ngay và chỉ bỏ nháp bán kính; phản hồi muộn không được khôi phục nháp. Khi đang lấy/đổi vị trí cả ngoài luồng nháp bị chặn, vẫn khóa ô bán kính đến ACK.

Khi không còn nháp, cặp tọa độ hiện hành hợp lệ và không còn lượt lấy/lưu vị trí đang chờ hay lỗi cần xử lý, cho nhập bán kính mới theo cặp hiện hành. Áp dụng cả sau «Bỏ thay đổi» và khi không có nháp từ đầu. Cặp mới từ GET không phải ACK của lượt chọn, không mở «Giữ bán kính», không hồi hay gửi nháp cũ. Một ACK muộn không được giữ ô khóa khi đã về trạng thái sạch, cũng không được thay cặp mới hơn đã biết.

Giữ: tooltip của «Cần giảng viên duyệt» (nói hệ quả), câu «Lớp này kiểm tra vị trí khi điểm danh.» (thông báo theo luật), hộp xác nhận tạo lại mã, «Dùng lại nội dung từ lớp khác».

### 6.6 PR-08: Nhật ký

Tệp: `admin/AdminAudit.tsx`, **mới** `admin/auditLabels.ts`, `admin.module.css`. Ảnh trước: `admin__admin_audit`.

[Bảng chữ cho các mã hành động đang được backend ghi](AUDIT-LABELS.md) để điền nhãn vào PR-08, gồm cả mã ghép động.

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S08-1 (F-95, P-11-232) | `llm_request`, `VIEW_DETAIL`, `changed_fields` dạng mã | Dùng nhãn trong bảng. Với «Việc», tra mã đầy đủ trong [Bảng chữ Nhật ký](AUDIT-LABELS.md) trước, rồi tra hậu tố theo bảng chung. Mã lạ vẫn hiện nguyên dạng, chữ đơn cách, chỉ trên màn quản trị. | Mã đã biết ra chữ Việt; `x_y` ra `x_y`. |
| S08-2 | Cột «Thực thể», «Khoá đổi» | đầu cột: Thời điểm · Người · Đối tượng · Việc · Mục đã đổi | |
| S08-3 (F-96, P-11-232) | Giờ có giây | Mặc định `formatWhen`. Khi focus hoặc chạm, hiện đủ ngày và giờ Việt Nam dạng «21/09/2026 · 09:20:07», không chỉ ở `title`. Không mở menu lọc khi xem giờ. | Tab và chạm ở 390 cho cùng giờ Việt Nam, kể cả khi máy ở múi giờ khác. |
| S08-4 (F-96) | Ô «Thực thể» gõ mã | `Select` «Đối tượng», 11 nhóm theo bảng, mục đầu «Mọi đối tượng». API nhận **một** `entity`, nên mục chọn là từng đối tượng, gom bằng `<optgroup>` | chọn «Bài nộp» gửi `entity=submissions` |
| S08-5 (F-20) | Tên người là nút nhỏ trong ô | Tên là chữ. Chỉ hàng có ID người thao tác mới có «Chỉ xem người này» trong «⋯». Nút gỡ lọc giữ «Người: …». | Hàng hệ thống không có ID thì không có mục lọc theo người; vùng bấm ≥ 32, cảm ứng ≥ 44. |
| S08-6 (P-11-298) | Điện thoại cuộn ngang | Danh sách: dòng 1 «{Việc} · {Đối tượng}». Dòng 2 giữ nhãn theo 5.3: ngăn «Người: …» và «Thời điểm: …» bằng khoảng cách theo token, không dùng dấu «·» giữa hai cụm. Giữ dấu «·» giữa tên và vai trò. «Mục đã đổi» dòng 3, cắt 2 dòng. | 390 không tràn; khi dòng 2 ngắt, không có dấu «·» treo giữa hai cụm. |
| S08-7 (P-11-231) | Mỗi GET danh sách ghi một dòng `VIEW_LIST` | Giữ dữ liệu còn mới trong 60 giây. Nếu quay lại cùng bộ lọc trong thời gian đó, dùng lại dữ liệu và mốc thời gian đã tải. Không gọi thêm để vẽ menu, xem giờ hay hiện nhãn. Vẫn gọi khi cần tải trang sau hoặc thử lại. | Trong 60 giây, thử A → B → A riêng cho khoảng thời gian, đối tượng và người. B chưa có dữ liệu: một GET và một `VIEW_LIST`; về A không thêm. |

Không làm: ghi tên người bị tác động, gộp hàng giống nhau (Q-UI-10).

**Đối tượng** (`entity`):

| Nhóm | Mã → chữ |
| --- | --- |
| Lớp học | `course` Lớp · `class_sessions` Buổi học · `enrollment` Thành viên lớp · `forms_imports` Nhập từ biểu mẫu · `calendar_event` Sự kiện lịch |
| Điểm danh | `attendance` Điểm danh · `checkin_window` Vòng điểm danh · `attendance_checkin` Lượt điểm danh bằng mã · `participation` Điểm cộng |
| Sinh viên | `student_profile` Hồ sơ sinh viên · `student_observation` Ghi chú quan sát · `outreach` Tin nhắn cho sinh viên |
| Bài tập | `assignments` Bài tập · `submissions` Bài nộp · `grading_results` Kết quả chấm · `grade_appeals` Yêu cầu xem lại điểm · `course_guidance_flags` Học từ lần sửa · `grading_guidance_items` Gợi ý chấm |
| Sổ điểm | `gradebook` Sổ điểm · `grade_schemes` Công thức điểm · `grade_items` Cột điểm · `grade_entries` Ô điểm · `grade_imports` Lần nhập điểm |
| Bài thi | `exam` Bài thi · `exam_attempt` Lượt làm bài · `exam_item` Câu trong đề · `exam_appeal` Phúc khảo · `question` Câu hỏi · `similarity_report` So trùng bài |
| Hỏi đáp | `forum_thread` Câu hỏi công khai · `forum_post` Bài trả lời · `escalation_ticket` Yêu cầu hỗ trợ |
| Tài liệu | `document` Tài liệu · `document_chunk` Đoạn tài liệu |
| Tài khoản | `user` Người dùng · `auth_session` Phiên đăng nhập |
| AI | `llm_provider` Nhà cung cấp AI · `llm_route` Mô hình theo tác vụ · `llm_budget` Ngân sách AI · `llm_request` Yêu cầu AI · `decision_gate` Quyết định nhanh · `course_decision_gate` Quyết định nhanh của lớp · `grading_regression_cases` Ca kiểm thử hồi quy |
| Hệ thống | `integration_configs` Tích hợp · `audit_log` Nhật ký |

Hai mã `calendar_event` và `grading_regression_cases` là hai mục chọn trong nhóm đã có; không tăng số nhóm (P-11-255).

**Việc** (`action`). Tra theo thứ tự: (1) mã đầy đủ trong [Bảng chữ Nhật ký](AUDIT-LABELS.md); (2) phần sau dấu chấm cuối, không phân biệt hoa thường, trong bảng chung dưới đây; (3) hiện nguyên mã trên màn quản trị.

| Bảng chung | |
| --- | --- |
| `create`, `created` Thêm · `update`, `patch`, `edit` Sửa · `delete` Xoá · `set`, `put` Đặt · `test` Kiểm tra · `publish` Công bố · `send` Gửi | `confirm` Xác nhận · `finalize` Chốt · `unlock` Mở khoá · `import` Nhập · `export` Xuất · `match` Khớp bài · `dismiss` Bỏ qua · `undismiss` Đưa lại |
| `view`, `view_detail` Xem · `view_list` Xem danh sách · `view_observations` Xem ghi chú · `generate` Tạo lịch · `clone` Nhân bản · `items` Đổi câu trong đề · `rubric` Sửa tiêu chí · `set_tags` Gắn thẻ | `schedule` Lên lịch · `unschedule` Huỷ lịch · `extend` Gia hạn · `hold` Giữ công bố · `regrade` Chấm lại · `item_override` Sửa điểm một câu · `score_adjust` Điều chỉnh điểm · `answer`, `answered` Trả lời |
| `review` Duyệt · `archive` Lưu trữ · `approve` Duyệt · `reject` Loại · `hide` Ẩn · `unhide` Hiện lại · `auto_hide` Tự ẩn · `dismiss_reports` Bỏ qua báo cáo | `open` Mở · `headcount` Nhập số đầu người · `clear_flags` Bỏ cờ · `apply` Áp dụng · `claimed` Nhận xử lý · `released` Trả lại · `dismissed` Đóng · `autoclosed` Tự đóng |

**Mục đã đổi** (`changed_fields`): bỏ `version` trước khi đếm. Hiện tối đa 4 mục; nếu còn mục chưa hiện, thêm «+N» với N là số mục còn lại (P-11-232). `title` tiêu đề · `status` trạng thái · `role` vai trò · `due_at` hạn nộp · `closes_at` giờ đóng · `points` điểm cộng · `items` câu hỏi · `hidden` ẩn · `pinned` ghim · `enabled` bật · `reason` lý do · `headcount` số đầu người · `round` vòng · `minutes` số phút · `capacity` sĩ số · `expires_at` hạn · `require_approval` cần duyệt · `allowed_email_domain` tên miền · `student_id` sinh viên · `assignment_id` bài tập · `semester` học kỳ · `class_code` mã lớp · `teacher` giảng viên · `tas` trợ giảng. Khoá khác hiện nguyên mã.

### 6.7 PR-09: Khung ứng dụng và Hôm nay

**Khung ứng dụng**: `shared/shell/AppShell.{tsx,module.css}`, `nav.ts`. Ảnh trước: mọi ảnh, rõ nhất `admin__home__mobile`.

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S09-1 (F-33) | Mục chọn: nền hồng, vạch đỏ, icon đỏ | nền `surface-strong`, chữ mực 500, icon mực, **không vạch**; rê: nền `surface-subtle` | `aria-current="page"` giữ; phân biệt được khi ảnh thang xám |
| S09-2 (F-33) | Nhãn nhóm 12 | 13 / 500 `ink-3`; khoảng trên nhóm 16 | 16 mục vừa 1440 × 900, không cuộn |
| S09-3 (F-24, F-103) | «Toàn hệ thống · INT1006» hai dòng ở 390 | «Toàn hệ thống», một dòng, dài thì `…` (bỏ mã môn là N-4) | thanh trên cao 56 ở 360 và 390 với cỡ chữ mặc định; ở 200% giữ ngoại lệ S09-4 (P-11-235) |
| S09-4 (F-24) | Nhãn thanh đáy ADMIN xuống dòng ở màn hẹp | Thanh đáy dùng «Quan sát», «Cấu hình»; thanh bên giữ nhãn đầy đủ. Không đổi thứ tự, URL hay quyền. | Ở 360 và 390 px, nhãn đáy vừa một dòng với cỡ chữ mặc định; chữ 200 % vẫn cho xuống dòng (DEF-R10.8-07). |
| S09-5 | Mục đáy đang chọn: vạch và icon đỏ | bỏ vạch; icon và chữ mực, chữ 500 | |
| S09-6 | Số việc trên thanh bên đỏ | mực; số trên chuông và trên thanh đáy giữ đỏ (chưa đọc) | |

Không đổi: số mục, thứ tự, nhóm «Hệ thống», mục «Điểm danh» của sinh viên, bộ chọn lớp, `Ctrl/⌘ K`.

**Hôm nay của giảng viên, trợ giảng**: `today/StaffToday.tsx`, `TodayActions.tsx`, `Today.module.css`. Ảnh trước: `teacher__home`, `ta__home`.

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S09-7 (F-09, F-45; P-11-234, P-11-256) | Mọi hàng có nút, nhãn lẫn lộn, chữ «Mở» | Giữ thứ tự. Việc đầu tiên có đích, kể cả nhóm «Gấp», nhận nút chính; bỏ qua hàng thiết lập. Các hàng có đích còn lại có một liên kết phủ và `›`; hàng không có đích không có nút mở. Hàng thiết lập giữ S09-8. Không còn việc đủ điều kiện thì không có nút chính. | Thử hàng thiết lập hoặc không đích đứng đầu, và danh sách chỉ có hàng thiết lập. |
| S09-8 (F-27) | Hàng «thiết lập lớp» có nút phụ trong hàng | **Làm ở PR-03** (P-11-202): tiêu đề là liên kết riêng. «Xem 4 bước», «Bỏ qua» và khối chứa các liên kết bước nằm ngoài liên kết của hàng. Phủ vùng trống, không phủ lên điều khiển hay khối bước. | Tab/Enter trên nút chỉ mở khối; chọn từng bước chỉ đi tới URL của bước, không đi URL cha. K3, K5. |
| S09-9 (F-14, F-46) | Chín việc cùng trọng lượng | khoảng giữa nhóm 32; chấm chỉ ở nhóm «Gấp» (đỏ: quá hạn, hổ phách: cao) | |
| S09-10 (F-47) | Hai cột đều có khung | cột phải bỏ `Panel`, để hai `PanelSection` thẳng trên trang; `< 1100` nằm dưới danh sách | |
| S09-11 (P-11-234, P-11-325) | Danh sách việc rỗng còn khung và dòng «Bạn đã xử lý hết việc» | Sau GET thành công, 0 việc: tiêu đề «Không có việc cần xử lý hôm nay», không dấu chấm cuối, không khung việc rỗng. «Sắp tới» và «Lớp cần chú ý» vẫn hiện nếu có dữ liệu. Giữ lối báo lỗi và «Thử lại». | Kiểm rỗng toàn trang, rỗng việc nhưng cột phụ có dữ liệu, và 500 → «Thử lại» đúng một GET. |

Nhãn của nút chính (`CTA`), thêm cho đủ; loại lạ thì «Xem»:

| Loại | Nhãn | Loại | Nhãn |
| --- | --- | --- | --- |
| `SESSION_UNMARKED` | Điểm danh | `EXAM_APPEAL` | Xem phúc khảo |
| `CHECKIN_REVIEW` | Xem lượt cần xem | `EXAM_SIMILARITY` | Xem bài trùng |
| `AI_CONFIRM` | Xem câu trả lời | `EXAM_GRADE_ERROR` | Xem bài lỗi |
| `POST_REPORTED` | Xem bài bị báo cáo | `EXAM_PUBLISH_HOLD` | Xem bài thi |
| `QUESTION_REVIEW` | Duyệt câu hỏi | `GRADE_SCHEME_UNCONFIRMED` | Xem công thức |
| `GUIDANCE_PENDING`, `GUIDANCE_STALE` | Xem gợi ý chấm | `STUDENT_ATTENTION` | Xem sinh viên |
| `STAFF_ANSWER_UNREAD` (sinh viên) | Xem trả lời | `DEAD_LETTER` | Xem việc lỗi |
| `COURSE_TICKETS_STALLED` | Mở hộp thư | các loại đã có | giữ nhãn cũ |

**Hôm nay của quản trị**: `today/AdminToday.tsx`. Ảnh trước: `admin__home`.

| # | Sửa |
| --- | --- |
| S09-12 (F-86) | Không có việc: tiêu đề «Không có việc cần xử lý hôm nay» và **không** có khung hay câu thứ hai dưới nó. Bỏ meta «việc của hệ thống». Có việc: cùng luật S09-7 |

**Hôm nay của sinh viên**: `today/StudentToday.tsx`, `join/JoinScreen.tsx`. Ảnh trước: `student__home`, `newstudent__home`.

| # | Lỗi | Sửa thành |
| --- | --- | --- |
| S09-13 (F-70) | Chấm ở mọi hàng | chỉ khi `tone` đỏ hoặc hổ phách. «Đang diễn ra» là chữ xanh |
| S09-14 (F-71, P-11-325) | Placeholder `AN7K2MQ`, câu «Mã gồm 7 chữ và số.» | Giữ ô nhập mã ngay trên Hôm nay, placeholder `Ví dụ: ABC2345` và câu C-1; không thêm nút dẫn tới một màn nhập mã thứ hai. Giữ thứ tự xác minh email và luồng xem trước. |
| S09-15 | `/join`: dòng trợ giúp «7 ký tự, không có 0, O, 1, I, L.» | thay bằng câu C-1; gõ ký tự không hợp lệ thì hệ thống bỏ như hiện nay; mã sai báo lỗi tại ô |
| S09-16 (F-69) | Lời chào nhỏ | theo token mới; không đổi bố cục |

**S09-17 — Trang lỗi (`app/error.tsx`, P-11-214, P-11-235, P-11-257):** bỏ nút «Đặt lại dữ liệu demo». Với lỗi của cùng đường dẫn, chỉ tự phục hồi một lần. Dấu trong `sessionStorage` phải phân biệt được đường dẫn nhưng không ghi đường dẫn, token hoặc mã mời dạng thô vào DOM hay kho lưu trữ. Xoá dấu khi tải thành công hoặc thực sự rời màn, kể cả khi chuyển sang document khác. Chờ quá 10 giây, ẩn tab rồi mở lại, hoặc bấm «Thử lại» mà vẫn lỗi trên đường dẫn đó không cấp thêm lượt tự phục hồi. Khi tải được, trở lại màn đang mở; nếu còn lỗi, «Trang này gặp sự cố» chỉ có «Thử lại» và «Về Hôm nay». Kiểm theo §6.14.

### 6.8 PR-10: Các màn còn lại của giảng viên, trợ giảng

Một PR lớn, được tách thành **ba PR con** theo nhóm, vì không chạm tệp của nhau:

**10a: Sinh viên, Chấm bài, Bài thi, Ngân hàng câu hỏi**

| # | Màn, tệp | Lỗi | Sửa thành | Ảnh trước |
| --- | --- | --- | --- | --- |
| S10-1 (F-51) | `students/RealStudents.tsx` | «0 · +0,00», «100 phút · 0 câu hỏi» gộp một ô | tách: Phát biểu (số lần) · Điểm cộng · Phút học · Câu hỏi; số canh phải, 0 hiện «0», không đo thì «—». `title` ở đầu cột «Phút học»: «7 ngày gần nhất»; «Câu hỏi»: «Tuần trước». Bài đăng: bỏ khỏi bảng, có ở hồ sơ | `teacher__students` |
| S10-2 (F-52) | như trên | chip lọc dạt phải | chip đứng ngay sau ô tìm, cách 12 | như trên |
| S10-3 (F-50, P-11-324) | như trên | khung cuộn 560 | `rowHref` + ảo hoá theo trang làm ở PR-03 (P-11-190); PR-10a chỉ soát lại sau khi đổi cột/lọc. Giữ bảng `mobile="scroll"`: cuộn dọc cùng trang, ngang trong `data-scroll-x` khi bảng rộng hơn khung; không đổi thành danh sách hay làm tràn trang. | như trên |
| S10-4 (F-57) | `grading/QueueTab.tsx` | «Đã công bố» lặp; liên kết «Duyệt» cuối hàng; khung cuộn 560 | Bỏ liên kết «Duyệt» trùng, dùng đích của hàng và cuộn cùng trang ở PR-03 (P-11-190). PR-10a chỉ ẩn trạng thái «Đã công bố». | `teacher__grading` |
| S10-5 (F-18, P-11-247) | `assignments/AssignmentsTab.tsx`, `grading/UnmatchedTab.tsx` | liên kết, nút trong ô đầu | **PR-03** thực hiện: ô đầu là chữ, `rowHref` / `onRowClick`; giữ liên kết sâu của tab Bài tập; lối mở tệp gốc chuyển vào ngăn kéo hoặc menu «⋯». Quét hai tab ở 390 px: không còn `nested-interactive`. **PR-10a** chỉ soát lại. | `teacher__assignments` |
| S10-6 (F-58, P-11-236) | `questions/QuestionBank.tsx` | 5 ô chọn và ô tìm trải ngang | Nút «Bộ lọc» mở `Popover` (`< 720`: `Drawer`) cho 5 bộ lọc: trạng thái duyệt, loại, độ khó, nguồn, chủ đề. Bộ lọc đang áp có chip «×». Ô tìm lưu trên URL nhưng không tính là chip. Từ hai chip có «Bỏ lọc»: xoá 5 bộ lọc, giữ chữ tìm và tham số khác. Giữ lối mở bằng `review_status`; tải lại, Back và Forward đọc lại từ URL. Dùng truy vấn danh sách hiện có. | `teacher__questions` |
| S10-7 | như trên | nút «Xem thêm» riêng, ô tích 16 px | `pagination`; cả ô cột là vùng bấm | như trên |
| S10-8 (F-59, P-11-324) | `exam/ExamsHome.tsx` (Staff) | cột hẹp, «Xem kết quả» trôi phải | Staff: `kind="work"`; hàng là liên kết có `›`; bỏ chữ «Xem kết quả»; ngày `formatFull`. Giữ các nhóm, một Panel mỗi nhóm có dữ liệu và một Panel khi rỗng; không lặp nút «Tạo bài thi» ở trạng thái rỗng. Sinh viên giữ `read`, nhóm và Panel như cũ. | `teacher__exams` |
| S10-9 | `exam/results/ResultsPage.tsx`, `similarity/SimilarityPage.tsx` | khung cuộn 520; tên tiêu đề dài | cuộn cùng trang; ngày theo 4.2 | dev chụp |

**10b: Sổ điểm, Tài liệu, Lịch**

| # | Màn, tệp | Lỗi | Sửa thành | Ảnh trước |
| --- | --- | --- | --- | --- |
| S10-10 (F-56, P-11-237, P-11-259) | `gradebook/Gradebook.tsx` | chưa có bản công thức, dù đã có quy chế | `NO_POLICY` hoặc `NOT_EXTRACTED`: một khối rỗng «Chưa có công thức điểm». Giảng viên có «Thiết lập công thức», trợ giảng không có nút. Không có dải cảnh báo, nút «Xem công thức» hay «Chốt điểm». | `teacher__gradebook` |
| S10-11 (P-11-237, P-11-259) | như trên | đã có bản công thức nhưng chưa xác nhận | Xét trạng thái công thức, không dùng `gradebook.scheme: null` để suy ra chưa có nháp. Có bản nháp chưa xác nhận thì hiện dải «Công thức điểm chưa xác nhận». Giảng viên có liên kết «Xác nhận công thức» sang màn công thức, không xác nhận ngay; «Chốt điểm» khoá có lý do. Trợ giảng chỉ có «Xem công thức» trong dải để đọc, không có lệnh xác nhận hoặc chốt. Không lặp «Xem công thức» ở đầu trang. | |
| S10-12 | `Gradebook.module.css` `.missLink, .cellOff, .drift` | chữ `--ep-amber` chỉ đạt 3,6 | `--ep-amber-text` | |
| S10-13 | bảng | – | **giữ** khung cuộn hai chiều riêng (Q-UI-12), đầu bảng và cột tên dính; `gradebook.spec.ts:398–417` giữ nguyên | |
| S10-14 | `gradebook/GradeScheme.tsx` | khối đang chọn có vạch đỏ, đoạn trích nền hồng | nền `surface-strong`; đoạn trích `yellow-soft` | `teacher__gradebook_scheme` |
| S10-15 (F-61, P-11-238/310) | `documents/RealDocuments.tsx` | hai khung; vùng thả trùng nút | Một khung. Chỉ khi kéo tệp vào vùng nội dung Tài liệu, hiện lớp phủ viền đứt `ink` và chữ «Thả tệp để tải lên». Không bắt kéo chữ, liên kết hoặc kéo ngoài màn. Nút «Tải tài liệu lên» mở trình chọn; `data-part="dropzone"` chuyển sang vùng nội dung. Tải chung và thả dùng cùng quyền, kiểm loại/cỡ và hàng đợi, mặc định Bài giảng. «Tải quy chế môn học» mở trình chọn với loại Quy chế môn học riêng cho lượt đó; lượt chung sau vẫn mặc định Bài giảng kể cả vừa huỷ trình chọn. Thả một lần không tải lặp; tệp sai không gọi upload. | `teacher__documents` |
| S10-16 (F-62) | như trên | mỗi hàng một ô chọn, hai công tắc | Cột chữ: Loại · Tuần · Trợ lý AI («Dùng» / «Không») · Sinh viên («Hiện» / «Ẩn») · Trạng thái (chỉ khi khác «Sẵn sàng») · Cập nhật. Menu «⋯»: «Đổi loại» (menu con), «Ngừng dùng cho Trợ lý AI» / «Dùng cho Trợ lý AI», «Ẩn với sinh viên» / «Hiện cho sinh viên», rồi các mục cũ. Giữ quyền **từng lệnh** theo ghi chú dưới; khi khoá, nêu lý do. «Hoàn tác» dùng `version` của phản hồi vừa nhận. | |
| S10-17 | như trên | `ANSWER_KEY` có hai dòng dưới tên | giữ nguyên văn (DESIGN §14.14), gộp một dòng ngăn bằng « · » | |
| S10-18 | như trên | bấm tên mở ngăn đoạn | `onRowClick`; ô tên là chữ | |
| S10-19 (F-63) | `calendar/RealCalendar.tsx`, `Calendar.module.css` | ba nút, cột hôm nay nền hồng | nút chính giữ «Tạo lịch buổi học»; «Thêm sự kiện» là nút phụ; «Thêm vào lịch» vào menu «⋯». Hôm nay: bỏ nền, **số ngày trong vòng tròn mực 28 px chữ trắng**, kèm `aria-current="date"`. Tháng: chip sự kiện cắt một dòng có `title` | `teacher__calendar` |

S10-16: ở lớp gốc, các lệnh giữ quyền và điều kiện trạng thái cũ. Với đáp án ở lớp gốc, khoá **chỉ** lệnh bật hiển thị cho sinh viên, không khoá đổi loại hoặc cả menu. Ở lớp nhận tài liệu chia sẻ, không cho đổi loại, cờ dùng cho AI, hiển thị, thử lại, lập chỉ mục lại hay xoá; lệnh bị khoá ghi «Chỉ đổi được ở lớp gốc» nếu có trong menu. Kiểm vào/thoát menu con bằng phím, lệnh khoá không phát PATCH và «Hoàn tác» dùng đúng version mới.

P-11-329: `READY` giữ hàng và ô Trạng thái rỗng, không hiện chữ «Sẵn sàng»; không đổi polling. `MenuList` hỗ trợ một tầng menu con theo S10-16. `PageHeader` của Lịch giữ nút «⋯» mở mục ICS ở 375 px theo S10-19. Giữ mặc định của caller khác, kiểm hồi quy bàn phím, lý do khóa và quyền.

**10c: Thành viên, Lỗ hổng kiến thức, Số liệu, Hộp thư**

| # | Màn, tệp | Lỗi | Sửa thành | Ảnh trước |
| --- | --- | --- | --- | --- |
| S10-20 (F-66, P-11-271) | `members/MembersView.tsx` | «Danh sách lớp» lặp | Chỉ hiện cột «Vào lớp» khi trong các hàng đã tải của bảng đang xem có hàng không thuộc `ROSTER`. Ô `ROSTER` để trống; giữ «Bằng mã» và «Được gán». Tính lại khi tải thêm, đổi lọc hoặc đổi tab. Không thêm truy vấn dò cột hay nút «Tải thêm». | `teacher__class_members` |
| S10-21 (F-29) | `insights/KnowledgeGap.tsx`, `TopicForms.tsx` | chữ «thread», vạch `red-soft` | «Ghim câu hỏi cho lớp», «Đã đăng và ghim câu hỏi.»; vạch `rule`; ngày theo 4.2 (hai câu test ngày thuộc PR-02). | `teacher__insights` |
| S10-22 (P-11-272) | như trên | khối «Đang tạo báo cáo» là một khung riêng | Giữ câu chỉ giai đoạn trong một dòng `role="status"` ngay dưới bộ chọn kỳ; không khung, không tiêu đề riêng. | |
| S10-23 (F-64, F-65, P-11-273/288/311) | `analytics/ExamStats.tsx` | màn thật đã bỏ tab cấp trang (#47) | Giữ «Theo bài / Theo tuần», không thêm tab. Phân bố và xu hướng có khung riêng, không khung ngoài hay lồng `Panel`; thanh phân bố `ink-2`. Ở 1440, rút gọn hoặc thưa nhãn trục xu hướng để không chồng khi tên bài dài; trỏ/chạm xem tên đủ. Ở 390, bảng «Câu sai nhiều nhất» theo mẫu hẹp §5.3, không cuộn ngang. UI chỉ hiện `wrong_rate > 0` theo số gốc API trả về, trước khi làm tròn %. Giữ API, thứ tự, con trỏ, liên kết AC4 và ca hiện có; không thêm nguồn đếm cho câu CODE có tỷ lệ trả về bằng 0. Không còn câu phù hợp thì chỉ khối này hiện «Chưa có câu nào cần chú ý». | `teacher__analytics` |
| S10-24 (F-49) | `inbox/RealInbox.tsx`, `KnowledgeBox.tsx` | bộ lọc đen, khối rỗng giữa khung | theo 5.7, 5.8; «Gỡ» là nút `danger`. Không thêm câu. P-11-338: sau `409` đóng xác nhận cũ; phiếu về `OPEN` thì chỉ nhận khi bấm «Nhận», dùng version mới. Đổi lớp không giữ deeplink của phiếu không thuộc lớp đích; giữ lối về danh sách. | `teacher__inbox`, `ta__inbox` |

### 6.9 PR-11: Các màn còn lại của sinh viên

| # | Màn, tệp | Lỗi | Sửa thành | Ảnh trước |
| --- | --- | --- | --- | --- |
| S11-1 (F-76) | `assignments/StudentAssignmentList.tsx` | nút đỏ ở mọi hàng cần nộp | Cả hàng là liên kết có `›`. Xét toàn bộ hàng đã tải của lớp đang xem, kể cả ngoài vùng nhìn; không xét trang chưa tải. Chỉ bài chưa nộp có hạn gần nhất chưa qua (`now ≤ due_at`) có nút chính «Nộp bài»; trùng hạn chọn hàng đứng trước theo thứ tự hiển thị. Không có bài hợp lệ hoặc lớp `ARCHIVED` thì không có nút; giữ liên kết đúng bài và lớp. Sau hạn vẫn mở chi tiết; tính lại nút khi tải thêm thành công, qua hạn hoặc tab hoạt động lại. Qua hạn/hồi tab không gọi GET. Giữ phân trang `limit=50` theo quy tắc dưới đây. | đồng hồ giả; hơn 50 bài; lớp lưu trữ (P-11-342) |
| S11-2 | như trên | hạn nộp | «Hạn Thứ Hai, 21/09 · 14:00 · còn 2 ngày»; quá hạn: chữ đỏ «Quá hạn 1 ngày» | |
| S11-3 (F-77) | `assignments/StudentAssignment.tsx`, `.module.css` | đề 14 px, dòng dài | thân đề 16, rộng tối đa 72ch. Hạn, điểm tối đa, số lần nộp thành `DefinitionList columns={2}` ngay dưới tiêu đề | `student__assignments_<id>` |
| S11-4 (F-77) | như trên | vùng thả nền hồng, trạng thái trôi dưới nút | vùng thả: viền đứt `control-border`, nền trong suốt; đang kéo: viền `ink`, nền `surface-subtle`. Trạng thái nộp đứng cạnh tiêu đề «Bài nộp của bạn» (`PanelSection action`), vẫn `role="status"` | |
| S11-5 | như trên | `font-weight: 680` ở điểm | 600; điểm và tổng giữ nguyên giá trị máy chủ | |
| S11-6 (F-80, P-11-239, P-11-262) | `exam/ExamsHome.tsx` (SV) | «Bạn không làm bài này» cạnh «Đã có điểm» | Nhóm «Đã có điểm»: điểm đã công bố hiện bên phải, dạng «8,5 / 10» 16 / 500; điểm 0 vẫn hiện 0. Không có lượt thì «Không làm bài»; có lượt chưa có điểm thì «Chưa có điểm», chữ `ink-2`. Hàng có đích là liên kết. Toàn trang, kể cả khi gộp lớp, chỉ bài còn làm được sắp hết hạn nhất có nút chính. Dùng hạn của lượt nếu đang làm, giờ đóng bài nếu chưa bắt đầu; bỏ lượt đã hết hạn khỏi lựa chọn nút chính. Trùng hạn hiệu lực thì chọn hàng đứng trước theo thứ tự hiển thị. Giữ tooltip «Đồng hồ chạy ngay khi bấm.» cho «Bắt đầu làm bài». Không đổi DTO/API. | `student__exams` |
| S11-7 (F-81) | `checkin/CheckinScreen.tsx:346` | lớp không dùng mã | khối rỗng «Lớp này không điểm danh bằng mã» + câu C-2 ở `hint` | `student__checkin` |
| S11-8 (F-83, P-11-326) | `library/RealLibrary.tsx` | nhãn PDF to, nút «Xem» lặp | Cả hàng là một liên kết có `›`; bỏ nút «Xem». Dấu `›` thẳng mép giữa hàng có và không có menu. Loại tệp 13 `ink-3` ở dòng phụ; menu «Hỏi Trợ lý AI» chỉ khi `can_ask_ai`. Giữ lọc Loại/Chủ đề/Tuần. | `student__library` |
| S11-9 | `library/RealLibraryDetail.tsx` | nút «Hỏi AI…» | «Hỏi Trợ lý AI» | `student__library_<id>` |
| S11-10 (F-84, P-11-326) | `me/RealMe.tsx` | câu phát biểu có dấu chấm thừa; biểu đồ bằng nhau | Bỏ dấu chấm cuối câu phát biểu. Có mẫu dù mọi tuần đều 0: giữ đúng một dòng «Tuần này: {this_week_minutes} phút». Chỉ vẽ biểu đồ khi các tuần khác nhau. `weeks=[]` và `this_week_minutes=0` mặc định: ẩn khối; nếu máy chủ trả số tuần này dương thật, giữ dòng số, không biểu đồ. Tắt đo giữ «Đang tắt». Giữ gập và trần 1.600 px ở 375 theo US-UX91-20 AC8. | toàn 0, toàn 30, khác nhau, không mẫu/số mặc định, không mẫu/số dương thật |
| S11-11 (F-85, P-11-240) | `settings/security/DevicesSection.tsx` | 11 dòng | «Thiết bị này» đứng đầu, sau đó tối đa 3 phiên khác theo lần dùng cuối, mới trước. Chỉ có nút «Xem tất cả (N)» khi còn phiên ẩn; N là tổng số phiên còn hiệu lực, gồm thiết bị này. Mở tại chỗ. «Thiết bị này» dùng `ink-2`. Nút chữ `danger` «Đăng xuất mọi thiết bị khác» áp cả các phiên ẩn. | `student__settings` |
| S11-12 | `practice/PracticeHistory.tsx`, màn làm bài | dấu đỏ ở câu đang xem, thanh tiến độ | theo 3.2; không đổi bố cục | `student__practice_history` |

**S11-1 — Phân trang (P-11-342).** Dùng `next_cursor` của `GET …/assignments` đúng lớp, giữ `limit=50` và không đổi API. Còn trang thì có một nút phụ «Tải thêm» dưới các nhóm; chỉ gọi trang kế khi bấm, không gửi trùng khi đang tải. Gộp các trang theo ID, giữ nhóm và thứ tự hạn. Nếu tải trang kế lỗi, giữ các hàng và nút «Nộp bài» đã có; «Thử lại» chỉ gọi lại đúng cursor lỗi. Hết cursor thì không còn «Tải thêm». Lớp `ARCHIVED` vẫn phân trang và mở chi tiết, không có nút «Nộp bài» dù còn hạn.

### 6.10 PR-12: Các màn còn lại của quản trị

| # | Màn, tệp | Lỗi | Sửa thành | Ảnh trước |
| --- | --- | --- | --- | --- |
| S12-1 (F-88) | `observability/AdminView.tsx` | «24 giờ qua» là hai dòng chữ nối bằng chấm | `DefinitionList columns={2}`: Yêu cầu · Phản hồi (95 %) · Lỗi · Dự phòng · Chi phí · Chấm bài đang chờ · Chấm bài đang chạy · Lỗi hết lượt thử · Chấm một bài (95 %). Giữ `data-part="obs-today"`, `obs-grading`. Không ô số lớn | `admin__observability` |
| S12-2 (F-89) | như trên | Thành `Toolbar`, dưới tiêu đề «Yêu cầu». Chỉ lọc danh sách yêu cầu, không tải lại tổng quan hay đổi số trong «24 giờ qua» và hàng đợi. | |
| S12-3 (F-87, P-11-302) | như trên | sáu mục, sáu khung | gộp: «24 giờ qua» · «7 ngày qua» (bảng theo ngày rồi bảng chi phí theo tác vụ, hai `PanelSection`) · «Quyết định nhanh» · «Yêu cầu». Với ADMIN, GET thư lỗi thành công nhưng rỗng thì ẩn cả khối «Thư chưa gửi được». Có dữ liệu thì hiện bảng, người nhận vẫn được che. GET lỗi thì hiện lỗi và «Thử lại», không coi là rỗng. Giảng viên không thấy khối này. | |
| S12-4 (F-90, P-11-241) | như trên | Xét rỗng riêng từng khối. «24 giờ qua» vẫn hiện khi có lượt gọi hoặc có bài đang chờ, đang chạy, lỗi hết lượt thử hay có số liệu lượt chấm. «7 ngày qua» xét dữ liệu của chính khối. Tổng quan rỗng không che «Quyết định nhanh» hay «Yêu cầu». Trạng thái rỗng theo 5.8; danh sách «Yêu cầu» dùng `pagination`. | Không có lượt gọi: kiểm riêng có bài chờ, bài đang chạy, bài lỗi hoặc có số liệu lượt chấm. Khi tổng quan rỗng, kiểm hai khối độc lập vẫn hiện dữ liệu. |
| S12-5 | `observability/RequestDrawer.tsx`, màn Quan sát AI của giảng viên | p95, ngày tự định dạng | bảng từ 4.1, ngày 4.2 | `teacher__observability` |
| S12-6 (F-92) | `admin/AdminUsers.tsx` | «Đang dùng» lặp | chỉ hiện «Đã khoá», «Chờ nhận lời mời» | `admin__admin_users` |
| S12-7 (F-93) | như trên | nhãn ô tìm lệch hàng | bỏ nhãn nhìn thấy, `aria-label="Tìm người dùng"`; ô tìm đứng đầu thanh công cụ, bộ chọn vai sau nó | |
| S12-8 (F-94) | như trên | điện thoại: tiền tố, menu lệch | dòng 1 tên; dòng 2 giữ email, vai và «Lần cuối: {thời điểm}»; nhãn theo 5.3. «⋯» góc phải trên; «Gửi lại lời mời» vào menu. | |
| S12-9 (F-91) | `admin/AdminCourses.tsx` | – | chỉ áp token, `pagination`; trạng thái chỉ hiện khi đã lưu trữ | `admin__admin_courses` |
| S12-10 (F-102, P-11-242) | `settings/IntegrationsSettings.tsx`, `settings.module.css` | nút nhỏ, «Bật» xa công tắc | Chỉ IMAP và Teams khi có quyền sửa: `SettingRow` «Bật» đầu khối, ô nhập hai cột, «Lưu» là nút chính, «Kiểm tra kết nối» là nút phụ. IMAP dùng placeholder `imap.truong.edu.vn`. SMTP giữ chỉ đọc, không thêm form hay API. Giữ quyền, các lối thử/đồng bộ hiện có và luật khoá của Teams khi chưa bật. | `admin__settings_integrations`, `teacher__settings_integrations` |

### 6.11 PR-13: Chat riêng (làm sau khi các việc AI đang mở lên `main`)

Tệp: `chat/RealChat.tsx`, `ChatSessionSheet.tsx`, `ChatScreen.module.css`, `RealChat.module.css`, `shared/ui/Composer.*`. Ảnh trước: `student__chat`.

| # | Lỗi | Sửa thành | Kiểm |
| --- | --- | --- | --- |
| S13-1 (F-72) | Khung bao cả hai ngăn | `/chat` không bọc `Panel` ở mọi bề rộng. Không đưa lại `barePanel` hoặc `bareMobile` đã gỡ ở PR-02. Cột phiên nền `surface-subtle`, ngăn bằng kẻ 1 px; cột hội thoại nền trắng. | 1440 và 1100 |
| S13-2 | Phiên đang mở: vạch đỏ | nền `surface-strong`, chữ 500, bỏ vạch, `aria-current` | |
| S13-3 (F-73) | Gợi ý là danh sách có kẻ ngang | Chip **dưới** ô soạn khi phiên còn rỗng: viền `rule`, bo pill, cao 36 (cảm ứng 44), tối đa 3, tự xuống dòng. Chừa đúng chiều cao thực của ô soạn và chip, hoặc đặt trong luồng; không dùng khoảng chừa cố định không tính số dòng. Bấm chỉ điền, không gửi. Giữ `data-part="chat-suggestions"`; có tin thì bỏ chip và không chừa chỗ. | 375 px lúc bàn phím mở, chữ 200% và màn thấp: không che tin hay nút Gửi |
| S13-4 (F-74) | – | giữ nguyên văn «Phiên chat này chỉ bạn đọc được.» | |
| S13-5 | Con trỏ khi AI đang gõ màu đỏ; «Hữu ích» đã chọn màu đỏ | mực | |
| S13-6 | Nút Gửi | giữ đỏ, dùng `--ep-primary` | |
| S13-7 (P-11-244) | – | Giữ hợp đồng Chat, SSE, dừng/thử lại, khoá giờ thi, nháp, khối dữ liệu và ô soạn dính đáy ở `< 720`. Không hiện nhãn định tuyến, ngưỡng hay khoá dữ liệu kỹ thuật. Giữ câu từ chối đã duyệt sau khi A3 vào `main`; giao diện không tự thêm nguồn hay khối vào câu trả lời. | Kiểm ba nhóm hồi quy dưới bảng, sau khi qua K5. |

Kiểm PR-13 trên bản đã có D2a theo [AC D2a/A3](../FEAT-private-chat-pii/AC-D2a-A3.md):

1. Ở 375, chữ 200% và khi bàn phím mở, đọc hết câu trả thẳng dài về bài tập, lịch hoặc điểm đã công bố; không che ô soạn. Tải lại vẫn đủ chữ và các khối đã nhận.
2. Gửi câu nối tiếp trong cùng phiên. Câu trả lời vẫn đúng ý đang hỏi; nếu dùng tài liệu, giữ liên kết nguồn khi nhận và sau tải lại. Câu trả thẳng hoặc từ chối không có nguồn hay khối do giao diện tự thêm.
3. Không hiện thông tin định tuyến. Giữ SSE, dừng/thử lại, khoá giờ thi, nháp và tối đa ba chip chỉ điền chữ. `private-chat`, `chat-layout`, `chat-blocks` vẫn đạt.

### 6.12 PR-14: Cấu hình AI (#43 đã vào `main`, đọc mã từ `4ea50e8a`)

Tệp: `settings/llm/ProviderSection.tsx`, `ProviderForm.tsx`, `DecisionSection.tsx`, `DecisionExtras.tsx`, `RoutesSection.tsx`, `UsageSection.tsx`, `labels.ts`, `llm.module.css`. Ảnh trước: `admin__settings_llm`, `teacher__settings_llm`. Việc 8c **đã có** ở #43: mô hình quyết định dùng chung biểu mẫu và danh sách nhà cung cấp, không còn biểu mẫu riêng trong `DecisionSection.tsx`.

| # | Lỗi | Sửa thành |
| --- | --- | --- |
| S14-1 (F-98, F-16, P-11-267) | Thẻ trong thẻ, hai nút thêm | Với loại nhà cung cấp chưa có: một lối thêm đúng loại, không lặp nút cho cùng việc. Chỉ có Jev chưa phải đã có nhà cung cấp cho chat; chỉ có nhà cung cấp chat không được làm mất lối thêm mô hình quyết định. Khi thiếu, chat giữ «Chưa có nhà cung cấp», mô hình quyết định giữ «Chưa cấu hình». |
| S14-2 (F-99, P-11-243) | «Mặc định máy chủ» sáu lần | Chỉ thu gọn tóm tắt dự phòng: chưa đổi thì «Tất cả tác vụ dùng mặc định máy chủ»; đã đổi một phần thì liệt kê tác vụ đã đổi và «Các tác vụ khác dùng mặc định máy chủ». Giữ đủ tác vụ ở bảng chọn mô hình chính. Tác vụ chưa có mô hình chính: chọn ở bảng đó trước. Khi đã có mô hình chính, không bỏ lối thêm dự phòng đầu tiên, Lên/Xuống hoặc Bỏ. Không cho chọn Jev trong chuỗi chat. |
| S14-3 (F-100) | Hàng Quyết định nhanh lệch | `SettingRow`: nhãn · trạng thái («Bật ở 2 lớp») · công tắc; «Cài đặt nâng cao», «Theo lớp» vào menu «⋯» của dòng |
| S14-4 (F-12, P-11-299) | Chữ «Đang bật / Đang tắt» cạnh công tắc nhà cung cấp; cách đặt tên chưa phân biệt công tắc cổng | Chỉ công tắc nhà cung cấp không có nhãn riêng nhìn thấy mới dùng `aria-label` «Bật {tên}»; bỏ chữ «Đang bật / Đang tắt» cạnh công tắc đó. Ba công tắc cổng trong `SettingRow` dùng đúng nhãn hàng nhìn thấy đã gắn với công tắc làm tên truy cập, không thêm «Bật». Vai `switch` báo trạng thái bật/tắt. |
| S14-5 (F-101) | «Test kết nối», «Độ trễ p95» | bảng từ 4.1 |
| S14-6 (F-101, P-11-243, P-11-268) | «Đổi hạn mức» nằm riêng dòng dưới | Đặt «Đổi hạn mức» bên phải con số. Thanh dùng tỷ lệ ngày nếu có cả hai hạn mức; nếu chỉ có một, dùng tỷ lệ của hạn mức đó. Dùng tỷ lệ trước khi làm tròn: dưới 80% màu mực, từ 80% đến dưới 100% màu hổ phách, từ 100% màu đỏ. Thanh ngang dài tối đa 100%; không có hạn mức thì không vẽ thanh. Không đổi cách tính, cảnh báo hay cưỡng chế ngân sách từ máy chủ. |
| S14-7 | Dòng chi tiêu là một câu dài | `DefinitionList columns={2}`: Hôm nay · Tháng này |
| S14-8 | Giảng viên chỉ xem | không nút, không công tắc; giá trị là chữ |

### 6.13 PR-15: Đăng nhập và trang giới thiệu

**Chỉ merge khi PM đã duyệt ảnh trước/sau theo ủy quyền.** PM lưu ảnh và biên bản để chủ dự án xem lại (Q-UI-11, P-11-347). Nguồn và thời điểm chụp ở S15-7 giữ nguyên; Draft chỉ theo ranh [plan §3](../../sprints/11.5/plan.md#3-các-pr).

| # | Màn, tệp | Lỗi | Sửa thành | Ảnh trước |
| --- | --- | --- | --- | --- |
| S15-1 (F-42) | `shared/shell/AuthShell.module.css` | viền và bóng | Giữ một `Panel` trong DOM, H1 ngoài. Bỏ bóng; ở ≥ 720 px có viền 1 px, dưới 720 px không viền. Đăng ký, xác minh và quên mật khẩu đổi chữ theo bảng dưới; không đổi cách xác thực. | `anon__login`, `anon__register`, `anon__forgot-password` |
| S15-2 (F-44) | `app/login/LoginForm.tsx`, `login.module.css` | hai liên kết xếp dọc dưới nút | «Quên mật khẩu?» bên phải, cùng hàng nhãn «Mật khẩu». Khi đã nhập đủ và nút «Đăng nhập» khả dụng, Tab đi Email → Mật khẩu → nút Hiện/Ẩn mật khẩu → «Quên mật khẩu?» → «Đăng nhập» → «Chưa có tài khoản? Đăng ký». Giữ nút Hiện/Ẩn dùng được bằng phím; không sửa thành phần dùng chung. | |
| S15-3 (F-43) | như trên | nút khoá khi chưa nhập | giữ khoá, màu xám từ PR-01. **Không** đổi `method="post"`, `name`, `autocomplete` (#31) | |
| S15-4 (F-36) | `landing/Landing.tsx`, `Landing.module.css` | nhịp trắng, hồng, đen | `.band` nền `surface-subtle` (xám); `.dark` thành nền `surface-strong`, chữ mực, icon `.checks` màu `--ep-green`. Giữ 9 mục, đúng thứ tự | `anon__home` |
| S15-5 (F-37) | như trên | gạch đỏ, vàng ở đầu và cuối | xoá `.stripe` cả hai chỗ và hoạt cảnh của nó | |
| S15-6 | như trên | đỏ trang trí: thanh nối ba bước, số bước, vạch `story`, `seg__ind`, mũi tên `mask`, vòng con trỏ, gạch dưới khi rê, bôi chọn chữ, vòng focus | thanh nối, số bước, mũi tên, vạch: mực; con trỏ: mực; bôi chọn: `--ep-selection`; focus: mực. Còn đỏ: logo, nút chính, gạch dưới họ tên bị phát hiện trong ví dụ riêng tư | |
| S15-7 (F-38) | như trên | ảnh sản phẩm có bóng, ảnh cũ | `.frame` bỏ bóng, bo 12, viền 1 px. Chụp sau khi PR-04…PR-13 lên web và qua hậu kiểm, dùng dữ liệu mô phỏng. Chỉ cảnh thiếu trên web được dùng bản production tách biệt, đúng gói đã áp, với lệnh chụp từng cảnh và biên nhận đối chiếu theo P-11-350. Chụp đủ nguồn `src`/`srcset`: 640, 1280, thêm `-800.webp` của ba ảnh `story-*`; ảnh Hôm nay của sinh viên chỉ cỡ 360, ảnh một nguồn giữ cỡ cũ. Giữ nguyên nút «Xem video», hộp xem, liên kết, poster, tệp video và lời thay khớp bản đang có. Không ẩn, sửa hay dựng lại video (chủ dự án chốt 14/12, P-11-210). | Kiểm `currentSrc` ở các bề rộng và DPR. |
| S15-8 (F-39) | như trên | lưới 8 ô có viền | Bỏ viền và ô icon; khoảng cách 32; 4 cột, 2 cột, 1 cột như mốc cũ. Mỗi ô một tên và một câu ngắn theo bảng dưới. | |
| S15-9 (F-40) | như trên | lời hứa và số đo thiếu phạm vi | Dùng nguyên văn các bảng dưới (P-11-210). Khối thử tải chỉ giữ ba số; bỏ ô 550+. | |

#### Chữ chốt trên trang giới thiệu (P-11-210)

| Vị trí | Chữ hiển thị |
| --- | --- |
| Mở đầu, dưới tiêu đề | «Trợ lý AI trả lời câu hỏi và chấm nháp bài tự luận. Giảng viên duyệt điểm bài tập trước khi công bố.» |
| Mô tả trang dùng để chia sẻ | «EduPilot hỗ trợ hỏi đáp, chấm bài và tính điểm theo quy chế học phần.» |
| Dãy số ở đầu trang | «Quy mô thiết kế cho một học phần»: 1.000 sinh viên · 20 lớp · 5 trợ giảng · khoảng 3.000 câu hỏi mỗi tuần. Bỏ dòng 146 ở đầu trang; chỉ giữ ở mục kiểm thử. |
| `#tinh-nang`, dưới tiêu đề | «Hỏi đáp, chấm bài, thi, điểm danh và sổ điểm dùng chung danh sách lớp.» |
| `#bai-nop`, tiêu đề | «Từ bài tự luận đến sổ điểm» |
| Bước 1 | «AI chấm nháp theo tiêu chí» · «Bản nháp có thể kèm đoạn trích từ bài làm.» |
| Bước 2 | «Giảng viên sửa và duyệt» · «Sinh viên xem điểm và nhận xét sau khi giảng viên công bố.» |
| Bước 3 | «Tính điểm học phần» · «Mở điểm học phần để xem cách tính theo quy chế lớp.» |
| `#ba-man`, Chat riêng | «Chat riêng» · «Có liên kết nguồn khi câu trả lời dùng tài liệu của lớp.» |
| `#ba-man`, Duyệt bài AI chấm nháp | «Xem bài làm và điểm theo từng tiêu chí.» |
| `#ba-man`, Sổ điểm có giải trình | «Mở điểm học phần để xem cách tính.» |
| `#rieng-tu`, tiêu đề và câu dưới | «Che thông tin nhận diện» · «Trước khi gửi cho AI, EduPilot che họ tên và mã số sinh viên mà hệ thống nhận ra.» |
| `#rieng-tu`, các dòng còn lại | «Bài đăng công khai được kiểm tra thông tin cá nhân trước khi lưu.» · «Giảng viên và trợ giảng chỉ xem phần chat riêng được chuyển cho họ.» |
| `#rieng-tu`, kết quả hình minh họa | «Đã che họ tên và mã số trong ví dụ.» Dùng danh tính mô phỏng; lời mô tả hình chỉ nói về ví dụ. |
| Tab Giảng viên, Hôm nay | «Yêu cầu vào lớp, câu hỏi cần trả lời và bài chờ duyệt.» |
| Tab Giảng viên, Chấm bài | «Sửa điểm theo tiêu chí, duyệt rồi công bố.» |
| Tab Giảng viên, Sổ điểm | «Xác nhận quy chế và xem cách tính điểm học phần.» |
| Tab Giảng viên, Theo dõi lớp | «Xem điểm danh, phát biểu và thời gian học ước tính khi bật đo.» |
| Tab Sinh viên, Chat riêng | «Hỏi về điểm, chuyên cần, lịch hoặc nội dung bài học.» |
| Tab Sinh viên, Kết quả của tôi | «Xem cách tính điểm học phần hoặc yêu cầu xem lại điểm bài khi còn hạn.» |
| Tab Sinh viên, Hỏi đáp công khai | «Hỏi cả lớp và xem câu nào đã được giảng viên xác nhận.» |
| Chân trang | Thay câu về bản demo bằng «Ảnh và ví dụ dùng dữ liệu mô phỏng.» |

Giữ các nút «Đăng nhập», «Tạo tài khoản» và câu về công bố điểm ở mục «Nộp bài tập» của sinh viên. Ở mục riêng tư, bỏ câu «Che ở một chỗ duy nhất» và các lời hứa AI không thấy họ tên hoặc luôn điền lại tên. Các bảng chữ chốt không áp dụng cho video và lời thay của video.

**Tám ô tính năng (`#tinh-nang`):**

| Tên ô | Câu hiển thị |
| --- | --- |
| Hỏi đáp hai kênh | «Hỏi bài trong chat riêng hoặc cùng cả lớp.» |
| Chấm tự luận | «AI chấm nháp theo tiêu chí để giảng viên duyệt.» |
| Bài thi | «Chấm tự động bài trắc nghiệm và bài lập trình C/C++.» |
| Sổ điểm theo quy chế | «Nhập điểm theo cột, xem cách tính và xuất sổ điểm Excel.» |
| Điểm danh bằng mã QR | «Sinh viên quét mã; giảng viên xem lượt bất thường.» |
| Luyện đề | «Luyện theo chủ đề hoặc thi thử có giờ và tự lưu.» |
| Báo cáo lớp học | «Xem thống kê bài thi và báo cáo chủ đề cần ôn.» |
| Tài liệu và lịch | «Xem tài liệu, lịch học, hạn nộp và thêm lịch qua ICS.» |

**Các ví dụ:** đầu trang và bước 1–2 cùng dùng nhãn «Ví dụ duyệt bài». Ba tiêu chí có điểm `3,00/4`, `2,00/3` sửa thành `2,50/3`, và `2,50/3`; tổng `7,50` thành `8,00`. Bỏ số hàng, mã lớp và giờ duyệt khỏi khung minh họa dựng. Lời mô tả hình ghi tiêu chí thứ hai đổi từ `2,00` lên `2,50` rồi giảng viên duyệt. Khung chat và bước 3 cùng dùng nhãn «Ví dụ quy chế lớp mẫu»; nguồn ghi «Quy chế lớp mẫu». Chuyên cần `9,0 × 10%`, giữa kỳ `8,0 × 30%`, cuối kỳ `8,3 × 60%`; kết quả `8,3` với quy chế mẫu làm tròn một chữ số thập phân. Không coi tỷ trọng mẫu là quy chế mặc định.

**`#so-do` (P-11-275):** tiêu đề «Kết quả trên dữ liệu mô phỏng». Dùng bốn dòng riêng, không gộp hai bài thử che thông tin.

- «146 yêu cầu thử: 0 lần lọt họ tên hoặc mã số trong danh sách lớp.»
- «Phát hiện 96/100 mẫu có thông tin cần che, trong bộ 200 mẫu mô phỏng.»
- «30/30 điểm học phần trong bộ kiểm thử khớp bảng tính tay.»
- «Trong bài thử với AI mô phỏng, chấm theo lô làm thời gian tới chữ đầu tiên tăng 0,05%.»

**Khối `#ky-thuat`:**

| Vị trí | Chữ hiển thị |
| --- | --- |
| Tiêu đề | «Thiết kế cho cả học phần» |
| Chấm bài theo lô | «Bài chấm chạy nền; yêu cầu chat được ưu tiên.» |
| Tìm trong tài liệu | «Có liên kết nguồn khi câu trả lời dùng tài liệu của lớp.» |
| Điện thoại | «Hỏi bài, nộp tệp và điểm danh trên web.» |
| Bài lập trình | «Hệ thống chấm C/C++ trong môi trường riêng.» |
| Tiêu đề và dòng chung của cụm số | «Kết quả thử tải» · «Đo trên máy thử với sinh viên mô phỏng.» |
| 85 ms | «chat bắt đầu phản hồi (95% lượt)» |
| 9,6 ms | «xử lý một lượt điểm danh (95% lượt)» |
| 1,68 giờ | «chấm 1.000 bài tự luận bằng AI» |

Đối chiếu [nguồn số](../../sprints/11.5/LANDING-CHU.md): 85 ms đo tín hiệu trạng thái đầu tiên, không phải chữ đầu tiên; 9,6 ms đo yêu cầu điểm danh mô phỏng, không đo quét QR thật. Khối số trên trang không hiện `p95` và không hứa độ trễ trên hệ thống đang chạy; giữ nguyên số in trong video.

#### Chữ chốt trên các màn dùng khung đăng nhập (P-11-210)

| Màn và trạng thái | Chữ hiển thị |
| --- | --- |
| Đăng nhập | Giữ «Đăng nhập», «Email», «Mật khẩu», «Quên mật khẩu?» và liên kết đăng ký. |
| Quên mật khẩu, trước khi gửi | «Nhập email đã đăng ký để yêu cầu đặt lại mật khẩu.» |
| Quên mật khẩu, màn sau gửi (kể cả khi đang bị giới hạn) | «Nếu chưa thấy thư, kiểm tra mục thư rác hoặc gửi lại khi hết thời gian chờ.» |
| Đăng ký hoặc gửi lại thư xác minh, khi yêu cầu được chấp nhận | «Đã nhận yêu cầu gửi thư xác minh.» Không nói thư đã gửi hay đã đến. |
| Đăng ký, dòng về liên kết | «Liên kết xác minh chỉ dùng một lần.» Bỏ «24 giờ» khỏi câu tĩnh. |

Giữ đếm lùi, lỗi hiện có, nhãn MSSV không bắt buộc, yêu cầu mật khẩu và lời báo đã xác minh/đã đặt lại mật khẩu sau khi thao tác thành công. Trong mỗi nhánh gửi thư, câu trả về phải giống hệt cho email có và không có tài khoản. P-11-276 chỉ đổi chữ và thứ tự Tab theo S15-2; không đổi luồng xác thực hay hợp đồng API.

**Kiểm riêng:** Theo DESIGN §11.1 và [US-UX91-08 AC13](../FEAT-uiux-91/US.md), đo riêng trang `/` ẩn danh trên đúng bản PR, Lighthouse với 4G chậm và throttle thật, ≥ 3 lượt ở 375 px và 1440 px. LCP ≤ 2,5 s và là dòng chữ `h1`; JS route ≤ 256 KB gzip, script riêng của trang ≤ 5 KB, CLS ≤ 0,1. Kết quả LHCI chung không thay phép đo này. Giữ ca mở video trong `landing.spec.ts`: nút mở hộp, Esc đóng, có lời thay và không tải video trước khi bấm. Đối chiếu chữ và ba số ở khối thử tải; kiểm màn sau gửi với email có/không có tài khoản và khi bị giới hạn. `landing.spec.ts` và `account.spec.ts` phải xanh.

### 6.14 Màn bản đánh giá chưa xem được: dev chụp và rà (US-UIR-16)

Trong PR của màn đó, dev chụp 1440 và 390 ở trạng thái ghi dưới, rà theo G1–G8 và mục 5, ghi kết quả vào `docs/sprints/11.5/ra-man.md` (ảnh, lỗi thấy, đã sửa hay ghi nợ). Lỗi sửa được bằng token hoặc thành phần chung thì sửa luôn; lỗi cần đổi bố cục thì báo PM, không tự thiết kế.

| Màn | Trạng thái phải chụp | Tệp | PR |
| --- | --- | --- | --- |
| Thi trắc nghiệm | đang làm, còn dưới 5 phút, mất mạng, hết giờ | `exam/take/TakeRunning.tsx` | 11 |
| Thi code, chấm code | trống, đang chạy, sai, đúng, lỗi biên dịch | `exam/take/Code*.tsx` | 11 |
| Kết quả bài thi, phúc khảo (SV) | có điểm, chưa công bố, đã gửi phúc khảo | `exam/results/StudentResult.tsx` | 11 |
| Soạn đề, xem trước | nháp, đã lên lịch, đang mở | `exam/Exam{Editor,Items,Info,Preview}.tsx` | 10a |
| Làm bài luyện, kết quả luyện | đúng, sai, câu cuối | `practice/PracticeRun.tsx`, `practice/PracticeResult.tsx` | 06 |
| Hồ sơ sinh viên | Mở đủ năm tab hiện có: «Tổng quan», «Chuyên cần», «Điểm», «Hoạt động học», «Ghi chú». Chụp ca có ghi chú và ca có cảnh báo; không bỏ tab (P-11-212). | `students/RealProfile.tsx`, `ProfileNotes.tsx`, `ProfileOutreach.tsx` | 10a |
| Tạo, sửa và xem bài tập | mới, có lỗi ô, có bộ test (nếu có); sửa/xem: chờ, lỗi và tải lại theo P-11-330 | `assignments/AssignmentDrawer.tsx`; phần quản lý bộ test câu lập trình ở `questions/CodePanel.tsx` | 10a; riêng P-11-330 không gộp #153 |
| Duyệt bài | có cờ chèn lệnh, hai lượt lệch điểm, đã duyệt | `grading/SubmissionReview.tsx` | 10a |
| Sổ điểm có dữ liệu | thiếu điểm, xung đột ô, đã chốt | `gradebook/*` | 10b |
| Lỗ hổng có báo cáo | có chủ đề, có so sánh | `insights/KnowledgeGap.tsx` | 10c |
| Màn chiếu điểm danh | đang mở, hết giờ, mất mạng | `attendance/display/*` (chỉ áp token; ngoài khung trang) | 05 |
| Điểm danh của sinh viên khi mở | quét, nhập mã, thành công, sai mã, lệch vị trí | `checkin/CheckinScreen.tsx` | 11 |
| Đăng ký, quên, đặt lại mật khẩu, nhận lời mời, xác minh email | thường, lỗi, xong | `app/*` | 15 |
| Trang lỗi | Bản kiểm thử: tạm cho một màn ném lỗi khi dựng; không commit phần gây lỗi. Kiểm lỗi thoáng qua và lỗi còn sau lần tự phục hồi. Nếu lỗi còn, chờ quá 10 giây, ẩn/hiện tab và dùng «Thử lại»: cùng đường dẫn không tự phục hồi lần hai. Kiểm không ghi giá trị thô vào DOM/kho qua dấu. Tải được hoặc rời màn (kể cả chuyển document) rồi gặp lỗi lại thì bắt đầu lượt mới. Chụp «Trang này gặp sự cố» với đúng «Thử lại», «Về Hôm nay». Không dùng lỗi API `500` thay ca này (S09-17, P-11-257). | `app/error.tsx` | 09 |
| Không tìm thấy | Đăng nhập vai giảng viên, mở `/khong-co-trang`. Chụp «Không tìm thấy trang» và «Về Hôm nay» (P-11-212). | `app/(app)/[...slug]/page.tsx`, `app/not-found.tsx` | 09 |
| Không có quyền | Dùng phiên sinh viên mở thẳng `/settings/llm`. Chụp «Bạn không có quyền xem màn này», «Trang này dành cho giảng viên và quản trị viên.» và «Về Hôm nay» (P-11-212). | `shared/shell/AppShell.tsx`, `shared/shell/nav.ts` | 09 |
| Đang tải và lỗi của mọi màn | chặn API, trả 500 | – | PR của màn |

**P-11-330 — Sửa/xem bài tập.** Chỉ dựng nội dung và hành động sau GET thành công đúng cặp lớp và bài đang mở. Đang chờ: `Skeleton`. GET lỗi, kể cả có cache: `ApiErrorNotice` và «Thử lại» chỉ GET đúng bài trong lớp hiện tại; vẫn có «Đóng». Không dựng footer hành động hay gợi ý; đóng mọi xác nhận đang mở, không tự mở lại sau khi tải được. Không gửi yêu cầu ghi khi chưa có dữ liệu hợp lệ. Giữ nguyên chữ, nháp và version gốc của nháp đã nhập; nếu bản tải lại mới hơn, dùng luồng xử lý xung đột hiện có, không nâng version nháp ngầm. Khóa trạng thái theo cặp lớp + bài; phản hồi cũ không mở hành động cho cặp mới. Không đổi quyền GV/TA.

**Bổ sung P-11-330 — Tạo và ACK đến muộn.** Tạo không cần GET chi tiết. Khi POST Tạo đang gửi hoặc đang chờ gửi, khoá chỉnh sửa. Nếu POST kết thúc bằng lỗi, mở lại và giữ nguyên chữ. Khi nhận `201`, chuyển tới đúng một bài vừa tạo, không POST trùng. Khi sửa, nếu đã gõ B trong lúc chờ ACK của lần lưu A, giữ B và version gốc của B; không tự đóng ngăn hay tự nâng version. Biểu mẫu phẳng đọc được nháp cũ.

**Lớp phủ — ảnh mốc `ee84742f`, Chromium, API giả.** Mỗi tên ảnh dưới đây có hậu tố `-1440.png` và `-375.png`, trừ khi ghi riêng. PR-02 kiểm thành phần chung và ba menu một hàng theo 5.9; PR của từng màn kiểm lại các lớp phủ của màn đó.

| Loại | Màn | Cách mở | Tên ảnh |
| --- | --- | --- | --- |
| Hộp thoại | Giới thiệu `/` | Chọn «Xem video». | `anon-landing-video` |
| Hộp thoại | Bài thi đang làm (SV) | Chọn «Nộp bài», dừng trước khi xác nhận. | `student-exam-submit-overlay` |
| Hộp tìm | Thanh trên (GV, trang Sinh viên) | Mở tìm nhanh; ở 375 bấm kính lúp. | `teacher-shell-quick-search` |
| Hộp thoại | `/dev/ui` → Dialog → default | Chọn «Mở hộp thoại». | `anon-dev-ui-dialog` |
| Ngăn kéo | `/dev/ui` → Drawer → default | Chọn «Mở chi tiết». | `anon-dev-ui-drawer` |
| Popover | `/dev/ui` → Popover → default | Chọn «Bộ lọc». | `anon-dev-ui-popover` |
| Ngăn kéo | Chấm bài → Bài tập (GV) | Chọn «Tạo bài tập». | `teacher-assignments-new` |
| Ngăn kéo | Chấm bài → Bài tập (GV) | Mở hàng «Bài tập 04 · Mã độc» để sửa. | `teacher-assignments-edit` |
| Ngăn kéo có lỗi ô | Chấm bài → Bài tập (GV) | Mở tạo, để trống tiêu đề rồi chọn «Tạo». | `teacher-assignments-error-field` |
| Ngăn lọc | Hỏi đáp công khai (SV) | Bấm «Bộ lọc» ở 375; ở 1440 lọc tại chỗ. | `student-threads-filter-overlay` (375) |
| Ngăn lọc | Thư viện (SV) | Bấm «Bộ lọc» ở 375; ở 1440 lọc tại chỗ. | `student-library-filter-overlay` (375) |
| Menu hàng | Tài liệu (GV) | Bấm «Thao tác với …» ở một hàng tài liệu. | `teacher-documents-row-overlay` |
| Menu bài | Chi tiết Hỏi đáp công khai (SV) | Bấm «Tuỳ chọn bài». | `student-thread-actions-overlay` |
| Menu hàng | Quản trị → Người dùng | Bấm «Thao tác cho …» ở một hàng người dùng. | `admin-users-row-overlay` |
| Menu hàng | Quản trị → Lớp học | Bấm «Hành động cho lớp …» ở một hàng lớp. | `admin-courses-row-overlay` |
| Popover xung đột | Sổ điểm (GV) | Sửa ô, Tab ra; yêu cầu cập nhật trả `409 VERSION_CONFLICT`. | `teacher-gradebook-conflict` |

Không tính biểu mẫu tại chỗ là lớp phủ: `teacher-profile-overlay-1/2` (Thêm ghi chú/Nhắn sinh viên), `admin-users-invite-overlay` (Mời giảng viên), `student-threads-new-overlay` (Đặt câu hỏi). Ở 375, «Nhắn sinh viên» nằm trong nút «Thêm» trên đầu trang hồ sơ.

Ảnh mốc menu Tài liệu ở 1440 bị cắt sau «Lập chỉ mục lại». Không tính là lỗi mới ở PR-01 nếu ảnh sau giống ảnh trước. PR-02 sửa ở Menu dùng chung (P-11-233); PR-10b kiểm lại tại màn Tài liệu.

Thi code: ở 375 chỉ chụp đề và cảnh báo cần màn ≥ 1.024 px (`student-exam-code-empty-375.png`). Ở 1440 chụp đủ các ca `empty`, `running`, `wa`, `ac`, `ce` (`student-exam-code-{ca}-1440.png`).

## 7. Tài liệu, script, test phải sửa theo

Người sửa: 7.1 BA đã sửa; PM sửa 7.2, 7.3 (hoặc giao dev trong PR tương ứng); dev sửa 7.4, 7.5 **trong cùng PR** làm đổi giá trị. BA không sửa thẳng các tệp ở 7.2–7.5.

### 7.1 Tiêu chí đã duyệt phải đổi

**PM chấp nhận cả 13 dòng ngày 14/12/2026** (`docs/sprints/11.5/proposals.md`). Spec gốc đã sửa, kèm câu cũ; mã đang chạy theo câu cũ cho tới khi PR tương ứng vào `main`.

| Proposal | Tiêu chí cũ | Đang ghi | Đổi thành | PR |
| --- | --- | --- | --- | --- |
| P-11-167 | US-UX91-10 AC2 | việc còn lại dùng nút `ghost` có mũi tên | cả hàng là liên kết có `›`, không nút; vẫn một nút đỏ | 09 |
| P-11-168 | US-UX91-10 AC4 | chấm xám cho việc thường | không chấm; đỏ và hổ phách chỉ ở nhóm «Gấp» | 09 |
| P-11-169 | US-UX91-12 AC4, AC5 | `≥ 720`: nút lưu và trạng thái trên đầu bảng | thanh đáy ở mọi bề rộng, gồm nút và trạng thái (6.3) | 05 |
| P-11-170 | US-UX91-13 AC1 | một Panel hội thoại | không khung ngoài; hai ngăn cách bằng kẻ 1 px | 13 |
| P-11-171 | US-UX91-13 AC5 | gợi ý là hàng chữ, không nút bo | chip dưới ô soạn; tối đa 3, chỉ điền không gửi: giữ | 13 |
| P-11-172 | US-UX91-14 AC3, AC8 | liên kết «Duyệt» cuối hàng | `›`; cả hàng vẫn bấm được | 10a |
| P-11-173 | US-UX91-15 AC2 | tô đoạn trích nền `red-soft` | nền `yellow-soft`; giữ ≈ 1 s rồi về nền thường | 01 |
| P-11-174 | US-UX91-17 AC3, US-P10-01 AC2 | số hôm nay là **một dòng chữ** | lưới nhãn / giá trị (Q-UI-9); mỗi số vẫn đúng một chỗ, vẫn không ô số | 12 |
| P-11-175 | US-P10-14 AC10 | cột «Thực thể», «Khoá đổi» | «Đối tượng», «Việc», «Mục đã đổi»; ba bộ lọc giữ | 08 |
| P-11-176 | FEAT-course-foundation US «Mã và cài đặt tham gia», AC15 | nút «Lưu cài đặt» là hành động chính của biểu mẫu | tự lưu, không nút (F-67); `version` chống ghi đè giữ | 07 |
| P-11-177 | FEAT-docs-calendar, AC14 | nút chính duy nhất «Thêm sự kiện»; «Thêm vào lịch» là tiện ích phụ | theo mã đang chạy: chính «Tạo lịch buổi học», phụ «Thêm sự kiện», «Thêm vào lịch» trong «⋯» | 10b |
| P-11-178 | FEAT-llm-gateway (nhà cung cấp, AC2, AC10), FEAT-decision-model AC2, FEAT-assignments (IMAP, AC2, AC9) | nhãn `Test kết nối` | «Kiểm tra kết nối» | 12, 14 |
| P-11-179 | FEAT-account-security AC9 | danh sách mọi phiên | 4 phiên đầu + «Xem tất cả (N)» | 11 |

### 7.2 DESIGN.md

| Mục | Cũ | Mới | PR |
| --- | --- | --- | --- |
| §2 Sidebar rules | «a 2px red indicator on the left OR a subtle red text state» | «`--ep-surface-strong` background, ink text 500, ink icon; no indicator bar» | 09 |
| §2 Sidebar rules | «very light warm-neutral ground» | «white ground» | 01 |
| §3 Visual metaphor | ba nghĩa của đỏ: đang ở đâu, cần hành động, đã sửa hoặc xác nhận | hai nghĩa: **nút chính**; **khẩn, lỗi, xoá**. «Đang ở đâu» dùng nền `surface-strong` và chữ mực; «đã xác nhận» dùng xanh | 01 |
| §3 Surface character | Panel luôn có viền **và** `--ep-elevation-1` | chỉ viền 1 px; `< 720` không khung | 01, 02 |
| §4 bảng màu | giá trị cũ | theo SRS 3.1; thêm `primary`, `primary-hover`, `on-primary`, `control-border`, `amber-text`, `selection` | 01 |
| §4 Color rules | «Use `red-soft` only behind selected/attention content» | «only behind error notices and the injection flag» | 01 |
| §4 Color rules | «Secondary text on a red surface must be tinted…» | xoá | 01 |
| §4 Color rules, cảnh báo | chữ `--ep-amber` | chữ `--ep-amber-text` | 01 |
| §5 Typography | nạp 400, 500, 600, 700; bảng vai | nạp 400, 500, 600; bảng theo SRS 3.3 (body 16, meta 13, item 500) | 01 |
| §6 | «64: … empty state breathing room» | xoá phần trạng thái rỗng | 02 |
| §7 Radius | `--ep-radius-panel` (14 px) | Panel dùng `lg` 12 | 01 |
| §7 Shadow | ngoại lệ `--ep-elevation-1` và ô soạn | «None on static surfaces. Only menu, popover, dialog, drawer»; giá trị mới ở SRS 3.4 | 01 |
| §10.3 ActionList | «urgency/state marker», «one direct action» | marker chỉ khi khẩn hoặc cảnh báo; cả hàng bấm được, `›`; tối đa một nút | 03 |
| §10.4 DataTable | «Sticky header for long tables» | thêm: bảng cuộn cùng trang, đầu bảng dính dưới thanh trên; ngoại lệ duy nhất Sổ điểm; hàng bấm được bằng liên kết hoặc nút ở ô đầu | 03 |
| §10.6 | chấm cho mọi trạng thái thường | không chấm ở trạng thái trung tính; trạng thái mặc định không hiện ở từng hàng | 02 |
| §10.7, 10.8 | – | đổi khung nhìn dùng tab, lọc dùng bộ chọn phân đoạn; mục đang chọn nền trắng có viền | 02 |
| §10.9 Field | – | thêm `SettingRow`, `Range` | 02 |
| §10.12 Composer | «2 px `--ep-ink` line» | giữ; bỏ nhắc `--ep-shadow-composer` ở §10.14 | 01 |
| §10.14 Panel | viền, bo 14, bóng; mobile đệm 16, trang 12 | viền, bo 12, không bóng; mobile không khung, đệm 0, lề trang 16 | 02 |
| §11.1 Landing | «product frames may carry one static shadow… lift ≤ 6 px» | bỏ bóng và nhấc; bo 12, viền 1 px; «red keeps its three meanings» → theo §3 mới | 15 |
| §12 | «Clickable rows must have clear hover/focus» | thêm «and a trailing `›`» | 03 |
| §13 bảng từ | thiếu | thêm: người trả lời là «Trợ lý AI»; chờ duyệt: SV «Chờ giảng viên xác nhận», GV «Chờ xác nhận»; bảng SRS 4.1 | 02, 04 |
| §14.1 Teacher mục 3–4 | nút hàng đầu và nút ghost ở hàng còn lại, cột phụ bọc khung | Đã đồng bộ DESIGN: nút việc đầu đủ điều kiện, hàng có đích còn lại là liên kết phủ có `›`; cột phụ không `Panel`. | 09 (P-11-306/314) |
| §14.2 Layout | – | không khung ngoài; gợi ý là chip dưới ô soạn | 13 |
| §14.3 | «narrow optional topic filter rail» | bộ lọc ở thanh công cụ, dưới 1100 vào ngăn kéo (đúng mã đang chạy) | 04 |
| §14.4 | «marked `Chờ xác nhận`» | hai nhãn theo vai; một khung cho cả câu hỏi và trả lời | 04 |
| §14.6 | cột Participation, Learning activity | tách bốn cột số | 10a |
| §14.8 | nút chính ở đầu trang; «Mở điểm danh» là nút phụ | bảng trạng thái SRS 6.3; thanh đáy ở mọi bề rộng | 05 |
| §14.10 | «persistent slim warning at top» khi chưa xác nhận | chưa có công thức: một khối rỗng; có mà chưa xác nhận: dải như cũ | 10b |
| §14.12 | – | hàng có `›`, trạng thái chỉ khi khác «Đã công bố» | 10a |
| §14.14 | «inline dropzone at top» | kéo thả vào cả trang; công tắc vào menu | 10b |
| §14.16 | «`Thêm vào lịch` / ICS is secondary utility» | nằm trong «⋯» | 10b |
| §14.17 | bộ lọc trải ngang | nút «Bộ lọc» + chip | 10a |
| §14.18 | – | chủ đề là hàng bấm được; một nút chính | 06 |
| §14.21 | «`Tạo thread ghim`» | «`Ghim câu hỏi cho lớp`» | 10c |
| §14.22 | «compact status strip» | «label / value grid (`DefinitionList`), not metric cards» | 12 |
| §14.23 | «`Test kết nối` is local secondary action» | «`Kiểm tra kết nối`» | 14 |
| §14.25 | năm mục | chỉ «Điểm thi» cho tới khi có số liệu thật | 10c |
| §15 Empty states | «State the fact in a short title; at most one button» | thêm «and one short sentence only when the user would otherwise not know what to do next (§23.4)» | 02 |
| §16 | «Visible focus ring: 2px red/ink combination with offset» | «2px ink ring with a 2px white offset» | 01 |
| §18 | `elevation.*` | xoá; thêm `color.action.primary`, `color.control.border` | 01 |
| §21 phản mẫu | – | thêm: đỏ trang trí, khung cuộn trong trang, nút lặp ở mọi hàng, câu trạng thái mặc định lặp | 01, 03 |
| §23.1 | «Side padding … `--ep-space-3` below 720 px» | `--ep-space-4` (16 px) | 02 |
| §23.2 | «Below 720 px a route may dock» | thêm «`/attendance` docks at every width» | 05 |
| §23.3 | đệm `--ep-space-4` dưới 720; «border and static elevation; no route removes either» | dưới 720 không khung, đệm 0; chỉ viền | 02 |
| §23.4 | căn giữa, đệm 64; «No body text» | căn trái, đệm 24; tối đa **một** câu `hint` đã được duyệt; vẫn không icon | 02 |
| §23.5 | «inside the same panel frame» | giữ | – |
| §23.6 | «Small button 30 px» | 32 px | 02 |

### 7.3 UX.md, INTEGRATION.md

| Tệp | Cũ | Mới |
| --- | --- | --- |
| `UX.md` quy tắc 5 | «một tiêu đề ngắn… tối đa một nút» | thêm «và tối đa một câu khi thiếu nó thì không biết làm gì tiếp» |
| `UX.md` quy tắc 7 | nhãn nguồn gốc `AI` | `Trợ lý AI`; câu chưa duyệt ở Hỏi đáp: sinh viên thấy `Chờ giảng viên xác nhận` |
| `UX.md` bảng thành phần, `DataTable` | «ảo hoá, phân trang con trỏ…» | thêm «ảo hoá theo trang, không khung cuộn riêng; Sổ điểm là ngoại lệ» |
| `UX.md` `/attendance` | «nút chính `Lưu điểm danh` = hoàn tất buổi» | giữ nghĩa; thêm: ở thanh đáy mọi bề rộng; chưa mở mã thì nút chính là «Mở điểm danh» |
| `UX.md` cổng UX | – | thêm hai dòng: «không phần tử tương tác lồng nhau», «một thanh cuộn dọc mỗi trang, trừ danh sách ngoại lệ K7» |
| `INTEGRATION.md` dòng 10 | «dải trạng thái gọn, không thẻ số liệu» | «lưới nhãn / giá trị, không thẻ số liệu» |

### 7.4 `scripts/ui-antipatterns.sh`

Ở mã đối chiếu có 34 phép; #47 thêm phép 35 (màn mô phỏng và `@/mock` ngoài `CourseGate`) thành **35**. Sprint **bớt 2, thêm 5**, còn **38**. Sửa số trong chú thích đầu tệp và câu của `--selftest`. Mọi phép mới có hạt giống. Trần `ui-allow:` giữ 10 chỗ.

Chỉ bật quét toàn kho khi PR xử lý vi phạm cuối cùng của phép đó (P-11-187). Trước đó giữ phép cũ và kiểm phần đổi không sinh vi phạm mới. Không thêm ngoại lệ để trì hoãn việc sửa.

| Phép | Sửa | PR bật toàn kho |
| --- | --- | --- |
| 5 Bóng | danh sách được phép: chỉ `Popover`, `Dialog`, `Menu`, `Drawer`, lý do nút khoá. Bỏ bóng `Composer`, `Panel` và hai token bóng ở 01; trang giới thiệu bỏ bóng ảnh ở 15. | 15 (mở rộng phép 5) |
| 20 Elevation ngoài Panel | **xoá** khi xoá token, không còn chuỗi phải quét | 01 |
| 21 Bo góc panel | **xoá** phép cũ, vì token không còn | 01 |
| 33 Chữ hiển thị | thêm `Thread` đơn, `Test kết nối`, `p95`, `p50` trong nhãn hiển thị; không quét `data-part`, tên biến, chú thích. Nhãn cũ lần lượt dọn ở Hỏi đáp, Lỗ hổng, Tích hợp/Quan sát, Cấu hình LLM và trang giới thiệu. | 15 (mở rộng phép 33) |
| mới 36 Độ đậm | `font-weight` khác 400, 500, 600 ngoài `features/landing/` | 01 |
| mới 37 Đỏ ngoài chỗ cho phép | `--ep-red` (không tính `-soft`, `-hover`) ngoài danh sách tệp và lớp «Giữ» ở 3.2; danh sách nằm trong `scripts/ui-red-allow.txt`, mỗi dòng `tệp:lớp` và nghĩa. Dọn đỏ trang trí trang giới thiệu ở 15. | 15 |
| mới 38 Ngày giờ tự định dạng | `toLocaleDateString`, `toLocaleTimeString`, `new Intl.DateTimeFormat`, `toLocaleString` có tuỳ chọn ngày/giờ ngoài `shared/lib/datetime.ts`. Không bắt `toLocaleString` của số. Hạt giống có ca sai dùng `toLocaleString` cho ngày và ca số không bị bắt. | 02 |
| mới 39 Khung cuộn trong trang | `stickyHeight` hết ở 05 (`RealAttendance.tsx` → `AttendanceGrid.tsx`); `virtual={{ height` hết ở 10a (`ResultsPage.tsx`), trừ `Gradebook.tsx`. CSS kiểm theo K7, không quét từ khoá. | 10a |
| mới 40 Hàng giả nút | `role="button"` trên `div`, `li`, `tr`; PR-03 sửa `DataTable`, PR-10b bỏ đích giả nút ở `RealDocuments.tsx`. Không cấm nút thật. | 10b |

Số cuối ghi theo `--selftest`, không theo tài liệu này.

### 7.5 Test e2e ghim giá trị cũ

Luật: chỉ đổi **giá trị, điểm kiểm hoặc cách thao tác** mà bảng cho phép, ghi mã mục SRS trong commit; không bớt ca, không nới ngưỡng. Test ngoài bảng mà đỏ thì sửa mã hoặc hỏi PM.

| Tệp | Đang ghim | Đổi thành | PR |
| --- | --- | --- | --- |
| `tokens.spec.ts` | độ đậm 400, 600, 700; `::selection` = `red-soft` | 400, 500, 600; `--ep-selection` | 01 |
| `contrast.spec.ts` | cặp màu cũ | cặp T2 và nền nav `surface-strong` đã có ở #64; giữ phép đo khi kiểm PR-09 | 01 đã làm, 09 kiểm lại |
| `panels.spec.ts` 33–66 | token (a), bóng, bo 14, đệm 24 | xám mới, `box-shadow: none`, bo 12, đệm 24 | 01, 02 |
| `panels.spec.ts` 122–158 | nền đầu bảng, ô soạn, ghi đè năm token | bỏ token bóng khỏi ca ghi đè; còn lại giữ | 01 |
| `panels.spec.ts:322` | K2 dùng chi tiết Threads làm mẫu hai Panel | Chuyển phép đo K2 sang fixture «Hai Panel xếp dọc» ở `/dev/ui#panel`. Giữ cả ba cặp bề rộng → khoảng cách: 375 → 32 px, 719 → 32 px, 720 → 24 px. Thêm ca chi tiết Threads theo S04-1: đúng một Panel; có đủ bốn `PanelSection` khi có câu hỏi tương tự; giữa các phần liền nhau có đường kẻ 1 px. | 04 (P-11-294) |
| `panels.spec.ts` ~708 | đỏ < 8 % | **giữ** | – |
| `panels.spec.ts:413`; `today.spec.ts:256,342`; `support/screens.ts:28` | chữ cũ ở dữ liệu giả | chữ ở 4.3. Giữ test `today.spec.ts:70` đọc mã URL và `panels.spec.ts:662` kiểm không lộ mã. | 00 |
| `assignments-list.spec.ts:16–33`, neo nhóm/hàng ở :21–31 | phải có nút riêng ở từng hàng | Giữ nhóm, thứ tự, trạng thái, số hàng, đích và ca responsive. Mỗi hàng có đúng một liên kết tên bài, `href` đúng ID bài và lớp. Toàn `main` có đúng một CTA «Nộp bài» cho bài chưa nộp gần hạn nhất còn hợp lệ trong toàn tập đã tải của lớp; 0 nếu hết hoặc lớp `ARCHIVED`. Đồng hạn chọn hàng đứng trước. Dùng đồng hồ giả kiểm trước, đúng và sau hạn: CTA chuyển sang bài kế hoặc mất; tab hoạt động lại tính theo giờ hiện tại. Không GET lặp danh sách do qua hạn/hồi tab; các hàng vẫn mở đúng chi tiết. Không đổi kiểm L28 về không có lớp, lỗi và thử lại. | 11 (P-11-204, P-11-339 bổ sung P-11-326, P-11-342) |
| `assignments-list.spec.ts` — ca hơn 50 bài và lớp lưu trữ | danh sách không có lối mở cursor kế; CTA có thể chọn bài lớp lưu trữ | Kiểm `limit=50`; chưa bấm «Tải thêm» thì không gọi cursor kế. Sau tải, bài ở trang sau gần hạn hơn nhận nút duy nhất; thêm ca trang đầu không có bài hợp lệ, trang sau có. Không trùng ID/GET khi đang tải; hết cursor thì mất «Tải thêm». Lỗi trang sau giữ hàng/CTA cũ, «Thử lại» đúng cursor. `ARCHIVED` ở cả hai trang có 0 CTA «Nộp bài», vẫn có liên kết đúng bài và lớp. | 11 (P-11-342) |
| `assignment-lifecycle.spec.ts:276–277` (`student page states`) | lấy `dt`/`dd` đầu của `main`, nay gặp danh sách thông tin bài trước Tiêu chí chấm | Chỉ khoanh `dt`/`dd` đầu trong khối «Tiêu chí chấm», giữ đúng «Phát hiện dấu hiệu» / «6 điểm» và mọi kiểm còn lại. Ca riêng theo S11-3: danh sách ngay sau H1 có đúng thứ tự Hạn, Điểm tối đa, Số lần nộp và giá trị tương ứng của fixture. | 11 (P-11-340) |
| `shell.spec.ts:77–101,533–558` | nền/vạch mục chọn, vòng focus | #64 đã bỏ vạch, dùng `surface-strong` và vòng mực ≥ 3 : 1 trên desktop. Giữ phép kiểm, kể cả ca PreShell riêng. | 09 kiểm lại (P-11-256) |
| `today.spec.ts:215–217,283–286,298,381–384` | nút theo vị trí hàng, chữ rỗng cũ, nút phụ ADMIN | Theo S09-7/11/12. Sau GET thành công và rỗng, kiểm tiêu đề «Không có việc cần xử lý hôm nay», không còn câu cũ. Ở ca :381–384, dùng tiêu đề để biết đã tải, vẫn kiểm không có khối chú ý. ADMIN định vị việc thứ hai bằng liên kết phủ và giữ đích `/admin/courses`. Giữ thứ tự, lỗi/thử lại, lối Tab và liên kết bước ở :271–272, kiểm tràn ở :311. | 09 (P-11-256, P-11-314) |
| `panels.spec.ts:476–487` | fixture GV/TA ở 1440/1024 đòi hai `Panel` | Theo S09-10: fixture có đúng một `Panel` ở cột việc; cột phụ có hai `PanelSection` «Sắp tới» và «Lớp cần chú ý» đúng vị trí. Giữ NEST/TITLE/WALL, STRONG, `h2` và không KPI; không đổi luật đếm Panel dùng chung. | 09 (P-11-314) |
| `panels.spec.ts:764–779` | ca ADMIN đòi có Panel cả khi Hôm nay rỗng | Chỉ ADMIN tại `/` sau GET 200 rỗng và hiện đúng heading «Không có việc cần xử lý hôm nay» mới có 0 Panel việc. Thêm đối chứng có việc: ≥ 1 Panel. Giữ phép đo ở 1440/1024, TITLE/NEST/WALL, STRONG, không tràn và mọi nhánh khác. | 09 (P-11-333) |
| `panels.spec.ts:764` trên #155 `33f079d4`, nhánh ADMIN `/observability` | phép đo có thể rơi vào lúc chờ hoặc lỗi vì chưa giả đủ GET | Giả đúng ba GET 200 `summary`/`decision`/`requests` dưới `/api/v1/admin/observability/`; chờ nội dung fixture của cả ba khối trước khi đo. Giữ ≥ 1 Panel, `regionFault`, fixture thư lỗi, mọi phép đo và route khác. | 09 (P-11-335) |
| `qc-uiux91-w3.spec.ts:347–371` | ca Red Thread ghim «Mở» | QC giữ A1 `AI_PENDING`; trong đúng hàng có một liên kết «Xem» với `href` `/inbox?x=a1`. Bấm liên kết và kiểm đúng đích. Giữ `reduce=true` ≤ 1 ms; với `reduce=false`, Red Thread phải xuất hiện và < 300 ms. Không đổi ca :177: cột phụ ≤ 320 px. | 09 (P-11-333) |
| `qc-uiux91-w3.spec.ts:112–130,203–230`; `qc-uiux91-w12c-real.spec.ts:58–68` | mũi tên SVG nằm trong nút ghost, lời rỗng cũ, ví dụ mã cũ ở `/join` | QC tách GET thành công và rỗng khỏi lỗi tải mới, lỗi làm mới và ca 15 trên 40. Mỗi hàng có đích sau hàng chính chỉ có một liên kết, đúng đích và có `›`; không ghim SVG hay thêm nút phụ. Đổi đúng ví dụ `Ví dụ: ABC2345` theo C-1; giữ tooltip cùng ca, mã thật trong URL/clipboard và các kiểm quyền. Dev không sửa `qc-*`. | 09 (P-11-314) |
| `today.spec.ts:54–72`, `class-join.spec.ts:551–571` | nhập mã, xem trước | kiểm `Ví dụ: ABC2345` và C-1 ở Hôm nay và `/join`. Giữ mã gõ thử, luồng preview và ca sao chép `class-join.spec.ts:674,754–759`. | 09 (P-11-256) |
| `today.spec.ts:285,325` và ca `student today: chưa vào lớp` | tiêu đề rỗng cũ có dấu chấm; đặc tả nền còn nút mở màn nhập mã | Kiểm tiêu đề không dấu chấm, không khung việc rỗng, giữ hai phần phụ có dữ liệu của GV/TA; ADMIN rỗng chỉ tiêu đề. Ca lỗi vẫn bấm «Thử lại» và kiểm đúng một GET. SV giữ ô nhập tại chỗ, C-1, thứ tự xác minh email và lối xem trước/URL, không thêm lối nhập thứ hai. | 09 (P-11-325) |
| `support/frame.ts` W5 | cột = `innerWidth − 24` | `− 32` | 02 |
| `mobile-review.spec.ts:116` (assert ở 121); `shell.spec.ts:422` (assert ở 435) | lề ngang hẹp 12 px | chỉ đổi lề thành 16 px. Giữ viền, ô soạn khi bàn phím mở, chiều rộng desktop, logo và mọi kiểm khác. Không gộp đổi khung Chat của PR-13. | 02 (P-11-269) |
| `insights.spec.ts:48,78` | ngày trong «So với báo cáo ngày …» và «Chưa có câu hỏi mới từ ngày …» | chỉ đổi phần ngày theo §4.2; giữ chữ, dữ liệu thử, giờ nhập buổi ôn tập và thân yêu cầu. | 02 (P-11-269) |
| `support/frame.ts` P1 | đệm 16 khi hẹp | 0 khi hẹp; thêm: viền 0 | 02 |
| `support/frame.ts` E1, E2 | không `<p>` thứ hai; căn giữa | cho đúng **một** `[data-ep-empty-hint]`; mép trái trùng mép nội dung | 02 |
| `assignment-lifecycle.spec.ts`: 277, 314, 337, 354, 371, 387, 428 | Sáu câu «Đã nhận bài lúc 08:10 Thứ Sáu, 23/10» (một câu có nhãn nộp muộn); một câu «Đã nộp Thứ Sáu, 23/10 · 08:10 · Nộp muộn 1 ngày» | Chỉ đổi phần ngày giờ theo `formatWhen` ở §4.2. Giữ «Đã nhận bài lúc», «Đã nộp», nhãn nộp muộn, dữ liệu thử và mọi kiểm khác. Dòng 671 về cuộn vẫn thuộc PR-03. | 02 (P-11-245) |
| `support/frame.ts` H6 | dock và nút đầu trang không cùng hiện | giữ; áp cả khi rộng | 05 |
| `frame.spec.ts`, `frame-stability.spec.ts` 127 | khung cũ của `/chat`, màn rỗng | theo 6.1, 6.11 | 02, 13 |
| `dev-ui.spec.ts` 37–89 | hover, focus | giữ; thêm thành phần mới vào `registry.ts` | 02 |
| `dev-ui.spec.ts` 201–290 | `[data-part=virtual-scroll]` cuộn trong khung | cuộn cửa sổ; **giữ** ca cũ (< 80 dòng, 44–52 px, < 1 s, phím, focus và vị trí khi đóng ngăn kéo). Thêm kiểm K6 bắt buộc: bảng 1.000 dòng có **≤ 60 dòng trong DOM** sau khi cuộn trang. | 03 (P-11-249) |
| `dev-ui.spec.ts` 505–518 | hàng `tr[tabindex=0]` có vòng focus | liên kết hoặc nút ở ô đầu nhận focus, vòng vẽ quanh hàng | 03 |
| `load-more.spec.ts:82` | «Chưa tải được trang kế.» | «Chưa tải được». Giữ 30 dòng trang 1, nút «Thử lại» và kiểm thử lại tải được dòng 31. | 03 (P-11-188) |
| `assignment-lifecycle.spec.ts` 671; `students.spec.ts` 101, 120 | `virtual-scroll` | cuộn cửa sổ | 03 |
| `a11y.spec.ts:179,193` (`b25ad3d8`, kết quả bài thi 1.000 dòng; trước đây `:153,167`) | bảng `virtual-scroll` và cuộn khung cũ, trước đây ghi nhầm ở PR-03 | Chỉ đổi điểm đo sang `virtual-page` và cuộn `window` theo S10-9. Giữ < 120 dòng ban đầu, axe không `critical`/`serious`, ArrowDown/End và `aria-activedescendant` trong/ngoài cửa sổ ảo. Không đổi ca Sổ điểm. | 10a (P-11-324) |
| `students.spec.ts:96–103,191–205`; `panels.spec.ts:513–545` (`b25ad3d8`) | ca dùng chung cần giữ nguyên sau khi đổi cột và độ rộng trang | Sinh viên: ở 390 giữ `data-scroll-x`, cuộn ngang trong bảng và không tràn trang; ở 375 giữ grid/hàng, Enter và Back về đúng vị trí. Bài thi: giữ nhóm, số Panel và ca rỗng cả Staff/SV; chỉ Staff đổi `kind`, hàng và ngày theo S10-8, không đổi helper. | 10a (P-11-324) |
| `students.spec.ts:45–46,52` | Ghép hai số mỗi ô; cấm mọi tiêu đề khớp `/Điểm/` | S10-1: kiểm từng ô trên cùng hàng theo cột: Phát biểu `2`, Điểm cộng `+0,50`, Phút học `45`, Câu hỏi `3`. Cấm tiêu đề khớp chính xác «Điểm» của sổ điểm, có đúng một «Điểm cộng». Thêm kiểm số 0 hiện `0`, chỉ số không đo hiện `—`, số canh phải, `title` của «Phút học» là «7 ngày gần nhất» và «Câu hỏi» là «Tuần trước». Giữ quyền, Back từ hồ sơ, lọc/tìm và con trỏ. | 10a (P-11-320) |
| `exam.spec.ts:1512` (trước đây `:1425`) | Điểm đo `virtual-scroll` của kết quả thi | Theo P-11-248/S10-9, chỉ chuyển điểm đo sang `virtual-page`. Giữ nguyên tiêu đề ca, phép kiểm không cuộn ngang tại 390 px và mở đúng chi tiết. PR-03 giữ nguyên. | 10a (P-11-248, P-11-320) |
| `exam.spec.ts:1696` (`a00d3cdb`, ca kết quả thi 1.000 dòng) | Tìm khung cha theo `overflowY` rồi gán `scrollTop` | Cuộn `window` tới cuối theo S10-9. Giữ nguyên tiêu đề, fixture 1.000 dòng, «Sinh viên 0000» hiện và DOM ban đầu < 120 dòng, «Sinh viên 0999» hiện sau cuộn. Thêm kiểm K6: sau khi cuộn có ≤ 60 dòng dữ liệu trong DOM, không tính tiêu đề bảng. Không đổi ca `:1512`. | 10a (P-11-321) |
| `gradebook.spec.ts` 398–417 | khung cuộn | **giữ** (Q-UI-12) | – |
| `exam.spec.ts:173–178`; `assignment-lifecycle.spec.ts:974–999` | chọn lọc trực tiếp; hàng chờ chấm có chữ «Đã công bố» sau công bố | mở «Bộ lọc» theo S10-6; kiểm trạng thái hàng theo S10-4. Giữ tham số, xác nhận, yêu cầu công bố và nhãn ở tab Bài tập. | 10a (P-11-258) |
| `documents.spec.ts:99–107` (`course policy reminder`) | chỉ kiểm trình chọn tệp ở lối tải quy chế | Giữ nhắc thiếu quy chế và phép kiểm trình chọn. Kiểm lượt chuyên biệt gửi `COURSE_POLICY`; tải chung và thả sau lượt chuyên biệt vẫn gửi `LECTURE`, kể cả vừa huỷ trình chọn. Giữ quyền, kiểm loại/cỡ, hàng đợi và hợp đồng tải. | 10b (P-11-310) |
| `gradebook.spec.ts:424–430,503–517` | dải và nút khi chưa có công thức | tách trạng thái không có bản công thức và có nháp theo S10-10/11; giữ fixture nháp chưa xác nhận, quyền và lý do khoá | 10b (P-11-259) |
| `frame-stability.spec.ts:45–72` (X3) | sau GET trạng thái, bắt ít nhất một nút đầu trang | Sau GET trạng thái `NO_POLICY` hoặc `NOT_EXTRACTED`: 0 nút ở đầu trang ở cả ba nhánh GET bảng đang tải, thành công và lỗi. GV thấy lối «Thiết lập công thức» trong khối «Chưa có công thức điểm» ngay khi biết trạng thái, không phụ thuộc GET bảng; TA không có nút ở khối này. GET bảng lỗi vẫn báo lỗi và có «Thử lại». Giữ phép so xuyên ba nhánh; giữ nguyên P-11-58 trước khi status về (`:75–85`, `gradebook-idle.spec.ts:14–23`). | 10b (P-11-315) |
| `threads.spec.ts:30,76–77,189,247–248` | nhãn chờ, «AI», lý do khoá cũ | chữ theo vai và S04-3/4/5/12. Kiểm lý do khoá và nháp theo US-UIR-04 AC3; giữ ca 503, khoá giờ thi và quyền hiện có. | 04 (P-11-250) |
| `attendance-window.spec.ts:49–55,117–126,136–169`; các ca bấm nút của `attendance.spec.ts` | nút ở đầu trang | kiểm nút tại thanh đáy theo S05-2/3; giữ lỗi nghiệp vụ và lối mở/đóng vòng | 05 |
| `attendance.spec.ts:141,157,256,269,362` | dòng riêng «Đã lưu điểm danh · …» | chuyển neo sang trạng thái và nút lưu tại thanh đáy theo S05-4; không dựng dòng hoàn tất riêng. Giữ các kiểm dữ liệu, số lần ghi, mất mạng, số hàng và thời gian. | 05 (P-11-251) |
| `attendance.spec.ts:7,223–298,681–703` trên `eabe6026`; đối chứng bridge | Helper và một số assertion ghim khóa không có `v2` | `QKEY` trỏ đúng khóa v2 cho các ca nháp hiện hành; fixture legacy dùng helper riêng. Giữ kiểm reload, chốt offline, logout và đúng payload/người ghi (hai `sub`/`sid` khác nhau khi đổi người). Bổ sung `ACK`/`DISCARD` muộn cùng/khác buổi, đối chứng `KEEP_OPEN`; kiểm đích và lùi, cả legacy đổi muộn/mất dấu, tab chỉ đọc và lấy lại khóa qua GET. Giữ RL2/RL3 cho v2 đã lưu bền: mất ACK rồi đồng bộ lại với cùng khóa, ID và version; DB đúng một sự kiện hoặc một lần chốt. GET trùng giá trị không thay ACK. Chưa có khóa phải 0 ghi cả thao tác ngoài hàng đợi; khác buổi không khóa nhầm. Không nới assertion dữ liệu hay số ghi. | Vá riêng điểm danh (P-11-345) |
| `attendance.spec.ts:548–570` trên `eabe6026` — hai ca «S05 review 3: tải lại ô tự lưu» | Dùng cùng `QKEY` và cùng kỳ vọng «Giữ của tôi» → PUT cho kho cũ không `version` và nháp có `version: 1`. | Tách hai ca. **Legacy không version:** gieo đúng khóa cũ; reload và mất mạng/kết nối lại chỉ báo đối soát thủ công, giữ nguyên dữ liệu legacy, không nhập vào v2, **0 PUT**. **Nháp v2 có `version: 1`:** gieo `QKEY` v2; GET của người khác trả `version: 2` thì báo xung đột, giữ nháp `version: 1`, **0 PUT** sau reload và mất mạng/kết nối lại cho đến khi bấm «Giữ của tôi». Chỉ sau lần chọn đó mới gửi đúng **1 PUT** với `version: 2` theo AC3. Giữ ca hai PUT mất ACK `:604–639` (PUT gửi lại vẫn `version: 1`, GET không phải ACK), ca nhận ACK thật `:572–602` và các `abort("internetdisconnected")`. | P-11-345, bổ sung neo kiểm |
| `attendance-window.spec.ts:401/455` (`outcome = "409 v2 đã cũ"`) và `:472/514` (`latest = "EXCUSED"`) trên cả `eabe6026` và `95c11245` | GET v3 trùng `EXCUSED` thì bỏ xung đột và coi như đã lưu, dù PUT trả `409` v2. | Trước phần kiểm sạch, thấy xung đột theo v3 và cả «Giữ của tôi» lẫn «Lấy của» người đánh dấu v3 (ca `latest = "EXCUSED"`: «Lấy của Cô Lan», không «Lấy của Thầy Nam»). Nháp v2 còn `EXCUSED`, `version: 1`; chưa báo «Đã lưu», tổng đúng **1 PUT** (`EXCUSED`, v1). Bấm «Lấy của» người v3: không gửi thêm, giữ kiểm sạch cũ và trạng thái «Vắng phép». Sửa sang `LATE` mới gửi đúng PUT thứ **2** với `version: 3`; giữ kiểm payload và các hàng/vòng khác. Không đổi nhánh ACK v2 thật về muộn, sửa tiếp khi PUT đang bay, `latest = "ABSENT"`, ca mất ACK, `abort` hay fixture khác. | P-11-345, bổ sung neo kiểm đích/lùi |
| `attendance-display.spec.ts:39` trên cả hai nền P-11-345 (`eabe6026`, `95c11245`) | `toBeHidden()` có thể đạt trước khi H1 mount; không chứng minh tiêu đề còn trong cây trợ năng và chỉ ẩn thị giác. | Đợi QR hiển thị rồi kiểm đúng **một** heading trong cây trợ năng, tên khớp chính xác «Màn chiếu điểm danh», level 1; trên chính H1 đó kiểm computed `position: absolute`, rộng và cao `1px`, `overflow: hidden`, `clip: rect(0px, 0px, 0px, 0px)`. Theo DESIGN §14.8.1, SRS FEAT-attendance-selfcheck §7 và US-AS-08 AC2; giữ ca cũ về QR, mã đầu/mã kế, thời gian và số lần gọi, «Đóng điểm danh» đúng một lần, «Đã đóng» và số cuối. Không sửa mục tiêu sản phẩm, fixture hay các ca khác. | P-11-346, áp cho cả hai nền P-11-345 |
| `practice.spec.ts:16–22,28,41,74,134`; `practice-flow.spec.ts:22,53,68,84` | nút và tooltip theo chủ đề, «Bắt đầu thi thử» | Theo S06-1/2/7: «Luyện {chủ đề}, N câu», hàng thiếu câu không bấm được, «Bắt đầu» (khớp chính xác) ở tab «Thi thử». Giữ kiểm đáp án, quyền, mất mạng và hợp đồng API. | 06 (P-11-252) |
| `practice-mock-reload.spec.ts:15,47`; `practice.real.spec.ts:92`; `qc-s10-real.spec.ts:62`; `quiz-integrity.spec.ts:35` | Năm locator nút «Bắt đầu thi thử» chưa có trong dòng trên | Chỉ đổi locator nút ở tab «Thi thử» thành «Bắt đầu» (khớp chính xác) theo S06-7. Giữ nguyên mọi kiểm mất mạng, tải lại, đáp án, quyền và E2E thật. | 06 (P-11-295) |
| `class-join.spec.ts:715–748` | hai ca guidance flags ghim năm chữ «Bật/Tắt» | Thay đúng năm kiểm bằng checked/unchecked trên switch «Lưu ý chấm» của đúng hàng: chưa bật → bật lạc quan → tắt sau «Hoàn tác»; ca 409: chưa bật → bật theo bản máy chủ sau tải lại. Giữ bốn nhãn, quyền GV/TA, công tắc khoá, câu Hoàn tác, đủ hai payload và version, báo lỗi và «Thử lại» tại dòng. | 07 (P-11-313) |
| `class-join.spec.ts:751–808,845,847,854,1178,1189` | nút lưu cả biểu mẫu, trạng thái, 422/409 và tỷ lệ `0,xx` | Tách sao chép/tạo lại mã khỏi tự lưu: 0 nút chính trên màn, giữ xác nhận, số lần/đích tạo lại, thông báo và clipboard. Bật «Cần giảng viên duyệt» thì PUT ngay với v2. Kiểm đủ năm trường ở từng PUT, lần kế dùng version vừa nhận, cuối đủ ba thay đổi và GET khớp. Tách `422` giữ chữ «3», lỗi tại ô, GET giữ giá trị cũ và không tự gửi lại, khỏi `500` hoàn nguyên dòng lỗi. Giữ hai lối `409 VERSION_CONFLICT`, kiểm quyền và payload/version. Đổi tỷ lệ theo S07-10, giữ dữ liệu thử và giá trị gửi. Dev không sửa `qc-*`. | 07 (P-11-253, P-11-313) |
| `class-join.spec.ts:861` | Ngưỡng chỉ đọc của TA còn ghim «0,60» | Chỉ đổi kết quả hiển thị thành «60 %» theo S07-10. Giữ ca TA bị khoá và 0 PUT; không đổi payload, hoàn nguyên hay các kiểm `409`. | 07 (P-11-318) |
| `class-join.spec.ts:1227–1245` | Ca Điểm danh còn ghim chu kỳ và lựa chọn «Chỉ app» trong một PUT | Sau PUT bật điểm danh, đợi hàng đợi trống, nhập `20` và blur khỏi ô chu kỳ. Đợi PUT đầy đủ với v3, `require: "WEB"`, `rotate_seconds: 20`; chỉ bấm «Chỉ app» khi PUT đó đã đi. PUT kế dùng v4 do máy chủ trả, `require: "APP"` và vẫn `rotate_seconds: 20`. Dời chỉ số lượt sau; giữ kiểm vị trí/bán kính, 422 do máy chủ từ chối CIDR `khong-hop-le`, chữ vẫn còn và ca TA bị khoá, 0 PUT. Không bắt tách nếu cả hai thay đổi còn chưa gửi. | 07 (P-11-319) |
| Hai PUT tới `join-settings` và `settings` cùng lớp | Ca cũ chỉ kiểm nối version trong từng đích | Bổ sung hai thứ tự gửi, phản hồi thành công dùng phiên bản thật (không đoán +1), base chờ khớp và không khớp. Kiểm người khác ghi xen → `409 VERSION_CONFLICT` và giữ lối riêng từng đích; lỗi hoặc mất ACK không nâng base. Đổi lớp không dùng lại version lớp cũ. Giữ mọi kiểm cũ. | 07 (P-11-319) |
| ACK `PUT /settings` trước PR-07 | Đọc `Detail` qua pool sau commit có thể trả version của người khác | QC kiểm cùng base 10 và DB cuối 13: tx tự ghi ba nhóm → ACK 13; tx chỉ commit 11, có ghi ngoài 11→13 trước phản hồi → ACK vẫn 11 cả body cài đặt lẫn version, PUT kế dùng 11 gặp `409`, không ghi đè hay tự retry. Barrier ngay sau DB `COMMIT`, trước điểm đường cũ đọc `Detail`; không chỉ giữ HTTP sau khi lấy body. Chứng minh ghi ngoài hoàn tất khi ACK còn chờ. Giữ ca join xen v3 theo phiếu; QC 2 chỉ góp tiêu chí đối chiếu và làm 0a. | Backend riêng trước 07 (P-11-322) |
| `audit.spec.ts:18–64` | cột cũ, gõ mã đối tượng, bấm tên để lọc, tải thêm | dùng nhãn mới, chọn đối tượng, lọc người từ «⋯», một «Tải thêm». Giữ kiểm tham số, phân trang, lỗi, quyền. Kiểm A → B → A bằng số GET ở E2E giả; kiểm ghi `VIEW_LIST` bằng `TestAuditViewIsAudited` và lượt QC trên bản thử. Dev không sửa `qc-*`. | 08 (P-11-254) |
| `audit.spec.ts:92` | Ca 375 px đòi thấy bảng, trái S08-6 | Tìm danh sách mang tên «Nhật ký kiểm toán» và kiểm đúng 2 mục. Giữ bề rộng 375 px và kiểm trang không tràn ngang. | 08 (P-11-297) |
| `qc-real-audit.spec.ts` | Ca thật còn ghim cột «Khoá đổi», bảng và thao tác gõ đối tượng `qc_audit` | **Nợ QC:** QC tự cập nhật nhãn, cách tìm bảng hoặc danh sách theo bề rộng và cách chọn đối tượng theo S08 trước lượt chạy thật. Không nới kiểm; dev không sửa ca QC. | 08 (P-11-297) |
| `class-join.spec.ts:908–995`, `load-more.spec.ts:68–74` | quyền và phân trang Thành viên | giữ các kiểm cũ. Thêm ca trang đầu toàn `ROSTER` rồi tải thêm có hàng qua mã/được gán; kiểm ô trống và đổi lọc/tab theo S10-20. | 10c (P-11-271) |
| `insights.spec.ts:53–72,109,116,125,174,204,209,254–255,257,298` | dòng giai đoạn chưa được kiểm vị trí; tên nhóm, chữ ghim cũ | kiểm dòng trạng thái theo S10-22. Đổi tên nhóm cùng nút/thành công theo S10-21, giữ phép cấm chữ «Nên làm» đỏ và kiểm riêng vạch `rule`. Giữ POST, 202, khoá chống ghi lặp, tải báo cáo mới, quyền và nháp. Ngày ở :48,78 thuộc PR-02. | 10c (P-11-261, P-11-272) |
| `qc-real-insights.spec.ts:32,61–62,203–204,218–219`, ca quyền INS-3 | bộ dò nút/nhóm vẫn theo tên «Tạo thread ghim» | **QC** đổi bộ dò dương sang «Ghim câu hỏi cho lớp», giữ phép đếm ≤ 8 ở :32. Kiểm cấm/ẩn phải bắt cả hai tên; giữ các kiểm quyền cũ. INS-2 xác nhận bản ghi đã ghim, không có bộ dò chữ thành công để đổi. Giữ POST, `202`, khoá chống ghi lặp, nháp, tải và dữ liệu báo cáo. Dev không sửa `qc-*`. | 10c (P-11-336) |
| `analytics-exam.spec.ts:37–108`; `escalation.spec.ts:241–256,636–642` | chưa đo khung/màu, vị trí rỗng hoặc kiểu nút «Gỡ» | Theo S10-23/24: không tab cấp trang, giữ «Theo bài / Theo tuần», đo khung/màu và trục tên dài ở 1440; kiểm tên đầy đủ khi trỏ/chạm, bảng hẹp ở 390, lọc theo số gốc và rỗng chỉ khối câu sai. Giữ kiểm số, thứ tự, con trỏ, đích, quyền, thử lại. Hộp thư: lọc không nền đen, rỗng thẳng lề, «Gỡ» `danger`, đúng một DELETE. | 10c (P-11-273/288/311) |
| `qc-uiux91-w2-real.spec.ts:205–222,273–283` (TC-UX05-1/2/3/11) | rỗng ghim câu hướng dẫn và nút «Xem tất cả» cũ | QC (`t1h`): chỉ sau GET 200 trả rỗng mới kiểm tiêu đề «Chưa có câu hỏi cần xử lý» thẳng lề; không có câu hướng dẫn và nút cũ. Ở 375 px giữ không tràn, đo ≥ 44 px trên vùng bấm của bộ lọc «Tất cả» thực tế. Giữ ca đang tải khác rỗng và ca GET lỗi có «Thử lại». Dev không sửa `qc-*`; không cấp quyền chạy web thật. | 10c (P-11-328) |
| `escalation.spec.ts:676` («inbox claim lost») và ca đổi lớp từ deeplink | ca `409` chưa đi tới lúc phiếu mở lại; ca nhiều lớp chưa kiểm URL và request chi tiết khi đổi lớp | Sau `409` giữ đúng phiếu, đóng «Lý do đóng», không tự mở lại. GET `v2` là `CLAIMED` bởi đúng người thắng: giữ tên và giờ nhận. GET `OPEN` ở version mới: hiện «Nhận», 0 POST đến khi bấm; bấm gửi đúng một POST `/claim` với version mới. Lớp A mở `?ticket=a` → lớp B không có `a`: bỏ `ticket=a`, không GET `/courses/{B}/tickets/{a}`, không hiện chi tiết cũ; giữ lối về danh sách B. Giữ quyền, nháp, thử lại và ca danh sách nhiều lớp. | 10c (P-11-338); ca `409` → `OPEN` chưa đạt thì chặn. |
| `documents.spec.ts:17,46–47,75–91,108,135,174–216`; `qc-uiux91-w5g-real.spec.ts:104–125` | vùng thả mở chọn tệp, công tắc, ngăn đoạn, ca menu chỉ log, ca «Hoàn tác» chưa bấm | Nút tải mở chọn tệp bằng phím; vùng nhận thả và mở ngăn theo S10-15/16/18. Dùng assertion trên đúng hàng: mở menu/menu con bằng phím, kiểm từng lệnh và kết quả, lệnh khoá không PATCH. Bấm «Hoàn tác» thật sau PATCH thành công, kiểm gửi version mới và trạng thái trở lại; tách nhánh `500`/«Thử lại». Giữ kiểm SV/thư viện/quyền. Chưa sửa `qc-*` ở lượt này; dev không sửa ca QC. | 10b (P-11-260, P-11-315) |
| `calendar.spec.ts:42–55,134–159,173–180` | nút «Thêm vào lịch» riêng, ca SV đo chính nút đó ở 375 | Mọi vai đang có quyền mở «Thêm vào lịch» từ «⋯», kể cả SV. Đo nút mở menu ≥ 44 px, kiểm chọn mục ICS bằng phím. Giữ M8, không cuộn ngang, hàng Danh sách, vòng đời ICS, quyền và ca sửa/xoá. | 10b (P-11-260, P-11-315) |
| `documents.spec.ts:34` (DEF-R6-U11) | sau `runFor(6000)` còn đòi chữ «Sẵn sàng» | Chỉ thay neo đó: xác nhận đã nhận `READY` cho đúng ID; hàng còn, ô Trạng thái tồn tại và rỗng, không còn «Đang xử lý». Giữ tên ca, mốc 5/35 s, ca hàng mới và polling. | 10b (P-11-329) |
| `table-menu.spec.ts:7,30` (P-11-233) | ca Tài liệu một hàng còn ghim hai mục | Chỉ thay mảng của `/documents`, GV, `READY` `true/true`: «Đổi loại», «Ngừng dùng cho Trợ lý AI», «Ẩn với sinh viên», «Lập chỉ mục lại», «Xoá», đúng thứ tự và đủ năm mục. Giữ so khớp chính xác, các ca ADMIN, Home/End, resize, Esc, focus, scroll và xác nhận Xoá. | 10b (P-11-334) |
| `qc-uiux91-w5b-real.spec.ts:198–226`; `qc-uiux91-w5e-real.spec.ts:43–56` (TC-UX18) | công tắc hiển thị tìm theo vị trí hàng, kết quả chỉ ghi log | QC (`t1h`) định vị đúng hàng theo ID tài liệu, mở «⋯» và chọn lệnh hiển thị tương ứng. Kiểm lần ghi lỗi hoàn nguyên, bấm «Thử lại» và kiểm kết quả. Sau 5 lần đổi thành công, kiểm trạng thái đảo và còn đúng sau tải lại, rồi khôi phục trạng thái ban đầu. Giữ kiểm lớp gốc/lớp nhận và SV. Dev không sửa `qc-*`; không cấp quyền chạy web thật. | 10b (P-11-327) |
| `exam.spec.ts:645–668` (ca `student exam list`, trước đây `:577–596`) | nút cho từng bài thi, định dạng điểm cũ | theo S11-6: tìm đúng đích theo tên bài, giữ bài Sắp tới không có lối mở nếu không đích; tối đa một nút chính cả trang, kể cả gộp lớp; trùng hạn chọn hàng đứng trước. Giữ kiểm điểm, không lộ, nhóm, vùng chạm và ca `/take`. | 11 (P-11-262/326) |
| `qc-real-assignments.spec.ts:8–24` (`ASG-1`) | đếm CTA từng hàng; so DB trước khi mở hết các trang | QC2 được sửa đúng ca ASG-1: giữ một liên kết đúng chi tiết mỗi hàng, 1 CTA trên toàn tập đã tải nếu có bài hợp lệ, 0 nếu không hoặc lớp `ARCHIVED`. Với SV có ghi danh `ACTIVE` ở lớp `ACTIVE`, bấm «Tải thêm» tới hết cursor rồi so số hàng với số bài đã công bố đúng lớp trong DB. Không bỏ phép so. Giữ nhóm, nav, quyền và ca 375; không sửa ca QC khác. Dev không sửa `qc-*`. | 11 (P-11-326, P-11-342) |
| `library.spec.ts:23–31,97–105,112,122,128` | đếm «Xem», canh mép nút và nhãn hỏi cũ | Một liên kết đúng tài liệu mỗi hàng, không có «Xem» riêng; đo mép `›` giữa hàng có/không menu, giữ lọc Loại/Chủ đề/Tuần cùng hàng ở desktop. Ca không có quyền hỏi không hiện cả tên cũ và mới, không POST. Giữ lối xem/tải, quyền và thân yêu cầu hỏi đúng tài liệu. | 11 (P-11-263/326) |
| `me.spec.ts:56,84–94,337` | dấu chấm, `weeks=[]` với `0` mặc định, gập ở 375 | Chỉ bỏ dấu chấm câu phát biểu. Giữ «Đang tắt»; không mẫu và số mặc định 0 thì ẩn, số dương thật thì giữ một dòng; có mẫu toàn 0/toàn 30 giữ số, chỉ khác nhau mới vẽ biểu đồ. Giữ gập/1.600 px ở 375 theo US-UX91-20 AC8; kiểm số khi mở. | 11 (P-11-326) |
| `account.spec.ts:580–605`; `checkin-code.spec.ts:51,98` | danh sách phiên và câu điểm danh cũ | Theo S11-7/11: thêm ca >4 phiên, «Thiết bị này» luôn đứng đầu dù lần dùng cũ hơn, nút đếm cả phiên này. Giữ IP che, số xác nhận, thu hồi phiên ẩn và giữ phiên này. Điểm danh giữ quyền và kiểm không POST khi lớp không dùng mã. | 11 (P-11-263/326) |
| `account.spec.ts:71,126,377,436,449–467` | tên liên kết, tiêu đề, chữ báo gửi thư cũ; `FORGOT_MSG` dùng cho cả phản hồi giả và phép kiểm UI | Giữ tên liên kết (:71,126), tiêu đề (:459); đổi đúng chữ (:377,436,467) theo §6.13. Kiểm câu xác minh dùng một lần và lời báo UI giống hệt cho email có/không có tài khoản. Ca quên mật khẩu kiểm trực tiếp câu UI đã chốt cho cả `202` và `429`, không lấy câu từ body giả `202`; giữ `Retry-After` và đếm lùi. Kiểm Tab thật khi «Đăng nhập» khả dụng theo S15-2, gồm nút Hiện/Ẩn. Giữ luồng xác thực, hợp đồng API, lỗi tại ô và ca không JS. | 15 (P-11-276, P-11-341) |
| `panels.spec.ts:168–205` | ca khung auth đo bố cục nhưng chưa kiểm bề mặt ở điểm gãy | Giữ một Panel trong DOM, H1 ngoài, NEST/TITLE, lề và AUDIT trên các đường dùng khung đang kiểm. Thêm đối chứng CSS đã tính: 719 px không viền/không bóng, 720 px viền 1 px/không bóng. Không thay oracle bố cục bằng kiểm CSS. | 15 (P-11-341) |
| `observability.spec.ts:46–48,97–101,124–150`; `decision-observability.spec.ts:37–79,95–100` | số trong câu «24 giờ qua», chỉ kiểm tham số lọc | đọc theo nhãn / giá trị. Kiểm không GET lại tổng quan khi lọc yêu cầu, giữ số, đơn vị, quyền, vị trí bảng và kiểm không lộ. | 12 (P-11-264) |
| `escalation.spec.ts:465–486` | ca thư lỗi đòi hiện «Không có thư lỗi» | đợi GET thành công với danh sách rỗng rồi kiểm không còn cả khối, kể cả tiêu đề; không hiện câu rỗng cũ. GET lỗi: kiểm thông báo lỗi và «Thử lại» gửi lại GET. Giữ ca ADMIN có dữ liệu: bảng, người nhận đã che, không lộ thân hay payload. Giữ ca giảng viên không thấy mục. | 12 (#117, P-11-302) |
| `account.spec.ts:781,784,799` | nút gửi lại lời mời trên hàng, chữ «Đang dùng» sau Hoàn tác | lệnh chỉ trong menu hàng được mời; Hoàn tác bỏ «Đã khoá», giữ phép kiểm PATCH, version, lọc và quyền | 12 (P-11-265) |
| `account.spec.ts:720–751` | Ca 375 px tìm và đo nút «Gửi lại lời mời» trên hàng | Theo S12-8, kiểm không còn nút «Gửi lại lời mời» trên hàng. Mở menu của đúng hàng được mời và đo mục «Gửi lại lời mời» trên một dòng. Giữ kiểm số lượng và vị trí ba menu, nhãn «Lần cuối:» cùng dòng với giá trị, và POST gửi lại đúng người. | 12 (P-11-300) |
| `contrast.spec.ts:94–109` | Ca tương phản nhãn trạng thái ở `/admin/users` dựa vào «Đang dùng» để đủ số nhãn | Theo S12-6, không khôi phục nhãn «Đang dùng». Thêm một hàng «Đã khoá» vào fixture riêng của ca; giữ ít nhất 3 nhãn trên nền Panel và tương phản của từng nhãn ≥ 4,5:1. | 12 (P-11-300) |
| `settings-integrations.spec.ts:86–89,110–123,185–192` | giờ cũ; thử kết nối và lối khoá | giờ theo §4.2, nút «Kiểm tra kết nối». Vai không có quyền thử: **0 nút theo cả «Test kết nối» lẫn «Kiểm tra kết nối»**. Giữ quyền đồng bộ, 202/429, 409/422, Teams khoá và bí mật chỉ ghi. | 12 (P-11-266) |
| `decision-settings.spec.ts:32,79,97,109–118,197–207`; `settings-llm.spec.ts:43–69,293–296,348–356` | tên thử cũ, nút nâng cao và theo lớp mở trực tiếp, lối thêm bị lặp | theo S14-1/3/4/5, thao tác qua menu đúng cổng và kiểm bốn tổ hợp nhà cung cấp. Giữ kiểm thời hạn, quyền, không lộ khoá, ngưỡng và API. | 14 (P-11-267) |
| `settings-llm.spec.ts:31–41` | Kiểm «Theo lớp», «Cài đặt nâng cao» của cổng hiện sẵn như nút | Mở «⋯» của đúng dòng cổng theo S14-3; kiểm hai mục hiện trong menu và không đỏ. Giữ trần ≤ 1 nút chữ đỏ khi mới mở trang, «Đổi hạn mức» là `ghost` và «Cài đặt nâng cao» của tác vụ là `ghost`. Không đổi `decision-settings.spec.ts:168`: đó là nút trong biểu mẫu nhà cung cấp Jev, không phải mục của cổng. | 14 (P-11-296) |
| `settings-llm.spec.ts:165–201,251–261` | nhãn riêng dự phòng, câu và thanh ngân sách | theo S14-2/6/7; kiểm chỉnh dự phòng, không chọn Jev, tỷ lệ trước khi làm tròn, chỉ ngày/chỉ tháng/cả hai/không có hạn mức. Giữ cấm vòng tiến độ, số liệu và hợp đồng API. | 14 (P-11-268) |
| `private-chat.spec.ts:24–28,53–74`; `chat-layout.spec.ts:80–104`; `mobile-review.spec.ts` ca M9 | neo hình học còn cần `Panel`; gợi ý dạng hàng | sau K5, kiểm không `Panel` và đo theo ngăn hội thoại/thanh dưới. Giữ kiểm mép, ô soạn dính đáy, màn thấp, cuộn, focus và chip «chỉ điền, không gửi». PR-02 chỉ đổi lề M9 theo P-11-269. | 13 (P-11-274) |
| `panels.spec.ts:271,279–281` | tên ca và hai kiểm `/chat` còn đòi `Panel` | đổi tên ca cho đúng; chỉ ở `/chat`, kiểm `chat-thread` và Composer hiện, đều ngoài `Panel`; `main` có đúng 0 `Panel` theo S13-1. Giữ nguyên năm màn khác và helper. | 13 (P-11-331) |
| `panels.spec.ts:248,425` (#161 `8312b59e`, CI `49337066796`) | hai ca 16 route SV vẫn chờ hoặc đo `Panel` ở `/chat` | Chỉ ở `/chat`, chờ hội thoại đã tải và Composer thật cùng hiện; `main` đúng 0 `Panel` ở 1440/1024 và 375/390, không dùng `regionFault` để qua. Ở 375/390 đo hai mép khung `Split` phẳng thay `Panel`, giữ 16 px ±0,5 px. Giữ `AUDIT` ở 375/390, `TOUCH` ở 375 và mọi kiểm khác; không loại route nào. | 13 (P-11-337, bổ sung P-11-331) |
| `landing.spec.ts:28,31,183–218,274–302` | chân trang, bốn H2 và ba đầu mục `#so-do` còn chữ cũ; tên ca :207 nói mỗi số có hình | Đổi đúng chân trang và bốn H2 theo §6.13, giữ H1 và đủ tám H2 đúng thứ tự (chín mục). Giữ hai CTA đúng đích, không lộ tài khoản demo, khách mới 0 API. `#so-do` có bốn dòng, **một ảnh Sổ điểm cho cả khối**; sửa tên ca :207, không thêm hình cho từng số. `#ky-thuat` có ba số thử tải. So đúng mô tả trang và `og:description`, kiểm `currentSrc` ở nhiều bề rộng/DPR; giữ cuộn, giảm chuyển động, ảnh không script, gạch màu/nền theo §6.13 và nguyên ca video. | 15 (P-11-275, P-11-341) |
| `qc-uiux91-w6-shots-real.spec.ts:7,17–30`; `qc-uiux91-w6-real.spec.ts:431` | script ảnh tìm H2 cũ; ca QC còn ghim chân trang cũ | Chỉ QC `t1h`: script ảnh dùng `#ba-man`, `#bai-nop`, `#so-do`, `#vai` và `footer[aria-labelledby="cta-title"]`; giữ hai cỡ 1440/390 và các khung theo cuộn. Ở :431 chỉ thay câu chân trang theo §6.13, giữ kiểm HTML/JS không lộ dữ liệu demo, ghi công đồ án và các liên kết. Dev không sửa `qc-*`. | 15 (P-11-341, bổ sung P-11-332) |
| `qc-landing-real.spec.ts`; `qc-uiux91-w6-real.spec.ts` | chữ, số, khung và nguồn ảnh cũ; ca lỗi có thể không chặn nguồn đang dùng | **QC `t1h`** chỉ sửa hai tệp theo S15 và [US-UX91-08 AC13](../FEAT-uiux-91/US.md) hiện hành; AC6 đã bỏ trần 90 KB/ảnh. Kiểm `currentSrc` nhiều bề rộng/DPR, xác nhận chặn đúng nguồn được chọn. Giữ giảm chuyển động, không JS, quyền, video và bố cục khi lỗi. Dev không sửa `qc-*`. | 15 (P-11-332) |
| `visual.spec.ts` | 26 ảnh mốc | lấy lại từ CI; cách duyệt ở plan mục 5 | mọi PR |
| `qc-uiux91-w1.spec.ts:155` | dò tooltip trên cả trang | **QC 2** giới hạn bộ dò vào tooltip của đúng nút đang kiểm. Giữ lý do, thao tác và các kiểm khác; dev không sửa. | 02 (P-11-270) |
| `qc-*-real.spec.ts` | chữ và nút cũ | **QC** sửa khi chạy lượt của mình; dev không sửa tệp `qc-*` | – |
