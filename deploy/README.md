# Bộ tệp triển khai EduPilot

Máy thử hiện tại dùng alias `oracle-temp` và phục vụ [edupilotvn.app](https://edupilotvn.app). Chỉ dev áp bản mới sau khi PM cho phép từng lần, theo `BAN-GIAO-DEV.md` nội bộ. Không sửa mã trực tiếp trên máy thử. Mac của đội không chạy Docker.

Các test Go chỉ cần Postgres và Redis có thể chạy trong project cách ly `edupilot-thu` theo `MAY-THU.md` nội bộ, không đụng stack web. CI vẫn là cổng merge; ảnh mốc chỉ lấy từ CI Linux. Xem [bối cảnh của đội](../docs/team/CONTEXT.md).

| Tệp | Việc |
| --- | --- |
| `deploy/vps.compose.yml` | override chồng lên `docker-compose.local.yml`: bỏ cổng công khai, Caddyfile riêng |
| `deploy/caddy/Caddyfile.vps` | site `$EP_HOST` (HTTPS tự cấp) + `/edupilot/*` → MinIO; `$EP_WWW_HOST` (tuỳ chọn) chuyển hướng 301 về `$EP_HOST` |
| `deploy/vps-env.sh` | sinh `.env.local` (bí mật ngẫu nhiên, `chmod 600`, không commit) |
| `deploy/dc` | bọc `docker compose` với hai tệp trên, project `edupilot`, profile `ingest` |
| `deploy/vps-llm.mjs` | Công cụ cấu hình 9router và embedding giả cho các bản thử cũ; không dùng để đổi cấu hình của máy thử hiện tại. |
| `deploy/vps-llm-setup.mjs` | Công cụ cấu hình OpenCode Go qua API quản trị. Không chạy trên máy thử hiện tại khi chưa được PM cho phép. |

## Ghi nhận từ bản thử VPS cũ

Các số và thao tác dưới đây ghi lại môi trường tháng 11/2026, không phải quy trình cho `oracle-temp`.

- Đổi tuyến (UI hay API) có hiệu lực ở gateway sau ≤ ~40 s (đo trên VPS 25/11; cơ chế: `ep:llm:reload` pub/sub + thăm dò 60 s). Đợi rồi mới kiểm.
- Tuyến không nhận chuỗi rỗng (`422 ROUTE_INVALID`). Đưa một tác vụ về bản giả: xoá hàng của tác vụ đó trong `llm_task_routes` (`deploy/dc exec -T postgres psql -U edupilot -d edupilot -c "delete from llm_task_routes where task = '<TASK>'"`), rồi đợi lần thăm dò 60 s hoặc tạo lại `gateway` và `worker`. Chi tiết: `docs/DEVELOPMENT.md` mục 5.3.
- `scripts/check-knowledge-seed.mjs` chỉ tất định khi chữ OCR của tài liệu seed khớp bản ghi (tạo trên Mac arm64); trên VPS amd64 chữ OCR có thể khác nên kết quả có thể lệch (dev báo qua PM 25/11).

Quy trình đo LLM thật: `benchmarks/README.md` mục "LLM thật" và `benchmarks/real-llm/README.md`.

**Thông tin truy cập:** theo bàn giao nội bộ. Không đưa địa chỉ IP, đường dẫn khoá, mật khẩu hoặc khoá vào repo và không in giá trị bí mật.
