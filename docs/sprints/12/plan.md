# Sprint 12: Threads, trao đổi thật của lớp (BẢN NHÁP)

BA soạn 2026-12-13, chờ PM duyệt. **Chưa code tới khi chủ dự án cho bắt đầu.**
Nguồn: `docs/specs/FEAT-thread-discussion/` (`US.md`, `SRS.md`, `QUESTIONS.md`).

**Mục tiêu:** F4 đi trọn từ đăng câu hỏi, lớp trả lời nhau, tag người, hỏi tiếp `@AI`, tới khi giảng viên chọn câu hay nhất.

## 1. Điều kiện bắt đầu

| # | Điều kiện | Chặn |
| --- | --- | --- |
| K1 | Chủ dự án cho bắt đầu | cả sprint |
| K2 | PM duyệt SRS sau thẩm định | cả sprint |
| K3 | Thẩm định đọc xong SRS mục 5, 6 | đợt 1 |
| K4 | Sửa B-1, B-2 đã lên `main` (cùng chạm `thread/edit.go`) | đợt 1 |
| K5 | Chốt số migration theo `main` lúc đó, ghi vào `PROGRESS.md` | đợt 1 |
| K6 | PM sửa tài liệu nền theo SRS 10.2 | đợt 1 |
| K7 | Jev chạy trên máy chủ thật, có trần riêng (việc 8b, C) và cảnh báo 80 %, hết lượt (D2); cổng riêng tư đạt số đo D1 | bật cổng riêng tư; bật tag trên máy chủ thật |
| K8 | A2, A3, trần hệ thống (C), cổng D2 đã lên `main` và đạt số đo | đợt 3 |

Đợt 1 và 2 không chờ K7, K8. Trễ K8 thì đợt 3 lùi, hai đợt đầu vẫn giao được.

## 2. Thứ tự

| Đợt | Story | Cỡ | Nội dung | Giao được gì |
| --- | --- | --- | --- | --- |
| 1 | US-TH-01, US-TH-02 | L + S | migration cho **cả** sprint, đọc theo nhánh, trả lời, khoá giờ thi, thông báo một lần; sửa B-3, B-4 | lớp trả lời nhau được |
| 2a | US-TH-03 | M | câu hay nhất, tách lõi `Decide` | câu đúng nổi lên |
| 2b | US-TH-04 | L | tag người, hàm đọc nội dung, ô nhập có tag | gọi đúng người |
| 3 | US-TH-05, US-TH-06 | L + M | `@AI` và duyệt nhiều câu AI, **cùng một lượt lên** | hỏi tiếp tại chỗ |
| Suốt sprint | US-TH-07 | M | dữ liệu mẫu và E2E theo từng đợt; bộ đo ở đợt 3 | bằng chứng |

```
01 → 02 → 03 (độc lập với 04)
          04 → 05 + 06 → đo → bật @AI
```

- Một migration duy nhất ở đợt 1, để máy chủ thật chỉ đổi lược đồ một lần. Cột chưa dùng thì để rỗng.
- Đọc câu hỏi đổi hợp đồng, nên giao diện và API của đợt 1 phải cùng một lượt lên. Trang đang mở từ bản cũ phải tải lại.
- Thiếu thời gian thì cắt từ dưới lên: 05 cùng 06, rồi 04.

## 3. Cổng nghiệm thu

Một script `scripts/gate-s12.sh`, cùng dạng `gate-p4.sh`, chạy trên VPS qua `ep-vps-test`.

| # | Kiểm | Đạt khi |
| --- | --- | --- |
| G1 | `go vet`, `golangci-lint`, `sqlc diff`, test Go `-race` | sạch, không SKIP ở test bắt buộc |
| G2 | Test bắt buộc: `TestReplyBranchGuard`, `TestOneEventOneNotification`, `TestBestAnswer*`, `TestMention*`, `TestAskAI*`, `TestManyAI*`, `TestPostGateFallbackMatrix`, `TestThreadDiscussionRBAC`, `TestForumBodyReadersRender` | xanh theo đợt |
| G3 | `internal/contract` | khớp `openapi.yaml` |
| G4 | Migration `up` → `down` → `up` trên bản sao dữ liệu thật | xong, có ghi thời gian khoá bảng |
| G5 | `threads.spec.ts`, `threads-moderation.spec.ts`, `threads-crisis.spec.ts`, `threads-discussion.spec.ts` ở 1440 px và 375 px | xanh |
| G6 | `pnpm lint`, `pnpm build`, `ui-antipatterns.sh`, `frame.spec.ts` | sạch |
| G7 | k6 đọc câu hỏi 200 bài, 40 nhánh | p95 ≤ 300 ms |
| G8 | Quét mọi bảng, log, yêu cầu ra nhà cung cấp bằng tên, MSSV mẫu | 0 lần lộ |
| G9 | Bộ đo `@AI` (chỉ đợt 3) | đủ ngưỡng US-TH-07 AC5; báo cả câu trượt |

## 4. Lên máy chủ thật

