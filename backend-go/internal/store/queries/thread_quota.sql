-- 0b chưa đổi schema. Giữ nhóm và ngày đã thu cùng giao dịch tạo việc;
-- bản hiện lại vẫn dùng lượt gốc, không phụ thuộc lịch sử hàng đã được dọn.
-- name: ReserveThreadAnswer :exec
-- hidden-ok: ghi nhận nội bộ lượt đã thu, không trả nội dung.
insert into audit_log(course_id, actor_id, entity, entity_id, action, after)
select t.course_id, t.author_id, 'forum_thread', t.id::text, 'thread.answer_reserved',
       jsonb_build_object('version',t.version,'call_group',sqlc.arg(call_group)::text,'day',sqlc.arg(quota_day)::text)
from forum_threads t where t.id = sqlc.arg(id);

-- name: ThreadAnswerReservation :one
select coalesce(after->>'call_group','')::text as call_group, coalesce(after->>'day','')::text as quota_day
from audit_log
where entity = 'forum_thread' and entity_id = sqlc.arg(thread_id)::text and action = 'thread.answer_reserved'
  and (after->>'version')::int <= sqlc.arg(version)::int
order by (after->>'version')::int desc limit 1;
