package thread_test

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/thread"
)

// TestEditThreadLockedDuringExam: sửa câu hỏi theo cùng khoá giờ thi với đăng mới; bị khoá thì không đổi gì và không xếp việc AI.
func TestEditThreadLockedDuringExam(t *testing.T) {
	t.Parallel()
	r := newRig(t)
	id := r.answered()
	old := r.aiPost(id)
	jobsN := r.count(`select count(*) from jobs where kind = $1`, thread.KindAnswer)
	att, until := r.lockedFor(20 * time.Minute)

	_, err := r.edit(r.sv, id, "Đáp án câu 3", "Đáp án câu 3 của đề là gì? MSSV "+svCode, 1, false)
	require.Equal(t, apierr.ExamInProgress, code(err), "khoá thắng tường lửa")
	require.Equal(t, 409, status(err))
	var ae *apierr.Error
	require.True(t, errors.As(err, &ae))
	require.Equal(t, until.Format(time.RFC3339), ae.Details.(map[string]any)["until"])
	require.Equal(t, []uuid.UUID{att}, r.lock.blocked, "ghi CHAT_BLOCKED")
	require.Equal(t, jobsN, r.count(`select count(*) from jobs where kind = $1`, thread.KindAnswer), "không xếp việc AI")
	require.Equal(t, 1, r.count(`select count(*) from forum_posts where id = $1 and verification_state = 'PENDING'`, old), "bài AI cũ giữ nguyên")
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id = $1 and version = 1`, id))

	r.lock.lock, r.lock.err = nil, errors.New("db chết")
	_, err = r.edit(r.sv, id, "Hỏi lại", clean, 1, false)
	require.Equal(t, apierr.ChatUnavailable, code(err), "không đọc được khoá thì từ chối")

	r.lock.err = nil
	_, err = r.edit(r.sv, id, "Hỏi lại", clean, 1, false)
	require.NoError(t, err, "nộp bài xong thì sửa được")
}
