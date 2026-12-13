-- US-P8-02 — thư viện của sinh viên: READY + visible_to_students + không ANSWER_KEY, của lớp hoặc được chia sẻ vào lớp.

-- name: LibList :many
-- `q` (≥ 2 ký tự — dưới đó người gọi truyền NULL): khớp tên / tệp / chủ đề (vn_fold, LIKE) HOẶC từ khoá trên đoạn (tsv). snippet = TOÀN BỘ đoạn khớp: ưu tiên đoạn chứa NGUYÊN cụm q (không dấu, gộp khoảng trắng), sau đó theo ord (≤ 800 ký tự); library.snippetAround cắt cửa sổ quanh từ khoá.
select d.id, d.title, d.type, d.filename, d.mime_type, d.category, d.week_no, d.updated_at, d.page_count,
       (d.use_for_rag and exists (select 1 from content_chunks c where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.embedding is not null))::bool as can_ask_ai,
       case when sqlc.narg(q)::text is null then '' else coalesce((
         select regexp_replace(c.text, '\s+', ' ', 'g') from content_chunks c
         where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.tsv @@ vn_bigram_query(sqlc.narg(q)::text) order by (position(vn_fold(regexp_replace(sqlc.narg(q)::text, '\s+', ' ', 'g')) in vn_fold(regexp_replace(c.text, '\s+', ' ', 'g'))) > 0) desc, c.ord limit 1), '') end::text as snippet
