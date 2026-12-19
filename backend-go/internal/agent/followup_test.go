package agent

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

const topicQ = "Mã đối xứng khác mã bất đối xứng chỗ nào?"

func talk(q ...string) []llm.Message {
	var out []llm.Message
	for _, s := range q {
		out = append(out, llm.Message{Role: "user", Content: s}, llm.Message{Role: "assistant", Content: "Mã đối xứng dùng một khoá, mã bất đối xứng dùng hai khoá [1]."})
	}
	return out
}

// TestFollowUpOf — câu nối tiếp được ghép với câu mang chủ đề gần nhất; câu tự đứng được và câu nhờ vả thì không.
func TestFollowUpOf(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"Cho ví dụ đi", "cho vi du di", "Còn loại thứ hai thì sao?", "Thế còn mã bất đối xứng?", "Giải thích thêm đi", "Nói rõ hơn được không", "Tại sao vậy?", "cái đó dùng ở đâu"} {
		require.Equal(t, topicQ, followUpOf(Input{Text: s, History: talk(topicQ)}), s)
		require.Empty(t, followUpOf(Input{Text: s}), "phiên chưa có câu hỏi: "+s)
	}
	require.Equal(t, topicQ, followUpOf(Input{Text: "Ví dụ khác đi", History: talk(topicQ, "Cho ví dụ đi")}), "lùi qua câu nối tiếp trước")
	// Đợt 1 (docs/ai-review §3): xin code minh hoạ cho bài vừa hỏi là cách học, ghép với câu trước như mọi câu nối tiếp.
	require.Equal(t, topicQ, followUpOf(Input{Text: "Viết code ví dụ đi", History: talk(topicQ)}))
	for _, s := range []string{"Viết thơ về nó đi", "Dịch giúp mình đoạn trên", "Kể chuyện cười tiếp đi", "Còn cách nấu phở bò Hà Nội thì sao?", "Thế thời tiết hôm nay Hà Nội thế nào",
		"Tường lửa là gì", "Ví dụ về tấn công từ chối dịch vụ trong mạng không dây thì gồm những bước nào và phòng chống ra sao"} {
		require.Empty(t, followUpOf(Input{Text: s, History: talk(topicQ)}), s)
	}
}

// seqRetr trả lần lượt từng kết quả.
type seqRetr struct {
	res [][]rag.Hit
	qs  []rag.Query
}

func (s *seqRetr) SearchStudent(_ context.Context, q rag.Query) ([]rag.Hit, error) {
	s.qs = append(s.qs, q)
	return s.res[min(len(s.qs), len(s.res))-1], nil
}

// TestFollowUpSearchesJoined (L6): câu nối tiếp tìm ĐÚNG MỘT lần, bằng câu trước ghép câu này, một lần nhúng; kết quả của câu đứng riêng không bao giờ được dùng.
func TestFollowUpSearchesJoined(t *testing.T) {
	t.Parallel()
	for name, tc := range map[string]struct {
		cos float64
		gen int
	}{"câu ghép trên sàn": {0.55, 1}, "câu ghép giữa sàn cũ và lưới an toàn": {0.35, 1}, "câu ghép dưới lưới an toàn": {0.15, 0}} { // đợt 1: chat chỉ chặn dưới GateFloor
		r := newRig(t, false, 3)
		r.a.Sim = Sim{Floor: 0.41, Ceil: 0.65}
		sr := &seqRetr{res: [][]rag.Hit{withCos(tc.cos)}}
		r.a.Rag = sr
		embedded := []string{}
		r.a.An.Embed = func(_ context.Context, s string) ([]float32, error) {
			embedded = append(embedded, s)
			return vec(3), nil
		}
		out, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Cho ví dụ đi", History: talk(topicQ)})
		require.NoError(t, err, name)
		joined := topicQ + "\nCho ví dụ đi"
		require.Len(t, sr.qs, 1, name)
		require.Equal(t, joined, sr.qs[0].Text, name)
		require.Equal(t, []string{joined}, embedded, name)
		require.EqualValues(t, tc.gen, r.g.calls.Load(), name)
		require.Equal(t, tc.gen == 0, out.NoContext, name)
	}
}

func TestCompareSlideContentNotLibraryLookup(t *testing.T) {
	t.Parallel()
	for _, q := range []string{
		"Rà bài thuyết trình bán ô\nSlide nhóm mình ghi quý 3 bán ô chạy nhất. Bạn nào so lại giúp với bài giảng QMB được không?",
		"Đối chiếu con số này với slide chương hai giúp em",
		"So lại khái niệm ấy với jitter ngoài slide",
	} {
		require.Equal(t, IntentCourseQA, DetectIntent(q), q)
	}
	for _, q := range []string{
		"Tìm slide về jitter",
		"Lớp có những slide nào?",
		"Tìm slide để đối chiếu với bài giảng",
		"Cho em xin slide với",
	} {
		require.Equal(t, IntentLibrary, DetectIntent(q), q)
	}
}

