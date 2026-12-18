package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// RerankClient gọi một dịch vụ rerank cross-encoder qua HTTP (đợt 2, RAG_RERANK_URL). Không thêm service Python vào hệ thống:
// địa chỉ trỏ tới dịch vụ có sẵn bên ngoài (API kiểu Cohere / Jina `/v1/rerank`, hoặc text-embeddings-inference `/rerank`).
// Mặc định TẮT (URL rỗng). Giới hạn đã biết, phải làm trước khi bật trên web thật: lời gọi này CHƯA đi qua che danh tính,
// Scheduler và llm_audit như Stream / Structured; chỉ gửi câu hỏi và chữ của đoạn tài liệu.
type RerankClient struct {
	URL    string
	APIKey string // RAG_RERANK_API_KEY; rỗng = không gửi header Authorization
	Model  string // RAG_RERANK_MODEL; rỗng = không gửi trường model
	HTTP   *http.Client
}

// ErrRerank là lỗi của dịch vụ rerank; tầng gọi giữ thứ tự cũ.
var ErrRerank = errors.New("llm: rerank lỗi")

// rerankAllowed chặn rerank ngay trong mã (review #210): lời gọi gửi câu hỏi và đoạn tài liệu ra URL ngoài nhưng CHƯA che danh tính,
// chưa qua Scheduler và chưa ghi llm_audit. Chỉ đổi thành true trong cùng thay đổi bổ sung đủ ba việc đó. Đặt RAG_RERANK_URL lúc này không gửi gì đi.
const rerankAllowed = false

// RerankAllowed cho tầng nối dây biết rerank đã được phép bật chưa.
func RerankAllowed() bool { return rerankAllowed }

// ErrRerankBlocked: rerank đang bị chặn trong mã; không có byte nào được gửi đi.
var ErrRerankBlocked = fmt.Errorf("%w: đang bị chặn cho tới khi che danh tính, đi qua Scheduler và có ghi vết", ErrRerank)

type rerankItem struct {
	Index          int      `json:"index"`
	RelevanceScore *float64 `json:"relevance_score"`
	Score          *float64 `json:"score"`
}

// Rerank trả điểm theo ĐÚNG thứ tự docs. Hai dạng trả lời được chấp nhận: {"results":[{index, relevance_score}]} và [{index, score}].
func (c *RerankClient) Rerank(ctx context.Context, query string, docs []string) ([]float64, error) {
	if !rerankAllowed {
		return nil, ErrRerankBlocked
	}
	return c.post(ctx, query, docs)
}

// post là lời gọi HTTP thật; chỉ Rerank (đã qua cổng rerankAllowed) và test dùng.
func (c *RerankClient) post(ctx context.Context, query string, docs []string) ([]float64, error) {
	if c == nil || strings.TrimSpace(c.URL) == "" {
		return nil, fmt.Errorf("%w: chưa cấu hình", ErrRerank)
	}
	body := map[string]any{"query": query, "documents": docs, "texts": docs, "top_n": len(docs), "return_documents": false}
	if c.Model != "" {
		body["model"] = c.Model
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrRerank, err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.URL, bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrRerank, err)
	}
	req.Header.Set("Content-Type", "application/json")
	if c.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+c.APIKey)
	}
	hc := c.HTTP
	if hc == nil {
		hc = http.DefaultClient
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrRerank, err)
	}
	defer func() { _ = resp.Body.Close() }()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrRerank, err)
	}
	if resp.StatusCode/100 != 2 {
		return nil, fmt.Errorf("%w: HTTP %d", ErrRerank, resp.StatusCode)
	}
	var items []rerankItem
	var wrapped struct {
		Results []rerankItem `json:"results"`
	}
	if err := json.Unmarshal(data, &wrapped); err == nil && wrapped.Results != nil {
		items = wrapped.Results
	} else if err := json.Unmarshal(data, &items); err != nil {
		return nil, fmt.Errorf("%w: trả lời không đọc được", ErrRerank)
	}
	scores := make([]float64, len(docs))
	got := make([]bool, len(docs))
	for _, it := range items {
		if it.Index < 0 || it.Index >= len(docs) || got[it.Index] {
			return nil, fmt.Errorf("%w: chỉ số %d sai", ErrRerank, it.Index)
		}
		switch {
		case it.RelevanceScore != nil:
			scores[it.Index] = *it.RelevanceScore
		case it.Score != nil:
			scores[it.Index] = *it.Score
		default:
			return nil, fmt.Errorf("%w: thiếu điểm", ErrRerank)
		}
		got[it.Index] = true
	}
	for i, ok := range got {
		if !ok {
			return nil, fmt.Errorf("%w: thiếu điểm cho đoạn %d", ErrRerank, i)
		}
	}
	return scores, nil
}
