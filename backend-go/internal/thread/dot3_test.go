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

func TestThreadPolicyException(t *testing.T) {
	t.Parallel()
	const clause = "Chỉ được thi lại nếu đã dự thi lần đầu và có đơn, trừ trường hợp được miễn."
	for _, model := range []string{"[1]:1", "Ai cũng được thi lại [1].", "[1]:8", "Chuyên cần 90% [1]."} {
		r := newRig(t)
		h := hit(.9)
		h.Text = clause
		if model == "Chuyên cần 90% [1]." {
			h.Text = "Chuyên cần 10%."
		}
		r.svc.Shared = &sharedStub{hits: []rag.Hit{h}}
		r.llm.text = model + "\n<nguon>tai_lieu</nguon>"
		id := r.mustCreate(r.sv, "Điều kiện thi lại", clean)
		require.NoError(t, r.answer(id))
		if model == "[1]:1" {
			var body string
			require.NoError(t, r.pool.QueryRow(t.Context(), `select body from forum_posts where thread_id=$1 and kind='AI' and jsonb_array_length(citations)=1`, id).Scan(&body))
			require.Equal(t, "«"+clause+"» [1]", body)
		} else {
			require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_skip_reason=$2`, id, thread.SkipNoContext))
			require.Zero(t, r.count(`select count(*) from forum_posts where thread_id=$1 and kind='AI'`, id))
		}
	}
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
	const plainQ = "UDP khác TCP ở điểm nào?" // không dính quy chế: `clean` hỏi thi lại nên đóng đường chung
	general := "UDP không bắt tay, gửi gói ngay.\n<nguon>chung</nguon>"

	off := newRig(t)
	off.rag.hits = []rag.Hit{hit(0.8)}
	off.llm.text = general
	id := off.mustCreate(off.sv, "UDP", plainQ)
	require.NoError(t, off.answer(id))
	require.Equal(t, 1, off.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason=$2`, id, thread.SkipNoContext))

	on := newRig(t)
	on.svc.Shared = &sharedStub{hits: []rag.Hit{hit(0.8)}}
	on.llm.text = general
	id = on.mustCreate(on.sv, "UDP", plainQ)
	require.NoError(t, on.answer(id))
	var body string
	var cites int
	require.NoError(t, on.pool.QueryRow(t.Context(), `select body, jsonb_array_length(citations) from forum_posts where thread_id=$1 and kind='AI'`, id).Scan(&body, &cites))
	require.True(t, strings.HasPrefix(body, agent.GeneralKnowledgeLead), body)
	require.NotContains(t, body, "nguon")
	require.Zero(t, cites, "kiến thức chung không gắn nguồn tài liệu")
}

// Câu hỏi quy chế (tiêu đề hoặc thân) không bao giờ nhận câu kiến thức chung hay pha trộn: đoán theo thông lệ có thể sai quy định của lớp.
// Câu theo tài liệu có [n] hợp lệ vẫn đăng.
func TestSharedPipelineRegulationNeverPostsGeneral(t *testing.T) {
	t.Parallel()
	for name, q := range map[string][2]string{
		"tiêu đề": {"Cách tính điểm quá trình", "Em chưa rõ lắm."},
		"thân":    {"Hỏi về thi lại", clean},
	} {
		for tag, text := range map[string]string{
			"chung":   "Thường thì điểm quá trình chiếm 30%.\n<nguon>chung</nguon>",
			"hon_hop": "Điểm quá trình có trong tài liệu [1].\n\n" + agent.MixedLead + "\n\nThường thì chiếm 30%.\n<nguon>hon_hop</nguon>",
		} {
			t.Run(name+"/"+tag, func(t *testing.T) {
				t.Parallel()
				r := newRig(t)
				r.svc.Shared = &sharedStub{hits: []rag.Hit{hit(0.8)}}
				r.llm.text = text
				id := r.mustCreate(r.sv, q[0], q[1])
				require.NoError(t, r.answer(id))
				require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason=$2`, id, thread.SkipNoContext))
				require.Zero(t, r.count(`select count(*) from forum_posts where thread_id=$1 and kind='AI'`, id))
			})
		}
	}
	r := newRig(t)
	r.svc.Shared = &sharedStub{hits: []rag.Hit{hit(0.8)}}
	r.llm.text = "Được thi lại một lần [1].\n<nguon>tai_lieu</nguon>"
	id := r.mustCreate(r.sv, "Thi lại", clean)
	require.NoError(t, r.answer(id))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where thread_id=$1 and kind='AI' and jsonb_array_length(citations)=1`, id))
}

// @AI: quy chế nằm ở bất kỳ phần nào của ngữ cảnh (tiêu đề, thân, bình luận trong nhánh, chính bài @AI) cũng đóng đường chung, dù bài @AI chỉ nói «cho ví dụ đi».
func TestSharedPipelineRegulationInContextBlocksAskAI(t *testing.T) {
	t.Parallel()
	for name, c := range map[string][4]string{
		"tiêu đề": {"Cách tính điểm quá trình", "Em chưa rõ lắm.", "Cho em hỏi thêm.", "@{ai} cho ví dụ đi"},
		"thân":    {"Hàm băm", clean, "Hàm băm khác mã hoá ở điểm nào?", "@{ai} cho ví dụ đi"},
		"nhánh":   {"Hàm băm", "Hàm băm dùng để làm gì?", "Nghỉ học tối đa bao nhiêu buổi?", "@{ai} cho ví dụ đi"},
		"bài @AI": {"Hàm băm", "Hàm băm dùng để làm gì?", "Hàm băm khác mã hoá ở điểm nào?", "@{ai} điều kiện dự thi là gì"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			r := newRig(t)
			a := r.askLLM()
			r.svc.Shared = &sharedStub{hits: []rag.Hit{hit(0.8)}}
			a.text = "Ví dụ: thường thì chiếm 30%.\n<nguon>chung</nguon>"
			th, _, post, attempt := r.askFixIn(c[0], c[1], c[2], c[3])
			require.NoError(t, r.runAsk(llm.GroupStudent, r.sv, attempt))
			st, reason := r.askState(post)
			require.Equal(t, [2]string{"SKIPPED", thread.SkipNoContext}, [2]string{st, reason})
			require.Zero(t, r.aiPosts(th))
		})
	}
}

// Review #211, mục 6: @AI trong bình luận đi cùng đường chung như câu AI đầu — truy xuất + lưới an toàn của chat, câu kiến thức chung đăng kèm câu mở đầu.
func TestSharedPipelineCoversAskAI(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	a := r.askLLM()
	sh := &sharedStub{hits: []rag.Hit{hit(0.30)}} // dưới sàn cũ nhưng trên lưới an toàn
	r.svc.Shared = sh
	a.text = "Ví dụ: SHA-256 cho chuỗi bất kỳ ra 256 bit.\n<nguon>chung</nguon>"
	th, _, post, attempt := r.askFixIn("Hàm băm", "Hàm băm dùng để làm gì?", "Hàm băm khác mã hoá ở điểm nào?", "@{ai} cho ví dụ đi")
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
	_, _, post, attempt = low.askFixIn("Hàm băm", "Hàm băm dùng để làm gì?", "Hàm băm khác mã hoá ở điểm nào?", "@{ai} cho ví dụ đi")
	require.NoError(t, low.runAsk(llm.GroupStudent, low.sv, attempt))
	st, reason := low.askState(post)
	require.Equal(t, "SKIPPED", st)
	require.Equal(t, thread.SkipNoContext, reason, "dưới lưới an toàn: không gọi sinh chữ")
	_, chats := la.counts()
	require.Zero(t, chats)
}
