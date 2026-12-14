# Tiến độ

Claude Code: ĐỌC file này đầu mỗi phiên, CẬP NHẬT cuối mỗi phiên. Giữ ngắn; chi tiết nằm trong git log.

## Đang ở đâu
- `origin`: `github.com/kagamikuro1024/EduPilot-v2` (**public**). `main` đã qua Gate P10; đến lượt soát này có đặc tả 11.5/12 và bàn giao QC #51 (`7973e9a8`). Không push lên `old-private`, `old-origin` hay đẩy nhánh cũ `chore/edupilot-v2-docs`, `legacy-main` lên `origin`.
- Lộ trình: **11 sprint + 1.5 + 5.5 + 9.5 chen giữa** (`docs/sprints/ROADMAP.md`). Chạy cuốn chiếu. Mỗi sprint merge xong: `writer` viết phần quyển đồ án, PM + BA review.
- Sprint 9.5 (NFR, bench) merge `main` 2026-11-15: 1.000 bài 1000/1000 qua 9router trong 1,68 h (SLO 3 h đạt); giới hạn ghi ở `docs/sprints/9.5/report.md` (LCP 6/8 route trượt, R1 trích dẫn not_found 5/10, R2/R3 chèn lệnh, decision chat 65/90 lỗi HTTP) → sprint 11 P-11-25.
- Sprint **10.8 — Điểm danh chống gian lận + app Android** (`docs/sprints/10.8/qc/summary.md`): QC ĐẠT 14/14 story (phần kiểm được), D-AS-01…06 đóng, k6 checkin 200 SV/30 s p95 9,6 ms qua PgBouncer, merge `main` 2026-11-15. Không kiểm được: máy Android thật, iPhone. Nợ PR: gọi `attendance.ForgetStudent`, đặt ATTENDANCE_TOKEN_KEY/ATTESTATION_*.
- Trước đó: **10.7 — Làm lại khung giao diện (§23) + bộ màu ĐHBK + landing có chuyển động** (`docs/sprints/10.7/qc/summary.md`): QC ĐẠT ở 8028a1e1 (audit 310 lượt, 191→0 lệch thật), CI xanh 6829cc70, merge `main` 2026-11-15. Quyết định P-107-1…15.
- Trước đó: **10.6 — Harness học từ lần giảng viên sửa (D61/D62)** (`docs/sprints/10.6/qc/summary.md`): 11/11 story PASS, P-106-1…16, merge `main` 2026-11-14, CI xanh @`374e1f8b`. Kiểm chứng KC106 với người chấm mô phỏng (`benchmarks/reports/guidance/kc-2026-11-14/`): n = 35, MAE tổng 1,52 → 0,88 (v1) → 0,66 (v2), so B0 4/4 ĐẠT. Nợ chuyển 10.7: toolbar 390 px, lọc Bài tập, dòng báo Chấm lại, axe landing chập chờn; Nợ sau: dòng tóm tắt «điểm đổi thế nào sau Chấm lại».
- Workflow giữ HF Space cũ thức đã dời vào `legacy/.github/` ở repo mới (repo cũ vẫn tự chạy bản của nó).

## Bảng phase

