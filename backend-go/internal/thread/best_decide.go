package thread

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	"github.com/edupilot/backend-go/internal/regress"
	"github.com/edupilot/backend-go/internal/store"
)

// ---- quyết định của Staff trên câu AI ------------------------------------------------------------------------------------------------------

// Decision là loại quyết định.
type Decision string

// Ba quyết định.
const (
	Verify  Decision = "verify"
	Correct Decision = "correct"
	Reject  Decision = "reject"
)

// Decide: verify (PENDING|CORRECTED → VERIFIED), correct (PENDING|VERIFIED → CORRECTED, kèm version), reject (→ REJECTED). Lặp lại cùng quyết định → trả bài, không đổi,
// không thêm thông báo; mâu thuẫn → 409 POST_STATE_CONFLICT; `version` cũ → 409 VERSION_CONFLICT. Mỗi quyết định có audit_log + outbox + chuông cho người đã hỏi câu AI đó.
// Áp cho MỌI câu AI (đầu hoặc trong nhánh, US-TH-06): chỉ câu được quyết định đổi trạng thái. Khoá câu hỏi trước, rồi bài (5.15).
func (s *Service) Decide(ctx context.Context, a Actor, courseID, postID uuid.UUID, d Decision, newBody string, version int32) (PostOut, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return PostOut{}, fmt.Errorf("thread: mở giao dịch: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := store.New(tx)
	th, p, err := s.lockThreadThenPost(ctx, q, courseID, postID)
	if err != nil {
		return PostOut{}, err
	}
	if p.DeletedAt != nil || p.ThreadDeletedAt != nil {
		return PostOut{}, notFound()
	}
	res, err := s.decideTx(ctx, tx, q, a, courseID, th, p, d, newBody, version)
	if err != nil {
		return PostOut{}, err
	}
	out, err := s.postView(ctx, q, courseID, postID, a)
	if err != nil {
		return PostOut{}, err
	}
	if !res.changed {
		return out, nil
	}
	if err := tx.Commit(ctx); err != nil {
		return PostOut{}, err
	}
	s.Notify.Announce(ctx, res.pending...)
	return out, nil
}

// lockThreadThenPost khoá theo thứ tự chung của mọi đường ghi (5.15): đọc thread_id không khoá, khoá câu hỏi, rồi khoá bài và kiểm lại bài thuộc câu hỏi đó.
func (s *Service) lockThreadThenPost(ctx context.Context, q *store.Queries, courseID, postID uuid.UUID) (store.BestThreadLockRow, store.BestPostLockRow, error) {
	tid, err := q.BestPostThread(ctx, store.BestPostThreadParams{CourseID: courseID, ID: postID})
	if errors.Is(err, pgx.ErrNoRows) {
		return store.BestThreadLockRow{}, store.BestPostLockRow{}, notFound()
	}
	if err != nil {
		return store.BestThreadLockRow{}, store.BestPostLockRow{}, fmt.Errorf("thread: nạp bài: %w", err)
	}
	return s.lockThreadAndPost(ctx, q, courseID, tid, postID)
}

func (s *Service) lockThreadAndPost(ctx context.Context, q *store.Queries, courseID, threadID, postID uuid.UUID) (store.BestThreadLockRow, store.BestPostLockRow, error) {
	th, err := q.BestThreadLock(ctx, store.BestThreadLockParams{CourseID: courseID, ID: threadID})
	if errors.Is(err, pgx.ErrNoRows) {
		return store.BestThreadLockRow{}, store.BestPostLockRow{}, notFound()
	}
	if err != nil {
		return store.BestThreadLockRow{}, store.BestPostLockRow{}, fmt.Errorf("thread: khoá câu hỏi: %w", err)
	}
	p, err := q.BestPostLock(ctx, store.BestPostLockParams{CourseID: courseID, ThreadID: threadID, ID: postID})
	if errors.Is(err, pgx.ErrNoRows) {
		return store.BestThreadLockRow{}, store.BestPostLockRow{}, notFound()
	}
	if err != nil {
		return store.BestThreadLockRow{}, store.BestPostLockRow{}, fmt.Errorf("thread: khoá bài: %w", err)
	}
	return th, p, nil
}

type decideResult struct {
	changed bool
	pending []notify.Row // thông báo ghi trong giao dịch; người gọi Announce sau commit
}

// decideTx là lõi của Decide, chạy trong giao dịch của người gọi với câu hỏi và bài ĐÃ khoá (Decide, và SelectBest khi chọn câu AI đang chờ: SRS 6.5). Không commit.
// Quyết định lặp lại → changed=false, không ghi gì.
func (s *Service) decideTx(ctx context.Context, tx pgx.Tx, q *store.Queries, a Actor, courseID uuid.UUID, th store.BestThreadLockRow, p store.BestPostLockRow, d Decision, newBody string, version int32) (decideResult, error) {
	if p.Kind != store.PostKindAI {
		return decideResult{}, apierr.New(http.StatusConflict, apierr.PostStateConflict)
	}
	cur := p.VerificationState
	var target store.PostVerification
	var body *string
	switch d {
	case Verify:
		target = store.PostVerificationVERIFIED
		if cur == target {
			return decideResult{}, nil
		}
		if cur != store.PostVerificationPENDING && cur != store.PostVerificationCORRECTED {
			return decideResult{}, apierr.New(http.StatusConflict, apierr.PostStateConflict)
		}
	case Reject:
		target = store.PostVerificationREJECTED
		if cur == target {
			return decideResult{}, nil
		}
	case Correct:
		target = store.PostVerificationCORRECTED
		nb := strings.TrimSpace(newBody)
		if n := utf8.RuneCountInString(nb); n < 1 || n > 8000 {
			return decideResult{}, validField("body", "Nội dung từ 1 đến 8.000 ký tự.")
		}
		if cur == store.PostVerificationREJECTED {
			return decideResult{}, apierr.New(http.StatusConflict, apierr.PostStateConflict)
		}
		if p.Version != version {
			return decideResult{}, apierr.New(http.StatusConflict, apierr.VersionConflict).WithDetails(map[string]any{"current_version": p.Version})
		}
		if cur == target && nb == p.Body { // sửa lại đúng nội dung đã sửa: không đổi
			return decideResult{}, nil
		}
		body = &nb
	}
	row, err := q.PostDecide(ctx, store.PostDecideParams{CourseID: courseID, ID: p.ID, State: target, NewBody: body, Actor: &a.UserID})
	if err != nil {
		return decideResult{}, fmt.Errorf("thread: ghi quyết định: %w", err)
	}
	after, _ := json.Marshal(map[string]any{"state": target, "version": row.Version})
	before, _ := json.Marshal(map[string]any{"state": cur, "version": p.Version})
	if _, err := q.InsertAuditLog(ctx, store.InsertAuditLogParams{CourseID: &courseID, ActorID: &a.UserID, Entity: "forum_post", EntityID: p.ID.String(), Action: "thread.post." + string(d), Before: before, After: after, TraceID: nonEmptyPtr(a.TraceID)}); err != nil {
		return decideResult{}, fmt.Errorf("thread: audit: %w", err)
	}
	if s.Regress != nil {
		if err := regress.CaptureThread(ctx, q, s.Regress, courseID, p.ID, string(target)); err != nil { // M2: ca THREAD_CORRECTED / THREAD_REJECTED (theo từng câu AI)
			return decideResult{}, err
		}
	}
	if target == store.PostVerificationREJECTED { // câu AI đã loại không tính vào số trả lời và không thể là câu hay nhất (AC9, TLR-6)
		if err := q.ThreadRecountReplies(ctx, store.ThreadRecountRepliesParams{CourseID: courseID, ID: p.ThreadID}); err != nil {
			return decideResult{}, fmt.Errorf("thread: đếm lại trả lời: %w", err)
		}
		if _, err := s.deselectBest(ctx, q, courseID, p.ThreadID, p.ID, &a.UserID, a.TraceID); err != nil {
			return decideResult{}, err
		}
	}
	if err := s.syncPostKnowledge(ctx, tx, courseID, p.ID, &a.UserID); err != nil { // VERIFY / CORRECT → nạp (embedding NULL), REJECT → gỡ: đúng câu này, cùng giao dịch
		return decideResult{}, err
	}
	if _, err := outbox.Write(ctx, tx, TopicPostDecided, map[string]any{"post_id": p.ID, "thread_id": p.ThreadID, "course_id": courseID, "decision": d}); err != nil {
		return decideResult{}, fmt.Errorf("thread: outbox: %w", err)
	}
	res := decideResult{changed: true}
	// Người được báo: chủ câu hỏi với câu AI đầu, người đã tag `@AI` với câu AI trong nhánh (US-TH-06 AC9). Loại thì không báo ai.
	to := th.AuthorID
	if p.ReplyToID != nil {
		if p.ReplyToAuthorID == nil {
			return res, nil
		}
		to = *p.ReplyToAuthorID
	}
	if target != store.PostVerificationREJECTED && to != a.UserID {
		title := "Giảng viên đã xác nhận câu trả lời cho câu hỏi của bạn"
		if target == store.PostVerificationCORRECTED {
			title = "Giảng viên đã sửa câu trả lời cho câu hỏi của bạn"
		}
		focus := uuid.Nil // câu AI trong nhánh: mở thẳng tới câu đó
		if p.ReplyToID != nil {
			focus = p.ID
		}
		if nr, ok := s.notifyPost(ctx, q, to, courseID, p.ThreadID, focus, "THREAD_VERIFIED", title, fmt.Sprintf("decided:%s:%s:%d", p.ID, target, row.Version)); ok {
			res.pending = append(res.pending, nr)
		}
		if p.ReplyToID == nil { // thư chỉ cho chủ câu hỏi khi duyệt câu AI đầu (FR-10)
			if err := enqueueMail(ctx, tx, to, p.ThreadID, &p.ID, string(target)); err != nil {
				return decideResult{}, err
			}
		}
	}
	return res, nil
}
