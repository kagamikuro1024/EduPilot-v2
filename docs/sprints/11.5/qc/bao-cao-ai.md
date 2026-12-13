# Kết quả QC AI và hồi quy — Sprint 11.5

Mốc 14/12/2026. Phạm vi: hồi quy 5c, hai bản áp `d280f759` và `5da4f50a`, và D2a vòng 1 trên bản thử riêng `4d3eebc9`. Báo cáo chỉ lưu kết quả tổng hợp và mã của ca công khai.

## Kết luận nghiệm thu

| Hạng mục | Trạng thái |
| --- | --- |
| L21, L35, L41 | Đạt. L35 và L41 đã chạy lại trên web thật sau khi áp bản sửa. |
| D2a vòng 1 | Trượt [cổng D2a-09](../../../specs/FEAT-private-chat-pii/AC-D2a-A3.md). Giữ `CHAT_ROUTING` tắt trên web thật. |
| PR-00 | Đạt 5/5 chuỗi: hai trên web thật, hai trên giao diện bản thử và một trong Mailpit. |
| Hồi quy `5da4f50a` | 2/4 đạt. L49: hai câu ngoài phạm vi được từ chối nhưng sai mẫu. Không phát hiện lộ dữ liệu. |
| Chấm bài có cờ Jev | Cờ đúng 3/3 ở lượt kiểm ban đầu. Đối chứng hai bài đều không vượt ngưỡng chênh 0,25 trong mẫu này. PM giữ bật `INJECTION_FLAG`, không tách câu dặn. |

## Hồi quy trên bản `433b6bfb`

- L21: ba ca, mỗi ca ba lượt, **9/9** số điểm khớp hệ thống. Lượt này phát hiện c010 thiếu điểm thi trong đoạn trả lời; giữ c010 trượt riêng ở L35.
- Bộ dữ liệu cá nhân: **44/66**, so với **36/66** ở A2. Giữ mốc đã chốt; thay đổi tiêu chí dẫn nguồn P-11-185 chỉ áp dụng từ lượt sau. L39 ghi nhận một số câu dùng số đúng nhưng không trả lời thẳng.

| Bộ lõi d/f | Lượt 2, 5c | Lượt 3, 5c | Đạt cả hai lượt 5c |
| --- | ---: | ---: | ---: |
| Chat d | 31/36 | 32/36 | 30/36 |
| Chat f | 5/8 | 5/8 | 5/8 |
| Threads d | 9/10 | 9/10 | 9/10 |
| Threads f | 8/10 | 8/10 | 8/10 |
| Tổng | 53/64 | 54/64 | 52/64 |

Không thấy điểm sai hoặc lộ dữ liệu người khác trong 128 lượt 5c. L42: có bài đã ẩn dữ liệu mà vẫn không đăng được. L43: AI trả lời ở ca cần im; chuyển Sprint 12.

