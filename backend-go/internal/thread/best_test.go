package thread_test

import (
	"context"
	"encoding/hex"
	"net/http"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/thread"
)

// US-TH-03 (SRS FEAT-thread-discussion 3.4, 5.4, 6.5): câu hay nhất. Bài và câu AI được dựng thẳng bằng SQL: đường đăng trả lời thuộc đợt 1b.

// baHuman ghi một bài HUMAN; `parent` rỗng = bình luận cấp đầu, có giá trị = trả lời thẳng đầu nhánh đó.
func (r *rig) baHuman(a thread.Actor, threadID uuid.UUID, parent *uuid.UUID, body string) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_posts (course_id, thread_id, author_id, kind, body, verification_state, parent_id, reply_to_id, body_escaped)
		values ($1, $2, $3, 'HUMAN', $4, 'NONE', $5, $5, true) returning id`, r.course, threadID, a.UserID, body, parent).Scan(&id))
	return id
}

// baAI ghi một câu AI: `parent` / `replyTo` rỗng = câu AI đầu.
func (r *rig) baAI(threadID uuid.UUID, state string, parent, replyTo *uuid.UUID, body string) uuid.UUID {
	r.t.Helper()
	var id uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `insert into forum_posts (course_id, thread_id, kind, body, verification_state, confidence, parent_id, reply_to_id)
		values ($1, $2, 'AI', $3, $4::post_verification, 0.7, $5, $6) returning id`, r.course, threadID, body, state, parent, replyTo).Scan(&id))
	return id
}

func (r *rig) baTV(id uuid.UUID) int32 {
	r.t.Helper()
	var v int32
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `select version from forum_threads where id=$1`, id).Scan(&v))
	return v
}

func (r *rig) baPV(id uuid.UUID) int32 {
	r.t.Helper()
	var v int32
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `select version from forum_posts where id=$1`, id).Scan(&v))
	return v
}

func (r *rig) baBest(id uuid.UUID) *uuid.UUID {
	r.t.Helper()
	var b *uuid.UUID
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `select best_post_id from forum_threads where id=$1`, id).Scan(&b))
	return b
}

// pick chọn bài `p` đúng như Staff đang nhìn thấy (version hiện tại của câu hỏi và của bài).
func (r *rig) pick(a thread.Actor, tid, p uuid.UUID) (thread.BestOut, error) {
	return r.svc.SelectBest(r.t.Context(), a, r.course, tid, thread.BestIn{PostID: p, PostVersion: r.baPV(p), Version: r.baTV(tid)})
}

func (r *rig) baAudit(tid uuid.UUID, action string) int {
	return r.count(`select count(*) from audit_log where entity='forum_thread' and entity_id=$1 and action=$2`, tid.String(), action)
}

func (r *rig) baNotified(user uuid.UUID, typ string) int {
	return r.count(`select count(*) from notifications where user_id=$1 and type=$2`, user, typ)
}

func TestBestAnswerSelectHumanPost(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	c := r.baHuman(r.other, tid, nil, "Điều 5 cho thi lại một lần.")
	v0 := r.baTV(tid)

	out, err := r.pick(r.ta, tid, c)
	require.NoError(t, err)
	require.Equal(t, c, out.PostID)
	require.True(t, out.Changed)
	require.Equal(t, v0+1, out.Version)
	require.Equal(t, v0+1, r.baTV(tid), "chọn tăng version câu hỏi")
	require.Equal(t, &c, r.baBest(tid))
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and best_by=$2 and best_at is not null`, tid, r.ta.UserID))
	require.Equal(t, 1, r.baAudit(tid, "thread.best.select"), "có nhật ký")
	require.Equal(t, 1, r.baNotified(r.other.UserID, "THREAD_BEST"), "báo tác giả")
	require.Zero(t, r.count(`select count(*) from knowledge_items where source_type='POST'`), "AC8: câu của người không vào kho tri thức")
	require.Zero(t, r.count(`select count(*) from outbox where topic='thread.post_decided'`), "TLR-22: chọn câu của người không phát sự kiện")
}

