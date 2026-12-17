package document_test

import (
	"strings"
	"testing"
	"time"

	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/document"
	"github.com/edupilot/backend-go/internal/jobs"
)

// TestDailyCapDeferDocumentFlag — US-TH-09 AC4 (§3.7): tài liệu đang chờ mà việc nạp nằm trong `ep:defer:ingest` có `deferred: true` (API chỉ dành cho Staff);
// tài liệu chờ thường, đang xử lý hay READY thì không có cờ. Cần Postgres + Redis thật.
func TestDailyCapDeferDocumentFlag(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	deferred := f.doc(t, f.course, "Hoãn", "LECTURE", true, true, 1)
	waiting := f.doc(t, f.course, "Chờ", "LECTURE", true, true, 1)
	processing := f.doc(t, f.course, "Xử lý", "LECTURE", true, true, 1)
	ready := f.doc(t, f.course, "Xong", "LECTURE", true, true, 1)
	for id, st := range map[any]string{deferred: "QUEUED", waiting: "QUEUED", processing: "PROCESSING"} {
		_, err := f.pool.Exec(t.Context(), `update documents set status = $2::document_status where id = $1`, id, st)
		require.NoError(t, err)
	}
	set := jobs.DeferSet{Redis: f.rdb, Key: jobs.DeferKeyIngest, Stream: "ep:ingest", MaxLen: 10}
	msg := goredis.XMessage{ID: "1-0", Values: map[string]any{"job_id": "j", "id": deferred.String(), "kind": "document.ingest"}}
	require.NoError(t, set.Add(t.Context(), msg, time.Now().Add(time.Hour), time.Now()))
	t.Cleanup(func() {
		ms, _ := f.rdb.ZRange(t.Context(), jobs.DeferKeyIngest, 0, -1).Result()
		for _, m := range ms {
			if strings.Contains(m, deferred.String()) {
				f.rdb.ZRem(t.Context(), jobs.DeferKeyIngest, m)
			}
		}
	})

	flags := map[string]bool{}
	for _, r := range f.list(t, document.ListFilter{}) {
		flags[r.Title] = r.Deferred
	}
	require.Equal(t, map[string]bool{"Hoãn": true, "Chờ": false, "Xử lý": false, "Xong": false}, flags)
	require.True(t, f.get(t, f.course, deferred).Deferred)
	require.False(t, f.get(t, f.course, waiting).Deferred)
	require.False(t, f.get(t, f.course, ready).Deferred)
}
