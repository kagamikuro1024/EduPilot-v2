-- Giữ nhóm và ngày đã thu cùng giao dịch tạo việc;
-- bản hiện lại vẫn dùng lượt gốc, không phụ thuộc lịch sử hàng đã được dọn.
-- name: ReserveThreadAnswer :exec
-- hidden-ok: ghi nhận nội bộ lượt đã thu, không trả nội dung.
with reserved as (
 update forum_threads set ai_quota_day=to_date(nullif(sqlc.arg(quota_day)::text,''),'YYYYMMDD'), ai_started_at=null
 where forum_threads.id=sqlc.arg(id) returning forum_threads.id, forum_threads.course_id, forum_threads.author_id, forum_threads.version
)
insert into audit_log(course_id, actor_id, entity, entity_id, action, after)
select t.course_id, t.author_id, 'forum_thread', t.id::text, 'thread.answer_reserved',
       jsonb_build_object('version',t.version,'call_group',sqlc.arg(call_group)::text,'day',sqlc.arg(quota_day)::text)
from reserved t;

-- name: ThreadAnswerReservation :one
select coalesce(after->>'call_group','')::text as call_group, coalesce(after->>'day','')::text as quota_day
from audit_log
where entity = 'forum_thread' and entity_id = sqlc.arg(thread_id)::text and action = 'thread.answer_reserved'
  and (after->>'version')::int <= sqlc.arg(version)::int
order by (after->>'version')::int desc limit 1;

-- name: ThreadAnswerChanges :one
-- Chỉ tra khi version đổi trong lúc sinh; không dùng bản cũ sau bỏ ẩn (S09).
select coalesce(bool_or(action in ('thread.answer_reopened','thread.answer_reserved')),false)::bool as replaced,
 coalesce(bool_or(action='thread.answer_regenerate' and after->>'job'=sqlc.arg(job)::text
    and (after->>'version')::int <= sqlc.arg(version)::int),false)::bool as regenerated
from audit_log where entity='forum_thread' and entity_id=sqlc.arg(thread_id)::text
 and ((action in ('thread.answer_reopened','thread.answer_reserved') and (after->>'version')::int > sqlc.arg(version)::int)
      or action='thread.answer_regenerate');