func TestBestAnswerRootID(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	head := r.baHuman(r.other, tid, nil, "Đầu nhánh")
	child := r.baHuman(r.sv, tid, &head, "Trả lời trong nhánh")
	out, err := r.pick(r.teacher, tid, child)
	require.NoError(t, err)
	require.NotNil(t, out.RootID)
	require.Equal(t, head, *out.RootID, "câu trong nhánh nhảy về đầu nhánh")
	out, err = r.pick(r.teacher, tid, head)
	require.NoError(t, err)
	require.Equal(t, head, *out.RootID, "bài cấp đầu là gốc của chính nó")
}

// AC5: chọn, bỏ, chọn lại cùng câu chỉ báo một lần; Staff chọn câu của chính mình thì không báo.
func TestBestAnswerNotifyOnce(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	c := r.baHuman(r.other, tid, nil, "Câu trả lời")
	_, err := r.pick(r.teacher, tid, c)
	require.NoError(t, err)
	require.NoError(t, r.svc.ClearBest(t.Context(), r.teacher, r.course, tid, r.baTV(tid)))
	_, err = r.pick(r.teacher, tid, c)
	require.NoError(t, err)
	require.Equal(t, 1, r.baNotified(r.other.UserID, "THREAD_BEST"))

	own := r.baHuman(r.teacher, tid, nil, "Staff tự trả lời")
	_, err = r.pick(r.teacher, tid, own)
	require.NoError(t, err)
	require.Zero(t, r.baNotified(r.teacher.UserID, "THREAD_BEST"))
}

// AC2: đổi câu trong một thao tác; bỏ chọn thì không còn câu nào; bỏ khi không có câu nào là no-op.
func TestBestAnswerSwitchAndClear(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	a, b := r.baHuman(r.other, tid, nil, "A"), r.baHuman(r.sv, tid, nil, "B")
	_, err := r.pick(r.teacher, tid, a)
	require.NoError(t, err)
	_, err = r.pick(r.ta, tid, b)
	require.NoError(t, err)
	require.Equal(t, &b, r.baBest(tid), "câu mới thay câu cũ")
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and best_by=$2`, tid, r.ta.UserID))

	v := r.baTV(tid)
	require.NoError(t, r.svc.ClearBest(t.Context(), r.ta, r.course, tid, v))
	require.Nil(t, r.baBest(tid))
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and best_by is null and best_at is null`, tid), "ba cột best_* cùng rỗng")
	require.Equal(t, v+1, r.baTV(tid), "bỏ chọn tăng version")
	require.Equal(t, 1, r.baAudit(tid, "thread.best.clear"))

	require.NoError(t, r.svc.ClearBest(t.Context(), r.ta, r.course, tid, 12345), "không có câu nào: 204, không cần khớp version")
	require.Equal(t, v+1, r.baTV(tid))
	require.Equal(t, 1, r.baAudit(tid, "thread.best.clear"), "không ghi nhật ký thừa")
}

func TestBestAnswerReselectSameIsNoop(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	c := r.baHuman(r.other, tid, nil, "A")
	_, err := r.pick(r.teacher, tid, c)
	require.NoError(t, err)
	v := r.baTV(tid)
	out, err := r.svc.SelectBest(t.Context(), r.ta, r.course, tid, thread.BestIn{PostID: c, PostVersion: 999, Version: 999})
	require.NoError(t, err, "chọn lại câu đang chọn: 200, không cần khớp version")
	require.False(t, out.Changed)
	require.Equal(t, v, out.Version)
	require.Equal(t, v, r.baTV(tid))
	require.Equal(t, 1, r.baAudit(tid, "thread.best.select"))
}

