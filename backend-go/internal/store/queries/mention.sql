-- Tag người trong Threads (SRS FEAT-thread-discussion §5.6–5.8, §6.6; US-TH-04). `forum_mentions` không chứa họ tên: tên đọc từ `users` lúc hiển thị.

-- name: MentionResolve :many
-- Mã thành viên (`enrollments.id`) → người. Chỉ thành viên ACTIVE của lớp, hoặc người ĐÃ được tag sẵn trong chính bài / câu hỏi đang sửa (rời lớp sau đó vẫn giữ tag, AC9).
-- Không phân biệt lý do không khớp: người gọi trả cùng một lỗi cho mọi trường hợp (AC8).
select e.id as member_id, e.user_id
from enrollments e
where e.course_id = sqlc.arg(course_id) and e.id = any(sqlc.arg(member_ids)::text[]::uuid[])
  and (e.status = 'ACTIVE'
       or exists (select 1 from forum_mentions m
                  where m.course_id = e.course_id and m.thread_id = sqlc.arg(thread_id) and m.post_id is not distinct from sqlc.narg(post_id)::uuid and m.user_id = e.user_id));

-- name: MentionDelete :exec
-- Sửa bài: xoá hết tag của bài (hoặc của câu hỏi khi post_id NULL) rồi chèn lại trong cùng giao dịch (§5.6).
delete from forum_mentions
where course_id = sqlc.arg(course_id) and thread_id = sqlc.arg(thread_id) and post_id is not distinct from sqlc.narg(post_id)::uuid;

-- name: MentionInsert :exec
insert into forum_mentions (course_id, thread_id, post_id, user_id, slot)
select sqlc.arg(course_id), sqlc.arg(thread_id), sqlc.narg(post_id)::uuid, unnest(sqlc.arg(user_ids)::text[]::uuid[]), unnest(sqlc.arg(slots)::smallint[]);

-- name: MentionActiveUsers :many
-- Trong số người được tag, ai còn ACTIVE (chỉ người còn ở lớp được báo, §7.7).
select e.user_id from enrollments e
where e.course_id = sqlc.arg(course_id) and e.status = 'ACTIVE' and e.user_id = any(sqlc.arg(user_ids)::text[]::uuid[]);

-- name: MentionLoadPreviews :many
-- Tag để dựng đoạn xem trước (tên lấy từ ThreadPeople, không lưu ở đây): của nội dung các câu hỏi `thread_ids` (post_id NULL) và của các bài `post_ids`.
select m.thread_id, m.post_id, m.slot, m.user_id
from forum_mentions m
where m.course_id = sqlc.arg(course_id)
  and ((m.post_id is null and m.thread_id = any(sqlc.arg(thread_ids)::text[]::uuid[])) or m.post_id = any(sqlc.arg(post_ids)::text[]::uuid[]))
order by m.thread_id, m.post_id nulls first, m.slot;

-- name: MentionSearch :many
-- Gợi ý tag (§6.6): thành viên ACTIVE của lớp, không có chính mình. `q_like` NULL = chỉ người có mặt trong câu hỏi và Staff; ngược lại tìm cả lớp không phân biệt dấu.
-- Xếp: có mặt trong câu hỏi → Staff → còn lại theo tên. Có mặt = chủ câu hỏi hoặc người có bài còn hiện (chưa xoá, chưa ẩn) trong câu hỏi.
-- hidden-ok: người gọi đã qua ThreadDetail nên thấy được câu hỏi; chỉ lấy tên tác giả, không đọc nội dung.
with present as (
  select t.author_id as user_id from forum_threads t
  where sqlc.narg(thread_id)::uuid is not null and t.course_id = sqlc.arg(course_id) and t.id = sqlc.narg(thread_id)::uuid and t.deleted_at is null
  union
  select p.author_id from forum_posts p
  where sqlc.narg(thread_id)::uuid is not null and p.course_id = sqlc.arg(course_id) and p.thread_id = sqlc.narg(thread_id)::uuid
    and p.author_id is not null and p.deleted_at is null and p.hidden_at is null
)
select e.id as member_id, u.full_name, e.role_in_course::text as role, (e.user_id in (select user_id from present))::bool as in_thread, e.user_id
from enrollments e join users u on u.id = e.user_id
where e.course_id = sqlc.arg(course_id) and e.status = 'ACTIVE' and e.user_id <> sqlc.arg(viewer_id)::uuid
  and ((sqlc.narg(q_like)::text is null and (e.user_id in (select user_id from present) or e.role_in_course in ('TEACHER', 'TA')))
       or vn_fold(u.full_name) like '%' || vn_fold(sqlc.narg(q_like)::text) || '%' escape '\')
order by (e.user_id in (select user_id from present)) desc, (e.role_in_course in ('TEACHER', 'TA')) desc, u.full_name, e.id
limit 8;

-- name: MentionThreadVisible :one
-- Câu hỏi thấy được với người gọi: chưa xoá; đang ẩn thì chỉ Staff và chủ bài (như ThreadDetail). Không có hàng = 404.
select t.id from forum_threads t
where t.course_id = sqlc.arg(course_id) and t.id = sqlc.arg(thread_id) and t.deleted_at is null
  and (t.hidden_at is null or sqlc.arg(is_staff)::bool or t.author_id = sqlc.arg(viewer_id)::uuid);
