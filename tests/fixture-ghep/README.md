# Fixture ghép Sprint 11.5

Overlay test-only, không sửa app hoặc CI hiện tại. Lượt r1 khóa FE lùi `d60e1f72a9df401f12bcb05c1cdc21bf641336e0` (cha trực tiếp của commit overlay), gateway #146 `28d8b5d5aec708668002d114253e6cb75a09eb4a` và worker `5da4f50ac997a00e9b71bfd609305b38ec200186`. **Chưa chạy runtime.** Chỉ PM duyệt và tạo tag `qc-fixture-ghep-11.5-r1` sau khi đủ cổng. Không di chuyển tag r1: lượt FE đích dùng tag mới, đổi cả `on.push.tags` và guard `run.sh`. Lượt r1 chỉ chấm sáu đường trên FE lùi; không thay ma trận đổi/lùi hai chiều. Không chạy trên Mac, máy thử hay production.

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

Kiểm trên Mac: cú pháp Bash và YAML, điều kiện gate/tag, typecheck strict hai tệp TS, Playwright `--list` đăng ký 18 ca, generator vector chạy bằng code fake của đúng gateway. Không có bằng chứng runtime cho Compose/PG/browser ở đây. Lượt QC2 không nhập ca hoặc chia sẻ seed của fixture này.

## R2 — Đổi/lùi FE ở Điểm danh

Entry là `bash overlay/tests/fixture-ghep/run-r2.sh`, guard chỉ nhận `refs/tags/qc-fixture-ghep-11.5-r2`. **Chưa tạo workflow/tag R2, chưa chạy runtime.** Khi PM chốt FE đích, job riêng ghim checkout `overlay`, `fe` (`d60e1f72`), `fe-target` (`FE_TARGET_SHA` đầy đủ), `gateway` (#146) và `worker` (`5da4f50a`), mỗi checkout `persist-credentials: false`. Không chỉnh/rerun tag R1. Dùng mạng nội bộ, no publish, cùng TLS/origin và fake provider. Dựng tuần tự một lần; 30 ô (`RL1–RL5` × hai chiều × Chromium 1440/390 và WebKit 375) chạy từng ô, một worker, không retry, dừng ở ô đỏ. Postgres/Redis/profile được hủy và seed lại giữa các ô; trong một ô giữ cùng lớp, người, cookie và DB khi đổi FE.

Host lấy `/app/frontend/.next/static` và `BUILD_ID` từ container không chạy của đúng image ID và revision, kiểm loại file/symlink/collision byte và tạo manifest SHA-256/kích thước theo nguồn. Trước khi start, bind cùng union **RO** vào `/app/frontend/.next/static` trên hai FE standalone; giữ SHA và image riêng. Caddy `admin off` proxy cả document, RSC và chunk qua đúng FE đang chọn, không phục vụ file hoặc tự đặt cache cho chunk. `X-QC-FE-SHA` xác nhận upstream kể cả khi Next trả 404 cho chunk thiếu. Không ghép HTML, RSC, `public`. Playwright ghi tín hiệu case+nonce trong thư mục riêng; controller chỉ đổi marker nguyên tử, hoặc SELECT oracle theo lớp/buổi của chính ô; browser không mount thư mục điều khiển Caddy, không Docker socket, không endpoint điều khiển. Riêng RL5 tạm chặn PUT điểm danh ở Caddy để nháp không tự gửi trước Back, không chặn bằng `page.route`, không tắt cache trình duyệt.

`preflight.txt` ghi SHA/image ID/BUILD_ID; `static.json` chỉ có đường dẫn asset, hash, kích thước và hai SHA nguồn; `browser.txt` ghi mã ô và danh sách chunk/status qua allowlist. Không upload report gốc, URL API, cookie, token, câu hỏi hay dữ liệu cá nhân. RL2/RL3 đọc commit thật trước khi làm mất ACK HTTP; oracle SELECT không phải PostgreSQL barrier riêng của #146.
