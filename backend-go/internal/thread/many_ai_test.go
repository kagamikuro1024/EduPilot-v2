package thread_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/store"
	"github.com/edupilot/backend-go/internal/thread"
)

// US-TH-06 (SRS FEAT-thread-discussion 5.9, 5.10): nhiều câu AI trong một câu hỏi, duyệt, tri thức và số đếm theo TỪNG câu.

// manyAI dựng: câu hỏi của sv, câu AI đầu PENDING, bình luận đầu nhánh của `other`, bài sv đã tag @AI trong nhánh (thoát theo 5.7) và câu AI trong nhánh trả lời bài đó.
type manyAI struct {
	tid, first, head, tagged, branch uuid.UUID
}

func (r *rig) manyAI(state string) manyAI {
	r.t.Helper()
	m := manyAI{tid: r.mustCreate(r.sv, "Thi lại", clean)}
	m.first = r.baAI(m.tid, "PENDING", nil, nil, "Theo quy chế, được thi lại một lần.")
	m.head = r.baHuman(r.other, m.tid, nil, "Đầu nhánh")
	m.tagged = r.baHuman(r.sv, m.tid, &m.head, "Hỏi @{1} về hạn nộp bài")
	m.branch = r.baAI(m.tid, state, &m.head, &m.tagged, "Hạn nộp là cuối tuần.")
	return m
}

func (r *rig) verify(a thread.Actor, post uuid.UUID) {
	r.t.Helper()
	_, err := r.svc.Decide(r.t.Context(), a, r.course, post, thread.Verify, "", 0)
	require.NoError(r.t, err)
}

func (r *rig) chunkText(post uuid.UUID) string {
	r.t.Helper()
	var s string
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `select c.text from content_chunks c join knowledge_items k on k.chunk_id=c.id where k.source_type='POST' and k.source_id=$1`, post).Scan(&s))
	return s
}

func (r *rig) items(posts ...uuid.UUID) int {
	r.t.Helper()
	ids := make([]string, len(posts))
	for i, post := range posts {
		ids[i] = post.String()
	}
	return r.count(`select count(*) from knowledge_items where source_type='POST' and source_id = any($1::uuid[])`, ids)
}

func (r *rig) inTx(fn func(tx pgx.Tx) error) {
	r.t.Helper()
	tx, err := r.pool.Begin(r.t.Context())
	require.NoError(r.t, err)
	defer func() { _ = tx.Rollback(context.Background()) }()
	require.NoError(r.t, fn(tx))
	require.NoError(r.t, tx.Commit(r.t.Context()))
}

// AC2: kho tri thức có đúng những câu đang xác nhận và đang hiện, mỗi câu một mục; loại câu này không gỡ tri thức của câu kia.
func TestManyAIKnowledgePerPost(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	m := r.manyAI("PENDING")
	r.verify(r.ta, m.first)
	r.verify(r.ta, m.branch)
	require.Equal(t, 2, r.items(m.first, m.branch), "mỗi câu một mục")

	first, branch := r.chunkText(m.first), r.chunkText(m.branch)
	require.Contains(t, first, "Thi lại")
	require.Contains(t, first, clean, "câu AI đầu: tiêu đề + câu hỏi gốc")
	require.Contains(t, branch, "Thi lại")
	require.Contains(t, branch, "Hỏi bạn học về hạn nộp bài", "AC3: tiêu đề + bài đã tag ở dạng trung tính")
	require.NotContains(t, branch, "@{1}")
	require.NotContains(t, branch, clean, "AC3: không ghép nội dung câu hỏi gốc")

	_, err := r.svc.Decide(t.Context(), r.teacher, r.course, m.branch, thread.Reject, "", 0)
	require.NoError(t, err)
	require.Equal(t, 0, r.items(m.branch))
	require.Equal(t, 1, r.items(m.first), "loại câu này không gỡ tri thức của câu kia")

	_, err = r.svc.Decide(t.Context(), r.teacher, r.course, m.first, thread.Correct, "Bản đã sửa duy nhất", r.baPV(m.first))
	require.NoError(t, err)
	require.Equal(t, 1, r.items(m.first), "thay đoạn cũ, không thêm dòng")
	require.Contains(t, r.chunkText(m.first), "Bản đã sửa duy nhất")
}

