-- Khoá dùng chung cho mọi đường kiểm duyệt / xoá của chủ bài (SRS FEAT-thread-discussion §5.15, TLR-1): khoá hàng forum_threads TRƯỚC, rồi forum_posts theo id tăng dần.
-- Đường chỉ có post_id: PostThreadID (không khoá) → ThreadLock → PostLockMod.

-- name: ThreadLock :one
-- hidden-ok: khoá hàng cho đường Staff / chủ bài.
-- body-ok: nội bộ; người gọi không trả `body` ra ngoài.
select id, course_id, author_id, title, body, body_escaped, tags, week_no, version, hidden_at, hidden_reason, hidden_by, pinned_at, deleted_at,
       ai_state, ai_skip_reason, ai_started_at, ai_quota_day, best_post_id
from forum_threads where course_id = sqlc.arg(course_id) and id = sqlc.arg(id) for update;

-- name: PostThreadID :one
-- hidden-ok: đọc thread_id KHÔNG khoá để khoá câu hỏi trước (§5.15).
select thread_id from forum_posts where course_id = sqlc.arg(course_id) and id = sqlc.arg(id);

-- name: PostLockMod :many
-- hidden-ok: khoá hàng cho đường Staff / chủ bài. Gọi SAU ThreadLock.
-- body-ok: nội bộ; người gọi không trả `body` ra ngoài.
-- Khoá bài và đầu nhánh của nó (nếu có) theo id tăng dần trong MỘT câu lệnh; đọc cả hai từ kết quả khoá (không đọc lại bảng: bản mới nhất sau khi chờ khoá).
-- Hàng 1 = bài (`is_head` = false), hàng 2 (nếu có) = đầu nhánh (`is_head` = true), chỉ để tính `parent_hidden`.
select p.id, p.course_id, p.thread_id, p.author_id, p.kind, p.body, p.body_escaped, p.version, p.hidden_at, p.hidden_by, p.deleted_at, p.verification_state,
       p.parent_id, p.reply_to_id, p.ask_state, p.ask_skip_reason, p.ask_at, p.ask_attempt_id, p.ai_started_at, p.ai_quota_day,
       (p.id <> sqlc.arg(id)::uuid)::bool as is_head
from forum_posts p
where p.course_id = sqlc.arg(course_id) and p.thread_id = sqlc.arg(thread_id)
  and p.id in (sqlc.arg(id)::uuid, (select x.parent_id from forum_posts x where x.course_id = sqlc.arg(course_id) and x.id = sqlc.arg(id)::uuid))
order by p.id
for update of p;

-- name: ThreadClearQuotaDay :exec
-- hidden-ok: ghi nội bộ. Hoàn lượt người của câu AI đầu khi xoá câu hỏi trước lúc sinh chữ (E15): ngày nằm ở đây đúng một lần, người gọi hoàn Redis SAU commit.
update forum_threads set ai_quota_day = null where course_id = sqlc.arg(course_id) and id = sqlc.arg(id);
