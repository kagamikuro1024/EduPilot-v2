# FEAT-ui-refresh: Đặc tả sửa giao diện (Sprint 11.5)

Phiên bản 0.2 (M2) · 2026-12-14 · Trạng thái: **DRAFT**. Đọc `US.md` trước (quyết định D1–D6, câu hỏi Q-UI-*).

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
| F-18 | Cao | `nested-interactive` ở Chấm bài trên điện thoại | Đúng: tab Bài tập đặt `<a>` trong `<div role="button">`. Tab «Chưa khớp» có nút trong hàng bấm được, cùng lỗi | **Làm** | Sửa ở `DataTable`, không vá từng màn | 03 |
| F-19 | TB | 97 và 121 vùng bấm < 32 px ở Điểm danh | **Sai**: ô nằm trong `<label>` 44 × 44 | **Bỏ (sai / đã có)** | – | – |
| F-20 | TB | Vùng bấm nhỏ ở Nhật ký 33, Ngân hàng câu hỏi 21, Cấu hình LLM 12 | Đúng: nút `sm` 30 px, ô tích 16 px trong cột 40 | **Làm** | `sm` lên 32; cả ô bảng nhận bấm | 02, 03 |
| F-21 | TB | Vòng focus màu đỏ | Đúng | **Làm** | Vòng màu mực | 01 |
| F-22 | Thấp | Đổi ink-3 theo nền ngà | – | **Bỏ (trái quyết định)** | Nền giữ trắng (D1) | – |

### Responsive

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-23 | Cao | Tiêu đề dài tràn ngang ở chi tiết Hỏi đáp | Đúng: `h1` thiếu `overflow-wrap` | **Làm** | Sửa ở `PageHeader`, mọi màn cùng hưởng | 02, 04 |
| F-24 | TB | Thanh trên xuống hai dòng, nhãn đáy «Cấu hình LLM» bị ngắt | Đúng | **Làm** | Một dòng, có dấu `…`; nhãn ngắn «Cấu hình» | 09 |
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
| F-48 | Thấp | Chuỗi mũi tên, chữ «Thread» | Đúng, chữ do backend sinh | **Cần quyết** | Q-UI-6 | 09 |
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
| F-64 | – | Số liệu lớp học: câu tóm tắt rồi mới tới biểu đồ | Đúng, nhưng số liệu tab này là giả (N-1) | **Cần quyết** | Q-UI-1 | 10 |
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
| F-81 | TB | Điểm danh: lớp không dùng mã vẫn có mục | Đúng, cố ý (P-11-137) | **Cần quyết** | Q-UI-7; thêm một câu ở trạng thái rỗng | 11 |
| F-82 | TB | Thư viện: tự focus, viền đỏ | Một phần: điện thoại đã không tự focus | **Làm một phần** | Viền hết đỏ ở PR-01 | 01 |
| F-83 | Thấp | Thư viện: nhãn PDF và nút «Xem» lặp | Đúng | **Làm** | – | 11 |
| F-84 | Thấp | Kết quả của tôi: khung, dấu chấm thừa, biểu đồ phẳng | Đúng | **Làm** | – | 11 |
| F-85 | TB | Tài khoản: 11 dòng «Trình duyệt khác» | Đúng | **Làm một phần** | Hiện 3 dòng, «Xem tất cả». Không gộp: mỗi dòng là một phiên có nút đăng xuất riêng | 11 |

### Quản trị

