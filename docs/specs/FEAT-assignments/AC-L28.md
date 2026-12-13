# L28 — Bài tập khi chưa chọn lớp

14/12/2026 · **APPROVED (PM)**. Bổ sung ca kiểm khi đang tải hoặc không tải được danh sách lớp; không đổi API, quyền hay cách nộp bài. Nguồn: PRD M8 → F9 → P7 → [US-P7-03 AC8, AC10–11](US.md), [SRS giao diện 11.5 §6.1](../FEAT-ui-refresh/SRS.md), P-11-165.

Given sinh viên đăng nhập thật, mở `/assignments` ở 375 px và 1440 px. Giữ nguyên màn khung ứng dụng cho sinh viên chưa vào lớp. Trong màn Bài tập, tiêu đề «Bài tập» đứng trên vùng nội dung khi đang tải hoặc có lỗi.

| AC | Given / When | Then / cách kiểm |
| --- | --- | --- |
| L28-01 · Hồi quy | Sinh viên có hai lớp. Mở bộ chọn, đổi A → B rồi tải lại. | Bộ chọn không có «Tất cả lớp của tôi». Khi chuyển sang B, chỉ hiện bài đã công bố của B; không hiện bài của A hay bài mô phỏng. |
| L28-02 · Hồi quy | `GET /me/courses` trả thành công nhưng không có lớp. Mở thẳng `/assignments`. | Khung ứng dụng giữ URL và hiện «Bạn chưa vào lớp nào» với một nút «Tham gia lớp bằng mã» đi đến `/join`. Không gọi API bài tập lớp, không có dữ liệu mô phỏng. Không đổi màn này. |
| L28-03 | Mở Bài tập khi chưa có kết quả danh sách lớp. Giữ yêu cầu đầu để kiểm trạng thái tải, sau đó trả `503`. | Khi chờ: có khung xương, không nháy trạng thái không có lớp. Khi lỗi: hiện thông báo lỗi và «Thử lại», không hiện đồng thời trạng thái rỗng. Bấm «Thử lại» → gọi lại danh sách lớp; khi hồi phục, hiện đúng trạng thái theo kết quả, không cần tải lại trang. Trước khi có một lớp hợp lệ không gọi API bài tập lớp. |
| L28-04 | Chọn lớp hợp lệ. Lần lượt thử lớp có bài, lớp chưa có bài, lỗi API bài tập, và truy cập dữ liệu lớp ngoài quyền. | Giữ AC8, AC10–11: chỉ bài công bố của lớp và trạng thái nộp của chính sinh viên; lớp không có bài hiện «Chưa có bài tập»; lỗi API bài tập có «Thử lại» ngay trang; yêu cầu lớp ngoài quyền bị chặn như trước, không hiện bài hay điểm nháp. Không thay đổi đường Chấm bài của giảng viên/trợ giảng. |

Cách chạy: bổ sung các ca trên vào `frontend/e2e/assignments-list.spec.ts`; dùng hai lớp có tiêu đề bài khác nhau, chặn/khôi phục danh sách lớp và ghi nhận yêu cầu mạng. Kiểm hình ở 375 px và 1440 px. Nếu L28 đã vào `main` trước PR-11, PR-11 kiểm lại, không dựng cổng thứ hai.
