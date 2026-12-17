-- Threads theo nhánh (Sprint 12, SRS FEAT-thread-discussion §5.8, §6.3, §6.4): đọc bài cấp đầu, nhánh trả lời, tag, tên + hậu tố.
-- Vị từ «người đọc thấy được» của bài (viết nguyên văn ở mọi truy vấn dưới đây, S08: đếm, dòng giữ chỗ và danh sách dùng CÙNG điều kiện):
--   <p>.deleted_at is null and (is_staff or ((<p>.hidden_at is null or <p>.author_id = viewer) and <p>.verification_state <> 'REJECTED'))

-- name: ThreadReadPosts :many
-- Hai chế độ. by_id = false: trang bài cấp đầu theo (created_at, id) — bài thấy được, hoặc bài không thấy được (xoá / ẩn / câu AI đã loại) nhưng nhánh còn ít nhất một trả lời thấy được (dòng giữ chỗ).
-- by_id = true: đúng các bài trong `ids` (kể cả bài không thấy được; người gọi chiếu quyền bằng cùng vị từ).
select p.id, p.thread_id, p.author_id, p.kind, p.body, p.verification_state, p.citations, p.confidence, p.ai_body, p.hidden_at, p.hidden_reason, (p.hidden_by is null)::bool as hidden_auto,
       p.deleted_at, p.edited_at, p.version, p.created_at, p.parent_id, p.reply_to_id, p.ask_state, p.ask_skip_reason, p.ask_at, p.body_escaped
from forum_posts p
where p.course_id = sqlc.arg(course_id) and p.thread_id = sqlc.arg(thread_id)
  and (
    (sqlc.arg(by_id)::bool and p.id = any(sqlc.arg(ids)::text[]::uuid[]))
    or (not sqlc.arg(by_id)::bool and p.parent_id is null
        and ((p.deleted_at is null and (sqlc.arg(is_staff)::bool or ((p.hidden_at is null or p.author_id = sqlc.arg(viewer_id)::uuid) and p.verification_state <> 'REJECTED')))
             or exists (select 1 from forum_posts r
                        where r.course_id = p.course_id and r.parent_id = p.id
                          and r.deleted_at is null and (sqlc.arg(is_staff)::bool or ((r.hidden_at is null or r.author_id = sqlc.arg(viewer_id)::uuid) and r.verification_state <> 'REJECTED'))))
        and (sqlc.narg(cursor_at)::timestamptz is null or (p.created_at, p.id) > (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid)))
  )
order by p.created_at, p.id
limit sqlc.arg(page_limit);

-- name: ThreadReadBranch :many
-- Các trả lời THẤY ĐƯỢC của một hay nhiều nhánh, theo (created_at, id), tối đa `per_root` mỗi nhánh (cửa sổ row_number: số truy vấn không theo số nhánh).
-- `total` = số trả lời thấy được của nhánh, `pending_total` = số câu AI chờ duyệt (chưa ẩn) trong đó; đúng khi không có con trỏ. `cursor_*`: chỉ dùng khi đọc tiếp MỘT nhánh.
select x.* from (
  select p.id, p.thread_id, p.author_id, p.kind, p.body, p.verification_state, p.citations, p.confidence, p.ai_body, p.hidden_at, p.hidden_reason, (p.hidden_by is null)::bool as hidden_auto,
         p.deleted_at, p.edited_at, p.version, p.created_at, p.parent_id, p.reply_to_id, p.ask_state, p.ask_skip_reason, p.ask_at, p.body_escaped,
         (row_number() over (partition by p.parent_id order by p.created_at, p.id))::int as rn,
         (count(*) over (partition by p.parent_id))::int as total,
         (count(*) filter (where p.kind = 'AI' and p.verification_state = 'PENDING' and p.hidden_at is null) over (partition by p.parent_id))::int as pending_total
  from forum_posts p
  where p.course_id = sqlc.arg(course_id) and p.thread_id = sqlc.arg(thread_id) and p.parent_id = any(sqlc.arg(roots)::text[]::uuid[])
    and p.deleted_at is null and (sqlc.arg(is_staff)::bool or ((p.hidden_at is null or p.author_id = sqlc.arg(viewer_id)::uuid) and p.verification_state <> 'REJECTED'))
    and (sqlc.narg(cursor_at)::timestamptz is null or (p.created_at, p.id) > (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
) x
where x.rn <= sqlc.arg(per_root)::int
order by x.parent_id, x.rn;

-- name: ThreadBranchRoot :one
-- Đường đọc tiếp nhánh: `pid` phải là bài cấp đầu của câu hỏi người đọc mở được (câu hỏi ẩn chỉ Staff và chủ). Đầu nhánh đã xoá / ẩn vẫn đọc tiếp được (TLR-7): không lọc trên chính bài.
select p.thread_id
from forum_posts p join forum_threads t on t.course_id = p.course_id and t.id = p.thread_id
where p.course_id = sqlc.arg(course_id) and p.id = sqlc.arg(id) and p.parent_id is null and t.deleted_at is null
  and (t.hidden_at is null or sqlc.arg(is_staff)::bool or t.author_id = sqlc.arg(viewer_id)::uuid);

-- name: ThreadMentionsRead :many
-- Tag của câu hỏi (post_id NULL) và của các bài trong `ids`. Không chứa họ tên: tên lấy từ ThreadPeople lúc đọc.
select m.post_id, m.slot, m.user_id
from forum_mentions m
where m.course_id = sqlc.arg(course_id) and m.thread_id = sqlc.arg(thread_id) and (m.post_id is null or m.post_id = any(sqlc.arg(ids)::text[]::uuid[]))
order by m.post_id nulls first, m.slot;

-- name: ThreadPeople :many
-- Tên công khai trong lớp của các người trong `ids` kèm vai và hậu tố trùng tên (§5.8): thành viên ACTIVE và REMOVED trùng họ tên (bỏ khoảng trắng thừa, không phân biệt hoa thường, có phân biệt dấu)
-- xếp theo enrollments.created_at, id → A, B, C… `dup_rank` / `dup_count` rỗng khi không có enrollment; PENDING không được tính.
with dup as (
  select e.user_id,
         row_number() over (partition by lower(btrim(regexp_replace(u.full_name, '\s+', ' ', 'g'))) order by e.created_at, e.id) as rn,
         count(*) over (partition by lower(btrim(regexp_replace(u.full_name, '\s+', ' ', 'g')))) as c
  from enrollments e join users u on u.id = e.user_id
  where e.course_id = sqlc.arg(course_id) and e.status in ('ACTIVE', 'REMOVED')
)
select u.id as user_id, u.full_name, u.role as user_role, e.id as member_id, e.role_in_course as course_role, d.rn as dup_rank, d.c as dup_count
from users u
left join enrollments e on e.course_id = sqlc.arg(course_id) and e.user_id = u.id
left join dup d on d.user_id = u.id
where u.id = any(sqlc.arg(ids)::text[]::uuid[]);

-- name: ThreadRecountReplies :exec
-- hidden-ok: ghi nội bộ. `reply_count` đếm lại MỘT lần, dưới khoá câu hỏi (§5.10, TLR-6, B-3): bài chưa xoá, chưa ẩn, không phải câu AI đã loại, tính cả trong nhánh. Thay mọi `+ 1` và `- 1`.
update forum_threads t set reply_count = (
  select count(*) from forum_posts p
  where p.course_id = t.course_id and p.thread_id = t.id and p.deleted_at is null and p.hidden_at is null and p.verification_state <> 'REJECTED')
where t.course_id = sqlc.arg(course_id) and t.id = sqlc.arg(id);
