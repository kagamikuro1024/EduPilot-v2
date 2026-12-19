-- Worker `@AI` trong nhánh (US-TH-05, SRS §3.3, §5.11): đọc bài được hỏi theo mã lượt, ngữ cảnh nhánh, chốt lượt (CAS theo ask_attempt_id), chèn câu AI.
-- Mọi hàng sửa ở đây khoá theo thứ tự SRS §5.15: forum_threads trước, forum_posts sau. Không truy vấn nào trả nội dung cho người dùng; `body` đọc ra phải qua thread.NeutralText.

-- name: AskLoad :one
-- hidden-ok: việc nền AI (nội bộ); handler tự kiểm ẩn / xoá của bài và của câu hỏi.
-- body-ok: nội bộ; Go trung tính hoá bằng NeutralText trước khi dùng.
select p.id, p.course_id, p.thread_id, p.author_id, p.parent_id, p.reply_to_id, p.body, p.body_escaped, p.ask_state, p.ask_at, p.ask_attempt_id, p.ai_started_at, p.ai_quota_day,
       p.deleted_at, p.hidden_at, p.created_at,
       t.title as thread_title, t.body as thread_body, t.body_escaped as thread_body_escaped, t.author_id as thread_author_id,
       t.hidden_at as thread_hidden_at, t.deleted_at as thread_deleted_at
from forum_posts p
join forum_threads t on t.course_id = p.course_id and t.id = p.thread_id
where p.ask_attempt_id = sqlc.arg(attempt_id)::uuid and p.kind = 'HUMAN';

-- name: AskContextPosts :many
-- Tối đa 6 bài GẦN NHẤT của nhánh mà cả lớp thấy: bỏ bài xoá, ẩn, loại; không dùng góc nhìn Staff hay tác giả. Chỉ bài trước bài được hỏi.
-- body-ok: nội bộ; Go trung tính hoá + lọc S22.
select p.id, p.kind, p.author_id, p.body, p.body_escaped,
       coalesce(e.role_in_course::text, u.role::text, '')::text as role
from forum_posts p
left join users u on u.id = p.author_id
left join enrollments e on e.course_id = p.course_id and e.user_id = p.author_id
where p.course_id = sqlc.arg(course_id) and p.thread_id = sqlc.arg(thread_id)
  and (p.id = sqlc.arg(branch_head)::uuid or p.parent_id = sqlc.arg(branch_head)::uuid)
  and p.deleted_at is null and p.hidden_at is null and p.verification_state <> 'REJECTED'
  and (p.created_at, p.id) < (sqlc.arg(before_at)::timestamptz, sqlc.arg(before_id)::uuid)
order by p.created_at desc, p.id desc
limit 6;

-- name: AskLockThread :one
-- hidden-ok: khoá câu hỏi trước (SRS §5.15); người gọi tự kiểm ẩn / xoá.
select id, hidden_at, deleted_at from forum_threads
where course_id = sqlc.arg(course_id) and id = sqlc.arg(id)
for update;

-- name: AskLockPost :one
-- hidden-ok: khoá bài được hỏi dưới khoá câu hỏi; người gọi kiểm ẩn / xoá / mã lượt / hết hạn.
-- body-ok: nội bộ; chỉ để so đầu vào bằng NeutralText.
select p.id, p.author_id, p.body, p.body_escaped, p.ask_state, p.ask_attempt_id, p.ask_at, p.ai_started_at, p.ai_quota_day, p.deleted_at, p.hidden_at,
       exists (select 1 from enrollments e where e.course_id = p.course_id and e.user_id = p.author_id and e.status = 'ACTIVE') as author_active
from forum_posts p
where p.course_id = sqlc.arg(course_id) and p.id = sqlc.arg(id) and p.kind = 'HUMAN'
for update of p;

