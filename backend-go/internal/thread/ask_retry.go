package thread

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/quota"
	"github.com/edupilot/backend-go/internal/store"
)

// Giữ chỗ theo người ở Redis trước giao dịch. Chỉ chuyển quyền giữ cho worker sau commit.
type askReservation struct {
	ticket quota.Ticket
	at     time.Time
	reason string
}

func (s *Service) reserveAsk(ctx context.Context, a Actor) askReservation {
	r := askReservation{at: s.now()}
	if !a.Staff() {
		ticket, err := s.daily().Take(ctx, a.UserID, r.at)
		switch {
		case errors.Is(err, quota.ErrExhausted):
			r.reason = "QUOTA"
		case err != nil:
			r.reason = SkipLLMUnavailable
		default:
			r.ticket = ticket
		}
	}
	return r
}

// Dưới khoá câu hỏi. Với retry, hết lượt không được thay thế trạng thái cũ.
func (s *Service) registerAsk(ctx context.Context, tx pgx.Tx, a Actor, course, tid, id uuid.UUID, r askReservation, retry bool) (bool, error) {
	q := store.New(tx)
	local := r.at.UTC().Add(7 * time.Hour)
	midnight := local.Truncate(24 * time.Hour)
	if r.reason == "" && s.AskAIPerThreadDaily > 0 {
		n, err := q.AskCountDay(ctx, store.AskCountDayParams{CourseID: course, ThreadID: tid, DayStart: midnight.Add(-7 * time.Hour), Cutoff: r.at.Add(-askTTL)})
		if err != nil {
			return false, fmt.Errorf("thread: đếm lượt: %w", err)
		}
		if n >= s.AskAIPerThreadDaily {
			r.reason = "THREAD_CAP"
		}
	}
	p := store.RegisterAskParams{ID: id, CourseID: course, Attempt: uuid.New(), AskedAt: r.at, State: store.ThreadAiStatePENDING}
	if r.reason != "" {
		if retry {
			if r.reason == SkipLLMUnavailable {
				return false, unavailableErr()
			}
			limit := s.daily()
			if r.reason == "THREAD_CAP" {
				limit.Limit = int(s.AskAIPerThreadDaily)
			}
			return false, limit.Exhausted(r.at, "Hết lượt AI hôm nay")
		}
		p.Reason = &r.reason
		p.State = store.ThreadAiStateSKIPPED
	} else if r.ticket != "" {
		p.QuotaDay = pgtype.Date{Time: midnight, Valid: true}
	}
	if err := q.RegisterAsk(ctx, p); err != nil {
		return false, fmt.Errorf("thread: giữ lượt AI: %w", err)
	}
	if p.Reason != nil {
		return false, nil
	}
	_, err := s.Jobs.EnqueueTx(ctx, tx, a.UserID, KindAsk, askPayload{PostID: id, CourseID: course, AttemptID: p.Attempt, QuotaGroup: string(a.callGroup())})
	return err == nil, err
}

func retryAction(state store.ThreadAiState, reason string, age time.Duration) string {
	if state == store.ThreadAiStatePENDING {
		if age > askTTL {
			return "expire"
		}
		return "live"
	}
	if state == store.ThreadAiStateSKIPPED && (reason == SkipLLMUnavailable || reason == "SYSTEM_CAP") {
		return "retry"
	}
	return "deny"
}

// Chốt lượt cũ và trả vé trước khi thử giữ vé mới. Không giữ khoá PG lúc gọi Redis.
func (s *Service) retryCandidate(ctx context.Context, a Actor, course, id uuid.UUID) (uuid.UUID, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	t, err := s.lockTarget(ctx, store.New(tx), course, KindPost, id)
	if err != nil {
		return uuid.Nil, err
	}
	if !t.visibleTo(a) || t.threadHidden || t.hiddenAt != nil {
		return uuid.Nil, notFound()
	}
	if !t.owner(a) {
		return uuid.Nil, forbidden()
	}
	conflict := apierr.New(http.StatusConflict, apierr.PostStateConflict)
	if !s.AskAIEnabled || t.askAttemptID == nil || t.askState == nil || t.askAt == nil {
		return uuid.Nil, conflict
	}
	switch retryAction(*t.askState, deref(t.askSkipReason), s.now().Sub(*t.askAt)) {
	case "live":
		return uuid.Nil, nil
	case "deny":
		return uuid.Nil, conflict
	case "expire":
		refund, ok, err := s.ExpireAskTx(ctx, tx, id, *t.askAttemptID)
		if err != nil {
			return uuid.Nil, err
		}
		if !ok {
			return uuid.Nil, conflict
		}
		if err = commitReserved(ctx, tx); err != nil {
			return uuid.Nil, err
		}
		s.RefundAsk(context.WithoutCancel(ctx), refund)
	}
	return *t.askAttemptID, nil
}

func (s *Service) RetryAsk(ctx context.Context, a Actor, course, id uuid.UUID) (PostOut, error) {
	if err := s.writable(ctx, course); err != nil {
		return PostOut{}, err
	}
	old, err := s.retryCandidate(ctx, a, course, id)
	if err != nil {
		return PostOut{}, err
	}
	if err = s.guardExam(ctx, a); err != nil {
		return PostOut{}, err
	}
	if _, err = s.postRate(ctx, a, true); err != nil {
		return PostOut{}, err
	}
	if old != uuid.Nil {
		if err = s.replaceAsk(ctx, a, course, id, old); err != nil {
			return PostOut{}, err
		}
	}
	return s.postView(ctx, store.New(s.Pool), course, id, a)
}

func (s *Service) replaceAsk(ctx context.Context, a Actor, course, id, old uuid.UUID) error {
	r := s.reserveAsk(ctx, a)
	defer func() {
		if r.ticket != "" {
			s.refundDay(ctx, r.ticket)
		}
	}()
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	t, err := s.lockTarget(ctx, store.New(tx), course, KindPost, id)
	if err != nil {
		return err
	}
	if t.deleted || t.threadHidden || t.hiddenAt != nil {
		return notFound()
	}
	if !t.owner(a) {
		return forbidden()
	}
	if t.askAttemptID == nil {
		return apierr.New(http.StatusConflict, apierr.PostStateConflict)
	}
	if *t.askAttemptID != old {
		return nil
	}
	if _, err = s.registerAsk(ctx, tx, a, course, t.threadID, id, r, true); err != nil {
		return err
	}
	if err = commitReserved(ctx, tx); err != nil {
		return err
	}
	r.ticket = ""
	return nil
}
