package contract

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/google/uuid"
)

func loadBoth(t *testing.T) (prod, test *Spec) {
	t.Helper()
	ctx := context.Background()
	prod, err := Load(ctx, ProdSpecPath())
	if err != nil {
		t.Fatalf("%v", err)
	}
	test, err = Load(ctx, TestSpecPath())
	if err != nil {
		t.Fatalf("%v", err)
	}
	return prod, test
}

// AC1: hai tệp nạp được, Validate được, cùng một phiên bản `openapi:` và khai báo đủ operationId.
func TestSpec_LoadsAndValidates(t *testing.T) {
	prod, test := loadBoth(t)
	if prod.Doc.OpenAPI != test.Doc.OpenAPI {
		t.Fatalf("hai tệp phải cùng phiên bản openapi: %q ≠ %q", prod.Doc.OpenAPI, test.Doc.OpenAPI)
	}
	for _, s := range []*Spec{prod, test} {
		ids := map[string]string{}
		for _, o := range s.Operations() {
			if o.ID == "" {
				t.Errorf("%s: %s thiếu operationId", s.File, o.Key())
			}
			if prev, dup := ids[o.ID]; dup {
				t.Errorf("operationId %q trùng giữa %s và %s", o.ID, prev, o.Key())
			}
			ids[o.ID] = o.Key()
		}
	}
	// Cả hai tệp là 3.1: cấm từ khoá `nullable` của 3.0 (kin-openapi không bắt, null vẫn lọt — dùng `type: [x, "null"]`).
	for _, p := range []string{ProdSpecPath(), TestSpecPath()} {
		raw, err := os.ReadFile(p)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(raw), "nullable:") {
			t.Errorf("%s dùng `nullable:` (cú pháp 3.0) trong tệp 3.1", p)
		}
	}
	// AC2: openapi.yaml không chứa route thử.
	for _, o := range prod.Operations() {
		if strings.Contains(o.Path, "_test") {
			t.Errorf("openapi.yaml không được chứa route thử: %s", o.Key())
		}
	}
	if hasTestRoutes {
		// 5 thao tác của PG + 13 thao tác của API cấu hình LLM (FEAT-llm-gateway SRS 6.2) + 3 thao tác phiên (US-P2-02) + 3 thao tác đăng ký / xác minh (US-P2-03).
		if n := len(prod.Operations()); n != 350 { // S26: +5 API thảo luận; + 1 API lớp của lượt luyện (DEF-R10S-20); + 12 API điểm danh tự điểm danh (SRS FEAT-attendance-selfcheck 6, 10.8); + 4 API quan sát AI (US-P10-01..03: summary, requests, open, tổng hợp lớp); // 8 API «Lưu ý chấm» (SRS FEAT-grading-guidance 6 #1–#8, L2 + L4) + 1 câu tương tự lúc soạn (#10, L5; còn lại thêm theo từng lát) + 6 API decision model (SRS FEAT-decision-model 6: 5 cấu hình + 1 quan sát) + 16 luyện đề (+ 2 nhập Forms US-P9-11) / trích / sinh / duyệt hàng loạt (US-P9-02…09) + 69 (P2) + 16 ngân hàng câu hỏi (US-PE-03) + 11 bài thi (US-PE-04) + 6 lượt làm (US-PE-05) + 6 bài code (US-PE-06) + 7 liêm chính (US-PE-07) + 11 kết quả / phúc khảo (US-PE-08) + 5 tài liệu (US-P8-01) + 10 chat riêng (US-P3-05) + 10 Threads / from-draft (US-P3-06) + 11 quản lý tài liệu / thư viện (US-P8-02) + 8 lịch / ICS (US-P8-03) + 2 sửa / huỷ buổi học (US-P5-01, proposals #11) + 5 điểm danh / tham gia (US-P5-02, #11) + 17 kiểm duyệt Threads (US-P4-06, #11) + 4 thời gian học (US-P5-03, #11) + 1 danh sách sinh viên (US-P5-04, #11) + 8 hồ sơ 360 / ghi chú / nhận xét AI / nhắn sinh viên (US-P5-05, #11) + 2 điểm danh / phát biểu của chính sinh viên (US-P5-06, #11) + 1 trích công thức từ quy chế (US-P6-03, #12) + 1 trạng thái công thức điểm (US-P6-05, #12) + 4 đọc / sửa / xem thử / xác nhận công thức (US-P6-04, #12) + 6 bảng điểm / xem trước / sửa ô / công bố cột / giải trình / lịch sử (US-P6-06, #12); mỗi story PE sau cộng thêm
			t.Errorf("openapi.yaml: %d thao tác (cần 350)", n)
		}
		// 15 thao tác của PG + 3 route thử của cổng LLM (FEAT-llm-gateway SRS 6.4: chat, stats, fake) + 1 cổng chat (US-PE-07).
		if n := len(test.Operations()); n != 21 {
			t.Errorf("openapi.test.yaml: %d thao tác (cần 21)", n)
		}
	}
}

// AC4: route trong mã ⇄ spec phải khớp hai chiều; thông báo nêu `METHOD /đường-dẫn` lệch.
func TestRouteSpecParity(t *testing.T) {
	r := getRig(t)
	code, err := Routes(r.handle)
	if err != nil {
		t.Fatalf("liệt kê route: %v", err)
	}
	prod, test := loadBoth(t)

	check := func(name string, inCode, inSpec []string) {
		for _, x := range Diff(inCode, inSpec) {
			t.Errorf("[%s] route có trong mã nhưng THIẾU trong spec: %s", name, x)
		}
		for _, x := range Diff(inSpec, inCode) {
			t.Errorf("[%s] route có trong spec nhưng KHÔNG có trong mã: %s", name, x)
		}
	}
	check("openapi.yaml", CodeRoutes(code, false), SpecRoutes(prod, false))
	if hasTestRoutes {
		check("openapi.test.yaml", CodeRoutes(code, true), SpecRoutes(test, true))
	} else if got := CodeRoutes(code, true); len(got) != 0 {
		t.Errorf("bản dựng mặc định không được có route thử, nhưng có: %v", got)
	}
}

