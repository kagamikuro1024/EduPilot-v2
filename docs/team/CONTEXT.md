# Bối cảnh dự án — đọc trước mọi việc

Các vai hiện tại (`pm`, `ba`, `dev`, `dev2`, `qc`, `qc2`, `techlead`) đọc file này ở đầu mỗi phiên và mỗi khi PM giao việc mới. Chi tiết nằm trong các tệp được trỏ tới.

## 1. Sản phẩm trong một đoạn
**EduPilot v2** — nền tảng vận hành lớp học có AI cho một học phần đại học (đồ án tốt nghiệp của chủ dự án, làm một mình cùng đội agent). Sinh viên hỏi riêng / hỏi công khai → AI trả lời hoặc chuyển giảng viên → bài nộp được AI chấm nháp → giảng viên duyệt, công bố → điểm danh, điểm cộng, điểm thành phần gộp thành điểm cuối kỳ theo quy chế → giảng viên thấy lớp yếu ở đâu. Ba điều làm nó khác: **AI chỉ nháp, người quyết**; **che danh tính hai chiều** quanh mọi lời gọi LLM + tường lửa chặn câu hỏi riêng tư lọt ra kênh công khai; **điểm tính bằng code thuần** từ quy chế, không LLM.

Người dùng: sinh viên (chủ yếu điện thoại), trợ giảng và giảng viên (desktop, điểm danh trên điện thoại), admin. Sự thật sản phẩm cho thiết kế: `frontend/PRODUCT.md`. Yêu cầu đầy đủ: `docs/PRD.md` (M0–M14), luồng: `docs/FLOWS.md` (F1–F18).

## 2. Đang ở đâu
- Repo: `github.com/kagamikuro1024/EduPilot-v2` (public, 2026-10-09). Repo cũ `TA_Agent_v2` đã bỏ: **không push lên đó, không push nhánh có lịch sử cũ** (lịch sử cũ chứa secret của Project III).
- Lộ trình 11 sprint + 1.5 + 5.5: `docs/sprints/ROADMAP.md`. Tiến độ, nợ: `docs/PROGRESS.md`.
- **Việc hiện tại (bàn giao 14/12/2026):** xử lý nợ theo `BAN-GIAO.md` nội bộ và thi công Sprint 11.5 theo [kế hoạch](../sprints/11.5/plan.md). Sprint 12 chưa được phép thi công. Mỗi vai chỉ làm trong worktree PM giao; không sửa worktree của vai khác.
- **Máy GCP:** `ssh edupilot-vm`. Chỉ truy cập bản thử B qua đường hầm SSH tới HTTPS 18443 và Mailpit HTTP 18025 trên loopback. Chỉ dev áp bản mới khi PM cho phép từng lần. QC dùng web hoặc truy vấn chỉ đọc (`SELECT`). Không dùng dịch vụ production để chạy test.
- **Mốc chuyển máy 19/12/2026:** web `39d2bd82` (`edupilot`) chưa nghiệm thu và bản thử B `5ddd099c` (`edupilot-thu-eval`) chưa bàn giao tại thời điểm đó. Không dùng mốc này để xác định bản đang chạy.
- **Demo:** luôn giữ 7/7 tuyến mô hình sẵn sàng và 3/3 cổng có hiệu lực trên mọi lớp, kể cả lớp mới. Giữ nguyên ngưỡng hiện có. Xem [điều kiện demo](../../deploy/README.md).
- **Dữ liệu:** Dùng seed mới trên GCP. Không khôi phục bản 27/11. Giữ nguyên máy Oracle và mọi bản sao lưu cũ, không truy cập.
- Prototype sprint 1.5 là MOCK (D51): màn mock được thay dần bằng màn thật; spec thật ở `docs/specs/<FEAT>/` thắng spec prototype `docs/sprints/1.5/spec/`. Sprint 7 thay mock của `/inbox`, `/attendance`, `/students`, `/students/[id]`, `/me`.

