package ingest_test

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
)

// Hoãn nạp tài liệu khi hệ thống hết lượt AI trong ngày (US-TH-09 AC4/AC9/AC10, SRS đợt 0 §3.6, S04): Postgres + Redis thật, bỏ qua với -short.

// capEmbed cho `okBatches` lô nhúng đầu thành công rồi trả hết lượt (như gateway khi trần đầy); đếm số chuỗi đã gửi.
type capEmbed struct {
	*embedStub
	okBatches atomic.Int32
	sent      atomic.Int32 // lô đã gửi thành công
	inputs    atomic.Int32 // chuỗi đã gửi thành công
	reset     time.Time
}

func (c *capEmbed) Embed(ctx context.Context, r llm.EmbedRequest) ([][]float32, error) {
	if c.sent.Load() >= c.okBatches.Load() {
		return nil, fmt.Errorf("gateway: %w", &llm.DailyCapError{ResetAt: c.reset})
	}
	c.sent.Add(1)
	c.inputs.Add(int32(len(r.Inputs)))
	return c.embedStub.Embed(ctx, r)
}

// bigDoc: > 2 lô nhúng (llm.EmbedBatch = 100 đoạn).
func bigDoc() string {
	var b strings.Builder
	for i := range 230 {
		fmt.Fprintf(&b, "## Điều %d\n\n%s\n\n", i, strings.Repeat(fmt.Sprintf("Quy định số %d về học vụ. ", i), 30))
	}
	return b.String()
}

func (f *fx) withCap(ok int32) *capEmbed {
	c := &capEmbed{embedStub: f.emb, reset: time.Now().Add(4 * time.Hour)}
	c.okBatches.Store(ok)
	f.proc.LLM = c
	return c
}

func requireDeferred(t *testing.T, err error) *jobs.CapDeferral {
	t.Helper()
	var cd *jobs.CapDeferral
	require.ErrorAs(t, err, &cd)
	return cd
}

// T0C-04: hết lượt giữa hai lô nhúng: giữ phần đã trích và phần đã nhúng, tài liệu về QUEUED (không FAILED); sau hạn chỉ nhúng phần còn thiếu,
// không trích lại, không nhân đôi đoạn.
func TestDailyCapDeferIngestKeepsExtractedPartAndEmbedsOnlyMissing(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	f.dl.pass1 = bigDoc()
	c := f.withCap(1)
	doc, job := f.upload(t, docSpec{visible: true, useRAG: true})

	_, err := f.proc.Ingest(t.Context(), job, doc)
	cd := requireDeferred(t, err)
	require.True(t, cd.Until.After(c.reset.Add(-time.Second)), "chạy lại từ 00:00")
	require.True(t, cd.Until.Before(c.reset.Add(jobs.DeferSpread)), "rải trong 30 phút đầu")

	st, msg, _ := f.status(t, doc)
	require.Equal(t, "QUEUED", st, "không READY, không FAILED")
	require.Nil(t, msg)
	n, emb := f.chunkCount(t, doc)
	require.Greater(t, n, llm.EmbedBatch, "giữ toàn bộ phần đã trích")
	require.Equal(t, llm.EmbedBatch, emb, "giữ phần đã nhúng")
	js, _, _ := f.jobState(t, job)
	require.NotEqual(t, "FAILED", js)
	require.Len(t, f.dl.submits, 1)

	// Hôm sau: hết trần.
	c.okBatches.Store(1000)
	before := c.inputs.Load()
	_, err = f.proc.Ingest(t.Context(), job, doc)
	require.NoError(t, err)
	st, _, _ = f.status(t, doc)
	require.Equal(t, "READY", st)
	n2, emb2 := f.chunkCount(t, doc)
	require.Equal(t, n, n2, "không nhân đôi đoạn")
	require.Equal(t, n, emb2)
	require.EqualValues(t, n-llm.EmbedBatch, c.inputs.Load()-before, "chỉ nhúng phần còn thiếu")
	require.Len(t, f.dl.submits, 1, "không trích lại")
	var maxOrd int
	require.NoError(t, f.pool.QueryRow(t.Context(), `select max(ord) from content_chunks where document_id=$1`, doc).Scan(&maxOrd))
	require.Equal(t, n-1, maxOrd, "ord liên tục")
	require.Equal(t, 1, f.count(t, `select count(*) from outbox where topic='document.changed' and payload->>'document_id'=$1`, doc.String()), "một lần báo document.changed")
	js, _, _ = f.jobState(t, job)
	require.Equal(t, "SUCCEEDED", js)
}

