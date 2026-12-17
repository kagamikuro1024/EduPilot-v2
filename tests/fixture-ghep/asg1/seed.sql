\set ON_ERROR_STOP on
\getenv run_id QC_RUN_ID
\getenv fixture_pw QC_LOGIN_PW
\getenv cell QC_DOT2_CELL
BEGIN;
SELECT current_database()='qc' AND current_user='postgres' AND inet_client_addr() IS NULL
  AND :'run_id' ~ '^[0-9a-f]{12}$' AND :'fixture_pw' ~ '^[0-9a-f]{48}$' AND :'cell' IN ('ATT','SET','DUE') AS scoped \gset
\if :scoped
\else
  SELECT 1/0;
\endif
SELECT array_agg(version_id ORDER BY version_id) FILTER (WHERE version_id > 0) =
       array(SELECT n::bigint FROM generate_series(1,32) n WHERE n NOT IN (9,18,23) ORDER BY n)
  AND bool_and(is_applied) AS schema_ready FROM goose_db_version \gset
\if :schema_ready
\else
  SELECT 1/0;
\endif
SELECT NOT EXISTS (SELECT FROM users) AND NOT EXISTS (SELECT FROM courses)
  AND NOT EXISTS (SELECT FROM enrollments) AND NOT EXISTS (SELECT FROM assignments)
  AND NOT EXISTS (SELECT FROM class_sessions) AND NOT EXISTS (SELECT FROM submissions)
  AND NOT EXISTS (SELECT FROM attendance_records) AND NOT EXISTS (SELECT FROM llm_audit)
  AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname='qc_read') AS clean \gset
\if :clean
\else
  SELECT 1/0;
\endif
DO $$
DECLARE decision_id uuid;
BEGIN
  SELECT id INTO decision_id FROM llm_providers
  WHERE type='decision' AND name='Quyết định' AND enabled
    AND base_url IS NULL AND api_key_enc IS NULL AND version=1;
  IF decision_id IS NULL OR (SELECT count(*) FROM llm_providers) <> 1
    OR (SELECT count(*) FROM llm_models) <> 2
    OR NOT EXISTS (SELECT 1 FROM llm_models WHERE provider_id=decision_id AND kind='decision'
        AND model='decision-fake' AND enabled AND dims IS NULL AND price_in=0 AND price_out=0)
    OR NOT EXISTS (SELECT 1 FROM llm_models WHERE provider_id=decision_id AND kind='decision'
        AND model='gemini-decision-1' AND NOT enabled AND dims IS NULL AND price_in=2600 AND price_out=0)
    OR (SELECT count(*) FROM decision_gates WHERE NOT enabled AND version=1 AND updated_by IS NULL
        AND (gate,threshold,timeout_ms) IN (('THREADS_PRECHECK',0.050,800),('INJECTION_FLAG',0.500,3000),('CHAT_ROUTING',0.950,800))) <> 3
    OR EXISTS (SELECT 1 FROM course_decision_gates)
    OR EXISTS (SELECT 1 FROM llm_task_routes) THEN
    RAISE EXCEPTION 'Tuyến hoặc cổng khác baseline migration 00020';
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE FUNCTION pg_temp.fid(width int, n int) RETURNS uuid LANGUAGE SQL IMMUTABLE AS $$
  SELECT ('20000000-0000-7000-8000-' || lpad((width * 100 + n)::text, 12, '0'))::uuid
$$;

INSERT INTO users(id,email,password_hash,full_name,role,student_code,email_verified_at,status)
SELECT pg_temp.fid(w,n), :'run_id'||'-'||w||'-'||alias||'@fixture.invalid',
       crypt(:'fixture_pw', gen_salt('bf', 4)), full_name, role::user_role,
       CASE WHEN role='STUDENT' THEN 'F'||lpad(w::text,4,'0')||n END, now(), 'ACTIVE'
FROM (VALUES (1440),(375)) widths(w) CROSS JOIN (VALUES
  (1,'gv','Giảng viên tổng hợp','TEACHER'), (2,'ta','Trợ giảng tổng hợp','TA'),
  (3,'a','Sinh viên tổng hợp A','STUDENT'), (4,'b','Sinh viên tổng hợp B','STUDENT'),
  (5,'ngoai','Sinh viên ngoài lớp','STUDENT'), (6,'admin','Quản trị tổng hợp','ADMIN')
) actors(n,alias,full_name,role);

INSERT INTO courses(id,subject_code,class_code,name,semester,join_code,created_by,allow_study_time_opt_out)
SELECT pg_temp.fid(w,n), 'QC-DS', 'QL'||w||side, name, '2026-2027-HK1', join_code, pg_temp.fid(w,1), false
FROM (VALUES (1440,10,'A','Lớp luồng chính','FTAH23K'), (1440,11,'B','Lớp đối chứng','FTBH23K'),
             (375,10,'A','Lớp luồng chính','FTAM23K'), (375,11,'B','Lớp đối chứng','FTBM23K')) x(w,n,side,name,join_code);
INSERT INTO enrollments(course_id,user_id,role_in_course,status,joined_via,student_code_snapshot)
SELECT pg_temp.fid(w,c), u.id, u.role::text::enrollment_role, 'ACTIVE', 'ADMIN', u.student_code
FROM (VALUES (1440),(375)) widths(w) CROSS JOIN (VALUES (10),(11)) courses(c)
CROSS JOIN (VALUES (1),(2),(3),(4)) roles(n) JOIN users u ON u.id=pg_temp.fid(w,n)
WHERE c = 11 OR n <> 4;

