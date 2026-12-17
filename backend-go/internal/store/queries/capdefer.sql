-- Hoãn việc nền khi hệ thống hết lượt AI trong ngày (Sprint 12, đợt 0c; SRS đợt 0 §3.6). Không đổi lược đồ: mốc hoãn đầu nằm ở
-- outbox.last_error / grading_results.error_code (dấu `DAILY_CAP|<RFC3339>`) và trong thành viên của tập Redis `ep:defer:*`.

-- name: OutboxDefer :execrows
-- Dời dòng outbox tới `until`: bỏ dấu đã đưa vào hàng, KHÔNG tăng attempts, ghi dấu mốc hoãn đầu.
update outbox
set enqueued_at = null,
    next_attempt_at = sqlc.arg(until)::timestamptz,
    last_error = sqlc.arg(mark)::text
where id = sqlc.arg(id) and dispatched_at is null and dead_at is null;

-- name: JobDefer :one
-- Việc về QUEUED (cùng giao dịch với OutboxDefer); `result` mang giờ chạy lại cho cờ `deferred` của API.
update jobs
set status = 'QUEUED', result = sqlc.arg(result)::jsonb
where id = sqlc.arg(id) and finished_at is null
returning *;

-- name: GradingDeferCap :execrows
-- Hết lượt AI trong ngày: QUEUED + not_before, HOÀN lượt thử vừa nhận khi claim, bỏ thuê, ghi dấu mốc hoãn đầu — trong MỘT cập nhật (S04).
update grading_results
set run_state = 'QUEUED',
    attempts = greatest(attempts - 1, 0),
    not_before = sqlc.arg(until)::timestamptz,
    error_code = sqlc.arg(mark)::text,
    lease_owner = null,
    lease_until = null,
    updated_at = now()
where id = sqlc.arg(id) and run_state = 'RUNNING' and lease_owner = sqlc.arg(owner);

-- name: GradingCapMark :one
select error_code from grading_results where id = sqlc.arg(id);

-- name: IngestPartialChunks :many
-- Đoạn đã trích của tài liệu CHƯA READY (lần trước hết lượt giữa lúc nhúng): đoạn chỉ tồn tại ở tài liệu chưa READY khi lần ghi dở được giữ lại.
select c.id, c.ord, c.heading, c.text, coalesce(c.page_no, 0)::int as page_no, (c.embedding is not null)::bool as embedded
from content_chunks c
join documents d on d.id = c.document_id
where c.document_id = sqlc.arg(document_id) and c.course_ids @> array[sqlc.arg(course_id)::uuid] and d.status <> 'READY' and d.category is distinct from 'THREAD_KNOWLEDGE'
order by c.ord;
