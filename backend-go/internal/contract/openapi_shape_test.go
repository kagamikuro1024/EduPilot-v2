package contract

import (
	"os"
	"strconv"
	"strings"
	"testing"
)

// DEF-R2-01 (TC-P0-02/21): `parameters:` để trống (= null) làm `redocly lint` báo lỗi struct; để không có tham số thì bỏ hẳn khoá.
func TestOpenAPINoEmptyParameters(t *testing.T) {
	b, err := os.ReadFile("../../api/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(string(b), "\n")
	indent := func(s string) int { return len(s) - len(strings.TrimLeft(s, " ")) }
	for i, l := range lines {
		if strings.TrimSpace(l) != "parameters:" {
			continue
		}
		for j := i + 1; j < len(lines); j++ {
			if strings.TrimSpace(lines[j]) == "" {
				continue
			}
			if indent(lines[j]) <= indent(l) && !strings.HasPrefix(strings.TrimSpace(lines[j]), "- ") {
				t.Errorf("openapi.yaml:%d: `parameters:` rỗng (null) — bỏ khoá hoặc dùng []", i+1)
			}
			break
		}
	}
}

// N4 (Sprint 12, mốc 0): trần lời gọi AI trong ngày chặn ở cổng nên các thao tác có gọi nhà cung cấp phải khai báo mã thật:
// 429 AI_DAILY_LIMIT khi hết lượt, 503 khi không đọc được bộ đếm. Kịch bản gọi thật từng cặp nằm ở scenarios_*_test.go (không miễn trừ).
func TestOpenAPIDailyCapStatusesDeclared(t *testing.T) {
	prod, _ := loadBoth(t)
	want := map[string][]int{
		"createLLMProvider": {429, 503},
		"updateLLMProvider": {429, 503},
		"editDocumentChunk": {429, 503},
		"retryThreadAskAI":  {503},
	}
	seen := map[string]bool{}
	for _, o := range prod.Operations() {
		for _, st := range want[o.ID] {
			seen[o.ID] = true
			if o.Op.Responses.Value(strconv.Itoa(st)) == nil {
				t.Errorf("%s (%s) chưa khai báo %d", o.ID, o.Key(), st)
			}
		}
	}
	for id := range want {
		if !seen[id] {
			t.Errorf("không thấy thao tác %s trong spec", id)
		}
	}
}