// S10: bài đã tag bị ẩn / xoá thì mục của câu AI trả lời nó chỉ còn tiêu đề; bỏ ẩn thì cập nhật lại; câu AI khác không bị nạp lại.
func TestManyAIKnowledgeFollowsTaggedPost(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	m := r.manyAI("PENDING")
	r.verify(r.ta, m.first)
	r.verify(r.ta, m.branch)
	firstChunk := r.count(`select count(*) from knowledge_items k where k.source_id=$1`, m.first)
	var chunkBefore uuid.UUID
	require.NoError(t, r.pool.QueryRow(t.Context(), `select chunk_id from knowledge_items where source_id=$1`, m.first).Scan(&chunkBefore))
	require.Equal(t, 1, firstChunk)

	for _, hide := range []string{`hidden_at=now(), hidden_reason='x'`, `deleted_at=now()`} {
		_, err := r.pool.Exec(t.Context(), `update forum_posts set `+hide+` where id=$1`, m.tagged)
		require.NoError(t, err)
		r.inTx(func(tx pgx.Tx) error { return r.svc.SyncRepliedForTest(t.Context(), tx, r.course, m.tagged, nil) })
		got := r.chunkText(m.branch)
		require.Contains(t, got, "Thi lại")
		require.NotContains(t, got, "hạn nộp bài", "không truy xuất phần chữ đã mất")
		require.Equal(t, 1, r.items(m.branch), "câu AI vẫn được xác nhận và hiện: mục còn")
		_, err = r.pool.Exec(t.Context(), `update forum_posts set hidden_at=null, hidden_reason=null, deleted_at=null where id=$1`, m.tagged)
		require.NoError(t, err)
		r.inTx(func(tx pgx.Tx) error { return r.svc.SyncRepliedForTest(t.Context(), tx, r.course, m.tagged, nil) })
		require.Contains(t, r.chunkText(m.branch), "Hỏi bạn học về hạn nộp bài", "bỏ ẩn: cập nhật lại mục")
	}
	var chunkAfter uuid.UUID
	require.NoError(t, r.pool.QueryRow(t.Context(), `select chunk_id from knowledge_items where source_id=$1`, m.first).Scan(&chunkAfter))
	require.Equal(t, chunkBefore, chunkAfter, "chỉ đồng bộ câu AI trỏ vào bài đó, không nạp lại cả câu hỏi")
}

// 5.9: ẩn / bỏ ẩn / xoá CÂU HỎI duyệt mọi câu AI của câu hỏi; ẩn một câu AI chỉ gỡ câu đó.
func TestManyAIKnowledgeThreadAndPostSync(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	m := r.manyAI("PENDING")
	r.verify(r.ta, m.first)
	r.verify(r.ta, m.branch)

	_, err := r.pool.Exec(t.Context(), `update forum_posts set hidden_at=now(), hidden_reason='x' where id=$1`, m.branch)
	require.NoError(t, err)
	r.inTx(func(tx pgx.Tx) error { return r.svc.SyncPostForTest(t.Context(), tx, r.course, m.branch, nil) })
	require.Equal(t, 0, r.items(m.branch))
	require.Equal(t, 1, r.items(m.first), "ẩn một câu AI chỉ gỡ câu đó")
	_, err = r.pool.Exec(t.Context(), `update forum_posts set hidden_at=null, hidden_reason=null where id=$1`, m.branch)
	require.NoError(t, err)
	r.inTx(func(tx pgx.Tx) error { return r.svc.SyncPostForTest(t.Context(), tx, r.course, m.branch, nil) })
	require.Equal(t, 2, r.items(m.first, m.branch), "bỏ ẩn nạp lại đúng câu đó")

	_, err = r.pool.Exec(t.Context(), `update forum_threads set hidden_at=now(), hidden_reason='x' where id=$1`, m.tid)
	require.NoError(t, err)
	r.inTx(func(tx pgx.Tx) error { return r.svc.SyncThreadForTest(t.Context(), tx, r.course, m.tid, nil) })
	require.Equal(t, 0, r.items(m.first, m.branch))
	_, err = r.pool.Exec(t.Context(), `update forum_threads set hidden_at=null, hidden_reason=null where id=$1`, m.tid)
	require.NoError(t, err)
	r.inTx(func(tx pgx.Tx) error { return r.svc.SyncThreadForTest(t.Context(), tx, r.course, m.tid, nil) })
	require.Equal(t, 2, r.items(m.first, m.branch))
}

