SELECT json_build_object(
  'doneAt', s.attendance_done_at,
  'doneBy', s.attendance_done_by,
  'marks', COALESCE((SELECT json_agg(json_build_object('studentId', a.student_id, 'status', a.status,
     'version', a.version, 'markedBy', a.marked_by) ORDER BY a.student_id)
     FROM attendance_records a WHERE a.course_id=s.course_id AND a.session_id=s.id), '[]'::json),
  'speaks', COALESCE((SELECT json_agg(json_build_object('id', e.id, 'eventId', e.client_event_id,
      'studentId', e.student_id, 'actorId', e.created_by) ORDER BY e.id)
      FROM participation_events e WHERE e.course_id=s.course_id AND e.session_id=s.id AND e.type='SPEAK'), '[]'::json),
  'completeCount', (SELECT count(*) FROM audit_log a WHERE a.course_id=s.course_id
     AND a.entity='attendance' AND a.entity_id=s.id::text AND a.action='complete')
)
FROM class_sessions s WHERE s.course_id=:'course'::uuid AND s.id=:'session'::uuid;