// AC4 (status): status thật không có trong spec → đỏ, nêu thao tác và status.
func TestStatusParity(t *testing.T) {
	for _, o := range observations(t) {
		if o.Op != "" && !o.Declared {
			t.Errorf("%s trả status %d nhưng spec KHÔNG khai báo (gọi %s)", o.Op, o.Status, o.Requested)
		}
	}
}

// AC3: mọi response thật khớp spec (status, trường bắt buộc, kiểu, header bắt buộc, hình dạng lỗi và phân trang).
func TestContract_ResponsesMatchSpec(t *testing.T) {
	obs := observations(t)
	if len(obs) < 10 {
		t.Fatalf("chỉ có %d quan sát — kịch bản không chạy đủ", len(obs))
	}
	for _, o := range obs {
		if o.Err != nil {
			t.Errorf("%s (status %d): %v", o.Requested, o.Status, o.Err)
		}
	}
}

// AC5: components.responses có đủ 8 response dùng chung và mọi response lỗi dùng schema Error.
func TestSpec_ErrorResponsesDeclared(t *testing.T) {
	prod, test := loadBoth(t)
	for _, s := range []*Spec{prod, test} {
		for _, name := range []string{"Unauthorized", "Forbidden", "NotFound", "Conflict", "ValidationFailed", "RateLimited", "Unavailable", "DeadlineExceeded"} {
			ref := s.Doc.Components.Responses[name]
			if ref == nil || ref.Value == nil {
				t.Errorf("%s: thiếu components.responses.%s", s.File, name)
				continue
			}
			assertErrorSchema(t, s.File+" components.responses."+name, ref.Value)
		}
		for _, o := range s.Operations() {
			for _, st := range o.Statuses() {
				if st < 400 {
					continue
				}
				rr := o.Op.Responses.Map()[itoa(st)]
				if rr == nil || rr.Value == nil {
					t.Errorf("%s %d: response rỗng", o.Key(), st)
					continue
				}
				assertErrorSchema(t, o.Key()+" "+itoa(st), rr.Value)
			}
		}
	}
}

func assertErrorSchema(t *testing.T, where string, r *openapi3.Response) {
	t.Helper()
	mt := r.Content.Get("application/json")
	if mt == nil || mt.Schema == nil || !strings.HasSuffix(mt.Schema.Ref, "/schemas/Error") {
		t.Errorf("%s: response lỗi phải $ref schemas/Error", where)
	}
}

// AC5: mọi (thao tác, status) đã khai báo đều được gọi thật, trừ danh sách miễn trừ có lý do.
func TestSpec_EveryDocumentedStatusExercised(t *testing.T) {
	prod, test := loadBoth(t)
	seen := map[string]bool{}
	for _, o := range observations(t) {
		seen[o.Op+"|"+itoa(o.Status)] = true
	}
	specs := []*Spec{prod}
	if hasTestRoutes {
		specs = append(specs, test)
	}
	for _, s := range specs {
		for _, o := range s.Operations() {
			for _, st := range o.Statuses() {
				if !seen[o.Key()+"|"+itoa(st)] && !IsExempt(o.Key(), st) {
					t.Errorf("%s khai báo status %d nhưng không test nào sinh ra (thêm kịch bản hoặc miễn trừ có lý do ở exempt.go)", o.Key(), st)
				}
			}
		}
	}
	for _, e := range Exemptions() {
		if strings.TrimSpace(e.Reason) == "" || e.Operation == "" || e.Status == 0 {
			t.Errorf("miễn trừ %+v thiếu operation / status / reason", e)
		}
	}
}

// AC6 (đối chứng âm): validator PHẢI bắt được response sai.
func TestValidator_RejectsBadResponses(t *testing.T) {
	_, test := loadBoth(t)
	ctx := context.Background()
	hdr := func(kv ...string) http.Header {
		h := http.Header{"Content-Type": {"application/json; charset=utf-8"}}
		for i := 0; i+1 < len(kv); i += 2 {
			h.Set(kv[i], kv[i+1])
		}
		return h
	}
	list := func() *http.Request {
		return httptest.NewRequest(http.MethodGet, "http://localhost/api/v1/_test/items", nil)
	}
	good := `{"items":[],"next_cursor":null}`
	goodErr := `{"code":"NOT_FOUND","message":"Không tìm thấy.","trace_id":"0123456789abcdef0123456789abcdef"}`

	if err := test.ValidateResponse(ctx, list(), 200, hdr("ETag", `W/"abc"`), []byte(good), ValidateOpts{}); err != nil {
		t.Fatalf("đối chứng dương phải qua: %v", err)
	}
	if err := test.ValidateResponse(ctx, list(), 401, hdr(), []byte(strings.Replace(goodErr, "NOT_FOUND", "UNAUTHENTICATED", 1)), ValidateOpts{}); err != nil {
		t.Fatalf("lỗi đúng hình dạng phải qua: %v", err)
	}
	bad := []struct {
		name   string
		status int
		hdr    http.Header
		body   string
	}{
		{"items null", 200, hdr("ETag", `W/"abc"`), `{"items":null,"next_cursor":null}`},
		{"thiếu next_cursor", 200, hdr("ETag", `W/"abc"`), `{"items":[]}`},
		{"khoá lạ ngoài hợp đồng", 200, hdr("ETag", `W/"abc"`), `{"items":[],"next_cursor":null,"total":0}`},
		{"thiếu header ETag bắt buộc", 200, hdr(), good},
		{"code ngoài danh sách", 401, hdr(), strings.Replace(goodErr, "NOT_FOUND", "LOI_LA", 1)},
		{"lỗi thiếu trace_id", 401, hdr(), `{"code":"UNAUTHENTICATED","message":"x"}`},
		{"trace_id sai định dạng", 401, hdr(), strings.Replace(goodErr, "0123456789abcdef0123456789abcdef", "khong-phai-hex", 1)},
		{"status không khai báo", 418, hdr(), goodErr},
	}
	for _, c := range bad {
		if err := test.ValidateResponse(ctx, list(), c.status, c.hdr, []byte(c.body), ValidateOpts{}); err == nil {
			t.Errorf("validator KHÔNG bắt được response sai: %s", c.name)
		}
	}
}

