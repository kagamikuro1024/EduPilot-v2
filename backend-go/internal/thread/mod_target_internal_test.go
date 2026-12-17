package thread

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/auth"
)

// Đơn vị (chạy với -short): ai thấy được một đích đã khoá, và vé hoàn lượt dựng lại đúng ngày.

func TestTargetVisibleTo(t *testing.T) {
	author, threadAuthor, other := uuid.New(), uuid.New(), uuid.New()
	stu := func(id uuid.UUID) Actor { return Actor{UserID: id, Role: auth.RoleStudent} }
	ta := Actor{UserID: uuid.New(), Role: auth.RoleTA}
	at := time.Now()
	base := target{kind: KindPost, author: &author, threadAuthor: threadAuthor}
	for _, c := range []struct {
		name string
		mod  func(*target)
		a    Actor
		want bool
	}{
		{"bài hiện", func(*target) {}, stu(other), true},
		{"đã xoá: không ai, kể cả Staff", func(x *target) { x.deleted = true }, ta, false},
		{"câu AI đã loại: sinh viên không thấy", func(x *target) { x.rejected = true }, stu(other), false},
		{"câu AI đã loại: Staff thấy", func(x *target) { x.rejected = true }, ta, true},
		{"câu hỏi ẩn: người lạ không thấy bài trong đó", func(x *target) { x.threadHidden = true }, stu(other), false},
		{"câu hỏi ẩn: chủ câu hỏi thấy", func(x *target) { x.threadHidden = true }, stu(threadAuthor), true},
		{"câu hỏi ẩn: Staff thấy", func(x *target) { x.threadHidden = true }, ta, true},
		{"đầu nhánh ẩn không làm bài con ẩn theo (E3)", func(x *target) { x.parentHidden = true }, stu(other), true},
		{"bài ẩn: chủ bài thấy", func(x *target) { x.hiddenAt = &at }, stu(author), true},
		{"bài ẩn: người khác không thấy", func(x *target) { x.hiddenAt = &at }, stu(other), false},
		{"bài ẩn: Staff thấy", func(x *target) { x.hiddenAt = &at }, ta, true},
	} {
		t.Run(c.name, func(t *testing.T) {
			x := base
			c.mod(&x)
			require.Equal(t, c.want, x.visibleTo(c.a))
		})
	}
}

func TestDayTicket(t *testing.T) {
	s := &Service{}
	uid := uuid.New()
	require.Empty(t, s.dayTicket(uid, pgtype.Date{}), "không giữ lượt (Staff, hạn mức tắt, đã hoàn): không có gì để hoàn")
	day := pgtype.Date{Time: time.Date(2026, 12, 17, 0, 0, 0, 0, time.UTC), Valid: true}
	got := string(s.dayTicket(uid, day))
	require.Contains(t, got, "quota:thread_ai:20261217:"+uid.String(), "hoàn đúng ngày đã giữ, không theo ngày hiện tại")
}
