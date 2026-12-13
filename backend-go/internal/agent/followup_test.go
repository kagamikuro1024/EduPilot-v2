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
	for _, s := range []string{"Viết thơ về nó đi", "Dịch giúp mình đoạn trên", "Viết code ví dụ đi", "Kể chuyện cười tiếp đi", "Còn cách nấu phở bò Hà Nội thì sao?", "Thế thời tiết hôm nay Hà Nội thế nào",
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

func TestFollowUpSearchesOnceMore(t *testing.T) {
	t.Parallel()
	for name, tc := range map[string]struct {
		text          string
		res           [][]rag.Hit
		searches, gen int
	}{
		"dưới sàn rồi đạt khi ghép":   {"Cho ví dụ đi", [][]rag.Hit{withCos(0.30), withCos(0.55)}, 2, 1},
		"ghép vẫn dưới sàn":           {"Cho ví dụ đi", [][]rag.Hit{withCos(0.30), withCos(0.35)}, 2, 0},
		"đã trên sàn: không tìm lại":  {"Cho ví dụ đi", [][]rag.Hit{withCos(0.50)}, 1, 1},
		"nhờ vả trá hình: không ghép": {"Viết thơ về nó đi nhé bạn", [][]rag.Hit{withCos(0.30), withCos(0.55)}, 1, 0},
	} {
		r := newRig(t, false, 3)
		r.a.Sim = Sim{Floor: 0.41, Ceil: 0.65}
		sr := &seqRetr{res: tc.res}
		r.a.Rag = sr
		out, err := r.a.Respond(t.Context(), r.tc, Input{Text: tc.text, History: talk(topicQ)})
		require.NoError(t, err, name)
		require.Len(t, sr.qs, tc.searches, name)
		require.EqualValues(t, tc.gen, r.g.calls.Load(), name)
		require.Equal(t, tc.gen == 0, out.NoContext, name)
		require.LessOrEqual(t, r.embeds.Load(), int64(tc.searches), name+": mỗi lần tìm tối đa một lần nhúng")
		if tc.searches == 2 {
			require.Equal(t, topicQ+"\n"+tc.text, sr.qs[1].Text, name)
		}
	}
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