// Góp ý #3(a): `format: uuid` được kiểm thật (RFC 9562, nhận cả UUIDv7); id sai định dạng bị bắt.
func TestValidator_UUIDFormat(t *testing.T) {
	prod, _ := loadBoth(t)
	req := httptest.NewRequest(http.MethodGet, "http://localhost/api/v1/jobs/"+uuid.NewString(), nil)
	h := http.Header{"Content-Type": {"application/json; charset=utf-8"}}
	job := func(id string) []byte {
		return []byte(`{"id":"` + id + `","kind":"k","status":"QUEUED","progress":0,"created_at":"2026-10-02T00:00:00Z","updated_at":"2026-10-02T00:00:00Z"}`)
	}
	v7, err := uuid.NewV7()
	if err != nil {
		t.Fatal(err)
	}
	for _, ok := range []string{v7.String(), uuid.NewString()} {
		if err := prod.ValidateResponse(context.Background(), req, 200, h, job(ok), ValidateOpts{}); err != nil {
			t.Errorf("uuid hợp lệ %s bị từ chối: %v", ok, err)
		}
	}
	for _, bad := range []string{"x", "not-a-uuid", "0192a3b4-c5d6-7e8f-9a0b-1c2d3e4f5a6", ""} {
		if err := prod.ValidateResponse(context.Background(), req, 200, h, job(bad), ValidateOpts{}); err == nil {
			t.Errorf("Job.id %q sai định dạng uuid mà validator không bắt", bad)
		}
	}
}

