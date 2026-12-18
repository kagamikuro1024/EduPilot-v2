package rag

import (
	"slices"

	"github.com/google/uuid"
)

// RRFK là hằng k của Reciprocal Rank Fusion, cùng giá trị câu SQL RagSearch dùng để gộp vectơ với từ khoá.
const RRFK = 60

// FuseRRF gộp kết quả của nhiều lần truy xuất (câu gốc, bản viết lại tiếng Việt, bản tiếng Anh; đợt 2) bằng RRF k = 60:
// điểm của một đoạn = Σ 1 / (k + hạng) trên mọi danh sách có nó. Cosine giữ giá trị LỚN nhất để cổng an toàn vẫn đọc như một lần tìm.
// Đoạn kề (Cosine = Score = 0, nằm cuối mỗi danh sách) không tham gia xếp hạng: chỉ nối lại sau các đoạn chính, bỏ trùng, tối đa maxNeighbours.
// Hoà điểm thì giữ thứ tự của danh sách đầu tiên (câu gốc), để kết quả tất định.
func FuseRRF(k, maxNeighbours int, lists ...[]Hit) []Hit {
	if k <= 0 {
		k = DefaultTopK
	}
	type acc struct {
		hit   Hit
		score float64
		first int // thứ tự xuất hiện đầu tiên, dùng khi hoà
	}
	byID := map[uuid.UUID]*acc{}
	var order []*acc
	var neighbours []Hit
	for _, list := range lists {
		rank := 0
		for _, h := range list {
			if h.Cosine == 0 && h.Score == 0 {
				neighbours = append(neighbours, h)
				continue
			}
			rank++
			a, ok := byID[h.ChunkID]
			if !ok {
				a = &acc{hit: h, first: len(order)}
				byID[h.ChunkID] = a
				order = append(order, a)
			}
			a.score += 1 / float64(RRFK+rank)
			a.hit.Cosine = max(a.hit.Cosine, h.Cosine)
		}
	}
	slices.SortStableFunc(order, func(x, y *acc) int {
		switch {
		case x.score > y.score:
			return -1
		case x.score < y.score:
			return 1
		}
		return x.first - y.first
	})
	out := make([]Hit, 0, min(k, len(order))+maxNeighbours)
	seen := map[uuid.UUID]bool{}
	for _, a := range order[:min(k, len(order))] {
		a.hit.Score = a.score
		out = append(out, a.hit)
		seen[a.hit.ChunkID] = true
	}
	added := 0
	for _, h := range neighbours {
		if added >= maxNeighbours || seen[h.ChunkID] {
			continue
		}
		seen[h.ChunkID] = true
		out = append(out, h)
		added++
	}
	return out
}