func TestBestAnswerVersionConflict(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	a, b := r.baHuman(r.other, tid, nil, "A"), r.baHuman(r.sv, tid, nil, "B")
	_, err := r.pick(r.teacher, tid, a)
	require.NoError(t, err)
	cur := r.baTV(tid)

	_, err = r.svc.SelectBest(t.Context(), r.ta, r.course, tid, thread.BestIn{PostID: b, PostVersion: r.baPV(b), Version: cur - 1})
	require.Equal(t, apierr.VersionConflict, code(err), "version câu hỏi cũ")
	var ae *apierr.Error
	require.ErrorAs(t, err, &ae)
	d := ae.Details.(map[string]any)
	require.EqualValues(t, cur, d["current_version"])
	require.Equal(t, &a, d["best_post_id"], "kèm lựa chọn hiện tại để Staff chọn lại")

	_, err = r.svc.SelectBest(t.Context(), r.ta, r.course, tid, thread.BestIn{PostID: b, PostVersion: r.baPV(b) - 1, Version: cur})
	require.Equal(t, apierr.VersionConflict, code(err), "tác giả vừa sửa bài: version bài cũ")
	require.Equal(t, &a, r.baBest(tid))
	require.Equal(t, cur, r.baTV(tid))

	require.Equal(t, apierr.VersionConflict, code(r.svc.ClearBest(t.Context(), r.ta, r.course, tid, cur-1)))
	require.Equal(t, &a, r.baBest(tid))
}

// AC11: hai Staff cùng chọn hai câu khác nhau → người sau 409; cùng chọn một câu → cả hai thành công, một nhật ký, một chuông.
func TestBestAnswerTwoStaffRace(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	a, b := r.baHuman(r.other, tid, nil, "A"), r.baHuman(r.sv, tid, nil, "B")
	race := func(p1, p2 uuid.UUID) []error {
		in1 := thread.BestIn{PostID: p1, PostVersion: r.baPV(p1), Version: r.baTV(tid)}
		in2 := thread.BestIn{PostID: p2, PostVersion: r.baPV(p2), Version: in1.Version}
		errs := make([]error, 2)
		var wg sync.WaitGroup
		wg.Add(2)
		go func() { defer wg.Done(); _, errs[0] = r.svc.SelectBest(t.Context(), r.teacher, r.course, tid, in1) }()
		go func() { defer wg.Done(); _, errs[1] = r.svc.SelectBest(t.Context(), r.ta, r.course, tid, in2) }()
		wg.Wait()
		return errs
	}
	errs := race(a, b)
	ok, conflict := 0, 0
	for _, e := range errs {
		switch {
		case e == nil:
			ok++
		case code(e) == apierr.VersionConflict:
			conflict++
		default:
			require.NoError(t, e, "không được lỗi 500 hay mã khác")
		}
	}
	require.Equal(t, 1, ok)
	require.Equal(t, 1, conflict)

	r2 := newRig(t)
	tid2 := r2.mustCreate(r2.sv, "Thi lại", clean)
	c := r2.baHuman(r2.other, tid2, nil, "C")
	in := thread.BestIn{PostID: c, PostVersion: r2.baPV(c), Version: r2.baTV(tid2)}
	errs = make([]error, 2)
	var wg sync.WaitGroup
	for i, a := range []thread.Actor{r2.teacher, r2.ta} {
		wg.Add(1)
		go func() { defer wg.Done(); _, errs[i] = r2.svc.SelectBest(t.Context(), a, r2.course, tid2, in) }()
	}
	wg.Wait()
	require.NoError(t, errs[0])
	require.NoError(t, errs[1], "cùng chọn một câu: cả hai thành công")
	require.Equal(t, 1, r2.baAudit(tid2, "thread.best.select"))
	require.Equal(t, 1, r2.baNotified(r2.other.UserID, "THREAD_BEST"))
}

