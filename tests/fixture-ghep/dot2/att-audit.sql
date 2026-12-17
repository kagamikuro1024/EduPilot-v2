\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout = '4s';
WITH i AS (
  SELECT (:width * 100)::int AS offset_id,
    CASE :'case' WHEN 'ATT-60' THEN 30 WHEN 'ATT-window' THEN 31 WHEN 'ATT-offline' THEN 32 WHEN 'ATT-409' THEN 33 END AS session_no
), pins AS (
  SELECT ('20000000-0000-7000-8000-'||lpad((offset_id+session_no)::text,12,'0'))::uuid AS sid,
         ('20000000-0000-7000-8000-'||lpad((offset_id+10)::text,12,'0'))::uuid AS course,
         ('20000000-0000-7000-8000-'||lpad((offset_id+1)::text,12,'0'))::uuid AS gv,
         ('20000000-0000-7000-8000-'||lpad((offset_id+2)::text,12,'0'))::uuid AS ta
  FROM i
), marks AS (
  SELECT count(*) AS total, count(*) FILTER (WHERE status='ABSENT') AS absent,
    count(*) FILTER (WHERE status='PRESENT') AS present,
    count(*) FILTER (WHERE marked_by=gv AND version=1) AS first_gv,
    count(*) FILTER (WHERE marked_by=ta AND status='EXCUSED' AND version=2) AS excused_ta
  FROM attendance_records JOIN pins ON session_id=sid AND course_id=course
), commits AS (
  SELECT count(*) AS total, count(*) FILTER (WHERE action='complete' AND actor_id=gv) AS done,
    count(*) FILTER (WHERE action='save' AND actor_id=ta) AS saves
  FROM audit_log JOIN pins ON entity='attendance' AND entity_id=sid::text AND course_id=course
)
SELECT current_database()='qc' AND current_user='postgres' AND inet_client_addr() IS NULL
  AND (SELECT CASE WHEN :'case'='ATT-409' THEN
      m.total=1 AND m.excused_ta=1 AND a.total=2 AND a.saves=2 AND s.attendance_done_at IS NULL
    ELSE m.total=30 AND m.absent=2 AND m.present=28 AND m.first_gv=30 AND a.total=1 AND a.done=1
      AND s.attendance_done_at IS NOT NULL AND s.attendance_done_by=p.gv END
  FROM pins p JOIN class_sessions s ON s.id=p.sid AND s.course_id=p.course
    CROSS JOIN marks m CROSS JOIN commits a) AS matched;
COMMIT;
