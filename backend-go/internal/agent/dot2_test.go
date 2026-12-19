package agent

import (
	"context"
	"errors"
	"maps"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

// textRetr trả kết quả theo câu tìm; an toàn khi gọi song song (câu viết lại tìm song song).
type textRetr struct {
	mu    sync.Mutex
	by    map[string][]rag.Hit
	seen  []string
	codes map[string]string
}

// searched trả bản sao các câu đã tìm; goroutine tìm thêm bỏ lại còn ghi seen nên mọi chỗ đọc phải qua đây.
func (r *textRetr) searched() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.seen)
}

func (r *textRetr) SearchStudent(_ context.Context, q rag.Query) ([]rag.Hit, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.seen = append(r.seen, q.Text)
	if r.codes != nil {
		r.codes[q.Text] = q.CaseCode
	}
	if q.Vec == nil {
		return nil, errors.New("thiếu vectơ")
	}
	return r.by[q.Text], nil
}

func auxVec(context.Context, string) ([]float32, error) { return vec(3), nil }

func hit(id uuid.UUID, cos float64) rag.Hit {
	return rag.Hit{ChunkID: id, Title: "Mạng", Text: "đoạn " + id.String()[:4], Cosine: cos, Score: 1}
}

func ids(hs []rag.Hit) []uuid.UUID {
	out := make([]uuid.UUID, len(hs))
	for i, h := range hs {
		out[i] = h.ChunkID
	}
	return out
}

// Đợt 2: có bản viết lại thì tìm thêm bằng bản tiếng Việt và tiếng Anh rồi gộp RRF; đoạn mà slide tiếng Anh khớp được kéo vào ngữ cảnh.
func TestRewriteSearchesTwiceMoreAndFuses(t *testing.T) {
	t.Parallel()
	vi, en, both := uuid.New(), uuid.New(), uuid.New()
	r := newRig(t, false, 3)
	rt := &textRetr{by: map[string][]rag.Hit{
		"sau morris ai viet":              {hit(vi, .31), hit(both, .30)},
		"Sâu Morris do ai viết":           {hit(both, .36)},
		"Morris worm author release date": {hit(en, .58), hit(both, .50)},
	}}
	r.a.Rag, r.a.AuxEmbed = rt, auxVec
	var gotPrev string
	r.a.Rewrite = func(_ context.Context, text, prev string) (QueryRewrite, error) {
		gotPrev = prev
		return QueryRewrite{Vi: "Sâu Morris do ai viết", En: "Morris worm author release date"}, nil
	}
	out := r.respond(t, "sau morris ai viet")
	require.Empty(t, gotPrev)
	require.ElementsMatch(t, []string{"sau morris ai viet", "Sâu Morris do ai viết", "Morris worm author release date"}, rt.searched())
	require.Equal(t, []uuid.UUID{both, vi, en}, ids(out.Hits), "đoạn có ở cả ba lần tìm lên đầu; hoà điểm thì câu gốc trước")
	require.InDelta(t, .50, out.Hits[0].Cosine, 1e-9)
	require.EqualValues(t, 1, r.g.calls.Load(), "vẫn một lần sinh chữ")
}

func TestCaseCodeOnlyForOneRecord(t *testing.T) {
	for _, tc := range []struct{ text, want string }{
		{"Tính tỉ lệ luồng đã phân loại của Trúc T13, dùng phép chia nào?", "t13"},
		{"Trúc t34: làm phép trừ ra còn mấy luồng chưa phân loại?", "t34"},
		{"Bên Beacon tính cả chuẩn bị thì B15 chiếm tổng mấy phút?", "b15"},
		{"Áp tiêu chí thì ca S20 cần kiểm lần hai không?", "s20"},
		{"Độ phủ rà soát của Beacon B27?", "b27"},
		{"Số liệu của phiếu Lab007, LAB007 có đạt ngưỡng?", "lab007"},
		{"Bao nhiêu mẫu trong ca X1?", "x1"},
		{"So tỉ lệ ca T13 và T34", ""},
		{"Tổng lô 13 có bao nhiêu luồng?", ""},
		{"Dữ liệu T13_abc còn mấy dòng?", ""},
		{"Có bao nhiêu dòng thuộc ca T13-1?", ""},
		{"Giải thích TCP và chuẩn RFC3704", ""},
		{"SHA256 có bao nhiêu bit?", ""},
		{"Tính cả SHA256 thì dùng bao nhiêu bit?", ""},
		{"Ca “XY002” có bao nhiêu mẫu?", "xy002"},
		{"Độ phủ ABC7 và abc8?", ""},
		{"IPv6 có bao nhiêu địa chỉ?", ""},
		{"Tỉ lệ lỗi với TLS1.3 là gì?", ""},
		{"So sánh T13 và HTTP2", ""},
		{"Chương T13 nói về gì?", ""},
	} {
		require.Equal(t, tc.want, CaseCode(tc.text), tc.text)
	}
}

