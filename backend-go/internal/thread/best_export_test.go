package thread

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/edupilot/backend-go/internal/store"
)

// Cầu nối cho test ngoài gói tới các hàm nội bộ mà moderation.go, edit.go gọi (best*.go).

func (s *Service) DeselectBestForTest(ctx context.Context, tx pgx.Tx, courseID, threadID, postID uuid.UUID, by *uuid.UUID) (bool, error) {
	return s.deselectBest(ctx, store.New(tx), courseID, threadID, postID, by, "")
}

func (s *Service) SyncPostForTest(ctx context.Context, tx pgx.Tx, courseID, postID uuid.UUID, by *uuid.UUID) error {
	return s.syncPostKnowledge(ctx, tx, courseID, postID, by)
}

func (s *Service) SyncRepliedForTest(ctx context.Context, tx pgx.Tx, courseID, postID uuid.UUID, by *uuid.UUID) error {
	return s.syncRepliedKnowledge(ctx, tx, courseID, postID, by)
}

func (s *Service) SyncThreadForTest(ctx context.Context, tx pgx.Tx, courseID, threadID uuid.UUID, by *uuid.UUID) error {
	return s.syncThreadKnowledge(ctx, tx, courseID, threadID, by)
}
