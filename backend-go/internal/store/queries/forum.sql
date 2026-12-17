-- Threads (US-P3-01; service ở US-P3-06).

-- name: InsertForumPost :one
-- hidden-ok: ghi nội bộ.
-- `created_at = clock_timestamp()` chạy SAU khi người gọi đã khoá câu hỏi (§5.3, TLR-5): thứ tự thời gian của bài trong một câu hỏi trùng thứ tự commit, phân trang không sót.
insert into forum_posts (course_id, thread_id, author_id, kind, body, verification_state, citations, confidence,
                         parent_id, reply_to_id, ask_state, ask_skip_reason, ask_at, ask_attempt_id, ai_quota_day, body_escaped, created_at)
values (sqlc.arg(course_id), sqlc.arg(thread_id), sqlc.narg(author_id), sqlc.arg(kind), sqlc.arg(body), sqlc.arg(verification_state),
        sqlc.arg(citations), sqlc.narg(confidence),
        sqlc.narg(parent_id), sqlc.narg(reply_to_id), sqlc.narg(ask_state)::thread_ai_state, sqlc.narg(ask_skip_reason), sqlc.narg(ask_at), sqlc.narg(ask_attempt_id),
        sqlc.narg(ai_quota_day), sqlc.narg(body_escaped), clock_timestamp())
returning *;

-- name: BumpForumThread :exec
-- hidden-ok: ghi nội bộ.
-- Gọi SAU khi bài mới đã chèn, dưới khoá câu hỏi: `reply_count` là số đếm lại (§5.10, TLR-6), không cộng dồn.
update forum_threads t set last_activity_at = now(), reply_count = (
  select count(*) from forum_posts p
  where p.course_id = t.course_id and p.thread_id = t.id and p.deleted_at is null and p.hidden_at is null and p.verification_state <> 'REJECTED')
where t.course_id = sqlc.arg(course_id) and t.id = sqlc.arg(id);

-- ===== US-P3-06: service Threads =====

-- name: ThreadList :many
-- Một hàng gọn mỗi thread. Sinh viên không thấy bài AI REJECTED / ẩn; thread ẩn chỉ hiện với Staff và chủ bài (AC2, TLR-22). `only_pinned`: true = chỉ thread đang ghim (trang đầu), false = loại thread ghim khỏi `items`.
-- `body` + `body_escaped` (không còn `left(...)`): đoạn xem trước dựng ở Go bằng cách đọc «hiển thị» rồi mới cắt 160 ký tự (§5.7, TLR-10).
select t.id, t.title, t.body, t.body_escaped, t.tags, t.week_no, t.state, t.ai_state, t.reply_count, t.last_activity_at, t.created_at, t.author_id,
       t.hidden_at, t.hidden_reason, (t.hidden_by is null)::bool as hidden_auto, t.pinned_at, t.edited_at,
       u.full_name as author_name, u.role as author_role,
       -- `answer_state` theo câu AI ĐẦU (parent_id NULL), không theo câu AI mới nhất (§6.6).
       coalesce((select p.verification_state::text from forum_posts p
         where p.thread_id = t.id and p.course_id = t.course_id and p.kind = 'AI' and p.parent_id is null and p.deleted_at is null
           and (sqlc.arg(is_staff)::bool or (p.hidden_at is null and p.verification_state <> 'REJECTED'))
         order by (p.verification_state = 'REJECTED'), p.created_at desc limit 1), '')::text as ai_verification,
       (t.best_post_id is not null)::bool as has_best_answer,
       -- «Đang chờ giảng viên»: câu AI đầu bị bỏ qua vì lý do khác OUT_OF_SCOPE (T-8).
       (t.ai_state = 'SKIPPED' and t.ai_skip_reason is distinct from 'OUT_OF_SCOPE')::bool as awaiting_staff,
       (select count(*) from forum_posts p
         where p.thread_id = t.id and p.course_id = t.course_id and p.kind = 'AI' and p.verification_state = 'PENDING' and p.deleted_at is null and p.hidden_at is null)::int as ai_pending_count