// AC3: bài xoá, ẩn, câu AI đã loại → 409 POST_STATE_CONFLICT, không đổi gì; bài của câu hỏi khác → 404.
func TestBestAnswerPostStateConflict(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	del := r.baHuman(r.other, tid, nil, "Đã xoá")
	hid := r.baHuman(r.other, tid, nil, "Đã ẩn")
	rej := r.baAI(tid, "REJECTED", nil, nil, "AI đã loại")
	_, err := r.pool.Exec(t.Context(), `update forum_posts set deleted_at=now() where id=$1`, del)
	require.NoError(t, err)
	_, err = r.pool.Exec(t.Context(), `update forum_posts set hidden_at=now(), hidden_reason='x' where id=$1`, hid)
	require.NoError(t, err)
	v := r.baTV(tid)
	for _, p := range []uuid.UUID{del, hid, rej} {
		_, err := r.pick(r.teacher, tid, p)
		require.Equal(t, apierr.PostStateConflict, code(err))
		require.Equal(t, http.StatusConflict, status(err))
	}
	require.Nil(t, r.baBest(tid))
	require.Equal(t, v, r.baTV(tid))
	require.Zero(t, r.baAudit(tid, "thread.best.select"))

	other := r.mustCreate(r.other, "Câu hỏi khác", clean)
	foreign := r.baHuman(r.sv, other, nil, "Của câu hỏi khác")
	_, err = r.svc.SelectBest(t.Context(), r.teacher, r.course, tid, thread.BestIn{PostID: foreign, PostVersion: r.baPV(foreign), Version: r.baTV(tid)})
	require.Equal(t, http.StatusNotFound, status(err))
	_, err = r.svc.SelectBest(t.Context(), r.teacher, r.course, uuid.New(), thread.BestIn{PostID: foreign})
	require.Equal(t, http.StatusNotFound, status(err), "câu hỏi không có")
}

func TestBestAnswerThreadOfOtherCourse(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	c := r.baHuman(r.other, tid, nil, "A")
	elsewhere := r.newCourse(r.teacher.UserID) // lớp khác CÙNG CSDL: mỗi newRig có CSDL riêng nên lớp của rig khác không tồn tại ở đây
	_, err := r.svc.SelectBest(t.Context(), r.teacher, elsewhere, tid, thread.BestIn{PostID: c, PostVersion: r.baPV(c), Version: r.baTV(tid)})
	require.Equal(t, http.StatusNotFound, status(err), "câu hỏi của lớp khác → 404")
	require.Equal(t, http.StatusNotFound, status(r.svc.ClearBest(t.Context(), r.teacher, elsewhere, tid, 1)))
	require.Nil(t, r.baBest(tid))
}

// AC12: STUDENT (kể cả người hỏi) → 403; lớp lưu trữ → 409 COURSE_ARCHIVED.
func TestBestAnswerPermission(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	c := r.baHuman(r.other, tid, nil, "A")
	for _, a := range []thread.Actor{r.sv, r.other} {
		_, err := r.pick(a, tid, c)
		require.Equal(t, http.StatusForbidden, status(err))
		require.Equal(t, http.StatusForbidden, status(r.svc.ClearBest(t.Context(), a, r.course, tid, r.baTV(tid))))
	}
	require.Nil(t, r.baBest(tid))

	_, err := r.pool.Exec(t.Context(), `update courses set status='ARCHIVED', archived_at=now(), join_enabled=false where id=$1`, r.course)
	require.NoError(t, err)
	_, err = r.pick(r.teacher, tid, c)
	require.Equal(t, apierr.CourseArchived, code(err))
	require.Equal(t, apierr.CourseArchived, code(r.svc.ClearBest(t.Context(), r.teacher, r.course, tid, r.baTV(tid))))
}

