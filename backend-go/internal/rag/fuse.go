package rag

import (
	"slices"
	"unicode/utf8"

	"github.com/google/uuid"
)

// RRFK là hằng k của Reciprocal Rank Fusion, cùng giá trị câu SQL RagSearch dùng để gộp vectơ với từ khoá.
const RRFK = 60

// NeighbourRunes khớp «chars <= 3200» của RagSearch (store/queries/rag.sql): tổng ký tự (text + heading + title) của các đoạn kề trong MỘT lần tìm.
// Gộp nhiều lần tìm không được vượt ngân sách chung đó, nếu không ngữ cảnh gửi model phình ra theo số bản viết lại.
const NeighbourRunes = 3200

func hitRunes(h Hit) int {
	n := utf8.RuneCountInString(h.Text) + utf8.RuneCountInString(h.Title)
	if h.Heading != nil {
		n += utf8.RuneCountInString(*h.Heading)
	}
	return n
}

// FuseRRF gộp kết quả của nhiều lần truy xuất (câu gốc, bản viết lại tiếng Việt, bản tiếng Anh; đợt 2) bằng RRF k = 60:
// điểm của một đoạn = Σ 1 / (k + hạng) trên mọi danh sách có nó. Cosine giữ giá trị LỚN nhất để cổng an toàn vẫn đọc như một lần tìm.
// Đoạn kề (Cosine = Score = 0, nằm cuối mỗi danh sách) không tham gia xếp hạng: chỉ nối lại sau các đoạn chính, bỏ trùng, tối đa maxNeighbours và NeighbourRunes ký tự cộng dồn
// (như SQL: lấy theo thứ tự, dừng ở đoạn làm tổng vượt ngân sách).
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
			// Phiếu là hit chính của câu gốc nhưng có thể rơi khỏi K sau
			// khi gộp. Nếu vẫn trong K, seen bên dưới sẽ bỏ bản dự phòng.
			if h.CaseHit && hitRunes(h) <= NeighbourRunes {
				h.Cosine, h.Score = 0, 0
				neighbours = append(neighbours, h)
			}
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
	added, runes := 0, 0
	for _, h := range neighbours {
		if seen[h.ChunkID] {
			continue
		}
		if runes += hitRunes(h); added >= maxNeighbours || runes > NeighbourRunes {
			break
		}
		seen[h.ChunkID] = true
		out = append(out, h)
		added++
	}
	return out
}
