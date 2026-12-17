# Sprint 12: Threads, trao đổi thật của lớp

BA soạn 2026-12-13, sửa 2026-12-14 (thêm đợt 0, khớp với 11.5). **APPROVED (PM 14/12/2026). Chủ dự án cho bắt đầu code lúc 20:14 ngày 14/12/2026 (UTC+7).** Ngày 17/12, PO và TL chốt [S23](proposals.md#s23--thứ-tự-phát-triển-và-áp-sprint-12): một PR, áp đợt 0 riêng.
Nguồn: `docs/specs/FEAT-thread-discussion/` (`US.md`, `SRS.md`, `SRS-DOT-0.md`, `QUESTIONS.md`).
Mã đối chiếu: đợt 0 theo `main` @ `4ea50e8a`, riêng S06 theo D2a `378ea6df`; phần còn lại theo `2b3287e9`, `660c6e4c`. Soát lại `git diff <mã đối chiếu>..origin/main` trước mỗi đợt.

Review 14/12: đã cập nhật S01–S16, gồm vòng hai của S11/S14/S16. S06 dựa trên D2a đã merge; xem [sổ quyết định](proposals.md). K9 đạt.

**Mục tiêu:** F4 đi trọn từ đăng câu hỏi, lớp trả lời nhau, tag người, hỏi tiếp `@AI`, tới khi giảng viên chọn câu hay nhất.

## 1. Điều kiện bắt đầu

| # | Điều kiện | Chặn |
| --- | --- | --- |
| K1 | **Xong:** chủ dự án cho bắt đầu code lúc 20:14 ngày 14/12/2026 (UTC+7) | – |
| K2 | PM duyệt SRS sau thẩm định: **xong** 14/12 | – |
| K3 | Thẩm định SRS: **xong**, 27 ý đã vào tài liệu (`TL-REVIEW.md`) | đợt 1 |
| K4 | B-1 và B-2 đã lên `main` qua #35 (`104a1116`): `EditThread` kiểm khoá giờ thi và form sửa gửi cả `tags`, `week_no`. | đợt 1 |
| K5 | **Xong:** sau bàn giao 0a, xác minh `main` tại #137 (`6e78e40d`) có migration cuối `00032`. Chốt `00033` cho cả Sprint 12 ở đợt 1a; phase PR dùng số chưa dùng trên `main`, không sớm hơn `00034`. Đã ghi vào [PROGRESS](../../PROGRESS.md#cập-nhật-14122026). | – |
| K6 | **Xong:** PO đã đối chiếu SRS §10.2; #121 (`8ec8c6f8`) và #122 (`bb411fe4`) đã vào `main` ngày 14/12. | – |
| K7 | Jev chạy trên máy chủ thật có trần riêng (#43, đã vào `main`); cảnh báo 80 % và hết lượt (**đợt 0**); cổng riêng tư đạt số đo D1 | bật cổng riêng tư; bật tag trên máy chủ thật |
| K8 | A3 đã lên `main`; **đợt 0** đã lên máy chủ thật và đạt số đo | áp đợt 3 trên máy chủ thật, không chặn viết mã hay kiểm thử cách ly |
| K9 | **Xong:** D2a #70 (`378ea6df`), #47 (`ffd2b16b`) và Jev #43 (`4ea50e8a`, migration `00032`) đều đã vào `main`. Đây là nền cho 0a, không thay điều kiện bật D2a trên web. | – |
| K10 | Sprint 11.5 PR-04 đã lên `main` | phần giao diện của đợt 1a trở đi |
| K11 | PM trả lời Q-TH-18…23: **xong** 14/12 | – |

**S23 thay quy định phải xong K8 mới bắt đầu viết đợt 3.** Dev làm đủ các đợt trong một PR, viết unit/integration test theo TDD trong repo và kiểm thử cách ly. Khi dev bàn giao toàn bộ, QC kiểm tay theo AC, trả lỗi cho dev; TL rà toàn bộ diff trước merge. Không dùng kết quả cách ly thay số đo trên máy chủ thật.

## 2. Thứ tự

| Đợt | Story | Cỡ | Nội dung | Giao được gì |
| --- | --- | --- | --- | --- |
| **0a** | US-TH-08 (D2b) | M | nguyên nhân của `Cascade`, hạn lượt Jev và `begin`/`finish` Redis (S03/S21), cảnh báo ADMIN, câu AI đầu qua cổng phạm vi, không sáng tác (L33). K1 và K9 đã xong; áp S06 ở SRS đợt 0 §2.5. | Jev hết lượt xác nhận thì lớp vẫn đăng được; AI không trả lời câu lạc đề |
| **0b** | US-TH-09 (C) | L | đếm từng lần thực gửi, giữ nhóm của người đăng ở Threads (S01–S02), câu báo hết lượt | trần cứng, giảng viên vẫn dùng được |
| **0c** | US-TH-09 (C), AC4, AC9, AC10 | M | hoãn việc ở bốn hàng; hoàn attempt chấm bài; job và outbox dời cùng giao dịch (S04) | hết lượt không làm hỏng việc chấm, nạp tài liệu |
| 1a | US-TH-01a | L | migration cho **cả** sprint, thứ tự khoá (TLR-1), đọc theo nhánh; sửa B-3, B-4 | đọc được theo nhánh, dữ liệu cũ nguyên vẹn |
| 1b | US-TH-01b, US-TH-02 | L + M | trả lời, khoá giờ thi, `503` khi không kiểm được riêng tư (TLR-4), thông báo một lần | lớp trả lời nhau được |
| 2a | US-TH-03 | M | câu hay nhất, tách lõi `Decide` | câu đúng nổi lên |
| 2b | US-TH-04 | L | tag người, hàm đọc nội dung, ô nhập có tag | gọi đúng người |
| 3 | US-TH-05, US-TH-06 | L + M | hàng riêng `ep:thread_ai` (TLR-14), `@AI` và duyệt nhiều câu AI, **cùng một lượt lên** | hỏi tiếp tại chỗ |
| Suốt sprint | US-TH-07 | M | dữ liệu mẫu theo từng đợt, bộ đo ở đợt 3; QC kiểm tay khi dev bàn giao toàn bộ | bằng chứng |

```
0a ─┐
0b → 0c ─┴→ 05 + 06 (đợt 3)
01a → 01b → 02 → 03 (độc lập với 04)
                 04 → 05 + 06 → đo → bật @AI
```

- **Làm 0a → 0b → 0c trước.** Giữ một commit đánh dấu đủ cả ba phần, chưa có migration `00033`. Giữ SHA này trong lịch sử để kiểm CI và áp đợt 0 riêng. Không phải chờ áp đợt 0 mới viết tiếp.
- Đợt 1a viết **một migration `00033` cho cả Sprint 12**, để máy chủ thật chỉ đổi lược đồ một lần. Cột chưa dùng thì để rỗng. Chốt số không thay điều kiện áp migration.
- Đọc câu hỏi đổi hợp đồng, nên giao diện và API của đợt 1a phải cùng một lượt lên. Trang đang mở từ bản cũ phải tải lại.
- Giữ đủ phạm vi Sprint 11.5 và Sprint 12. Chậm thì đổi thứ tự việc không phụ thuộc, không bỏ story hay cổng.

## 3. Cổng nghiệm thu

Trước khi áp đợt 0, CI phải đạt trên chính SHA đã chốt ở §2. Kết quả CI của bản cuối PR không thay lượt này. QC kiểm tay khi dev bàn giao toàn bộ; không thêm runner riêng.

| # | Kiểm | Đạt khi |
| --- | --- | --- |
| G1 | `go vet`, `golangci-lint`, `sqlc diff`, test Go `-race` | sạch, không SKIP ở test bắt buộc |
| G2, đợt 0 | test ở `SRS-DOT-0.md` mục 4 | xanh, và còn xanh ở các đợt sau |
| G2, đợt 1 | `TestReply*` (gồm `TestReplyBranchGuard`, `TestReplyNotify`, `TestReplyCountRecount`), `TestThreadLockOrder`, `TestThreadPagingNoGap`, `TestPostCheckUnavailable`, `TestOneEventOneNotification`, `TestNotifyFailureKeepsPost`, `TestThreadDiscussionRBAC` | xanh, và còn xanh ở các đợt sau |
| G2, đợt 2 | thêm `TestBestAnswer*`, `TestMention*` (gồm `TestMentionPersonalRule`), `TestForumBodyReadersRender` | xanh |
| G2, đợt 3 | thêm `TestAskAI*`, `TestManyAI*` | xanh |
| G3 | `internal/contract` | khớp `openapi.yaml` |
| G4 | `Up` trên bản sao lược đồ cũ, thêm hai lý do `QUOTA` và `OUT_OF_SCOPE`, `Down` kiểm ánh xạ, `Up` lại; ca riêng kiểm `Down` từ chối khi có dữ liệu tính năng mới (S07) | dữ liệu còn nguyên ở ca từ chối; ca lùi thành công ánh xạ đúng và ghi thời gian khoá |
| G5 | QC kiểm tay bằng trình duyệt omp ở cả 1440 và 375 px: F4, mọi nhánh lỗi US-TH-07 AC2–3, duyệt nhiều câu AI, hết trần đợt 0. Giữ `threads.spec.ts`, `threads-moderation.spec.ts`, `threads-crisis.spec.ts` trong CI hiện có. | Đủ từng ca ở cả hai cỡ và hồi quy cũ xanh. Không viết hay chạy E2E mới; unit/integration test cùng PR (S27). |
| G6 | `pnpm lint`, `pnpm build`, `ui-antipatterns.sh`, `frame.spec.ts` | sạch |
| G7 | k6 đọc câu hỏi 200 bài, 40 nhánh | p95 ≤ 300 ms |
| G8 | Quét bằng họ tên sinh viên, MSSV, email mẫu: các bảng `forum_*`, log, yêu cầu ra nhà cung cấp (TLR-17, TLR-26) | 0 lần lộ |
| G0 | Đợt 0: thử trần thấp trên máy chủ thật (`SRS-DOT-0.md` mục 5); bộ câu phạm vi kiểu Threads | sinh viên dừng, giảng viên vẫn hỏi được, việc hoãn chạy xong sau 00:00; chặn oan ≤ 5 % |
| G9 | Bộ đo `@AI` (chỉ đợt 3) | đủ ngưỡng US-TH-07 AC5; báo cả câu trượt |

## 4. Lên máy chủ thật

Chỉ áp riêng SHA đủ 0a/0b/0c đã qua CI, theo `SRS-DOT-0.md` mục 5. Trần ban đầu bằng 0; chỉ bật lúc 00:00 giờ Việt Nam khi cả gateway và worker có 0c (S05). Đo G0 trên đợt 0. **Trước khi áp phần phụ thuộc, phải đạt các cổng tương ứng K7, K8 và G0.** Nếu gói chứa phần chưa đủ điều kiện, chưa áp gói đó, kể cả khi `@AI` đang tắt. Từ đợt 1:

| Bước | Việc |
| --- | --- |
| 1 | Sao lưu cơ sở dữ liệu |
| 2 | Áp migration, rồi **worker trước**, gateway và giao diện sau, trong cùng một lượt. Gateway lên trước thì worker cũ gặp loại việc lạ và bỏ tin (TLR-13) |
| 3 | `THREAD_ASK_AI_ENABLED=false`; thử trả lời, câu hay nhất trên lớp demo |
| 4 | Bật tag cùng lúc với cổng riêng tư `THREADS_PRECHECK` (US-TH-04 AC12) |
| 5 | G9 đạt và PM đồng ý thì bật `@AI` |
| Lùi | Tắt nhận `@AI` và thử lại; chuyển mọi nguồn `thread.answer` mới về `ep:ingest`. Sau khi nguồn phát việc mới đã ngừng vào `ep:thread_ai`, xử lý nốt outbox dành cho hàng đó, tin chờ và việc đang chạy. Chỉ sau lần kiểm rỗng cuối mới hạ worker; giữ migration (S16, SRS §5.14). |

Khi chạy bản cũ trên `00033`, không xác nhận câu AI và không sửa bài cho đến khi trở lại bản tương thích. Đây là hạn chế vận hành, không đổi quyền (SRS §5.14).

## 5. Ca QC cần có

QC viết TC từ `US.md` và `SRS.md`, không đọc mã. Bảng này chỉ nêu nhóm và mức tối thiểu.

| Nhóm | Ca bắt buộc | Đợt |
| --- | --- | --- |
| Hết lượt Jev | Giữ bảy dòng §2.3 × đăng, sửa, bình luận; `429` phút 0, 10, 59, 61, im lặng, `5xx`, hồi phục và hai mức cảnh báo không trùng ngày. S21: gateway/worker dùng chung trạng thái, thành công mất `finish`, tải chồng, finish muộn/trùng, mất ACK `begin`, trần nguyên tử. Đếm lượt Redis giữ riêng với HTTP thực gửi; kiểm `CheckPublish` vẫn theo S19. | 0a |
| Phạm vi câu AI đầu | lạc đề, đúng bài không dấu, câu nhét từ khoá môn; không kết quả; hai biên cosine 0,36/0,52 và biên `pham_vi` 0,25; tắt/lỗi giữ đường cũ trừ luật sáng tác; đếm riêng lúc đăng và worker có/không có vectơ (S06) | 0a |
| Sáng tác trên Threads (L33) | thơ, truyện, đóng vai về chủ đề của môn; câu học tập gần giống; câu ghép; so kết quả với chat | 0 |
| Trần hệ thống | ba nhóm, song song, thử lại, 1 lượt/2 lô, probe decision khi đã đầy; SV/GV dùng cùng worker; Redis hỏng, khủng hoảng, sang ngày, tắt bằng 0 (S01–S02) | 0b |
| Hoãn việc nền | cả bốn hàng; worker chết giữa hai cập nhật, giao lại; ngày thứ tư; bật trần lúc 00:00 khi cả gateway và worker có 0c (S04–S05) | 0c |
| Nhánh | nhánh 8 trả lời; 200 bình luận; đăng mới khi đang đọc; `focus` con 8/12, đầu nhánh ở trang 2, đổi quyền giữa trang (S15) | 1 |
| Bài cha mất | xoá, ẩn, loại × còn trả lời, hết trả lời; kiểm phép chiếu ở chi tiết, `focus`, câu hay nhất và tải tiếp với Staff, tác giả và người khác (S08) | 1 |
| Giờ thi | đăng câu hỏi, bình luận, trả lời, sửa câu hỏi, sửa bình luận; thi ở lớp khác; khủng hoảng khi đang thi | 1 |
| Tường lửa | MSSV, email, họ tên, câu riêng tư, khủng hoảng ở trả lời và ở lần sửa | 1 |
| Cổng lỗi | không kiểm được riêng tư: `503`, giữ chữ, **không** báo là câu hỏi riêng tư. Đủ bảy tình huống thì kiểm ở đợt 0 | 1 |
| Đồng thời | từng cặp: sửa câu hỏi, xoá bài, ẩn bài, loại câu AI, chọn câu; không lỗi 500 (TLR-1); ẩn rồi xoá thì số bình luận đúng (TLR-6) | 1 |
| Thông báo | một người ba vai; tự trả lời; gửi lại, gửi song song; người rời lớp; mở bài đang gập, đã mất hoặc sau vị trí 100; đọc tiếp nhánh có đầu đã xoá. Bài cũ đã báo chủ: sửa tag chủ và người mới, chỉ báo người mới (S13). | 1 |
| Mạng xấu | mất mạng khi đăng; hai nháp; tải lại trang; gửi lại không nhân đôi | 1 |
| Dữ liệu cũ | câu hỏi có từ trước sprint: thứ tự, câu AI, tri thức không đổi | 1 |
| Câu hay nhất | chọn bài của người, câu AI chờ, câu AI đã xác nhận; đổi; bỏ; hai Staff cùng lúc; xoá, ẩn, loại câu đang chọn; sửa bị khoá; lỗi giữa giao dịch | 2 |
| Tag | tìm không dấu, trùng tên, dưới 2 ký tự; 5 và 6 người; mã bịa, lớp khác; tên gõ tay; tag kèm hỏi điểm, và câu học tập dễ bị chặn nhầm như «quan điểm của @bạn» (TLR-3); tự gõ `@{1}` trong đoạn mã (TLR-9); sửa thêm, bớt, đổi chỗ hai tag (TLR-8); đổi tên; rời lớp; hơn 30 lần mỗi phút | 2 |
| Tag, hiển thị | Vòng đăng → đọc → sửa với dấu thoát, dấu gõ tay trùng slot và tag thật; tải nháp; bảo toàn bài cũ không tag và kiểm 8.000/8.001 ký tự trước thoát (TLR-10, S14) | 2–3 |
| `@AI` | trả lời đúng nhánh; nối tiếp; hai người cùng tag; tag hai lần; câu hỏi mới có `@AI`; sửa thêm `@AI`; xoá trước, trong, sau khi AI chạy; sửa lúc AI đang sinh (TLR-18); tag khi giảng viên đang tải PDF lớn (TLR-14) | 3 |
| `@AI` không trả lời | Hết 5 lượt hoặc 10 câu; lạc đề; lỗi, rỗng, hết trần, Redis lỗi. So xoá A trước/sau hết hạn với 9 câu đã xong, kiểm trần và lượt người khi giao lại A. Worker hoàn khi việc thất lạc, không ai thử lại. Kiểm bấm đúp, API và nút khi tắt công tắc (S11, S16). | 3 |
| Lùi worker | Đăng câu hỏi sau lần kiểm hàng rỗng cuối: `thread.answer` mới đến `ep:ingest`. Worker mới hoàn tất cả việc đã nhận trong outbox, tin chờ và việc đang chạy trước khi hạ (S16). | 3 |
| Liêm chính | câu khái niệm trả lời đủ; xin lời giải chỉ gợi ý; cổng không chắc thì gợi ý | 3 |
| Chèn lệnh | lệnh nằm ở bài của **người khác**, ở câu hỏi gốc, ở tài liệu | 3 |
| Nhiều câu AI | giữ ca TLR-11, TLR-18; ẩn/tự ẩn khi đang sinh, không ghi/không báo; chọn câu hay nhất trong lúc sinh không sinh lại, sửa đầu vào thì tối đa hai lần sinh; ẩn, bỏ ẩn, xoá bài người tag chỉ đổi đúng mục tri thức; số chờ ở chuông và «Hôm nay» (S09, S10, S12) | 3 |
| Quyền | mọi đường mới × STUDENT, TA, TEACHER, ADMIN, ngoài lớp, `PENDING`, `REMOVED` | mỗi đợt |
| Giao diện | 1440 px, 375 px; bàn phím; bàn phím ảo không che gợi ý; không câu giải thích, không từ kỹ thuật | mỗi đợt |

**Bộ câu riêng cho luật tag (TLR-3).** PM giao QC soạn khi vào đợt 2b: câu phải chặn và câu học tập phải qua, QC không xem 23 câu của BA. Lý do: BA chỉnh luật theo chính 23 câu đó nên kết quả 23/23 không phải tỷ lệ đúng thật.

## 6. Rủi ro

| Rủi ro | Cách giảm |
| --- | --- |
| Đổi dạng phản hồi đọc câu hỏi làm hỏng màn đang chạy | API và giao diện cùng lượt; `threads.spec.ts` cũ phải xanh |
| Sót một nơi đọc `body`, lộ dấu `@{1}` | test kiến trúc `TestForumBodyReadersRender` |
| Hai đường ghi khoá ngược chiều, người dùng nhận lỗi 500 | một thứ tự khoá cho mọi đường ghi, làm ngay ở đợt 1a (TLR-1) |
| Tag mở lối hỏi chuyện riêng của người khác | luật riêng cho tag, cộng cổng riêng tư bật cùng lúc |
| Lúc Jev hết lượt, bài riêng tư nói vòng có thể lên công khai: khi đó chỉ còn luật, mà luật để lọt 15/15 bài loại này (L12) | trần riêng đủ rộng theo số đo D1; cảnh báo ADMIN ở 80 % và khi hết (đợt 0); Staff ẩn bài như hiện nay |
| Chưa đạt K8 | Tiếp tục phát triển và kiểm thử cách ly; chưa áp đợt 3. Giữ `@AI` tắt mặc định; chỉ bật khi G9 đạt và PM đồng ý. |
| Việc nền dùng hết lượt buổi sáng (nạp nhiều PDF một lúc) làm sinh viên hết lượt | theo dõi bộ đếm tuần đầu; nếu xảy ra thì thêm trần riêng cho việc nền |
| Trần hệ thống chặn nhầm khi Redis chậm | hạn 2 giây; lỗi thì báo lỗi tạm thời, không báo hết lượt |
| Bộ câu đo do agent gán nhãn, chưa có người soát | ghi đúng như vậy ở báo cáo và đồ án |

## 7. Chưa kiểm

Đặc tả dựa trên đọc mã `origin/main` @ `2b3287e9` và PR #34; thẩm định đọc @ `660c6e4c`. DDL rút gọn đã qua `sqlc compile`, **chưa** chạy trên Postgres. Chưa đo hiệu năng. Ước lượng cỡ story là của BA, dev chưa xác nhận.