-- name: AskStart :execrows
-- hidden-ok: ghi nội bộ. `ai_started_at` ghi và commit NGAY trước khi sinh chữ (không đổi mốc đầu khi sinh lại); chỉ đúng lượt còn hiệu lực, bài còn hiện.
update forum_posts p set ai_started_at = coalesce(p.ai_started_at, sqlc.arg(now)::timestamptz)
where p.id = sqlc.arg(id) and p.ask_attempt_id = sqlc.arg(attempt_id)::uuid and p.ask_state = 'PENDING'
  and p.deleted_at is null and p.hidden_at is null and p.ask_at >= sqlc.arg(not_expired_after)::timestamptz
  and exists (select 1 from forum_threads t where t.course_id = p.course_id and t.id = p.thread_id and t.deleted_at is null and t.hidden_at is null);

-- name: AskSettleSkip :one
-- hidden-ok: chốt lượt, kể cả bài đã ẩn (worker và đường xoá / thử lại dùng chung quy tắc). CAS theo mã lượt + PENDING; trả ngày lượt người CŨ để hoàn ở Redis SAU commit.
-- `expired_before` NULL = không kiểm hạn; có = chỉ chốt khi ask_at < mốc. Hoàn thì ai_quota_day = NULL cùng câu lệnh (hoàn nhiều nhất một lần).
with cur as (
  select f.id as post_id, f.ai_quota_day as old_day from forum_posts f
  where f.id = sqlc.arg(id) and f.ask_attempt_id = sqlc.arg(attempt_id)::uuid and f.ask_state = 'PENDING' and f.deleted_at is null
    and (sqlc.narg(expired_before)::timestamptz is null or f.ask_at < sqlc.narg(expired_before)::timestamptz)
  for update of f)
update forum_posts p set ask_state = 'SKIPPED', ask_skip_reason = sqlc.arg(reason)::text,
       ai_started_at = case when sqlc.arg(clear_started)::bool then null else p.ai_started_at end,
       ai_quota_day = case when sqlc.arg(refund)::bool then null else p.ai_quota_day end
from cur where p.id = cur.post_id
returning p.author_id, cur.old_day::date as old_day;

-- name: AskMarkAnswered :execrows
-- hidden-ok: CAS lúc lưu câu AI: đúng lượt, còn PENDING, bài còn hiện, chưa quá hạn.
update forum_posts set ask_state = 'ANSWERED'
where id = sqlc.arg(id) and ask_attempt_id = sqlc.arg(attempt_id)::uuid and ask_state = 'PENDING'
  and deleted_at is null and hidden_at is null and ask_at >= sqlc.arg(not_expired_after)::timestamptz;

-- name: AskInsertAnswer :one
-- hidden-ok: ghi nội bộ. created_at = clock_timestamp() SAU khi đã khoá câu hỏi (TLR-5); câu AI nằm cùng nhánh với bài được hỏi.
insert into forum_posts (course_id, thread_id, author_id, kind, body, verification_state, citations, confidence, parent_id, reply_to_id, created_at)
values (sqlc.arg(course_id), sqlc.arg(thread_id), null, 'AI', sqlc.arg(body), 'PENDING', sqlc.arg(citations), sqlc.narg(confidence),
        sqlc.arg(parent_id)::uuid, sqlc.arg(reply_to_id)::uuid, clock_timestamp())
returning id;

-- name: AskRecountReplies :exec
-- hidden-ok: đếm lại một truy vấn duy nhất (SRS §5.10, TLR-6), dưới khoá câu hỏi.
update forum_threads t set last_activity_at = now(),
  reply_count = (select count(*) from forum_posts p where p.course_id = t.course_id and p.thread_id = t.id
                  and p.deleted_at is null and p.hidden_at is null and p.verification_state <> 'REJECTED')::int
where t.course_id = sqlc.arg(course_id) and t.id = sqlc.arg(id);

-- name: AskExpiredList :many
-- hidden-ok: worker quét lượt quá hạn của bài CHƯA xoá (bài đã xoá giữ chỗ T-7 không quét lại).
select id, course_id, thread_id, ask_attempt_id as attempt_id from forum_posts
where kind = 'HUMAN' and ask_state = 'PENDING' and deleted_at is null and ask_at < sqlc.arg(expired_before)::timestamptz
order by ask_at, id
limit sqlc.arg(page_limit);
