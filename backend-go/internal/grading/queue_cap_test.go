package grading_test

import (
	"fmt"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/outbox"
)

// Hoãn chấm bài khi hệ thống hết lượt AI trong ngày (US-TH-09 AC4/AC9, SRS đợt 0 §3.6, S04): Postgres + Redis thật, bỏ qua với -short.

func capErr(reset time.Time) func(int) error {
	return func(int) error { return fmt.Errorf("gateway: %w", &llm.DailyCapError{ResetAt: reset}) }
}

type capRow struct {
	state, code string
	attempts    int
	notBefore   time.Time
	leased      bool
}

func (r *qrig) capRow(res uuid.UUID) (c capRow) {
	var code *string
	var owner *string
	r.one(&c.state, `select run_state from grading_results where id = $1`, res)
	r.one(&code, `select error_code from grading_results where id = $1`, res)
	r.one(&owner, `select lease_owner from grading_results where id = $1`, res)
	r.one(&c.attempts, `select attempts::int from grading_results where id = $1`, res)
	r.one(&c.notBefore, `select not_before from grading_results where id = $1`, res)
	if code != nil {
		c.code = *code
	}
	c.leased = owner != nil
	return c
}

func (r *qrig) deferredOnce(reset time.Time) (res uuid.UUID, q *grading.Queue) {
	r.t.Helper()
	r.sub(uuid.Nil, 1, "MATCHED")
	r.llmErr.Store(capErr(reset))
	e := r.gradeAll(false)
	q = r.queue(nil)
	r.start(q)
	r.deliver(*e.JobID)
	res = r.onlyResult()
	r.eventually(func() bool { return strings.HasPrefix(r.capRow(res).code, "DAILY_CAP|") }, "bài được hoãn")
	return res, q
}

// T0C-01: một cập nhật đưa về QUEUED, đặt not_before, hoàn attempt của claim này, bỏ lease; không FAILED, không dead-letter.
func TestDailyCapDeferGradingRefundsAttemptAndLease(t *testing.T) {
	r := newQRig(t)
	reset := time.Now().Add(3 * time.Hour)
	res, q := r.deferredOnce(reset)

	c := r.capRow(res)
	require.Equal(t, "QUEUED", c.state)
	require.Zero(t, c.attempts, "hoàn lần thử vừa tính khi claim")
	require.False(t, c.leased, "bỏ lease")
	require.False(t, c.notBefore.Before(reset.Add(-time.Second)), "không chạy trước 00:00")
	require.True(t, c.notBefore.Before(reset.Add(jobs.DeferSpread+time.Second)), "rải trong 30 phút đầu")
	require.Zero(t, r.states()["FAILED"])
	n, _ := r.rdb.XLen(r.ctx, r.prefix+grading.StreamGradingDead).Result()
	require.Zero(t, n, "không vào dead-letter")
	require.Zero(t, q.M.Snapshot().DeadTotal)
	// Không gửi thêm lần nào trong lúc chờ: tối đa hai lượt chấm của MỘT lần claim.
	before := r.calls.Load()
	time.Sleep(600 * time.Millisecond)
	require.Equal(t, before, r.calls.Load())
}

// T0C-01: giao lại sớm (tín hiệu Redis, máy quét) không tiêu thêm lần thử và không gọi LLM trước hạn.
func TestDailyCapDeferGradingEarlyRedeliverySpendsNothing(t *testing.T) {
	r := newQRig(t)
	res, q := r.deferredOnce(time.Now().Add(3 * time.Hour))
	before := r.calls.Load()
	var course, sub uuid.UUID
	var round int16
	r.one(&course, `select course_id from grading_results where id = $1`, res)
	r.one(&sub, `select submission_id from grading_results where id = $1`, res)
	r.one(&round, `select round from grading_results where id = $1`, res)
	for range 3 {
		require.NoError(t, q.Signal(r.ctx, course, sub, res, round))
	}
	q.Tick(r.ctx)
	time.Sleep(500 * time.Millisecond)
	require.Equal(t, before, r.calls.Load(), "không gửi sớm")
	c := r.capRow(res)
	require.Equal(t, "QUEUED", c.state)
	require.Zero(t, c.attempts)
}

// T0C-01/05: hôm sau vẫn hết thì hoãn tiếp và GIỮ mốc hoãn đầu; hết trần thì chạy xong đúng một kết quả, dấu hoãn được xoá.
func TestDailyCapDeferGradingKeepsFirstMarkThenCompletes(t *testing.T) {
	r := newQRig(t)
	res, _ := r.deferredOnce(time.Now().Add(3 * time.Hour))
	first := r.capRow(res).code

	r.exec(`update grading_results set not_before = now() where id = $1`, res) // tới hạn: máy quét nạp lại
	r.eventually(func() bool { return r.capRow(res).notBefore.After(time.Now().Add(time.Hour)) }, "hoãn tiếp sang hôm sau")
	require.Equal(t, first, r.capRow(res).code, "mốc hoãn đầu giữ nguyên")
	require.Zero(t, r.capRow(res).attempts, "không trừ lần thử")

	r.llmErr.Store((func(int) error)(nil))
	r.exec(`update grading_results set not_before = now() where id = $1`, res)
	r.eventually(func() bool { return r.states()["DONE"] == 1 }, "hết trần thì chấm xong")
	c := r.capRow(res)
	require.Empty(t, c.code, "dấu hoãn xoá khi xong")
	require.Equal(t, 1, c.attempts)
	require.Equal(t, 1, r.count(`select count(*) from grading_results where course_id = $1`, r.course), "một kết quả, không nhân đôi")
}

// T0C-05: quá 3 ngày từ mốc hoãn đầu thì xử lý như lỗi thường (thử 3 lần rồi FAILED), không hoãn vô hạn; không lấy attempts làm tuổi.
func TestDailyCapDeferGradingThirdDayBecomesFailure(t *testing.T) {
	r := newQRig(t)
	old := outbox.CapMark(time.Now().Add(-jobs.DeferMaxAge - time.Hour))
	r.sub(uuid.Nil, 1, "MATCHED")
	r.llmErr.Store(capErr(time.Now().Add(time.Hour)))
	e := r.gradeAll(false)
	res := r.onlyResult()
	r.exec(`update grading_results set error_code = $2 where id = $1`, res, old)
	r.start(r.queue(nil))
	r.deliver(*e.JobID)
	r.eventually(func() bool { return r.states()["FAILED"] == 1 }, "quá 3 ngày → FAILED")
	require.Equal(t, 3, r.attempts(res))
}

// Lượt chấm 2 hết lượt khi lượt 1 đã xong: hoãn cả bài, KHÔNG lưu bản nháp NEEDS_REVIEW thiếu một lượt.
func TestDailyCapDeferGradingSecondPassCapDefersWholeResult(t *testing.T) {
	r := newQRig(t)
	r.sub(uuid.Nil, 1, "MATCHED")
	var n atomic.Int64
	r.llmErr.Store(func(int) error {
		if n.Add(1) == 1 {
			return nil
		}
		return &llm.DailyCapError{ResetAt: time.Now().Add(2 * time.Hour)}
	})
	e := r.gradeAll(false)
	r.start(r.queue(nil))
	r.deliver(*e.JobID)
	res := r.onlyResult()
	r.eventually(func() bool { return strings.HasPrefix(r.capRow(res).code, "DAILY_CAP|") }, "hoãn cả bài")
	require.Zero(t, r.states()["DONE"])
	require.Zero(t, r.count(`select count(*) from grading_results where id = $1 and ai_scores is not null`, res), "không có bản nháp dở")
}
