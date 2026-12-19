package rag

import (
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func ids(hs []Hit) []uuid.UUID {
	out := make([]uuid.UUID, len(hs))
	for i, h := range hs {
		out[i] = h.ChunkID
	}
	return out
}

// Đợt 2: đoạn có mặt ở cả câu gốc lẫn bản tiếng Anh vượt lên đầu; cosine lấy giá trị lớn nhất; điểm là tổng RRF.
func TestFuseRRFRewardsAgreement(t *testing.T) {
	a, b, c, d := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	vi := []Hit{{ChunkID: a, Cosine: .30, Score: 1}, {ChunkID: b, Cosine: .28, Score: 1}}
	en := []Hit{{ChunkID: c, Cosine: .52, Score: 1}, {ChunkID: b, Cosine: .47, Score: 1}, {ChunkID: d, Cosine: .40, Score: 1}}
	got := FuseRRF(8, 4, vi, en)
	require.Equal(t, []uuid.UUID{b, a, c, d}, ids(got))
	require.InDelta(t, 1.0/62+1.0/62, got[0].Score, 1e-12)
	require.InDelta(t, .47, got[0].Cosine, 1e-12, "giữ cosine lớn nhất của đoạn")
	require.InDelta(t, 1.0/61, got[1].Score, 1e-12)
}

func TestFuseRRFTieKeepsFirstListOrder(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	got := FuseRRF(8, 4, []Hit{{ChunkID: a, Cosine: .2, Score: 1}}, []Hit{{ChunkID: b, Cosine: .9, Score: 1}})
	require.Equal(t, []uuid.UUID{a, b}, ids(got), "hoà điểm: câu gốc đứng trước")
}

func TestFuseRRFCutsToKAndAppendsNeighboursOnce(t *testing.T) {
	a, b, c, n1, n2 := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	l1 := []Hit{{ChunkID: a, Cosine: .5, Score: 1}, {ChunkID: b, Cosine: .4, Score: 1}, {ChunkID: n1}}
	l2 := []Hit{{ChunkID: c, Cosine: .3, Score: 1}, {ChunkID: n1}, {ChunkID: n2}, {ChunkID: a}}
	got := FuseRRF(2, 1, l1, l2)
	require.Equal(t, []uuid.UUID{a, c, n1}, ids(got), "k = 2 đoạn chính, rồi tối đa 1 đoạn kề không trùng")
	require.Zero(t, got[2].Cosine, "đoạn kề không chi phối cổng")
}

func TestFuseCaseOutsideFinalK(t *testing.T) {
	formula := Hit{ChunkID: uuid.New(), Cosine: .15, Score: 1}
	record := Hit{ChunkID: uuid.New(), Cosine: .95, Score: 1, Text: "Ca M123", CaseHit: true}
	extra := Hit{ChunkID: uuid.New(), Text: "kề"}
	got := FuseRRF(1, 4, []Hit{record, extra}, []Hit{formula}, []Hit{formula})
	require.Equal(t, []uuid.UUID{formula.ChunkID, record.ChunkID, extra.ChunkID}, ids(got))
	require.InDelta(t, 2.0/61, got[0].Score, 1e-12)
	require.InDelta(t, .15, got[0].Cosine, 1e-12)
	require.Zero(t, got[1].Score)
	require.Zero(t, got[1].Cosine)

	// Vẫn trong K: không nhân đôi và không đổi điểm. Nếu rơi khỏi K, tính cả tiêu đề vào ngân sách.
	got = FuseRRF(1, 4, []Hit{record}, []Hit{record})
	require.Equal(t, []uuid.UUID{record.ChunkID}, ids(got))
	require.InDelta(t, .95, got[0].Cosine, 1e-12)
	record.Title = strings.Repeat("ớ", NeighbourRunes-len(record.Text))
	got = FuseRRF(1, 4, []Hit{record, extra}, []Hit{formula}, []Hit{formula})
	require.Equal(t, []uuid.UUID{formula.ChunkID, record.ChunkID}, ids(got))
	record.Title += "ứ"
	got = FuseRRF(1, 4, []Hit{record, extra}, []Hit{formula}, []Hit{formula})
	require.Equal(t, []uuid.UUID{formula.ChunkID, extra.ChunkID}, ids(got))
}

func TestFuseRRFSingleListKeepsOrder(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	got := FuseRRF(0, 4, []Hit{{ChunkID: a, Cosine: .2, Score: .9}, {ChunkID: b, Cosine: .6, Score: .8}})
	require.Equal(t, []uuid.UUID{a, b}, ids(got))
	require.Empty(t, FuseRRF(8, 4))
}

// Ngân sách đoạn kề dùng chung 3200 ký tự (text + heading + title) cho cả các lần tìm gộp lại, như một lần RagSearch.
func TestFuseRRFNeighbourRuneBudget(t *testing.T) {
	a, n1, n2, n3 := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	head := "Mục"
	nb := func(id uuid.UUID, text string) Hit {
		return Hit{ChunkID: id, Title: "Tài liệu", Heading: &head, Text: text}
	}
	main := Hit{ChunkID: a, Cosine: .5, Score: 1}
	// mỗi đoạn kề = 1400 + 3 + 8 = 1411 ký tự (đếm theo rune, tiếng Việt có dấu): hai đoạn = 2822 ≤ 3200, ba đoạn > 3200
	txt := strings.Repeat("ế", 1400)
	got := FuseRRF(8, 4, []Hit{main, nb(n1, txt)}, []Hit{main, nb(n2, txt), nb(n3, txt)})
	require.Equal(t, []uuid.UUID{a, n1, n2}, ids(got))
}
