package thread

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/edupilot/backend-go/internal/forumbody"
	"github.com/edupilot/backend-go/internal/knowledge"
	"github.com/edupilot/backend-go/internal/store"
)

// Kho tri thức theo TỪNG câu AI (US-TH-06, SRS FEAT-thread-discussion 5.9). Mỗi hàm chạy trong giao dịch của người gọi (DB thuần, embedding NULL + outbox `knowledge.sync`)
// và chỉ đụng các câu AI nêu tên; không nạp lại cả lớp (TLR-23).

// knowledgeSrc là một câu AI cùng văn bản câu hỏi đi kèm, đọc thô từ DB (chưa trung tính hoá).
type knowledgeSrc struct {
	PostID          uuid.UUID
	State           string
	Answer          string
	Unavailable     bool // bài, hoặc câu hỏi, đang ẩn hoặc đã xoá
	Title, Question string
	QuestionEscaped *bool
	ReplyTo         *uuid.UUID // rỗng = câu AI đầu
	TaggedBody      *string    // bài đã tag `@AI` của câu AI trong nhánh; rỗng khi bài đó không còn hiện với cả lớp
	TaggedEscaped   *bool
}

// knowledgeEntry trả phần «Câu hỏi» của mục tri thức và có nên nạp hay không. Chỉ câu AI đang được xác nhận (VERIFIED, CORRECTED) và đang hiện mới nạp.
// Câu AI đầu: tiêu đề + câu hỏi gốc. Câu AI trong nhánh: tiêu đề + bài đã tag, KHÔNG ghép câu hỏi gốc; bài đã tag mất thì chỉ còn tiêu đề (S10). Chữ ở dạng trung tính (5.7).
func knowledgeEntry(k knowledgeSrc) (question string, keep bool) {
	keep = !k.Unavailable && (k.State == string(store.PostVerificationVERIFIED) || k.State == string(store.PostVerificationCORRECTED))
	switch {
	case k.ReplyTo == nil:
		return k.Title + "\n" + forumbody.Neutral(k.Question, k.QuestionEscaped), keep
	case k.TaggedBody != nil:
		return k.Title + "\n" + forumbody.Neutral(*k.TaggedBody, k.TaggedEscaped), keep
	default:
		return k.Title, keep
	}
}

// syncPostsKnowledge đưa tri thức của đúng các câu AI `ids` về trạng thái hiện tại: đủ điều kiện thì nạp, không thì gỡ.
func (s *Service) syncPostsKnowledge(ctx context.Context, tx pgx.Tx, courseID uuid.UUID, ids []uuid.UUID, by *uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	strs := make([]string, len(ids))
	for i, id := range ids {
		strs[i] = id.String()
	}
	rows, err := store.New(tx).KnowledgePostSources(ctx, store.KnowledgePostSourcesParams{CourseID: courseID, Ids: strs})
	if err != nil {
		return fmt.Errorf("thread: nguồn tri thức: %w", err)
	}
	for _, r := range rows {
		question, keep := knowledgeEntry(knowledgeSrc{PostID: r.PostID, State: r.State, Answer: r.Answer, Unavailable: r.Unavailable, Title: r.Title, Question: r.Question,
			QuestionEscaped: r.QuestionEscaped, ReplyTo: r.ReplyToID, TaggedBody: r.TaggedBody, TaggedEscaped: r.TaggedEscaped})
		if keep {
			_, err = knowledge.Upsert(ctx, tx, knowledge.Source{CourseID: courseID, Type: knowledge.SourcePost, ID: r.PostID, By: by}, question, r.Answer)
		} else {
			_, err = knowledge.Remove(ctx, tx, courseID, knowledge.SourcePost, r.PostID)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// syncPostKnowledge: một câu AI (xác nhận, sửa, loại, ẩn, bỏ ẩn, xoá chính câu đó). Bài không phải câu AI thì không có gì để đồng bộ.
func (s *Service) syncPostKnowledge(ctx context.Context, tx pgx.Tx, courseID, postID uuid.UUID, by *uuid.UUID) error {
	return s.syncPostsKnowledge(ctx, tx, courseID, []uuid.UUID{postID}, by)
}

// syncRepliedKnowledge: bài `postID` bị ẩn, tự ẩn, bỏ ẩn, xoá hoặc sửa thì chỉ đồng bộ các câu AI trả lời đúng bài đó (tra ngược `reply_to_id`, S10).
func (s *Service) syncRepliedKnowledge(ctx context.Context, tx pgx.Tx, courseID, postID uuid.UUID, by *uuid.UUID) error {
	ids, err := store.New(tx).KnowledgeAIPostsRepliedTo(ctx, store.KnowledgeAIPostsRepliedToParams{CourseID: courseID, ReplyToID: &postID})
	if err != nil {
		return fmt.Errorf("thread: tra câu AI theo bài: %w", err)
	}
	return s.syncPostsKnowledge(ctx, tx, courseID, ids, by)
}

// syncThreadKnowledge: câu hỏi bị ẩn, tự ẩn, bỏ ẩn hoặc xoá thì duyệt mọi câu AI của câu hỏi đó, không đụng câu hỏi khác.
func (s *Service) syncThreadKnowledge(ctx context.Context, tx pgx.Tx, courseID, threadID uuid.UUID, by *uuid.UUID) error {
	ids, err := store.New(tx).KnowledgeThreadAIPosts(ctx, store.KnowledgeThreadAIPostsParams{CourseID: courseID, ThreadID: threadID})
	if err != nil {
		return fmt.Errorf("thread: các câu AI của câu hỏi: %w", err)
	}
	return s.syncPostsKnowledge(ctx, tx, courseID, ids, by)
}