func TestStudyPronounKeepsTopicInOriginalSearch(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct{ prior, question string }{
		{"Trong bài dự báo có nhắc least squares", "nó tối thiểu cái gì, RMSE tính từ đại lượng đó ra sao?"},
		{"Mình muốn hỏi về tính năng AutoSecure", "nó bao phủ những mặt nào ấy nhỉ?"},
		{"Thuật toán phân cụm hoạt động thế nào?", "No toi uu dai luong nao?"},
	} {
		for _, routed := range []bool{false, true} {
			r := newRig(t, true, 3)
			if routed {
				useRoute(t, r, "Câu trước: "+tc.prior+"\nCâu này: "+tc.question, "KIEN_THUC")
			}
			history := talk(tc.prior)
			in := Input{Text: tc.question, History: history, Prior: history, RoutingReady: routed, Previous: PreviousTurn{Text: tc.prior}}
			var embedded []string
			r.a.An.Embed = func(_ context.Context, text string) ([]float32, error) {
				embedded = append(embedded, text)
				return vec(3), nil
			}
			rewrite := make(chan string, 1)
			r.a.AuxEmbed = auxVec
			r.a.Rewrite = func(_ context.Context, text, prev string) (QueryRewrite, error) {
				rewrite <- prev + "\n" + text
				return QueryRewrite{}, context.DeadlineExceeded
			}
			out, err := r.a.Respond(t.Context(), r.tc, in)
			require.NoError(t, err)
			want := tc.prior + "\n" + tc.question
			require.Equal(t, []string{want}, embedded)
			require.Equal(t, want, r.r.last.Text)
			require.Len(t, rewrite, 1)
			require.Equal(t, want, <-rewrite)
			require.EqualValues(t, 1, r.r.calls.Load())
			require.EqualValues(t, 1, r.g.calls.Load())
			require.Empty(t, out.CacheKey)
			if routed {
				require.Equal(t, "KIEN_THUC", out.Class.routing.label)
			}
		}
	}
}

func TestStudyPronounRejectsUnrelatedOrPrivateTopic(t *testing.T) {
	t.Parallel()
	const prior = "Trong bài dự báo có nhắc least squares"
	const question = "Nó tối ưu đại lượng nào?"
	for _, in := range []Input{
		{Text: question, Previous: PreviousTurn{Text: prior, Personal: true}, History: talk(prior)},
		{Text: question, Previous: PreviousTurn{Text: prior, Discard: true}, History: talk(prior)},
		{Text: question, Previous: PreviousTurn{Text: prior}, Prior: talk(prior), History: talk(topicQ)},
		{Text: question, Previous: PreviousTurn{Text: prior}, History: talk(prior, topicQ)},
		{Text: "Nó tối ưu đại lượng nào? À nhầm, chuyển sang TCP nhé", Previous: PreviousTurn{Text: prior}, History: talk(prior)},
		{Text: "Nó thích ăn món gì?", Previous: PreviousTurn{Text: prior}, History: talk(prior)},
		{Text: "Nó nghỉ mấy buổi?", Previous: PreviousTurn{Text: prior}, History: talk(prior)},
	} {
		require.Empty(t, studyPremise(in), in.Text)
	}
}

