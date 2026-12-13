# PR-08 — Bảng chữ Nhật ký

Nguồn: [SRS §6.6](SRS.md#66-pr-08-nhật-ký) và các nơi ghi `audit_log` trong backend tại `main` `09ea2d23`, gồm lệnh quản trị và câu SQL ghi trực tiếp. Đây là bảng để điền `frontend/src/features/admin/auditLabels.ts`, không phải bảng mã cho người dùng.

Cột **Việc** dùng chữ trong bảng, không thêm dấu chấm, tên người hay nội dung thay đổi. Tra mã đầy đủ trước, rồi tra phần sau dấu chấm cuối không phân biệt hoa thường theo SRS. Mã chưa biết chỉ hiện nguyên dạng trên Nhật ký của quản trị theo S08-1/US-UIR-08 AC2. Sinh viên, giảng viên và trợ giảng không có màn Nhật ký quản trị; không đưa mã audit lên màn của các vai này.

## Mã hành động đang ghi

| `action` | Việc |
| --- | --- |
| `VIEW_DETAIL` | Xem |
| `VIEW_LIST` | Xem danh sách |
| `UPDATE` | Sửa |
| `absent_unchecked` | Đánh vắng người chưa điểm danh |
| `admin_bootstrap` | Tạo quản trị đầu tiên |
| `appeal.answer` | Trả lời |
| `appeal.decide` | Xử lý yêu cầu xem lại điểm |
| `calendar.event.create` | Thêm |
| `calendar.event.delete` | Xoá |
| `calendar.event.update` | Sửa |
| `checkin.clear_flags` | Bỏ cờ |
| `checkin_window.auto_close` | Tự đóng vòng điểm danh |
| `checkin_window.close` | Đóng vòng điểm danh |
| `checkin_window.headcount` | Nhập số đầu người |
| `checkin_window.open` | Mở |
| `complete` | Hoàn tất điểm danh |
| `confirm` | Xác nhận |
| `content_shared` | Dùng lại nội dung |
| `course_archived` | Lưu trữ lớp |
| `course_assigned` | Gán giảng viên |
| `course_attendance_updated` | Sửa cài đặt điểm danh |
| `course_created` | Mở lớp |
| `course_risk_updated` | Sửa ngưỡng cảnh báo học vụ |
| `course_study_time_opt_out_updated` | Đổi chế độ đo thời gian học |
| `course_threshold_updated` | Sửa ngưỡng chuyển câu hỏi |
| `course_updated` | Sửa lớp |
| `create` | Thêm |
| `delete` | Xoá |
| `dismiss` | Bỏ qua |
| `document.chunk.edit` | Sửa |
| `document.delete` | Xoá |
| `document.patch` | Sửa |
| `edit` | Sửa |
| `edit_after_complete` | Sửa điểm danh đã hoàn tất |
| `escalation_ticket.answered` | Trả lời |
| `escalation_ticket.autoclosed` | Tự đóng |
| `escalation_ticket.claimed` | Nhận xử lý |
| `escalation_ticket.confirm_undone` | Bỏ xác nhận |
| `escalation_ticket.confirmed` | Sinh viên xác nhận |
| `escalation_ticket.created` | Thêm |
| `escalation_ticket.dismissed` | Đóng |
| `escalation_ticket.followup` | Hỏi thêm |
| `escalation_ticket.knowledge_removed` | Gỡ khỏi tri thức |
| `escalation_ticket.knowledge_saved` | Lưu vào tri thức |
| `escalation_ticket.outreach` | Giảng viên nhắn trước |
| `escalation_ticket.released` | Trả lại |
| `exam.clone` | Nhân bản |
| `exam.create` | Thêm |
| `exam.delete` | Xoá |
| `exam.extend` | Gia hạn |
| `exam.hold` | Giữ công bố |
| `exam.item_override` | Sửa điểm một câu |
| `exam.items` | Đổi câu trong đề |
| `exam.regrade` | Chấm lại |
| `exam.schedule` | Lên lịch |
| `exam.score_adjust` | Điều chỉnh điểm |
| `exam.similarity.queued` | Xếp hàng so trùng |
| `exam.similarity.review` | Duyệt kết quả trùng |
| `exam.similarity.run` | So trùng |
| `exam.unschedule` | Huỷ lịch |
| `exam.update` | Sửa |
| `export` | Xuất |
| `extract` | Trích công thức nháp |
| `extract_replace_draft` | Thay công thức nháp |
| `finalize` | Chốt |
| `generate` | Tạo lịch |
| `grading_guidance.apply` | Áp dụng |
| `grading_guidance.approve` | Duyệt |
| `grading_guidance.edit_approve` | Sửa rồi duyệt |
| `grading_guidance.edit_reject` | Sửa rồi loại |
| `grading_guidance.reject` | Loại |
| `grading_guidance.reset` | Hoàn tác quyết định |
| `grading_guidance.retire` | Đánh dấu ngừng dùng |
| `grading_result.edit` | Sửa |
| `grading_result.publish` | Công bố |
| `grading_result.review` | Duyệt |
| `guidance_flag.set` | Đổi «Học từ lần sửa» |
| `imap.put` | Đặt |
| `import` | Nhập |
| `invite_resent` | Gửi lại lời mời |
| `join_code_regenerated` | Tạo lại mã tham gia |
| `join_settings_updated` | Sửa cài đặt tham gia |
| `match` | Khớp bài |
| `member_approved` | Duyệt vào lớp |
| `member_imported` | Thêm từ danh sách |
| `member_joined` | Vào lớp bằng mã |
| `member_rejected` | Từ chối vào lớp |
| `member_removed` | Gỡ khỏi lớp |
| `member_undo` | Hoàn tác đổi trạng thái |
| `password_changed` | Đổi mật khẩu |
| `post.auto_hide` | Tự ẩn |
| `post.delete` | Xoá |
| `post.dismiss_reports` | Bỏ qua báo cáo |
| `post.edit` | Sửa |
| `post.hide` | Ẩn |
| `post.unhide` | Hiện lại |
| `profile_updated` | Sửa hồ sơ |
| `publish` | Công bố |
| `purge_blob` | Xoá tệp gốc |
| `question.archive` | Lưu trữ |
| `question.review` | Duyệt |
| `refresh_reuse` | Phiên bất thường |
| `regress.export` | Xuất ca kiểm thử |
| `roster_imported` | Nhập danh sách lớp |
| `rubric` | Sửa tiêu chí |
| `save` | Lưu điểm danh |
| `send` | Gửi |
| `set` | Đặt |
| `setup_dismissed` | Bỏ qua thiết lập |
| `teams.put` | Đặt |
| `test` | Kiểm tra |
| `testcases.change` | Sửa bộ test |
| `thread.auto_hide` | Tự ẩn |
| `thread.delete` | Xoá |
| `thread.dismiss_reports` | Bỏ qua báo cáo |
| `thread.edit` | Sửa |
| `thread.hide` | Ẩn |
| `thread.pin` | Ghim |
| `thread.post.correct` | Chỉnh sửa |
| `thread.post.reject` | Loại |
| `thread.post.verify` | Xác nhận |
| `thread.unhide` | Hiện lại |
| `thread.unpin` | Bỏ ghim |
| `undismiss` | Đưa lại |
| `unlock` | Mở khoá |
| `update` | Sửa |
| `user_disabled` | Khoá tài khoản |
| `user_enabled` | Mở khoá tài khoản |
| `user_invited` | Mời người dùng |
| `user_renamed` | Đổi tên |
| `user_role_changed` | Đổi vai |
| `view` | Xem |
| `view_observations` | Xem ghi chú |

Theo P-11-255, `calendar_event` là «Sự kiện lịch» trong nhóm Lớp học; `grading_regression_cases` là «Ca kiểm thử hồi quy» trong nhóm AI. Hai mục dùng mã nguyên khi lọc, không tăng số nhóm. Phân trang, phân quyền và bảng **Mục đã đổi** theo SRS; không hiện giá trị trước/sau hoặc nội dung bài.

## Ca đối chiếu khi ghép

- `thread.post.verify` → «Xác nhận»; `thread.post.correct` → «Chỉnh sửa»; `thread.post.reject` → «Loại».
- `grading_guidance.edit_approve` → «Sửa rồi duyệt», không rơi về mã thô chỉ vì hậu tố `edit_approve` chưa có trong bảng chung.
- `UPDATE` và `update` → «Sửa»; mã mới không có đuôi đã biết giữ nguyên với quản trị.
- Mở màn bằng vai sinh viên, giảng viên và trợ giảng: không có mục Nhật ký và không lấy danh sách quản trị.