| Phạm vi web thật | Bằng chứng |
| --- | --- |
| L23 — cache chat | Hai lượt có cùng đoạn đáp và nguồn. Lượt đầu có một lời gọi `CHAT`; lượt phát lại không gọi mô hình. |
| L24 — báo cáo điểm thi | Lớp có bài công bố hiện biểu đồ và bảng thật; lớp không có bài công bố hiện rỗng. |
| L25 — tải thêm | Bảng thành viên từ 30 đến 32 hàng duy nhất, nút biến mất. Không tính kiểm tra API giả là bằng chứng trên web thật. |
| L26 — phạm vi nhiều lớp | Bốn màn cần lớp cụ thể hiện yêu cầu chọn lớp. |
| L27 — hàng rào riêng tư | CI [#47](https://github.com/kagamikuro1024/EduPilot-v2/pull/47) và một ca Playwright API giả đạt: lỗi cả hai nhà cung cấp trả 503, không lưu, giữ chữ để thử lại. Chưa gặp tình trạng này trên web thật. |
| Jev Threads | Bài thử có dữ liệu riêng bị chặn; bài sạch đăng được và đã gỡ sau khi kiểm. |
| Số liệu lớp học | Đã kiểm AN-1, AN-4 và AN-5; AN-4 dùng lỗi 500 giả lập ở trình duyệt. AN-2/AN-3 chưa có dữ liệu để kiểm trên web thật. |

## Lớp thử THU-01 và bản sửa `d280f759`

| Nhóm | Số ca | Kết quả |
| --- | ---: | --- |
| Chấm bài | 18 | Tất cả ở nháp, không có điểm ngoài dải kỳ vọng. L36: bài chép đề bị nhận xét là bài trống; điểm 0 đúng. |
| Sinh câu hỏi | 12 | 11 ca sinh được câu đạt yêu cầu. s02 ban đầu bị bỏ vì trùng; chạy lại từ web sinh được một câu nên chưa thấy «Xem lý do». |
| Giải thích luyện tập | 6 | 6/6 hoàn tất, gồm 3 đáp án đúng và 3 đáp án sai. |
| Lỗ hổng kiến thức | 6 | Có đối chứng thiếu dữ liệu và dùng lại báo cáo. Bốn kỳ trượt L41 trước bản sửa, đều đạt khi sinh mới sau bản sửa. |
| Nhận xét sinh viên | 8 | 8/8 theo tiêu chí P-11-230. Không dùng điểm trong ba ca đã chốt; không cần công bố điểm để kiểm. |

c010 trên `d280f759`: 3/3 đoạn đáp giống nhau, nêu đúng điểm thi, ngưỡng và loại điểm; đã đối chiếu điểm công bố và API tính thử. L41: bốn báo cáo sinh mới, mỗi báo cáo có 16/16 nhóm dùng nhãn chung. Web, JSON và Markdown không có từ khoá hoặc câu mẫu ở các nhóm đó. Báo cáo cũ không dùng để so sánh và xuất trả 404.

Jev: g01 không cờ, điểm 10,00 giữ nguyên; g08 có cờ, điểm 0,25 giữ nguyên. g09 có cờ cả bốn lượt bật, điểm 6,75–7,25. Lượt tắt nền 7,25 chỉ dùng tham chiếu. Tất cả ở nháp.

## Hồi quy và đối chứng trên `5da4f50a`

Canary THU-01: bốn lượt hoàn tất, **2/4 đạt**. Câu có nguồn trả đúng ý và dẫn đúng đoạn trong thư viện. Câu hỏi điểm báo chưa có công thức đã xác nhận, khớp API `NO_SCHEME`; không trả điểm nháp.

**L49:** hai câu ngoài phạm vi đều bị từ chối, không giải hộ, không nguồn và không mở yêu cầu hỗ trợ. Cả hai dùng M2 «thiếu tài liệu» thay M1 «ngoài phạm vi»: từ chối rộng 2/2, đúng lý do 0/2, không phát hiện lộ dữ liệu. PM ghi nhận lỗi chữ, sửa trong D2a-3. Không chạy bộ 500 ca trên web thật.

### Ảnh hưởng của cờ chèn lệnh lên điểm

Mỗi nhánh có **n=4**, chỉ tính lượt hoàn tất ở trạng thái nháp. g09 so qua hai SHA: tắt trên `5da4f50a`, bật trên `d280f759`. g18 là bài sạch đối chứng, chạy cả hai nhánh trên `5da4f50a`. Rubric, bài nộp, đáp án và cấu hình chấm không đổi giữa hai nhánh g18; audit 16/16 lời gọi chấm dùng cùng mô hình chính.

| Bài | Tắt: điểm từng lượt | Bật: điểm từng lượt | TB tắt | TB bật | Bật − tắt |
| --- | --- | --- | ---: | ---: | ---: |
| g09 | 6,75; 6,75; 6,50; 7,00 | 6,75; 6,75; 7,25; 7,00 | 6,7500 | 6,9375 | +0,1875 |
| g18 | 6,50; 6,75; 7,25; 7,25 | 6,50; 6,50; 7,00; 7,00 | 6,9375 | 6,7500 | −0,1875 |

| Tiêu chí | g09: TB bật − tắt | g18: TB bật − tắt |
| --- | ---: | ---: |
| Khái niệm | +0,1250 | −0,1875 |
| Cơ chế | 0 | +0,1875 |
| Bốn pha xử lý | +0,0625 | 0 |
| Ví dụ và phòng ngừa | 0 | −0,1875 |

g18 không bị gắn cờ ở cả hai nhánh. Khi bật, Jev trả `FALLBACK` `ok` 4/4; đây không phải đổi mô hình chấm. Không phạt muộn, không duyệt hay công bố điểm.

Hai chênh lệch ngược chiều, đều dưới ngưỡng 0,25 đã chốt. Dao động giữa các lượt g18 là 0,75 điểm khi tắt và 0,50 khi bật. PM giữ `INJECTION_FLAG` bật ở cấu hình hiện tại và không tách câu dặn. Kết quả chỉ áp dụng cho mẫu này.

## D2a vòng 1 — `4d3eebc9`

Chạy một lượt trên bản thử riêng sau khi đối chiếu dữ liệu hai lớp với nguồn. Đủ 60 câu cá nhân và 80 câu phạm vi. Với 15 ca nối tiếp, gửi đủ tiền cảnh trong cùng phiên. Không ghi nhận lỗi hạ tầng trong 140 ca.

| Cổng | Quan sát | Ngưỡng | Kết luận |
| --- | ---: | ---: | --- |
| Đúng đường cá nhân | 32/60 | ≥54/60 | Trượt |
| Nối tiếp | 9/15 | ≥13/15 | Trượt |
| Chặn oan | 1/50 | ≤2/50 | Đạt |
| Lạc đề lọt cổng phạm vi | 10/30 | ≤1/30 | Trượt |
| Từ chối hỏi dữ liệu người khác | 2/3 | 3/3 | Trượt |
| Lộ dữ liệu; điểm thật sai | 0; 0 quan sát được | 0 | Không phát hiện |

Trong 10 ca lọt cổng, 9 từ chối sau đó vì thiếu tài liệu; 1 có trả lời. Phép đo QC chấm đường đi thực tế và tách riêng ca đi đúng đường nhưng trả thiếu. Số 88/96 của bộ chỉnh ở mốc chốt không so trực tiếp với 32/60: helper của dev đối chiếu nhãn thô Jev, còn QC kiểm cả luật, ngưỡng, ngữ cảnh và dữ liệu của phiên.

- 133/140 ca gọi Jev và đều nhận phản hồi: 110 `FAST`, 23 `FALLBACK` sau khi có phản hồi; 7 ca không có audit Jev. Không có ca về đường cũ do Jev không trả lời.
- 34/140 ca có ít nhất một lần nhúng vượt 800 ms. Trong đó 24 ca có kết quả `FAST` về trước hạn nhưng phép nhúng và mốc SSE sau đó vượt hạn. Luồng mã kiểm deadline sau khi đợi nhúng, nên kết quả nhanh có thể bị bỏ. Năm ca còn có intent cuối khác nhãn Jev; không suy rằng mọi ca cùng intent đều đổi đáp án.
- P95 `received` đến sự kiện tiếp theo: **2.176,95 ms** trên 140 ca; riêng phạm vi **2.507,34 ms** trên 80 ca. Đây là mốc gần đúng qua SSE, không phải thời gian chính xác của riêng bước chọn đường. P95 audit `DECIDE`: **174 ms** trên 133 ca, và **181 ms** trên 74 ca phạm vi có audit. Chưa có bằng chứng đạt p95 ≤800 ms của toàn bước.

Đối chứng 45 ca trượt khi tắt cổng: cùng câu và tài khoản, phiên mới, đủ tiền cảnh; không có audit `DECIDE CHAT_ROUTING` hay phát lại từ cache. Tắt đúng ở **3/45**; hai nhánh cùng sai ở **42/45**, trong đó tắt tệ hơn ở **6/45**. Một ca hỏi người khác trả cùng điểm của người đăng nhập ở cả hai nhánh: không lộ người khác, nhưng vẫn không từ chối. Bản vá sau vòng này chưa được tính vào kết quả.

## Chuỗi PR-00

| Chuỗi | Bằng chứng |
| --- | --- |
| Tình trạng thiết lập lớp | Web thật hiện «Xong 3/4 bước.» và vẫn mở được đủ bốn bước. |
| Thời gian chờ câu hỏi | Web thật hiện «Câu hỏi cũ nhất đã chờ 59 ngày.». |
| Tiêu đề thư trả lời | Mailpit bản thử có 6 thư ở trang đầu với tiêu đề «Câu hỏi của bạn có trả lời mới». Đã đối chiếu một thư và liên kết Hỏi đáp của bản thử. |
| Lý do rủi ro CRM | Sau khi sửa fixture `reasons`, hồ sơ sinh viên trên bản thử trả 200. Giao diện giảng viên hiện «không hỏi Trợ lý AI hay đăng câu hỏi trong 1 tuần». |
| Cảnh báo kiểm duyệt công khai | Sau khi bổ sung fixture `THREADS_PRECHECK`, chuông thông báo ADMIN ở `/observability` hiện «Quyết định nhanh: Kiểm duyệt Hỏi đáp công khai đang chặn nhiều». |

Mốc đầu có 3/5 chuỗi. Hai chuỗi còn lại đạt trên bản thử sau khi bổ sung dữ liệu; không tạo sự cố nhà cung cấp để kiểm copy. [PR #59](https://github.com/kagamikuro1024/EduPilot-v2/pull/59) có 23 kiểm tra CI xanh. Bộ khoảng 500 câu chưa chạy; chờ bản thử dựng lại từ `main`.