// AC7: security khai đúng.
func TestSpec_SecurityDeclared(t *testing.T) {
	prod, test := loadBoth(t)
	want := map[string]bool{ // thao tác → cần bearerAuth
		"GET /healthz": false, "GET /api/v1/healthz": false, "GET /api/v1/readyz": false,
		"GET /api/v1/jobs/{id}": true, "GET /api/v1/events": true,
		"GET /api/v1/admin/llm/providers": true, "POST /api/v1/admin/llm/providers": true,
		"POST /api/v1/admin/llm/providers/test": true, "PUT /api/v1/admin/llm/providers/{id}": true,
		"DELETE /api/v1/admin/llm/providers/{id}": true, "POST /api/v1/admin/llm/providers/{id}/test": true,
		"GET /api/v1/admin/llm/routes": true, "PUT /api/v1/admin/llm/routes": true, "GET /api/v1/admin/llm/usage": true,
		"GET /api/v1/admin/llm/budget": true, "PUT /api/v1/admin/llm/budget": true,
		"GET /api/v1/courses/{id}/llm-budget": true, "PUT /api/v1/courses/{id}/llm-budget": true,
		"GET /api/v1/admin/llm/decision": true, "PUT /api/v1/admin/llm/decision/gates/{gate}": true, "GET /api/v1/admin/llm/decision/courses": true, "GET /api/v1/admin/observability/decision": true, "GET /api/v1/courses/{id}/decision-gates": true, "PUT /api/v1/courses/{id}/decision-gates/{gate}": true,
		"POST /api/v1/auth/login": false, "POST /api/v1/auth/refresh": false, "POST /api/v1/auth/logout": false,
		"POST /api/v1/auth/register": false, "POST /api/v1/auth/verify-email": false, "POST /api/v1/auth/resend-verification": false,
		"POST /api/v1/auth/forgot-password": false, "POST /api/v1/auth/reset-password": false, "POST /api/v1/auth/tokens/preview": false,
		"POST /api/v1/auth/accept-invite": false,
		"GET /api/v1/admin/users":         true, "POST /api/v1/admin/users": true, "PATCH /api/v1/admin/users/{id}": true, "POST /api/v1/admin/users/{id}/resend-invite": true,
		"POST /api/v1/me/password": true, "GET /api/v1/me/sessions": true, "DELETE /api/v1/me/sessions": true, "DELETE /api/v1/me/sessions/{id}": true,
		"GET /api/v1/admin/courses": true, "POST /api/v1/admin/courses": true, "PUT /api/v1/admin/courses/{id}": true, "POST /api/v1/admin/courses/{id}/assign": true, "POST /api/v1/admin/courses/{id}/archive": true,
		"PUT /api/v1/courses/{id}/assistants": true, "GET /api/v1/courses/{id}/assistant-candidates": true, "GET /api/v1/notifications": true, "POST /api/v1/notifications/{id}/read": true,
		"POST /api/v1/courses/join/preview": true, "POST /api/v1/courses/join": true, "GET /api/v1/courses/{id}/join-code": true, "POST /api/v1/courses/{id}/join-code/regenerate": true,
		"PUT /api/v1/courses/{id}/join-settings": true, "GET /api/v1/courses/{id}/members": true, "POST /api/v1/courses/{id}/members/{uid}/approve": true,
		"POST /api/v1/courses/{id}/members/{uid}/reject": true, "DELETE /api/v1/courses/{id}/members/{uid}": true, "POST /api/v1/courses/{id}/members/{uid}/undo": true,
		"POST /api/v1/courses/{id}/roster/import": true, "GET /api/v1/courses/{id}/share-sources": true, "POST /api/v1/courses/{id}/share-from": true,
		"GET /api/v1/courses/{id}/sessions": true, "POST /api/v1/courses/{id}/sessions/generate": true,
		"PUT /api/v1/courses/{id}/sessions/{sid}": true, "DELETE /api/v1/courses/{id}/sessions/{sid}": true,
		"GET /api/v1/courses/{id}/sessions/{sid}/attendance": true, "PUT /api/v1/courses/{id}/sessions/{sid}/attendance": true,
		// 10.8 — điểm danh tự phục vụ (12 thao tác)
		"GET /api/v1/courses/{id}/sessions/{sid}/checkin-windows": true, "GET /api/v1/courses/{id}/sessions/{sid}/checkin-windows/{wid}/display": true, "GET /api/v1/courses/{id}/sessions/{sid}/checkins": true,
		"PATCH /api/v1/courses/{id}/checkin-windows/{wid}": true, "POST /api/v1/courses/{id}/checkin-windows/{wid}/close": true, "POST /api/v1/courses/{id}/checkin-windows/{wid}/spot-check": true,
		"POST /api/v1/courses/{id}/checkins": true, "POST /api/v1/courses/{id}/checkins/{cid}/clear-flags": true, "POST /api/v1/courses/{id}/sessions/{sid}/absent-unchecked": true,
		"POST /api/v1/courses/{id}/sessions/{sid}/checkin-windows": true, "POST /api/v1/me/devices": true, "POST /api/v1/me/devices/challenge": true,
		"POST /api/v1/courses/{id}/participation": true, "GET /api/v1/courses/{id}/participation": true, "DELETE /api/v1/courses/{id}/participation/{pid}": true, "GET /api/v1/courses/{id}/students": true,
		"GET /api/v1/courses/{id}/students/{uid}/profile": true, "GET /api/v1/courses/{id}/students/{uid}/attendance": true, "GET /api/v1/courses/{id}/students/{uid}/observations": true, "POST /api/v1/courses/{id}/students/{uid}/observations": true,
		"PUT /api/v1/courses/{id}/students/{uid}/observations/{oid}": true, "DELETE /api/v1/courses/{id}/students/{uid}/observations/{oid}": true, "POST /api/v1/courses/{id}/students/{uid}/ai-summary": true, "POST /api/v1/courses/{id}/students/{uid}/outreach": true,
		"POST /api/v1/activity/heartbeat": true, "POST /api/v1/me/tracking-notice/ack": true, "GET /api/v1/courses/{id}/me/study-time": true, "GET /api/v1/courses/{id}/me/attendance": true, "GET /api/v1/courses/{id}/me/participation": true, "GET /api/v1/courses/{id}/students/{uid}/study-time": true, "POST /api/v1/courses/{id}/threads/{tid}/report": true, "DELETE /api/v1/courses/{id}/threads/{tid}/report": true, "POST /api/v1/courses/{id}/posts/{pid}/report": true, "DELETE /api/v1/courses/{id}/posts/{pid}/report": true, "GET /api/v1/courses/{id}/moderation/queue": true, "POST /api/v1/courses/{id}/threads/{tid}/hide": true, "POST /api/v1/courses/{id}/threads/{tid}/unhide": true, "POST /api/v1/courses/{id}/threads/{tid}/dismiss-reports": true, "POST /api/v1/courses/{id}/posts/{pid}/hide": true, "POST /api/v1/courses/{id}/posts/{pid}/unhide": true, "POST /api/v1/courses/{id}/posts/{pid}/dismiss-reports": true, "POST /api/v1/courses/{id}/threads/{tid}/pin": true, "POST /api/v1/courses/{id}/threads/{tid}/unpin": true, "PUT /api/v1/courses/{id}/threads/{tid}": true, "DELETE /api/v1/courses/{id}/threads/{tid}": true, "PUT /api/v1/courses/{id}/posts/{pid}": true, "DELETE /api/v1/courses/{id}/posts/{pid}": true,
		"GET /api/v1/chat/sessions": true, "POST /api/v1/chat/sessions": true, "DELETE /api/v1/chat/sessions/{sid}": true, "POST /api/v1/chat/sessions/{sid}/restore": true,
		"GET /api/v1/chat/sessions/{sid}/messages": true, "POST /api/v1/chat/sessions/{sid}/messages": true, "GET /api/v1/chat/messages/{mid}/stream": true,
		"POST /api/v1/chat/messages/{mid}/cancel": true, "POST /api/v1/chat/messages/{mid}/retry": true, "PUT /api/v1/chat/messages/{mid}/feedback": true,
		"GET /api/v1/courses/{id}/posts/{pid}/replies":          true,
		"PUT /api/v1/courses/{id}/threads/{tid}/best-answer":    true,
		"DELETE /api/v1/courses/{id}/threads/{tid}/best-answer": true,
		"POST /api/v1/courses/{id}/threads/mentionable":         true,
		"POST /api/v1/courses/{id}/posts/{pid}/ask-ai/retry":    true,
		"GET /api/v1/courses/{id}/threads":                      true, "POST /api/v1/courses/{id}/threads": true, "POST /api/v1/courses/{id}/threads/precheck": true, "POST /api/v1/courses/{id}/threads/similar-confirmed": true, "GET /api/v1/courses/{id}/threads/{tid}": true,
		"GET /api/v1/courses/{id}/threads/{tid}/similar": true, "POST /api/v1/courses/{id}/threads/{tid}/posts": true, "POST /api/v1/courses/{id}/posts/{pid}/verify": true,
		"PUT /api/v1/courses/{id}/posts/{pid}/correct": true, "POST /api/v1/courses/{id}/posts/{pid}/reject": true, "POST /api/v1/chat/sessions/from-draft": true,
		"GET /api/v1/courses/{id}/documents": true, "GET /api/v1/courses/{id}/documents/stats": true, "GET /api/v1/courses/{id}/documents/{docId}": true, "PATCH /api/v1/courses/{id}/documents/{docId}": true,
		"DELETE /api/v1/courses/{id}/documents/{docId}": true, "GET /api/v1/courses/{id}/documents/{docId}/impact": true, "GET /api/v1/courses/{id}/documents/{docId}/chunks": true,
		"PATCH /api/v1/courses/{id}/documents/{docId}/chunks/{chunkId}": true, "GET /api/v1/courses/{id}/library": true, "GET /api/v1/courses/{id}/library/{docId}": true,
		"GET /api/v1/courses/{id}/library/{docId}/download": true,
		"GET /api/v1/me/today":                              true, "GET /api/v1/courses/{id}/today": true, "POST /api/v1/courses/{id}/setup/dismiss": true,
		// US-PE-03 — ngân hàng câu hỏi (thao tác 1–16 của SRS FEAT-weekly-exam 6.2)
		"GET /api/v1/courses/{id}/questions":                                            true,
		"POST /api/v1/courses/{id}/questions":                                           true,
		"POST /api/v1/courses/{id}/questions/suggest":                                   true,
		"GET /api/v1/courses/{id}/questions/{qid}":                                      true,
		"PUT /api/v1/courses/{id}/questions/{qid}":                                      true,
		"POST /api/v1/courses/{id}/questions/{qid}/archive":                             true,
		"POST /api/v1/courses/{id}/questions/{qid}/duplicate":                           true,
		"PUT /api/v1/courses/{id}/questions/{qid}/review":                               true,
		"PUT /api/v1/courses/{id}/questions/{qid}/code":                                 true,
		"GET /api/v1/courses/{id}/questions/{qid}/testcases":                            true,
		"POST /api/v1/courses/{id}/questions/{qid}/testcases":                           true,
		"POST /api/v1/courses/{id}/questions/{qid}/testcases/import":                    true,
		"POST /api/v1/courses/{id}/questions/{qid}/testcases/approve":                   true,
		"PUT /api/v1/courses/{id}/questions/{qid}/testcases/{tid}":                      true,
		"DELETE /api/v1/courses/{id}/questions/{qid}/testcases/{tid}":                   true,
		"POST /api/v1/courses/{id}/questions/{qid}/reference/verify":                    true,
		"GET /api/v1/courses/{id}/exams":                                                true,
		"POST /api/v1/courses/{id}/exams":                                               true,
		"GET /api/v1/courses/{id}/exams/{eid}":                                          true,
		"PUT /api/v1/courses/{id}/exams/{eid}":                                          true,
		"DELETE /api/v1/courses/{id}/exams/{eid}":                                       true,
		"PUT /api/v1/courses/{id}/exams/{eid}/items":                                    true,
		"GET /api/v1/courses/{id}/exams/{eid}/preview":                                  true,
		"POST /api/v1/courses/{id}/exams/{eid}/schedule":                                true,
		"POST /api/v1/courses/{id}/exams/{eid}/unschedule":                              true,
		"POST /api/v1/courses/{id}/exams/{eid}/extend":                                  true,
		"POST /api/v1/courses/{id}/exams/{eid}/clone":                                   true,
		"POST /api/v1/courses/{id}/exams/{eid}/attempts":                                true,
		"GET /api/v1/courses/{id}/exams/{eid}/attempts/mine":                            true,
		"PUT /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/answers":                   true,
		"POST /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/takeover":                 true,
		"POST /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/submit":                   true,
		"GET /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/result":                    true,
		"PUT /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/code/{itemId}/draft":       true,
		"POST /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/code/{itemId}/run":        true,
		"GET /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/runs/{runId}":              true,
		"POST /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/code/{itemId}/submit":     true,
		"GET /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/code/{itemId}/submissions": true,
		"GET /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/submissions/{sid}":         true,
		"POST /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/events":                   true,
		"GET /api/v1/courses/{id}/exams/{eid}/events":                                   true,
		"GET /api/v1/courses/{id}/exams/{eid}/similarity":                               true,
		"POST /api/v1/courses/{id}/exams/{eid}/similarity/run":                          true,
		"GET /api/v1/courses/{id}/exams/{eid}/similarity/{sid}":                         true,
		"PUT /api/v1/courses/{id}/exams/{eid}/similarity/{sid}/review":                  true,
		"PUT /api/v1/courses/{id}/exams/{eid}/publish-hold":                             true,
		"POST /api/v1/courses/{id}/exams/{eid}/attempts/{aid}/appeal":                   true,
		"GET /api/v1/courses/{id}/exams/{eid}/results":                                  true,
		"GET /api/v1/courses/{id}/exams/{eid}/results.csv":                              true,
		"GET /api/v1/courses/{id}/exams/{eid}/results/{aid}":                            true,
		"PUT /api/v1/courses/{id}/exams/{eid}/results/{aid}/score":                      true,
		"PUT /api/v1/courses/{id}/exams/{eid}/items/{itemId}/override":                  true,
		"POST /api/v1/courses/{id}/exams/{eid}/regrade":                                 true,
		"GET /api/v1/courses/{id}/exams/{eid}/stats":                                    true,
		"GET /api/v1/courses/{id}/exams/{eid}/appeals":                                  true,
		"POST /api/v1/courses/{id}/exams/{eid}/appeals/{pid}/answer":                    true,
		"GET /api/v1/me/exam-lock":                                                      true,
		"GET /api/v1/me/practice/attempts/{aid}":                                        true,
		"POST /api/v1/courses/{id}/uploads/presign":                                     true,
		"POST /api/v1/courses/{id}/uploads/complete":                                    true,
		"POST /api/v1/courses/{id}/documents/reindex":                                   true,
		"POST /api/v1/courses/{id}/documents/{docId}/retry":                             true,
		"POST /api/v1/courses/{id}/documents/{docId}/reindex":                           true,
		"GET /api/v1/courses/{id}/calendar":                                             true,
		"POST /api/v1/courses/{id}/calendar/events":                                     true,
		"PUT /api/v1/courses/{id}/calendar/events/{eventId}":                            true,
		"DELETE /api/v1/courses/{id}/calendar/events/{eventId}":                         true,
		"GET /api/v1/calendar/feed.ics":                                                 false,
		"POST /api/v1/me/calendar/ics-token":                                            true,
		"DELETE /api/v1/me/calendar/ics-token":                                          true,
		"GET /api/v1/me/calendar/ics-token":                                             true,
		"POST /api/v1/chat/messages/{mid}/escalate":                                     true, // US-P4-01 (proposals #11)
		"GET /api/v1/courses/{id}/tickets":                                              true, // US-P4-03
		"GET /api/v1/me/tickets":                                                        true,
		"GET /api/v1/courses/{id}/tickets/{tid}":                                        true,
		"POST /api/v1/courses/{id}/tickets/{tid}/claim":                                 true,
		"POST /api/v1/courses/{id}/tickets/{tid}/release":                               true,
		"POST /api/v1/courses/{id}/tickets/{tid}/answer":                                true,
		"POST /api/v1/courses/{id}/tickets/{tid}/dismiss":                               true,
		"GET /api/v1/courses/{id}/tickets/{tid}/knowledge-preview":                      true,
		"POST /api/v1/courses/{id}/tickets/{tid}/knowledge":                             true,
		"DELETE /api/v1/courses/{id}/tickets/{tid}/knowledge":                           true,
		"POST /api/v1/notifications/read":                                               true,
		"GET /api/v1/admin/observability/failed-mail":                                   true, // US-P4-04 (proposals #11)
		"POST /api/v1/chat/tickets/{id}/followup":                                       true, // US-P4-05
		"POST /api/v1/chat/tickets/{id}/confirm":                                        true,
		"POST /api/v1/chat/tickets/{id}/confirm/undo":                                   true,
		"PUT /api/v1/courses/{id}/settings":                                             true,
		"POST /api/v1/courses/{id}/grade-scheme/extract":                                true,                                                                                                                                                                                               // US-P6-03 (proposals #9)
		"GET /api/v1/courses/{id}/grade-scheme/status":                                  true,                                                                                                                                                                                               // US-P6-05 (proposals #9)
		"GET /api/v1/courses/{id}/grade-scheme":                                         true,                                                                                                                                                                                               // US-P6-04 (proposals #9)
		"PUT /api/v1/courses/{id}/grade-scheme":                                         true,                                                                                                                                                                                               // US-P6-04 (proposals #9)
		"POST /api/v1/courses/{id}/grade-scheme/impact":                                 true,                                                                                                                                                                                               // US-P6-04 (proposals #9)
		"POST /api/v1/courses/{id}/grade-scheme/confirm":                                true,                                                                                                                                                                                               // US-P6-04 (proposals #9)
		"GET /api/v1/courses/{id}/gradebook":                                            true,                                                                                                                                                                                               // US-P6-06 (proposals #9)
		"GET /api/v1/courses/{id}/gradebook/preview":                                    true,                                                                                                                                                                                               // US-P6-06 (proposals #9)
		"PUT /api/v1/courses/{id}/grade-entries":                                        true,                                                                                                                                                                                               // US-P6-06 (proposals #9)
		"POST /api/v1/courses/{id}/grade-items/{itemId}/publish":                        true,                                                                                                                                                                                               // US-P6-06 (proposals #9)
		"POST /api/v1/courses/{id}/grade-entries/import":                                true,                                                                                                                                                                                               // US-P6-07 (proposals #9)
		"GET /api/v1/courses/{id}/gradebook/export.xlsx":                                true,                                                                                                                                                                                               // US-P6-07 (proposals #9)
		"POST /api/v1/courses/{id}/gradebook/finalize":                                  true,                                                                                                                                                                                               // US-P6-08 (proposals #9)
		"POST /api/v1/courses/{id}/gradebook/unlock":                                    true,                                                                                                                                                                                               // US-P6-08 (proposals #9)
		"GET /api/v1/courses/{id}/gradebook/snapshots":                                  true,                                                                                                                                                                                               // US-P6-08 (proposals #9)
		"GET /api/v1/courses/{id}/gradebook/snapshots/{version}":                        true,                                                                                                                                                                                               // US-P6-08 (proposals #9)
		"GET /api/v1/courses/{id}/me/grades":                                            true,                                                                                                                                                                                               // US-P6-09 (proposals #9)
		"POST /api/v1/courses/{id}/me/grades/what-if":                                   true,                                                                                                                                                                                               // US-P6-09 (proposals #9)
		"GET /api/v1/courses/{id}/gradebook/students/{uid}/explain":                     true,                                                                                                                                                                                               // US-P6-06 (proposals #9)
		"GET /api/v1/courses/{id}/gradebook/students/{uid}/history":                     true,                                                                                                                                                                                               // US-P6-06 (proposals #9)
		"GET /api/v1/courses/{id}/assignments":                                          true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"POST /api/v1/courses/{id}/assignments":                                         true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"GET /api/v1/courses/{id}/assignments/{aid}":                                    true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"PUT /api/v1/courses/{id}/assignments/{aid}":                                    true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"DELETE /api/v1/courses/{id}/assignments/{aid}":                                 true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/publish":                           true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"PUT /api/v1/courses/{id}/assignments/{aid}/rubric":                             true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/rubric/suggest":                    true,                                                                                                                                                                                               // US-P7-02 (proposals #9)
		"GET /api/v1/courses/{id}/assignments/{aid}/mine":                               true,                                                                                                                                                                                               // US-P7-03 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/submit/presign":                    true,                                                                                                                                                                                               // US-P7-03 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/submit":                            true,                                                                                                                                                                                               // US-P7-03 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/submissions/upload":                true,                                                                                                                                                                                               // US-P7-04 (proposals #9)
		"GET /api/v1/courses/{id}/submissions":                                          true,                                                                                                                                                                                               // US-P7-04 (proposals #9)
		"PUT /api/v1/courses/{id}/submissions/{sid}/match":                              true,                                                                                                                                                                                               // US-P7-04 (proposals #9)
		"GET /api/v1/courses/{id}/submissions/{sid}/file":                               true,                                                                                                                                                                                               // US-P7-04 (proposals #9)
		"GET /api/v1/courses/{id}/submissions/{sid}":                                    true,                                                                                                                                                                                               // US-P7-04 / BUG-P7-03-4: lịch sử phiên bản (SRS 6 hàng 15)
		"POST /api/v1/courses/{id}/submissions/{sid}/dismiss":                           true,                                                                                                                                                                                               // US-P7-04 (proposals #9)
		"DELETE /api/v1/courses/{id}/submissions/{sid}/dismiss":                         true,                                                                                                                                                                                               // US-P7-04 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/grade-all":                         true,                                                                                                                                                                                               // US-P7-07 (proposals #9)
		"GET /api/v1/courses/{id}/guidance-flags":                                       true, "PUT /api/v1/courses/{id}/guidance-flags/{feature}": true, "GET /api/v1/courses/{id}/assignments/{aid}/guidance": true, "POST /api/v1/courses/{id}/assignments/{aid}/guidance/reflect": true, // 10.6 L2
		"POST /api/v1/courses/{id}/assignments/{aid}/guidance/items/{iid}/decide": true, "POST /api/v1/courses/{id}/assignments/{aid}/guidance/apply": true, "POST /api/v1/courses/{id}/assignments/{aid}/regrade-stale": true, "GET /api/v1/courses/{id}/assignments/{aid}/guidance/stats": true, // 10.6 L4
		"POST /api/v1/courses/{id}/submissions/{sid}/grade":      true,                                                                                                                                                                         // US-P7-07 (proposals #9)
		"POST /api/v1/courses/{id}/grading-results/{rid}/retry":  true,                                                                                                                                                                         // US-P7-07 (proposals #9)
		"POST /api/v1/courses/{id}/grading-results/publish":      true,                                                                                                                                                                         // US-P7-09 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/appeal":     true,                                                                                                                                                                         // US-P7-10 (proposals #9)
		"GET /api/v1/courses/{id}/appeals":                       true,                                                                                                                                                                         // US-P7-10 (proposals #9)
		"GET /api/v1/courses/{id}/appeals/{apid}":                true,                                                                                                                                                                         // US-P7-10 (proposals #9)
		"POST /api/v1/courses/{id}/appeals/{apid}/decide":        true,                                                                                                                                                                         // US-P7-10 (proposals #9)
		"GET /api/v1/courses/{id}/integrations/imap":             true,                                                                                                                                                                         // US-P7-05 (proposals #9)
		"PUT /api/v1/courses/{id}/integrations/imap":             true,                                                                                                                                                                         // US-P7-05 (proposals #9)
		"POST /api/v1/courses/{id}/integrations/imap/test":       true,                                                                                                                                                                         // US-P7-05 (proposals #9)
		"POST /api/v1/courses/{id}/integrations/imap/sync-now":   true,                                                                                                                                                                         // US-P7-05 (proposals #9)
		"GET /api/v1/courses/{id}/integrations/smtp":             true,                                                                                                                                                                         // US-P7-05 (proposals #9)
		"POST /api/v1/courses/{id}/integrations/smtp/test":       true,                                                                                                                                                                         // US-P7-05 (proposals #9)
		"GET /api/v1/courses/{id}/mail-inbound":                  true,                                                                                                                                                                         // US-P7-05 (proposals #9)
		"GET /api/v1/courses/{id}/integrations/teams":            true,                                                                                                                                                                         // US-P7-11 (proposals #9)
		"PUT /api/v1/courses/{id}/integrations/teams":            true,                                                                                                                                                                         // US-P7-11 (proposals #9)
		"POST /api/v1/courses/{id}/integrations/teams/test":      true,                                                                                                                                                                         // US-P7-11 (proposals #9)
		"POST /api/v1/courses/{id}/assignments/{aid}/teams/sync": true,                                                                                                                                                                         // US-P7-11 (proposals #9)
		"GET /api/v1/courses/{id}/assignments/{aid}/versions":    true,                                                                                                                                                                         // US-P7-04 (QC BUG-P7-04-1; proposals #9)
		"GET /api/v1/courses/{id}/assignments/{aid}/stats":       true,                                                                                                                                                                         // US-P7-09 (proposals #9)
		"GET /api/v1/courses/{id}/grading-results/{rid}":         true,                                                                                                                                                                         // US-P7-08 (proposals #9)
		"PUT /api/v1/courses/{id}/grading-results/{rid}":         true,                                                                                                                                                                         // US-P7-08 (proposals #9)
		"POST /api/v1/courses/{id}/grading-results/{rid}/review": true,                                                                                                                                                                         // US-P7-08 (proposals #9)
		"GET /api/v1/courses/{id}/practice/overview":             true, "POST /api/v1/courses/{id}/practice/start": true, "GET /api/v1/courses/{id}/practice/attempts/{aid}": true, "PATCH /api/v1/courses/{id}/practice/attempts/{aid}": true, // US-P9-05…09
		"PUT /api/v1/courses/{id}/practice/attempts/{aid}/answers/{itemId}": true, "POST /api/v1/courses/{id}/practice/attempts/{aid}/submit": true, "GET /api/v1/courses/{id}/practice/history": true, "GET /api/v1/courses/{id}/practice/weakness": true, "POST /api/v1/courses/{id}/questions/extract": true, "POST /api/v1/courses/{id}/questions/generate": true, "POST /api/v1/courses/{id}/questions/bulk": true, "POST /api/v1/courses/{id}/forms-import/preview": true, "POST /api/v1/courses/{id}/forms-import": true, "GET /api/v1/courses/{id}/questions/gen-stats": true, "POST /api/v1/courses/{id}/practice/attempts/{aid}/items/{itemId}/explain": true, "POST /api/v1/courses/{id}/practice/attempts/{aid}/items/{itemId}/feedback": true,
		"GET /api/v1/admin/observability/summary": true, "GET /api/v1/admin/audit": true, "GET /api/v1/courses/{id}/analytics/exams/overview": true, "GET /api/v1/courses/{id}/analytics/exams/trend": true, "GET /api/v1/courses/{id}/analytics/exams/hard-items": true, "GET /api/v1/courses/{id}/analytics/exams/declining": true, "GET /api/v1/analytics/exams/compare": true, "GET /api/v1/admin/observability/requests": true, "POST /api/v1/admin/observability/requests/{id}/open": true, "GET /api/v1/courses/{id}/observability/summary": true, "POST /api/v1/courses/{id}/insights/knowledge-gap/generate": true, "GET /api/v1/courses/{id}/insights/knowledge-gap/latest": true, "GET /api/v1/courses/{id}/insights/knowledge-gap/{rid}/export": true, // 11: quan sát AI
		"GET /api/v1/me/courses": true, "GET /api/v1/courses/{id}": true, "GET /api/v1/me/profile": true, "PUT /api/v1/me/profile": true, "GET /api/v1/me/settings": true, "PUT /api/v1/me/settings": true,
	}
	for _, o := range prod.Operations() {
		need, ok := want[o.Key()]
		if !ok {
			t.Errorf("thao tác lạ trong openapi.yaml: %s", o.Key())
			continue
		}
		if got := prod.RequiresAuth(o); got != need {
			t.Errorf("%s: bearerAuth = %v (cần %v)", o.Key(), got, need)
		}
		if need && !o.Declared(401) {
			t.Errorf("%s cần bearerAuth nhưng không khai 401", o.Key())
		}
		if !need && o.Op.Security == nil {
			t.Errorf("%s phải khai `security: []` tường minh", o.Key())
		}
	}
	for _, o := range test.Operations() {
		if strings.HasPrefix(o.Path, "/api/v1/_test/rbac/") && !o.Declared(403) {
			t.Errorf("%s: route chỉ vai trò phải khai 403", o.Key())
		}
		if test.RequiresAuth(o) && !o.Declared(401) {
			t.Errorf("%s: cần bearerAuth nhưng không khai 401", o.Key())
		}
	}
}