// AC1, AC11: duyệt một câu không đổi câu khác; hai Staff duyệt hai câu khác nhau trong cùng câu hỏi thì cả hai thành công, không lỗi khoá.
func TestManyAIReviewIndependent(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	m := r.manyAI("PENDING")
	tag2 := r.baHuman(r.other, m.tid, &m.head, "Còn @{1} thì sao")
	b2 := r.baAI(m.tid, "PENDING", &m.head, &tag2, "Câu AI thứ ba")
	r.verify(r.ta, m.first)
	state := func(id uuid.UUID) string {
		var s string
		require.NoError(t, r.pool.QueryRow(t.Context(), `select verification_state::text from forum_posts where id=$1`, id).Scan(&s))
		return s
	}
	require.Equal(t, "VERIFIED", state(m.first))
	require.Equal(t, "PENDING", state(m.branch))
	require.Equal(t, "PENDING", state(b2))

	errs := make([]error, 2)
	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		_, errs[0] = r.svc.Decide(t.Context(), r.ta, r.course, m.branch, thread.Verify, "", 0)
	}()
	go func() {
		defer wg.Done()
		_, errs[1] = r.svc.Decide(t.Context(), r.teacher, r.course, b2, thread.Reject, "", 0)
	}()
	wg.Wait()
	require.NoError(t, errs[0])
	require.NoError(t, errs[1])
	require.Equal(t, "VERIFIED", state(m.branch))
	require.Equal(t, "REJECTED", state(b2))
	require.Equal(t, 2, r.items(m.first, m.branch), "câu bị loại không gỡ tri thức của câu đã xác nhận")
}

// TLR-1 (5.15): xác nhận / loại chạy song song với chọn câu hay nhất trên cùng câu AI không được deadlock hay lỗi 500: khoá câu hỏi trước, rồi bài.
func TestManyAIDecideVersusBestLockOrder(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	for i := range 6 {
		tid := r.mustCreate(r.sv, "Thi lại", clean)
		p := r.baAI(tid, "PENDING", nil, nil, "AI")
		in := thread.BestIn{PostID: p, PostVersion: r.baPV(p), Version: r.baTV(tid)}
		errs := make([]error, 2)
		var wg sync.WaitGroup
		wg.Add(2)
		go func() { defer wg.Done(); _, errs[0] = r.svc.SelectBest(t.Context(), r.teacher, r.course, tid, in) }()
		go func() {
			defer wg.Done()
			d := thread.Reject
			if i%2 == 0 {
				d = thread.Verify
			}
			_, errs[1] = r.svc.Decide(t.Context(), r.ta, r.course, p, d, "", 0)
		}()
		wg.Wait()
		for _, e := range errs {
			if e != nil {
				require.Equal(t, 409, status(e), "chỉ được từ chối kiểu xung đột, không lỗi 500: %v", e)
			}
		}
		if r.baBest(tid) != nil {
			require.Equal(t, 1, r.count(`select count(*) from forum_posts where id=$1 and verification_state<>'REJECTED'`, p), "câu đang được chọn không thể là câu đã loại")
		}
	}
}

