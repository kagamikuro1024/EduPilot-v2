-- Kho tri thức theo TỪNG câu AI (US-TH-06, SRS FEAT-thread-discussion 5.9): mỗi câu AI của câu hỏi một mục, không chỉ câu mới nhất.
-- Văn bản câu hỏi / tag đọc thô kèm cờ thoát, người gọi dựng dạng TRUNG TÍNH bằng forumbody.Neutral trước khi nạp (5.7); không trả ra ngoài.

-- name: KnowledgeThreadAIPosts :many
-- hidden-ok: nguồn tri thức nội bộ. Mọi câu AI của câu hỏi, kể cả đã loại / ẩn / xoá.
select id from forum_posts where course_id = sqlc.arg(course_id) and thread_id = sqlc.arg(thread_id) and kind = 'AI' order by created_at, id;

-- name: KnowledgeAIPostsRepliedTo :many
-- hidden-ok: nguồn tri thức nội bộ. Các câu AI trả lời bài `reply_to_id` (bài đó bị ẩn, bỏ ẩn, xoá, sửa thì chỉ đồng bộ các câu này).
select id from forum_posts where course_id = sqlc.arg(course_id) and kind = 'AI' and reply_to_id = sqlc.arg(reply_to_id);

-- name: KnowledgePostSources :many
-- hidden-ok: nguồn tri thức nội bộ; trạng thái ẩn / xoá trả kèm để người gọi quyết định nạp hay gỡ.
-- `tagged_*`: bài đã tag `@AI` (chỉ câu AI trong nhánh), NULL khi bài đó không còn hiện với cả lớp (xoá, ẩn, câu AI đã loại): mục chỉ còn tiêu đề (S10).
select p.id as post_id, p.verification_state::text as state, p.body as answer, p.reply_to_id,
       (p.hidden_at is not null or p.deleted_at is not null or t.hidden_at is not null or t.deleted_at is not null)::bool as unavailable,
       t.title, t.body as question, t.body_escaped as question_escaped,
       r.body as tagged_body, r.body_escaped as tagged_escaped
from forum_posts p
join forum_threads t on t.course_id = p.course_id and t.id = p.thread_id
left join forum_posts r on r.course_id = p.course_id and r.thread_id = p.thread_id and r.id = p.reply_to_id
     and r.deleted_at is null and r.hidden_at is null and r.verification_state <> 'REJECTED'
where p.course_id = sqlc.arg(course_id) and p.kind = 'AI' and p.id = any(sqlc.arg(ids)::text[]::uuid[])
order by p.created_at, p.id;