| Phase | Trạng thái | Bắt đầu | Xong | Cổng nghiệm thu | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| P0 Chuẩn bị | Xong | 2026-10-01 | 2026-10-01 | PASS (`sprints/1/qc/gate-P0.md`) | Viết mới toàn bộ (D45), chỉ Go (D46) |
| PG Nền Go | Xong | 2026-10-01 | 2026-10-03 | PASS (`sprints/2/qc/report-GATE-PG.md`) | Gateway không trạng thái, `--scale gateway=2`, image 9,4 MB |
| PU Nền giao diện | Xong | 2026-10-02 | 2026-10-03 | PASS, LCP có điều kiện (`sprints/3/qc/report-GATE-PU.md`) | Ảnh mốc, axe, Lighthouse CI, `ci/ui-drift` |
| P1 LLM Gateway | Xong | 2026-10-02 | 2026-10-03 | PASS (`sprints/3/qc/report-GATE-P1.md`) | openai-go/v3, Scheduler ba làn, cầu dao; Anthropic chưa ghi replay |
| P2 Lớp học | Xong | 2026-10-03 | 2026-10-04 | ĐẠT CÓ ĐIỀU KIỆN (`sprints/4/qc/report-GATE-P2.md`) | Phiên cookie xoay vòng, nối chỉ bằng email, "Hôm nay", seed API thật; 0 lỗ hổng |
| PE Thi hằng tuần | Xong | 2026-10-08 | 2026-10-10 | ĐẠT CÓ ĐIỀU KIỆN (`sprints/5/qc/report-GATE-PE.md`) | Migration `00006_weekly_exam`; sandbox `go-judge`, hàng chấm kiểu outbox; tự công bố khi đóng; `TestNoAnswerLeak` |
| 5.5 UI panel nổi | Xong | 2026-10-09 | 2026-10-10 | ĐẠT CÓ ĐIỀU KIỆN (`sprints/5.5/qc/report-GATE-UI.md`) | D59 (a): canvas xám ấm + `Panel`; `ui-antipatterns.sh` 22 phép; axe 0 vi phạm; TBT +≤ 6 ms |
| P3 Hai kênh + PII | Xong | 2026-10-10 | 2026-10-11 | ĐẠT (`sprints/6/qc/report-GATE-P3.md`) | Che danh tính một chỗ trong `internal/llm`; E1 recall 0,960, chặn nhầm 0; sự kiện SSE đầu p95 85 ms |
| P4 Escalation + Mail | Xong | 2026-10-13 | 2026-10-16 | ĐẠT (`sprints/7/qc/report-GATE-P4.md`) | Ticket idempotent, chuông qua `/events` nhiều gateway, thư `Message-ID` tất định, SLA T2–T6, kiểm duyệt Threads, kho tri thức |
| P5 CRM + 360 | Xong | 2026-10-13 | 2026-10-16 | ĐẠT (`sprints/7/qc/report-GATE-P5.md`) | Điểm danh một giao dịch + audit, hồ sơ 360 audit mỗi lần mở, at-risk vật chất hoá, heartbeat chỉ Redis, công tắc đo theo lớp |
| P6 Sổ điểm | Xong | 2026-10-31 | 2026-10-31 | ĐẠT kỹ thuật (`sprints/8/qc/gate-P6.md`); tính tay A, B, C của chủ dự án còn nợ | `00016_gradebook`; decimal, không `float64`; AI chỉ trích nháp; snapshot bất biến; MSSV chỉ theo danh sách lớp (#20) |
| P7 Chấm bài | Xong | 2026-10-31 | 2026-11-01 | ĐẠT kỹ thuật (`sprints/9/qc/gate-P7.md`); nợ G7-23 LCP `/assignments/[id]` 4,7 s | `00017_assignments`; chấm mù hai lượt, kiểm bằng mã; thư chỉ tin khi `dmarc=pass`; Teams qua `mock-graph` |
| P8 Tài liệu + Lịch | Xong | 2026-10-10 | 2026-10-11 | ĐẠT (`sprints/6/qc/report-GATE-P8.md`) | `docling-serve` (profile `ingest`), tìm lai RRF + `tsv`, lịch UNION, ICS token băm |
| P9 Luyện đề | QC đạt (smoke hồi quy 25/11: 248 ca, 0 F sau TC-12-16) | 2026-11-12 | 2026-11-24 | `docs/regression/smoke-10.md` (nhánh `qc2/regression`) | `00019_practice`; chấm bằng `quiz` (không LLM); lượt luyện là bản chụp câu; đáp án thi thử chỉ lộ sau nộp; nhập Forms chỉ TEACHER, ghi `QUIZ` không công bố |
| P10 Đánh giá | Xong (Gate P10 25/11) | 2026-11-14 | 2026-11-25 | `DEMO_SCRIPT` hai lượt trên demo (`docs/regression/gate-p10-demo.md`), smoke hồi quy toàn bộ ca cũ sprint 1 → 11 (`docs/regression/smoke-*.md`, nhánh `qc2/regression`); merge `main` PR #3–#6 | E1–E6 (`benchmarks/reports/eval-2026-11-15/`); nhãn người E1/E2/E3/E5 xong (giaovien, 25/11): E1 53/57 → 57/57 sau BA phán, E2 24/24, E3 QWK P1 0,529, E5 dùng được 45 %; persona-eval hoãn (P-11-24) |
| PR Sẵn sàng thí điểm | Chưa | | | | → vạch thí điểm thật |

## Luồng end-to-end (tick khi có spec E2E xanh cho đường chính + một nhánh lỗi)

F1 ☑ (25/11; `account.spec.ts` + `qc-real-f1-account` trên stack, mạo danh MSSV chặn, khoá 10 lần sai theo Retry-After P-11-123 — `docs/regression/flows-tick.md`, nhánh `qc2/regression`) · F2 ☑ (25/11; `class-join.spec.ts` + `qc-real-f2-class` 4/4 + `TestCourseIsolation` + `TestNewTeacherSeesOpenTicketsOfCourse`) · F3 ☑ (sprint 6) · F4 ☑ (sprint 7) · F5 ☑ (sprint 7) · F6 ☑ (sprint 6) · F7 ☑ (sprint 7) · F8 ☑ (sprint 7) · F9 ☑ (sprint 9) · F10 ☑ (sprint 8) · F11 ☑ (sprint 9) · F12 ☑ (sprint 10; E2E `practice.real.spec.ts` + TC-12-15 một mạch, 25/11) · F13 ☑ (sprint 6) · F14 ☑ (25/11; `today.spec.ts` gồm «tài liệu mới» SV + «tin lỗi hẳn» Admin, P-11-122, QC L2.11; nguồn «sao lưu thất bại» thuộc PR) · F15 ☑ (25/11; `settings-llm` / `settings-integrations` / `decision-settings` / `settings-error` + `qc-real-f15-llm`) · F16 ☑ (sprint 11; E2E `audit.spec.ts` + @real 6/6, 24/11) · F17 ☑ (sprint 11; E2E `insights.spec.ts` + @real 14/14 qua LLM thật, 24/11) · F18 ☐ (phase PR: xuất ZIP lớp, nhân bản học kỳ, job giữ dữ liệu chưa có; chỉ có Lưu trữ lớp) · F19 ☑ (sprint 5, `playwright-cli` + e2e)

## Cập nhật 14/12/2026
- Bản đang chạy: `433b6bfb`, migration 00032. #38 dựng câu trả lời điểm bằng Go; #41 tách nguồn mật khẩu quản trị; #43 dùng Jev và cho đổi khoá trên web; #47 bỏ dữ liệu mô phỏng khỏi phiên thật; #48 mở «Tải thêm» ở sáu bảng. Chưa tính các lỗi AI đã đóng trước khi QC đo lại.
- Jev đã bật cho kiểm bài đăng công khai và gắn cờ chèn lệnh khi chấm, trần 3.000 lượt/ngày. `CHAT_ROUTING` chưa bật. Bàn giao ghi 27 lượt đo từ máy chủ: trung vị 123 ms, lâu nhất 177 ms; chưa đo đủ 50 lượt và tải đồng thời.
- Sprint 11.5: đặc tả đã vào `main` (#49), chủ dự án cho code 14/12. BA soát PR-00–15 tại `7973e9a8` ([plan mục 2](sprints/11.5/plan.md#2-soát-mã-trước-khi-code)); chưa nghiệm thu giao diện.
- Sprint 12: dev đã bàn giao 0a để review/CI. **K5 đã chốt:** `main` tại #137 (`6e78e40d`) có migration cuối `00032_llm_provider_daily_call_limit.sql`. Dành `00033` cho **một migration duy nhất của cả Sprint 12**, viết ở đợt 1a. Phase PR lấy số chưa dùng trên `main` khi bắt đầu, không sớm hơn `00034`. Mốc này chỉ chốt số, không tạo hay áp migration.
- Nợ còn mở: kiểm lại 66 câu dữ liệu cá nhân, D2a → 7b → L19 → A3 → L8, kèm L28. Có [AC L28](specs/FEAT-assignments/AC-L28.md) và [AC D2a/A3](specs/FEAT-private-chat-pii/AC-D2a-A3.md). QC giữ bộ kín 60 và 80 câu; lượt lõi 1 đạt 116/153 do agent chấm, chưa có người soát (#51). Chưa có sao lưu ngoài máy; máy chủ dự kiến hết hạn khoảng 12/01/2027.

## Phiên 25/11/2026
- Đã làm: Gate P10 xong — sprint 11 merge `main` (PR #3–#6), `DEMO_SCRIPT` hai lượt trên demo, smoke hồi quy toàn bộ ca cũ sprint 1 → 11 (`docs/regression/`, nhánh `qc2/regression`). Chủ dự án lệnh 25/11 «xanh hết hôm nay»: trả nợ vai DB không superuser (00030), exam.tick (00031), LCP `/assignments/[id]` + `/practice/[id]`; compose chuyển đủ biến + tên image theo project; sửa lỗi mất lượt thử lại của máy chấm code; tách gói `grade` khỏi CI rest-2; 3 ca 10.6 G10-10/12/13 P bằng nhãn tạm QC; F1, F2, F14, F15 tick (nguồn Hôm nay mới P-11-122). Proposals sprint 11 tới P-11-124.
- Nhãn người E1/E2/E3/E5 xong (giaovien, người gán nhãn do chủ dự án chỉ định; báo cáo trên nhánh sprint @52f4c617): E1 đồng ý 53/57 (κ 0,860), 4 bất đồng S6 → BA phán CHẶN, nhãn cuối 57/57; E2 soát 24/24 Đúng; E3 người–AI QWK / MAE / Pearson P1r1 0,529 / 1,196 / 0,825 (n 60), P2r1 0,656 / 0,688 / 0,852 (n 24); E5 duyệt 100 câu trên stack `ep-eval` (VPS): duyệt nguyên 30, sửa nhẹ 15, loại 55 → dùng được 45 %.
- Đang dở: persona-eval hoãn (P-11-24); F18 thuộc phase PR. Stack `ep-eval` trên VPS giữ tới khi chốt đồ án (PM báo dừng).
- Bước kế tiếp cụ thể: dựng lại demo từ `main` (seed trong ngày trình bày — `docs/DEVELOPMENT.md` §5.2), quyển đồ án đợt 2; rồi phase PR (số migration theo mốc K5 ngày 14/12 ở trên; nợ ở mục Nợ).

## Nợ (việc thấy cần nhưng ngoài phạm vi phase)
- **Trước khi nối SMTP thật phải giới hạn miền email hoặc duyệt đăng ký** (13/12/2026): hiện người lạ không xác minh được email nên không gọi được AI; có thư thật là mở đường tạo nhiều tài khoản để vượt hạn mức theo người.
- Giới hạn chung 20 lời gọi LLM / phút chưa chia theo người: vài người hỏi dồn cùng lúc làm người khác phải chờ (13/12/2026).
- **OpenAI: gpt-4o-mini / gpt-4o tắt 14/01/2027**; chuyển sang gpt-6-luna cần xác minh tham số bằng tài liệu chính thức hoặc gọi thử có key (tra 13/12/2026: `developers.openai.com/api/docs/deprecations`).
- **Gemini 3.6 Flash tăng giá gấp đôi từ 01/01/2027:** 0,75 / 3,75 → 1,50 / 7,50 USD mỗi 1 triệu token (19.500 / 97.500 → 39.000 / 195.000 đ, tỉ giá 26.000 [ƯỚC TÍNH]). Khi đó sửa `DEFAULT_MODELS` ở `frontend/src/features/settings/llm/labels.ts` và giá đã nhập ở `/settings/llm`.
- **Claude Haiku 5.5 chưa gọi thử bằng khoá thật:** trần cộng thêm 4096 token cho phần suy nghĩ là trị số mượn của OpenCode Go; đo lại khi có khoá Anthropic.
- 9.1 UX17-8, UX17-9 (`/insights`, `/observability` còn dữ liệu mô phỏng; Admin xem hàng → `audit_log`, lớp chưa có báo cáo) → kiểm khi P10 nối API thật (P-91-15).
- Image object storage lâu dài (đang `pgsty/minio` fork) → lát blob của PG chốt + ghi D mới (proposals #7).
- `typescript` ghim `^5` (typescript-eslint chưa hỗ trợ TS 7).
- GitHub Actions ghim theo major, chưa theo SHA.
- Lịch WORKFLOW §6 chưa điều chỉnh theo D45/D46 — chủ dự án quyết.
- 9 câu hỏi sản phẩm của kịch bản demo (`specs/FEAT-demo-script/QUESTIONS.md`) — chặn P1/P2/P4/P7.
- `thesis-notes/legacy-perf.md` thân bài còn tiếng Anh.
- **Nợ của 9.5 (TL-2, nguồn `docs/sprints/9.5/techlead.md`, DEF-R9.5-06):** TL-2c truy vấn tìm lai nối `documents × content_chunks` không lọc lớp trước khi nối (hiệu năng) → kiểm lại ở PR; TL-2d chat treo ≈ 19 s khi Redis tắt → PR (cầu dao Redis cho đường chat); TL-2e lượt nhúng chạy trong request tạo thread → PR (đưa ra việc nền theo luật 12); TL-2f LCP 6/8 route → xem nợ LCP US-P10-08 bên dưới.
- ~~**Nợ exam.tick (DEF-R7S-EXAMTICK)**~~ **ĐÃ TRẢ 25/11 (hướng B, dev3 `591359c9`, migration `00031`):** lượt tự nộp lỗi (không phải xung đột nộp tay) cộng `finish_failures`; ≥ 5 lần thì `AttemptsDue` bỏ qua, log đúng một dòng (id, không PII); lượt vẫn `IN_PROGRESS`, không đổi tính điểm. QC P trên ep-qc (`gate-p10-demo.md` L2.8).
- **Nợ không gian vectơ (GP10-05, dev 25/11):** hệ thống không lưu mô hình nhúng của từng vectơ (`content_chunks`, `forum_threads.embedding`); đổi tuyến EMBEDDING sau khi đã nạp dữ liệu làm lẫn hai không gian mà không cảnh báo. `forum_threads.embedding` không có đường nhúng lại (chỉ ghi khi NULL); THREAD_KNOWLEDGE chỉ nhúng lại khi nguồn được upsert. Ngưỡng τ gom cụm (0,52), `practiceTau`, `chapterTau` (0,35) phụ thuộc mô hình nhúng. Hướng: cột `embed_model` + job nhúng lại toàn bộ khi đổi tuyến → PR.
- **Nợ chất lượng sinh câu hỏi từ tài liệu (E5, giaovien 25/11; P-11-133; phase PR, KHÔNG làm ở sprint 11):** (a) chủ đề không có trong tài liệu (lô «Làm trơn hàm mũ», «Đo sai số dự báo» ⇢ `QMB12ch6b.pdf`) máy vẫn sinh 20 câu lạc đề → cổng phủ chủ đề, trả «Tài liệu không có nội dung chủ đề này.»; (b) truy xuất lô «Network Security Threats» (141 trang) chỉ lấy trang ≤ 50 dù từ khoá có ở trang 46–119 (đã sửa số 71–103 theo e5.md), và ~45 ý cho 100 câu (14 trùng); (c) 34/100 câu lộ mã trích dẫn nội bộ `[C18]`. Số đo: 55 bỏ / 30 duyệt nguyên / 15 sửa. AC mới: `FEAT-practice` US-P9-03 AC9–AC14, SRS FR-29.
- **Nợ xoá màn mô phỏng (P-11-165):** `Demo*.tsx` (lịch, chat, thư viện, tài liệu, hỏi đáp, số liệu) và các mảnh chỉ chúng dùng không còn phiên thật nào dựng tới; xoá hẳn cùng `frontend/src/mock/` và danh sách miễn ở phép 35 của `ui-antipatterns.sh`.
- **Nợ WebView cũ (P-11-149, phase PR):** app yêu cầu Android System WebView ≥ 64; máy Android 7 chưa từng cập nhật (WebView 51) có thể trắng trang — không có màn chặn native, không chặn cài. Trả khi cần: màn chặn đọc `navigator.userAgent` (Chromium < 64) hiện câu tiếng Việt + hướng dẫn cập nhật WebView qua Play Store.
- **Nợ timeline 8 mục che mất lối vào Điểm danh (qc3 26/11, P-11-137 AC16b; phase PR):** `GET /me/today` cắt `timeline` ở 8 mục (`today/service.go`, `len(out.Timeline) == 8`) nên sinh viên học nhiều lớp có buổi cùng ngày có thể không thấy hàng buổi học mang `checkin_link = true`; lối vào mục «Điểm danh» ở thanh điều hướng / «Thêm» / «Tìm nhanh» vẫn còn. Hai cách trả, chọn một ở phase PR: (a) ưu tiên buổi có `checkin_link` khi cắt (sắp theo thời gian trong nhóm ưu tiên), hoặc (b) ghi rõ giới hạn «tối đa 8 mục» vào AC16 của US-AS-15. Sửa (a) đụng `today/service.go` + test đếm mục; sửa (b) chỉ đụng docs/specs (BA).
- **Nợ dead-letter không chạy lại được (dev 25/11):** không có lệnh admin / endpoint nào chạy lại việc đã dead-letter (`knowledge.sync`…); `RequeueStaleOutbox` chỉ xử lý hàng chưa dead. Nhà cung cấp nhúng quá tải (429) trong lúc nạp ⇒ tri thức thread không có vectơ cho tới khi nguồn được upsert lại. Hướng: `gateway admin replay-dead <topic>` → PR. (Phần «compose không chuyển `KNOWLEDGE_EMBED_TIMEOUT`» đã trả 25/11: dev3 `eaccfc8f` đưa 76 biến vào `x-app-env`, test `TestComposeEveryEnvReachesAService`.)
- ~~**Lighthouse (PM #15 / #14):** `total-blocking-time` của 6 route người dùng đang `warn`…~~ **ĐÃ TRẢ (US-PU-06, sprint 5, #14):** TBT 6 route `error` ở `lighthouserc.json` (mô phỏng, ngưỡng 200 giữ nguyên); LCP `error` 2.500 ms ở `lighthouserc.devtools.json` (throttle thật; mô phỏng không chấm LCP vì sàn ≈ 254 KB JS ở 1,6 Mbps). Hồ sơ: `docs/sprints/5/handoff/dev-US-PU-06.md`, `docs/sprints/5/techlead.md` TL-1 / TL-2. Còn lại: `/dev/ui` giữ `warn`; TBT hai đỉnh (≈ 90 / ≈ 175) do một tác vụ chạy mã khung (`EvaluateScript` ≈ 230 ms ở 12×) rơi trong hay ngoài cửa sổ FCP → TTI.
- **Nợ của PE (US-PE-09, AC10):** (1) máy chấm code dùng chung host với gateway/worker → tách máy sandbox — PR; (2) precompiled header cho `<bits/stdc++.h>` (cắt thời gian biên dịch ~1 s/lần) — chưa làm; (3) checker tuỳ chỉnh (hiện chỉ `EXACT` / `TOKENS` / `FLOAT_EPS`) — chưa làm; (4) xoá lần `RUN` cũ và `exam_events` theo hạn giữ — PR (retention); (5) nối điểm bài thi vào sổ điểm — P6; (6) chat riêng tôn trọng khoá trong giờ thi (PE mới có cổng thử `/_test/exam/chat-gate`; chat riêng thật chưa có) — P3; (7) amd64 seccomp của judge chưa thử (dev chạy `-no-seccomp` trên Colima arm64); (8) `BlobReader` của judge chưa nối (test lớn > 64 KiB đọc qua worker); (9) đo p95 cuộn 1.000 dòng ở bảng điểm và `docker compose logs | grep CANARY` chưa chạy; (10) ảnh mốc `visual` chưa tái tạo cho màn PE; (11) `@real` e2e chỉ chạy qua `check-exam-seed.mjs demo` (không có lượt UI thật).
- **Nợ của 5.5:** `Dialog` đang đóng nằm trong DOM của Panel → đưa ra portal (Q-QC-UI04-2); chữ nút chính Admin (Q-QC-UI06-1); `audit-login.mjs` bốn vai + `lhci` ở máy QC chưa chạy; "Lớp cần chú ý" (P5) và "Tiếp tục học" (P3 / P9) hiện khi phase đó có hình dữ liệu (#2).
- **Nợ của sprint 7:**
  - Ép provider lỗi / quá tải theo intent trên stack thật chưa làm được (TC BLOCKED P4-01, P4-05, P4-06, P5-05; chỉ kiểm bằng test Go).
  - TL-3 (a): đếm truy vấn thay phép đo thời gian cho `TestJoinFailureTimingEqualized`; chạy Go đúng quy trình bằng `scripts/go-test-all.sh`.
  - Lighthouse simulate: TBT đuôi dài trên runner (đã tăng `numberOfRuns` 5); gói `mock/*` ≈ 17,8 KB còn bị prefetch tới khi hết màn mock (D51).
  - `TestMaskConcurrentSameSession`: sửa phòng thủ (#36), chưa có bằng chứng nguyên nhân.
  - At-risk chưa có tín hiệu điểm (neo `GRADE` chờ P6). Chủ dự án chưa bấm giờ điểm danh trên điện thoại thật.
  - Luật chữ trên UI (#42): đã xoá 6 câu ở màn sprint 7 và `/class/settings`, `/settings`; các màn cũ `/settings/llm`, `/settings/integrations`, khối bảo mật `/settings` còn câu mô tả dưới tiêu đề — quét một lượt ở sprint 8 (`docs/sprints/7/handoff/dev-PM-42.md`).
- **Nợ của sprint 8 + 9:**
  - ~~**LCP `/assignments/[id]` và `/practice/[id]` (US-P10-08 AC6, TC-08-02, TC-12-17, DEF-R10S-20)**~~ **ĐÃ TRẢ 25/11 (dev2 `76c74a83`, `ac0f52b9`, `f2ffcff7`; không đụng auth):** mã nội tuyến `shared/data/earlyPaint.ts` dùng token của lần làm mới sớm (chỉ trong closure) gọi đúng một GET dữ liệu đầu trang khi URL có `?course=`, điền chữ vào PreShell trước hydrate; tải sớm phông latin-ext. Lighthouse CI devtools, trung vị 3 lượt: `/assignments/[id]` 4.834 → 1.937 ms, `/practice/[id]` 5.053 → 1.997 ms; hai URL đã vào `lighthouserc.devtools.json` + `ci.yml`. Giới hạn đã biết: (1) URL trần không `?course=` (mọi liên kết trong app đều mang `?course=`) vẫn chậm như cũ — QC đo `/practice/[id]` trần ≈ 5,4 s; (2) `/practice/[id]?course=` có hai GET (GET sớm chỉ đọc + GET của khung thật cần `X-Practice-Tab` và mốc đồng hồ thi), `/assignments/[id]` dùng lại GET sớm (một GET). QC: `gate-p10-demo.md` L2.9.
  - Chủ dự án chưa tự tính tay A, B, C (G6-30), chưa làm "Bạn tự kiểm" P7 — để sau (chủ dự án 2026-11-14). `golang.org/x/text` và các mục [ĐIỂM] sprint 9: **đã duyệt 2026-11-14**.
  - Tải 200 bài chấm cùng lúc → P10 (`seed-t1`); chưa kiểm trên stack: `kill -9` worker giữa hai lượt, Redis dừng 70 s, Teams hết thời gian thật; `grading.batch` mồ côi khi Redis mất ánh xạ lô.
  - Compose production đặt `TEAMS_ENABLED=false` (PR); bước CI kiểm danh sách thư viện cho phép; `/students` chưa có cột điểm; xuất XLSX mẫu cột cố định; chưa đo độ chính xác LLM thật (trích công thức, chấm bài).
  - Ghi nhận thấp của QC sprint 8: BUG-P6-02-1, BUG-P6-05-1, BUG-P6-08-1, BUG-P6-08-2 (`data-layer.spec` chập chờn).
- **Nợ của sprint 6:**
  - Chưa ép được với provider giả: `OVERLOADED` / quá hạn che (TC-49/50 P3-02, TC-26 P3-05); chưa đo lại 3G chậm.
  - Nhiều test còn dùng `pgxpool.New` mặc định thay vì `RuntimePool`, nên lỗi PgBouncer có thể ẩn.
  - ~~Vai DB gateway / worker là superuser~~ **ĐÃ TRẢ 25/11 (DEF-R6-01, dev `3f332fb3`, `ea0cf217`, migration `00030`, P-11-121):** gateway / worker nối bằng `edupilot_app` (NOSUPERUSER NOBYPASSRLS, không chủ bảng, không CREATE); migrate dùng vai chủ; `APP_DB_PASSWORD`. QC TC-P3-01-49 P + nâng volume cũ 29 → 31 P (L2.8).
  - Báo upstream lỗi `docling_parse` arm64.
  - TL-CI #3, #5 (sprint 7).
  - Thu hồi chia sẻ tài liệu (TLR-5 P8); "nạp lại tri thức đã xác nhận" (P4); tài liệu mới trên "Hôm nay".
  - E1 nên có người ngoài đội soạn thêm mẫu.
- ~~**PRD / DECISIONS chữ cũ:** `PRD.md` §2 còn sandbox ngoài phạm vi; D3~~ **Đã vá ở sprint 6** (proposals #1, #3).
- Caddy: upstream tĩnh + `health_uri` khi số bản gateway cố định (P10/PR, sprint 2 #3).
- **Nguồn việc của "Hôm nay" mà phase sau phải đăng ký (US-P2-11, SRS 4.7 bảng bậc):** P4 `TICKET` (10), thread; P5 điểm danh, `STUDENT_ATTENTION` (95) + "Lớp cần chú ý"; P6 `GRADE_SCHEME_UNCONFIRMED` (70); P7 hạn nộp, `GRADING_REVIEW` (30), `APPEAL` (20), `UNMATCHED_SUBMISSION` (60); P9 `QUESTION_REVIEW` (90), QUIZ; P10 insight. **Đã đăng ký ở sprint 6:** `AI_CONFIRM` (50, P3, proposals #5) và `continue[]` của sinh viên (P3). Mỗi phase gọi `today.Aggregator.Register(provider)` ở `today.NewService` và thêm Kind vào `allowed` (bộ lọc theo vai).

## Ánh xạ migration
| Số goose | Tên | Phase |
| --- | --- | --- |
| 00001 | pg_platform | PG |
| 00002 | llm | P1 |
| 00003 | course_foundation | P2 |
| 00004 | auth_hardening | P2 |
| 00005 | vn_fold | P2 |
| 00006 | weekly_exam | PE (US-PE-01) |
| 00007 | chat_threads | P3 (US-P3-01) |
| 00008 | privacy | P3 (US-P3-01) |
| 00010 | chunk_search | P8 (US-P8-01, cột `content_chunks.tsv`) |
| 00011 | calendar | P8 (US-P8-03; số 00009 bỏ trống, proposals #13) |
| 00012 | escalation_notify | P4 (US-P4-01; số `00007` trong phase file đã bị `chat_threads` dùng) |
| 00013 | crm | P5 (US-P5-01; số `00008` trong phase file đã bị `privacy` dùng; proposals #5) |
| 00014 | forum_ai_regen | P4 (US-P4-06; proposals #25) |
| 00015 | observation | P5 (US-P5-03; số `00009` trong phase file; proposals #5, #25) |
| 00016 | gradebook | P6 (US-P6-01; lược đồ khác ARCHITECTURE §4 theo proposals #3 + 4 bổ sung Tech Lead) |
| 00017 | assignments | P7 (US-P7-01; gộp `integration_configs`, `mail_inbound`, `grade_appeals`; số `00018` không dùng; proposals sprint 9 #2) |
| 00032 | llm_provider_daily_call_limit | 12 (P-11-163) |

## Việc chỉ chủ dự án làm được
- [x] API key ≥ 2 provider LLM (OpenAI + Gemini, 2026-10-03; nên xoay khoá vì đã dán trong chat, đặt trần chi phí)
- [ ] Hỏi thầy hướng dẫn về D4 (trước tuần 4)
- [ ] Hộp thư thử + app password cho IMAP/SMTP (trước P7)
- [ ] Quy chế môn học thật (trước P6, nếu có)
- [ ] Chấm tay ≥ 60 bài theo rubric (bắt đầu ở P7, xong trước P10)
- [ ] Duyệt 100 câu hỏi AI sinh, ghi tỷ lệ (P9)
- [ ] VPS hoặc máy demo (trước P10)
- [ ] Gặp trường về pháp lý dữ liệu cá nhân, hạ tầng, mail, LLM được phép (trước PR; bắt đầu hỏi từ sớm)
- [ ] 2 người ngoài dự án dùng thử (PR)
- [ ] Tải zip template ĐATN "Định hướng ứng dụng (Tiếng Việt)" từ Overleaf về `~/Downloads`; cài MacTeX (`brew install --cask mactex-no-gui`, cần mật khẩu máy) — cho `writer`
- [ ] Quyết lịch sau D45 (lùi vạch bảo vệ hay cắt) — trước sprint 2