// AC9: Staff xác nhận / sửa câu AI trong nhánh thì người đã tag được báo, không phải chủ câu hỏi; loại thì không báo ai; Staff tự tag thì không báo chính mình.
func TestManyAIDecideNotifiesTagger(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	m := r.manyAI("PENDING")
	r.verify(r.ta, m.branch)
	require.Equal(t, 1, r.baNotified(r.sv.UserID, "THREAD_VERIFIED"), "bài sv đã tag @AI")
	require.Zero(t, r.baNotified(r.other.UserID, "THREAD_VERIFIED"), "chủ đầu nhánh không phải người tag")
	_, err := r.svc.Decide(t.Context(), r.ta, r.course, m.branch, thread.Correct, "Đã sửa lại", r.baPV(m.branch))
	require.NoError(t, err)
	require.Equal(t, 2, r.baNotified(r.sv.UserID, "THREAD_VERIFIED"))
	require.Zero(t, r.baNotified(r.other.UserID, "THREAD_VERIFIED"))

	// Câu AI đầu: vẫn báo chủ câu hỏi như cũ (FR-10), không báo người tag.
	r.verify(r.ta, m.first)
	require.Equal(t, 3, r.baNotified(r.sv.UserID, "THREAD_VERIFIED"), "chủ câu hỏi (cũng là sv)")

	// Loại không báo ai.
	tg := r.baHuman(r.other, m.tid, &m.head, "Hỏi tiếp @{1}")
	b3 := r.baAI(m.tid, "PENDING", &m.head, &tg, "AI 3")
	_, err = r.svc.Decide(t.Context(), r.ta, r.course, b3, thread.Reject, "", 0)
	require.NoError(t, err)
	require.Zero(t, r.baNotified(r.other.UserID, "THREAD_VERIFIED"))

	// Staff tự tag @AI rồi tự xác nhận: không báo chính mình.
	st := r.baHuman(r.ta, m.tid, &m.head, "Staff hỏi")
	b4 := r.baAI(m.tid, "PENDING", &m.head, &st, "AI 4")
	r.verify(r.ta, b4)
	require.Zero(t, r.baNotified(r.ta.UserID, "THREAD_VERIFIED"))
}

// AC7, AC8: «Hôm nay» và chuông đếm MỖI câu AI chờ duyệt; tuổi tính từ câu AI chờ lâu nhất, không phải từ ngày đăng câu hỏi; câu hỏi ngoài phạm vi không là việc của Staff.
func TestManyAICounts(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	q := store.New(r.pool)
	m := r.manyAI("PENDING") // 2 câu chờ: câu AI đầu + câu trong nhánh
	tag2 := r.baHuman(r.other, m.tid, &m.head, "Hỏi tiếp @{1}")
	b2 := r.baAI(m.tid, "PENDING", &m.head, &tag2, "AI 3")
	t2 := r.mustCreate(r.other, "Câu hỏi hai", clean)
	_ = r.baAI(t2, "REJECTED", nil, nil, "AI đã loại")

	oldest := time.Now().UTC().Add(-72 * time.Hour).Truncate(time.Millisecond)
	_, err := r.pool.Exec(t.Context(), `update forum_posts set created_at=$2 where id=$1`, b2, oldest)
	require.NoError(t, err)
	_, err = r.pool.Exec(t.Context(), `update forum_posts set created_at=$2 where id=$1`, m.branch, oldest.Add(24*time.Hour))
	require.NoError(t, err)

	n, err := q.ModerationAIPendingCount(t.Context(), r.course)
	require.NoError(t, err)
	require.EqualValues(t, 3, n, "chuông gộp")

	today := func() store.TodayStaffPendingRow {
		rows, err := q.TodayStaffPending(t.Context(), store.TodayStaffPendingParams{CourseIds: []string{r.course.String()}, UserID: &r.ta.UserID, NowAt: time.Now().UTC(), GraceSecs: 900, ReviewDays: 7})
		require.NoError(t, err)
		require.Len(t, rows, 1)
		return rows[0]
	}
	row := today()
	require.EqualValues(t, 3, row.AiPending, "«Hôm nay» ghi 3")
	require.WithinDuration(t, oldest, row.AiOldest, time.Second, "tuổi từ câu AI chờ lâu nhất, không từ ngày đăng câu hỏi")

	// AC8: bị bỏ qua vì ngoài phạm vi thì không là việc của Staff; vì lý do khác thì là.
	for _, c := range []struct {
		reason string
		want   int32
	}{{"OUT_OF_SCOPE", 0}, {"LLM_UNAVAILABLE", 1}} {
		_, err = r.pool.Exec(t.Context(), `update forum_threads set ai_state='SKIPPED', ai_skip_reason=$2 where id=$1`, t2, c.reason)
		require.NoError(t, err)
		require.Equal(t, c.want, today().AiSkipped, c.reason)
	}

	// Câu AI ẩn không còn là việc.
	_, err = r.pool.Exec(t.Context(), `update forum_posts set hidden_at=now(), hidden_reason='x' where id=$1`, b2)
	require.NoError(t, err)
	row = today()
	require.EqualValues(t, 2, row.AiPending)
	require.True(t, row.AiOldest.After(oldest), "mốc cũ nhất dời theo câu còn chờ")
}