## 3. Đã chốt — không mở lại
| Mã | Chốt |
| --- | --- |
| D45 | Viết mới toàn bộ; `legacy/` chỉ để đọc tham khảo, không import, không sửa |
| D46 | Chỉ Go (gateway + worker làm cả AI), không service Python |
| D47 | Luật tốc độ hỏi–đáp: một lời gọi LLM sinh chữ / câu hỏi, có stream (viết lại câu hỏi đợt 2: xem `RAG_QUERY_REWRITE`; sửa lời văn D47 thuộc #215) |
| D48 | Go 1.27, Node 24, Postgres 18 + pgvector, Redis 8, Next.js 16 + React 19, pnpm, Mailpit |
| D28 | Hệ thiết kế *Red Thread / Academic Instrument* (`docs/design/DESIGN.md`) là thẩm quyền về diện mạo và bố cục |
| D44 | Dữ liệu demo mô phỏng hoàn toàn; không nạp dữ liệu sinh viên thật |
Danh sách đầy đủ: `docs/DECISIONS.md`.

## 4. Luật hay bị quên nhất
- Đỏ là tín hiệu (đang ở đâu / cần làm / đã sửa-xác nhận), không phải nền. Không thẻ KPI, không card lồng card, không gamify.
- Sinh viên không bao giờ thấy: từ kỹ thuật AI (RAG, PII, provider, fallback, trace, confidence), điểm nháp, ghi chú quan sát, nhãn rủi ro của chính mình. Giảng viên không đọc chat riêng của sinh viên khi chưa escalate.
- Chỉ TEACHER xác nhận công thức, công bố, chốt điểm. AI không tự công bố.
- Chỉ token `--ep-*` + primitive ở `frontend/src/shared/`; `bash scripts/ui-antipatterns.sh` phải sạch.
- Không thoả hiệp ngang hàng; góp ý qua `docs/sprints/N/proposals.md`, PM quyết. Ngoại lệ: dev hỏi Tech Lead (`research`) câu hỏi kỹ thuật qua `docs/sprints/N/techlead.md` (`docs/team/RESEARCH.md`).
- Quyển đồ án do `writer` viết ở `~/Documents/EduPilot-thesis/` (ngoài repo, `docs/team/WRITER.md`). Đó là văn bản nộp trường nên mọi số liệu trong `report.md`, QC report, `thesis-notes` phải đúng và có nguồn.
- Không mở subagent (task/agent con) trừ khi PM cho phép: mỗi subagent đọc lại bối cảnh + spec từ đầu, tốn token gấp nhiều lần. Làm tuần tự trong phiên của mình.
- **Chạy test:** Mac không chạy Docker/Colima. Khi PM cho phép chạy test Go, test Go chỉ cần Postgres và Redis chạy được trong `edupilot-thu` trên máy thử theo `MAY-THU.md` nội bộ. Test cần PgBouncer, MinIO hoặc sandbox vẫn chạy trên CI. CI vẫn là cổng merge; ảnh mốc chỉ lấy từ CI Linux. Không dùng lệnh VPS cũ cho máy thử.
- **Giao việc:** dùng `hc` với ID terminal của phiên hiện tại; xem [cú pháp và quy trình](README.md#liên-lạc-trong-đội). BA, dev và QC báo PM, không nhắn trực tiếp cho nhau.
- **Commit và áp bản:** agent commit trong worktree rồi báo SHA, không push. PM đọc diff rồi push. PR có mã cần Tech Lead xác nhận đúng SHA cuối và CI xanh trước khi merge. Dev chỉ áp bản khi PM cho phép.
- **Dữ liệu và khoá:** repo công khai; không đưa địa chỉ IP máy chủ, đường dẫn khoá, secret hay dữ liệu cá nhân vào repo hoặc nhật ký. Cần truy cập thì xem bàn giao nội bộ, không in giá trị bí mật.
- **LLM:** test mặc định dùng `fake`; chỉ chạy với LLM thật khi được phép, trong hạn mức đã giao.

## 5. Mỗi vai đọc gì cho việc hiện tại
| Vai | Đọc |
| --- | --- |
| ba | Kế hoạch sprint hiện tại, `docs/team/BA.md`, US/SRS của feature được giao, `docs/PRD.md`, `docs/FLOWS.md`; nếu đụng chữ hoặc màn hình thì đọc `docs/design/DESIGN.md` và `docs/UX.md`. |
| dev, dev2 | spec `docs/specs/<FEAT>/`, `docs/design/DESIGN.md`, `docs/UX.md`, `docs/ARCHITECTURE.md`, `docs/SYSTEM_DESIGN.md`, nền ở `frontend/src/shared/` |
| qc, qc2 | spec `docs/specs/<FEAT>/`, `docs/design/DESIGN.md` §21–§22, `docs/UX.md` mục 6, `docs/FLOWS.md` (nhánh lỗi) |
| techlead | `docs/team/RESEARCH.md`, đặc tả hoặc diff ở đúng SHA cần review |

## 6. Từ điển nhanh
Hôm nay = trang `/` theo vai · Hộp thư hỗ trợ = ticket escalation · Threads = hỏi đáp công khai, giảng viên Xác nhận / Loại câu trả lời AI · Hồ sơ 360 = trang một sinh viên · Sổ điểm / Công thức điểm = gradebook / scheme trích từ quy chế · Duyệt bài = xem AI chấm nháp rồi quyết · Insights = lỗ hổng kiến thức của lớp · Quan sát AI = observability (chỉ GV/Admin).
