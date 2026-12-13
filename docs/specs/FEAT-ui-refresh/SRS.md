# FEAT-ui-refresh: Đặc tả sửa giao diện (Sprint 11.5)

Phiên bản 0.1 (M1) · 2026-12-14 · Trạng thái: **DRAFT**. Đọc `US.md` trước (quyết định D1–D6, câu hỏi Q-UI-*).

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
| `backend-go/internal/mail/templates.go`, `today/providers.go` | Sprint 12 | Chỉ khi PM đồng ý Q-UI-6; làm trước Sprint 12 |

### 2.4 Câu giải thích thêm mới (PM duyệt từng dòng)

Luật D4: mỗi màn tối đa một câu. Bảng này là danh sách **đầy đủ**; câu không có ở đây thì không được thêm.

| # | Màn | Nguyên văn | Vì sao thiếu thì không được |
| --- | --- | --- | --- |
| C-1 | Hôm nay của sinh viên chưa có lớp, và `/join` | «Giảng viên gửi mã lớp cho bạn.» | Màn đầu tiên của sinh viên mới. Không có mã thì không đi tiếp được, và không chỗ nào nói mã lấy ở đâu. Thay cho câu «Mã gồm 7 chữ và số.» (xoá) |
| C-2 | Điểm danh của sinh viên, lớp không dùng mã | «Giảng viên điểm danh trực tiếp trên lớp.» | Tiêu đề «Lớp này không điểm danh bằng mã» khiến sinh viên không biết mình có được điểm danh hay không |

Đã cân nhắc rồi bỏ: Hộp thư trống (không có việc gì phải làm), Sổ điểm chưa có công thức (nút «Thiết lập công thức» đã nói việc), Lỗ hổng kiến thức trống (đã có nút).
