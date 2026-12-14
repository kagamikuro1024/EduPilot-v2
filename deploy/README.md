# Bộ tệp triển khai EduPilot

Máy thử hiện tại dùng alias `oracle-temp` và phục vụ [edupilotvn.app](https://edupilotvn.app). Chỉ dev áp bản mới sau khi PM cho phép từng lần, theo `BAN-GIAO-DEV.md` nội bộ. Không sửa mã trực tiếp trên máy thử. Mac của đội không chạy Docker.

Các test Go chỉ cần Postgres và Redis có thể chạy trong project cách ly `edupilot-thu` theo `MAY-THU.md` nội bộ, không đụng stack web. CI vẫn là cổng merge; ảnh mốc chỉ lấy từ CI Linux. Xem [bối cảnh của đội](../docs/team/CONTEXT.md).

| Tệp | Việc |
| --- | --- |
| `deploy/vps.compose.yml` | override chồng lên `docker-compose.local.yml`: bỏ cổng công khai, Caddyfile riêng |
| `deploy/caddy/Caddyfile.vps` | site `$EP_HOST` (HTTPS tự cấp) + `/edupilot/*` → MinIO; `$EP_WWW_HOST` (tuỳ chọn) chuyển hướng 301 về `$EP_HOST` |
| `deploy/vps-env.sh` | sinh `.env.local` (bí mật ngẫu nhiên, `chmod 600`, không commit) |
| `deploy/dc` | Dùng project `edupilot`, profile `ingest`, `.env.local` và ba tệp Compose; tệp cuối do release FE chọn |
| `deploy/vps-llm.mjs` | Công cụ cấu hình 9router và embedding giả cho các bản thử cũ; không dùng để đổi cấu hình của máy thử hiện tại. |
| `deploy/vps-llm-setup.mjs` | Công cụ cấu hình OpenCode Go qua API quản trị. Không chạy trên máy thử hiện tại khi chưa được PM cho phép. |

## Duy trì release frontend trên web

1. **Trước khi cài wrapper từ archive**, xác minh archive có đúng `deploy/dc` đã duyệt. Chuẩn bị `/etc/edupilot/frontend-release` và thư mục cha do root sở hữu, tài khoản deploy chỉ đọc. Không dùng symlink. Đặt `target.compose.yml`, `rollback.compose.yml` và hai tệp `target.sha256`, `rollback.sha256` (mỗi tệp một digest SHA-256 từ biên nhận duyệt độc lập). Không sửa các tệp này khi release còn active. Đặt `active` bằng rename nguyên tử trên cùng filesystem, nội dung đúng `target` hoặc `rollback`, một dòng kết thúc bằng LF. Không có pointer hoặc thiếu một trong hai override/pin thì wrapper dừng trước Compose, kể cả lần đầu.
2. Hai override bỏ `frontend.build` bằng `!reset null`, đặt `pull_policy: never` và tham chiếu **cùng image local đã khóa config ID**, không dùng `:latest`. Hai bind `/app` và `/app/frontend/.next/static` dùng long syntax với `read_only: true`, `bind.create_host_path: false`. Cả hai hướng dùng chung static union; chỉ nguồn `/app` khác. So toàn bộ model Compose hiệu lực với baseline trong phiên riêng, không in môi trường; ngoài carrier và hai bind đã duyệt không được đổi service hoặc mở cổng.
3. **Cutover/lùi có lệnh riêng:** giữ khóa từ trước khi đổi `active` tới sau hậu kiểm. Gọi `deploy/dc create frontend` (wrapper dùng `up --no-start --no-deps --no-build --pull never --force-recreate`). Inspect trước khi start: đúng một CID mới, đúng project/service, chưa chạy, `.Image` và hai cấu hình bind source/dest/RO khớp. Sau đó start đúng full CID; xác nhận lại mount hiệu lực, BUILD_ID, health và HTTPS. Khi phải lùi, chọn `rollback` dưới cùng khóa và lặp quy trình; không restore DB.
4. **Deploy kế tiếp:** bảo toàn `/etc/edupilot/frontend-release` và active side qua lần giải archive/recreate. Dừng nếu archive có wrapper cũ, job còn gọi Compose trực tiếp hoặc có thể bỏ qua kiểm pin. Thay lệnh cũ `build gateway worker frontend` bằng build đúng `gateway worker` khi được phép; migrate theo phiếu riêng. `deploy/dc up -d --wait gateway worker` giữ frontend nguyên trạng. Không `up --build`, không pull/build FE. Đường tự động cũng phải dùng wrapper đã duyệt và giữ khóa. Ai còn quyền Docker trực tiếp phải tuân cùng runbook; wrapper không chặn được lệnh bỏ qua nó.

`up` chỉ nhận các service nêu rõ, không tự mở dependency; với frontend luôn dùng bước create/inspect/start ở trên. `deploy/dc` không chuyển biến đã export từ shell sang Compose; cấu hình triển khai lấy từ `.env.local`. Xem trạng thái với `deploy/dc ps`, xem log đã được phép với `deploy/dc logs --follow gateway`.

## Ghi nhận từ bản thử VPS cũ

Các số và thao tác dưới đây ghi lại môi trường tháng 11/2026, không phải quy trình cho `oracle-temp`.

- Đổi tuyến (UI hay API) có hiệu lực ở gateway sau ≤ ~40 s (đo trên VPS 25/11; cơ chế: `ep:llm:reload` pub/sub + thăm dò 60 s). Đợi rồi mới kiểm.
- Tuyến không nhận chuỗi rỗng (`422 ROUTE_INVALID`). Đưa một tác vụ về bản giả: xoá hàng của tác vụ đó trong `llm_task_routes` (`deploy/dc exec -T postgres psql -U edupilot -d edupilot -c "delete from llm_task_routes where task = '<TASK>'"`), rồi đợi lần thăm dò 60 s hoặc tạo lại `gateway` và `worker`. Chi tiết: `docs/DEVELOPMENT.md` mục 5.3.
- `scripts/check-knowledge-seed.mjs` chỉ tất định khi chữ OCR của tài liệu seed khớp bản ghi (tạo trên Mac arm64); trên VPS amd64 chữ OCR có thể khác nên kết quả có thể lệch (dev báo qua PM 25/11).

Quy trình đo LLM thật: `benchmarks/README.md` mục "LLM thật" và `benchmarks/real-llm/README.md`.

**Thông tin truy cập:** theo bàn giao nội bộ. Không đưa địa chỉ IP, đường dẫn khoá, mật khẩu hoặc khoá vào repo và không in giá trị bí mật.
