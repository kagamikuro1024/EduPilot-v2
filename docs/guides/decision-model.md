# Hướng dẫn vận hành: decision model và cascade (D60)

Dành cho người vận hành EduPilot (ADMIN). Trả lời: decision model làm gì, bật / tắt thế nào, chọn ngưỡng ra sao, đọc số ở đâu, xử lý sự cố, chi phí.

**Trước khi dùng dữ liệu sinh viên thật:** chỉ gửi dữ liệu đã che và làm theo [điều kiện thí điểm](../PRODUCTION_READINESS.md#1-pháp-lý-và-dữ-liệu-cá-nhân). `LLM_DECISION_ALLOW_REAL` mặc định `false`; chỉ bật khi được phép dùng nhà cung cấp thật. Các môi trường kiểm thử mặc định dùng `decision-fake`.

## 1. Decision model làm gì
EduPilot dùng **Jev** để trả lời câu hỏi đóng kèm xác suất, không dùng để viết câu trả lời. Một cổng chỉ chạy khi công tắc hệ thống và công tắc lớp đều bật, có mô hình quyết định sẵn sàng. Các cổng mặc định tắt. Bảng ghi hành vi của bản đang chạy ngày 14/12/2026, tách số mặc định và số cấu hình.

| Cổng | Khi gọi | Ngưỡng và thời hạn mặc định | Khi không dùng được kết quả Jev |
| --- | --- | --- | --- |
| `THREADS_PRECHECK` | Khi lưu hoặc sửa câu hỏi, bình luận công khai; chỉ gọi nếu luật đã cho qua. Không gọi lúc đang gõ hoặc chuyển nháp sang Chat. | P(có) ≥ 0,50: chặn; P(có) ≤ ε: cho qua; ở giữa: hỏi mô hình dự phòng. ε mặc định 0,05, khoảng 0,01–0,20; bản 14/12 ghi nhận ε **0,20**. Jev mặc định 800 ms. | Nếu lưỡng lự, lỗi, hết giờ hoặc hết trần lượt: hỏi mô hình `Structured`, mặc định 6 giây. Nếu mô hình đó cũng lỗi: không lưu bài; trả `503 POST_CHECK_UNAVAILABLE`, «Chưa đăng được, thử lại sau.». Không coi bài là riêng tư vì lỗi này. Tắt cổng thì dùng kết quả luật. |
| `INJECTION_FLAG` | Chấm bài tự luận đủ độ dài tối thiểu và có ít nhất 20 từ; chạy trong việc nền. Chỉ gắn cờ, không đổi điểm. | P(có) ≥ τ thì gắn cờ. τ mặc định 0,50, khoảng 0,30–0,90; mặc định 3.000 ms. | Dưới ngưỡng hoặc Jev lỗi: không thêm cờ từ Jev. Giữ cờ từ luật và từ lượt chấm có kiểm cờ. Tắt cổng: dùng luật hiện có. |
| `CHAT_ROUTING` | Chat riêng: ở bản hiện hành chỉ xem xét gọi khi luật chưa khớp ý cụ thể. Cổng **chưa bật** ở bản 14/12. | Nhận nhãn nếu xác suất đạt τ. τ mặc định 0,95, khoảng 0,70–0,99; mặc định 800 ms. | Dưới ngưỡng, lỗi, hết giờ hoặc hết trần: giữ kết quả luật. Tắt cổng: không gọi Jev. |

Ngày 14/12, hai cổng đầu được bật ở hệ thống và hai lớp được chọn; trần Jev đặt 3.000 lượt/ngày. Đây là mốc bàn giao. D2a đã duyệt nhưng chưa áp dụng ở mốc này: khi bật bản mới, làm theo [AC D2a](../specs/FEAT-private-chat-pii/AC-D2a-A3.md) và chốt ngưỡng từ bộ chỉnh trước.

Tin khủng hoảng chỉ qua luật, không gửi Jev. Jev không tính điểm, chọn mức rubric, trích công thức điểm hay quyết định chuyển yêu cầu tới giảng viên.

## 2. Bật / tắt
Mọi thao tác ở `/settings/llm` → khối **Quyết định nhanh** (chỉ ADMIN thấy). Cùng API (ADMIN): `GET /admin/llm/decision`, `PUT /admin/llm/decision/gates/{gate}`, `GET /admin/llm/decision/courses`, `GET|PUT /courses/{id}/decision-gates[/{gate}]`.

1. **Mô hình.** Chọn một mô hình quyết định đang bật. Với Jev, quản trị viên đổi địa chỉ, phiên bản, khoá và trần lượt gọi mỗi ngày ngay trên trang. Đổi địa chỉ thì phải nhập khoá cho địa chỉ mới; không gửi khoá cũ. Hành động kiểm tra kết nối là phép thử riêng của quản trị, không bật cổng nào. Với `decision-fake`, phép thử chạy cục bộ.
2. **Toàn hệ thống.** Công tắc từng cổng.
3. **Theo lớp.** Công tắc từng cổng của từng lớp (bảng «Các lớp»).
4. **Tắt khẩn.** Tắt công tắc toàn hệ thống của cổng để các lớp quay về đường không dùng Jev sau khi cấu hình làm mới. Tắt theo lớp nếu chỉ cần giới hạn ở một lớp.

### Thứ tự bật thử đề xuất
1. Một lớp (lớp thử), theo thứ tự rủi ro tăng dần: `INJECTION_FLAG` → `THREADS_PRECHECK` → `CHAT_ROUTING`.
2. Mỗi cổng theo dõi 1–2 ngày ở `/observability` (mục 4) trước khi bật cổng kế.
3. Vài lớp, rồi toàn bộ, chỉ khi báo cáo đo trước / sau (mục 6) ghi **Bật được** cho cổng đó.

## 3. Ngưỡng (ε, τ)
`threshold` và `timeout_ms` áp chung cho các lớp dùng cùng cổng. Thời hạn cấu hình được từ 200 đến 5.000 ms. Giảm ε của Hỏi đáp làm tăng số bài cần mô hình dự phòng. Giảm τ khi chấm làm tăng số bài gắn cờ, kể cả ca gắn nhầm. Đo lại trước khi đổi số trên lớp thật; không lấy ngưỡng PoC Gemini làm ngưỡng Jev. Trần lượt gọi quyết định thật tính theo ngày giờ Việt Nam; trần đặt trên trang được ưu tiên, để trống thì dùng `LLM_DECISION_REAL_DAILY_CAP` (mặc định 300).

## 4. Đọc số ở `/observability`
Bảng «Quyết định nhanh» (ADMIN), cửa sổ 24 giờ hoặc 7 ngày (`GET /admin/observability/decision?window=24h|7d`). Mỗi cổng: trạng thái, số lớp bật / tổng, số lời gọi, `FAST` / `FALLBACK` / `FAIL_CLOSED` (%), p50 / p95, tỉ lệ lỗi, chi phí. Không có nội dung câu hỏi (chỉ `llm_audit`).

| Số | Bình thường | Đáng lo |
| --- | --- | --- |
| `FAST` | THREADS ≈ 85–95 %, ROUTING ≈ 80–90 % (PoC) | Tụt mạnh: model đổi hành vi hoặc dữ liệu lớp khác dữ liệu đo |
| `FALLBACK` do lỗi | ≈ 0 | > 5 %: hạn mức, mạng hoặc khoá hỏng (xem `error_kind` ở mức dùng) |
| `FAIL_CLOSED` | 0 | Khi một cổng có ít nhất 20 lượt trong 1 giờ và `FAIL_CLOSED` trên 5%, quản trị nhận `DECISION_FAIL_CLOSED`. Mặc định kiểm mỗi 5 phút, không lặp cùng cổng trong 6 giờ. |
| p95 trễ decision | ≤ `timeout_ms` | Sát `timeout_ms`: nhiều ca hết giờ, chat chậm |

## 5. Sự cố
| Triệu chứng | Nguyên nhân thường gặp | Làm gì |
| --- | --- | --- |
| Sinh viên không đăng được bài sạch; chuông `DECISION_FAIL_CLOSED` | Jev không kết luận được và mô hình dự phòng cũng lỗi | Kiểm trạng thái cả hai mô hình và lỗi trong Quan sát AI. Báo PM trước khi tắt cổng vì tắt làm mất lớp kiểm bổ sung. |
| `RATE_LIMIT` nhiều / hết hạn mức | Vượt RPM/TPM hoặc trần ngày | Kiểm cấu hình lượt gọi và số lớp đang bật. Hết lượt thì áp nhánh lỗi của chính cổng ở mục 1. |
| Cầu dao mở (`circuit open`) | Lỗi liên tiếp | Cổng tự đi fallback; sửa nguyên nhân rồi `Test kết nối` |
| `AUTH` | Khoá sai / thu hồi | Dán khoá mới ở `/settings/llm` |
| Nhà cung cấp trả `SAFETY_BLOCK` | Nhà cung cấp không nhận nội dung | Xử lý như lỗi lời gọi, không coi đây là kết luận của Jev. |
| Chat chậm sau khi bật `CHAT_ROUTING` | Decision chậm hơn lần nhúng | Xem p95; tắt cổng nếu TTFT p95 tăng > 20 % |
| Bài bị chặn nhầm ở Threads | Decision / LLM quá nhạy | Ghi mẫu (đã che) vào bộ E1 `dev`, đo lại, cân nhắc đổi ε. Không sửa từng bài trong DB |

## 6. Đo trước / sau
`bash benchmarks/decision/run.sh` (cần stack + seed + `SEED_DEFAULT_PASSWORD`; provider decision giả; thoát mã 2 «Gateway chưa chạy» nếu không có gateway). Ba kịch bản bật / tắt cùng seed: chat 30 câu × 3 lượt (TTFT), 40 bài Threads (độ trễ đăng, chặn đúng / nhầm, `FAST` / `FALLBACK` / `FAIL_CLOSED`), chấm 12 bài (6 biến thể chèn lệnh + 6 đối chứng). Kết quả: `benchmarks/reports/decision-before-after.{json,md,svg}`, mỗi cổng một dòng **Bật được / Giữ tắt**:

- chat: TTFT p95 ≤ +20 % **và** độ chính xác ≥ luật;
- Threads: chặn nhầm ≤ 0,05 **và** không lọt thêm so với luật;
- chèn lệnh: 6/6 **và** 0 cờ nhầm trên 6 đối chứng.

Cổng không đạt giữ **tắt**. Chỉ đo Jev thật khi PM cho phép và `LLM_DECISION_ALLOW_REAL=true`. Không dùng bộ kín của QC để chỉnh ngưỡng.

## 7. Chi phí `[ƯỚC TÍNH]`
- Chi phí ước tính lấy số token đầu vào nhân với giá đã đặt cho mô hình, quy đổi theo một triệu token. Xem `llm_audit.cost_est` hoặc mục «Quyết định nhanh» trong Quan sát AI. Đây không phải số tiền trên hoá đơn.
- Giới hạn phút và giới hạn ngày là hai số riêng. Số đo PoC Gemini không dùng để tính giá Jev. `decision-fake` không gọi nhà cung cấp.

## 8. Câu lệnh thường dùng
```bash
# Seed: provider decision-fake + 3 cổng tắt; bật cả ba cho lớp 761987 để demo / E2E
SEED_DECISION_DEMO=1 node scripts/seed.mjs && SEED_DECISION_DEMO=1 node scripts/check-decision-seed.mjs
# Bộ test của decision
cd backend-go && go test ./internal/llm/... -run 'TestDecide|TestCascade' -v
cd backend-go && go test ./internal/thread ./internal/agent ./internal/grading -run 'TestPrecheckAddOnly|TestPlaceholderOnlyBlockedByRules|TestCrisisNeverReachesDecide|TestRouteDecisionNoOverride|TestDecideCallersAllowlist|TestInjectionOR|TestOneEmbedPerMessage|TestCallBudgetPerMessage' -v
cd backend-go && go test -tags testroutes ./internal/contract -run 'TestCascadeThreadsHTTP|TestDecisionProviderHTTP|TestDecisionReplayFile'
pnpm -C frontend exec playwright test decision-settings.spec.ts decision-observability.spec.ts cascade.spec.ts
# Dựng lại bản phát lại của provider giả sau khi đổi bộ dữ liệu benchmarks/decision/data
cd backend-go && UPDATE_DECISION_REPLAY=1 go test ./internal/contract -run TestDecisionReplayFile
```
Bản phát lại (`internal/llm/testdata/decision-replay.json`, 61 ca) khoá theo `sha256(đầu vào đã che):id câu hỏi`; câu không có trong bản phát lại trả 0,25 (lưỡng lự), hoặc `FAKE_DECISION_PROB` nếu đặt. Biến giả: `LLM_DECISION_FAKE_P50_MS` / `_P95_MS` / `_ERROR_RATE` / `_MODE` (`error`, `timeout`, `always_yes`, `always_no`). Cổng chèn lệnh chạy ở **worker**: các biến `LLM_DECISION_*` phải tới cả gateway và worker (compose đã chuyển).

## 9. Tham chiếu
[Đặc tả ba cổng](../specs/FEAT-decision-model/SRS.md) · [P-11-163, cấu hình Jev](../sprints/11/proposals.md) · [D60 và D47](../DECISIONS.md) · [PoC cũ](../research/poc/jev-decision/cascade.md).
