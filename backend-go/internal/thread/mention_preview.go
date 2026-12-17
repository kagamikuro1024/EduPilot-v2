package thread

import (
	"context"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/forumbody"
	"github.com/edupilot/backend-go/internal/store"
)

// queueExcerptLen là độ dài đoạn xem trước ở hàng chờ kiểm duyệt (SRS §5.7: cắt SAU khi thay tag).
const queueExcerptLen = 140

// queueExcerpts dựng đoạn xem trước của các dòng `post` ở hàng chờ: cách đọc «hiển thị» (tag → họ tên hiện tại kèm hậu tố, `@{ai}` → «AI»), rồi mới cắt.
// Khoá kết quả là id dòng; dòng `thread` giữ tiêu đề (chữ thường, không dịch dấu).
func (s *Service) queueExcerpts(ctx context.Context, q *store.Queries, courseID uuid.UUID, rows []store.ModerationQueueRow) (map[uuid.UUID]string, error) {
	var postIDs []uuid.UUID
	for _, r := range rows {
		if r.Kind == "post" {
			postIDs = append(postIDs, r.ID)
		}
	}
	names, err := s.LoadMentionPreviews(ctx, q, courseID, nil, postIDs)
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]string, len(postIDs))
	for _, r := range rows {
		if r.Kind == "post" {
			out[r.ID] = forumbody.Cut(DisplayBody(r.TitleOrExcerpt, r.BodyEscaped, names[r.ID]), queueExcerptLen)
		}
	}
	return out, nil
}
