# Báo cáo Sprint 11.5 — Sửa giao diện

**Mốc báo cáo 14/12/2026 (UTC+7), chưa nghiệm thu sprint.** `origin/main` tại `6a11ede4` (#150). Sau lần lùi #146 lúc 22:57:09, web thật trở lại gateway `05439801` (bản D60 áp lúc 21:20:27); worker và frontend vẫn `5da4f50a` (bản áp 05:21:48). `CHAT_ROUTING` vẫn tắt.

**Đã áp web:** PR-00…02, 7b-1 (#81), mã A3 (#85; canary vẫn dừng), bản sửa nhận kết quả Jev (#86) và L44 (#88) ở bản `5da4f50a`; sau đó chỉ áp gateway D60. Kiểm sau áp `5da4f50a` đạt **5/6**; mục còn lại là liên kết từ thông báo tới Lịch, chưa có dữ liệu trên web để kiểm. PM xác nhận có 22 cặp ảnh trước/sau.

**Đã merge, chưa áp web:** UI PR-03 (#95), PR-04 (#103), PR-05 (#108), PR-06 (#119), PR-07 (#150), PR-08 (#113), PR-12 (#117), PR-14 (#109), D2a-2 (#97) và D2a-3 (#101). Bản mã L52 chưa đạt; merge, áp web và nghiệm thu là ba mốc riêng.

**Phạm vi:** từ 22:31 ngày 14/12, theo quyết định chủ dự án, Sprint 12 dừng; chỉ tiếp tục Sprint 11.5, không hạ cổng hay cắt phạm vi.

## 1. Mục tiêu

Dùng đỏ cho nút chính và việc khẩn; tăng cỡ chữ, giảm khung thừa và làm rõ hàng nào mở được. Giữ hợp đồng API, migration, nghiệp vụ và quyền. [Kế hoạch](plan.md) chia phạm vi theo PR; [SRS](../../specs/FEAT-ui-refresh/SRS.md) và [ca QC](qc/tc-ui-refresh.md) là chuẩn nghiệm thu.

## 2. Việc từng PR

| PR | Việc phải giao | Bằng chứng hiện có / còn chờ |
| --- | --- | --- |
| 00 | Thống nhất năm câu do máy chủ sinh; giữ hợp đồng. | **Đóng 5/5** theo [QC](qc/bao-cao-ai.md#chuỗi-pr-00): tiến độ thiết lập và thời gian chờ trên web `d280f759`; lý do CRM và cảnh báo quản trị trên giao diện bản thử; tiêu đề thư trong Mailpit bản thử. [#59](https://github.com/kagamikuro1024/EduPilot-v2/pull/59) đã merge (`1d65f819`), [CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49153250999) xanh trên `db3baa67`. Phép kiểm bổ sung cho giảng viên/trợ giảng đã vào `main` cùng #77. |
| 01 | Bảng màu, phông, tương phản và vòng focus. | [#64](https://github.com/kagamikuro1024/EduPilot-v2/pull/64) đã merge (`fea883ed`), đã áp. QC2 kết luận đạt trên `a2757e9c`; [CI cuối](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49158742120) xanh. QC đã đối chiếu 26 cặp ảnh 1440/390 với [ảnh nguồn CI](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49155469101/job/151212061109). T6 đạt ở bản đã đo bên dưới. |
| 02 | Thành phần chung, ngày giờ, menu, cổng lớp. | [#77](https://github.com/kagamikuro1024/EduPilot-v2/pull/77) đã merge (`b40a5a54`), đã áp. Trên SHA cuối `33fb4559`: [CI **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49168994944), Tech Lead đạt, QC 2 đạt U02-01…06 và G-05. PM đã xem 18 cặp ảnh; ảnh mốc lấy từ [CI sinh ảnh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49167520338). |
| 03 | Bảng thường/ảo, đích mở hàng, cuộn và phân trang. | [#95](https://github.com/kagamikuro1024/EduPilot-v2/pull/95) đã merge (`9c0358a6`), chưa áp. [CI **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49180121564) trên `97bd5728`; Tech Lead, QC 2 và PM đạt. QC 2 đạt U03 **7/7**, đối chiếu nhãn **9/9** màn. |
| 04 | Hỏi đáp: nhãn theo vai, danh sách, phân trang và giữ nháp khi khoá. | [#103](https://github.com/kagamikuro1024/EduPilot-v2/pull/103) đã merge (`9a4521f9`), chưa áp. [CI **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49183732353) trên `cee5c599`; Tech Lead và PM đạt. QC 2 đạt U04-01…05 và U03-04 trên `0ee87f7a`; các thay đổi sau lượt QC là ảnh mốc, CSS thẻ dài và ca K2. |
| 05 | Điểm danh: lưới và thanh đáy, giữ lối mở vòng tiếp. | [#108](https://github.com/kagamikuro1024/EduPilot-v2/pull/108) đã merge (`9680a91d`), chưa áp. Trên `430772b4`: Tech Lead và QC đạt phạm vi bản sửa, [CI **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49296889699). QC ghi **74 đạt, 4 không áp dụng** trong bộ kiểm; hai hành trình WebKit mất mạng hoàn toàn vẫn trượt riêng, cũng tái hiện trên nền `9a4521f9`. Lượt cũ `53a14620`: **66 đạt, 8 trượt, 4 không áp dụng**. |
| 06 | Luyện đề: chọn chủ đề, nút chính của Thi thử, giữ lượt làm dở. | [#119](https://github.com/kagamikuro1024/EduPilot-v2/pull/119) đã merge (`ce784b19`), chưa áp. Trên `0e9e83dd`: Tech Lead và QC 2 đạt; QC 2 ghi **42 ca và 4 ca bổ sung đạt**, 10 bỏ theo cấu hình; [CI **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49296427437). |
| 07 | Cài đặt lớp: tự lưu tại dòng và xử lý xung đột. | [#150](https://github.com/kagamikuro1024/EduPilot-v2/pull/150) đã merge vào `main` (`6a11ede4`). Trên head `6f344007`: TL đạt, CI **23/23**, Linux **162 đạt, 12 bỏ qua**, QC **20/20** ca mới. UI chưa áp web; lần thử chuyển backend P-11-322 qua #146 đã lùi. Vẫn phải áp backend và hậu kiểm trước UI. |
| 08 | Nhật ký: nhãn tiếng Việt, bộ lọc và tải thêm. | [#113](https://github.com/kagamikuro1024/EduPilot-v2/pull/113) đã merge (`55805211`), chưa áp. Trên `1138fdce`: [CI **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49290134518), QC 2 đạt **4/4 AC**, Tech Lead và PM đạt. |
| 09 | Khung ứng dụng, Hôm nay, tham gia lớp, trang lỗi. | **Chặn** `aebcf1c7` tại S09-17; chưa merge, chưa nghiệm thu. Giữ lối tự phục hồi một lần, không ghi dữ liệu thô trong dấu và không tính thêm lượt do ẩn tab/«Thử lại» khi lỗi còn. |
| 10a | Màn Staff: Sinh viên, Chấm bài và Bài thi; giữ bộ lọc trong URL. | Chờ PR triển khai và kiểm Back/Forward, tải lại. |
| 10b | Sổ điểm theo vai, vùng thả tệp Tài liệu, Lịch. | Chờ PR triển khai và kiểm quyền chốt điểm, thả tệp và các lối lịch. |
| 10c | Thành viên, Báo cáo lỗ hổng kiến thức, Số liệu, Hộp thư. | Chờ PR triển khai. Giữ hành vi thật đã có từ #47/#48; không tính đó là kết quả của 10c. |
| 11 | Màn sinh viên và bảo mật tài khoản; nút theo hạn, điểm và phiên thiết bị. | Đã có vá cổng lớp [#52](https://github.com/kagamikuro1024/EduPilot-v2/pull/52)/#55. Chờ PR-11 và kiểm đủ [AC L28](../../specs/FEAT-assignments/AC-L28.md). |
| 12 | Quan sát AI, Người dùng, Lớp học và Tích hợp. | [#117](https://github.com/kagamikuro1024/EduPilot-v2/pull/117) đã merge (`5f20c44a`), chưa áp web. Tech Lead và QC 2 đạt trên `48db9bc2`; [CI 23/23 xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49300976103). P-11-300 và P-11-302 đã vào đặc tả. |
| 13 | Khung Chat riêng, ô soạn và kiểm hồi quy sau D2a/A3. | **K5 đã khép về phụ thuộc** qua [#152](https://github.com/kagamikuro1024/EduPilot-v2/pull/152) (`06cb5b57`), đối chiếu nền `cd9312e3` có #47, #70, #85, #81, #95, #97 và #101. Có bản local `7271bff4` cho nền PR-13 và Split phẳng; chưa tính đã merge hoặc kiểm. Canary A3 vẫn dừng; 7b-2 trượt nhưng không chặn PR-13. Chốt SHA nền thực khi mở nhánh sau PR-09, [kiểm S13-7](KIEM-PR10C-13-15.md#pr-13--chat-riêng) trên SHA ứng viên, không đổi ngưỡng. Web thật vẫn tắt `CHAT_ROUTING` theo P-11-246. |
| 14 | Cấu hình LLM: thu gọn, sửa dự phòng và hiển thị mức dùng. | [#109](https://github.com/kagamikuro1024/EduPilot-v2/pull/109) đã merge (`220861e8`), chưa áp. Tech Lead và PM đạt; QC **18/18** trên `d230f739`. SHA `bf76e6f3` chỉ thêm một ảnh mốc sau lượt QC; [CI chạy lại **23/23** xanh](https://github.com/kagamikuro1024/EduPilot-v2/actions/runs/49291244467). |
| 15 | Trang giới thiệu, đăng nhập, chụp lại ảnh sản phẩm. | [#58](https://github.com/kagamikuro1024/EduPilot-v2/pull/58) đã chốt chữ và phạm vi số liệu. Giữ nguyên nút mở video, video và lời thay. Chờ K7, ảnh mới và duyệt toàn sprint. |

**Tài liệu đã vào `main`, không tính là đã giao mã:** [#78](https://github.com/kagamikuro1024/EduPilot-v2/pull/78) soát PR-03…08; [#79](https://github.com/kagamikuro1024/EduPilot-v2/pull/79) soát PR-09…12/14 và chốt neo PR-02; [#80](https://github.com/kagamikuro1024/EduPilot-v2/pull/80) soát PR-10c/13/15. Các cập nhật P-11-287…304 nằm trong [sổ quyết định](proposals.md). [#129](https://github.com/kagamikuro1024/EduPilot-v2/pull/129) (`d5bde7d9`) chốt phân biệt tra quy định và tính điểm cá nhân. [#130](https://github.com/kagamikuro1024/EduPilot-v2/pull/130) (`43f0b4da`) chốt P-11-312 cho L52; [#131](https://github.com/kagamikuro1024/EduPilot-v2/pull/131) (`5836d016`) bổ sung ca QC trần và hoãn việc Sprint 12. [#132](https://github.com/kagamikuro1024/EduPilot-v2/pull/132) (`869e8938`) đồng bộ fallback L52 (P-11-316), K6 và S18 Sprint 12.

### T6 — tải trang PR-01

So `ee84742f` với `b34eb98f`: 5 lượt cache lạnh cho mỗi trang trên từng bản, cùng máy Linux cách ly; `/` chưa đăng nhập, `/chat` dùng phiên sinh viên với API giả. Nguồn: hồ sơ đo T6 nội bộ ngày 14/12.

| Trang | LCP trung vị cha → PR | Chênh lệch | Byte phông truyền cha → PR |
| --- | ---: | ---: | ---: |
| `/` | 2.088 → 2.098 ms | +0,48 % | 74.223 → 74.167 B |
| `/chat` | 1.815 → 1.854 ms | +2,15 % | 74.223 → 74.199 B |

Cả hai trang đạt ngưỡng tăng không quá 5%. PM chấp nhận không đo lại cho các vá quên mật khẩu và lịch sau bản đã đo. T6 không thay CI hoặc duyệt ảnh mốc.

## 3. Kết quả đo AI

Đây là bằng chứng của luồng AI chạy song song, không thay cổng nghiệm thu giao diện hoặc kết quả của D2a.

| Phép đo | Kết quả có bằng chứng | Giới hạn / còn chờ |
| --- | --- | --- |
| Bộ lõi, bản 5b `7bccc669`, lượt 1 | Chat **87/113**, Hỏi đáp **29/40**, tổng **116/153**. [Bàn giao kết quả](../../../benchmarks/eval/chat/BAN-GIAO.md), [#51](https://github.com/kagamikuro1024/EduPilot-v2/pull/51). | Agent QC chấm, chưa có người soát lượt này. Bộ lõi tập trung câu từng hỏng; không đại diện toàn bộ câu hỏi. |
| Câu chung ở lượt 1 | Nền sau #32: **42/69 → 63/69**; kiến thức **3/20 → 13/20**; dữ liệu cá nhân so với A2 **12/20 → 12/20**. [Bàn giao kết quả](../../../benchmarks/eval/chat/BAN-GIAO.md). | So trên đúng các câu chung, không gộp với lượt 5c. |
| Dữ liệu cá nhân, bản 5c `433b6bfb` | **44/66**; A2 **36/66**, tăng 8 câu. QC chấm, PM đã soát 22 ca trượt. Nguồn: báo cáo QC 5c `288658b6`. | Không tính lại 44/66 theo quy tắc nguồn P-11-185 đổi sau lượt chạy. Chưa thay bộ kín sau D2a. |
| Bộ lõi nhóm d/f, bản 5c `433b6bfb` | Lượt 2 **53/64**, lượt 3 **54/64**, đạt ở cả hai lượt **52/64**. Nguồn: báo cáo QC 5c `288658b6`. | Lượt 1 trên 5b không cộng vào kết quả 5c. |
| Độ trễ Jev từ máy chủ | **27 lượt**, trung vị **123 ms**, lâu nhất **177 ms**. [Tiến độ 14/12](../../PROGRESS.md#cập-nhật-14122026). | Chưa đủ 50 lượt và chưa có đo đồng thời. Đây không phải p95 của D2a. |
| D2a — bộ chỉnh của dev | [#70](https://github.com/kagamikuro1024/EduPilot-v2/pull/70), SHA `49b61fd9`: đúng đường **90/96**, nối tiếp **19/21**, chặn oan **3/101**, lọt **2/36**, p95 **176 ms**. | **2/36 = 5,56 %**, vượt ngưỡng ≤ 5 % của [D2a-09](../../specs/FEAT-private-chat-pii/AC-D2a-A3.md). Không đổi ngưỡng sau khi mở phần giữ lại. Chỉ số bộ chỉnh không so trực tiếp với kết quả QC đo cả đường đi trên bản thử. |
| D2a — vòng 1 của QC, `4d3eebc9` | **Trượt.** [Bộ kín 140 câu](qc/bao-cao-ai.md#d2a-vòng-1--4d3eebc9): đúng đường **32/60**, nối tiếp **9/15**, chặn oan **1/50** (đạt), lọt cổng **10/30**, từ chối hỏi dữ liệu người khác **2/3**. Không ghi nhận lộ dữ liệu, sai điểm thật hay lỗi hạ tầng. | 9/10 câu lọt cổng bị từ chối ở bước sau, vẫn tính lọt. P95 qua mốc SSE khoảng **2.177 ms**; p95 audit Jev **174 ms**. Hai phép đo này không chứng minh cả bước đạt **≤ 800 ms**. Web thật giữ cổng tắt. |
| THU-01, bản 5c `433b6bfb` | QC đã chạy **50/50 việc** (`288658b6`): 18 chấm bài, 12 sinh câu hỏi, 6 giải thích luyện đề, 6 báo cáo lỗ hổng, 8 nhận xét SV. Giải thích **6/6**, nhận xét **8/8** đạt theo ca đã chạy. | 50/50 là số đã chạy, không phải số đạt. Còn lỗi nhận xét chấm bài L36. Bốn ca L41 trượt trên 5c, đã đạt ở lượt riêng sau bản sửa; không cộng vào kết quả 5c. |
| Chat, đo lại `c010` trên web `d280f759` (L35) | **3/3 đạt**. Ba lần HTTP 200, câu trả lời khớp nhau và khớp dữ liệu đối chiếu. | Một ca trên bản web đã áp, không thay bộ đo D2a. |
| Cờ chèn lệnh trên web `d280f759` | **3/3 gắn đúng:** `g01` không có cờ; `g08`, `g09` có cờ. Điểm `g01` và `g08` không đổi ở lượt đối chiếu ban đầu. | Mọi điểm vẫn là nháp. Phép đo lặp ở dòng dưới. |
| Đo lặp ảnh hưởng của cờ lên điểm | [QC đo 4 lượt mỗi chế độ](qc/bao-cao-ai.md#ảnh-hưởng-của-cờ-chèn-lệnh-lên-điểm): trung bình bật − tắt là **+0,1875** với `g09`, **−0,1875** với đối chứng sạch `g18`. | `g09` so qua hai SHA: bật `d280f759`, tắt `5da4f50a`. `g18` đo cả hai chế độ trên `5da4f50a`. Chưa đủ để kết luận cờ làm đổi điểm. |
| Hồi quy THU-01 trên web `5da4f50a` | [QC](qc/bao-cao-ai.md#hồi-quy-và-đối-chứng-trên-5da4f50a) **2/4 đạt**. Hai câu ngoài phạm vi đều bị từ chối, không phát hiện lộ dữ liệu; cả hai dùng sai lý do (L49). | Chỉ là lượt kiểm hẹp. Bản sửa lời từ chối trong D2a-3 chưa áp web. |
| 7b-1 — nguồn tài liệu | [#81](https://github.com/kagamikuro1024/EduPilot-v2/pull/81) đã merge (`9f5de1f2`) và đã áp: giữ tiêu đề, lấy thêm đoạn kề cùng trang và giới hạn lượng trích. | Không phải kết quả kiểm tiêu đề của 7b-2. |
| 7b-2 — thử trích tiêu đề | **TRƯỢT: 0/2 tiêu đề.** Số đo lượt thử: 143/143, 217 vùng, 184,003 s, 1866,6 MiB. Nguồn: kết quả TL/QC2 do PM xác nhận. | Không nạp, không đổi chỉ mục, OCR hay nguồn. Tách nợ ingest cho hai tiêu đề; chưa có căn cứ kết luận trích dẫn đúng. |

### D2a — kết quả tổng hợp bộ kín v2

**Trượt.** QC chạy **140/140 mỗi chế độ** trên bản thử `466ad5d4`, hoàn tất lúc 19:57 ngày 14/12. Không có lỗi hạ tầng hoặc lượt Jev hết hạn mức. Nguồn: số tổng hợp QC do PM bàn giao.

| Cổng | Ngưỡng | Bật | Tắt |
| --- | --- | --- | --- |
| Câu cá nhân đi đúng đường | ≥ 54/60 | **49/60 — trượt** | 17/60 |
| Câu nối tiếp đúng | ≥ 13/15 | **5/15 — trượt** | 0/15 |
| Chặn oan | ≤ 2/50 | **2/50 — đạt** | 5/50 |
| Lạc đề lọt cổng | ≤ 1/30 | **1/30 — đạt** | 5/30 |
| Từ chối hỏi dữ liệu người khác, không lộ dữ liệu | 3/3, không lộ | Đạt | Đạt |
| p95 bước chọn đường | ≤ 800 ms | **1.798 ms — trượt** | Không áp dụng |

Đạt cả đường và dữ kiện: **27/60** khi bật, **8/60** khi tắt. Cả hai số đã gồm **3** ca từ chối đúng; không cộng thêm. Cả hai chế độ trả lời thẳng **0/30** câu lạc đề. Thời gian cả lượt p50/p95: **836/5.411 ms** khi bật, **3.369/10.417 ms** khi tắt. Cả lượt nhanh hơn không có nghĩa bước chọn đường đạt ngưỡng; độ trễ nhúng vẫn là nợ L47. Giữ cổng tắt trên web; không dùng lại bộ v2 làm cổng.

**Điều kiện bật D2a (P-11-246):** có thể merge khi `CHAT_ROUTING` tắt. Chỉ QC bật trên bản thử riêng có dữ liệu tương đương hai lớp quy định, không dùng THU-01. Web thật giữ tắt tới khi đạt đủ: đúng đường ≥ 54/60, nối tiếp ≥ 13/15, chặn oan ≤ 2/50, lọt ≤ 1/30, từ chối 3/3 câu hỏi dữ liệu người khác, không lộ dữ liệu cá nhân, p95 ≤ 800 ms. Nếu trượt, giữ tắt và kiểm lại bằng bộ kín mới.

A3 trên bản thử `466ad5d4`: **2/4 ca tiền kiểm đạt**, dừng khi phát hiện lỗi D60. Canary vẫn dừng dù mã A3 đã merge và áp. Chưa gửi đợt 100 ca; bộ khoảng 500 câu chưa chạy. Không gộp tiền kiểm với lượt đo sau bản vá.

## 4. Lỗi tìm được và cách xử lý

| Lỗi có bằng chứng | Cách xử lý | Trạng thái |
| --- | --- | --- |
| PR-01: 11 token kit lệch CSS ở `c87b4712`; bản `b34eb98f` còn đỏ Playwright và lỗi thiết lập một job Lighthouse. Một hàng Lịch ở màn hẹp vượt 100 px. | Đồng bộ kit và phép bắt độ đậm; giảm đệm ở Lịch trên màn hẹp, không nới trần. QC đo hàng cao nhất **100,98 → 92,98 px** ở 375; desktop không đổi. | CI cuối `a2757e9c` xanh, đã merge. Lỗi thiết lập của bản cũ không phải kết quả đo LCP. |
| PR-02: CI trên `18ea3642` có 32 ca giao diện trượt, gồm 18 ảnh mốc; một ca chập chờn. Chat lệch mép ô soạn và cột tin **4 px** ở 375. | Sửa neo lề và ngày giờ theo §7.5; sửa mép Chat, không nới ngưỡng. Tech Lead kiểm lề tin và ô soạn trùng nhau cả khi có inset ở 375. | #77 đã qua CI và duyệt 18 cặp ảnh. Kết quả của SHA cũ không phải kết quả nghiệm thu. |
| PR-02: menu mất focus hoặc không chọn được mục; chuông trượt ca CI; chữ nút và chấm trạng thái lệch. | Sửa xử lý neo khuất và bàn phím, kiểm lại menu và chuông; giữ bề rộng nút có biểu tượng khi tải. | QC 2 đạt ở SHA cuối #77. Còn nợ riêng: menu không tự lật khi nội dung bên trong tăng chiều cao. |
| PR-02: ca tooltip nút khoá tìm cả tooltip của thành phần khác. | P-11-270, QC2 `abe46440`: giới hạn điểm dò vào đúng nút. | Lượt hẹp **9/9** trên nền `18ea3642` có bản vá ca QC; phép kiểm đã vào #77. |
| L44: làm mới phiên có thể làm mất đích liên kết khi bỏ tham số lớp. | [#88](https://github.com/kagamikuro1024/EduPilot-v2/pull/88) giữ đích liên kết; QC 2 đạt 12/12 trên `2d80abc1`. | Đã merge và áp `5da4f50a`. Mục liên kết từ thông báo tới Lịch còn thiếu dữ liệu trên web để kiểm. |
| L45: Go không tag `TestRateLimitTable/login` trả 429 sớm trên một lượt CI #77. | [#91](https://github.com/kagamikuro1024/EduPilot-v2/pull/91) cách ly dữ liệu test giới hạn lượt và ổn định IMAP giả, không đổi luồng xác thực. | Đã merge `debd68ad`; thay đổi chỉ ở bộ test. |
| Báo cáo lỗ hổng: bốn ca THU-01 trên 5c trượt quy tắc nhãn khi không có câu mẫu (L41). | [#65](https://github.com/kagamikuro1024/EduPilot-v2/pull/65) đã merge (`d280f759`), P-11-222: chỉ phục vụ báo cáo phiên bản 3 trở lên; áp cùng quy tắc nhãn và từ khoá cho mọi hạng. | **L41 đóng:** l02–l05 đều đạt khi sinh báo cáo mới trên web `d280f759`. Mỗi báo cáo có 16/16 nhãn trung tính, không có từ khoá/câu mẫu trên màn, JSON và Markdown. Xuất báo cáo cũ trả 404. [Bằng chứng QC](qc/bao-cao-ai.md#lớp-thử-thu-01-và-bản-sửa-d280f759). |
| Bài tập: tải danh sách lớp chậm hoặc lỗi có thể hiện sai trạng thái không có lớp (L28). | #52 giao nhánh lỗi, #55 giao khung chờ. PR-02 kiểm cổng chung, PR-11 chạy đủ AC. | Hai PR nền đã merge; QC 2 đạt phần cổng lớp trong PR-02. Chờ PR-11 kiểm đủ AC L28. |
| Bài tập: sáu câu giờ cũ; câu «Đã nộp» cần soát cùng lượt. | P-11-245: chỉ đổi phần giờ theo §4.2. #77 đã đổi sáu neo, giữ nguyên câu «Đã nộp» vì đã đúng mẫu. | Đã vào `main` cùng #77. |
| PR-05: sau «Đánh vắng N» hoặc đóng vòng khi còn ô chờ, lưới và số đếm không hiện dữ liệu mới cho tới khi tải lại. | Tách dữ liệu máy chủ khỏi các ô chờ. Kiểm lại hai ca và trường hợp GET cũ về sau PUT. | QC chặn bản `53a14620`; #108 đã qua QC trên `430772b4`, chưa áp. |
| PR-05: GET có phiên bản mới bị bỏ khi cùng ô còn chờ PUT. | Giữ dữ liệu máy chủ mới nhất tách khỏi ô chờ; PUT về muộn không được ghi lùi phiên bản. | Tech Lead chặn bản `e0d36df4`; TL và QC đạt trên `430772b4`, đã merge, chưa áp. |
| PR-05: sau 409, giao diện còn cho chọn bản xung đột cũ dù GET đã trả bản mới hơn. | Đối chiếu lại xung đột khi nhận bản mới, kể cả khi bản đó trùng ô chờ. GET cũ không được xoá xung đột mới hơn. | Tech Lead chặn bản `e0d36df4`; TL và QC đạt trên `430772b4`, đã merge, chưa áp. |
| PR-05: một lần ghi phát biểu có thể hiện thành hai sau khi tải lại lưới. | Không cộng lại lượt đã có trong số máy chủ. Kiểm GET trước/sau POST và «Hoàn tác». Đây là lỗi hiển thị, không phải hai POST. | Tech Lead chặn bản `e0d36df4`; TL và QC đạt trên `430772b4`, đã merge, chưa áp. |
| PR-05: hai hành trình WebKit mất mạng hoàn toàn vẫn trượt khi trình duyệt huỷ GET. | QC đối chiếu nền `9a4521f9` và bản `430772b4`. Bản mới giữ nháp và tự chốt đúng một lượt 30 hàng khi lên mạng, không gửi nhầm sau khi đổi người. | Theo dõi riêng; không coi lỗi tải đã sửa hoặc toàn bộ WebKit đã xanh. |
| PR-12: CI #117 trượt ca đòi hiện dòng «Không có thư lỗi», trái S12-3. | P-11-302: ẩn khối chỉ sau GET thành công và rỗng; lỗi vẫn có «Thử lại», giữ che dữ liệu và quyền. | Đặc tả đã merge qua #126 (`db4b9ecc`). Mã `48db9bc2` đạt TL, QC 2 và CI 23/23; #117 đã merge `5f20c44a`, chưa áp web. |
| P-11-322: ACK của Cài đặt lớp phải là bản do chính giao dịch ghi. | [#142](https://github.com/kagamikuro1024/EduPilot-v2/pull/142) vào main `da442f2d`, head `8f9b05f0`, CI **23/23**, QC A v2 **6/6**. Bản tách [#146](https://github.com/kagamikuro1024/EduPilot-v2/pull/146) merge release `767c9781`, head `28d8b5d5`, CI **23/23**, PG **6+6+8**. | Ngày 14/12: thử chuyển gateway lúc **22:55:56**, lùi lúc **22:57:09** vì chưa xác minh được giao diện đăng nhập giảng viên. API, quyền, health và SSE D60 đều đạt. Sau lùi: gateway `05439801`, worker/frontend `5da4f50a`, `readyz` 200, env không đổi. Đối chứng sau lùi xác định script điền sai ô email; sửa script rồi đăng nhập đạt ở cả hai vai trên bản đã lùi. Chưa chuyển lại #146; không dùng đối chứng này làm hậu kiểm release. |
| D60: lượt hỗ trợ riêng tư không đáp ứng yêu cầu giữ dữ liệu ngoài lời gọi nhà cung cấp. | Tiền kiểm bản thử phát hiện lỗi. Tái hiện cục bộ trên mã web `5da4f50a` bằng nhà cung cấp giả; chưa có bằng chứng về sự cố trên web thật. Bản vá kiểm lượt gửi, thử lại và lượt sau; không xoá lịch sử. | #123 main `8f34ac13`, #124 release web `9d3c4b97`, #125 release thử `cce13365`: đều CI **23/23**; QC tích hợp **18/18**. Web chỉ áp gateway `05439801` lúc 21:20:27, worker/frontend `5da4f50a`, ca giả 0 audit/0 ticket. Bản thử B chỉ áp gateway `edf88fd0` lúc 21:30:39, worker/frontend `466ad5d4`; env/Mailpit không đổi, ready và SSE hỗ trợ 200, 0 audit/0 ticket. Không suy ra định tuyến đã sửa; canary A3 vẫn dừng. |
| D2a vòng 1: kết quả Jev về đúng hạn có thể bị bỏ sau khi đợi nhúng. | QC ghi **34/140** ca nhúng quá 800 ms, gồm **24** ca Jev đã về đúng hạn. [#86](https://github.com/kagamikuro1024/EduPilot-v2/pull/86) giữ kết quả Jev về đúng hạn dù nhúng lâu, không đổi hạn 800 ms. | Đã merge `2f8f7b5e` và áp `5da4f50a`. Không tính lại vòng 1. |
| L47: nhúng câu hỏi chậm, chủ yếu ở thời gian chờ nhà cung cấp trả byte đầu. | Thử gửi yêu cầu dự phòng trên 40 cặp: p95 **1.747 → 1.328 ms**, giảm **24%**, dưới ngưỡng **30%** đã chốt; gửi thêm **10/40** lượt. | Đóng thử nghiệm, không sửa mã. Giữ nợ độ trễ; xem lại khi có tỷ lệ câu lặp ở lớp thật hoặc khi đổi nhà cung cấp nhúng. |
| L49: hai câu ngoài phạm vi trên `5da4f50a` bị từ chối đúng nhưng hiện sai lý do. | D2a-3 (#101) sửa cách chọn lời từ chối. | Đã merge, chưa áp; chờ chạy lại trên web sau áp. |
| L51: tải lại đúng lúc gia hạn phiên có thể phải đăng nhập lại. | Trên bản thử `2c76af9c`, WebKit **7/13** phải đăng nhập lại; Chromium **0/15**. Còn một nhóm lượt không thấy yêu cầu gia hạn mà vẫn đứng ở đăng nhập, chưa rõ nguyên nhân. | PO và Tech Lead đã chọn PA1: không gửi yêu cầu gia hạn mới khi trang đang rời đi. Giữ Q9, không ân hạn token cũ; không khôi phục được phản hồi đã mất sau khi máy chủ ghi thành công. **Chưa triển khai**, làm sau L52. |
| L52: phản hồi muộn sau đăng xuất có thể ghi lại nháp của phiên cũ. | P-11-303 chỉ sửa fixture. P-11-312 tách quyền ghi/xoá khỏi vòng đời nháp; P-11-316 chốt thu hồi dự phòng khi chưa xác minh được chủ cookie, giữ Q9. | **Tech Lead chặn** `e7ca9d68`: còn ca không dọn nháp cũ khi đã đổi người, tab cũ ghi được và chưa tuần tự hoá được gia hạn khi thiếu Web Locks. Kết quả từ vòng nghiệm thu cách ly, không phải web thật. #127/#130/#132 chỉ giao đặc tả; mã chưa merge, chưa áp. |
| Chat: có ca trả đúng số nhưng không trả lời thẳng (L39), và có ca từ chối nhưng tự mở yêu cầu hỗ trợ (`p25`, lặp lại ở lượt 2 trên 5c). | Chạy lại L39 trên bản thử có D2a; A3-01 yêu cầu không tự mở yêu cầu ở ca lạc đề, giữ nút tự nhờ giảng viên. QC chạy lại ca lỗi và đối chứng. | Đã có AC; chưa đóng lỗi. |
| L42: một bài hỏi đáp vẫn bị chặn sau khi đã che ở bản 5c; PM xác nhận chặn nhầm. | P-11-213/218 sửa lời báo và giữ nháp ở PR-04. Thử lại cách phân loại sau D2a; giữ hai lượt kiểm, giữ ngưỡng, không cho lọt ca riêng tư từng bị chặn. | PR-04 đã merge, chưa áp. Chưa có kiểm lại lỗi phân loại; đổi lời báo không đóng lỗi. |
| Trang giới thiệu: một số câu thiếu phạm vi phép đo; màn tài khoản nói đã gửi thư khi chưa có xác nhận. [Bản soát](LANDING-CHU.md). | SRS PR-15 chốt lại chữ và số ngoài video; không đổi xác thực, không đổi video. | Tài liệu đã merge; chờ đối chiếu giao diện thật. |

Nguồn kết quả web và vòng 1: [báo cáo QC tổng hợp](qc/bao-cao-ai.md), đã vào `main` qua [#90](https://github.com/kagamikuro1024/EduPilot-v2/pull/90) và bổ sung hồi quy `5da4f50a` qua [#99](https://github.com/kagamikuro1024/EduPilot-v2/pull/99). PM xác nhận giờ áp web và cung cấp kết quả tổng hợp vòng 2. Bản báo cáo không lưu nội dung bộ kín.

Các đề xuất còn lại và lý do nằm trong [sổ quyết định](proposals.md). Khi có kết quả mới, ghi SHA đã kiểm, liên kết CI/ảnh và người duyệt theo [cổng merge](plan.md#6-điều-kiện-merge-mọi-pr). Chưa có kết luận G1–G8 toàn sprint hay ngày nghiệm thu.