| # | Mức | Phát hiện | Kiểm với `main` | Quyết | Ghi chú | PR |
| --- | --- | --- | --- | --- | --- | --- |
| F-86 | TB | Hôm nay: rỗng kép | Đúng | **Làm một phần** | Bỏ khung. Không thêm ô số: cần API | 09 |
| F-87 | Cao | Quan sát AI: mọi mục bọc Panel | Đúng | **Làm một phần** | Bỏ bóng, gộp mục; giữ tối đa một khung mỗi vùng | 12 |
| F-88 | Cao | Quan sát AI: «24 giờ qua» là chuỗi chữ | Đúng, là quyết định cũ | **Cần quyết** | Q-UI-9 | 12 |
| F-89 | TB | Quan sát AI: bộ lọc lệch cạnh tiêu đề | Đúng | **Làm** | – | 12 |
| F-90 | TB | Quan sát AI: đầu bảng hồng, rỗng lớn, «Xem thêm» | Đúng | **Làm một phần** | Màu và rỗng sửa theo token. Giữ nút tải thêm | 01, 12 |
| F-91 | Thấp | Lớp học: đầu bảng hồng | Đúng | **Làm** | Kèm lỗi N-2 | 01, 03 |
| F-92 | TB | Người dùng: «Đang dùng» lặp | Đúng | **Làm** | Chỉ hiện trạng thái bất thường | 12 |
| F-93 | Thấp | Người dùng: nhãn ô tìm lệch | Đúng | **Làm** | – | 12 |
| F-94 | TB | Người dùng trên điện thoại: tiền tố thừa, menu lệch | Đúng | **Làm** | Hàng hai dòng, menu góc phải | 12 |
| F-95 | Cao | Nhật ký: mã thô | Đúng | **Cần quyết** | Q-UI-10 | 08 |
| F-96 | TB | Nhật ký: giờ có giây, ô lọc gõ mã | Đúng | **Làm** | Ô chọn tên tiếng Việt | 08 |
| F-97 | TB | Nhật ký: gộp hàng giống nhau | Đúng | **Cần quyết** | Q-UI-10, đề xuất bỏ | – |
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
- axe 0 lỗi trên các màn đó, `bash scripts/ui-antipatterns.sh` sạch.
- Ảnh mốc lấy từ CI, không sinh trên máy dev.
- Không nới assertion cho xanh. Assertion ghim giá trị cũ chỉ đổi theo bảng ở mục 7, ghi mã mục trong commit.

### 2.2 Đọc bảng truy vết

«Đúng» nghĩa là BA thấy nguyên nhân trong mã. Phát hiện chỉ nhìn được khi chạy thì dev xác nhận bằng ảnh «trước».

### 2.3 Chỗ chạm việc khác

| Tệp | Việc khác | Thứ tự |
| --- | --- | --- |
| `features/chat/RealChat.tsx`, ảnh `chat-390.png` | #40, việc A3 và D2 (#38 đã merge) | PR-13 làm **sau** khi các việc này lên `main` |
| `features/settings/llm/*` | #40 | PR-14 làm **sau** #40 |
| `features/threads/*` | Sprint 12 | Sprint 11.5 làm **trước**; Sprint 12 dựng trên bố cục mới |
| `backend-go/internal/mail/templates.go`, `today/providers.go` | Sprint 12 | PR-00 (mục 4.3) làm trước Sprint 12 |

### 2.4 Câu giải thích thêm mới (PM đã duyệt 14/12)

Luật D4: mỗi màn tối đa một câu. Bảng này là danh sách **đầy đủ**; câu không có ở đây thì không được thêm.

| # | Màn | Nguyên văn | Vì sao thiếu thì không được |
| --- | --- | --- | --- |
| C-1 | Hôm nay của sinh viên chưa có lớp, và `/join` | «Hỏi giảng viên để lấy mã lớp.» | Màn đầu tiên của sinh viên mới. Không có mã thì không đi tiếp được, và không chỗ nào nói mã lấy ở đâu. Thay cho câu «Mã gồm 7 chữ và số.» (xoá). Placeholder đổi từ `AN7K2MQ` sang `Ví dụ: ABC1234` |
| C-2 | Điểm danh của sinh viên, lớp không dùng mã | «Giảng viên điểm danh trực tiếp trên lớp.» | Tiêu đề «Lớp này không điểm danh bằng mã» khiến sinh viên không biết mình có được điểm danh hay không |

Đã cân nhắc rồi bỏ: Hộp thư trống (không có việc gì phải làm), Sổ điểm chưa có công thức (nút «Thiết lập công thức» đã nói việc), Lỗ hổng kiến thức trống (đã có nút).

