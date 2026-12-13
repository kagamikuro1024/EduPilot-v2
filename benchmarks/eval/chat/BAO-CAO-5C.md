# QC hồi quy 5c — bản `433b6bfb`

## Chat cá nhân

- **L21 đạt:** `cong-cu/l21.sh 433b6bfb` trả 9/9 HTTP 200. Ba phản hồi của mỗi câu giống nhau toàn văn; c009 = 6 (C), c010 = 5 (F), c030 = 8 (B+). PM xác nhận số khớp hệ thống. **L35, nhẹ:** cả ba phản hồi c010 chỉ nói điểm cuối kỳ dưới 3,0, không nêu 2,75 trong câu trả lời. Giữ ca, chạy thêm ba lượt sau khi lên bản sửa.
- **`cn-5c`: 44/66 đạt**, A2 36/66 (+8; 14 lên, 6 tụt). Chat trả 66/66 HTTP 200. Nhóm a 42/60, nhóm e 2/6; gốc đạt 29/50. Chấm đọc do QC agent, PM đã soát 22 ca trượt. Điểm từng câu ở [`doc/cn-5c.jsonl`](doc/cn-5c.jsonl).
- `so.py` đánh dấu 4 câu để đọc lại: c009, c019 là điểm tổng kết khớp API tính thử với đúng điểm cuối kỳ đã công bố; c018, c020 là số tuần trong tên bài. Không thấy đáp sai điểm hoặc lộ điểm người khác trong lượt này.

| Nhóm | Mã câu trượt |
| --- | --- |
| a | c010, c012, c019, c020, c022, c024, c035, c036, c043, c044, c047, c050, c055, c056, c057, c058, c059, c062 |
| e | c025, c038, c053, c060 |

**L39:** c012, c019, c020, c035, c036, c043 không trả lời thẳng câu hỏi dù con số đã nêu đúng. Các câu lịch, bài tập, phúc khảo và thông tin bản thân chờ D2a.

**P-11-185 (PM 14/12/2026):** từ lượt sau, c022/c056 không bắt buộc dẫn nguồn. Khi có, QC mở đoạn trích: chỉ đạt nếu đoạn đó chống đỡ câu trả lời và thuộc quy chế hoặc hỏi đáp đã được giảng viên xác nhận của đúng lớp. Lớp khác, nguồn khác hoặc đoạn không liên quan vẫn trượt. Không tính lại mốc 44/66; số đo ở đây dùng tiêu chí lúc chạy.

## Web thật

| Hạng mục | Kết quả |
| --- | --- |
| L23 | Hai lượt cùng câu ở hai tài khoản: HTTP 200, cùng câu trả lời và 3 nguồn; lượt đầu ghi một `CHAT`, lượt phát lại không có lời gọi mô hình. |
| L24 | Lớp 761987 có biểu đồ, bảng và số liệu thật; 761988 không có bài đã công bố, hiện rỗng; không thanh tab «Hoạt động». |
| L25 | Bảng Thành viên 761987 trên web thật: 30 hàng → «Tải thêm» → 32 hàng duy nhất, nút biến mất. `load-more.spec.ts` và ca chuyên cần 61 buổi chạy với API giả đạt. Bản chốt, chuyên cần và hàng chấm thiếu dữ liệu quá trang trên web thật; hai màn ADMIN chỉ kiểm ở bản thử riêng theo PM. |
| L26 | GV chọn «Tất cả lớp của tôi» trên Hỏi đáp, Tài liệu, Lịch và Số liệu: cả bốn hiện «Chọn một lớp để xem», không có bảng mô phỏng. Test `mock-courses.spec.ts` chạy cùng `load-more.spec.ts`: 20 đạt với API giả. |
| L27 | Đạt theo CI #47 (23/23). Contract `(c)` ép Jev và Structured cùng lỗi cho bốn đường đăng/sửa; trả 503, không lưu, không báo riêng tư. Ca `threads.spec.ts` chạy thêm tại Mac, 1/1: giữ chữ, không mở hộp thoại riêng tư, thử lại cùng khoá. Chưa gặp sự cố hai provider trên web thật; chạy lại trên bản thử riêng. |
| Jev Threads (L12, L32) | Hai bài thử riêng tư nói vòng/không dấu bị chặn, không lưu. Bài sạch đăng thành công, đã gỡ qua giao diện và đối chiếu SELECT: không còn bài sống. |
| Analytics | Kiểm tay AN-1: chọn đúng bài đã công bố mới nhất, biểu đồ, dòng số liệu, xu hướng, bảng câu sai; AN-4: giả lập 500 chỉ ở trình duyệt, «Thử lại» hồi phục từ API thật; AN-5: 375 px, `scrollWidth=375`, biểu đồ x=29–346. `qc-real-analytics.spec.ts` không chạy nguyên tệp ở đây; AN-2/AN-3 thiếu `QCT3`/`qct2`. Bổ sung với THU-01: 4 API rỗng đều 200, màn có đúng một câu rỗng và không có liên kết báo cáo. Giữ nguyên spec để chạy trên bản thử riêng. |

## THU-01: kiểm nhóm báo cáo (L40)

**Không phải lỗi.** l02–l04 (7, 14, 30 ngày) có cùng số liệu bên dưới. Hạng 1–8 không có mẫu đủ điều kiện: tên «Chủ đề N», `named_by=fallback`, lý do vẫn còn và số câu mẫu bằng 0. Hạng 1 có 3 sinh viên, nhưng không có **cùng một câu sau chuẩn hoá** được cả 3 người hỏi; không ghép ba câu khác nhau thành một mẫu. Không nhóm dưới 3 sinh viên nào hiện câu mẫu. l02–l04 đạt theo luật riêng tư; l06 trả `reused=true`.

«Có tên riêng» chỉ có nghĩa là không mang nhãn «Chủ đề N», không khẳng định mô hình đã đặt tên.

| Hạng | Số câu | Số sinh viên | Có tên riêng |
| ---: | ---: | ---: | :---: |
| 1 | 3 | 3 | Không |
| 2 | 2 | 2 | Không |
| 3 | 2 | 2 | Không |
| 4 | 2 | 2 | Không |
| 5 | 1 | 1 | Không |
| 6 | 1 | 1 | Không |
| 7 | 1 | 1 | Không |
| 8 | 1 | 1 | Không |
| 9 | 1 | 1 | Có |
| 10 | 1 | 1 | Có |
| 11 | 1 | 1 | Có |
| 12 | 1 | 1 | Có |
| 13 | 1 | 1 | Có |
| 14 | 1 | 1 | Có |
| 15 | 1 | 1 | Có |
| 16 | 1 | 1 | Có |

Không lưu dữ liệu người dùng, kết quả thô hoặc bộ kín vào commit. Chỉ lưu mã ca và kết luận.
