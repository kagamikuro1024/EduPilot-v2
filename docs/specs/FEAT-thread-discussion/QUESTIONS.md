# QUESTIONS FEAT-thread-discussion

Hiện trạng đọc từ `origin/main` @ `2b3287e9` ngày 2026-12-13. Các điểm ở mục 2 và 3 là **đọc mã**, chưa chạy thử.

`[CHỦ DỰ ÁN]`: đụng quyền, dữ liệu cá nhân, liêm chính hoặc hành vi sản phẩm, cần chủ dự án chốt. `[PM]`: PM quyết được. Spec đang viết theo cột «Phương án BA đề xuất».

## 1. Câu hỏi mở

| # | Câu hỏi | Phương án BA đề xuất | Trả lời của chủ dự án | Ngày |
| --- | --- | --- | --- | --- |
| Q-TH-1 | **[CHỦ DỰ ÁN]** Đang thi thì có được bình luận không? Quyết định cũ (`FEAT-private-chat-pii` Q2, US-P3-06 AC20) chỉ khoá **đăng câu hỏi mới**; bình luận được phép vì AI không trả lời bình luận. `@AI` và tag bạn học làm lý do đó không còn đúng. | Khoá mọi bình luận, trả lời, và lần sửa câu hỏi làm AI chạy lại; đọc vẫn được. Phương án hẹp hơn: chỉ khoá bài có `@AI`, nhưng khi đó vẫn tag bạn để hỏi bài trong giờ thi được. | | |
| Q-TH-2 | **[CHỦ DỰ ÁN]** «Bài tập đang mở thì chỉ gợi ý» làm bằng cách nào? Luật có ở FLOWS F3 nhưng mã chưa có (L-2). | Mọi câu AI ở Threads trả lời kiểu gợi mở, không đưa lời giải trọn vẹn. Đúng F4 bước 4, không thêm lời gọi. Nhược: câu hỏi khái niệm cũng được trả lời kiểu gợi mở. Phương án khác: so câu hỏi với đề đang mở, chính xác hơn nhưng là việc riêng, nên để sprint sau. | | |
| Q-TH-3 | **[CHỦ DỰ ÁN]** Ai được chọn câu hay nhất? (đề xuất Q1) | Chỉ giảng viên và trợ giảng, theo lựa chọn tạm của PM. | | |
| Q-TH-4 | [PM] Staff có chọn được câu của chính mình hay của Staff khác không? Bản đề xuất ghi «của sinh viên hoặc AI». | Có. Giảng viên trả lời trực tiếp là trường hợp thường gặp, không cho chọn thì câu đúng nhất lại không nổi lên. | | |
| Q-TH-5 | **[CHỦ DỰ ÁN]** Câu đã được chọn có sửa được không? Bản đề xuất chưa nói. Nếu sửa tự do, sinh viên đổi được nội dung mà giảng viên đã đứng tên chọn. | Khoá sửa khi đang được chọn, cùng cách hệ thống đang khoá câu hỏi đã có câu AI được xác nhận. Câu hỏi gốc cũng khoá sửa khi đã có câu hay nhất. Xoá vẫn được và tự bỏ chọn. | | |
| Q-TH-6 | **[CHỦ DỰ ÁN]** Phân biệt hai người trùng họ tên thế nào mà không dùng MSSV? (đề xuất Q3) | Hậu tố «(A)», «(B)» theo thứ tự vào lớp, hiện ở gợi ý **và** cạnh tên người viết trong Threads, nên người dùng đối chiếu được. Tính trên cả người đã rời lớp để hậu tố không đổi. Phương án rẻ hơn: chỉ xếp người có mặt lên trước; hai người cùng có mặt hoặc cùng vắng thì không phân biệt được. | | |
| Q-TH-7 | **[CHỦ DỰ ÁN]** Sinh viên tìm được tên **cả lớp** qua gợi ý không? (đề xuất Q2, Q4) Đây là **mở thêm** dữ liệu: danh sách lớp hiện chỉ Staff và ADMIN xem được; sinh viên chỉ biết tên người đã từng đăng bài. | Theo lựa chọn tạm: cả lớp, từ 2 ký tự, tối đa 8 kết quả, 30 lần tìm mỗi phút. Giới hạn này làm chậm chứ **không** ngăn được việc gom đủ danh sách một lớp 55 người. Nếu ngại: chỉ cho tìm Staff và người đã từng đăng bài trong lớp, khi đó không lộ thêm tên nào. | | |
| Q-TH-8 | **[CHỦ DỰ ÁN]** Xoá bình luận đã gọi AI thì câu AI còn không? (đề xuất Q5) | Còn, dưới «Bình luận đã xoá», trừ khi Staff loại hoặc ẩn. | | |
| Q-TH-9 | [PM] Thư cho chủ câu hỏi: hiện **mỗi** bình luận là một thư. Khi có nhánh, hai người khác trao đổi qua lại cũng làm chủ câu hỏi nhận thư liên tục. | Chỉ gửi thư khi có bình luận cấp đầu. Trong nhánh chỉ báo chuông. Đây là đổi US-P4-04 AC4 và US-P4-06 AC8. | | |
| Q-TH-10 | [PM] Có gộp nhiều bình luận mới thành một dòng chuông cho chủ câu hỏi không? | Chưa gộp ở sprint này; giữ như hiện nay và xem lại sau khi lớp dùng thật. Luật «một sự kiện một thông báo» vẫn áp. | | |
| Q-TH-11 | [PM] Lượt nào được hoàn? Bản đề xuất chưa nói. PR #34 chỉ hoàn khi bài không lưu được. | Nhà cung cấp lỗi, hết trần hệ thống, hoặc xoá bài trước khi AI chạy: hoàn. Lạc đề, dưới sàn: không hoàn, vì đã tốn một lần nhúng và để chặn thử liên tục. Áp cho cả câu hỏi mới để một hạn mức có một luật. | | |
| Q-TH-12 | [PM] `@AI` có công tắc riêng không? | Có, một biến môi trường, mặc định tắt. Nhờ vậy US-TH-01…04 lên máy chủ được khi bộ đo `@AI` chưa đạt. | | |
| Q-TH-13 | [PM] Người hỏi thường có thấy vì sao AI im lặng không? | Người đã tag và Staff thấy; người khác không. Hiện «Hết lượt AI hôm nay» cho cả lớp là lộ mức dùng của một người. | | |
| Q-TH-14 | [PM] Số migration. Trên `origin/main` tệp cuối là `00031` nên số kế tiếp là `00032`. Nhưng commit dở `ad5ea0c3` (ân hạn phiên, đã dừng) cũng dùng `00032`, và `PROGRESS.md` ghi phase PR bắt đầu từ `00032`. | Sprint 12 lấy `00032` trở đi; việc ân hạn phiên và phase PR dời số khi làm lại. PM ghi vào `PROGRESS.md`. | | |