func TestCaseCodeOriginalOnly(t *testing.T) {
	const question = "Tính tỉ lệ của ca X25"
	const previous = "Số liệu ca Z13"
	const rewritten = "Tính tỉ lệ của ca Y17"
	formula := hit(uuid.New(), .12)
	record := rag.Hit{ChunkID: uuid.New(), Text: "Ca X25: 15 trên 30", CaseHit: true}
	for _, rewrite := range []bool{false, true} {
		r := newRig(t, false, 3)
		q := rag.Query{Text: previous + "\n" + question, Vec: vec(3), K: 1}
		rt := &textRetr{by: map[string][]rag.Hit{q.Text: {formula, record}, rewritten: {formula}}, codes: make(map[string]string)}
		r.a.Rag = rt
		if rewrite {
			r.a.AuxEmbed = auxVec
			r.a.Rewrite = func(context.Context, string, string) (QueryRewrite, error) {
				return QueryRewrite{Vi: rewritten}, nil
			}
		}
		got, err := r.a.retrieve(t.Context(), q, question, previous)
		require.NoError(t, err)
		require.Equal(t, []uuid.UUID{formula.ChunkID, record.ChunkID}, ids(got))
		require.True(t, r.a.GateBelow(got))
		want := map[string]string{q.Text: "x25"}
		if rewrite {
			want[rewritten] = ""
		}
		rt.mu.Lock()
		actual := maps.Clone(rt.codes)
		rt.mu.Unlock()
		require.Equal(t, want, actual)
	}
}

func TestRewriteFailureOrTimeoutKeepsOriginal(t *testing.T) {
	t.Parallel()
	a := uuid.New()
	for name, rw := range map[string]Rewriter{
		"lỗi": func(context.Context, string, string) (QueryRewrite, error) {
			return QueryRewrite{}, errors.New("hết lượt")
		},
		"quá giờ": func(ctx context.Context, _, _ string) (QueryRewrite, error) {
			<-ctx.Done()
			return QueryRewrite{Vi: "muộn", En: "late"}, nil
		},
		"trùng câu gốc": func(context.Context, string, string) (QueryRewrite, error) {
			return QueryRewrite{Vi: "  TCP la gi ", En: "tcp là gì"}, nil
		},
	} {
		r := newRig(t, false, 3)
		rt := &textRetr{by: map[string][]rag.Hit{"tcp là gì": {hit(a, .6)}}}
		r.a.Rag, r.a.Rewrite, r.a.RewriteTimeout, r.a.AuxEmbed = rt, rw, 30*time.Millisecond, auxVec
		start := time.Now()
		out := r.respond(t, "tcp là gì")
		require.Less(t, time.Since(start), 2*time.Second, name)
		require.Equal(t, []string{"tcp là gì"}, rt.searched(), name)
		require.Equal(t, []uuid.UUID{a}, ids(out.Hits), name)
	}
}

func TestRewriteQueriesDropsDuplicatesAndJunk(t *testing.T) {
	t.Parallel()
	long := string(make([]rune, rewriteMaxRunes+1))
	require.Equal(t, []string{"Morris worm"}, rewriteQueries("sâu morris", QueryRewrite{Vi: "Sau Morris", En: " Morris   worm "}))
	require.Empty(t, rewriteQueries("x", QueryRewrite{Vi: long, En: ""}))
	require.Equal(t, []string{"Sâu Morris là gì"}, rewriteQueries("x", QueryRewrite{Vi: "Sâu Morris là gì", En: "sau morris la gi"}), "hai bản trùng nhau sau khi bỏ dấu chỉ tìm một lần")
}

