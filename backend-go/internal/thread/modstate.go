package thread

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/quota"
	"github.com/edupilot/backend-go/internal/store"
)

// Trạng thái dùng chung của đường ẩn / bỏ ẩn / xoá (SRS FEAT-thread-discussion §5.9, §5.10, §5.11, §5.15). Mọi hàm ở đây chạy DƯỚI khoá câu hỏi rồi khoá bài (lockTarget).

// askTTL là thời hạn một lượt `@AI` PENDING (TLR-13, S11): quá hạn thì nhả chỗ và hoàn lượt.
const askTTL = 10 * time.Minute

// dayTicket dựng lại vé hạn mức của ngày `day` (ngày lưu ở ai_quota_day) để hoàn đúng ngày; rỗng khi không giữ lượt (Staff, hạn mức tắt, đã hoàn).
func (s *Service) dayTicket(uid uuid.UUID, day pgtype.Date) quota.Ticket {
	if !day.Valid {
		return ""
	}
	return quota.Ticket(appredis.Key("quota", s.daily().Name, day.Time.Format("20060102"), uid.String()))
}

// postSettled: một bài đổi hiện / ẩn / xoá / loại → đếm lại `reply_count` bằng MỘT truy vấn (§5.10, TLR-6), và khi bài không còn hiện (`shown` = false) bỏ chọn câu hay nhất
// nếu đó là bài này, cùng giao dịch (US-TH-03 AC9). Bỏ ẩn không tự chọn lại.
func (s *Service) postSettled(ctx context.Context, q *store.Queries, courseID, threadID, postID uuid.UUID, shown bool, by *uuid.UUID, trace string) error {
	if err := q.ThreadRecountReplies(ctx, store.ThreadRecountRepliesParams{CourseID: courseID, ID: threadID}); err != nil {
		return fmt.Errorf("thread: đếm lại bình luận: %w", err)
	}
	if shown {
		return nil
	}
	_, err := s.deselectBest(ctx, q, courseID, threadID, postID, by, trace)
	return err
}

// visibilityChanged chạy sau khi MỘT đích vừa đổi hiện / ẩn / xoá: đếm lại + tự bỏ chọn (chỉ với bài), rồi đồng bộ tri thức đúng phần bị ảnh hưởng (§5.9, TLR-23):
// câu hỏi → mọi câu AI của nó; câu AI → chính nó; bài của người → các câu AI trả lời bài đó.
func (s *Service) visibilityChanged(ctx context.Context, tx pgx.Tx, courseID uuid.UUID, t target, shown bool, by *uuid.UUID, trace string) error {
	switch {
	case t.kind == KindThread:
		return s.syncThreadKnowledge(ctx, tx, courseID, t.id, by)
	case t.isAI:
		if err := s.postSettled(ctx, store.New(tx), courseID, t.threadID, t.id, shown, by, trace); err != nil {
			return err
		}
		return s.syncPostKnowledge(ctx, tx, courseID, t.id, by)
	default:
		if err := s.postSettled(ctx, store.New(tx), courseID, t.threadID, t.id, shown, by, trace); err != nil {
			return err
		}
		return s.syncRepliedKnowledge(ctx, tx, courseID, t.id, by)
	}
}

// settleOnDelete chốt lượt AI của đích bị chủ bài xoá, TRƯỚC khi ghi xoá (§5.11, T-7). Trả vé để hoàn ở Redis SAU commit (rỗng = không hoàn).
//   - bài có lượt `@AI` PENDING quá hạn: chốt SKIPPED LLM_UNAVAILABLE, bỏ ai_started_at, hoàn; không đếm vào trần nữa.
//   - còn hiệu lực, chưa sinh chữ: chốt SKIPPED, hoàn (E15).
//   - còn hiệu lực, đã sinh: giữ nguyên PENDING trên hàng đã xoá (chỉ để đếm trần, T-7), không hoàn.
//   - câu hỏi, câu AI đầu PENDING chưa sinh chữ: hoàn lượt (ai_quota_day về NULL); đã sinh: không hoàn.
func (s *Service) settleOnDelete(ctx context.Context, q *store.Queries, courseID uuid.UUID, t target) (quota.Ticket, error) {
	if t.kind == KindThread {
		if t.aiState != store.ThreadAiStatePENDING || t.aiStartedAt != nil || !t.aiQuotaDay.Valid {
			return "", nil
		}
		if err := q.ThreadClearQuotaDay(ctx, store.ThreadClearQuotaDayParams{CourseID: courseID, ID: t.id}); err != nil {
			return "", fmt.Errorf("thread: hoàn lượt câu AI đầu: %w", err)
		}
		return s.dayTicket(t.threadAuthor, t.aiQuotaDay), nil
	}
	if t.askState == nil || *t.askState != store.ThreadAiStatePENDING || t.askAttemptID == nil || t.askAt == nil {
		return "", nil
	}
	expired := t.askAt.Before(s.now().Add(-askTTL))
	if !expired && t.aiStartedAt != nil {
		return "", nil // T-7: giữ chỗ
	}
	arg := store.AskSettleSkipParams{ID: t.id, AttemptID: *t.askAttemptID, Reason: SkipLLMUnavailable, ClearStarted: expired, Refund: true}
	if expired {
		cut := s.now().Add(-askTTL)
		arg.ExpiredBefore = &cut
	}
	r, err := q.AskSettleSkip(ctx, arg)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("thread: chốt lượt AI khi xoá: %w", err)
	}
	if r.AuthorID == nil {
		return "", nil
	}
	return s.dayTicket(*r.AuthorID, r.OldDay), nil
}
