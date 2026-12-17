package thread_test

import (
	"github.com/edupilot/backend-go/internal/exam"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/thread"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestPostingPriorityAndDisabledAsk(t *testing.T) {
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Định tuyến", "Cách tra bảng định tuyến?")
	ctx := t.Context()
	comment := func(body string) error {
		_, err := r.svc.Comment(ctx, r.other, r.course, tid, thread.CommentIn{Body: body, AskAI: true})
		return err
	}
	r.lock.lock = &exam.Lock{AttemptID: uuid.New()}
	_, err := r.create(r.sv, "Hỏi", crisisText, false)
	require.Equal(t, apierr.CrisisSupport, code(err))
	require.Equal(t, apierr.CrisisSupport, code(comment(crisisText)))
	require.Equal(t, apierr.ExamInProgress, code(comment("@{ai} trả lời giúp")))
	r.lock.lock = nil
	jobs := r.count(`select count(*) from jobs`)
	require.Equal(t, apierr.MentionInvalid, code(comment("@{ai} trả lời giúp")))
	r.svc.AskAIEnabled = true
	require.Equal(t, apierr.MentionInvalid, code(comment("Không có dấu gọi")))
	require.NoError(t, comment("@{ai} giải thích cách tính đường đi"))
	require.Equal(t, jobs+1, r.count(`select count(*) from jobs`))
	var id uuid.UUID
	require.NoError(t, r.pool.QueryRow(ctx, `select id from forum_posts where thread_id=$1 and ask_state='PENDING'`, tid).Scan(&id))
	r.svc.AskAIEnabled = false
	_, err = r.svc.RetryAsk(ctx, r.other, r.course, id)
	require.Equal(t, apierr.PostStateConflict, code(err))
	require.Equal(t, jobs+1, r.count(`select count(*) from jobs`))
}

func TestReplyBranchAndDailyCap(t *testing.T) {
	r := newRig(t)
	r.svc.AskAIEnabled = true
	r.svc.AskAIPerThreadDaily = 1
	tid := r.mustCreate(r.sv, "Định tuyến", "Cách tra bảng định tuyến?")
	comment := func(to *uuid.UUID, ask bool) thread.PostOut {
		p, err := r.svc.Comment(t.Context(), r.teacher, r.course, tid, thread.CommentIn{Body: "@{ai} giải thích cách tính đường đi", ReplyToID: to, AskAI: ask})
		require.NoError(t, err)
		return p
	}
	root := comment(nil, false)
	child := comment(&root.ID, true)
	leaf := comment(&child.ID, true)
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where id=$1 and parent_id=$2 and reply_to_id=$3 and ask_skip_reason='THREAD_CAP'`, leaf.ID, root.ID, child.ID))
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where thread_id=$1 and ask_state='PENDING'`, tid))
	_, err := r.pool.Exec(t.Context(), `update forum_posts set deleted_at=now() where id=$1`, child.ID)
	require.NoError(t, err)
	_, err = r.svc.Comment(t.Context(), r.teacher, r.course, tid, thread.CommentIn{Body: "Trao đổi thêm", ReplyToID: &child.ID})
	require.Equal(t, "REPLY_TARGET_GONE", code(err))
}

func TestReplyNotify(t *testing.T) {
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Hỏi", clean)
	head := r.modHuman(r.other, tid, nil)
	p, err := r.svc.Comment(t.Context(), r.ta, r.course, tid, thread.CommentIn{Body: "Giải thích thêm", ReplyToID: &head})
	require.NoError(t, err)
	key := "reply:" + p.ID.String()
	require.Equal(t, 1, r.count(`select count(*) from notifications where dedupe_key=$1 and user_id=$2 and type='THREAD_COMMENT_REPLIED'`, key, r.other.UserID))
	require.Equal(t, 1, r.count(`select count(*) from notifications where dedupe_key=$1 and user_id=$2 and type='THREAD_REPLY'`, key, r.sv.UserID))
	require.Equal(t, 2, r.count(`select count(*) from notifications where dedupe_key=$1`, key))
}

func TestOneEventOneNotification(t *testing.T) {
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Hỏi", clean)
	head := r.modHuman(r.sv, tid, nil)
	tag := thread.MentionInput{Slot: 1, MemberID: r.memberID(r.sv.UserID)}
	p, err := r.svc.Comment(t.Context(), r.other, r.course, tid, thread.CommentIn{Body: "@{1} trao đổi", ReplyToID: &head, Mentions: []thread.MentionInput{tag}})
	require.NoError(t, err)
	key := "reply:" + p.ID.String()
	require.Equal(t, 1, r.count(`select count(*) from notifications where dedupe_key=$1 and user_id=$2 and type='THREAD_MENTIONED'`, key, r.sv.UserID))
	require.Equal(t, 1, r.count(`select count(*) from notifications where dedupe_key=$1`, key))
	// Dữ liệu cũ đã có chuông reply, chưa dùng cú pháp tag.
	legacy, err := r.svc.Comment(t.Context(), r.other, r.course, tid, thread.CommentIn{Body: "Bình luận cũ"})
	require.NoError(t, err)
	old := legacy.ID
	oldKey := "reply:" + old.String()
	require.Equal(t, 1, r.count(`select count(*) from notifications where dedupe_key=$1 and type='THREAD_REPLY'`, oldKey))
	_, err = r.pool.Exec(t.Context(), `update forum_posts set body_escaped=null where id=$1`, old)
	require.NoError(t, err)
	_, err = r.svc.EditPost(t.Context(), r.other, r.course, old, thread.EditPostIn{Body: "@{1} trao đổi với @{2}", Version: r.baPV(old), Mentions: []thread.MentionInput{tag, {Slot: 2, MemberID: r.memberID(r.ta.UserID)}}})
	require.NoError(t, err)
	require.Equal(t, 1, r.count(`select count(*) from notifications where dedupe_key=$1 and user_id=$2 and type='THREAD_MENTIONED'`, oldKey, r.ta.UserID))
	require.Equal(t, 2, r.count(`select count(*) from notifications where dedupe_key=$1`, oldKey))
}

func TestNotifyFailureKeepsPost(t *testing.T) {
	r := newRig(t)
	tid := r.mustCreate(r.sv, "Hỏi", clean)
	head := r.modHuman(r.other, tid, nil)
	_, err := r.pool.Exec(t.Context(), `alter table notifications add constraint reject_reply_test check (type <> 'THREAD_COMMENT_REPLIED')`)
	require.NoError(t, err)
	reply, err := r.svc.Comment(t.Context(), r.teacher, r.course, tid, thread.CommentIn{Body: "Vẫn lưu bài", ReplyToID: &head})
	require.NoError(t, err)
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where id=$1 and parent_id=$2`, reply.ID, head))
	require.Zero(t, r.count(`select count(*) from notifications where dedupe_key=$1`, "reply:"+reply.ID.String()))
}
