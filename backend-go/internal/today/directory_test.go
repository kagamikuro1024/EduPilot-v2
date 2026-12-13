package today_test

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/store"
)

// TestAssistantDirectory: nguồn dữ liệu của câu trả lời dựng thẳng trong chat. Chỉ điểm của chính người hỏi, ở bài ĐÃ công bố, điểm điều chỉnh thắng điểm tự động; tên giảng viên và trợ giảng của đúng lớp.
func TestAssistantDirectory(t *testing.T) {
	r := newRig(t)
	c := r.klass("761989")
	gv, _ := r.teaching(c)
	ta, _ := r.person(store.UserRoleTA, true)
	r.enrollAt(c, ta, "TA", "ACTIVE", "", 24*time.Hour)
	sv, _ := r.student("B20DC000017")
	other, _ := r.student("B20DC000018")
	r.enrollAt(c, sv, "STUDENT", "ACTIVE", "", 24*time.Hour)
	r.enrollAt(c, other, "STUDENT", "ACTIVE", "", 24*time.Hour)
	attempt := func(title, status string, who uuid.UUID, auto float64, adjusted any) {
		exam := r.examAt(c, gv.ID, title, status, -5*time.Hour, -time.Hour, 45)
		_, err := r.pool.Exec(t.Context(), `insert into exam_attempts (course_id, exam_id, student_id, started_at, deadline_at, status, submitted_at, submit_reason, auto_score, graded_at, adjusted_score, adjusted_reason)
			values ($1, $2, $3, now() - interval '3 hours', now() - interval '2 hours', 'GRADED', now() - interval '2 hours', 'MANUAL', $4, now(), $5, case when $5::numeric is null then null else 'chấm lại' end)`, c.id, exam, who, auto, adjusted)
		require.NoError(t, err)
	}
	attempt("Kiểm tra tuần 9", "PUBLISHED", sv.ID, 7, 8.5)
	attempt("Kiểm tra tuần 10", "CLOSED", sv.ID, 3, nil)
	attempt("Kiểm tra tuần 11", "PUBLISHED", other.ID, 9, nil)

	d := agent.StoreDirectory{Pool: r.pool}
	tc := agent.TrustedContext{UserID: sv.ID, CourseID: c.id, Role: "STUDENT"}
	got, err := d.ExamScores(t.Context(), tc)
	require.NoError(t, err)
	require.Len(t, got, 1, "không có điểm chưa công bố, không có điểm người khác")
	require.Equal(t, "Kiểm tra tuần 9", got[0].Title)
	require.Equal(t, "8.50", got[0].Score.StringFixed(2))
	require.False(t, got[0].PublishedAt.IsZero())

	info, err := d.Course(t.Context(), tc)
	require.NoError(t, err)
	require.Equal(t, "761989", info.Code)
	require.Equal(t, []string{gv.FullName}, info.Teachers)
	require.Equal(t, []string{ta.FullName}, info.TAs)
	p, err := d.Profile(t.Context(), tc)
	require.NoError(t, err)
	require.Equal(t, sv.FullName, p.FullName)
}
