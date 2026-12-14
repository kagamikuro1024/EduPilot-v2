\set ON_ERROR_STOP on
\getenv fixture_pw QC_LOGIN_PW
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE FUNCTION pg_temp.qid(p int, n int) RETURNS uuid LANGUAGE SQL IMMUTABLE AS $$
  SELECT ('10000000-0000-7000-8000-' || lpad((p * 1000 + n)::text, 12, '0'))::uuid
$$;

-- Rig sáu đường không chấm onboarding. Ca chấm onboarding phải dùng người chưa ack và bấm thật.
INSERT INTO users(id,email,password_hash,full_name,role,student_code,email_verified_at,tracking_notice_ack_at,status)
SELECT pg_temp.qid(p,n), 'p'||p||'-'||alias||'@fixture.invalid', crypt(:'fixture_pw',gen_salt('bf',4)), name, role::user_role,
       CASE WHEN role='STUDENT' THEN 'FIX'||lpad((p*100+n)::text,5,'0') END, now(),
       CASE WHEN role='STUDENT' THEN now() END, 'ACTIVE'
FROM generate_series(0,2) p CROSS JOIN (VALUES (1,'gv','Giảng viên Thử','TEACHER'),(2,'ta','Trợ giảng Thử','TA'),
  (3,'a','Sinh viên A','STUDENT'),(4,'b','Sinh viên B','STUDENT'),(5,'ngoai','Sinh viên ngoài lớp','STUDENT')) x(n,alias,name,role);

-- Ca 01 đổi 0.60 → 0.65; 00012 đã đổi DEFAULT hệ thống sang 0.80.
INSERT INTO courses(id,subject_code,class_code,name,semester,join_code,created_by,version,allow_study_time_opt_out,escalation_threshold)
SELECT pg_temp.qid(p,n),'QC-DS','QC'||p||side,name,'2026-2027-HK1','QCFX'||substr('ABCDEF',p*2+n-9,1)||'23',pg_temp.qid(p,1),10,false,0.60
FROM generate_series(0,2) p CROSS JOIN (VALUES (10,'A','Lớp chính tổng hợp'),(11,'B','Lớp không có tài liệu')) x(n,side,name);
INSERT INTO enrollments(course_id,user_id,role_in_course,status,joined_via,student_code_snapshot)
SELECT c.id,u.id,u.role::text::enrollment_role,'ACTIVE','ADMIN',u.student_code
FROM generate_series(0,2) p CROSS JOIN generate_series(10,11) cid CROSS JOIN generate_series(1,4) uid
JOIN users u ON u.id=pg_temp.qid(p,uid) JOIN courses c ON c.id=pg_temp.qid(p,cid);

INSERT INTO class_sessions(id,course_id,session_no,starts_at,ends_at,topic)
SELECT pg_temp.qid(p,n),pg_temp.qid(p,10),n-19,now()+shift,now()+shift+interval '2 hours','Điểm danh tổng hợp'
FROM generate_series(0,2) p CROSS JOIN (VALUES (20,interval '-20 minutes'),(21,interval '1 day')) x(n,shift);

INSERT INTO calendar_events(id,course_id,type,title,starts_at,ends_at,created_by)
SELECT pg_temp.qid(p,200+i),pg_temp.qid(p,10),'OTHER','Mốc ghép '||lpad(i::text,3,'0'),now()+interval '1 hour',now()+interval '2 hours',pg_temp.qid(p,1)
FROM generate_series(0,2) p CROSS JOIN generate_series(1,105) i;
INSERT INTO calendar_events(course_id,type,title,starts_at,created_by)
SELECT pg_temp.qid(p,11),'OTHER','Mốc ở lớp đối chứng',now()+interval '1 hour',pg_temp.qid(p,1) FROM generate_series(0,2) p;

INSERT INTO documents(id,course_id,title,status,visible_to_students,use_for_rag,page_count,uploaded_by)
SELECT pg_temp.qid(p,30),pg_temp.qid(p,10),'Tài liệu tổng hợp về cây nhị phân', 'READY',true,true,1,pg_temp.qid(p,1)
FROM generate_series(0,2) p;

INSERT INTO grade_schemes(id,course_id,scheme_no,status,confirmed_by,confirmed_at,created_by)
SELECT pg_temp.qid(p,40),pg_temp.qid(p,10),1,'CONFIRMED',pg_temp.qid(p,1),now(),pg_temp.qid(p,1) FROM generate_series(0,2) p;
INSERT INTO gradebooks(course_id) SELECT pg_temp.qid(p,10) FROM generate_series(0,2) p;
INSERT INTO grade_components(id,course_id,scheme_id,key,name,grp,weight,position)
SELECT pg_temp.qid(p,n),pg_temp.qid(p,10),pg_temp.qid(p,40),key,name,grp::grade_group,50,n-41
FROM generate_series(0,2) p CROSS JOIN (VALUES (41,'weekly','Điểm quá trình thử','QT'),(42,'final','Điểm cuối kỳ thử','CK')) x(n,key,name,grp);
-- Cùng bộ luật của readyDraft (#146); CONFIRMED không tự nhận mặc định.
INSERT INTO grade_rules(course_id,scheme_id,kind,applicable,params)
SELECT pg_temp.qid(p,10),pg_temp.qid(p,40),kind::grade_rule_kind,applicable,params::jsonb
FROM generate_series(0,2) p CROSS JOIN (VALUES
  ('BONUS',false,'{}'),
  ('PENALTY',false,'{}'),
  ('ROUNDING',true,'{"step":"0.5","mode":"HALF_UP"}'),
  ('LETTER_SCALE',true,'{"bands":[{"min":"8.5","letter":"A"},{"min":"7","letter":"B"},{"min":"5.5","letter":"C"},{"min":"4","letter":"D"},{"min":"0","letter":"F"}]}')
) x(kind,applicable,params);
INSERT INTO grade_items(id,course_id,scheme_id,component_id,key,name,published_at)
SELECT pg_temp.qid(p,n),pg_temp.qid(p,10),pg_temp.qid(p,40),pg_temp.qid(p,n-2),key,name,NULL
FROM generate_series(0,2) p CROSS JOIN (VALUES (43,'weekly','Cột quá trình thử'),(44,'final','Cột cuối kỳ thử')) x(n,key,name);
INSERT INTO grade_entries(course_id,item_id,student_id,score,entered_by)
SELECT pg_temp.qid(p,10),pg_temp.qid(p,item),pg_temp.qid(p,student),score,pg_temp.qid(p,1)
FROM generate_series(0,2) p CROSS JOIN (VALUES (43,3,7.77),(43,4,6.66),(44,3,8.25),(44,4,4.50)) x(item,student,score);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM decision_gates WHERE gate='CHAT_ROUTING' AND NOT enabled)
    OR EXISTS (SELECT 1 FROM course_decision_gates WHERE gate='CHAT_ROUTING' AND enabled) THEN
    RAISE EXCEPTION 'CHAT_ROUTING không tắt hoàn toàn trên fixture mới';
  END IF;
END $$;
-- vector.go nối INSERT content_chunks rồi COMMIT trong cùng phiên psql.
