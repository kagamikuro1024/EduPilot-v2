package thread_test

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/clock"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/thread"
)

// TestThreadAIDailyQuota: quá hạn mức thì bài vẫn đăng, không có việc AI, ai_state = SKIPPED; sửa làm AI chạy lại cũng tốn lượt; Staff và người khác không bị ảnh hưởng.
func TestThreadAIDailyQuota(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	r.svc.Clock = clock.NewFake(time.Date(2026, 12, 13, 5, 0, 0, 0, time.UTC))
	r.svc.Limits.AIDaily = 2
	jobsN := func() int { return r.count(`select count(*) from jobs where kind = $1`, thread.KindAnswer) }
	skipped := func(id uuid.UUID) int {
		return r.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason=$2`, id, "QUOTA")
	}
	r.mustCreate(r.sv, "Một", clean)
	r.mustCreate(r.sv, "Hai", clean)
	require.Equal(t, 2, jobsN())
	id := r.mustCreate(r.sv, "Ba", clean)
	require.Equal(t, 2, jobsN(), "quá lượt: không xếp việc AI")
	require.Equal(t, 1, skipped(id))
	r.mustCreate(r.other, "Bốn", clean)
	r.mustCreate(r.teacher, "Năm", clean)
	r.mustCreate(r.teacher, "Sáu", clean)
	r.mustCreate(r.teacher, "Bảy", clean)
	require.Equal(t, 6, jobsN())
}

// TestPostAndCommentPerMinute: sinh viên quá lượt mỗi phút → 429 kèm retry_after, không lưu gì; hai bộ đếm tách nhau; Staff không bị giới hạn; mặc định tắt.
func TestPostAndCommentPerMinute(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	r.svc.Clock = clock.NewFake(time.Date(2026, 12, 13, 5, 0, 30, 0, time.UTC))
	for range 4 {
		r.mustCreate(r.other, "Mặc định tắt", clean)
	}
	r.svc.Limits.PostPerMin, r.svc.Limits.CommentPerMin = 2, 1
	id := r.mustCreate(r.sv, "Một", clean)
	r.mustCreate(r.sv, "Hai", clean)
	n := r.count(`select count(*) from forum_threads`)
	_, err := r.svc.Create(t.Context(), r.sv, r.course, thread.CreateIn{Title: "Ba", Body: clean})
	var ae *apierr.Error
	require.ErrorAs(t, err, &ae)
	require.Equal(t, apierr.RateLimited, ae.Code)
	require.Equal(t, 30, ae.RetryAfter)
	require.Equal(t, n, r.count(`select count(*) from forum_threads`))

	_, err = r.svc.Comment(t.Context(), r.sv, r.course, id, thread.CommentIn{Body: clean})
	require.NoError(t, err, "bình luận đếm riêng")
	_, err = r.svc.Comment(t.Context(), r.sv, r.course, id, thread.CommentIn{Body: clean})
	require.ErrorAs(t, err, &ae)
	require.Equal(t, apierr.RateLimited, ae.Code)
	for range 3 {
		_, err = r.svc.Comment(t.Context(), r.ta, r.course, id, thread.CommentIn{Body: clean})
		require.NoError(t, err)
	}
}

func TestThreadRedisFailureIsNotQuota(t *testing.T) {
	r := newRig(t)
	r.svc.Limits.AIDaily = 2
	r.svc.AskAIEnabled = true
	r.svc.Clock = clock.NewFake(time.Date(2026, 12, 13, 20, 0, 0, 0, time.UTC))
	key := appredis.Key("quota", "thread_ai", "20261214", r.sv.UserID.String())
	require.NoError(t, r.rdb.Set(t.Context(), key, "không phải số", time.Minute).Err())
	tid := r.mustCreate(r.sv, "Thi lại", clean)
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason='LLM_UNAVAILABLE'`, tid))
	p, err := r.svc.Comment(t.Context(), r.sv, r.course, tid, thread.CommentIn{Body: "@{ai} giải thích thêm", AskAI: true})
	require.NoError(t, err)
	state, reason := r.askState(p.ID)
	require.Equal(t, "SKIPPED", state)
	require.Equal(t, thread.SkipLLMUnavailable, reason)
	require.Zero(t, r.count(`select count(*) from jobs`))
}

func TestThreadProviderCapClearsReservation(t *testing.T) {
	r := newRig(t)
	r.svc.Limits.AIDaily = 2
	r.llm.err = llm.ErrDailyCap
	r.rag.hits = []rag.Hit{hit(.8)}
	for _, a := range []thread.Actor{r.sv, r.teacher} {
		tid := r.mustCreate(a, "Thi lại", clean)
		require.NoError(t, r.svc.Answer(t.Context(), uuid.Nil, a.UserID, tid))
		require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_quota_day is null and ai_started_at is null`, tid))
	}
	require.EqualValues(t, 2, r.llm.calls.Load())
}
