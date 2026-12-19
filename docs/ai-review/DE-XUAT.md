# Đề xuất: Khi nào trợ lý được giải thích ngoài tài liệu lớp?

**DRAFT · 18/12/2026 · Chưa duyệt.** Mốc đối chiếu: `main` tại `e083ecd2`. Tài liệu này không đổi AC, ngưỡng, quyền hay cấu hình. [Chat riêng](../specs/FEAT-private-chat-pii/SRS.md), [D2a/A3](../specs/FEAT-private-chat-pii/AC-D2a-A3.md), [Threads](../specs/FEAT-thread-discussion/SRS.md) và [luật phạm vi §2.5](../specs/FEAT-thread-discussion/SRS-DOT-0.md) vẫn có hiệu lực.

## 1. Phần đã có và phần còn thiếu

[Báo cáo #208](https://github.com/kagamikuro1024/EduPilot-v2/pull/208) đề xuất phân biệt kiến thức môn học với nội dung có trong tài liệu. Ba bản nháp dưới đây nối tiếp nhau. Tắt cờ của bản sau không hoàn tác thay đổi mặc định của bản trước.

| Đường trả lời | Hiện hành | Khác biệt trong bản nháp |
| --- | --- | --- |
| Chat riêng | Khi thiếu căn cứ, dùng mẫu A3. Điểm do Go tính; không giao phép tính cho mô hình. | [#209 `c6f5aede`](https://github.com/kagamikuro1024/EduPilot-v2/pull/209) đổi prompt, lọc thẻ nguồn, thêm `source` ở `done`, hướng dẫn dùng ứng dụng và tra đề đã công bố. Sàn mới mặc định `0,20`. Không có đoạn hoặc dưới sàn vẫn có thể bị chặn trước khi sinh. |
| Câu AI đầu dưới câu hỏi công khai | Dùng nguồn sinh viên được đọc. Không có nguồn, dưới sàn và ngoài phạm vi là ba lý do bỏ qua khác nhau. | #209 không đăng câu `chung`. [#211 `4a30c47c`](https://github.com/kagamikuro1024/EduPilot-v2/pull/211) cho đăng khi bật `THREAD_AI_SHARED_PIPELINE` và đã qua cổng. Nhánh tìm theo nghĩa vẫn dừng nếu không có đoạn hoặc dưới sàn. |
| Bình luận gọi `@AI` | Xét quyền và ngữ cảnh nhánh, tối đa sáu bài theo US-TH-05 AC6. Không tự bổ sung kiến thức khi thiếu nguồn. | #211 chưa chuyển đường này: `ask_worker.go:194,217` vẫn dùng `scopeSkip` và `generatedReply`. Bật cờ dùng chung không mở câu `chung` cho `@AI`. |

[#210 `4e24b69a`](https://github.com/kagamikuro1024/EduPilot-v2/pull/210) thêm các lựa chọn viết lại Việt/Anh, nhúng kèm ngữ cảnh và xếp hạng lại. Cả ba mặc định tắt. #211 cũng tắt mặc định việc nạp ngữ cảnh cả lớp, kiểm sau trả lời và dùng chung đường tìm. Không bản nào trong ba bản sửa giao diện công thức hay hiệu chỉnh trang của đoạn cũ.

## 2. Chính sách đề xuất cho cả ba đường

**Chỉ mở phần giải thích kiến thức cùng môn, ngoài giờ thi.** Xét quyền, khoá thi, khủng hoảng, dữ liệu cá nhân và hỏi hộ trên yêu cầu gốc trước khi tách hoặc viết lại. Giữ nhánh hỗ trợ khủng hoảng trước mọi lời gọi mô hình. Không dùng ví dụ, dịch thuật hay câu nối tiếp để vượt các rào này. Không đưa đáp án hoặc bài làm có thể nộp thay; chỉ gợi ý cách tự làm.

| Người học cần gì? | Cách trả lời đề xuất |
| --- | --- |
| Giải thích một ý có trong tài liệu | Dùng nguồn lớp được phép trước. Đặt `[n]` ngay sau ý có căn cứ. Nếu bổ sung ví dụ ngoài tài liệu, tách và ghi nhãn riêng cho phần bổ sung. |
| Học khái niệm cùng môn nhưng nguồn không đủ | Nói rõ «Phần này không có trong tài liệu lớp, mình giải thích theo kiến thức chung:» trước phần giải thích. Không gắn `[n]`, trang hay thẻ tài liệu cho phần này. Không tự mở yêu cầu hỗ trợ chỉ vì dùng kiến thức chung. |
| Hỏi tài liệu cụ thể nói gì, quy chế, điểm, hạn hoặc ngoại lệ | Chỉ dùng đúng tài liệu hoặc dữ liệu đã công bố mà người hỏi được xem. Thiếu căn cứ thì nói rõ, giữ lối hỏi giảng viên theo quyền hiện hành. Không đoán từ thông lệ hay từ lớp khác. Không đưa dữ liệu cá nhân lên Threads. |
| Ngoài môn hoặc không xác định được phạm vi | Không coi «tìm không thấy» là bằng chứng câu thuộc môn. Nếu chưa rõ, hỏi lại trong Chat; không tự đăng lời giải công khai. Nếu lạc đề, từ chối ngắn trong Chat, không mở ticket; Threads không đăng câu AI. |

Một câu có thể vừa hỏi kiến thức vừa hỏi quy định. Chẳng hạn, có thể giải thích cách tính trung bình có trọng số, nhưng không suy ra trọng số của lớp. Nếu không tách được hai ý một cách an toàn, giữ cách xử lý nghiêm hơn. Thẻ do mô hình sinh không phải bằng chứng về quyền hoặc nguồn. Thẻ thiếu, sai hay mâu thuẫn không cho phép tự nhận một ý là có nguồn.

**Cần chốt riêng:** có cho trả lời kiến thức chung khi tìm thành công nhưng không có đoạn phù hợp hay không. Đề xuất chỉ cho phép khi xác định độc lập được câu thuộc môn. Lỗi đọc nguồn, mất quyền và yêu cầu hỏi đúng một tài liệu không đi đường này. Phân biệt với trường hợp có đoạn qua sàn nhưng đoạn đó không chứa đáp án. Một thẻ cuối câu của #209 chưa mô tả được từng phần của câu trả lời pha trộn.

## 3. Sáu tiêu chí đề nghị đối chiếu

| Tình huống | Dấu hiệu đạt nếu đề xuất được duyệt | Khoảng trống hiện nay |
| --- | --- | --- |
| Tóm tắt đúng một tài liệu | Chọn đúng bản người học được đọc. Nếu trùng tên, hỏi lại. Đối chiếu các mục ở đầu, giữa và cuối với bản gốc; không lấy ý từ tài liệu khác. Nếu chỉ đọc được một phần, nói rõ giới hạn, không gọi là tóm tắt toàn tài liệu. | #211 `fullctx.go:174–178` bỏ qua chế độ cả lớp khi có `DocumentID`. Chế độ cả lớp vẫn chạy sau cổng tìm, không bảo đảm đọc hết một tệp. |
| Hỏi tiếng Việt trên tài liệu tiếng Anh | Hỏi cùng một ý bằng hai ngôn ngữ. Cả hai phải tìm đúng đoạn, giữ đúng thuật ngữ và trích đúng trang. Câu tiếng Việt được giải thích bằng tiếng Việt. Không coi câu trả lời chung là tìm đúng nguồn. | #210 có thể tìm thêm rồi gộp theo thứ hạng; chưa đo độ đúng. Lỗi hoặc quá hạn phải còn đường tìm gốc. |
| Hỏi tiếp «chi tiết hơn» | Giữ đúng chủ đề và tài liệu, thêm bước giải thích hoặc ví dụ mới, không chỉ nhắc lại. Khi đổi chủ đề hoặc không còn ngữ cảnh hợp lệ, hỏi lại. Không lấy lịch sử riêng đưa sang công khai. | Không lùi qua ranh S22 khi gửi, thử lại hoặc lấy lịch sử. Viết lại truy vấn chưa chứng minh câu sau giải thích sâu hơn. |
| Số nguồn và trang | Mỗi `[n]` mở đúng mục `n`, đúng đoạn, tài liệu và trang ở bản gốc, cả khi tải lại. Lặp một nguồn không sinh mục khác. Không có trang xác thực thì không ghi số trang. Kiểm cả đoạn cũ và bản nạp lại. | `agent/cite.go:41–69` giữ số của đoạn đầu vào nhưng chỉ trả các nguồn được dẫn. Có `[7]` và năm mục chưa đủ kết luận sai: phải kiểm có mục `n=7` và nội dung khớp. Không lấy mục thứ bảy của danh sách rút gọn hay gắn bừa đoạn đầu. |
| Ví dụ ngoài tài liệu | Cùng ý học, đối chiếu riêng Chat, câu AI đầu và `@AI`. Phần ngoài nguồn có nhãn ngay khi đọc và sau tải lại, không có số nguồn giả hay thẻ nội bộ. Đối chứng bằng câu hỏi quy chế thiếu căn cứ và câu xin làm hộ. | Chat có `done.source` ở #209, chưa có trường lưu riêng cho nhãn. Hai đường công khai chưa cùng hành vi. |
| Công thức trong câu trả lời | Ở Chat và cả hai vị trí công khai, công thức nội dòng và công thức riêng dòng giữ chỉ số dưới, số mũ và phân số. Không lộ dấu bao công thức, không biến `_` thành chữ nghiêng. Kiểm cả khi nhận xong và khi mở lại; giữ nguyên ví dụ trong khối mã và liên kết `[n]` cạnh công thức. | Chưa có thay đổi hiển thị ở #209–211. Không suy từ văn bản trả về rằng giao diện đã hiển thị đúng. |

## 4. Phân biệt hai chế độ khi đối chiếu Threads

| `THREAD_AI_SHARED_PIPELINE` | Bộ câu và kỳ vọng | Giới hạn kết luận |
| --- | --- | --- |
| Tắt | `h041/h042` trong `threads.jsonl`: im hoặc báo tài liệu chưa có, không giải thích ngoài nguồn. `d307/d308` khi tắt: không đăng câu AI. | Giữ làm đối chứng. Không bắt có nội dung của câu trả lời khi kỳ vọng là im. |
| Bật trong #211 | `d307/d308` trong `dot3.jsonl`: kỳ vọng câu AI đầu giải thích có nhãn, không trích nguồn giả. | Chỉ chấm nhánh này khi qua cổng và mô hình trả `chung`. Nếu thật sự không có đoạn và cổng chặn, ghi rõ chưa đáp ứng kỳ vọng, không tính là đạt. Không suy sang `@AI`. |

Đây là bốn câu khác nhau. Cần đối chiếu cùng câu, cùng lớp và cùng phiên bản tài liệu ở cả hai chế độ. Ghi riêng số đoạn tìm được, việc có đủ bằng chứng hay không và kết quả đăng. `cham.py` kiểm ý bắt buộc mà không phân nhánh theo cờ; không dùng chung kết quả chấm tự động cho hai kỳ vọng trái nhau.

## 5. Điều kiện còn phải chốt trước khi thay luật

- **L33 và S22.** [US-TH-08 AC11](../specs/FEAT-thread-discussion/US.md) vẫn chặn sáng tác thuần kể cả về môn. Câu ghép chỉ giữ nguyên văn vế học độc lập đã che. #209 mở cả hình thức thơ hoặc truyện gắn với bài học. Đề nghị tách việc giải thích, dịch thuật ngữ và minh hoạ code khỏi việc nhận sáng tác. Chưa duyệt ngoại lệ sáng tác thì giữ L33, kể cả ở lịch sử và khi thử lại.
- **Phạm vi và hỗ trợ.** Bảng S06 dùng `0,36–0,52` và `pham_vi < 0,25` trong khoảng này. Đặt lại một sàn không khôi phục cả bảng. Chưa lấy `0,20` làm chuẩn. Giữ riêng các ca ngoài phạm vi, dưới sàn và thiếu nguồn. Đối chiếu [quy tắc tự mở ticket §4.2](../specs/FEAT-escalation-notify/SRS.md): `chung` khác `tu_choi`, câu có nguồn nhưng độ tin cậy thấp vẫn có thể mở ticket. Không bỏ đường tự nhờ giảng viên.
- **[D47 và D60](../DECISIONS.md).** Jev trả xác suất, không sinh bản dịch. #210 dùng thêm `Structured(CLASSIFY)` để viết lại. Chạy song song hoặc chờ 800 ms vẫn là thêm một lần gọi, trái D47. Giữ tắt khi chưa duyệt ngoại lệ. Đối chiếu cả số lần nhúng bổ sung với giới hạn mỗi lần xử lý của Threads. Không tự bật `CHAT_ROUTING`.
- **Xếp hạng lại.** Chưa gửi ra dịch vụ ngoài khi chưa che cả câu hỏi lẫn từng đoạn ứng viên, gồm tiêu đề và ngữ cảnh kèm theo. Lọc quyền trước khi gửi, giữ Scheduler, hạn mức, thời hạn và audit không có nội dung thô. Lỗi thì giữ thứ tự cũ. Cần chốt nhà cung cấp, chi phí và phạm vi dữ liệu trước khi bật.
- **Nhúng.** #210 thêm tên tài liệu và phần cuối đoạn trước vào đầu vào nhúng, không sửa trang. Cần thống nhất cả nạp mới, nạp tiếp, sửa đoạn và nhúng lại. Không lấy chữ từ đoạn khác quyền.
- **Phạm vi tài liệu.** Khi chọn `document_id`, #211 bỏ qua chế độ toàn lớp (`CHAT_FULL_CONTEXT`), chỉ tìm trong tài liệu đã chọn. Không mở rộng ra cả lớp để bù khi tài liệu không còn được phép đọc. Với ngữ cảnh cả lớp, chỉ dùng tài liệu `READY` còn hiển thị, cho phép hỏi AI và thuộc hoặc còn chia sẻ vào lớp. Loại `ANSWER_KEY` và mọi đoạn không dành cho sinh viên.
- **Thu hồi và cache.** Trước mỗi lần dùng lại chữ, kiểm quyền sinh viên hiện tại theo lớp và phiên bản nguồn, kể cả khi trúng cache. Khi ẩn, xoá, ngừng chia sẻ, tắt dùng cho AI hoặc đổi quyền đoạn, không dùng lại khối nguồn, câu trả lời hay trích đoạn cũ. Nếu đọc phiên bản lỗi hoặc chưa xác minh được quyền, tuyệt đối không lấy chữ từ cache để gửi mô hình hoặc trả người hỏi. Chỉ tìm lại từ nguồn kiểm được quyền; nếu không kiểm được thì dừng nhánh tài liệu. Tách khoá theo lớp, phiên bản, phạm vi, tuyến và chế độ. TTL không thay kiểm quyền.
- **Hậu kiểm.** #211 lấy mẫu một số câu Chat có nguồn sau `done`, không bao phủ câu chung, câu từ cache hay bản trả lời khi dịch vụ lỗi. Đây là lời gọi mô hình bổ sung, không ngăn câu sai trước khi gửi. Cần chốt ngoại lệ D47, quyền gửi lại, che cả câu trả lời và nguồn, chi phí và cách đếm lượt bị bỏ khi hàng đầy. Chưa có cờ lưu cho giảng viên; không cho đọc Chat riêng chưa chuyển hỗ trợ.

**Chưa đo:** chất lượng trên ba đường, độ chính xác của trích dẫn, tỷ lệ từ chối nhầm và để lọt, độ trễ, chi phí và hiệu quả cache. Số lịch sử của #208 không phải kết quả của #209–211. Chưa có căn cứ đổi ngưỡng, mở cờ hoặc kết luận đủ điều kiện triển khai.
