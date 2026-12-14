\set ON_ERROR_STOP on
\getenv run_id QC_RUN_ID
\getenv fixture_pw QC_PW
\getenv fixture_db QC_PG_DB
\getenv read_pw QC_READ_PASS
BEGIN;
SELECT current_database() = :'fixture_db' AND :'fixture_db' = 'qc_luong_' || :'run_id' AND
       current_user = 'postgres' AND :'run_id' ~ '^[a-z0-9]{8,16}$' AND
       length(:'fixture_pw') >= 12 AND length(:'read_pw') >= 24 AS valid \gset
\if :valid
\else
  SELECT 1/0;
\endif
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

\if :{?no_pdf}
\else
-- F11-B: draft with a stable foreign key for the CONFIRMED scheme. No submission,
-- grading result, publication, snapshot, notification or appeal is seeded.
INSERT INTO assignments(id,course_id,title,description,due_at,submission_code,rubric,created_by)
SELECT pg_temp.fid(w,50),pg_temp.fid(w,10),'QC Bài tường lửa B '||w,
       'Trình bày tác dụng tường lửa và ví dụ một quy tắc lọc.',now()+interval '20 hours','QCB'||w,
       '[{"id":"c1","name":"Đủ ý","max_score":"7","guidance":""},{"id":"c2","name":"Ví dụ hợp lý","max_score":"3","guidance":""}]'::jsonb,pg_temp.fid(w,1)
FROM (VALUES (1440),(375)) x(w);

INSERT INTO grade_schemes(id,course_id,scheme_no,status,confirmed_by,confirmed_at,created_by)
SELECT pg_temp.fid(w,40),pg_temp.fid(w,10),1,'CONFIRMED',pg_temp.fid(w,1),now(),pg_temp.fid(w,1) FROM (VALUES (1440),(375)) x(w);
INSERT INTO gradebooks(course_id) SELECT pg_temp.fid(w,10) FROM (VALUES (1440),(375)) x(w);
INSERT INTO grade_components(id,course_id,scheme_id,key,name,grp,weight,position)
SELECT pg_temp.fid(w,n),pg_temp.fid(w,10),pg_temp.fid(w,40),key,name,grp::grade_group,50,n-41
FROM (VALUES (1440),(375)) x(w) CROSS JOIN (VALUES (41,'weekly','Điểm quá trình thử','QT'),(42,'final','Điểm cuối kỳ thử','CK')) c(n,key,name,grp);
INSERT INTO grade_rules(course_id,scheme_id,kind,applicable,params)
SELECT pg_temp.fid(w,10),pg_temp.fid(w,40),kind::grade_rule_kind,applicable,params::jsonb
FROM (VALUES (1440),(375)) x(w) CROSS JOIN (VALUES
  ('ROUNDING',true,'{"step":"0.01","mode":"HALF_UP"}'),
  ('LETTER_SCALE',true,'{"bands":[{"min":"8.5","letter":"A"},{"min":"8","letter":"B+"},{"min":"0","letter":"F"}]}'),
  ('BONUS',false,'{}'),('PENALTY',false,'{}'),
  ('MISSING_SCORE',true,'{"zero_components":[]}')
) r(kind,applicable,params);
INSERT INTO grade_items(id,course_id,scheme_id,component_id,key,name,source,assignment_id,published_at)
SELECT pg_temp.fid(w,n),pg_temp.fid(w,10),pg_temp.fid(w,40),pg_temp.fid(w,n-2),key,name,
       source::grade_item_source,CASE WHEN n=43 THEN pg_temp.fid(w,50) END,CASE WHEN n=44 THEN now() END
FROM (VALUES (1440),(375)) x(w) CROSS JOIN (VALUES
  (43,'weekly','Cột quá trình thử','ASSIGNMENT'),(44,'final','Cột cuối kỳ thử','MANUAL')
) i(n,key,name,source);
INSERT INTO grade_entries(course_id,item_id,student_id,score,entered_by)
SELECT pg_temp.fid(w,10),pg_temp.fid(w,44),pg_temp.fid(w,3),7.75,pg_temp.fid(w,1)
FROM (VALUES (1440),(375)) x(w);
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

\if :{?no_pdf}
\else
INSERT INTO llm_providers(id,type,name,base_url) VALUES
  ('20000000-0000-7000-8000-000000000101','openai_compatible','qc-pdf-http','http://fake-pdf:8080/v1');
INSERT INTO llm_models(id,provider_id,model,kind,dims) VALUES
  ('20000000-0000-7000-8000-000000000102','20000000-0000-7000-8000-000000000101','qc-pdf-embed','embedding',1536),
  ('20000000-0000-7000-8000-000000000103','20000000-0000-7000-8000-000000000101','qc-pdf-grading','chat',NULL);
INSERT INTO llm_task_routes(task,model_id,fallback_order) VALUES
  ('EMBEDDING','20000000-0000-7000-8000-000000000102',0),
  ('GRADING','20000000-0000-7000-8000-000000000103',0);
\endif

CREATE ROLE qc_read LOGIN NOINHERIT PASSWORD :'read_pw';
GRANT CONNECT ON DATABASE :"fixture_db" TO qc_read;
GRANT USAGE ON SCHEMA public TO qc_read;
\if :{?no_pdf}
GRANT SELECT (course_id, user_id, status, warning) ON enrollments TO qc_read;
GRANT SELECT (course_id, user_id) ON llm_audit TO qc_read;
\else
GRANT SELECT ON documents, content_chunks, llm_audit, submissions, grading_results, grade_appeals,
  final_grade_snapshots, audit_log TO qc_read;
\endif
COMMIT;