\getenv run QC_RUN_ID
\getenv pw QC_LOGIN_PW
SELECT :'cell'='ATT' AS att, :'cell'='SET' AS settings \gset
\if :att
INSERT INTO users(id,email,password_hash,full_name,role,student_code,email_verified_at,status)
SELECT pg_temp.fid(w,n), :'run'||'-'||w||'-att'||n||'@fixture.invalid', crypt(:'pw',gen_salt('bf',4)),
       'Sinh viên điểm danh '||n, 'STUDENT','QC'||w||n,now(),'ACTIVE'
FROM (VALUES (375),(1440)) widths(w) CROSS JOIN generate_series(60,87) n;
INSERT INTO enrollments(course_id,user_id,role_in_course,status,joined_via,student_code_snapshot)
SELECT pg_temp.fid(w,10),u.id,'STUDENT','ACTIVE','ADMIN',u.student_code
FROM (VALUES (375),(1440)) widths(w) CROSS JOIN (SELECT 4 AS n UNION ALL SELECT generate_series(60,87)) a
JOIN users u ON u.id=pg_temp.fid(w,n);
UPDATE courses SET settings=jsonb_set(settings,'{attendance}',
       '{"self_checkin":true,"rotate_seconds":10,"late_after_min":15,"require":"WEB","geo_check":false}'::jsonb)
WHERE id IN (pg_temp.fid(375,10),pg_temp.fid(1440,10));
INSERT INTO class_sessions(id,course_id,session_no,starts_at,ends_at,topic)
SELECT pg_temp.fid(w,29+n),pg_temp.fid(w,10),n,now()-n*interval '5 minutes',now()+interval '60 minutes','QC điểm danh 30'
FROM (VALUES (375),(1440)) v(w) CROSS JOIN generate_series(1,4) n;
-- The 409 case must not silently use another session or fall back to the first row.
SELECT count(*)=2 AS conflict_sessions_ready FROM class_sessions
WHERE session_no=4 AND (id,course_id) IN
  ((pg_temp.fid(375,33),pg_temp.fid(375,10)),(pg_temp.fid(1440,33),pg_temp.fid(1440,10))) \gset
\if :conflict_sessions_ready
\else
  SELECT 1/0;
\endif
\elif :settings
INSERT INTO users(id,email,password_hash,full_name,role,email_verified_at,status)
SELECT pg_temp.fid(w,7), :'run'||'-'||w||'-gv2@fixture.invalid',crypt(:'pw',gen_salt('bf',4)), 'Giảng viên đối chứng','TEACHER',now(),'ACTIVE'
FROM (VALUES (375),(1440)) v(w);
INSERT INTO enrollments(course_id,user_id,role_in_course,status,joined_via)
SELECT pg_temp.fid(w,10),pg_temp.fid(w,7),'TEACHER','ACTIVE','ADMIN' FROM (VALUES (375),(1440)) v(w);
\else
UPDATE courses SET status='ARCHIVED',archived_at=now(),join_enabled=false
WHERE id IN (pg_temp.fid(375,11),pg_temp.fid(1440,11));
INSERT INTO assignments(id,course_id,title,description,due_at,submission_code,rubric,created_by,published_at)
SELECT pg_temp.fid(w,k),pg_temp.fid(w,c),title,'Bài tập tổng hợp, không có bài nộp.',now()+d,'DUE'||w||k,
       '[{"id":"c1","name":"Kiểm tra giờ","max_score":"10","guidance":""}]'::jsonb,pg_temp.fid(w,1),now()
FROM (VALUES (375),(1440)) widths(w) CROSS JOIN (VALUES
   (70,10,'QC Hạn thay đổi',interval '2 days'),(71,10,'QC Hòa hạn thứ hai',interval '2 days'),
   (72,11,'QC Hạn lớp lưu trữ',interval '2 days'),(69,10,'QC Hạn gần hơn ở trang 2',interval '47 hours')) items(k,c,title,d);
INSERT INTO assignments(id,course_id,title,due_at,submission_code,created_by,published_at)
SELECT pg_temp.fid(w,k),pg_temp.fid(w,10),'QC Bài cũ '||k,now()-interval '2 days','OLD'||w||k,pg_temp.fid(w,1),now()-interval '3 days'
FROM (VALUES (375),(1440)) widths(w) CROSS JOIN generate_series(200,248) k;
\endif

SELECT (SELECT count(*) FROM courses)=4 AND CASE :'cell'
  WHEN 'ATT' THEN (SELECT count(*) FROM users)=68 AND (SELECT count(*) FROM class_sessions)=8
    AND NOT EXISTS (SELECT FROM courses WHERE id IN (pg_temp.fid(375,10),pg_temp.fid(1440,10))
                    AND settings #>> '{attendance,self_checkin}' IS DISTINCT FROM 'true')
    AND (SELECT count(*) FROM enrollments WHERE role_in_course='STUDENT' AND course_id IN (pg_temp.fid(375,10),pg_temp.fid(1440,10)))=60
  WHEN 'SET' THEN (SELECT count(*) FROM users)=14
    AND (SELECT count(*) FROM courses WHERE version=1)=4
    AND (SELECT count(*) FROM enrollments WHERE role_in_course='TEACHER' AND user_id IN (pg_temp.fid(375,7),pg_temp.fid(1440,7)))=2
  WHEN 'DUE' THEN (SELECT count(*) FROM assignments)=106
    AND (SELECT count(*) FROM courses WHERE status='ARCHIVED' AND id IN (pg_temp.fid(375,11),pg_temp.fid(1440,11)))=2
    AND (SELECT count(*) FROM assignments WHERE id IN (pg_temp.fid(375,69),pg_temp.fid(1440,69),pg_temp.fid(375,71),pg_temp.fid(1440,71)))=4
  ELSE false END AS seeded \gset
\if :seeded
\else
  SELECT 1/0;
\endif
COMMIT;
SELECT 'DOT2_SEEDED_'||:'cell';
