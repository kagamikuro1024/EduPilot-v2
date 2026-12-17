-- name: LockReplyTarget :many
-- hidden-ok: kiểm tra dưới khoá, phân biệt 404 với REPLY_TARGET_GONE; không trả nội dung.
select p.id, p.parent_id, p.author_id, p.deleted_at, p.hidden_at, p.verification_state
from forum_posts p join forum_posts dest on dest.thread_id=p.thread_id and dest.course_id=p.course_id
where p.course_id=sqlc.arg(course_id) and p.thread_id=sqlc.arg(thread_id) and dest.id=sqlc.arg(id)
  and p.id in (dest.id,dest.parent_id)
order by p.id for update of p;

-- name: InsertThreadComment :one
-- hidden-ok: ghi sau khi đã khoá và kiểm tra cả câu hỏi lẫn đích.
insert into forum_posts(course_id, thread_id, author_id, kind, body, body_escaped, parent_id, reply_to_id, verification_state, citations, created_at)
values(sqlc.arg(course_id), sqlc.arg(thread_id), sqlc.arg(author_id)::uuid, 'HUMAN', sqlc.arg(body), true,
 sqlc.narg(parent_id), sqlc.narg(reply_to_id), 'NONE', '[]', clock_timestamp()) returning id;

-- name: AskCountDay :one
-- hidden-ok: trần tính cả bài đã xoá theo T-7, luôn dưới khoá câu hỏi.
select count(*)::int from forum_posts p
where p.course_id=sqlc.arg(course_id) and p.thread_id=sqlc.arg(thread_id)
  and p.ask_at>=sqlc.arg(day_start)::timestamptz and p.ask_at<sqlc.arg(day_start)::timestamptz+interval '24 hours'
  and (p.ask_state='ANSWERED' or (p.ask_state='PENDING' and
       ((p.deleted_at is null and p.ask_at>=sqlc.arg(cutoff)::timestamptz)
         or (p.deleted_at is not null and p.ai_started_at is not null))));

-- name: RegisterAsk :exec
-- hidden-ok: kiểm tra người viết và lượt hỏi dưới khoá.
update forum_posts set ask_state=sqlc.arg(state)::thread_ai_state, ask_at=sqlc.arg(asked_at)::timestamptz,
 ask_attempt_id=sqlc.arg(attempt)::uuid, ask_skip_reason=sqlc.narg(reason), ai_started_at=null, ai_quota_day=sqlc.narg(quota_day)
where course_id=sqlc.arg(course_id) and id=sqlc.arg(id);

-- name: PostHasReviewedAnswer :one
-- hidden-ok: câu AI đã duyệt, kể cả ẩn, khoá sửa đúng bài được hỏi.
select exists(select 1 from forum_posts where course_id=sqlc.arg(course_id) and reply_to_id=sqlc.arg(id)::uuid
 and kind='AI' and deleted_at is null and verification_state in ('VERIFIED','CORRECTED'));

-- name: IsReplyRecipient :one
select exists(select 1 from enrollments where course_id=sqlc.arg(course_id) and user_id=sqlc.arg(recipient)::uuid and status='ACTIVE');