// T0C-05: quá 3 ngày từ mốc hoãn đầu thì xử lý như lỗi thường (FAILED EMBED_FAILED, job đóng), không hoãn vô hạn.
func TestDailyCapDeferIngestThirdDayBecomesFailure(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	f.withCap(0)
	doc, job := f.upload(t, docSpec{visible: true, useRAG: true})

	old := jobs.WithDeferSince(t.Context(), time.Now().Add(-jobs.DeferMaxAge-time.Hour))
	_, err := f.proc.Ingest(old, job, doc)
	require.NoError(t, err)
	st, msg, _ := f.status(t, doc)
	require.Equal(t, "FAILED", st)
	require.NotNil(t, msg)
	js, _, e := f.jobState(t, job)
	require.Equal(t, "FAILED", js)
	require.Contains(t, e, ingest.CodeEmbedFailed)
}

// Tài liệu không dùng cho RAG không nhúng nên không bao giờ chạm trần.
func TestDailyCapDeferIngestNoRagNeverCapped(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	f.withCap(0)
	doc, job := f.upload(t, docSpec{visible: true, useRAG: false})
	f.run(t, doc, job)
	st, _, _ := f.status(t, doc)
	require.Equal(t, "READY", st)
}

// T0C-03: consumer `ep:ingest` đưa việc vào tập `ep:defer:ingest` TRƯỚC khi XACK; tin không còn ở PEL; Release chỉ đưa về hàng khi tới hạn, mốc hoãn đầu đi theo.
func TestDailyCapDeferIngestQueueZAddThenAck(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	f.dl.pass1 = bigDoc()
	f.withCap(0)
	ingest.RegisterKinds(f.runner, f.rdb)
	doc, job := f.upload(t, docSpec{visible: true, useRAG: true})
	payload := fmt.Sprintf(`{"job_id":%q,"kind":%q,"payload":{"document_id":%q}}`, job, ingest.KindIngest, doc)
	require.NoError(t, f.runner.HandleMessage(t.Context(), outboxMsg([]byte(payload))))

	set := jobs.DeferSet{Redis: f.rdb, Key: "ep:test:defer:ingest:" + uuid.NewString(), Stream: ingest.StreamName, MaxLen: 10000}
	group := "g-" + uuid.NewString()[:6]
	q := &ingest.Queue{P: f.proc, Redis: f.rdb, Consumer: "t-" + uuid.NewString()[:6], Group: group, Defer: &set, Log: slog.New(slog.NewJSONHandler(io.Discard, nil))}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go func() { _ = q.Run(ctx) }()

	require.Eventually(t, func() bool {
		p, err := set.Pending(t.Context(), "id")
		_, ok := p[doc.String()]
		return err == nil && ok
	}, 20*time.Second, 50*time.Millisecond, "việc vào tập hoãn")
	require.Eventually(t, func() bool {
		pend, err := f.rdb.XPending(t.Context(), ingest.StreamName, group).Result()
		return err == nil && pend.Count == 0
	}, 10*time.Second, 50*time.Millisecond, "đã XACK sau ZADD")
	st, _, _ := f.status(t, doc)
	require.Equal(t, "QUEUED", st)
	js, _, _ := f.jobState(t, job)
	require.NotEqual(t, "FAILED", js)
}

func (f *fx) count(t *testing.T, sql string, args ...any) (n int) {
	t.Helper()
	require.NoError(t, f.pool.QueryRow(t.Context(), sql, args...).Scan(&n))
	return n
}
