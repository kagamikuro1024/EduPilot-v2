# Bộ tệp triển khai EduPilot

Máy GCP dùng bí danh SSH `edupilot-vm`. Tên miền đích: [edupilotvn.app](https://edupilotvn.app). Chỉ truy cập bản thử B qua đường hầm SSH tới HTTPS 18443 và Mailpit HTTP 18025 trên loopback. Chỉ Caddy công khai HTTP/HTTPS trên 80/443. MinIO chỉ nghe loopback, Mailpit nội bộ không chuyển tiếp thư.

**Mốc chuyển máy 19/12/2026:** khi đó web `39d2bd82` (`edupilot`) chưa nghiệm thu và bản thử B `5ddd099c` (`edupilot-thu-eval`) chưa bàn giao. Đây không phải trạng thái hiện tại.

**Điều kiện demo:** luôn duy trì 7/7 tuyến mô hình sẵn sàng (`CHAT`, `CLASSIFY`, `UTILITY`, `GRADING`, `QUESTION_GEN`, `INSIGHT`, `EMBEDDING`). Cả 3/3 cổng (`THREADS_PRECHECK`, `INJECTION_FLAG`, `CHAT_ROUTING`) phải có hiệu lực trên mọi lớp, kể cả lớp mới. Kiểm tra cả công tắc hệ thống, công tắc từng lớp và nhà cung cấp `decision`. Giữ nguyên các ngưỡng hiện có.

Dùng seed mới trên GCP. Không khôi phục bản 27/11. Giữ nguyên máy Oracle và mọi bản sao lưu cũ, không truy cập.

Chỉ dev áp bản mới khi PM cho phép từng lần, theo `BAN-GIAO-DEV.md` nội bộ. Không sửa mã trực tiếp trên máy chủ. Mac của đội không chạy Docker.

Khi PM cho phép chạy test Go, các test Go chỉ cần Postgres và Redis có thể chạy trong project cách ly `edupilot-thu` theo `MAY-THU.md` nội bộ, không đụng stack web. CI vẫn là cổng merge; ảnh mốc chỉ lấy từ CI Linux. Xem [bối cảnh của đội](../docs/team/CONTEXT.md).

| Tệp | Việc |
| --- | --- |
| `deploy/vps.compose.yml` | override chồng lên `docker-compose.local.yml`: bỏ cổng công khai, Caddyfile riêng |
| `deploy/caddy/Caddyfile.vps` | site `$EP_HOST` (HTTPS tự cấp) + `/edupilot/*` → MinIO; `$EP_WWW_HOST` (tuỳ chọn) chuyển hướng 301 về `$EP_HOST` |
| `deploy/vps-env.sh` | sinh `.env.local` (bí mật ngẫu nhiên, `chmod 600`, không commit) |
| `deploy/dc` | Dùng project `edupilot`, profile `ingest`, `.env.local` và ba tệp Compose; tệp cuối do release FE chọn |
| `deploy/vps-llm.mjs` | Công cụ cấu hình 9router và embedding giả cho các bản thử cũ; không dùng để đổi cấu hình của máy thử hiện tại. |
| `deploy/vps-llm-setup.mjs` | Công cụ cấu hình OpenCode Go qua API quản trị. Không chạy trên máy thử hiện tại khi chưa được PM cho phép. |

## Duy trì release frontend trên web

1. **Trước khi cài wrapper từ archive**, xác minh archive chứa đúng `deploy/dc` đã duyệt. Dùng đúng tài khoản deploy đã ghim qua kênh độc lập, không cần sudo. Dưới HOME tra từ passwd cục bộ, tạo `.edupilot/frontend-release` ngoài checkout. Hai thư mục `.edupilot` và `frontend-release` có mode `0700`; không dùng symlink hoặc ACL cho writer khác. Ghim `deploy.uid` (UID đã duyệt + LF), `target.compose.yml`, `rollback.compose.yml` và hai pin SHA-256 (mỗi pin đúng 64 hex + LF) từ biên nhận độc lập. Tất cả tệp mode `0600`, không hardlink. Không tự tính pin từ override chưa được duyệt. Kiểm lại owner/mode từng thành phần và hash khi triển khai. Không có pointer hoặc thiếu pin một trong hai phía thì dừng, kể cả lần đầu.
2. Hai override bỏ `frontend.build` bằng `!reset null`, đặt `pull_policy: never` và tham chiếu **cùng image local đã khóa config ID**, không dùng `:latest`. Hai bind `/app` và `/app/frontend/.next/static` dùng long syntax với `read_only: true`, `bind.create_host_path: false`. Cả hai hướng dùng chung static union; chỉ nguồn `/app` khác. So toàn bộ model Compose hiệu lực với baseline trong phiên riêng, không in môi trường; ngoài carrier và hai bind đã duyệt không được đổi service hoặc mở cổng.
3. **Giữ khóa xuyên lượt.** Phiên cha mở thư mục release đã xác minh trên FD 9 (`exec 9< "$release"; flock -xn 9`) trước khi đổi `active`, giữ **cùng FD mở** qua create/inspect/start và hậu kiểm. Không thay hoặc rename thư mục đang khóa. `deploy/dc` kiểm FD đúng inode và retake pin, không chứng minh cha đã giữ khóa lúc đổi pointer. Đổi `active` bằng rename nguyên tử cùng filesystem, đúng `target` hoặc `rollback` + LF. Không sửa override/pin khi active. Còn writer không theo khóa, kể cả cùng UID, thì dừng.
4. **Cutover/lùi có lệnh riêng:** bắt đầu tính downtime **trước** `deploy/dc create frontend`: `up --no-start --no-deps --no-build --pull never --force-recreate` thay container cũ, không giữ FE cũ phục vụ đến lúc start. Inspect đúng một CID mới, đúng project/service, chưa chạy, `.Image` và bind source/dest/RO khớp. Sau đó start đúng full CID; xác nhận lại mount hiệu lực, BUILD_ID, health và HTTPS. Khi phải lùi, chọn `rollback` dưới cùng khóa; không restore DB. Ghim phiên bản Compose đích và kiểm ngữ nghĩa lệnh trước cutover.
5. **Deploy kế tiếp:** bảo toàn thư mục release và active side qua lần giải archive/recreate. Dừng nếu archive có wrapper cũ, job còn gọi Compose trực tiếp hoặc có thể bỏ qua kiểm pin. Thay `build gateway worker frontend` bằng build đúng `gateway worker` khi được phép; migrate theo phiếu riêng. `deploy/dc up -d --wait gateway worker` giữ frontend nguyên trạng. Không `up --build`, không pull/build FE. Đường tự động cũng phải dùng wrapper đã duyệt và giữ khóa.

`up` chỉ nhận service nêu rõ, không tự mở dependency. Không dùng `deploy/dc restart`: Compose có thể restart service phụ thuộc. Wrapper neo vào checkout vật lý chứa chính nó, không dùng `CDPATH`; gọi `/usr/bin/docker` với socket `/var/run/docker.sock` và đọc `.env.local` ở checkout đó. Ghim đường checkout khi cấp lượt. Xem trạng thái bằng `deploy/dc ps`, xem log đã được phép bằng `deploy/dc logs --follow gateway`, dưới cùng cơ chế khóa.

## Ghi nhận từ bản thử VPS cũ

Các số và thao tác dưới đây ghi lại môi trường tháng 11/2026, không phải quy trình cho máy GCP.

- Đổi tuyến (UI hay API) có hiệu lực ở gateway sau ≤ ~40 s (đo trên VPS 25/11; cơ chế: `ep:llm:reload` pub/sub + thăm dò 60 s). Đợi rồi mới kiểm.
- Tuyến không nhận chuỗi rỗng (`422 ROUTE_INVALID`). Đưa một tác vụ về bản giả: xoá hàng của tác vụ đó trong `llm_task_routes` (`deploy/dc exec -T postgres psql -U edupilot -d edupilot -c "delete from llm_task_routes where task = '<TASK>'"`), rồi đợi lần thăm dò 60 s hoặc tạo lại `gateway` và `worker`. Chi tiết: `docs/DEVELOPMENT.md` mục 5.3.
- `scripts/check-knowledge-seed.mjs` chỉ tất định khi chữ OCR của tài liệu seed khớp bản ghi (tạo trên Mac arm64); trên VPS amd64 chữ OCR có thể khác nên kết quả có thể lệch (dev báo qua PM 25/11).

Quy trình đo LLM thật: `benchmarks/README.md` mục "LLM thật" và `benchmarks/real-llm/README.md`.

**Thông tin truy cập:** theo bàn giao nội bộ. Không đưa địa chỉ IP, đường dẫn khoá, mật khẩu hoặc khoá vào repo và không in giá trị bí mật.
