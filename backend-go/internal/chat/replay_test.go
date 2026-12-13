package chat_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/chat"
	"github.com/edupilot/backend-go/internal/llm"
)

var _ interface {
	StoreAnswer(ctx context.Context, out agent.Outcome, text string, cites []agent.Citation, m agent.ResponseMetadata)
} = (*agent.Agent)(nil) // chat tìm hàm này lúc chạy: đổi chữ ký mà quên thì cache tắt im lặng

// cacheAgent là fakeAgent có cache một ô.
type cacheAgent struct {
	*fakeAgent
	mu  sync.Mutex
	got *agent.CachedAnswer
}

func (c *cacheAgent) StoreAnswer(_ context.Context, _ agent.Outcome, text string, cites []agent.Citation, m agent.ResponseMetadata) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.got = &agent.CachedAnswer{Text: text, Citations: cites, Confidence: m.Confidence, RetrievalScore: m.RetrievalScore, Groundedness: m.Groundedness}
}

// TestSecondStudentGetsSameSources (L23): hai sinh viên khác nhau hỏi cùng câu → cùng chữ, cùng nguồn, cùng độ tin cậy được lưu.
func TestSecondStudentGetsSameSources(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	ca := &cacheAgent{fakeAgent: r.ag}
	r.svc.Agent = ca
	h := hit("Quy chế học vụ", "Sinh viên được thi lại tối đa một lần đối với mỗi học phần.")
	h.Cosine = 0.6
	r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
		ca.mu.Lock()
		defer ca.mu.Unlock()
		if ca.got != nil {
			return agent.Outcome{Plan: agent.IntentCourseQA, Canned: ca.got.Text, Cached: true, Replay: *ca.got}, nil
		}
		return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []hitT{h}, CacheKey: "k", Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, "Sinh viên được thi lại tối đa một lần đối với mỗi học phần [1].")}, nil
	}
	ask := func(a chat.Actor) (map[string]any, string, string) {
		c, mid, err := r.send(a, r.newSession(a, r.course), "Được thi lại mấy lần")
		require.NoError(t, err)
		r.svc.Wait()
		var conf *string
		var cites string
		require.NoError(t, r.pool.QueryRow(t.Context(), `select confidence::text, citations::text from chat_messages where id = $1`, mid).Scan(&conf, &cites))
		require.NotNil(t, conf)
		require.Contains(t, c.text(), "[1]")
		return c.last().D, *conf, cites
	}
	d1, conf1, cites1 := ask(r.student)
	d2, conf2, cites2 := ask(r.other)
	require.Len(t, d1["citations"], 1)
	require.Equal(t, d1["citations"], d2["citations"])
	require.Equal(t, d1["low_confidence"], d2["low_confidence"])
	if content, ok := d2["content"]; ok { // DONE dựng từ DB luôn gửi chữ cuối
		require.Contains(t, content, "[1]")
	}
	require.Equal(t, conf1, conf2)
	require.Equal(t, cites1, cites2)
}

func TestBroadRefusalSignalKeepsPrivateAnswerWithoutSharing(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	ca := &cacheAgent{fakeAgent: r.ag}
	r.svc.Agent = ca
	for _, reply := range []string{
		"Tài liệu trích «Mình chưa tìm thấy câu trả lời trong tài liệu của lớp.» làm ví dụ [1].",
		"Giao thức TCP [1] [NO_EVIDENCE] truyền lại gói tin bị mất [1].",
	} {
		want := agent.StripReplyMarkers(reply)
		h := hit("Tài liệu TCP", want)
		h.Cosine = .9
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []hitT{h}, CacheKey: "k",
				Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, reply)}, nil
		}
		c, mid, err := r.send(r.student, r.sess, "Tài liệu nêu ví dụ nào?")
		require.NoError(t, err)
		r.svc.Wait()
		require.Equal(t, chat.EvDone, c.last().Ev)
		require.Len(t, c.last().D["citations"], 1)
		_, saved, _, _ := r.row(mid)
		require.Equal(t, want, saved)
		require.Nil(t, ca.got)
	}
}

func TestCitationRemovalCannotExposeMarkerOrCacheAnswer(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	ca := &cacheAgent{fakeAgent: r.ag}
	r.svc.Agent = ca
	const raw = "Giao thức TCP [1] [NO_E[999]VIDENCE] gửi lại gói tin."
	const want = "Giao thức TCP [1]  gửi lại gói tin."
	h := hit("TCP", want)
	h.Cosine = .9
	r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
		return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []hitT{h}, CacheKey: "k",
			Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, raw)}, nil
	}
	c, mid, err := r.send(r.student, r.sess, "TCP gửi lại gì?")
	require.NoError(t, err)
	r.svc.Wait()
	require.Equal(t, chat.EvDone, c.last().Ev)
	require.Equal(t, want, c.last().D["content"])
	require.Len(t, c.last().D["citations"], 1)
	_, saved, _, _ := r.row(mid)
	require.Equal(t, want, saved)
	require.Nil(t, ca.got)
}

func TestRefusalsNeverReplayToAnotherStudent(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	ca := &cacheAgent{fakeAgent: r.ag}
	r.svc.Agent = ca
	h := hit("Tài liệu của lớp", "Tìm câu trả lời: bạn hỏi giảng viên trong lớp.")
	h.Cosine = .9
	for _, reply := range []string{
		"Chào bạn, mình chưa tìm thấy nội dung này trong tài liệu của lớp [1].",
		"Chào bạn! Mình chưa tìm thấy nội dung này trong tài liệu của lớp.",
		"Mình chưa tìm thấy câu trả lời trong tài liệu của lớp, bạn hỏi giảng viên nhé [1].",
		"Mình chưa tìm thấy câu trả lời trong tài liệu của lớp, bạn hỏi giảng viên nhé.",
		"- Mình chưa tìm thấy câu trả lời trong tài liệu của lớp [1].",
	} {
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			ca.mu.Lock()
			defer ca.mu.Unlock()
			if ca.got != nil {
				return agent.Outcome{Plan: agent.IntentCourseQA, Canned: ca.got.Text, Cached: true, Replay: *ca.got}, nil
			}
			return agent.Outcome{Plan: agent.IntentCourseQA, Hits: []hitT{h}, CacheKey: "k", Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, reply)}, nil
		}
		for _, who := range []chat.Actor{r.student, r.other} {
			c, mid, err := r.send(who, r.newSession(who, r.course), "Cho biết nội dung tư liệu?")
			require.NoError(t, err)
			r.svc.Wait()
			require.Equal(t, chat.EvDone, c.last().Ev)
			require.Empty(t, c.last().D["citations"])
			require.Equal(t, true, c.last().D["low_confidence"])
			require.Nil(t, c.last().D["ticket"])
			_, content, _, _ := r.row(mid)
			require.Equal(t, agent.ReplyNoContext, content)
			require.Nil(t, ca.got, "lời từ chối không được phát lại cho người khác")
		}
	}
}
