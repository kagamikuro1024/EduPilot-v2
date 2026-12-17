package thread

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/notify"
	"github.com/edupilot/backend-go/internal/store"
)

// Câu hay nhất (US-TH-03, SRS FEAT-thread-discussion 3.4, 5.4, 6.5). Mọi đường khoá câu hỏi trước, rồi bài (5.15).

// BestIn là thân `PUT …/best-answer`: `Version` của câu hỏi, `PostVersion` của bài mà Staff ĐANG nhìn thấy (không chọn nhầm nội dung vừa bị tác giả sửa).
type BestIn struct {
	PostID      uuid.UUID `json:"post_id"`
	PostVersion int32     `json:"post_version"`
	Version     int32     `json:"version"`
}

// BestOut là kết quả chọn: người gọi dựng `best_answer` (ThreadPost + root_id) bằng phép chiếu đọc của Staff.
type BestOut struct {
	PostID  uuid.UUID
	RootID  *uuid.UUID // đầu nhánh của bài; bài cấp đầu là gốc của chính nó
	Version int32      // version câu hỏi sau khi chọn
	Changed bool       // false: chọn lại đúng câu đang chọn, không đổi gì
}

// ChooseBest trả đúng bài vừa chọn bằng phép chiếu Staff, không phụ thuộc trang đang mở.
func (s *Service) ChooseBest(ctx context.Context, a Actor, course, tid uuid.UUID, in BestIn) (PostOut, int32, error) {
	result, err := s.SelectBest(ctx, a, course, tid, in)
	if err != nil {
		return PostOut{}, 0, err
	}
	post, err := s.postView(ctx, store.New(s.Pool), course, result.PostID, a)
	if err != nil {
		return PostOut{}, 0, err
	}
	post.RootID = result.RootID
	post.IsBest = true
	return post, result.Version, nil
}

type bestThread struct {
	Version    int32
	BestPostID *uuid.UUID
}

type bestPost struct {
	ID              uuid.UUID
	Kind            store.PostKind
	State           store.PostVerification
	Version         int32
	Hidden, Deleted bool
}

type bestAction int

const (
	bestNoop bestAction = iota
	bestSelect
	bestVerifyThenSelect // câu AI đang chờ: xác nhận qua lõi của Decide trong cùng giao dịch (AC6)
)

// planBest quyết định chọn bài: chọn lại câu đang chọn thì không đổi và không cần khớp version; version cũ (câu hỏi hoặc bài) → 409 VERSION_CONFLICT trước khi xét trạng thái;
// bài xoá, ẩn hoặc câu AI đã loại → 409 POST_STATE_CONFLICT.
func planBest(t bestThread, p bestPost, in BestIn) (bestAction, *apierr.Error) {
	if t.BestPostID != nil && *t.BestPostID == p.ID {
		return bestNoop, nil
	}
	if in.Version != t.Version || in.PostVersion != p.Version {
		return 0, apierr.New(http.StatusConflict, apierr.VersionConflict).WithDetails(map[string]any{"current_version": t.Version, "best_post_id": t.BestPostID})
	}
	if p.Deleted || p.Hidden || (p.Kind == store.PostKindAI && p.State == store.PostVerificationREJECTED) {
		return 0, apierr.New(http.StatusConflict, apierr.PostStateConflict)
	}
	if p.Kind == store.PostKindAI && p.State == store.PostVerificationPENDING {
		return bestVerifyThenSelect, nil
	}
	return bestSelect, nil
}