from documents d
where (d.course_id = sqlc.arg(course_id) or exists (select 1 from document_courses dc where dc.document_id = d.id and dc.course_id = sqlc.arg(course_id)))
  and d.status = 'READY' and d.visible_to_students and d.type <> 'ANSWER_KEY' and d.category is distinct from 'THREAD_KNOWLEDGE'
  and (sqlc.narg(type)::text is null or d.type::text = sqlc.narg(type)::text)
  and (sqlc.narg(week_no)::int is null or d.week_no = sqlc.narg(week_no)::int)
  and (sqlc.narg(category)::text is null or d.category = sqlc.narg(category)::text)
  and (sqlc.narg(q)::text is null
       or vn_fold(d.title) like '%' || vn_fold(sqlc.narg(q)::text) || '%' escape '\'
       or vn_fold(coalesce(d.filename, '')) like '%' || vn_fold(sqlc.narg(q)::text) || '%' escape '\'
       or vn_fold(coalesce(d.category, '')) like '%' || vn_fold(sqlc.narg(q)::text) || '%' escape '\'
       or exists (select 1 from content_chunks c where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.tsv @@ vn_bigram_query(sqlc.narg(q)::text)))
  and (sqlc.narg(cursor_at)::timestamptz is null or (d.updated_at, d.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
order by d.updated_at desc, d.id desc
limit sqlc.arg(page_limit);

-- name: LibGet :one
select d.id, d.title, d.type, d.filename, d.mime_type, d.size_bytes, d.category, d.week_no, d.updated_at, d.page_count, d.blob_key,
       (d.use_for_rag and exists (select 1 from content_chunks c where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.embedding is not null))::bool as can_ask_ai
from documents d
where d.id = sqlc.arg(id)
  and (d.course_id = sqlc.arg(course_id) or exists (select 1 from document_courses dc where dc.document_id = d.id and dc.course_id = sqlc.arg(course_id)))
  and d.status = 'READY' and d.visible_to_students and d.type <> 'ANSWER_KEY' and d.category is distinct from 'THREAD_KNOWLEDGE';

-- name: LibCountDownload :exec
update documents set download_count = download_count + 1 where id = sqlc.arg(id);

-- name: LibSearchTool :many
-- Cho tool search_library: tối đa 5 tài liệu cùng bộ lọc của danh sách, kèm đoạn khớp đầu tiên (trang).
select d.id, d.title, d.type, d.week_no,
       coalesce((select c.page_no from content_chunks c where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.tsv @@ vn_bigram_query(sqlc.arg(q)::text) order by (position(vn_fold(regexp_replace(sqlc.arg(q)::text, '\s+', ' ', 'g')) in vn_fold(regexp_replace(c.text, '\s+', ' ', 'g'))) > 0) desc, c.ord limit 1), 0)::int as page_no, -- khớp theo tên, chưa có đoạn → 0 (trước đây NULL làm Scan lỗi)
       coalesce((select regexp_replace(c.text, '\s+', ' ', 'g') from content_chunks c where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.tsv @@ vn_bigram_query(sqlc.arg(q)::text) order by (position(vn_fold(regexp_replace(sqlc.arg(q)::text, '\s+', ' ', 'g')) in vn_fold(regexp_replace(c.text, '\s+', ' ', 'g'))) > 0) desc, c.ord limit 1), '')::text as snippet
from documents d
where (d.course_id = sqlc.arg(course_id) or exists (select 1 from document_courses dc where dc.document_id = d.id and dc.course_id = sqlc.arg(course_id)))
  and d.status = 'READY' and d.visible_to_students and d.type <> 'ANSWER_KEY' and d.category is distinct from 'THREAD_KNOWLEDGE'
  and (not sqlc.arg(exclude_exam_papers)::bool or d.type <> 'EXAM_PAPER')
  and (vn_fold(d.title) like '%' || vn_fold(sqlc.arg(q)::text) || '%' escape '\'
       or exists (select 1 from content_chunks c where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.tsv @@ vn_bigram_query(sqlc.arg(q)::text)))
order by d.updated_at desc, d.id desc
limit 5;

-- name: LibTitles :many
-- Danh sách tài liệu sinh viên được thấy (cùng bộ lọc với LibSearchTool), kèm tổng số. Trợ lý trả lời «lớp có những tài liệu nào».
select d.title, d.week_no, count(*) over ()::int as total
from documents d
where (d.course_id = sqlc.arg(course_id) or exists (select 1 from document_courses dc where dc.document_id = d.id and dc.course_id = sqlc.arg(course_id)))
  and d.status = 'READY' and d.visible_to_students and d.type <> 'ANSWER_KEY' and d.category is distinct from 'THREAD_KNOWLEDGE'
  and (not sqlc.arg(exclude_exam_papers)::bool or d.type <> 'EXAM_PAPER')
order by d.week_no nulls first, d.title, d.id
limit sqlc.arg(lim);

-- name: LibRoutingVersion :one
-- Đọc phiên bản của tập tài liệu còn mở ngay trong DB (không chờ document.changed xử lý xong mới thấy ẩn/xoá/chia sẻ).
select c.name, md5(coalesce(string_agg(d.id::text || ':' || extract(epoch from d.updated_at)::text, ',' order by d.id), ''))::text as revision
from courses c
left join lateral (
  select d.id, d.updated_at
  from documents d
  where (d.course_id = c.id or exists (select 1 from document_courses dc where dc.document_id = d.id and dc.course_id = c.id))
    and d.status = 'READY' and d.use_for_rag and d.visible_to_students and d.type <> 'ANSWER_KEY'
    and d.category is distinct from 'THREAD_KNOWLEDGE'
  order by d.week_no nulls last, d.id limit 16
) d on true
where c.id = sqlc.arg(course_id)
group by c.id, c.name;

-- name: LibRoutingScope :many
-- P-11-184: chỉ metadata của tài liệu lớp đang chat mà sinh viên được phép dùng để hỏi.
with docs as (
  select d.id, d.title, d.week_no
  from documents d
  where (d.course_id = sqlc.arg(course_id) or exists (select 1 from document_courses dc where dc.document_id = d.id and dc.course_id = sqlc.arg(course_id)))
    and d.status = 'READY' and d.use_for_rag and d.visible_to_students and d.type <> 'ANSWER_KEY'
    and d.category is distinct from 'THREAD_KNOWLEDGE'
  order by d.week_no nulls last, d.id limit 16
)
select left(d.title, 160)::text as title, coalesce(h.headings, '')::text as headings
from docs d
left join lateral (
  select string_agg(x.heading, ', ' order by x.first_ord) as headings
  from (
    select c.heading, min(c.ord) as first_ord
    from content_chunks c
    where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid]
      and c.audience = 'ALL' and c.embedding is not null and nullif(c.heading, '') is not null
    group by c.heading
    order by min(c.ord), c.heading
    limit 3
  ) x
) h on true
where exists (
  select 1 from content_chunks c
  where c.document_id = d.id and c.course_ids @> array[sqlc.arg(course_id)::uuid] and c.audience = 'ALL' and c.embedding is not null
)
order by d.week_no nulls last, d.id
limit 16;