## 2. Chỗ bản đề xuất lệch với mã hoặc với spec đã duyệt

| # | Bản đề xuất ghi | Thực tế | Spec viết thế nào |
| --- | --- | --- | --- |
| L-1 | Trả lời qua «khoá giờ thi … như bình luận» (T1); «khoá như hiện nay» (T4) | Bình luận **không** có khoá giờ thi: `Comment` (`thread/service.go:564`) không gọi `guardExam`, và US-P3-06 AC20 ghi rõ bình luận không bị chặn. Thêm `@AI` mà giữ nguyên là mở lối hỏi AI trong giờ thi. | US-TH-01 AC11, Q-TH-1 |
| L-2 | «Bài tập đang mở: chỉ gợi ý» | Không tìm thấy luật này trong `agent`, `thread`, `chat`; lời nhắc hiện tại (`agent/prompt.go:13`) cũng không có phần gợi mở dù SRS 4.9.5 ghi có. | US-TH-05 AC15, Q-TH-2 |
| L-3 | Mở 200 bình luận «không chậm hơn hiện tại» | Giao diện chỉ tải 100 bài đầu, không có lối xem tiếp (`threadsApi.ts:84`), nên «hiện tại» không phải mốc so đúng. | US-TH-01 AC4, AC5 dùng mốc tuyệt đối 300 ms |
| L-4 | Chỉ nêu chỉ mục `forum_posts_one_ai_key` phải đổi | Năm chỗ giả định mỗi câu hỏi một câu AI: (1) nạp tri thức lấy **câu AI mới nhất** của câu hỏi (`moderation.sql:132`), nên xác nhận một câu cũ khi có câu mới đang chờ sẽ **không nạp** câu vừa xác nhận; (2) sửa câu hỏi loại **mọi** câu AI đang chờ (`moderation.sql:80`); (3) bất kỳ câu AI nào đã xác nhận cũng khoá sửa câu hỏi (`edit.go:114`); (4) nhãn ở danh sách lấy câu AI mới nhất; (5) «Hôm nay» tính tuổi việc theo ngày đăng câu hỏi. | US-TH-06 và điều kiện «05 và 06 lên cùng đợt» |
| L-5 | Tường lửa chặn «tên người trong lớp» | Chỉ chặn tên **sinh viên** đang học, từ hai âm tiết. Tên giảng viên, trợ giảng không bị chặn (Q8 cũ) và cũng không được che khi gửi AI. | US-TH-04 AC11, US-TH-05 AC7 |
| L-6 | Lưu tag theo mã «nhờ vậy tường lửa không chặn nhầm» | Đúng, nhưng sinh ra lỗ ngược lại: hôm nay «Nguyễn Văn X được mấy điểm» bị chặn **nhờ có tên**. Đổi tên thành mã thì luật câu riêng tư, vốn chỉ dò ngôi thứ nhất, không bắt được nữa. | US-TH-04 AC12. Cách làm gợi ý cho SRS: khi dò câu riêng tư, thay tag bằng «mình» để dùng lại luật đã có. Đã thử trên luật hiện tại: bắt được «được mấy điểm», «điểm của», «vắng 3 buổi»; **không** bắt «trượt môn rồi», nên cần thêm một danh sách từ ngắn chỉ áp khi bài có tag |
| L-7 | Lưu tag theo mã thành viên | Nếu mã nằm trong nội dung thì chính mã có thể bị nhận nhầm là CCCD (12 chữ số liền ở cuối mã). Mô phỏng 200.000 mã UUIDv7 với luật hiện tại: 0,35 % bị nhầm. Người đó sẽ không bao giờ tag được. | US-TH-04 AC6, AC10: nội dung chỉ giữ vị trí tag, mã nằm ở bảng riêng |
| L-8 | `GET …/mentionable?q=` | Chữ tìm là tên người; đặt trên URL thì vào log truy cập, trái luật không log tên. Đường `similar-confirmed` đã dùng `POST` vì lý do này. | US-TH-04 AC5: dùng `POST` |
| L-9 | «Khi đưa cho AI, tag đổi thành mã ẩn danh» | Bộ khôi phục sẽ trả tên thật vào câu AI, và câu đó được lưu công khai: tên đi vòng qua tường lửa. | US-TH-05 AC7, AC9: chỉ gửi vai, không gửi mã |
| L-10 | «Dưới sàn lạc đề thì AI không sinh chữ, cùng luật với chat» | Bình luận thường rất ngắn nên nhúng một mình sẽ dưới sàn; ghép câu hỏi gốc vào mọi câu thì «viết thơ về nó đi» lại vượt sàn. | US-TH-05 AC12: chỉ ghép khi luật câu nối tiếp (`agent/followup.go`, đã có) nhận ra; quyết trước khi nhúng nên vẫn một lần nhúng |
| L-11 | AI không trả lời được thì «hỏi điểm … hướng sang chat riêng» | Câu hỏi điểm bị tường lửa chặn trước khi lưu, không tới AI. Kết quả đạt yêu cầu, khác ở chỗ bài không được đăng. | US-TH-05 AC13 |