var pathSamples = map[string]string{"id": "", "courseId": "", "status": "400", "aid": "", "sid": "", "rid": "", "apid": ""}

func samplePath(p string) string {
	out := p
	for k, v := range pathSamples {
		if v == "" {
			v = uuid.NewString()
		}
		out = strings.ReplaceAll(out, "{"+k+"}", v)
	}
	return out
}

// AC7 (thật): gọi KHÔNG token vào thao tác có bearerAuth → 401 đúng như spec; thao tác công khai → không 401.
func TestContract_UnauthenticatedMatchesSpec(t *testing.T) {
	r := getRig(t)
	prod, test := loadBoth(t)
	specs := []*Spec{prod}
	if hasTestRoutes {
		specs = append(specs, test)
	}
	for _, s := range specs {
		for _, o := range s.Operations() {
			if o.Path == "/api/v1/events" {
				req, _ := http.NewRequestWithContext(context.Background(), http.MethodGet, r.srv.URL+o.Path, nil)
				resp, err := http.DefaultClient.Do(req)
				if err != nil {
					t.Fatalf("%s: %v", o.Key(), err)
				}
				_ = resp.Body.Close()
				if resp.StatusCode != http.StatusUnauthorized {
					t.Errorf("%s không token → %d (cần 401)", o.Key(), resp.StatusCode)
				}
				continue
			}
			path := samplePath(o.Path)
			var body *strings.Reader
			if o.Method == http.MethodPost || o.Method == http.MethodPut {
				body = strings.NewReader(`{}`)
			} else {
				body = strings.NewReader("")
			}
			req, _ := http.NewRequestWithContext(context.Background(), o.Method, r.srv.URL+path, body)
			req.Header.Set("Content-Type", "application/json")
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatalf("%s: %v", o.Key(), err)
			}
			_ = resp.Body.Close()
			needs := s.RequiresAuth(o)
			if o.Key() == "POST /api/v1/auth/refresh" {
				// Công khai (không Bearer) nhưng cần cookie `ep_rt`: thiếu cookie → 401 UNAUTHENTICATED là đúng hợp đồng (US-P2-02 AC5).
				continue
			}
			switch {
			case needs && resp.StatusCode != http.StatusUnauthorized:
				t.Errorf("%s có bearerAuth nhưng không token → %d (cần 401)", o.Key(), resp.StatusCode)
			case !needs && resp.StatusCode == http.StatusUnauthorized:
				t.Errorf("%s khai công khai nhưng trả 401", o.Key())
			}
		}
	}
}

func itoa(n int) string { return strconv.Itoa(n) }

// TestStudentNeverSeesConfidence — US-P3-07 AC3: trong MỌI lời gọi chat / Threads bằng token sinh viên của bộ kịch bản, không có khoá confidence / retrieval_score / groundedness (chỉ `low_confidence`).
func TestStudentNeverSeesConfidence(t *testing.T) {
	seen := 0
	for _, o := range observations(t) {
		if o.Leak != "" {
			t.Errorf("sinh viên thấy số độ tin cậy: %s", o.Leak)
		}
		if strings.Contains(o.Requested, "/chat/") || strings.Contains(o.Requested, "/threads") {
			seen++
		}
	}
	if seen < 10 {
		t.Fatalf("kịch bản chỉ có %d lời gọi chat / Threads — kiểm không đủ", seen)
	}
}
