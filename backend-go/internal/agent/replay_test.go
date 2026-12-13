package agent

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

type memKV map[string]string

func (m memKV) GetString(_ context.Context, k string) (string, bool, error) {
	v, ok := m[k]
	return v, ok, nil
}
func (m memKV) SetString(_ context.Context, k, v string, _ int) error { m[k] = v; return nil }

// visRetr là retr biết kiểm tài liệu nguồn: hidden = tài liệu không còn hiện với sinh viên.
type visRetr struct {
	Retriever
	hidden map[uuid.UUID]bool
	err    error
	asked  []uuid.UUID
}

func (v *visRetr) VisibleToStudents(_ context.Context, _ uuid.UUID, docs []uuid.UUID) (bool, error) {
	v.asked = docs
	for _, d := range docs {
		if v.hidden[d] {
			return false, v.err
		}
	}
	return v.err == nil, v.err
}

// TestReplayKeepsSources (L23): sinh viên thứ hai hỏi cùng câu nhận đúng nguồn và độ tin cậy của lần đầu, không gọi lại model; nguồn bị ẩn thì coi như không có cache.
func TestReplayKeepsSources(t *testing.T) {
	t.Parallel()
	r := newRig(t, true, 3)
	page, cited, context2 := 12, uuid.New(), uuid.New()
	r.r.hits = []rag.Hit{
		{DocumentID: cited, Title: "Quy chế học vụ", PageNo: &page, Text: "Sinh viên bị cảnh báo học vụ khi điểm trung bình dưới 1,2.", Cosine: 0.6},
		{DocumentID: context2, Title: "Quy chế học phần", Text: "Điều 5.", Cosine: 0.5},
		{DocumentID: cited, Title: "Quy chế học vụ", Text: "Điều 6.", Cosine: 0.5},
	}
	src := &visRetr{Retriever: r.r, hidden: map[uuid.UUID]bool{}}
	r.a.Rag = src
	r.a.Cache = &AnswerCache{Redis: memKV{}}
	const q = "Quy chế cảnh báo học vụ quy định ra sao"
	threshold := decimal.RequireFromString("0.50")

	first := r.respond(t, q)
	text, cites := ExtractCitations("Sinh viên bị cảnh báo học vụ khi điểm trung bình dưới 1,2 [1].", first.Hits)
	meta := first.Metadata(text, threshold, false, 0)
	require.True(t, meta.Confidence.Valid)
	require.False(t, meta.LowConfidence)
	r.a.StoreAnswer(t.Context(), first, text, cites, meta)

	ask := func() Outcome { // người hỏi khác
		tc := r.tc
		tc.UserID, tc.SessionID = uuid.New(), uuid.New()
		out, err := r.a.Respond(t.Context(), tc, Input{Text: q})
		require.NoError(t, err)
		return out
	}
	again := ask()
	require.True(t, again.Cached)
	require.Equal(t, text, again.Canned)
	require.Equal(t, cites, again.Replay.Citations)
	require.Len(t, again.Replay.Citations, 1)
	require.Equal(t, []uuid.UUID{cited, context2}, src.asked, "kiểm mọi tài liệu đã đưa vào lời nhắc, không chỉ tài liệu được dẫn")
	got := again.Metadata(again.Canned, threshold, false, 0)
	require.True(t, got.Confidence.Valid)
	require.True(t, meta.Confidence.Decimal.Equal(got.Confidence.Decimal))
	require.True(t, meta.Groundedness.Equal(got.Groundedness))
	require.True(t, meta.RetrievalScore.Equal(got.RetrievalScore))
	require.False(t, got.LowConfidence)
	require.True(t, again.Metadata(again.Canned, decimal.RequireFromString("1.01"), false, 0).LowConfidence, "giảng viên nâng ngưỡng sau khi cache: theo ngưỡng hiện tại")
	calls := r.g.calls.Load()
	require.EqualValues(t, 1, calls)

	for name, breakIt := range map[string]func(){
		"ẩn tài liệu được dẫn":              func() { src.hidden = map[uuid.UUID]bool{cited: true} },
		"ẩn tài liệu chỉ nằm ở ngữ cảnh":    func() { src.hidden = map[uuid.UUID]bool{context2: true} },
		"không kiểm được":                   func() { src.err = errors.New("DB lỗi") },
		"nguồn truy xuất không hỗ trợ kiểm": func() { r.a.Rag = r.r },
	} {
		src.hidden, src.err, r.a.Rag = map[uuid.UUID]bool{}, nil, src
		breakIt()
		out := ask()
		require.False(t, out.Cached, name)
		require.NotEmpty(t, out.CacheKey, name)
		calls++
		require.Equal(t, calls, r.g.calls.Load(), name+": trả lời lại từ tài liệu còn hiện")
	}
}

// TestReplayLibraryFollowsSearch: tìm tài liệu luôn chạy lại; danh sách khác lần trước thì không phát câu cũ.
func TestReplayLibraryFollowsSearch(t *testing.T) {
	t.Parallel()
	r := newRig(t, true, 3)
	r.a.Cache = &AnswerCache{Redis: memKV{}}
	const q = "Tìm slide về chữ ký số giúp em"
	first := r.respond(t, q)
	require.NotEmpty(t, first.CacheKey)
	meta := first.Metadata("Có một tài liệu.", decimal.RequireFromString("0.50"), false, 0)
	r.a.StoreAnswer(t.Context(), first, "Có một tài liệu.", nil, meta)
	again := r.respond(t, q)
	require.True(t, again.Cached)
	require.True(t, again.Metadata(again.Canned, decimal.RequireFromString("0.50"), false, 0).Confidence.Valid)
	old := first
	old.Sources = []Source{{Title: "Tài liệu đã gỡ"}}
	r.a.StoreAnswer(t.Context(), old, "Có tài liệu đã gỡ.", nil, meta)
	require.False(t, r.respond(t, q).Cached)
}
