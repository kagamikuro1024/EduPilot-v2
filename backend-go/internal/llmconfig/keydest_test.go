package llmconfig_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/llmconfig"
)

// TestCheckKeyDest: đổi nơi gửi khoá mà không nhập khoá thì chặn; cùng nơi gửi thì giữ khoá.
func TestCheckKeyDest(t *testing.T) {
	t.Parallel()
	u := func(s string) *string { return &s }
	on, off := true, false
	ms := func(names ...string) (out []llmconfig.ModelInput) {
		for _, n := range names {
			m := llmconfig.ModelInput{Model: strings.TrimPrefix(n, "-"), Enabled: &on}
			if strings.HasPrefix(n, "-") {
				m.Enabled = &off
			}
			out = append(out, m)
		}
		return out
	}
	svc := llmconfig.New(nil, nil, llmconfig.WithDecisionBaseURL("https://opencode.ai/inference/go/systemone/v1"))
	for name, c := range map[string]struct {
		typ1    string
		base1   *string
		models1 []llmconfig.ModelInput
		typ2    string
		base2   *string
		models2 []llmconfig.ModelInput
		ok      bool
	}{
		"đổi host":                           {"openai_compatible", u("https://a.example/v1"), nil, "openai_compatible", u("https://b.example/v1"), nil, false},
		"đổi scheme":                         {"openai_compatible", u("https://a.example/v1"), nil, "openai_compatible", u("http://a.example/v1"), nil, false},
		"đổi cổng":                           {"openai_compatible", u("https://a.example/v1"), nil, "openai_compatible", u("https://a.example:8443/v1"), nil, false},
		"đổi loại":                           {"openai", nil, nil, "anthropic", nil, nil, false},
		"đặt địa chỉ trung gian":             {"openai", nil, nil, "openai", u("https://proxy.example/v1"), nil, false},
		"bỏ địa chỉ trung gian":              {"openai", u("https://proxy.example/v1"), nil, "openai", nil, nil, false},
		"jev → gemini":                       {"decision", nil, ms("jev-1.14.0"), "decision", nil, ms("gemini-decision-1"), false},
		"gemini → jev":                       {"decision", nil, ms("gemini-decision-1"), "decision", nil, ms("jev-1.14.0"), false},
		"decision đổi host":                  {"decision", nil, ms("jev-1.14.0"), "decision", u("https://x.example/v1"), ms("jev-1.14.0"), false},
		"giả → jev, khoá cũ không rõ của ai": {"decision", nil, ms("decision-fake"), "decision", nil, ms("jev-1.14.0"), false},
		"hai mô hình hai nơi":                {"decision", nil, ms("jev-1.14.0", "gemini-decision-1"), "decision", nil, ms("gemini-decision-1"), false},
		"đổi đường dẫn":                      {"openai_compatible", u("https://a.example/v1"), nil, "openai_compatible", u("https://A.example:443/v2"), nil, true},
		"đổi phiên bản jev":                  {"decision", nil, ms("jev-1.14.0"), "decision", u(""), ms("jev-1.15.0"), true},
		"jev ghi rõ địa chỉ chính thức":      {"decision", nil, ms("jev-1.14.0"), "decision", u("https://api.typesafe.ai/v1"), ms("jev-1.14.0"), true},
		"gemini theo địa chỉ của máy chủ":    {"decision", nil, ms("gemini-decision-1"), "decision", u("https://opencode.ai/khac"), nil, true},
		"chuyển sang bản giả":                {"decision", nil, ms("jev-1.14.0"), "decision", nil, ms("decision-fake"), true},
		"bật lại gemini đã lưu":              {"decision", nil, ms("decision-fake", "-gemini-decision-1"), "decision", nil, ms("-decision-fake", "gemini-decision-1"), true},
		"chỉ bật tắt":                        {"openai_compatible", u("https://a.example/v1"), nil, "openai_compatible", u("https://a.example/v1"), nil, true},
	} {
		cur := llmconfig.Provider{Type: c.typ1, BaseURL: c.base1, HasKey: true}
		for _, m := range c.models1 {
			cur.Models = append(cur.Models, llmconfig.Model{Model: m.Model, Enabled: *m.Enabled})
		}
		in := llmconfig.ProviderInput{Type: c.typ2, BaseURL: c.base2, Models: c.models2}
		err := svc.CheckKeyDest(cur, in)
		if c.ok {
			require.NoError(t, err, name)
			continue
		}
		var inv *llmconfig.ErrInvalid
		require.ErrorAs(t, err, &inv, name)
		require.Equal(t, "api_key", inv.Field, name)
		require.Equal(t, "Đổi địa chỉ thì nhập lại khoá.", inv.Message, name)
		k := llmconfig.NewSecret("khoá mới")
		in.APIKey = &k
		require.NoError(t, svc.CheckKeyDest(cur, in), name)
		in.APIKey, cur.HasKey = nil, false
		require.NoError(t, svc.CheckKeyDest(cur, in), "chưa có khoá thì không có gì để lộ: "+name)
	}
}

// TestStoredKeyNeverReachesNewHost: PUT và Test kết nối đổi địa chỉ mà không có khoá → 422 ở api_key, máy chủ mới không nhận lời gọi nào, bản ghi giữ nguyên.
func TestStoredKeyNeverReachesNewHost(t *testing.T) {
	r := getAPI(t)
	adm := r.token(t, auth.RoleAdmin)
	var hits atomic.Int64
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { hits.Add(1); w.WriteHeader(http.StatusUnauthorized) }))
	defer other.Close()
	x := r.do(t, adm, "POST", "/admin/llm/providers", map[string]any{"type": "openai_compatible", "name": "Cũ", "base_url": "http://127.0.0.1:9/v1", "api_key": "x", "skip_verify": true, "models": fakeModels()}, "Idempotency-Key", idem())
	require.Equal(t, 201, x.status, string(x.body))
	id := x.obj(t)["id"].(string)
	for _, skip := range []bool{false, true} {
		y := r.do(t, adm, "PUT", "/admin/llm/providers/"+id, map[string]any{"type": "openai_compatible", "name": "Cũ", "base_url": other.URL + "/v1", "skip_verify": skip, "version": 1})
		require.Equal(t, 422, y.status, string(y.body))
		require.Contains(t, string(y.body), "Đổi địa chỉ thì nhập lại khoá.")
		require.Contains(t, string(y.body), `"api_key"`)
	}
	z := r.do(t, adm, "POST", "/admin/llm/providers/"+id+"/test", map[string]any{"base_url": other.URL + "/v1"})
	require.Equal(t, 422, z.status, string(z.body))
	require.Zero(t, hits.Load(), "không lời gọi nào tới máy chủ mới")
	// có khoá mới thì được thử
	w := r.do(t, adm, "POST", "/admin/llm/providers/"+id+"/test", map[string]any{"base_url": other.URL + "/v1", "api_key": "khoá mới"})
	require.Equal(t, 200, w.status, string(w.body))
	require.Positive(t, hits.Load())
}
