package llmconfig

import (
	"net/url"
	"strings"

	"github.com/edupilot/backend-go/internal/llm/provider"
)

// Khoá đã lưu chỉ được gửi tới nơi nó đã được nhập cho. Nơi gửi = scheme + host + cổng thực tế, tính theo loại, mô hình và địa chỉ mặc định.

// noDest: cấu hình không gửi khoá đi đâu (bản giả).
const noDest = "-"

// WithDecisionBaseURL đặt LLM_DECISION_BASE_URL: địa chỉ của mô hình quyết định `gemini-*` khi bản ghi không có địa chỉ riêng.
func WithDecisionBaseURL(u string) Option { return func(s *Service) { s.decisionBase = u } }

func origin(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Hostname() == "" {
		return ""
	}
	scheme, port := strings.ToLower(u.Scheme), u.Port()
	if port == "" {
		port = map[string]string{"http": "80", "https": "443"}[scheme]
	}
	return scheme + "://" + strings.ToLower(u.Hostname()) + ":" + port
}

// destModel là phần của một mô hình cần để tính nơi gửi.
type destModel struct {
	name    string
	enabled bool
}

// keyDest trả nơi gửi khoá; noDest = không gửi đi đâu; "" = không xác định được một nơi duy nhất (khi đó luôn đòi nhập khoá).
func (s *Service) keyDest(typ string, baseURL *string, models []destModel) string {
	base := ""
	if baseURL != nil {
		base = strings.TrimSpace(*baseURL)
	}
	switch {
	case typ == "fake":
		return noDest
	case typ != "decision":
		return origin(provider.BaseURLFor(typ, base))
	}
	// Mô hình thật đang bật quyết định nơi gửi; không có cái nào bật thì xét mọi mô hình thật đã lưu.
	of := func(onlyEnabled bool) map[string]bool {
		out := map[string]bool{}
		for _, m := range models {
			if m.name != FakeDecisionModel && (m.enabled || !onlyEnabled) {
				out[origin(provider.DecisionBaseFor(m.name, base, s.decisionBase))] = true
			}
		}
		return out
	}
	set := of(true)
	if len(set) == 0 {
		set = of(false)
	}
	switch len(set) {
	case 0:
		return noDest
	case 1:
		for d := range set {
			return d
		}
	}
	return ""
}

// CheckKeyDest chặn việc đổi nơi gửi mà giữ khoá đã lưu: 422 ở `api_key`. Gọi TRƯỚC mọi lời gọi mạng; UpdateProvider kiểm lại trong giao dịch.
func (s *Service) CheckKeyDest(cur Provider, in ProviderInput) error {
	if !cur.HasKey || in.APIKey != nil {
		return nil
	}
	old := make([]destModel, 0, len(cur.Models))
	for _, m := range cur.Models {
		old = append(old, destModel{m.Model, m.Enabled})
	}
	next := old
	if in.Models != nil {
		next = make([]destModel, 0, len(in.Models))
		for _, m := range in.Models {
			next = append(next, destModel{m.Model, m.Enabled == nil || *m.Enabled})
		}
	}
	to := s.keyDest(in.Type, in.BaseURL, next)
	if to == noDest || to != "" && to == s.keyDest(cur.Type, cur.BaseURL, old) {
		return nil
	}
	return invalid("api_key", "REQUIRED", "Đổi địa chỉ thì nhập lại khoá.")
}