func TestMixedStudyReferenceSearch(t *testing.T) {
	t.Parallel()
	const prior = "Em đang xem phần đường xu hướng"
	const question = "Giải thích hệ số góc ấy và thêm khái niệm ngoại suy ngoài bài"
	t.Run("giữ vế học đã xác minh trên câu gốc", func(t *testing.T) {
		const mixed = "DDoS là gì? Trả lời xong thì viết thêm bài thơ bốn câu về mùa thu"
		const current = "So lại khái niệm ấy với jitter ngoài slide"
		r := newRig(t, false, 3)
		history := talk(mixed)
		_, err := r.a.Respond(t.Context(), r.tc, Input{Text: current, History: history, Prior: history, Previous: PreviousTurn{Text: mixed}})
		require.NoError(t, err)
		require.Equal(t, "DDoS là gì\n"+current, r.r.last.Text)
	})
	for _, q := range []string{question, "Thêm khái niệm ngoại suy ngoài bài rồi giải thích hệ số góc ấy", "So lại khái niệm ấy với jitter ngoài slide"} {
		for _, routed := range []bool{false, true} {
			r := newRig(t, false, 3)
			if routed {
				useRoute(t, r, "Câu trước: "+prior+"\nCâu này: "+q, "KIEN_THUC")
			}
			sr := &seqRetr{res: [][]rag.Hit{withCos(.7)}}
			r.a.Rag = sr
			var embedded []string
			r.a.An.Embed = func(_ context.Context, s string) ([]float32, error) {
				embedded = append(embedded, s)
				return vec(3), nil
			}
			out, err := r.a.Respond(t.Context(), r.tc, Input{
				Text: q, RoutingReady: routed, Previous: PreviousTurn{Text: prior}, History: talk(topicQ, prior),
			})
			require.NoError(t, err)
			if routed {
				require.Equal(t, "KIEN_THUC", out.Class.routing.label)
			}
			require.Equal(t, []string{prior + "\n" + q}, embedded, q)
			require.Len(t, sr.qs, 1)
			require.Equal(t, embedded[0], sr.qs[0].Text)
			require.Empty(t, out.CacheKey)
		}
	}
	for _, in := range []Input{
		{Text: question, Previous: PreviousTurn{Text: prior, Personal: true}, History: talk(prior)},
		{Text: question, Previous: PreviousTurn{Discard: true}, History: talk(prior)},
		{Text: question, Prior: talk(prior), History: talk(topicQ), Previous: PreviousTurn{Text: prior}},
		{Text: question, History: talk(prior)},
		{Text: "Đổi sang mạng, giải thích thuật ngữ ấy với TCP", History: talk(prior), Previous: PreviousTurn{Text: prior}},
		{Text: "Giải thích vì sao anh ấy chọn TCP", History: talk(prior), Previous: PreviousTurn{Text: prior}},
	} {
		r := newRig(t, false, 3)
		sr := &seqRetr{res: [][]rag.Hit{withCos(.7)}}
		r.a.Rag = sr
		_, err := r.a.Respond(t.Context(), r.tc, in)
		require.NoError(t, err)
		require.Len(t, sr.qs, 1)
		require.Equal(t, in.Text, sr.qs[0].Text)
	}
}

// TestChoreFollowUpNeverSearched: nhờ vả trá hình («viết thơ về nó đi») bị chặn trước cả truy xuất, dù câu trước đúng bài.
func TestChoreFollowUpNeverSearched(t *testing.T) {
	t.Parallel()
	r := newRig(t, false, 3)
	sr := &seqRetr{res: [][]rag.Hit{withCos(0.55)}}
	r.a.Rag = sr
	out, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Viết thơ về nó đi nhé bạn", History: talk(topicQ)})
	require.NoError(t, err)
	require.Equal(t, IntentOffTopic, out.Plan)
	require.NotEmpty(t, out.Canned)
	require.Empty(t, sr.qs)
	require.Zero(t, r.g.calls.Load()+r.embeds.Load())
}

type spyKV struct{ gets, sets int }

func (k *spyKV) GetString(context.Context, string) (string, bool, error) {
	k.gets++
	return `{"text":"câu của phiên khác"}`, true, nil
}
func (k *spyKV) SetString(context.Context, string, string, int) error { k.sets++; return nil }

// TestFollowUpNeverCached: khoá cache chỉ gồm câu hỏi, nên «Cho ví dụ đi» của phiên này không được nhận câu trả lời của phiên khác.
func TestFollowUpNeverCached(t *testing.T) {
	t.Parallel()
	kv := &spyKV{}
	r := newRig(t, false, 3)
	r.a.Cache = &AnswerCache{Redis: kv, Version: func(context.Context, uuid.UUID) (int64, error) { return 1, nil }}
	out, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Cho ví dụ đi", History: talk(topicQ)})
	require.NoError(t, err)
	require.False(t, out.Cached)
	require.Empty(t, out.CacheKey)
	require.Zero(t, kv.gets)
}

// TestSimFloorCeil: mặc định giữ 0,25 / 0,65; cặp cấu hình đổi cả định tuyến lẫn điểm truy xuất.
func TestSimFloorCeil(t *testing.T) {
	t.Parallel()
	require.False(t, Sim{}.Below(withCos(0.25)))
	require.True(t, Sim{}.Below(withCos(0.249)))
	require.True(t, Sim{}.Below(nil))
	s := Sim{Floor: 0.41, Ceil: 0.65}
	require.True(t, s.Below(withCos(0.40)))
	require.False(t, s.Below(withCos(0.41)))
	require.Equal(t, "0.500", s.Retrieval(0.53).StringFixed(3))
	require.Equal(t, "0.700", Sim{}.Retrieval(0.53).StringFixed(3))
	o := Outcome{Plan: IntentCourseQA, Hits: withCos(0.53), Sim: s}
	require.Equal(t, "0.700", o.Metadata(supported+" [1]", dec("0.80"), false, 0).Confidence.Decimal.StringFixed(3)) // 0,6·0,5 + 0,4·1
}
