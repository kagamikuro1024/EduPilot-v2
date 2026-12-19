-- Truy xuất tất định cho hỏi–đáp (US-P8-01, SRS FEAT-docs-calendar 4.3). MỌI điều kiện (lớp, READY, cờ, audience, không ANSWER_KEY) nằm TRONG từng nhánh,
-- trước ORDER BY … LIMIT: lọc sau khi lấy láng giềng gần nhất sẽ trả thiếu khi 40 láng giềng đầu đều bị cấm.
-- Không có truy vấn nào cho audience 'GRADING' (P7 tạo gói riêng).

-- name: RagVisibleDocs :one
-- Số tài liệu trong danh sách mà sinh viên của lớp còn được truy xuất: cùng điều kiện với RagSearch(student_only).
SELECT count(*) FROM documents d
WHERE d.id = ANY(sqlc.arg(document_ids)::text[]::uuid[])
  AND d.status = 'READY' AND d.use_for_rag AND d.type <> 'ANSWER_KEY' AND d.visible_to_students
  AND EXISTS (SELECT 1 FROM content_chunks c WHERE c.document_id = d.id AND c.course_ids @> ARRAY[sqlc.arg(course_id)::uuid] AND c.audience = 'ALL');

-- name: RagSearch :many
WITH q AS (
    SELECT sqlc.arg(vec)::vector AS v,
           CASE WHEN sqlc.arg(query_text)::text LIKE '%"%' THEN websearch_to_tsquery('simple', vn_fold(normalize(sqlc.arg(query_text)::text, NFC)))
                ELSE vn_bigram_query(sqlc.arg(query_text)::text) END AS t
),
vec AS (
    SELECT c.id, ROW_NUMBER() OVER (ORDER BY c.embedding <=> q.v) AS r
    FROM content_chunks c JOIN documents d ON d.id = c.document_id, q
    WHERE c.course_ids @> ARRAY[sqlc.arg(course_id)::uuid]
      AND d.status = 'READY' AND d.use_for_rag AND d.type <> 'ANSWER_KEY'
      AND (sqlc.arg(student_only)::bool = false OR d.visible_to_students)
      AND c.audience::text = ANY(sqlc.arg(audiences)::text[]) AND c.embedding IS NOT NULL
      AND (cardinality(sqlc.arg(document_ids)::text[]::uuid[]) = 0 OR c.document_id = ANY(sqlc.arg(document_ids)::text[]::uuid[]))
    ORDER BY c.embedding <=> q.v
    LIMIT 40
),
kw AS (
    SELECT c.id, ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.tsv, q.t) DESC) AS r
    FROM content_chunks c JOIN documents d ON d.id = c.document_id, q
    WHERE c.course_ids @> ARRAY[sqlc.arg(course_id)::uuid]
      AND d.status = 'READY' AND d.use_for_rag AND d.type <> 'ANSWER_KEY'
      AND (sqlc.arg(student_only)::bool = false OR d.visible_to_students)
      AND c.audience::text = ANY(sqlc.arg(audiences)::text[]) AND c.embedding IS NOT NULL
      AND (cardinality(sqlc.arg(document_ids)::text[]::uuid[]) = 0 OR c.document_id = ANY(sqlc.arg(document_ids)::text[]::uuid[]))
      AND c.tsv @@ q.t
    ORDER BY ts_rank_cd(c.tsv, q.t) DESC
    LIMIT 40
),
fused AS (
    SELECT x.id, SUM(1.0 / (60 + x.r)) AS s
    FROM (SELECT vec.id, vec.r FROM vec UNION ALL SELECT kw.id, kw.r FROM kw) x
    GROUP BY x.id ORDER BY s DESC LIMIT sqlc.arg(k)
),
-- Chỉ tra một lexeme trên GIN khi có mã. Dừng ở hai đoạn đúng quyền:
-- không chọn bừa nếu mã xuất hiện ở nhiều đoạn.
case_candidates AS (
    SELECT c.id, c.text
    FROM content_chunks c JOIN documents d ON d.id = c.document_id
    WHERE sqlc.arg(case_code)::text <> ''
      AND c.tsv @@ plainto_tsquery('simple', nullif(sqlc.arg(case_code)::text, ''))
      AND c.course_ids @> ARRAY[sqlc.arg(course_id)::uuid]
      AND d.status = 'READY' AND d.use_for_rag AND d.type <> 'ANSWER_KEY'
      AND (sqlc.arg(student_only)::bool = false OR d.visible_to_students)
      AND c.audience::text = ANY(sqlc.arg(audiences)::text[]) AND c.embedding IS NOT NULL
      AND (cardinality(sqlc.arg(document_ids)::text[]::uuid[]) = 0 OR c.document_id = ANY(sqlc.arg(document_ids)::text[]::uuid[]))
    LIMIT 2
),
matched_case AS (
    SELECT m.id FROM case_candidates m
    WHERE (SELECT count(*) FROM case_candidates) = 1
      AND EXISTS (
          SELECT 1 FROM regexp_matches(lower(normalize(m.text, NFC)),
              '\m(?:ca|run|case|phiếu|mẫu|lượt)[[:space:]:#]+([a-z]+[0-9]+)\M(?!-|\.[0-9])', 'g') AS label(parts)
          WHERE label.parts[1] = sqlc.arg(case_code)::text
      )
),
-- Hai ord hai phía của hit gốc, cùng tài liệu và trang. Gộp các hit trỏ vào cùng đoạn.
neighbors AS (
    SELECT n.id, min(abs(n.ord - c.ord)) AS distance, max(f.s) AS seed_score
    FROM fused f JOIN content_chunks c ON c.id = f.id
    JOIN content_chunks n ON n.document_id = c.document_id AND n.page_no = c.page_no
        AND n.ord BETWEEN c.ord - 2 AND c.ord + 2
    JOIN documents d ON d.id = n.document_id
    WHERE n.course_ids @> ARRAY[sqlc.arg(course_id)::uuid]
      AND d.status = 'READY' AND d.use_for_rag AND d.type <> 'ANSWER_KEY'
      AND (sqlc.arg(student_only)::bool = false OR d.visible_to_students)
      AND n.audience::text = ANY(sqlc.arg(audiences)::text[]) AND n.embedding IS NOT NULL
      AND (cardinality(sqlc.arg(document_ids)::text[]::uuid[]) = 0 OR n.document_id = ANY(sqlc.arg(document_ids)::text[]::uuid[]))
      AND NOT EXISTS (SELECT 1 FROM fused seed WHERE seed.id = n.id)
      AND NOT EXISTS (SELECT 1 FROM matched_case mc WHERE mc.id = n.id)
    GROUP BY n.id
    UNION ALL
    -- Ưu tiên phiếu trong cùng ngân sách 4 đoạn / 3200 ký tự, không thay hit chính.
    SELECT mc.id, 0, 0 FROM matched_case mc
    WHERE NOT EXISTS (SELECT 1 FROM fused seed WHERE seed.id = mc.id)
),
neighbor_chars AS (
    SELECT n.*, length(c.text) + coalesce(length(c.heading), 0) + length(d.title) AS chars
    FROM neighbors n JOIN content_chunks c ON c.id = n.id JOIN documents d ON d.id = c.document_id
),
extra AS (
    SELECT id, row_number() OVER priority AS supplemental_order, sum(chars) OVER priority AS chars
    FROM neighbor_chars WHERE chars <= 3200
    WINDOW priority AS (ORDER BY distance, seed_score DESC, id)
    ORDER BY supplemental_order LIMIT 4
),
hits AS (
    SELECT id, s, 0::bigint AS supplemental_order FROM fused
    UNION ALL
    SELECT id, 0::numeric AS s, supplemental_order FROM extra WHERE chars <= 3200
)
SELECT c.id AS chunk_id, c.document_id, d.title, (d.category IS NOT DISTINCT FROM 'THREAD_KNOWLEDGE')::bool AS knowledge,
       -- đoạn tri thức nguồn POST: thread chứa bài AI đã xác nhận (liên kết /threads/{id}); bài ẩn / xoá thì tri thức đã bị gỡ, nên chỉ lọc cho chắc
       coalesce((SELECT p.thread_id FROM knowledge_items k JOIN forum_posts p ON p.id = k.source_id
         WHERE k.chunk_id = c.id AND k.source_type = 'POST' AND p.hidden_at IS NULL AND p.deleted_at IS NULL LIMIT 1), '00000000-0000-0000-0000-000000000000'::uuid)::uuid AS thread_id, -- uuid nil = không phải đoạn POST
       c.ord, c.page_no, c.heading, c.text,
       EXISTS (SELECT 1 FROM matched_case mc WHERE mc.id = c.id) AS case_hit,
       -- Đoạn kề thêm ngữ cảnh, không được nâng cosine dùng cho kiểm phạm vi.
       (CASE WHEN f.supplemental_order = 0 THEN 1 - (c.embedding <=> (SELECT v FROM q)) ELSE 0 END)::float8 AS cosine, f.s::float8 AS score
FROM hits f JOIN content_chunks c ON c.id = f.id JOIN documents d ON d.id = c.document_id
WHERE c.course_ids @> ARRAY[sqlc.arg(course_id)::uuid]
ORDER BY f.supplemental_order, f.s DESC;
