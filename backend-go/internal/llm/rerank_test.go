package llm_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
)

func rerankServer(t *testing.T, status int, reply string, seen *map[string]any) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if seen != nil {
			require.NoError(t, json.NewDecoder(r.Body).Decode(seen))
			(*seen)["_auth"] = r.Header.Get("Authorization")
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(reply))
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestRerankCohereShapeKeepsDocOrder(t *testing.T) {
	seen := map[string]any{}
	srv := rerankServer(t, 200, `{"results":[{"index":1,"relevance_score":0.9},{"index":0,"relevance_score":0.2}]}`, &seen)
	c := &llm.RerankClient{URL: srv.URL, APIKey: "k", Model: "m"}
	got, err := llm.RerankPost(c, t.Context(), "bắt tay ba bước", []string{"a", "b"})
	require.NoError(t, err)
	require.Equal(t, []float64{0.2, 0.9}, got)
	require.Equal(t, "bắt tay ba bước", seen["query"])
	require.Equal(t, "m", seen["model"])
	require.Equal(t, "Bearer k", seen["_auth"])
}

func TestRerankTEIShape(t *testing.T) {
	srv := rerankServer(t, 200, `[{"index":0,"score":0.1},{"index":1,"score":0.7}]`, nil)
	got, err := llm.RerankPost(&llm.RerankClient{URL: srv.URL}, t.Context(), "q", []string{"a", "b"})
	require.NoError(t, err)
	require.Equal(t, []float64{0.1, 0.7}, got)
}

func TestRerankRejectsBadReplies(t *testing.T) {
	for name, tc := range map[string]struct {
		status int
		reply  string
	}{
		"HTTP lỗi":        {500, `{}`},
		"thiếu đoạn":      {200, `{"results":[{"index":0,"relevance_score":0.5}]}`},
		"chỉ số ngoài":    {200, `{"results":[{"index":0,"relevance_score":0.5},{"index":5,"relevance_score":0.1}]}`},
		"trùng chỉ số":    {200, `[{"index":0,"score":1},{"index":0,"score":2}]`},
		"không có điểm":   {200, `[{"index":0},{"index":1}]`},
		"không phải JSON": {200, `xin chào`},
	} {
		srv := rerankServer(t, tc.status, tc.reply, nil)
		_, err := llm.RerankPost(&llm.RerankClient{URL: srv.URL}, t.Context(), "q", []string{"a", "b"})
		require.ErrorIs(t, err, llm.ErrRerank, name)
	}
	_, err := llm.RerankPost(&llm.RerankClient{}, t.Context(), "q", []string{"a"})
	require.ErrorIs(t, err, llm.ErrRerank, "chưa cấu hình")
}

// TestRerankBlockedSendsNothing (review #210): rerank đang bị chặn trong mã. Có URL cũng không gửi gì ra ngoài và trả ErrRerankBlocked.
func TestRerankBlockedSendsNothing(t *testing.T) {
	t.Parallel()
	hit := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { hit = true; w.WriteHeader(http.StatusOK) }))
	t.Cleanup(srv.Close)
	require.False(t, llm.RerankAllowed())
	_, err := (&llm.RerankClient{URL: srv.URL}).Rerank(t.Context(), "câu hỏi của [[SV_1]]", []string{"đoạn tài liệu"})
	require.ErrorIs(t, err, llm.ErrRerankBlocked)
	require.ErrorIs(t, err, llm.ErrRerank)
	require.False(t, hit, "không byte nào được gửi tới dịch vụ rerank")
}
