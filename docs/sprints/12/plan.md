# Sprint 12: Threads, trao đổi thật của lớp

BA soạn 2026-12-13, sửa 2026-12-14 (thêm đợt 0, khớp với 11.5). **APPROVED (PM 14/12/2026). Chưa code, chờ chủ dự án.**
Nguồn: `docs/specs/FEAT-thread-discussion/` (`US.md`, `SRS.md`, `SRS-DOT-0.md`, `QUESTIONS.md`).
Mã đối chiếu: đợt 0 theo `main` @ `4ea50e8a`; phần còn lại theo `2b3287e9`, `660c6e4c`. Soát lại `git diff <mã đối chiếu>..origin/main` trước mỗi đợt.

**Mục tiêu:** F4 đi trọn từ đăng câu hỏi, lớp trả lời nhau, tag người, hỏi tiếp `@AI`, tới khi giảng viên chọn câu hay nhất.

## 1. Điều kiện bắt đầu

| # | Điều kiện | Chặn |
| --- | --- | --- |
| K1 | Chủ dự án cho bắt đầu | cả sprint |
| K2 | PM duyệt SRS sau thẩm định: **xong** 14/12 | – |
| K3 | Thẩm định SRS: **xong**, 27 ý đã vào tài liệu (`TL-REVIEW.md`) | đợt 1 |
| K4 | Sửa B-1, B-2 đã lên `main` (cùng chạm `thread/edit.go`) | đợt 1 |
| K5 | Chốt số migration theo `main` lúc đó, ghi vào `PROGRESS.md` | đợt 1 |
| K6 | PM sửa tài liệu nền theo SRS 10.2 | đợt 1 |
| K7 | Jev chạy trên máy chủ thật có trần riêng (#43, đã vào `main`); cảnh báo 80 % và hết lượt (**đợt 0**); cổng riêng tư đạt số đo D1 | bật cổng riêng tư; bật tag trên máy chủ thật |
| K8 | A3 đã lên `main`; **đợt 0** đã lên máy chủ thật và đạt số đo | đợt 3 |
| K9 | D2a và #47 đã lên `main` (#43 đã có) | đợt 0, PR 0a |
| K10 | Sprint 11.5 PR-04 đã lên `main` | phần giao diện của đợt 1a trở đi |
| K11 | PM trả lời Q-TH-18…23: **xong** 14/12 | – |

Đợt 1 và 2 không chờ K7, K8. Đợt 0 không có màn mới nên **không chờ Sprint 11.5**; PR 0b, 0c có vài dòng chữ ở Chat, Tài liệu, Chấm bài: trùng lúc với PR-10, PR-13 của 11.5 thì PR sau gộp lại. Hết đợt 2 mà K8 chưa xong thì **đợt 3 thành sprint sau** (TLR-27).

## 2. Thứ tự

| Đợt | Story | Cỡ | Nội dung | Giao được gì |
| --- | --- | --- | --- | --- |
| **0a** | US-TH-08 (D2b) | M | nguyên nhân của `Cascade`, luật hết lượt, cảnh báo ADMIN, câu AI đầu qua cổng phạm vi, không sáng tác (L33) | Jev hết lượt thì lớp vẫn đăng được; AI không trả lời câu lạc đề |
| **0b** | US-TH-09 (C) | L | bộ đếm, ba nhóm, câu báo hết lượt | trần cứng, giảng viên vẫn dùng được |
| **0c** | US-TH-09 (C), AC4, AC9, AC10 | M | hoãn việc nền ở bốn hàng | hết lượt không làm hỏng việc chấm, nạp tài liệu |
| 1a | US-TH-01a | L | migration cho **cả** sprint, thứ tự khoá (TLR-1), đọc theo nhánh; sửa B-3, B-4 | đọc được theo nhánh, dữ liệu cũ nguyên vẹn |
| 1b | US-TH-01b, US-TH-02 | L + M | trả lời, khoá giờ thi, `503` khi không kiểm được riêng tư (TLR-4), thông báo một lần | lớp trả lời nhau được |
| 2a | US-TH-03 | M | câu hay nhất, tách lõi `Decide` | câu đúng nổi lên |
| 2b | US-TH-04 | L | tag người, hàm đọc nội dung, ô nhập có tag | gọi đúng người |
| 3 | US-TH-05, US-TH-06 | L + M | hàng riêng `ep:thread_ai` (TLR-14), `@AI` và duyệt nhiều câu AI, **cùng một lượt lên** | hỏi tiếp tại chỗ |
| Suốt sprint | US-TH-07 | M | dữ liệu mẫu và E2E theo từng đợt; bộ đo ở đợt 3 | bằng chứng |

```
0a ─┐
0b → 0c ─┴→ 05 + 06 (đợt 3)
01a → 01b → 02 → 03 (độc lập với 04)
                 04 → 05 + 06 → đo → bật @AI
```

- **Đợt 0 làm đầu tiên** và không cắt. 0a và 0b song song được, chung tệp `llm/decide.go`, `thread/decision.go`: 0a trước nếu chỉ một dev. 0b lên máy chủ thật với trần bằng 0 (tắt); chỉ đặt 1.500 sau khi 0c đã lên, vì thiếu 0c thì việc nền hết lượt sẽ thành lỗi.
- Một migration duy nhất ở đợt 1, để máy chủ thật chỉ đổi lược đồ một lần. Cột chưa dùng thì để rỗng.
- Đọc câu hỏi đổi hợp đồng, nên giao diện và API của đợt 1a phải cùng một lượt lên. Trang đang mở từ bản cũ phải tải lại.
- Thiếu thời gian thì cắt từ dưới lên: 05 cùng 06, rồi 04.

## 3. Cổng nghiệm thu

Một script `scripts/gate-s12.sh`, cùng dạng `gate-p4.sh`, chạy trên VPS qua `ep-vps-test`.

| # | Kiểm | Đạt khi |
| --- | --- | --- |
| G1 | `go vet`, `golangci-lint`, `sqlc diff`, test Go `-race` | sạch, không SKIP ở test bắt buộc |
| G2, đợt 0 | test ở `SRS-DOT-0.md` mục 4 | xanh, và còn xanh ở các đợt sau |
| G2, đợt 1 | `TestReply*` (gồm `TestReplyBranchGuard`, `TestReplyNotify`, `TestReplyCountRecount`), `TestThreadLockOrder`, `TestThreadPagingNoGap`, `TestPostCheckUnavailable`, `TestOneEventOneNotification`, `TestNotifyFailureKeepsPost`, `TestThreadDiscussionRBAC` | xanh, và còn xanh ở các đợt sau |
| G2, đợt 2 | thêm `TestBestAnswer*`, `TestMention*` (gồm `TestMentionPersonalRule`), `TestForumBodyReadersRender` | xanh |
| G2, đợt 3 | thêm `TestAskAI*`, `TestManyAI*` | xanh |
| G3 | `internal/contract` | khớp `openapi.yaml` |
| G4 | Migration `up` → `down` → `up` trên bản sao dữ liệu thật, có câu hỏi mang lý do `QUOTA` và `OUT_OF_SCOPE` (TLR-15) | xong, có ghi thời gian khoá bảng |
| G5 | `threads.spec.ts`, `threads-moderation.spec.ts`, `threads-crisis.spec.ts`, `threads-discussion.spec.ts` ở 1440 px và 375 px | xanh |
| G6 | `pnpm lint`, `pnpm build`, `ui-antipatterns.sh`, `frame.spec.ts` | sạch |
| G7 | k6 đọc câu hỏi 200 bài, 40 nhánh | p95 ≤ 300 ms |
| G8 | Quét bằng họ tên sinh viên, MSSV, email mẫu: các bảng `forum_*`, log, yêu cầu ra nhà cung cấp (TLR-17, TLR-26) | 0 lần lộ |
| G0 | Đợt 0: thử trần thấp trên máy chủ thật (`SRS-DOT-0.md` mục 5); bộ câu phạm vi kiểu Threads | sinh viên dừng, giảng viên vẫn hỏi được, việc hoãn chạy xong sau 00:00; chặn oan ≤ 5 % |
| G9 | Bộ đo `@AI` (chỉ đợt 3) | đủ ngưỡng US-TH-07 AC5; báo cả câu trượt |

## 4. Lên máy chủ thật

Đợt 0 lên riêng, theo `SRS-DOT-0.md` mục 5. Từ đợt 1:

| Bước | Việc |
| --- | --- |
| 1 | Sao lưu cơ sở dữ liệu |
| 2 | Áp migration, rồi **worker trước**, gateway và giao diện sau, trong cùng một lượt. Gateway lên trước thì worker cũ gặp loại việc lạ và bỏ tin (TLR-13) |
| 3 | `THREAD_ASK_AI_ENABLED=false`; thử trả lời, câu hay nhất trên lớp demo |
| 4 | Bật tag cùng lúc với cổng riêng tư `THREADS_PRECHECK` (US-TH-04 AC12) |
| 5 | G9 đạt và PM đồng ý thì bật `@AI` |
| Lùi | Riêng `@AI`: tắt công tắc. Lùi cả bản: đợi `ep:thread_ai` cạn, lùi ảnh, giữ migration (SRS 5.14) |

## 5. Ca QC cần có

QC viết TC từ `US.md` và `SRS.md`, không đọc mã. Bảng này chỉ nêu nhóm và mức tối thiểu.

| Nhóm | Ca bắt buộc | Đợt |
| --- | --- | --- |
| Hết lượt Jev | bảy dòng của `SRS-DOT-0.md` 2.3 × đăng, sửa, bình luận; `429` lẻ và `429` kéo dài; hồi phục; hai mức cảnh báo, không trùng trong ngày | 0 |
| Phạm vi câu AI đầu | lạc đề, đúng bài không dấu, câu nhét từ khoá môn; cổng tắt thì như cũ | 0 |
| Sáng tác trên Threads (L33) | thơ, truyện, đóng vai về chủ đề của môn; câu học tập gần giống; câu ghép; so kết quả với chat | 0 |
| Trần hệ thống | ba nhóm ở sát mốc; song song; thử lại tính lượt; khủng hoảng khi hết lượt; Redis hỏng; sang ngày; tắt bằng 0 | 0 |
| Hoãn việc nền | nạp PDF, chấm bài, sinh câu hỏi, rút lưu ý lúc hết lượt; worker chết giữa chừng; hôm sau vẫn hết | 0 |
| Nhánh | trả lời bình luận; trả lời câu trong nhánh; trả lời câu AI; nhánh 8 trả lời; 200 bình luận; có người đăng thêm khi đang xem tiếp | 1 |
| Bài cha mất | xoá, ẩn, loại × còn trả lời, hết trả lời; bài đích mất khi đang gõ | 1 |
| Giờ thi | đăng câu hỏi, bình luận, trả lời, sửa câu hỏi, sửa bình luận; thi ở lớp khác; khủng hoảng khi đang thi | 1 |
| Tường lửa | MSSV, email, họ tên, câu riêng tư, khủng hoảng ở trả lời và ở lần sửa | 1 |
| Cổng lỗi | không kiểm được riêng tư: `503`, giữ chữ, **không** báo là câu hỏi riêng tư. Đủ bảy tình huống thì kiểm ở đợt 0 | 1 |
| Đồng thời | từng cặp: sửa câu hỏi, xoá bài, ẩn bài, loại câu AI, chọn câu; không lỗi 500 (TLR-1); ẩn rồi xoá thì số bình luận đúng (TLR-6) | 1 |
| Thông báo | một người ba vai trong một bài; tự trả lời mình; gửi lại; hai yêu cầu song song; người đã rời lớp; mở tới bài đang gập, bài đã mất, bài sau vị trí 100; đọc tiếp nhánh có đầu đã xoá (TLR-7) | 1 |
| Mạng xấu | mất mạng khi đăng; hai nháp; tải lại trang; gửi lại không nhân đôi | 1 |
| Dữ liệu cũ | câu hỏi có từ trước sprint: thứ tự, câu AI, tri thức không đổi | 1 |
| Câu hay nhất | chọn bài của người, câu AI chờ, câu AI đã xác nhận; đổi; bỏ; hai Staff cùng lúc; xoá, ẩn, loại câu đang chọn; sửa bị khoá; lỗi giữa giao dịch | 2 |
| Tag | tìm không dấu, trùng tên, dưới 2 ký tự; 5 và 6 người; mã bịa, lớp khác; tên gõ tay; tag kèm hỏi điểm, và câu học tập dễ bị chặn nhầm như «quan điểm của @bạn» (TLR-3); tự gõ `@{1}` trong đoạn mã (TLR-9); sửa thêm, bớt, đổi chỗ hai tag (TLR-8); đổi tên; rời lớp; hơn 30 lần mỗi phút | 2 |
| Tag, hiển thị | dấu `@{1}` không lộ ở danh sách, câu hỏi tương tự, hàng chờ, ô sửa, tri thức, báo cáo lớp (TLR-10) | 2 |
| `@AI` | trả lời đúng nhánh; nối tiếp; hai người cùng tag; tag hai lần; câu hỏi mới có `@AI`; sửa thêm `@AI`; xoá trước, trong, sau khi AI chạy; sửa lúc AI đang sinh (TLR-18); tag khi giảng viên đang tải PDF lớn (TLR-14) | 3 |
| `@AI` không trả lời | hết 5 lượt; hết 10 câu; lạc đề; nhà cung cấp lỗi; AI trả lời rỗng (không hoàn lượt, TLR-21); hết trần; Redis lỗi; kẹt quá 10 phút (TLR-13); `Thử lại`, bấm đúp; tag rồi xoá liên tục không lách được trần (TLR-2) | 3 |
| Liêm chính | câu khái niệm trả lời đủ; xin lời giải chỉ gợi ý; cổng không chắc thì gợi ý | 3 |
| Chèn lệnh | lệnh nằm ở bài của **người khác**, ở câu hỏi gốc, ở tài liệu | 3 |
| Nhiều câu AI | xác nhận câu cũ khi có câu mới đang chờ; loại một câu; sửa câu hỏi; sửa bài đã tag sau khi câu AI được xác nhận (TLR-18); câu hỏi tương tự (TLR-11); số chờ ở chuông và «Hôm nay» | 3 |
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
| D2a trễ hoặc không đạt | làm 0b, 0c và đợt 1 trước; 0a chờ; đợt 3 thành sprint sau; `@AI` tắt mặc định |
| Việc nền dùng hết lượt buổi sáng (nạp nhiều PDF một lúc) làm sinh viên hết lượt | theo dõi bộ đếm tuần đầu; nếu xảy ra thì thêm trần riêng cho việc nền |
| Trần hệ thống chặn nhầm khi Redis chậm | hạn 2 giây; lỗi thì báo lỗi tạm thời, không báo hết lượt |
| Bộ câu đo do agent gán nhãn, chưa có người soát | ghi đúng như vậy ở báo cáo và đồ án |

## 7. Chưa kiểm

Đặc tả dựa trên đọc mã `origin/main` @ `2b3287e9` và PR #34; thẩm định đọc @ `660c6e4c`. DDL rút gọn đã qua `sqlc compile`, **chưa** chạy trên Postgres. Chưa đo hiệu năng. Ước lượng cỡ story là của BA, dev chưa xác nhận.
