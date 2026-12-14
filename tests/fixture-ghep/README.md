# Fixture ghép Sprint 11.5

Overlay test-only, không sửa app hoặc CI hiện tại. Lượt r1c khóa FE lùi `d60e1f72a9df401f12bcb05c1cdc21bf641336e0` (cha trực tiếp của commit overlay), gateway #146 `28d8b5d5aec708668002d114253e6cb75a09eb4a` và worker `5da4f50ac997a00e9b71bfd609305b38ec200186`. Chỉ PM duyệt và tạo tag `qc-fixture-ghep-11.5-r1c`; không di chuyển r1/r1b. Lượt này chỉ chấm sáu đường trên FE lùi; không thay ma trận đổi/lùi hai chiều. Không chạy stack này trên Mac, máy thử hay production.

R1b sửa seed ngưỡng 0,60 cho ca 01 và thao tác hai dòng điểm danh đúng dạng desktop/mobile cho ca 02. R1c bổ sung bốn luật cho công thức điểm đã xác nhận trong seed ca 06; không đổi điểm hay quyền. Báo cáo chỉ in mã bước trong allowlist cho mọi ca/project khi trượt; ca 01 còn có mã HTTP và số lượt ghi. Không xuất chi tiết lỗi gốc.

Job duy nhất trên `ubuntu-24.04`, chỉ `contents: read`, bốn checkout không giữ credentials. Pull rồi build `fe → gateway → worker → browser`, từng đích một. Trước/sau pull và mỗi build, bắt buộc còn 10/4 GiB ở các filesystem kiểm (workspace, runner temp, Docker và containerd nếu có); thiếu hoặc không đọc được thì dừng, không prune. Runtime chỉ dùng ảnh đã tải. Một mạng Compose `internal`, không host port hay Docker socket, browser cùng network namespace Caddy, test qua `https://localhost` và CA nội bộ (bỏ xác thực CA chỉ trong browser fixture). App không dùng provider/SMTP ngoài; chỉ model/embedding giả, Mailpit và MinIO riêng, không Docling/Judge/privileged. Worker cũ cần blob để gắn consumer `thread.answer`; MinIO là ảnh đã dùng của repo. Mỗi lượt có Postgres/Redis mới, migrate gateway một lần, kiểm lại checkout gateway trước khi tạo vector và seed trong một transaction với `ON_ERROR_STOP`. Creds sinh mới và mask ngay khi tạo, không nạp secrets CI hoặc upload env.

Lệnh migrate riêng dùng `APP_ENV=dev` để không grant `CREATE` như nhánh test; trước seed kiểm `edupilot_app` có LOGIN, không có CREATE schema/DB, không đặc quyền cluster, không sở hữu bảng public hoặc truy cập bảng migration. Gateway/worker runtime giữ `APP_ENV=test`. Seed đã ack thông báo theo dõi cho SV vì sáu ca không chấm onboarding; ca onboarding dùng người chưa ack và bấm **Đã hiểu** thật.

| Ca | Điều kiện chặn |
| --- | --- |
| 01 ACK / 409 | FE nhận ACK đúng version/điểm số ngưỡng của ghi mình; writer ngoài ghi xen, FE gửi đúng base và gặp 409, không đè hàng ngoài. |
| 02 Điểm danh | Hai lựa chọn đủ hàng, đợi mạng, PUT có `complete`, một chốt bền rồi reload vẫn đúng hai hàng. |
| 03 Threads | Worker thật ghi `SKIPPED/NO_CONTEXT` (3/3 ở DB), chủ bài thấy `ai_unanswered`, SV khác/TA không nhận thông tin riêng ở DOM và API. |
| 04 Chat | `CHAT_ROUTING` tắt; reload giữa stream không nhân tin, truy được nguồn; `Last-Event-ID` nối đúng id/offset. Sau graceful stop để drain audit, cần ít nhất hai `CHAT/INTERACTIVE/ok` trên mỗi lớp A và 0 `DECIDE` toàn DB, kể cả dòng không có lớp. |
| 05 Lịch | Qua cursor BE thật, hơn 100 hàng cùng mốc vẫn đủ và không trùng; đổi lớp không mang hàng cũ. |
| 06 Điểm | GV công bố từ UI; SV chỉ thấy điểm decimal đã công bố của mình, TA và người ngoài không có hành động/dữ liệu bị cấm. |

**Ca 01 giữ HTTP response sau khi gateway đã dựng ACK. Đây không phải barrier SQL.** Dùng riêng log QC fixture #146 đúng gateway `28d8b5d5aec708668002d114253e6cb75a09eb4a` (`qc-v2`, fixture `fe499ae8`, 6/6) cho barrier sau DB COMMIT trước nhánh đọc lại phía server. Không chạy lại log A và không đưa log này vào overlay.

Playwright: Chromium 1440×900 và 390×844, WebKit 375×812, `workers: 1`, `retries: 0`, dừng tại lỗi đầu; không tự chạy lại. Report JSON nằm trong thư mục tạm riêng và bị xóa sau lọc, không in stdout/stderr thô hoặc upload report. Artifact chỉ gồm `preflight.txt` (bước, dung lượng, SHA/image ID), `browser.txt` (project/mã ca/trạng thái) và `audit.txt` (số đếm). Thất bại quyền, điểm hoặc egress là chặn, không thay fixture sau khi thấy kết quả để tô xanh.

Kiểm trên Mac: cú pháp Bash và YAML, điều kiện gate/tag, typecheck strict hai tệp TS, Playwright `--list` đăng ký 18 ca, generator vector chạy bằng code fake của đúng gateway. Không có bằng chứng runtime cho Compose/PG/browser ở đây. Lượt QC2 và đổi/lùi FE là overlay độc lập, không nhập ca hoặc chia sẻ seed của fixture này.
