package thread

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/edupilot/backend-go/internal/store"
)

// Chốt lượt `@AI` (SRS §5.11): một quy tắc cho worker, quét hết hạn và (qua AskSettleSkip) đường xoá / thử lại. Mọi chốt là CAS theo (bài, ask_attempt_id, PENDING):
// việc cũ giao lại không hoàn hay thay lượt mới. Hoàn lượt người = đặt ai_quota_day = NULL cùng câu lệnh, rồi trừ ở Redis SAU commit (nhiều nhất một lần, TLR-20).

// askSkipSpec mô tả một kết cục SKIPPED theo bảng §5.5.
type askSkipSpec struct {
	reason string
	refund bool // hoàn lượt người đã giữ
	clear  bool // xoá ai_started_at (lượt hết hiệu lực / lỗi nhà cung cấp / hết trần); câu trả lời rỗng (TLR-21) và các kết cục không hoàn giữ nguyên dấu
}

func refundableSkip(reason string) askSkipSpec {
	return askSkipSpec{reason: reason, refund: true, clear: true}
}

// AskRefund là lượt người cần hoàn ở Redis sau commit; Day không hợp lệ = không có gì để hoàn.
type AskRefund struct {
	UserID uuid.UUID
	Day    pgtype.Date
}

// RefundAsk trả lượt người ở Redis theo (người, ngày đã giữ). Gọi SAU commit của giao dịch đã đặt ai_quota_day = NULL.
func (s *Service) RefundAsk(ctx context.Context, r AskRefund) {
	if r.UserID != uuid.Nil && r.Day.Valid {
		s.refundDay(ctx, s.dayTicket(r.UserID, r.Day))
	}
}

func refundOf(row store.AskSettleSkipRow) AskRefund {
	if row.AuthorID == nil {
		return AskRefund{}
	}
	return AskRefund{UserID: *row.AuthorID, Day: row.OldDay}
}

// ExpireAskTx chốt lượt quá hạn trong giao dịch của người gọi (đã khoá câu hỏi rồi bài, §5.15): SKIPPED LLM_UNAVAILABLE, xoá ai_started_at, hoàn lượt.
// ok=false: không còn là lượt `attemptID` đang PENDING và quá hạn. Người gọi gọi RefundAsk(refund) sau commit.
func (s *Service) ExpireAskTx(ctx context.Context, tx pgx.Tx, postID, attemptID uuid.UUID) (refund AskRefund, ok bool, err error) {
	cut := s.now().Add(-askTTL)
	row, err := store.New(tx).AskSettleSkip(ctx, store.AskSettleSkipParams{Reason: SkipLLMUnavailable, ClearStarted: true, Refund: true, ID: postID, AttemptID: attemptID, ExpiredBefore: &cut})
	if errors.Is(err, pgx.ErrNoRows) {
		return AskRefund{}, false, nil
	}
	if err != nil {
		return AskRefund{}, false, fmt.Errorf("thread: chốt lượt hết hạn: %w", err)
	}
	return refundOf(row), true, nil
}

// settleAsk chốt SKIPPED trong giao dịch riêng: khoá câu hỏi rồi bài, CAS, commit, hoàn lượt. ok=false: CAS thua (lượt đã đổi) hoặc câu hỏi không còn.
func (s *Service) settleAsk(ctx context.Context, course, thread, post, attempt uuid.UUID, spec askSkipSpec, expiredBefore bool) (bool, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, fmt.Errorf("thread: mở giao dịch: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	tq := store.New(tx)
	if _, err := tq.AskLockThread(ctx, store.AskLockThreadParams{CourseID: course, ID: thread}); errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	} else if err != nil {
		return false, fmt.Errorf("thread: khoá câu hỏi: %w", err)
	}
	arg := store.AskSettleSkipParams{Reason: spec.reason, ClearStarted: spec.clear, Refund: spec.refund, ID: post, AttemptID: attempt}
	if expiredBefore {
		cut := s.now().Add(-askTTL)
		arg.ExpiredBefore = &cut
	}
	row, err := tq.AskSettleSkip(ctx, arg)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("thread: chốt SKIPPED: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return false, fmt.Errorf("thread: commit chốt lượt: %w", err)
	}
	if spec.refund {
		s.RefundAsk(ctx, refundOf(row))
	}
	return true, nil
}

// ExpireAsks là việc định kỳ của worker (SRS §5.11, S11): chốt các lượt `@AI` PENDING quá 10 phút của bài CHƯA xoá dù việc ban đầu thất lạc và không ai bấm `Thử lại`.
// Mỗi lượt một giao dịch ngắn; kiểm lại mã lượt và hạn dưới khoá. Bài đã xoá giữ chỗ T-7 không bao giờ bị quét. Trả số lượt đã chốt.
// ponytail: quét theo lô không có chỉ mục riêng cho ask_state; thêm chỉ mục từng phần nếu bảng forum_posts lớn.
func (s *Service) ExpireAsks(ctx context.Context, batch int32) (int, error) {
	rows, err := store.New(s.Pool).AskExpiredList(ctx, store.AskExpiredListParams{ExpiredBefore: s.now().Add(-askTTL), PageLimit: batch})
	if err != nil {
		return 0, fmt.Errorf("thread: quét lượt hết hạn: %w", err)
	}
	n := 0
	for _, r := range rows {
		if r.AttemptID == nil {
			continue
		}
		ok, err := s.settleAsk(ctx, r.CourseID, r.ThreadID, r.ID, *r.AttemptID, refundableSkip(SkipLLMUnavailable), true)
		if err != nil {
			return n, err
		}
		if ok {
			n++
		}
	}
	return n, nil
}
