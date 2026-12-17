package document_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/document"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/knowledge"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/outbox"
	"github.com/edupilot/backend-go/internal/store"
)

// knowledgeDoc ghi một mục tri thức (đã nhúng) vào lớp và trả id tài liệu ảo.
func (f *fx) knowledgeDoc(t *testing.T, course uuid.UUID) uuid.UUID {
	t.Helper()
	tx, err := f.pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(t.Context()) }()
	chunk, err := knowledge.Upsert(t.Context(), tx, knowledge.Source{CourseID: course, Type: knowledge.SourceTicket, ID: uuid.New()}, "Hạn nộp bài 3?", "Thứ Sáu.")
	require.NoError(t, err)
	require.NoError(t, tx.Commit(t.Context()))
	_, err = f.pool.Exec(t.Context(), `update content_chunks set embedding = $2::vector where id = $1`, chunk, vecLit(7))
	require.NoError(t, err)
	var doc uuid.UUID
	require.NoError(t, f.pool.QueryRow(t.Context(), `select document_id from content_chunks where id = $1`, chunk).Scan(&doc))
	return doc
}

// TestKnowledgeDocHiddenFromLibraryAndDocuments — AC11: tài liệu ảo của kho tri thức không lọt vào danh sách / chi tiết / thống kê của giảng viên.
func TestKnowledgeDocHiddenFromLibraryAndDocuments(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	real := f.doc(t, f.course, "Bài giảng", "LECTURE", true, true, 2)
	kd := f.knowledgeDoc(t, f.course)

	items := f.list(t, document.ListFilter{})
	require.Len(t, items, 1)
	require.Equal(t, real, items[0].ID)
	_, err := f.svc.Get(t.Context(), f.course, kd)
	require.Equal(t, "NOT_FOUND", code(t, err))
	s, err := f.svc.Stats(t.Context(), f.course)
	require.NoError(t, err)
	require.EqualValues(t, 1, s.Total)
	require.Equal(t, map[string]int64{"LECTURE": 1}, s.ByType)
	require.Equal(t, map[string]int64{"READY": 1}, s.ByStatus)
	_, err = f.patch(t, kd, document.PatchIn{Title: ptr("Đổi tên"), Version: 1})
	require.Equal(t, "NOT_FOUND", code(t, err), "không sửa được tài liệu ảo")
	require.Equal(t, "NOT_FOUND", code(t, f.svc.Delete(t.Context(), f.teacher, f.course, kd, "")), "không xoá được tài liệu ảo")
}

// TestDocumentRejectsReservedCategory — AC11: giáo viên không tạo / sửa tài liệu có category `THREAD_KNOWLEDGE` (422).
func TestDocumentRejectsReservedCategory(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	id := f.doc(t, f.course, "Bài giảng", "LECTURE", true, true, 1)
	reserved := func(err error) {
		t.Helper()
		st, c := apiCode(t, err)
		require.Equal(t, 422, st)
		require.Equal(t, "VALIDATION_FAILED", c)
		var ae *apierr.Error
		require.ErrorAs(t, err, &ae)
		require.Contains(t, fmt.Sprint(ae.Details), "reserved", "lỗi đúng trường category chứ không phải lỗi khác")
	}
	_, err := f.patch(t, id, document.PatchIn{Category: ptr(knowledge.Category), Version: 1})
	reserved(err)
	_, err = f.svc.Complete(t.Context(), f.teacher, f.course, document.CompleteIn{UploadID: uuid.New(), Title: "x", Type: "LECTURE", Category: ptr(knowledge.Category)})
	reserved(err)
	require.Zero(t, f.count(t, `select count(*) from documents where category = 'THREAD_KNOWLEDGE'`))
}

// TestDailyCapDeferKnowledgeSync — US-TH-09 AC4/AC9: `knowledge.sync` gặp hết lượt AI thì dòng outbox được dời sang ngày mai (không tăng lần thử,
// không dispatched, không dead-letter) và đoạn vẫn chưa có vectơ; hôm nay không có lần gọi nào nữa.
func TestDailyCapDeferKnowledgeSync(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	tx, err := f.pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(t.Context()) }()
	chunk, err := knowledge.Upsert(t.Context(), tx, knowledge.Source{CourseID: f.course, Type: knowledge.SourceTicket, ID: uuid.New()}, "Hạn nộp bài 3?", "Thứ Sáu.")
	require.NoError(t, err)
	require.NoError(t, tx.Commit(t.Context()))
	var id uuid.UUID
	var payload []byte
	require.NoError(t, f.pool.QueryRow(t.Context(), `select id, payload from outbox where topic = 'knowledge.sync' and payload->>'chunk_id' = $1`, chunk.String()).Scan(&id, &payload))
	_, err = f.pool.Exec(t.Context(), `update outbox set enqueued_at = now() where id = $1`, id)
	require.NoError(t, err)

	reset := time.Now().Add(5 * time.Hour)
	calls := 0
	s := &knowledge.Syncer{Pool: f.pool, Embed: func(context.Context, string) ([]float32, error) {
		calls++
		return nil, fmt.Errorf("agent: nhúng: %w", &llm.DailyCapError{ResetAt: reset})
	}}
	err = s.Handle(t.Context(), outbox.Message{ID: id, Topic: knowledge.TopicSync, Payload: payload})
	require.ErrorIs(t, err, outbox.ErrRescheduled)
	require.Equal(t, 1, calls)

	row, err := store.New(f.pool).GetOutbox(t.Context(), id)
	require.NoError(t, err)
	require.Nil(t, row.EnqueuedAt, "bỏ dấu đã đưa vào hàng")
	require.Nil(t, row.DispatchedAt)
	require.Nil(t, row.DeadAt)
	require.EqualValues(t, 0, row.Attempts)
	require.False(t, row.NextAttemptAt.Before(reset))
	require.False(t, outbox.CapSince(row.LastError).IsZero(), "mốc hoãn đầu được ghi")
	var embedded bool
	require.NoError(t, f.pool.QueryRow(t.Context(), `select embedding is not null from content_chunks where id = $1`, chunk).Scan(&embedded))
	require.False(t, embedded)
}
