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
	"github.com/edupilot/backend-go/internal/rag"
)

type postSink struct {
	mu   sync.Mutex
	rows []agent.PostCheckResult
}

func (s *postSink) RecordPostCheck(_ context.Context, r agent.PostCheckResult) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.rows = append(s.rows, r)
}

// TestPostCheckRunsAfterDoneForDocAnswers (đợt 3, CHAT_POSTCHECK): sau sự kiện done, câu model vừa sinh dựa trên tài liệu được chấm nền với đúng khối ngữ cảnh
// đã đưa model; câu kiến thức chung và câu mẫu không được chấm.
func TestPostCheckRunsAfterDoneForDocAnswers(t *testing.T) {
	r := newRig(t)
	sink := &postSink{}
	var mu sync.Mutex
	var seen []string
	r.svc.PostCheck = &agent.PostChecker{Sink: sink, Judge: func(_ context.Context, c, a string) (agent.PostCheckVerdict, error) {
		mu.Lock()
		defer mu.Unlock()
		seen = append(seen, c+"|"+a)
		return agent.PostCheckVerdict{Grounded: .3}, nil
	}}
	hits := []rag.Hit{{Title: "Bài 1", Text: "TCP bắt tay ba bước.", Cosine: .8}}
	for _, tc := range []struct {
		name  string
		parts []string
		want  bool
	}{
		{"tài liệu", []string{"TCP bắt tay ba bước [1].", "\n<nguon>tai_lieu</nguon>"}, true},
		{"kiến thức chung", []string{agent.GeneralKnowledgeLead + " UDP không bắt tay.", "\n<nguon>chung</nguon>"}, false},
	} {
		r.ag.fn = func(ctx context.Context, _ agent.TrustedContext, _ agent.Input) (agent.Outcome, error) {
			return agent.Outcome{Plan: agent.IntentCourseQA, Hits: hits, Stream: r.ag.stream(ctx, nil, time.Millisecond, llm.Response{}, tc.parts...)}, nil
		}
		c, mid, err := r.send(r.student, r.sess, "Câu hỏi "+tc.name)
		require.NoError(t, err, tc.name)
		require.Equal(t, chat.EvDone, c.last().Ev, tc.name)
		r.svc.Wait()
		sink.mu.Lock()
		n := len(sink.rows)
		if tc.want {
			require.Equal(t, 1, n, tc.name)
			require.Equal(t, mid, sink.rows[0].MessageID, tc.name)
			require.True(t, sink.rows[0].Flagged, tc.name)
			require.Equal(t, r.course, sink.rows[0].CourseID, tc.name)
		} else {
			require.Equal(t, 1, n, "%s: không chấm thêm", tc.name)
		}
		sink.mu.Unlock()
	}
	require.Equal(t, []string{"[1] Bài 1\nTCP bắt tay ba bước.|TCP bắt tay ba bước [1]."}, seen)
}
