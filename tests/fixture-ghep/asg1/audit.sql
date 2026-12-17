\set ON_ERROR_STOP on
\getenv width QC_ASG_WIDTH
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '3s';
WITH scope AS (
  SELECT ('20000000-0000-7000-8000-'||lpad((:'width'::int*100+n)::text,12,'0'))::uuid AS id
  FROM (VALUES (10),(11)) AS v(n)
), rows AS (
  SELECT 'assignment' AS t, a.id, to_jsonb(a) AS body FROM assignments a JOIN scope c ON a.course_id=c.id
  UNION ALL SELECT 'enrollment', e.id, to_jsonb(e) FROM enrollments e JOIN scope c ON e.course_id=c.id
  UNION ALL SELECT 'submission', s.id, to_jsonb(s) FROM submissions s JOIN scope c ON s.course_id=c.id
  UNION ALL SELECT 'grading', g.id, to_jsonb(g) FROM grading_results g JOIN scope c ON g.course_id=c.id
  UNION ALL SELECT 'course', c.id, to_jsonb(c) FROM courses c JOIN scope s ON c.id=s.id
)
SELECT encode(digest(coalesce(jsonb_agg(body ORDER BY t,id)::text,'[]'),'sha256'),'hex')
       ||'|'||(SELECT count(*) FROM llm_audit)::text
       ||'|'||((SELECT count(*) FROM decision_gates WHERE gate='CHAT_ROUTING' AND enabled)
              +(SELECT count(*) FROM course_decision_gates WHERE gate='CHAT_ROUTING' AND enabled))::text
FROM rows
WHERE current_database()='qc' AND current_user='postgres' AND inet_client_addr() IS NULL AND :'width' IN ('375','1440')
HAVING count(*)>0;
ROLLBACK;
