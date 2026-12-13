package contract

// Exemption là một cặp (thao tác, status) được khai báo trong spec nhưng KHÔNG thể sinh ra bằng test ở PG.
// Mỗi mục phải có lý do rõ ràng; QC đọc tệp này như artefact hợp đồng (US-PG-06 AC5).
type Exemption struct {
	Operation string // "METHOD /đường-dẫn" của spec
	Status    int
	Reason    string
}

// Exemptions: mọi status khai báo đều được gọi thật bởi `scenarios_test.go`, trừ các mục dưới đây.
// Khi một phase sau khai báo status không thể sinh ra trong test (ví dụ 503 khi kéo sập hạ tầng thật), thêm vào đây kèm lý do.
func Exemptions() []Exemption {
	return []Exemption{
		{"POST /api/v1/courses/{id}/assignments/{aid}/grade-all", 503, "503 chỉ khi Redis chết (Idempotency-Key fail-closed, SRS 6.6, P-11-70); không kéo sập Redis dùng chung của bộ hợp đồng. Hành vi được `httpapi.TestIdempotency_RedisDown_FailClosed` kiểm (503 SERVICE_UNAVAILABLE + Retry-After, handler không chạy)."},
		{"GET /api/v1/me/today", 504, "Quá hạn yêu cầu chỉ sinh ra khi DB chậm thật; hành vi được `today.TestTodayDeadline504` kiểm bằng ngữ cảnh đã hết hạn."},
		{"GET /api/v1/courses/{id}/today", 504, "Như trên: `today.TestTodayDeadline504`."},
		{"GET /api/v1/me/today", 304, "304 không có thân; ETag / If-None-Match được `today.TestTodayETag` kiểm."},
		{"GET /api/v1/courses/{id}/today", 304, "Như trên: `today.TestTodayETag`."},
		{"GET /api/v1/courses/{id}", 503, "Guard trả 503 khi tra `enrollments` lỗi; không kéo sập Postgres dùng chung của bộ contract. Hành vi được `auth.TestGuardResolverError503` kiểm bằng resolver lỗi."},
		{"PUT /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/answers", 429, "Giới hạn 240 lần lưu / phút / lượt: không gọi 240 lần trong kịch bản hợp đồng; hành vi được `exam.TestSaveRateLimit` kiểm (cấu hình nhỏ)."},
		{"PUT /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/code/{itemId}/draft", 429, "Bản nháp dùng chung hạn mức 240 lần / phút / lượt với câu trả lời: không gọi 240 lần trong kịch bản hợp đồng; hành vi được `exam.TestSaveRateLimit` kiểm."},
		{"GET /api/v1/me/exam-lock", 503, "503 chỉ khi Redis và Postgres cùng lỗi (người gọi coi như bị khoá); hành vi được `exam.TestLockerBothDownDeniesChat` kiểm."},
		{"PUT /api/v1/courses/{id}/exams/{eid}/items/{itemId}/override", 202, "202 chỉ khi bài có > 200 lượt GRADED (tính lại ở việc nền); đường 200 được kịch bản gọi, đường 202 do `exam.TestOverrideLargeUsesJob` kiểm."},
		{"GET /api/v1/courses/{id}/exams/{eid}/results.csv", 422, "EXPORT_TOO_LARGE chỉ khi lớp > 5.000 sinh viên (thực tế sĩ số ≤ 1.000); `exam.TestCSVOver5000Rejected` kiểm bằng hạ trần."},
		{"POST /api/v1/courses/{id}/threads/{tid}/report", 429, "Hạn mức 20 báo cáo / giờ / người: không gọi 21 lần trong kịch bản hợp đồng; `thread.TestReportRateLimit` kiểm bằng hạ ngưỡng."},
		{"POST /api/v1/courses/{id}/posts/{pid}/report", 429, "Như trên: `thread.TestReportRateLimit`."},
		{"POST /api/v1/courses/{id}/threads", 503, "503 POST_CHECK_UNAVAILABLE cần bật cổng decision và làm cả hai nhà cung cấp lỗi, ảnh hưởng kịch bản khác; `contract.TestCascadeThreadsHTTP` (c) gọi thật bốn đường và kiểm mã, không lưu bài."},
		{"POST /api/v1/courses/{id}/threads/{tid}/posts", 503, "Như trên: `contract.TestCascadeThreadsHTTP` (c)."},
		{"PUT /api/v1/courses/{id}/threads/{tid}", 503, "Như trên: `contract.TestCascadeThreadsHTTP` (c)."},
		{"PUT /api/v1/courses/{id}/posts/{pid}", 503, "Như trên: `contract.TestCascadeThreadsHTTP` (c)."},
		{"PUT /api/v1/courses/{id}/sessions/{sid}/attendance", 503, "503 chỉ khi DB không dùng được giữa lúc lưu; không kéo sập Postgres dùng chung của bộ hợp đồng. `crm.TestPutGridDBDownAtomic` kiểm 503 và không ghi nửa chừng bằng pool đã đóng."},
		{"POST /api/v1/courses/{id}/students/{uid}/ai-summary", 503, "Cần provider chết / quá tải: `crm.TestAISummaryLLMDown503` kiểm với LLM giả báo lỗi; đường 200 đi qua llm.Gateway thật + provider giả ở kịch bản này và `crm.TestAISummaryThroughRealGateway`."},
		{"PATCH /api/v1/courses/{id}/documents/{docId}/chunks/{chunkId}", 503, "503 chỉ khi nhúng lỗi; bộ hợp đồng chạy nhà cung cấp `fake` luôn nhúng được. `document.TestEditChunkEmbedFailureKeepsOld` kiểm 503 + giữ nguyên đoạn cũ bằng hàm nhúng lỗi."},
		{"POST /api/v1/courses/{id}/questions/extract", 429, "Trần 5 việc / lớp / giờ cần 6 lần xếp việc trong cùng một giờ; `practice.TestJobLimitsPerCourse` kiểm 429 + Retry-After và việc thứ 6 không được xếp (P-10-8 F3)."},
		{"POST /api/v1/courses/{id}/questions/generate", 429, "Như extract: `practice.TestJobLimitsPerCourse` (P-10-8 F3)."},
		{"POST /api/v1/courses/{id}/practice/attempts/{aid}/items/{itemId}/explain", 429, "Trần 30 lượt cần LLM / giờ / sinh viên cần 31 lần gọi; `practice.TestExplainRateLimit` kiểm 429 + Retry-After trước khi mở luồng (P-10-8 F4)."},
		{"POST /api/v1/courses/{id}/practice/attempts/{aid}/items/{itemId}/feedback", 200, "Nhận xét cần LLM trả đúng schema nhận xét; nhà cung cấp `fake` của bộ hợp đồng không có bản ghi đó. `practice.TestEssayFeedback` kiểm 200 với LLM giả có schema."},
		{"POST /api/v1/courses/{id}/practice/attempts/{aid}/items/{itemId}/feedback", 429, "Hạn mức 10 lần / giờ / sinh viên cần 11 lời gọi LLM; `practice.TestEssayFeedback` kiểm 429 và không tốn lời gọi."},
		{"POST /api/v1/courses/{id}/practice/attempts/{aid}/items/{itemId}/feedback", 503, "503 khi LLM lỗi / sai schema; kịch bản hợp đồng dùng `fake` nên không dựng được lỗi có kiểm soát."},
		{"POST /api/v1/me/devices", 200, "Cần chuỗi Key Attestation thật còn hạn (chuỗi Google sống ~9 ngày) nên không dựng được trong bộ hợp đồng; `attest.TestAttestRealChains` đăng ký lại cùng khoá → Created=false (200) với chuỗi thật của github.com/android/keyattestation và đồng hồ giả."},
		{"POST /api/v1/me/devices", 201, "Như trên: `attest.TestAttestRealChains` kiểm đường tạo mới (201)."},
		{"POST /api/v1/me/devices", 503, "503 ATTESTATION_UNAVAILABLE chỉ khi không tải được danh sách thu hồi của Google và chưa có bản đệm; `attest.TestAttestRevocation` dựng bằng máy chủ giả."},
	}
}

// IsExempt cho biết (thao tác, status) có được miễn không.
func IsExempt(operation string, status int) bool {
	for _, e := range Exemptions() {
		if e.Operation == operation && e.Status == status && e.Reason != "" {
			return true
		}
	}
	return false
}