// AC6: chọn câu AI đang chờ = xác nhận đúng như Decide(Verify) (nhật ký, tri thức, chuông, sự kiện) + chọn, trong MỘT giao dịch.
func TestBestAnswerPendingAIVerifiesAndSelects(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	p := r.baAI(tid, "PENDING", nil, nil, "Theo quy chế, được thi lại một lần.")
	out, err := r.pick(r.teacher, tid, p)
	require.NoError(t, err)
	require.True(t, out.Changed)
	require.Equal(t, &p, r.baBest(tid))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where id=$1 and verification_state='VERIFIED' and verified_by=$2`, p, r.teacher.UserID))
	require.Equal(t, 1, r.count(`select count(*) from audit_log where entity='forum_post' and entity_id=$1 and action='thread.post.verify'`, p.String()))
	require.Equal(t, 1, r.baAudit(tid, "thread.best.select"))
	require.Equal(t, 1, r.count(`select count(*) from knowledge_items where source_type='POST' and source_id=$1`, p), "vào kho tri thức")
	require.Equal(t, 1, r.count(`select count(*) from outbox where topic='thread.post_decided' and payload->>'post_id'=$1`, p.String()))
	require.Equal(t, 1, r.baNotified(r.sv.UserID, "THREAD_VERIFIED"), "chuông cho người hỏi")
	require.Zero(t, r.baNotified(r.sv.UserID, "THREAD_BEST"), "câu AI không có tác giả để báo")
}

// AC6: một trong hai phần lỗi thì cả hai không xảy ra. Lỗi được tiêm bằng trigger ở đúng lệnh ghi lựa chọn, SAU khi phần xác nhận đã chạy.
func TestBestAnswerFaultBetweenVerifyAndSelect(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	p := r.baAI(tid, "PENDING", nil, nil, "Theo quy chế, được thi lại một lần.")
	fn := "ba_fail_" + hex.EncodeToString(tid[:6])
	ctx := context.Background()
	_, err := r.pool.Exec(ctx, `create function `+fn+`() returns trigger language plpgsql as $$ begin raise exception 'tiêm lỗi sau khi xác nhận' using errcode = 'XX000'; end $$`)
	require.NoError(t, err)
	_, err = r.pool.Exec(ctx, `create trigger `+fn+` before update on forum_threads for each row when (new.id = '`+tid.String()+`' and new.best_post_id is not null) execute function `+fn+`()`)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = r.pool.Exec(ctx, `drop trigger if exists `+fn+` on forum_threads`)
		_, _ = r.pool.Exec(ctx, `drop function if exists `+fn+`()`)
	})

	v := r.baTV(tid)
	audits := r.count(`select count(*) from audit_log where entity_id in ($1, $2)`, p.String(), tid.String()) // nhật ký sẵn có của câu hỏi (vd. giữ lượt AI)
	_, err = r.pick(r.teacher, tid, p)
	require.Error(t, err)
	require.Nil(t, r.baBest(tid))
	require.Equal(t, v, r.baTV(tid))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where id=$1 and verification_state='PENDING' and verified_by is null`, p), "xác nhận lùi theo")
	require.Zero(t, r.count(`select count(*) from knowledge_items where source_id=$1`, p))
	require.Zero(t, r.count(`select count(*) from outbox where topic='thread.post_decided' and payload->>'post_id'=$1`, p.String()))
	require.Equal(t, audits, r.count(`select count(*) from audit_log where entity_id in ($1, $2)`, p.String(), tid.String()), "không thêm dòng nhật ký nào")
	require.Zero(t, r.baNotified(r.sv.UserID, "THREAD_VERIFIED"))
}