### 2.5 Làm trước sprint, không tính vào PR nào ở đây

PM đã giao dev ngày 14/12, PR riêng.

| Mã | Việc |
| --- | --- |
| N-1 | Ẩn tab «Hoạt động» ở `/analytics` |
| N-2 | Nút tải thêm ở Thành viên lớp, Người dùng, Lớp học, điểm đã chốt (`FinalizeGrades.tsx:128`), chuyên cần trong hồ sơ (`RealProfile.tsx:124`) |
| N-3 | Phiên đăng nhập thật không bao giờ dựng màn `Demo*`: chọn «Tất cả lớp của tôi», chưa có lớp, hoặc `/me/courses` lỗi. Áp cho `/threads`, `/threads/[id]`, `/documents`, `/calendar`, `/chat`, `/library`, `/analytics` |
| N-4 | Thanh trên của quản trị bỏ mã môn «INT1006» lấy từ mock, chỉ còn «Toàn hệ thống» |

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
| `--ep-rule` | ≈ `#E3D8D7` | `#DEDEDE` | trang trí | đường kẻ, viền ô nhập |
| `--ep-control-border` | chưa có | `#858585` | 3,7 / 3,4 / 3,2 (cần ≥ 3) | viền ô tích, nút tròn, rãnh công tắc tắt, viền mục đang chọn của bộ chọn |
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
| `app/layout.tsx` `weight` | 400, 600, 700 | **400, 500, 600**. Vẫn ba tệp phông, không nặng thêm |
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
| T2 | `contrast.spec.ts` | thêm `amber-text`, `on-primary / primary`, `control-border` (≥ 3) trên ba nền |
| T3 | Đổi `--ep-primary` sang `var(--ep-ink)` trong test | nút chính, nút Gửi, nút trang giới thiệu đổi theo, không chỗ nào khác đổi |
| T4 | Phông | nạp 400, 500, 600; không gọi Google; chữ 500 khác chữ 400 |
| T5 | Một màn thường (Sinh viên, không có cảnh báo) | điểm đỏ chỉ ở logo, số trên chuông và cột Rủi ro |
| T6 | LCP trang chủ và `/chat` | không chậm hơn bản trước quá 5 % |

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
| `formatFull` (**mới**) | luôn đủ: «Thứ Hai, 21/09 · 14:00»; khác năm thì thêm năm | hạn nộp, giờ thi, buổi học: người đọc cần ngày cụ thể |
| `formatDay`, `formatTime`, `longDate` (có sẵn) | «21/09», «09:20», «Thứ Tư, 14/10» | chỉ ngày; chỉ giờ; tiêu đề ngày |

| Phải đổi | Sang |
| --- | --- |
| `examApi.ts` `fmtWhen` («Chủ nhật, 23:39 13/12»), `fmtClock` («23:39 13/12») và mọi nơi gọi | `formatFull`; xoá hai hàm và bảng `DOW` |
| `calendarApi.ts` `fmtLong` và mọi nơi gọi | `formatFull`; xoá `fmtLong`, giữ hàm tính lưới tuần |
| `StudentAssignment.tsx:29`, `AppealBlock.tsx:13` | `formatWhen` |
| `AdminAudit.tsx:22` | `formatWhen`; bỏ giây |
| `AdminView.tsx:19,46`, `RequestDrawer.tsx:30` | `longDate`, `formatWhen` |
| `KnowledgeGap.tsx:14–15` | `formatDay`, `formatTime` |

Số: giữ `toLocaleString("vi-VN")` cho số đếm. Ô `type="date"` và `datetime-local` giữ bộ chọn của trình duyệt (F-31 trong bảng truy vết).

