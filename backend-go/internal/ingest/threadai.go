package ingest

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/edupilot/backend-go/internal/jobs"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
)

// Hàng riêng của việc AI ở Threads (SRS FEAT-thread-discussion 5.12, TLR-14): `thread.ask_ai` luôn đi hàng này; `thread.answer` đi hàng này trừ khi đang lùi (§5.14).
// Dùng lại Queue với tên hàng truyền vào: một PDF lớn ở ep:ingest không làm câu hỏi AI đứng chờ.
const (
	StreamThreadAI = "ep:thread_ai"
	GroupThreadAI  = "thread_ai"
	// ThreadAIWorkers: số consumer của hàng ep:thread_ai. Cố định theo SRS, không thành biến (không tăng INGEST_WORKERS vì RAM khi nhiều PDF).
	ThreadAIWorkers = 2
	// ThreadAIReclaim: tin treo (consumer chết, lỗi hạ tầng) được giao lại sau từng này, như hàng ep:ingest. Việc `@AI` idempotent theo mã lượt.
	ThreadAIReclaim = 10 * time.Second
	// Giá trị THREAD_ANSWER_QUEUE (nguồn phát `thread.answer` mới). Lùi: đặt `ingest` rồi khởi động lại mọi worker.
	ThreadAnswerOnThreadAI = "thread_ai"
	ThreadAnswerOnIngest   = "ingest"
)

// ThreadAnswerStream đổi giá trị THREAD_ANSWER_QUEUE thành tên Stream nhận việc `thread.answer` mới; rỗng = hàng riêng.
func ThreadAnswerStream(source string) (string, error) {
	switch strings.TrimSpace(source) {
	case "", ThreadAnswerOnThreadAI:
		return StreamThreadAI, nil
	case ThreadAnswerOnIngest:
		return StreamName, nil
	}
	return "", fmt.Errorf("THREAD_ANSWER_QUEUE %q không hợp lệ: chỉ nhận %q hoặc %q", source, ThreadAnswerOnThreadAI, ThreadAnswerOnIngest)
}

// ThreadAIBacklog là phần việc còn có thể vào hoặc đang nằm ở hàng ep:thread_ai (lần kiểm rỗng trước khi hạ worker, §5.14 bước 3).
type ThreadAIBacklog struct {
	Outbox      int64 // dòng outbox `job.enqueue` chưa chuyển, dành cho hàng này (relay chưa XADD)
	Undelivered int64 // tin trong hàng chưa giao cho consumer nào
	InFlight    int64 // tin đã giao mà chưa ACK (đang chạy hoặc treo chờ giao lại)
}

// Drained: không còn việc đã nhận nào có thể vào hoặc chạy ở hàng.
func (b ThreadAIBacklog) Drained() bool {
	return b.Outbox == 0 && b.Undelivered == 0 && b.InFlight == 0
}

// CheckThreadAIBacklog đếm backlog. kinds = loại việc (`jobs.kind`, vd. thread.ask_ai) mà relay luôn đẩy vào ep:thread_ai; `thread.answer` KHÔNG tính
// vì khi lùi nó đã đi ep:ingest.
func CheckThreadAIBacklog(ctx context.Context, db *pgxpool.Pool, rdb *appredis.Client, stream, group string, kinds ...string) (ThreadAIBacklog, error) {
	var b ThreadAIBacklog
	if err := db.QueryRow(ctx, `SELECT count(*) FROM outbox WHERE topic = $1 AND dispatched_at IS NULL AND dead_at IS NULL AND payload->>'kind' = ANY($2)`,
		jobs.TopicEnqueue, kinds).Scan(&b.Outbox); err != nil {
		return b, fmt.Errorf("ingest: đếm outbox của %s: %w", stream, err)
	}
	var err error
	b.Undelivered, b.InFlight, err = StreamBacklog(ctx, rdb, stream, group)
	return b, err
}

// StreamBacklog trả (chưa giao, đang bay) của nhóm. Chưa có Stream = rỗng; có Stream mà chưa có nhóm thì mọi tin đều chưa giao.
func StreamBacklog(ctx context.Context, rdb *appredis.Client, stream, group string) (undelivered, inFlight int64, err error) {
	groups, err := rdb.XInfoGroups(ctx, stream).Result()
	if err != nil {
		if strings.HasPrefix(err.Error(), "ERR no such key") {
			return 0, 0, nil
		}
		return 0, 0, fmt.Errorf("ingest: XINFO GROUPS %s: %w", stream, err)
	}
	for _, g := range groups {
		if g.Name != group {
			continue
		}
		if g.Lag >= 0 {
			return g.Lag, g.Pending, nil
		}
		// Lag không xác định được (Redis xoá giữa Stream): chỉ cần biết còn tin sau mốc đã giao.
		rest, err := rdb.XRangeN(ctx, stream, "("+g.LastDeliveredID, "+", 1).Result()
		if err != nil && !errors.Is(err, goredis.Nil) {
			return 0, 0, fmt.Errorf("ingest: XRANGE %s: %w", stream, err)
		}
		return int64(len(rest)), g.Pending, nil
	}
	n, err := rdb.XLen(ctx, stream).Result()
	return n, 0, err
}

// EnqueueTo đẩy việc vào Stream chỉ định (Enqueue = EnqueueTo(StreamName)).
func EnqueueTo(ctx context.Context, rdb *appredis.Client, stream string, jobID, owner uuid.UUID, kind string, id uuid.UUID) error {
	err := rdb.XAdd(ctx, &goredis.XAddArgs{Stream: stream, MaxLen: maxLen, Approx: true,
		Values: map[string]any{"job_id": jobID.String(), "owner": owner.String(), "kind": kind, "id": id.String()}}).Err()
	if err != nil {
		return fmt.Errorf("ingest: XADD %s: %w", stream, err)
	}
	return nil
}