// Câu nối tiếp: tìm gốc vẫn bằng câu trước ghép câu này (L6); bộ viết lại nhận câu trước riêng để viết thành câu đứng riêng.
func TestRewriteFollowUpGetsPrevious(t *testing.T) {
	t.Parallel()
	r := newRig(t, false, 3)
	joined := topicQ + "\nCho ví dụ đi"
	rt := &textRetr{by: map[string][]rag.Hit{joined: {hit(uuid.New(), .55)}}}
	r.a.Rag, r.a.AuxEmbed = rt, auxVec
	var gotText, gotPrev string
	r.a.Rewrite = func(_ context.Context, text, prev string) (QueryRewrite, error) {
		gotText, gotPrev = text, prev
		return QueryRewrite{}, nil
	}
	_, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Cho ví dụ đi", History: talk(topicQ)})
	require.NoError(t, err)
	require.Equal(t, "Cho ví dụ đi", gotText)
	require.Equal(t, topicQ, gotPrev)
	require.Equal(t, []string{joined}, rt.searched())
}

func TestRerankReordersMainHitsKeepsNeighbours(t *testing.T) {
	t.Parallel()
	a, b, c, n := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	ag := &Agent{}
	hits := []rag.Hit{hit(a, .6), hit(b, .5), hit(c, .4), {ChunkID: n, Text: "kề"}}
	var docs []string
	ag.Rerank = func(_ context.Context, q string, d []string) ([]float64, error) {
		require.Equal(t, "câu hỏi", q)
		docs = d
		return []float64{0.1, 0.9, 0.5}, nil
	}
	got := ag.rerank(t.Context(), "câu hỏi", hits)
	require.Len(t, docs, 3, "đoạn kề không gửi đi chấm")
	require.Equal(t, []uuid.UUID{b, c, a, n}, ids(got))

	for name, rr := range map[string]Reranker{
		"lỗi":        func(context.Context, string, []string) ([]float64, error) { return nil, errors.New("503") },
		"thiếu điểm": func(context.Context, string, []string) ([]float64, error) { return []float64{1}, nil },
		"quá giờ": func(ctx context.Context, _ string, _ []string) ([]float64, error) {
			<-ctx.Done()
			return nil, ctx.Err()
		},
	} {
		ag := &Agent{Rerank: rr, RerankTimeout: 20 * time.Millisecond}
		require.Equal(t, ids(hits), ids(ag.rerank(t.Context(), "q", hits)), name)
	}
}

func TestDefaultsOffKeepOneSearch(t *testing.T) {
	t.Parallel()
	r := newRig(t, false, 3)
	out := r.respond(t, "Cảnh báo học vụ là gì?")
	require.EqualValues(t, 1, r.r.calls.Load(), "không bật cờ: đúng một lần tìm như trước")
	require.Len(t, out.Hits, 1)
}

func TestRoutingOptionsKeepLessonFormatsInCourse(t *testing.T) {
	t.Parallel()
	for _, o := range routeOptions {
		switch o.Key {
		case "KIEN_THUC":
			require.Contains(t, o.Text, "viết code minh hoạ")
			require.Contains(t, o.Text, "dịch thuật ngữ")
		case "KHAC":
			require.Contains(t, o.Text, "không dính tới môn")
		}
	}
}

// errRetr: lần tìm bằng câu gốc lỗi.
type errRetr struct{}

func (errRetr) SearchStudent(context.Context, rag.Query) ([]rag.Hit, error) {
	return nil, errors.New("db lỗi")
}