// SelectBest chọn hoặc đổi câu hay nhất (Staff). Chọn câu AI đang chờ thì xác nhận và chọn trong MỘT giao dịch: một trong hai lỗi thì cả hai lùi.
func (s *Service) SelectBest(ctx context.Context, a Actor, courseID, threadID uuid.UUID, in BestIn) (BestOut, error) {
	if !a.Staff() {
		return BestOut{}, forbidden()
	}
	if err := s.writable(ctx, courseID); err != nil {
		return BestOut{}, err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return BestOut{}, fmt.Errorf("thread: mở giao dịch: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := store.New(tx)
	th, p, err := s.lockThreadAndPost(ctx, q, courseID, threadID, in.PostID)
	if err != nil {
		return BestOut{}, err
	}
	if th.DeletedAt != nil {
		return BestOut{}, notFound()
	}
	act, aerr := planBest(bestThread{Version: th.Version, BestPostID: th.BestPostID}, bestPost{ID: p.ID, Kind: p.Kind, State: p.VerificationState, Version: p.Version, Hidden: p.HiddenAt != nil, Deleted: p.DeletedAt != nil}, in)
	if aerr != nil {
		return BestOut{}, aerr
	}
	root := p.ID
	if p.ParentID != nil {
		root = *p.ParentID
	}
	if act == bestNoop {
		return BestOut{PostID: p.ID, RootID: &root, Version: th.Version}, nil
	}
	var pending []notify.Row
	if act == bestVerifyThenSelect {
		res, err := s.decideTx(ctx, tx, q, a, courseID, th, p, Verify, "", 0)
		if err != nil {
			return BestOut{}, err
		}
		pending = res.pending
	}
	v, err := q.BestSet(ctx, store.BestSetParams{CourseID: courseID, ID: threadID, PostID: &p.ID, By: &a.UserID})
	if err != nil {
		return BestOut{}, fmt.Errorf("thread: ghi câu hay nhất: %w", err)
	}
	if err := s.audit(ctx, q, courseID, &a.UserID, a.TraceID, "forum_thread", threadID, "thread.best.select", map[string]any{"best_post_id": th.BestPostID}, map[string]any{"best_post_id": p.ID, "version": v}); err != nil {
		return BestOut{}, err
	}
	// Báo tác giả (AC5): khoá khử trùng `best:{post}` nên chọn, bỏ, chọn lại không báo lần hai; Staff chọn bài của mình và câu AI không báo ai.
	if p.Kind == store.PostKindHUMAN && p.AuthorID != nil && *p.AuthorID != a.UserID {
		if nr, ok := s.notifyPost(ctx, q, *p.AuthorID, courseID, threadID, p.ID, "THREAD_BEST", "Câu trả lời của bạn được chọn là hay nhất", "best:"+p.ID.String()); ok {
			pending = append(pending, nr)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return BestOut{}, fmt.Errorf("thread: commit: %w", err)
	}
	s.Notify.Announce(ctx, pending...)
	return BestOut{PostID: p.ID, RootID: &root, Version: v, Changed: true}, nil
}

// ClearBest bỏ chọn (Staff). Không có câu nào được chọn thì xong, không cần khớp version; còn câu được chọn mà `version` cũ → 409 VERSION_CONFLICT.
// Bỏ chọn không bỏ xác nhận của câu AI (AC7).
func (s *Service) ClearBest(ctx context.Context, a Actor, courseID, threadID uuid.UUID, version int32) error {
	if !a.Staff() {
		return forbidden()
	}
	if err := s.writable(ctx, courseID); err != nil {
		return err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("thread: mở giao dịch: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := store.New(tx)
	th, err := q.BestThreadLock(ctx, store.BestThreadLockParams{CourseID: courseID, ID: threadID})
	if errors.Is(err, pgx.ErrNoRows) {
		return notFound()
	}
	if err != nil {
		return fmt.Errorf("thread: khoá câu hỏi: %w", err)
	}
	if th.DeletedAt != nil {
		return notFound()
	}
	if th.BestPostID == nil {
		return nil
	}
	if th.Version != version {
		return apierr.New(http.StatusConflict, apierr.VersionConflict).WithDetails(map[string]any{"current_version": th.Version, "best_post_id": th.BestPostID})
	}
	v, err := q.BestClear(ctx, store.BestClearParams{CourseID: courseID, ID: threadID})
	if err != nil {
		return fmt.Errorf("thread: bỏ câu hay nhất: %w", err)
	}
	if err := s.audit(ctx, q, courseID, &a.UserID, a.TraceID, "forum_thread", threadID, "thread.best.clear", map[string]any{"best_post_id": th.BestPostID}, map[string]any{"version": v}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// deselectBest tự bỏ chọn khi bài `postID` đang được chọn không còn hiện (xoá, ẩn, tự ẩn, loại; AC9): CÙNG giao dịch với lệnh làm bài biến mất, gọi dưới khoá câu hỏi rồi bài.
// Không phải câu đang chọn thì không đổi gì (cleared=false). Bỏ ẩn không tự chọn lại. `by` rỗng = hệ thống (tự ẩn).
func (s *Service) deselectBest(ctx context.Context, q *store.Queries, courseID, threadID, postID uuid.UUID, by *uuid.UUID, trace string) (bool, error) {
	v, err := q.BestClear(ctx, store.BestClearParams{CourseID: courseID, ID: threadID, PostID: &postID})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("thread: tự bỏ chọn: %w", err)
	}
	if err := s.audit(ctx, q, courseID, by, trace, "forum_thread", threadID, "thread.best.auto_clear", map[string]any{"best_post_id": postID}, map[string]any{"version": v}); err != nil {
		return false, err
	}
	return true, nil
}
