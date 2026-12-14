\set ON_ERROR_STOP on
\getenv fixture_pw QC_LOGIN_PW
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE FUNCTION pg_temp.r2id(p int, n int) RETURNS uuid LANGUAGE SQL IMMUTABLE AS $$
  SELECT ('20000000-0000-7000-8000-' || lpad((p * 1000 + n)::text, 12, '0'))::uuid
$$;
-- Giữ công thức tài khoản r1, nhưng chỉ seed R2: một lớp và ba buổi, không reset giữa hai FE.
INSERT INTO users(id,email,password_hash,full_name,role,student_code,email_verified_at,tracking_notice_ack_at,status)
SELECT ('10000000-0000-7000-8000-' || lpad((:p * 1000 + n)::text,12,'0'))::uuid,
       'p'||:p||'-'||alias||'@fixture.invalid', crypt(:'fixture_pw',gen_salt('bf',4)), name, role::user_role,
       CASE WHEN role='STUDENT' THEN 'FIX'||lpad((:p*100+n)::text,5,'0') END, now(),
       CASE WHEN role='STUDENT' THEN now() END, 'ACTIVE'
FROM (VALUES (1,'gv','Giảng viên Thử','TEACHER'),(2,'ta','Trợ giảng Thử','TA'),
  (3,'a','Sinh viên A','STUDENT'),(4,'b','Sinh viên B','STUDENT')) x(n,alias,name,role);
INSERT INTO courses(id,subject_code,class_code,name,semester,join_code,created_by)
SELECT pg_temp.r2id(:p, :n), 'QC-R2', 'R2'||:p||'T'||:n, 'Điểm danh R2', '2026-2027-HK1', 'RZFXBCD', id
FROM users WHERE email='p'||:p||'-gv@fixture.invalid';
INSERT INTO enrollments(course_id,user_id,role_in_course,status,joined_via,student_code_snapshot)
SELECT pg_temp.r2id(:p,:n),u.id,u.role::text::enrollment_role,'ACTIVE','ADMIN',u.student_code
FROM (VALUES ('gv'),('ta'),('a'),('b')) x(alias)
JOIN users u ON u.email='p'||:p||'-'||x.alias||'@fixture.invalid';
INSERT INTO class_sessions(id,course_id,session_no,starts_at,ends_at,topic)
SELECT pg_temp.r2id(:p,100*s+:n),pg_temp.r2id(:p,:n),s,now()-(20+s)*interval '1 minute',now()+interval '2 hours','Điểm danh đổi bản'
FROM generate_series(1,3) s;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM decision_gates WHERE gate='CHAT_ROUTING' AND NOT enabled)
    OR EXISTS (SELECT 1 FROM course_decision_gates WHERE gate='CHAT_ROUTING' AND enabled) THEN
    RAISE EXCEPTION 'CHAT_ROUTING phải tắt trên fixture R2';
  END IF;
END $$;
COMMIT;