Kiểm: `datetime.test` thêm `formatFull` ở hôm nay, khác năm, chuỗi rỗng (`—`), và máy đặt múi giờ khác Việt Nam.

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
| `bareMobile` | xoá prop, vì thành mặc định. Giữ luật màn thấp cảm ứng (`max-height: 500px`) cho `/chat` |
| Lồng nhau | cấm. `InlineNotice` nằm trong Panel mà chỉ để báo rỗng thì thay bằng `EmptyState` |
| Hai Panel liền nhau `< 720` | cách 32 px, không thêm đường kẻ: tiêu đề mục đã tách |
| `fault`, `Split`, `PanelSection` | giữ |

Khi nào **không** cần Panel: một vùng chỉ có một danh sách hoặc một câu ngắn, đứng một mình trên trang đọc. Màn cụ thể ở mục 6.

### 5.3 DataTable

| Trạng thái | Mới |
| --- | --- |
| Cuộn | bảng cao theo nội dung, **cuộn cùng trang**. Xoá `stickyHeight`. `virtual` đổi nghĩa: ảo hoá theo cửa sổ (`useWindowVirtualizer` của `@tanstack/react-virtual`, thư viện đã có) |
| Đầu bảng | nền `surface-subtle`, 13 / 500 `ink-2`, dính dưới thanh trên: `top: var(--ep-topbar-safe)` |
| Bảng rộng hơn khung | chỉ lúc đó (`data-scroll-x`) mới có `overflow-x: auto`; khi ấy đầu bảng không dính, cột đầu vẫn dính trái. Không đặt `overflow` khi chưa cần, vì nó làm mất dính |
| **Ngoại lệ: Sổ điểm** | giữ khung cuộn hai chiều riêng (`virtual={{ height }}`): nhiều cột, sửa trong ô, cần cả đầu bảng lẫn cột tên cùng dính. Xem Q-UI-12 |
| Hàng | 48 px, `dense` 44; rê và focus: nền `surface-subtle`; đang mở: nền `surface-strong`, tên 500 |
| Ô tích | cả ô cột là vùng bấm (≥ 40 × 48); vẽ 16 px, viền `control-border`, tích nền mực |
| Đang tải | như hiện nay |
| Rỗng | `EmptyState` căn trái dưới đầu bảng; không có dữ liệu và không có lọc thì **không vẽ đầu bảng** |
| Phân trang | `pagination` có tác dụng ở **mọi** bảng: còn trang thì hàng cuối có nút «Tải thêm» (ảo hoá: tự tải khi tới gần cuối). Lỗi: «Chưa tải được» + «Thử lại» tại hàng đó. Nơi gọi bỏ nút riêng |

**Hàng bấm được** (sửa `nested-interactive` tại gốc):

| | Luật |
| --- | --- |
| Nơi đến là một trang | `rowHref`. Nội dung ô `primary` được bọc trong **một `<a>` thật**: mở tab mới, trình đọc màn hình đọc được |
| Mở ngăn kéo, khung tại chỗ | `onRowClick`. Ô `primary` được bọc trong một `<button>` |
| Cả hàng ở máy tính | `onClick` trên `<tr>` cho chuột; bỏ qua khi bấm vào `a, button, input, select, label` và khi đang bôi đen chữ. **Bỏ `tabIndex` trên `<tr>`**: bàn phím đi qua liên kết hoặc nút ở ô đầu |
| Dấu hiệu | cột cuối tự thêm `›` 16 px `ink-3`, `aria-hidden`; `chevron={false}` để tắt |
| Danh sách `< 720` | `<li>` là khung; liên kết hoặc nút ở dòng tên phủ cả hàng bằng `::after { inset: 0 }`; điều khiển khác nằm trên (`position: relative; z-index: 1`). **Xoá** `div role="button"` và `<Link>` bọc cả hàng |
| Nơi gọi | ô `primary` không được tự trả về `<a>` hay `<button>`. Phải sửa: `AssignmentsTab.tsx`, `UnmatchedTab.tsx`, `RealDocuments.tsx`, `AdminAudit.tsx` |

`< 720`, dạng danh sách: dòng 1 là tên 16 / 500; dòng 2 là các giá trị 14 `ink-2` cách nhau bằng « · », **không tiền tố «Email:», «Vai trò:»**. Cột nào cần nhãn mới hiểu được (ví dụ điểm) thì đặt `mobileLabel`.

