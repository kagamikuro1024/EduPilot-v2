package ingest_test

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/store"
)

// S25: IngestPartialChunks chỉ trả đoạn của ĐÚNG tài liệu chưa READY thuộc ĐÚNG lớp, và không bao giờ trả đoạn của tài liệu tri thức.
func TestIngestPartialChunksScopedAndExcludesKnowledge(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	q := store.New(f.pool)
	other := f.newCourse(t)
	doc, _ := f.upload(t, docSpec{visible: true, useRAG: true})
	sibling, _ := f.upload(t, docSpec{visible: true, useRAG: true})
	for _, d := range []uuid.UUID{doc, sibling} {
		for ord := range 2 {
			_, err := f.pool.Exec(t.Context(), `insert into content_chunks (document_id, course_ids, ord, text) values ($1, array[$2::uuid], $3, 'đoạn')`, d, f.course, ord)
			require.NoError(t, err)
		}
	}
	partial := func(d, course uuid.UUID) int {
		rows, err := q.IngestPartialChunks(t.Context(), store.IngestPartialChunksParams{DocumentID: d, CourseID: course})
		require.NoError(t, err)
		return len(rows)
	}

	require.Equal(t, 2, partial(doc, f.course), "đúng tài liệu, đúng lớp: chỉ đoạn của tài liệu đó")
	require.Zero(t, partial(doc, other), "sai lớp không trả đoạn")
	require.Zero(t, partial(uuid.New(), f.course), "tài liệu khác không trả đoạn")

	_, err := f.pool.Exec(t.Context(), `update documents set category = 'THREAD_KNOWLEDGE' where id = $1`, doc)
	require.NoError(t, err)
	require.Zero(t, partial(doc, f.course), "tài liệu tri thức không trả đoạn")
	require.Equal(t, 2, partial(sibling, f.course), "tài liệu thường vẫn trả đoạn")

	_, err = f.pool.Exec(t.Context(), `update documents set category = null, status = 'READY' where id = $1`, doc)
	require.NoError(t, err)
	require.Zero(t, partial(doc, f.course), "tài liệu READY không phải đoạn dở")
}