| Bước | Việc |
| --- | --- |
| 1 | Sao lưu cơ sở dữ liệu |
| 2 | Áp migration, rồi gateway, worker, giao diện trong cùng một lượt |
| 3 | `THREAD_ASK_AI_ENABLED=false`; thử trả lời, câu hay nhất trên lớp demo |
| 4 | Bật tag cùng lúc với cổng riêng tư `THREADS_PRECHECK` (US-TH-04 AC12) |
| 5 | G9 đạt và PM đồng ý thì bật `@AI` |
| Lùi | Lùi ảnh, giữ migration (SRS 5.14). Riêng `@AI`: tắt công tắc |

## 5. Ca QC cần có

QC viết TC từ `US.md` và `SRS.md`, không đọc mã. Bảng này chỉ nêu nhóm và mức tối thiểu.

| Nhóm | Ca bắt buộc | Đợt |
| --- | --- | --- |
| Nhánh | trả lời bình luận; trả lời câu trong nhánh; trả lời câu AI; nhánh 8 trả lời; 200 bình luận; có người đăng thêm khi đang xem tiếp | 1 |
| Bài cha mất | xoá, ẩn, loại × còn trả lời, hết trả lời; bài đích mất khi đang gõ | 1 |
| Giờ thi | đăng câu hỏi, bình luận, trả lời, sửa câu hỏi, sửa bình luận; thi ở lớp khác; khủng hoảng khi đang thi | 1 |
| Tường lửa | MSSV, email, họ tên, câu riêng tư, khủng hoảng ở trả lời và ở lần sửa | 1 |
| Cổng lỗi | đủ sáu dòng của SRS 3.2; lỗi thật **không** báo là câu hỏi riêng tư | 1 |
| Thông báo | một người ba vai trong một bài; tự trả lời mình; gửi lại; hai yêu cầu song song; người đã rời lớp; mở tới bài đang gập, bài đã mất | 1 |
| Mạng xấu | mất mạng khi đăng; hai nháp; tải lại trang; gửi lại không nhân đôi | 1 |
| Dữ liệu cũ | câu hỏi có từ trước sprint: thứ tự, câu AI, tri thức không đổi | 1 |
| Câu hay nhất | chọn bài của người, câu AI chờ, câu AI đã xác nhận; đổi; bỏ; hai Staff cùng lúc; xoá, ẩn, loại câu đang chọn; sửa bị khoá; lỗi giữa giao dịch | 2 |
| Tag | tìm không dấu, trùng tên, dưới 2 ký tự; 5 và 6 người; mã bịa, lớp khác; tên gõ tay; tag kèm hỏi điểm; sửa thêm, bớt; đổi tên; rời lớp; hơn 30 lần mỗi phút | 2 |
| Tag, hiển thị | dấu `@{1}` không lộ ở danh sách, hàng chờ, thư, tri thức, báo cáo lớp | 2 |
| `@AI` | trả lời đúng nhánh; nối tiếp; hai người cùng tag; tag hai lần; câu hỏi mới có `@AI`; sửa thêm `@AI`; xoá trước, trong, sau khi AI chạy | 3 |
| `@AI` không trả lời | hết 5 lượt; hết 10 câu; lạc đề; nhà cung cấp lỗi; hết trần; Redis lỗi; `Thử lại` | 3 |
| Liêm chính | câu khái niệm trả lời đủ; xin lời giải chỉ gợi ý; cổng không chắc thì gợi ý | 3 |
| Chèn lệnh | lệnh nằm ở bài của **người khác**, ở câu hỏi gốc, ở tài liệu | 3 |
| Nhiều câu AI | xác nhận câu cũ khi có câu mới đang chờ; loại một câu; sửa câu hỏi; số chờ ở chuông và «Hôm nay» | 3 |
| Quyền | mọi đường mới × STUDENT, TA, TEACHER, ADMIN, ngoài lớp, `PENDING`, `REMOVED` | mỗi đợt |
| Giao diện | 1440 px, 375 px; bàn phím; bàn phím ảo không che gợi ý; không câu giải thích, không từ kỹ thuật | mỗi đợt |

## 6. Rủi ro

| Rủi ro | Cách giảm |
| --- | --- |
| Đổi dạng phản hồi đọc câu hỏi làm hỏng màn đang chạy | API và giao diện cùng lượt; `threads.spec.ts` cũ phải xanh |
| Sót một nơi đọc `body`, lộ dấu `@{1}` | test kiến trúc `TestForumBodyReadersRender` |
| Tag mở lối hỏi chuyện riêng của người khác | luật tất định, cộng cổng riêng tư bật cùng lúc |
| Lúc Jev hết lượt, bài riêng tư nói vòng có thể lên công khai: khi đó chỉ còn luật, mà luật để lọt 15/15 bài loại này (L12) | trần riêng đủ rộng theo số đo D1; cảnh báo ADMIN ở 80 % và khi hết (việc D2); Staff ẩn bài như hiện nay |
| Cổng D2 trễ hoặc không đạt | đợt 3 lùi; `@AI` tắt mặc định |
| Bộ câu đo do agent gán nhãn, chưa có người soát | ghi đúng như vậy ở báo cáo và đồ án |

## 7. Chưa kiểm

Đặc tả dựa trên đọc mã `origin/main` @ `2b3287e9` và PR #34. Chưa chạy thử DDL, chưa đo hiệu năng. Ước lượng cỡ story là của BA, dev chưa xác nhận.