### 5.4 ActionRow

| | Mới |
| --- | --- |
| Chấm | chỉ khi `tone` là `red` hoặc `amber`; nằm **trong dòng tiêu đề**, trước chữ. `neutral`, `green`, `blue`: không chấm. Xoá `noDot` |
| Cả hàng bấm được | có `href` hoặc `onSelect` thì cuối hàng có `›`, trừ khi có `action` |
| `action` | một nút có tên việc rõ; là anh em với liên kết, không lồng. `< 720`: nút nằm dòng dưới, **thẳng lề trái với tiêu đề** |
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
| Lỗi | «Chưa lưu được» `--ep-red` + nút chữ «Thử lại»; điều khiển quay về giá trị cũ |
| Khoá | điều khiển mờ, vẫn focus được để đọc lý do |
| `< 720` | công tắc và ô ngắn: vẫn một dòng. Thanh trượt, ô nhập dài: điều khiển xuống dòng dưới, rộng hết hàng |

Không có chỗ cho câu mô tả. Không kèm chữ «Bật / Tắt» cạnh công tắc: công tắc đã nói.

### 5.6 Công tắc, ô tích, thanh trượt, ô nhập

| Thành phần | Mới |
| --- | --- |
| `Switch` | bật: mực (giữ). Tắt: rãnh `--ep-control-border` (cũ `rule`, gần như không thấy). Nhãn của `Switch` dùng bố cục `SettingRow`. Xoá prop `description` |
| `Checkbox`, nút tròn | viền `control-border`, chọn: mực |
| `Range` (mới, trong `Field.tsx`) | thay `.range` ở Cài đặt lớp; `accent-color: var(--ep-ink)`; hộp bấm 36, cảm ứng 44; `aria-valuetext` có đơn vị |
| `Input`, `Select`, `Textarea` | cỡ 16; viền `rule`, rê `ink-3`, focus viền mực + vòng focus; lỗi viền đỏ + câu lỗi 13 |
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
| Khung xương | màu mới theo token; không đổi chuyển động |
| `DefinitionList` | nhãn 14 `ink-2`, giá trị 14 / 400. Thêm `columns={2}` ở ≥ 720 cho khối thông tin ngắn (chi tiết bài tập, 24 giờ qua) |

### 5.10 Tiêu chí kiểm (PR-02, PR-03)

| # | Kiểm | Đạt khi |
| --- | --- | --- |
| K1 | `/dev/ui` ở 1440 và 390 | mọi ô trạng thái ở 5.1–5.9 có mặt; axe 0 lỗi |
| K2 | Panel, mọi route trong `frame.spec.ts` | không `box-shadow`; `< 720`: viền 0, đệm 0, mép nội dung 16 |
| K3 | Không phần tử tương tác lồng nhau | quét mọi route × vai × 390: không `a, button, [role=button], input` nằm trong `a, button, [role=button]` |
| K4 | Hàng có `rowHref` | Ctrl / ⌘ + bấm tên mở tab mới; Tab đi qua mỗi hàng đúng một lần; Enter mở; trình đọc màn hình thấy liên kết |
| K5 | Bấm nút trong hàng, bôi đen chữ trong hàng | không mở hàng |
| K6 | Bảng 1.000 dòng | ≤ 60 dòng trong DOM, trang cuộn được, đầu bảng dính ngay dưới thanh trên |
| K7 | Không khung cuộn dọc trong trang | trừ Sổ điểm, ô `Split` (Hộp thư, Chat, duyệt bài), `Drawer`, ô code |
| K8 | `pagination` ở bảng thường | có «Tải thêm»; lỗi trang 2 không làm mất trang 1 |
| K9 | `SettingRow` | lưu xong thấy «Đã lưu» rồi mất; lỗi 409 và 500 quay về giá trị cũ, có «Thử lại» |
| K10 | Bộ chọn phân đoạn | phím ← → đổi mục; mục đang chọn phân biệt được khi chụp ảnh thang xám |