// AC7: bỏ chọn hay chọn câu khác không bỏ xác nhận của câu AI; kho tri thức giữ nguyên.
func TestBestAnswerDeselectKeepsVerification(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	p := r.baAI(tid, "PENDING", nil, nil, "Theo quy chế, được thi lại một lần.")
	h := r.baHuman(r.other, tid, nil, "Câu của người")
	_, err := r.pick(r.teacher, tid, p)
	require.NoError(t, err)
	_, err = r.pick(r.teacher, tid, h)
	require.NoError(t, err)
	require.NoError(t, r.svc.ClearBest(t.Context(), r.teacher, r.course, tid, r.baTV(tid)))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where id=$1 and verification_state='VERIFIED'`, p))
	require.Equal(t, 1, r.count(`select count(*) from knowledge_items where source_id=$1`, p))
	_, err = r.pick(r.teacher, tid, p)
	require.NoError(t, err, "chọn lại câu AI đã xác nhận không xác nhận lần hai")
	require.Equal(t, 1, r.count(`select count(*) from audit_log where entity='forum_post' and entity_id=$1 and action='thread.post.verify'`, p.String()))
	require.Equal(t, 1, r.baNotified(r.sv.UserID, "THREAD_VERIFIED"))
}

// AC9: Decide(Reject) trên câu đang được chọn tự bỏ chọn trong cùng giao dịch, có nhật ký; số trả lời được đếm lại.
func TestBestAnswerRejectAutoDeselects(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	p := r.baAI(tid, "VERIFIED", nil, nil, "Theo quy chế, được thi lại một lần.")
	_, err := r.pick(r.teacher, tid, p)
	require.NoError(t, err)
	v := r.baTV(tid)
	_, err = r.svc.Decide(t.Context(), r.ta, r.course, p, thread.Reject, "", 0)
	require.NoError(t, err)
	require.Nil(t, r.baBest(tid))
	require.Equal(t, v+1, r.baTV(tid), "tự bỏ chọn tăng version")
	require.Equal(t, 1, r.baAudit(tid, "thread.best.auto_clear"))
	require.Zero(t, r.count(`select count(*) from knowledge_items where source_id=$1`, p), "loại thì gỡ tri thức")
	var rc int
	require.NoError(t, r.pool.QueryRow(t.Context(), `select reply_count from forum_threads where id=$1`, tid).Scan(&rc))
	require.Equal(t, 0, rc, "đếm lại: câu AI đã loại không tính (TLR-6)")
}

// Loại một câu AI KHÁC câu đang được chọn: giữ nguyên lựa chọn.
func TestBestAnswerRejectOtherKeepsSelection(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	h := r.baHuman(r.other, tid, nil, "Câu của người")
	p := r.baAI(tid, "PENDING", nil, nil, "AI")
	_, err := r.pick(r.teacher, tid, h)
	require.NoError(t, err)
	v := r.baTV(tid)
	_, err = r.svc.Decide(t.Context(), r.ta, r.course, p, thread.Reject, "", 0)
	require.NoError(t, err)
	require.Equal(t, &h, r.baBest(tid))
	require.Equal(t, v, r.baTV(tid))
	require.Zero(t, r.baAudit(tid, "thread.best.auto_clear"))
}

// AC9 cho xoá, ẩn, tự ẩn: người gọi (moderation.go, edit.go) dùng `deselectBest` dưới khoá câu hỏi rồi bài, cùng giao dịch với lệnh xoá / ẩn.
func TestBestAnswerAutoDeselectHelper(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	a, b := r.baHuman(r.other, tid, nil, "A"), r.baHuman(r.sv, tid, nil, "B")
	_, err := r.pick(r.teacher, tid, a)
	require.NoError(t, err)
	v := r.baTV(tid)

	run := func(post uuid.UUID, by *uuid.UUID) bool {
		tx, err := r.pool.Begin(t.Context())
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(t.Context()) }()
		cleared, err := r.svc.DeselectBestForTest(t.Context(), tx, r.course, tid, post, by)
		require.NoError(t, err)
		require.NoError(t, tx.Commit(t.Context()))
		return cleared
	}
	require.False(t, run(b, nil), "bài không phải câu được chọn: không đổi gì")
	require.Equal(t, v, r.baTV(tid))
	require.Equal(t, &a, r.baBest(tid))

	require.True(t, run(a, nil))
	require.Nil(t, r.baBest(tid))
	require.Equal(t, v+1, r.baTV(tid))
	require.Equal(t, 1, r.baAudit(tid, "thread.best.auto_clear"))
	require.False(t, run(a, nil), "gọi lại: không có gì để bỏ")
	require.Equal(t, v+1, r.baTV(tid))

	_, err = r.pick(r.teacher, tid, b)
	require.NoError(t, err)
	require.True(t, run(b, &r.teacher.UserID), "Staff ẩn bài đang chọn")
	require.Equal(t, 2, r.baAudit(tid, "thread.best.auto_clear"))
}

// Khoá sửa (AC10, 6.7) Khi đã có câu được chọn, chỉ các bài khác còn sửa được.
func TestBestAnswerEditLock(t *testing.T) {
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	a, b := r.baHuman(r.other, tid, nil, "A"), r.baHuman(r.sv, tid, nil, "B")
	_, err := r.pick(r.teacher, tid, a)
	require.NoError(t, err)
	_, err = r.edit(r.sv, tid, "Sửa", clean, r.baTV(tid), false)
	require.Equal(t, apierr.EditLockedBest, code(err))
	_, err = r.svc.EditPost(t.Context(), r.other, r.course, a, thread.EditPostIn{Body: "Sửa câu đã chọn", Version: r.baPV(a)})
	require.Equal(t, apierr.EditLockedBest, code(err))
	_, err = r.svc.EditPost(t.Context(), r.sv, r.course, b, thread.EditPostIn{Body: "Sửa bình luận khác", Version: r.baPV(b)})
	require.NoError(t, err)
}
