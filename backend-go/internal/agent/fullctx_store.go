package agent

import (
	"context"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/store"
)

// fullPage: số dòng mỗi lần đọc (tài liệu / đoạn).
const fullPage = 200

// NewStoreFullContext dựng FullContext trên Postgres bằng truy vấn có sẵn (LibList, DocChunks): không thêm SQL.
// Chỉ tài liệu READY, sinh viên thấy, không phải đáp án, dùng cho AI (can_ask_ai); chỉ đoạn audience ALL đã nhúng — cùng tập mà SearchStudent tìm được.
func NewStoreFullContext(db store.DBTX, version func(context.Context, uuid.UUID) (int64, error), cache RedisKV, maxChars int) *FullContext {
	q := store.New(db)
	return &FullContext{
		Version:  version,
		Cache:    cache,
		MaxChars: maxChars,
		Docs: func(ctx context.Context, course uuid.UUID) ([]FullDoc, error) {
			var out []FullDoc
			p := store.LibListParams{CourseID: course, PageLimit: fullPage}
			for {
				rows, err := q.LibList(ctx, p)
				if err != nil {
					return nil, err
				}
				for _, r := range rows {
					if r.CanAskAi {
						out = append(out, FullDoc{ID: r.ID, Title: r.Title})
					}
				}
				if len(rows) < fullPage {
					return out, nil
				}
				last := rows[len(rows)-1]
				at, id := last.UpdatedAt, last.ID
				p.CursorAt, p.CursorID = &at, &id
			}
		},
		Chunks: func(ctx context.Context, course uuid.UUID, d FullDoc, yield func(rag.Hit) bool) error {
			after := int32(-1)
			for {
				rows, err := q.DocChunks(ctx, store.DocChunksParams{DocID: d.ID, CourseID: course, AfterOrd: after, PageLimit: fullPage})
				if err != nil {
					return err
				}
				for _, r := range rows {
					after = r.Ord
					if r.Audience != store.ChunkAudienceALL || !r.Embedded {
						continue
					}
					h := rag.Hit{ChunkID: r.ID, DocumentID: d.ID, Ord: r.Ord, Title: d.Title, Heading: r.Heading, Text: r.Text}
					if r.PageNo != nil {
						p := int(*r.PageNo)
						h.PageNo = &p
					}
					if !yield(h) {
						return nil
					}
				}
				if len(rows) < fullPage {
					return nil
				}
			}
		},
	}
}