from forum_threads t
join users u on u.id = t.author_id
where t.course_id = sqlc.arg(course_id) and t.deleted_at is null
  and (t.hidden_at is null or sqlc.arg(is_staff)::bool or t.author_id = sqlc.arg(viewer_id)::uuid)
  and ((sqlc.arg(only_pinned)::bool and t.pinned_at is not null) or (not sqlc.arg(only_pinned)::bool and t.pinned_at is null))
  and (sqlc.narg(week_no)::int is null or t.week_no = sqlc.narg(week_no)::int)
  and (sqlc.narg(tag)::text is null or sqlc.narg(tag)::text = any(t.tags))
  and (sqlc.narg(q)::text is null or vn_fold(t.title) like '%' || vn_fold(sqlc.narg(q)::text) || '%' escape '\')
  and (sqlc.narg(state)::text is null
       or (sqlc.narg(state)::text = 'pending' and exists (select 1 from forum_posts p where p.thread_id = t.id and p.kind = 'AI' and p.verification_state = 'PENDING' and p.deleted_at is null and p.hidden_at is null))
       or (sqlc.narg(state)::text = 'verified' and (t.best_post_id is not null or exists (select 1 from forum_posts p where p.thread_id = t.id and p.kind = 'AI' and p.parent_id is null and p.verification_state in ('VERIFIED', 'CORRECTED') and p.deleted_at is null and p.hidden_at is null)))
       or (sqlc.narg(state)::text = 'none' and t.best_post_id is null and not exists (select 1 from forum_posts p where p.thread_id = t.id and p.kind = 'AI' and p.parent_id is null and p.verification_state <> 'REJECTED' and p.deleted_at is null and p.hidden_at is null)))
  and (sqlc.narg(cursor_at)::timestamptz is null or (t.last_activity_at, t.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
order by (case when sqlc.arg(only_pinned)::bool then t.pinned_at end) asc nulls last, t.last_activity_at desc, t.id desc
limit sqlc.arg(page_limit);

-- name: ThreadDetail :one
-- Thread ẩn: chỉ Staff và chủ bài đọc được (người khác 404 như thread không tồn tại).
select t.id, t.course_id, t.author_id, t.title, t.body, t.body_escaped, t.tags, t.week_no, t.state, t.ai_state, t.ai_skip_reason, t.similar_of, t.reply_count, t.last_activity_at, t.created_at, t.version,
       t.best_post_id, t.hidden_at, t.hidden_reason, (t.hidden_by is null)::bool as hidden_auto, t.pinned_at, t.edited_at,
       u.full_name as author_name, u.role as author_role
from forum_threads t join users u on u.id = t.author_id
where t.course_id = sqlc.arg(course_id) and t.id = sqlc.arg(id) and t.deleted_at is null
  and (t.hidden_at is null or sqlc.arg(is_staff)::bool or t.author_id = sqlc.arg(viewer_id)::uuid);

-- name: ThreadInsert :one
-- hidden-ok: ghi nội bộ.
insert into forum_threads (course_id, author_id, title, body, tags, week_no, embedding, body_escaped)
values (sqlc.arg(course_id), sqlc.arg(author_id), sqlc.arg(title), sqlc.arg(body), sqlc.arg(tags), sqlc.narg(week_no), sqlc.narg(embedding), true)
returning id, created_at;

-- name: PostGet :one
-- hidden-ok: quyết định của Staff trên bài (kể cả bài ẩn); đường người ngoài không dùng.
-- body-ok: chỉ dùng cho câu AI (Decide từ chối bài người): chữ thường, không có dấu tag.
select p.id, p.course_id, p.thread_id, p.author_id, p.kind, p.body, p.verification_state, p.ai_body, p.version, t.author_id as thread_author_id
from forum_posts p join forum_threads t on t.course_id = p.course_id and t.id = p.thread_id
where p.course_id = sqlc.arg(course_id) and p.id = sqlc.arg(id) and p.deleted_at is null and t.deleted_at is null
for update of p;

-- name: PostDecide :one
-- hidden-ok: Staff.
-- body-ok: chỉ câu AI (chữ thường, không có dấu tag).
-- Chuyển trạng thái bài AI (đã khoá hàng): verify / correct / reject. `ai_body` giữ bản AI gốc ở lần sửa đầu.
update forum_posts
set verification_state = sqlc.arg(state)::post_verification,
    body = coalesce(sqlc.narg(new_body)::text, body),
    ai_body = case when sqlc.narg(new_body)::text is not null then coalesce(ai_body, body) else ai_body end,
    verified_by = sqlc.arg(actor), verified_at = now(), version = version + 1
where course_id = sqlc.arg(course_id) and id = sqlc.arg(id) and kind = 'AI'
returning id, thread_id, author_id, kind, body, verification_state, citations, confidence, ai_body, hidden_at, version, verified_at, created_at;

-- name: ThreadGetAuthor :one
-- hidden-ok: nội bộ (đường ghi), không trả nội dung cho người đọc.
select author_id, course_id from forum_threads where id = sqlc.arg(id) and deleted_at is null;

-- name: ThreadSimilar :many
select t.id, t.title, t.body, t.body_escaped, (1 - (t.embedding <=> src.embedding))::float8 as cosine
from forum_threads t, forum_threads src
where src.course_id = sqlc.arg(course_id) and src.id = sqlc.arg(id) and t.course_id = src.course_id and t.id <> src.id
  and t.deleted_at is null and t.hidden_at is null and t.embedding is not null and src.embedding is not null
  -- câu AI ĐẦU (parent_id NULL) MỚI NHẤT bị loại / ẩn thì không gợi ý; thread đang sinh lại (bài cũ REJECTED, bài mới PENDING) vẫn được gợi ý. Câu AI trong nhánh không ảnh hưởng (TLR-11)
  and not exists (select 1 from forum_posts p where p.thread_id = t.id and p.kind = 'AI' and p.parent_id is null and (p.verification_state = 'REJECTED' or p.hidden_at is not null)
                    and not exists (select 1 from forum_posts q where q.thread_id = p.thread_id and q.kind = 'AI' and q.parent_id is null and q.created_at > p.created_at))
  and 1 - (t.embedding <=> src.embedding) >= sqlc.arg(min_cosine)::float8
order by t.embedding <=> src.embedding
limit sqlc.arg(lim);

-- name: ThreadAnswerLoad :one
-- hidden-ok: việc nền AI (nội bộ).
-- Việc AI trả lời: nạp thread (không lọc lớp: id đến từ hàng đợi nội bộ), kèm vectơ đã có.
select id, course_id, author_id, title, body, body_escaped, ai_state, embedding, version, hidden_at
from forum_threads where id = sqlc.arg(id) and deleted_at is null;

-- name: ThreadAnswerStatus :one
-- hidden-ok: chỉ đọc lại trạng thái sau khi bản đã nạp không ghi được.
select ai_state, version, hidden_at from forum_threads where id = sqlc.arg(id) and deleted_at is null;

-- name: ThreadSetEmbedding :exec
-- hidden-ok: việc nền AI (nội bộ).
update forum_threads set embedding = sqlc.arg(embedding)
where id = sqlc.arg(id) and version = sqlc.arg(version) and ai_state = 'PENDING'
  and deleted_at is null and hidden_at is null and embedding is null;

-- name: ThreadSetSimilarOf :exec
update forum_threads t set similar_of = (
  select o.id from forum_threads o
  where o.course_id = t.course_id and o.id <> t.id and o.deleted_at is null and o.hidden_at is null and o.embedding is not null and t.embedding is not null
    and 1 - (o.embedding <=> t.embedding) >= sqlc.arg(min_cosine)::float8
  order by o.embedding <=> t.embedding limit 1)
where t.id = sqlc.arg(id) and t.version = sqlc.arg(version) and t.ai_state = 'PENDING'
  and t.deleted_at is null and t.hidden_at is null and t.similar_of is null;

-- name: ThreadStartGeneration :execrows
-- hidden-ok: không bắt đầu sinh nếu câu hỏi đã ẩn hoặc bị xoá.
update forum_threads set ai_started_at = coalesce(ai_started_at, clock_timestamp())
where id=sqlc.arg(id) and version=sqlc.arg(version) and ai_state='PENDING'
  and hidden_at is null and deleted_at is null;

-- name: ThreadMarkAnswered :execrows
-- hidden-ok: ghi nội bộ (đường ghi), không trả nội dung.
-- `reply_count` đếm lại (§5.10), cộng 1 cho câu AI đầu mà người gọi chèn NGAY SAU lệnh này trong cùng giao dịch (bài AI mới chưa có lúc đếm).
update forum_threads t set ai_state = 'ANSWERED', last_activity_at = now(), reply_count = 1 + (
  select count(*) from forum_posts p
  where p.course_id = t.course_id and p.thread_id = t.id and p.deleted_at is null and p.hidden_at is null and p.verification_state <> 'REJECTED')
where t.id = sqlc.arg(id) and t.version = sqlc.arg(version) and t.ai_state = 'PENDING'
  and t.deleted_at is null and t.hidden_at is null;

-- name: ThreadAnswerSkip :execrows
-- hidden-ok: worker chỉ chốt đúng bản đã xử lý.
update forum_threads set ai_state = 'SKIPPED', ai_skip_reason = sqlc.arg(reason),
    ai_started_at = case when sqlc.arg(clear_started)::boolean then null else ai_started_at end,
    ai_quota_day = case when sqlc.arg(clear_started)::boolean then null else ai_quota_day end
where id = sqlc.arg(id) and version = sqlc.arg(version) and ai_state = 'PENDING'
  and deleted_at is null and hidden_at is null;

-- name: ThreadMarkSkipped :execrows
-- hidden-ok: ghi nội bộ.
update forum_threads set ai_state = 'SKIPPED', ai_skip_reason = sqlc.arg(reason)
where id = sqlc.arg(id) and ai_state = 'PENDING';

-- name: ThreadMailInfo :one
-- hidden-ok: tiêu đề thư gửi chính chủ thread.
-- Thư `thread_reply`: tiêu đề thread (công khai trong lớp) và lớp, theo id trong payload.
select id, course_id, title from forum_threads where id = sqlc.arg(id) and deleted_at is null;
