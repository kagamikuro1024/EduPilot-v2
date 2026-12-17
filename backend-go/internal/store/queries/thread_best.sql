-- Câu hay nhất (US-TH-03, SRS FEAT-thread-discussion 3.4, 5.4, 6.5) và lõi quyết định bài AI. Mọi truy vấn là đường Staff / ghi nội bộ (allowlist TLR-22: `-- hidden-ok`).
-- Thứ tự khoá (5.15): BestThreadLock TRƯỚC, rồi BestPostLock.

-- name: BestThreadLock :one
-- hidden-ok: khoá câu hỏi cho đường Staff.
select id, author_id, version, best_post_id, hidden_at, deleted_at
from forum_threads where course_id = sqlc.arg(course_id) and id = sqlc.arg(id) for update;

-- name: BestPostThread :one
-- hidden-ok: đường chỉ có post_id đọc thread_id KHÔNG khoá, rồi khoá theo thứ tự (5.15) và kiểm lại bài.
select thread_id from forum_posts where course_id = sqlc.arg(course_id) and id = sqlc.arg(id);

-- name: BestPostLock :one
-- hidden-ok: khoá bài cho đường Staff (kể cả bài ẩn / đã xoá / đã loại: người gọi tự quyết 404 hay 409). Gọi SAU BestThreadLock.
-- body-ok: khoá nội bộ, không trả ra ngoài (chỉ so chữ câu AI khi sửa lại).
select p.id, p.thread_id, p.author_id, p.kind, p.body, p.verification_state, p.version, p.hidden_at, p.deleted_at, p.parent_id, p.reply_to_id,
       t.author_id as thread_author_id, t.deleted_at as thread_deleted_at,
       (select r.author_id from forum_posts r where r.course_id = p.course_id and r.id = p.reply_to_id) as reply_to_author_id
from forum_posts p join forum_threads t on t.course_id = p.course_id and t.id = p.thread_id
where p.course_id = sqlc.arg(course_id) and p.thread_id = sqlc.arg(thread_id) and p.id = sqlc.arg(id) for update of p;

-- name: BestSet :one
-- hidden-ok: ghi nội bộ. Chọn / đổi câu hay nhất: ba cột best_* cùng đổi, version tăng.
update forum_threads set best_post_id = sqlc.arg(post_id), best_by = sqlc.arg(by), best_at = now(), version = version + 1
where course_id = sqlc.arg(course_id) and id = sqlc.arg(id)
returning version;

-- name: BestClear :one
-- hidden-ok: ghi nội bộ. Bỏ chọn; `post_id` rỗng = bỏ câu đang chọn bất kỳ, có giá trị = chỉ bỏ khi đúng câu đó (tự bỏ chọn). Không có gì để bỏ → không hàng.
update forum_threads set best_post_id = null, best_by = null, best_at = null, version = version + 1
where course_id = sqlc.arg(course_id) and id = sqlc.arg(id) and best_post_id is not null
  and (sqlc.narg(post_id)::uuid is null or best_post_id = sqlc.narg(post_id)::uuid)
returning version;