// TestRetrieveSharedDeadline (review #210): RewriteTimeout là hạn chung cho viết lại + nhúng + tìm thêm. Bản viết lại về ngay nhưng bước nhúng câu viết lại treo
// thì truy xuất vẫn xong trong hạn và giữ kết quả câu gốc; lần tìm gốc lỗi thì không chờ việc viết lại.
func TestRetrieveSharedDeadline(t *testing.T) {
	t.Parallel()
	a := uuid.New()
	r := newRig(t, false, 3)
	rt := &textRetr{by: map[string][]rag.Hit{"tcp là gì": {hit(a, .6)}}}
	r.a.Rag, r.a.RewriteTimeout = rt, 80*time.Millisecond
	r.a.Rewrite = func(context.Context, string, string) (QueryRewrite, error) {
		return QueryRewrite{Vi: "Giao thức TCP là gì", En: "what is TCP"}, nil
	}
	hang := make(chan struct{})
	t.Cleanup(func() { close(hang) })
	r.a.AuxEmbed = func(context.Context, string) ([]float32, error) {
		<-hang // nhúng câu viết lại treo và KHÔNG nhìn ctx
		return nil, errors.New("muộn")
	}
	q := rag.Query{Text: "tcp là gì", Vec: []float32{1}}
	start := time.Now()
	hits, err := r.a.retrieve(t.Context(), q, "tcp là gì", "")
	require.NoError(t, err)
	require.Less(t, time.Since(start), time.Second, "bước tìm thêm bị cắt theo hạn chung")
	require.Equal(t, []uuid.UUID{a}, ids(hits))

	// Pha hai dùng Agent mới: goroutine bỏ lại của pha một còn đọc các trường của r.a, không được ghi đè chúng.
	r2 := newRig(t, false, 3)
	r2.a.Rag, r2.a.AuxEmbed, r2.a.RewriteTimeout = errRetr{}, auxVec, 5*time.Second
	r2.a.Rewrite = func(ctx context.Context, _, _ string) (QueryRewrite, error) {
		<-ctx.Done()
		return QueryRewrite{}, ctx.Err()
	}
	start = time.Now()
	_, err = r2.a.retrieve(t.Context(), q, "tcp là gì", "")
	require.Error(t, err)
	require.Less(t, time.Since(start), time.Second, "lần tìm gốc lỗi thì không chờ việc viết lại")
}

// Review #210: bộ viết lại không nhìn ctx vẫn bị cắt đúng hạn chung, kết quả là đúng lần tìm câu gốc.
func TestRetrieveEnforcesDeadlineWhenRewriterIgnoresCtx(t *testing.T) {
	t.Parallel()
	a := uuid.New()
	r := newRig(t, false, 3)
	r.a.Rag = &textRetr{by: map[string][]rag.Hit{"tcp là gì": {hit(a, .6)}}}
	r.a.RewriteTimeout, r.a.AuxEmbed = 50*time.Millisecond, auxVec
	hang := make(chan struct{})
	t.Cleanup(func() { close(hang) })
	r.a.Rewrite = func(context.Context, string, string) (QueryRewrite, error) {
		<-hang
		return QueryRewrite{Vi: "muộn", En: "late"}, nil
	}
	start := time.Now()
	hits, err := r.a.retrieve(t.Context(), rag.Query{Text: "tcp là gì", Vec: vec(3)}, "tcp là gì", "")
	require.NoError(t, err)
	require.Less(t, time.Since(start), time.Second)
	require.Equal(t, []uuid.UUID{a}, ids(hits))
}

// Review #210: một lần nhúng / tìm thêm lỗi thì bỏ HẾT kết quả phụ, kết quả y hệt lần tìm câu gốc (không gộp RRF, điểm và cosine giữ nguyên).
func TestRetrieveAnyExtraFailureDiscardsAllExtras(t *testing.T) {
	t.Parallel()
	a, vi, en := uuid.New(), uuid.New(), uuid.New()
	orig := hit(a, .6)
	by := map[string][]rag.Hit{"tcp là gì": {orig}, "Giao thức TCP là gì": {hit(vi, .9)}, "what is TCP": {hit(en, .8)}}
	rewrite := func(context.Context, string, string) (QueryRewrite, error) {
		return QueryRewrite{Vi: "Giao thức TCP là gì", En: "what is TCP"}, nil
	}
	q := rag.Query{Text: "tcp là gì", Vec: vec(3)}
	for name, aux := range map[string]func(context.Context, string) ([]float32, error){
		"nhúng bản tiếng Anh lỗi": func(_ context.Context, text string) ([]float32, error) {
			if text == "what is TCP" {
				return nil, errors.New("hết lượt")
			}
			return vec(3), nil
		},
	} {
		r := newRig(t, false, 3)
		r.a.Rag, r.a.Rewrite, r.a.AuxEmbed = &textRetr{by: by}, rewrite, aux
		hits, err := r.a.retrieve(t.Context(), q, "tcp là gì", "")
		require.NoError(t, err, name)
		require.Equal(t, []rag.Hit{orig}, hits, name)
	}
	// tìm thêm (không phải nhúng) lỗi: bản tiếng Việt không có vectơ nên SearchStudent của textRetr báo lỗi
	r := newRig(t, false, 3)
	r.a.Rag, r.a.Rewrite = &textRetr{by: by}, rewrite
	r.a.AuxEmbed = func(_ context.Context, text string) ([]float32, error) {
		if text == "Giao thức TCP là gì" {
			return nil, nil
		}
		return vec(3), nil
	}
	hits, err := r.a.retrieve(t.Context(), q, "tcp là gì", "")
	require.NoError(t, err)
	require.Equal(t, []rag.Hit{orig}, hits)
}

