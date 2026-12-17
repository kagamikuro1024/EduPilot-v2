-- Parent only, after an isolated DUE seed receipt on the same PG instance. psql -XAtq -w.
\set ON_ERROR_STOP on
\getenv run QC_RUN_ID
\getenv width QC_ASG_WIDTH
\getenv nonce QC_ASG_NONCE
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '3s';
SELECT current_database() = 'qc' AND current_user = 'postgres' AND inet_client_addr() IS NULL
  AND :'run' ~ '^[0-9a-f]{12}$' AND :'width' IN ('1440','375') AND :'nonce' ~ '^[0-9a-f]{32}$'
  AND (SELECT array_agg(version_id ORDER BY version_id) FILTER (WHERE version_id > 0) =
              array(SELECT v::bigint FROM generate_series(1,32) v WHERE v NOT IN (9,18,23) ORDER BY v)
              AND bool_and(is_applied) FROM goose_db_version) AS scoped \gset
 \if :scoped
 \else
   SELECT 1/0;
\endif
WITH actor AS (
  SELECT u.id FROM users u
  WHERE u.id = ('20000000-0000-7000-8000-' || lpad((:'width'::int * 100 + 3)::text,12,'0'))::uuid
    AND u.email = :'run' || '-' || :'width' || '-a@fixture.invalid'
    AND u.role = 'STUDENT' AND u.status = 'ACTIVE' AND u.email_verified_at IS NOT NULL
), sides AS (
  SELECT v.side, c.id, c.status, e.user_id
  FROM (VALUES ('A',10,'ACTIVE'),('B',11,'ARCHIVED')) AS v(side, n, status)
  JOIN courses c ON c.id = ('20000000-0000-7000-8000-' || lpad((:'width'::int * 100 + v.n)::text,12,'0'))::uuid
    AND c.class_code = 'QL' || :'width' || v.side AND c.status::text = v.status
  JOIN enrollments e ON e.course_id = c.id AND e.role_in_course = 'STUDENT' AND e.status = 'ACTIVE'
  JOIN actor u ON u.id = e.user_id
), marks AS (
  SELECT s.side, s.status, s.id, a.id AS aid, a.title, a.created_at,
    extract(epoch FROM date_trunc('milliseconds', a.due_at)) * 1000 AS due_ms,
    EXISTS (SELECT 1 FROM submissions x
      WHERE x.course_id = s.id AND x.assignment_id = a.id AND x.student_id = s.user_id AND x.match_status = 'MATCHED') AS submitted
  FROM sides s JOIN assignments a ON a.course_id = s.id WHERE a.published_at IS NOT NULL
), courses_oracle AS (
  SELECT s.side, jsonb_build_object('id',s.id,'status',s.status,'rows', coalesce((
    SELECT jsonb_agg(jsonb_build_object('id',m.aid,'title',m.title,'dueMs',m.due_ms::bigint,'submitted',m.submitted)
                     ORDER BY m.created_at DESC, m.aid DESC)
    FROM marks m WHERE m.id = s.id
  ),'[]'::jsonb)) AS course FROM sides s
)
SELECT jsonb_build_object('schema','asg1-db-v1','run',:'run','nonce',:'nonce','width',:'width'::int,
  'actor',(SELECT id FROM actor),
  'asOfMs',(extract(epoch FROM date_trunc('milliseconds',transaction_timestamp()))*1000)::bigint,
  'courses', (SELECT jsonb_object_agg(side,course) FROM courses_oracle))::text;
ROLLBACK;