## 3. Lỗi có sẵn gặp khi đọc mã (ngoài phạm vi, PM quyết)

| # | Lỗi | Bằng chứng | Đề nghị |
| --- | --- | --- | --- |
| B-1 | Sinh viên đang thi vẫn làm AI trả lời được ở Threads: sửa một câu hỏi cũ khi câu AI còn chờ thì AI chạy lại theo chữ mới, và đường sửa không có khoá giờ thi. | `EditThread` (`thread/edit.go:62`) không gọi `guardExam` và có xếp việc AI | Sửa sớm, không chờ sprint 12 |
| B-2 | Sửa câu hỏi trên giao diện làm **mất thẻ và tuần**: form chỉ gửi tiêu đề và nội dung, máy chủ coi thiếu là rỗng. | `ThreadModeration.tsx:190`; `checkThreadInput` trong `thread/edit.go` | Sửa trong một PR nhỏ |
| B-3 | `reply_count` chỉ tăng, không giảm khi xoá; hộp xác nhận xoá câu hỏi vì thế ghi sai số bình luận. | `forum.sql` `BumpForumThread`; `PostSoftDelete` | Sửa cùng US-TH-01 |
| B-4 | Duyệt câu AI ở câu hỏi có hơn 500 bài sẽ báo không tìm thấy, vì máy chủ đọc 500 bài đầu rồi dò. | `postView` (`thread/service.go:743`) | Sửa cùng US-TH-01 |
