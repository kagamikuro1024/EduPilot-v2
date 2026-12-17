package document_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
)

// TestEditChunkDailyCap (US-TH-09 AC3, SRS-DOT-0 §3.2/§3.5): sửa đoạn tài liệu là nút của nhóm giảng viên/trợ giảng/quản trị; nhúng bị trần chặn →
// 429 AI_DAILY_LIMIT tại chỗ (không phải 503), giữ nguyên chữ + vectơ cũ, không audit, không outbox, không tăng version.
func TestEditChunkDailyCap(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	id := f.doc(t, f.course, "Bài", "LECTURE", true, true, 1)
	var group llm.CallGroup
	f.svc.Embed = func(ctx context.Context, _ string) ([]float32, error) {
		group = llm.CallGroupFrom(ctx)
		return nil, &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)}
	}
	chunk := f.chunkOf(t, id, 0)
	_, err := f.svc.EditChunk(t.Context(), f.teacher, f.course, id, chunk, "", "mới")
	st, code := apiCode(t, err)
	require.Equal(t, 429, st)
	require.Equal(t, "AI_DAILY_LIMIT", code)
	require.Equal(t, llm.GroupStaff, group)
	require.Equal(t, 1, f.count(t, `select count(*) from content_chunks where id=$1 and text like 'Đoạn 0%' and embedding <=> $2::vector < 0.01`, chunk, vecLit(0)))
	require.Zero(t, f.count(t, `select count(*) from audit_log where entity='document_chunk'`))
	require.Zero(t, f.count(t, `select count(*) from outbox where topic='document.changed'`))
	require.Equal(t, int32(1), f.get(t, f.course, id).Version)
}