// TLR-12: báo cáo lớp không đếm câu hỏi ngoài phạm vi là «Trợ lý AI chưa trả lời được».
func TestManyAIInsightSkippedExcludesOutOfScope(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	oos, unavail := r.mustCreate(r.sv, "Ngoài phạm vi", clean), r.mustCreate(r.sv, "Lỗi AI", clean)
	for id, reason := range map[uuid.UUID]string{oos: "OUT_OF_SCOPE", unavail: "LLM_UNAVAILABLE"} {
		_, err := r.pool.Exec(t.Context(), `update forum_threads set ai_state='SKIPPED', ai_skip_reason=$2 where id=$1`, id, reason)
		require.NoError(t, err)
	}
	rows, err := store.New(r.pool).InsightThreadQuestions(t.Context(), store.InsightThreadQuestionsParams{CourseID: r.course, FromTs: time.Now().Add(-time.Hour), ToTs: time.Now().Add(time.Hour), MaxRows: 50})
	require.NoError(t, err)
	got := map[uuid.UUID]bool{}
	for _, x := range rows {
		got[x.ID] = x.AiSkipped
	}
	require.Equal(t, map[uuid.UUID]bool{oos: false, unavail: true}, got)
}

// AC13 (TLR-11): câu hỏi tương tự chỉ xét câu AI ĐẦU: loại hay ẩn một câu AI trong nhánh không làm câu hỏi biến mất; loại câu AI đầu thì có.
func TestManyAISimilarFirstAIOnly(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	a := r.manyAI("PENDING")
	b := r.mustCreate(r.other, "Hỏi tương tự", clean)
	r.setVec(a.tid, unitVec(0))
	r.setVec(b, unitVec(0))
	r.verify(r.ta, a.first)
	ids := func() []uuid.UUID {
		rows, err := r.svc.Similar(t.Context(), r.course, b)
		require.NoError(t, err)
		var out []uuid.UUID
		for _, x := range rows {
			out = append(out, x.ID)
		}
		return out
	}
	require.Contains(t, ids(), a.tid)

	_, err := r.svc.Decide(t.Context(), r.teacher, r.course, a.branch, thread.Reject, "", 0)
	require.NoError(t, err)
	require.Contains(t, ids(), a.tid, "loại câu AI trong nhánh: vẫn hiện")
	tag2 := r.baHuman(r.other, a.tid, &a.head, "Hỏi tiếp @{1}")
	b2 := r.baAI(a.tid, "PENDING", &a.head, &tag2, "AI 3")
	_, err = r.pool.Exec(t.Context(), `update forum_posts set hidden_at=now(), hidden_reason='x' where id=$1`, b2)
	require.NoError(t, err)
	require.Contains(t, ids(), a.tid, "ẩn câu AI trong nhánh: vẫn hiện")

	_, err = r.svc.Decide(t.Context(), r.teacher, r.course, a.first, thread.Reject, "", 0)
	require.NoError(t, err)
	require.NotContains(t, ids(), a.tid, "loại câu AI đầu: không gợi ý")
}

// AC4 (Q-TH-5): chủ câu hỏi sửa khi câu AI đầu còn chờ thì chỉ câu AI đầu bị thay; câu AI trong nhánh giữ nguyên và, dù đã xác nhận, không khoá việc sửa câu hỏi.
func TestManyAIEditQuestionOnlyReplacesFirstAI(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	m := r.manyAI("PENDING")
	r.verify(r.ta, m.branch)
	other := r.baAI(m.tid, "PENDING", &m.head, new(r.baHuman(r.other, m.tid, &m.head, "Hỏi @{1}")), "AI 3")
	_, err := r.edit(r.sv, m.tid, "Thi lại (sửa)", "Điều 6 quy chế nói gì về thi lại?", r.baTV(m.tid), false)
	require.NoError(t, err, "câu AI trong nhánh đã xác nhận không khoá việc sửa")

	state := func(id uuid.UUID) string {
		var s string
		require.NoError(t, r.pool.QueryRow(t.Context(), `select verification_state::text from forum_posts where id=$1`, id).Scan(&s))
		return s
	}
	require.Equal(t, "REJECTED", state(m.first), "câu AI đầu bị thay")
	require.Equal(t, "VERIFIED", state(m.branch))
	require.Equal(t, "PENDING", state(other), "câu AI chờ trong nhánh giữ nguyên")
}