// Review #210: ctx cha bị huỷ trong lúc chờ phần phụ thì truy xuất trả lỗi huỷ, không âm thầm đi tiếp với câu gốc.
func TestRetrievePropagatesParentCancel(t *testing.T) {
	t.Parallel()
	r := newRig(t, false, 3)
	r.a.Rag = &textRetr{by: map[string][]rag.Hit{"tcp là gì": {hit(uuid.New(), .6)}}}
	r.a.RewriteTimeout, r.a.AuxEmbed = 5*time.Second, auxVec
	r.a.Rewrite = func(ctx context.Context, _, _ string) (QueryRewrite, error) {
		<-ctx.Done()
		return QueryRewrite{}, ctx.Err()
	}
	ctx, cancel := context.WithCancel(t.Context())
	time.AfterFunc(30*time.Millisecond, cancel)
	start := time.Now()
	_, err := r.a.retrieve(ctx, rag.Query{Text: "tcp là gì", Vec: vec(3)}, "tcp là gì", "")
	require.ErrorIs(t, err, context.Canceled)
	require.Less(t, time.Since(start), time.Second)
}

// Review #210: bật viết lại đổi khoá cache câu trả lời, để câu cache lúc tắt không phát lại lúc bật.
func TestAnswerCacheKeyDiffersWhenRewriteOn(t *testing.T) {
	t.Parallel()
	r := newRig(t, false, 3)
	r.a.Cache = &AnswerCache{Redis: memKV{}}
	key := func() string {
		return r.a.answerCacheKey(t.Context(), r.tc, Input{Text: "Quy chế cảnh báo học vụ quy định ra sao"}, Classification{})
	}
	off := key()
	r.a.Rewrite, r.a.AuxEmbed = func(context.Context, string, string) (QueryRewrite, error) { return QueryRewrite{}, nil }, auxVec
	require.NotEmpty(t, off)
	require.NotEqual(t, off, key())
}

// slowOrig: lần tìm câu gốc chậm hơn hạn chung, các lần tìm khác về ngay; không nhìn ctx.
type slowOrig struct {
	textRetr
	orig  string
	delay time.Duration
}

func (r *slowOrig) SearchStudent(ctx context.Context, q rag.Query) ([]rag.Hit, error) {
	if q.Text == r.orig {
		time.Sleep(r.delay)
	}
	return r.textRetr.SearchStudent(ctx, q)
}

// Review #210: lần tìm gốc về sau khi hạn chung đã hết, dù phần thêm đã xong từ trước thì vẫn bỏ (không gộp sau quá hạn); ctx cha huỷ trong lúc đó thì trả lỗi huỷ.
func TestRetrieveSlowOriginalDiscardsExpiredExtras(t *testing.T) {
	t.Parallel()
	a, vi := uuid.New(), uuid.New()
	orig := hit(a, .6)
	mk := func() *Agent {
		r := newRig(t, false, 3)
		r.a.Rag = &slowOrig{textRetr: textRetr{by: map[string][]rag.Hit{"tcp là gì": {orig}, "Giao thức TCP là gì": {hit(vi, .9)}}}, orig: "tcp là gì", delay: 150 * time.Millisecond}
		r.a.RewriteTimeout, r.a.AuxEmbed = 30*time.Millisecond, auxVec
		r.a.Rewrite = func(context.Context, string, string) (QueryRewrite, error) {
			return QueryRewrite{Vi: "Giao thức TCP là gì"}, nil
		}
		return r.a
	}
	q := rag.Query{Text: "tcp là gì", Vec: vec(3)}
	hits, err := mk().retrieve(t.Context(), q, "tcp là gì", "")
	require.NoError(t, err)
	require.Equal(t, []rag.Hit{orig}, hits)

	ctx, cancel := context.WithCancel(t.Context())
	time.AfterFunc(20*time.Millisecond, cancel)
	_, err = mk().retrieve(ctx, q, "tcp là gì", "")
	require.ErrorIs(t, err, context.Canceled)
}
