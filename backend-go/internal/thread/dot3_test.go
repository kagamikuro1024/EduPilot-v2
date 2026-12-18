package thread_test

import (
	"context"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/thread"
)

// sharedStub là thread.SharedPipeline giả: truy xuất trả hits, lưới an toàn 0,20 như chat.
type sharedStub struct {
	hits  []rag.Hit
	calls atomic.Int32
}

func (s *sharedStub) Retrieve(context.Context, rag.Query, string) ([]rag.Hit, error) {
	s.calls.Add(1)
	return s.hits, nil
}

func (s *sharedStub) GateBelow(hits []rag.Hit) bool {
	return len(hits) == 0 || agent.BestCosine(hits) < agent.GateFloor
}

// Đợt 3 (THREAD_AI_SHARED_PIPELINE): câu AI đầu dùng truy xuất và lưới an toàn của chat. Câu 0,30 dưới sàn cũ (0,41) vẫn được model xem.
func TestSharedPipelineReplacesOldFloor(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	r.svc.Sim = agent.Sim{Floor: 0.41, Ceil: 0.65}
	sh := &sharedStub{hits: []rag.Hit{hit(0.30)}}
	r.svc.Shared = sh
	id := r.mustCreate(r.sv, "Thi lại", clean)
	require.NoError(t, r.answer(id))
	require.EqualValues(t, 1, sh.calls.Load(), "truy xuất của chat, không phải SearchStudent riêng")
	require.Equal(t, int32(1), r.llm.calls.Load())
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='ANSWERED'`, id))
}

func TestSharedPipelineGateSkipsWithoutLLM(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	r.svc.Shared = &sharedStub{hits: []rag.Hit{hit(0.1)}}
	id := r.mustCreate(r.sv, "Hỏi", clean)
	require.NoError(t, r.answer(id))
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason=$2`, id, thread.SkipNoContext))
	require.Zero(t, r.llm.calls.Load())
}

// Câu kiến thức chung: bật cờ thì đăng kèm câu mở đầu, không nguồn; tắt cờ thì để giảng viên trả lời như cũ.
func TestSharedPipelinePostsGeneralKnowledge(t *testing.T) {
	t.Parallel()
	general := "UDP không bắt tay, gửi gói ngay.\n<nguon>chung</nguon>"

	off := newRig(t)
	off.rag.hits = []rag.Hit{hit(0.8)}
	off.llm.text = general
	id := off.mustCreate(off.sv, "UDP", clean)
	require.NoError(t, off.answer(id))
	require.Equal(t, 1, off.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason=$2`, id, thread.SkipNoContext))

	on := newRig(t)
	on.svc.Shared = &sharedStub{hits: []rag.Hit{hit(0.8)}}
	on.llm.text = general
	id = on.mustCreate(on.sv, "UDP", clean)
	require.NoError(t, on.answer(id))
	var body string
	var cites int
	require.NoError(t, on.pool.QueryRow(t.Context(), `select body, jsonb_array_length(citations) from forum_posts where thread_id=$1 and kind='AI'`, id).Scan(&body, &cites))
	require.True(t, strings.HasPrefix(body, agent.GeneralKnowledgeLead), body)
	require.NotContains(t, body, "nguon")
	require.Zero(t, cites, "kiến thức chung không gắn nguồn tài liệu")
}

// Review #211, mục 6: @AI trong bình luận đi cùng đường chung như câu AI đầu — truy xuất + lưới an toàn của chat, câu kiến thức chung đăng kèm câu mở đầu.
func TestSharedPipelineCoversAskAI(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	a := r.askLLM()
	sh := &sharedStub{hits: []rag.Hit{hit(0.30)}} // dưới sàn cũ nhưng trên lưới an toàn
	r.svc.Shared = sh
	a.text = "Ví dụ: SHA-256 cho chuỗi bất kỳ ra 256 bit.\n<nguon>chung</nguon>"
	th, _, post, attempt := r.askFix("@{ai} cho ví dụ đi")
	require.NoError(t, r.runAsk(llm.GroupStudent, r.sv, attempt))
	require.EqualValues(t, 1, sh.calls.Load(), "truy xuất của chat, không phải SearchStudent riêng")
	st, _ := r.askState(post)
	require.Equal(t, "ANSWERED", st)
	var body string
	var cites int
	require.NoError(t, r.pool.QueryRow(t.Context(), `select body, jsonb_array_length(citations) from forum_posts where thread_id=$1 and kind='AI'`, th).Scan(&body, &cites))
	require.True(t, strings.HasPrefix(body, agent.GeneralKnowledgeLead), body)
	require.Zero(t, cites)

	low := newRig(t)
	la := low.askLLM()
	low.svc.Shared = &sharedStub{hits: []rag.Hit{hit(0.1)}}
	_, _, post, attempt = low.askFix("@{ai} cho ví dụ đi")
	require.NoError(t, low.runAsk(llm.GroupStudent, low.sv, attempt))
	st, reason := low.askState(post)
	require.Equal(t, "SKIPPED", st)
	require.Equal(t, thread.SkipNoContext, reason, "dưới lưới an toàn: không gọi sinh chữ")
	_, chats := la.counts()
	require.Zero(t, chats)
}
