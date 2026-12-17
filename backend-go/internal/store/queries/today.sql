-- "Hôm nay" (US-P2-11, SRS 4.7). Mỗi truy vấn là TỔNG HỢP cho cả tập lớp của người xem (không N+1).

-- name: TodayViewer :many
-- Người xem và ghi danh ACTIVE / PENDING của chính họ trong lớp còn mở: MỘT truy vấn dựng Viewer (SRS 4.7 "ngân sách truy vấn").
-- Người chưa có lớp ⇒ đúng một dòng với course_id NULL.
select u.email, (u.email_verified_at is not null)::boolean as verified,
       e.course_id, c.class_code, e.role_in_course, e.status, e.status_changed_at,
       coalesce(n.n, 0)::int as unread_n, coalesce(n.newest, 'epoch'::timestamptz)::timestamptz as unread_newest, coalesce(n.link, '')::text as unread_link
from users u
left join enrollments e on e.user_id = u.id and e.status in ('ACTIVE', 'PENDING')
left join courses c on c.id = e.course_id and c.status = 'ACTIVE'
left join lateral (
    -- US-P4-03 STAFF_ANSWER_UNREAD (TLR-14): thông báo TICKET_ANSWERED CHƯA đọc của chính người xem trong lớp; GỘP vào đây để sinh viên giữ ngân sách ≤ 5 truy vấn.
    select count(*) as n, max(created_at) as newest, (array_agg(link order by created_at desc))[1] as link
    from notifications where user_id = u.id and course_id = e.course_id and type = 'TICKET_ANSWERED' and read_at is null
) n on e.status = 'ACTIVE'
where u.id = sqlc.arg(user_id);

-- name: TodayStaffPending :many
-- (epoch = không có.) Mỗi lớp: yêu cầu vào lớp chờ duyệt (không tính chờ xác minh email của roster), cũ nhất, số hàng email chưa khớp MSSV,
-- và (US-PE-03) số câu hỏi PENDING chưa lưu trữ cùng câu cũ nhất — GỘP vào MỘT truy vấn để Hôm nay của Staff giữ ngân sách ≤ 5 truy vấn.
select c.course_id::uuid as course_id,
       coalesce(e.pending, 0)::int as pending,
       coalesce(e.oldest, 'epoch'::timestamptz)::timestamptz as oldest,
       coalesce(e.mismatch, 0)::int as mismatch,
       coalesce(e.mismatch_oldest, 'epoch'::timestamptz)::timestamptz as mismatch_oldest,
       coalesce(q.pending, 0)::int as questions,
       coalesce(q.oldest, 'epoch'::timestamptz)::timestamptz as questions_oldest,
       coalesce(s.exams, '[]'::jsonb)::jsonb as similarity,
       coalesce(w.exams, '[]'::jsonb)::jsonb as exam_work,
       coalesce(f.ai_pending, 0)::int as ai_pending,
       coalesce(f.ai_skipped, 0)::int as ai_skipped,
       coalesce(f.oldest, 'epoch'::timestamptz)::timestamptz as ai_oldest,
       coalesce(k.n_open, 0)::int as tk_open,
       coalesce(k.n_mine, 0)::int as tk_mine,
       coalesce(k.oldest, 'epoch'::timestamptz)::timestamptz as tk_oldest,
       coalesce(k.n_over, 0)::int as tk_over,
       coalesce(u.sessions, '[]'::jsonb)::jsonb as unmarked,
       coalesce(rp.n, 0)::int as reported,
       coalesce(rp.oldest, 'epoch'::timestamptz)::timestamptz as reported_oldest,
       coalesce(cr.sessions, '[]'::jsonb)::jsonb as checkin_review
from unnest(sqlc.arg(course_ids)::text[]::uuid[]) as c(course_id)
left join (
    select course_id,
           (count(*) filter (where warning is null)) as pending,
           min(status_changed_at) filter (where warning is null) as oldest,
           (count(*) filter (where warning = 'EMAIL_MISMATCH')) as mismatch,
           min(status_changed_at) filter (where warning = 'EMAIL_MISMATCH') as mismatch_oldest
    from enrollments
    where course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and role_in_course = 'STUDENT' and status = 'PENDING'
    group by course_id
) e on e.course_id = c.course_id
left join (
    select course_id, count(*) as pending, min(created_at) as oldest
    from question_bank
    where course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and review_status = 'PENDING' and archived_at is null
    group by course_id
) q on q.course_id = c.course_id
left join (
    -- US-PE-07: mỗi bài thi có cặp độ giống gắn cờ còn NEW ở bản chạy MỚI NHẤT (chỉ Giảng viên dùng); GỘP vào cùng truy vấn
    select r.course_id, jsonb_agg(jsonb_build_object('exam_id', r.exam_id, 'title', ex.title, 'n', r.n, 'oldest', r.oldest) order by r.oldest) as exams
    from (
        select sr.course_id, sr.exam_id, count(*) as n, min(sr.created_at) as oldest
        from similarity_reports sr
        where sr.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and sr.flagged and sr.review_state = 'NEW'
          and sr.run_id = (select l.run_id from similarity_reports l where l.course_id = sr.course_id and l.exam_id = sr.exam_id order by l.created_at desc, l.id desc limit 1)
        group by sr.course_id, sr.exam_id
    ) r
    join exams ex on ex.course_id = r.course_id and ex.id = r.exam_id
    group by r.course_id
) s on s.course_id = c.course_id
left join (
    -- US-P4-03 TICKET: ticket OPEN của lớp, số ticket MÌNH đã nhận, và `waiting_since` cũ nhất của OPEN — GỘP vào cùng truy vấn.
    select course_id,
           count(*) filter (where status = 'OPEN') as n_open,
           count(*) filter (where status = 'CLAIMED' and claimed_by = sqlc.arg(user_id)) as n_mine,
           min(waiting_since) filter (where status = 'OPEN') as oldest,
           count(*) filter (where status = 'OPEN' and sla_stage = 2) as n_over
    from escalation_tickets
    where course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and status in ('OPEN', 'CLAIMED')
    group by course_id
) k on k.course_id = c.course_id
left join (
    -- US-PE-08: việc của Staff về bài đã đóng / công bố (lượt chấm lỗi, hoãn công bố, phúc khảo chờ); bài cũ hơn 120 ngày thôi làm việc của hôm nay.
    select e.course_id, jsonb_agg(jsonb_build_object('exam_id', e.id, 'title', e.title, 'hold', e.publish_hold,
        'errors', (select count(distinct a.id) from exam_attempts a join code_submissions cs on cs.course_id = a.course_id and cs.attempt_id = a.id and cs.kind = 'SUBMIT' and cs.status = 'ERROR'
                    where a.course_id = e.course_id and a.exam_id = e.id),
        'ungraded', (select count(*) from exam_attempts a where a.course_id = e.course_id and a.exam_id = e.id and a.status <> 'GRADED'),
        'appeals', (select count(*) from exam_appeals p where p.course_id = e.course_id and p.exam_id = e.id and p.status = 'OPEN'),
        'appeal_oldest', (select min(p.created_at) from exam_appeals p where p.course_id = e.course_id and p.exam_id = e.id and p.status = 'OPEN'))) as exams
    from exams e
    where e.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and e.status in ('CLOSED', 'PUBLISHED') and e.closes_at > now() - interval '120 days'
    group by e.course_id
) w on w.course_id = c.course_id
left join (
    -- US-P3-08 AI_CONFIRM (US-TH-06 AC7, AC8): MỖI bài AI PENDING chưa ẩn / chưa xoá là một việc (kể cả câu AI trong nhánh) + thread ai_state=SKIPPED chưa có bình luận nào của Staff (đếm thread).
    -- Câu hỏi ngoài phạm vi lớp (OUT_OF_SCOPE) không phải việc của Staff (T-8). `oldest` = mốc cũ nhất của chính các việc được đếm: câu AI chờ lâu nhất, hoặc ngày đăng của câu hỏi chưa trả lời được; không lấy ngày đăng câu hỏi của câu AI chờ.
    select t.course_id,
           coalesce(sum(ap.n), 0)::int as ai_pending,
           count(*) filter (where sk.counted)::int as ai_skipped,
           min(least(ap.oldest, case when sk.counted then t.created_at end)) as oldest
    from forum_threads t
    left join lateral (
        select count(*) as n, min(p.created_at) as oldest from forum_posts p
        where p.course_id = t.course_id and p.thread_id = t.id and p.kind = 'AI' and p.verification_state = 'PENDING' and p.deleted_at is null and p.hidden_at is null
    ) ap on true
    cross join lateral (
        select (t.ai_state = 'SKIPPED' and t.ai_skip_reason is distinct from 'OUT_OF_SCOPE' and not exists (
               select 1 from forum_posts hp join enrollments se on se.course_id = hp.course_id and se.user_id = hp.author_id and se.status = 'ACTIVE' and se.role_in_course in ('TEACHER', 'TA')
               where hp.course_id = t.course_id and hp.thread_id = t.id and hp.kind = 'HUMAN' and hp.deleted_at is null and hp.hidden_at is null)) as counted
    ) sk
    where t.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and t.deleted_at is null and t.hidden_at is null
      and (ap.n > 0 or sk.counted)
    group by t.course_id
) f on f.course_id = c.course_id
left join (
    -- US-P5-01 SESSION_UNMARKED: buổi đang diễn ra / vừa kết thúc (≤ grace) chưa hoàn tất điểm danh, tối đa 3 mỗi lớp (mới nhất trước), chỉ lớp ACTIVE — GỘP vào cùng truy vấn (ngân sách ≤ 5).
    select x.course_id, jsonb_agg(jsonb_build_object('id', x.id, 'session_no', x.session_no, 'starts_at', x.starts_at, 'ends_at', x.ends_at, 'room', x.room) order by x.starts_at desc) as sessions
    from (
        select s.course_id, s.id, s.session_no, s.starts_at, s.ends_at, s.room,
               row_number() over (partition by s.course_id order by s.starts_at desc) as rn
        from class_sessions s join courses cc on cc.id = s.course_id and cc.status = 'ACTIVE'
        where s.course_id = any(sqlc.arg(course_ids)::text[]::uuid[])
          and s.attendance_done_at is null
          and s.starts_at <= sqlc.arg(now_at)::timestamptz
          and s.ends_at + (sqlc.arg(grace_secs)::int * interval '1 second') >= sqlc.arg(now_at)::timestamptz
    ) x
    where x.rn <= 3
    group by x.course_id
) u on u.course_id = c.course_id
left join (
    -- US-P4-06 POST_REPORTED: bài có báo cáo OPEN hoặc tự ẩn chờ duyệt (chưa xoá), đếm bài; GỘP vào cùng truy vấn (ngân sách ≤ 5).
    select y.course_id, count(*)::int as n, min(y.at) as oldest
    from (
        select z.course_id, z.target_id, min(z.at) as at
        from (
            select r.course_id, r.target_id, r.created_at as at from post_reports r where r.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and r.status = 'OPEN'
            union all
            select t.course_id, t.id, t.hidden_at from forum_threads t where t.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and t.hidden_at is not null and t.hidden_by is null and t.deleted_at is null
            union all
            select p.course_id, p.id, p.hidden_at from forum_posts p where p.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and p.hidden_at is not null and p.hidden_by is null and p.deleted_at is null
        ) z
        group by z.course_id, z.target_id
    ) y
    group by y.course_id
) rp on rp.course_id = c.course_id
left join (
    -- 10.8 CHECKIN_REVIEW: buổi có cửa sổ điểm danh đã đóng trong `review_days` ngày và còn lượt có cờ chưa bỏ (tối đa 3 mỗi lớp, mới nhất trước) — GỘP vào cùng truy vấn.
    select z.course_id, jsonb_agg(jsonb_build_object('id', z.id, 'session_no', z.session_no, 'flagged', z.flagged, 'closed_at', z.closed_at) order by z.closed_at desc) as sessions
    from (
        select x.course_id, s.id, s.session_no, x.flagged, x.closed_at, row_number() over (partition by x.course_id order by x.closed_at desc) as rn
        from (
            select ck.course_id, ck.session_id, count(*)::int as flagged, max(w.closed_at) as closed_at
            from attendance_checkins ck
            join checkin_windows w on w.course_id = ck.course_id and w.id = ck.window_id and w.closed_at is not null
                 and w.closed_at >= sqlc.arg(now_at)::timestamptz - (sqlc.arg(review_days)::int * interval '1 day')
            where ck.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and cardinality(ck.flags) > 0 and ck.flags_cleared_at is null
            group by ck.course_id, ck.session_id
        ) x join class_sessions s on s.course_id = x.course_id and s.id = x.session_id
    ) z
    where z.rn <= 3
    group by z.course_id
) cr on cr.course_id = c.course_id;

-- name: TodaySetup :many
-- Bốn bước "Thiết lập lớp mới" tự tick theo dữ liệu (SRS 4.7); dismissed = mốc giảng viên bỏ qua.
select c.id as course_id,
       (exists (select 1 from enrollments e where e.course_id = c.id and e.role_in_course = 'STUDENT' and e.status in ('ACTIVE', 'PENDING')))::boolean as share_code,
       (exists (select 1 from documents d where d.course_id = c.id and d.type = 'COURSE_POLICY' and d.status <> 'FAILED' and d.category is distinct from 'THREAD_KNOWLEDGE'))::boolean as policy,
       (exists (select 1 from class_sessions s where s.course_id = c.id))::boolean as sessions,
       ((exists (select 1 from documents d where d.course_id = c.id and d.type <> 'COURSE_POLICY' and d.status <> 'FAILED' and d.category is distinct from 'THREAD_KNOWLEDGE')
        or exists (select 1 from document_courses dc join documents d on d.id = dc.document_id where dc.course_id = c.id and d.status <> 'FAILED' and d.category is distinct from 'THREAD_KNOWLEDGE')))::boolean as documents,
       coalesce(c.settings #>> '{setup,dismissed_at}', '')::text as dismissed
from courses c
where c.id = any(sqlc.arg(course_ids)::text[]::uuid[]);

-- name: TodaySessions :many
-- Buổi học của các lớp trong khoảng [from, to) (chưa kết thúc trước from), cũ → mới.
select s.course_id, c.class_code, c.name as course_name, s.session_no, s.starts_at, s.ends_at, s.room
from class_sessions s
join courses c on c.id = s.course_id
where s.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and s.ends_at > sqlc.arg(from_at)::timestamptz and s.starts_at < sqlc.arg(to_at)::timestamptz
order by s.starts_at, s.id
limit 60;

-- name: TodayNewDocuments :many
-- NEW_DOCUMENT (P-11-122): MỘT truy vấn gộp cho mọi lớp của sinh viên — tài liệu đúng bộ lọc /library (READY, hiện cho sinh viên, không ANSWER_KEY, không THREAD_KNOWLEDGE),
-- vào lớp trong cửa sổ `since`: của lớp (documents.created_at) hoặc chia sẻ vào lớp (document_courses.created_at). Mỗi lớp một dòng, tên + mốc vào lớp mới nhất trước; lọc «đã mở» làm ở Go (khoá Redis).
with ids as (select unnest(sqlc.arg(course_ids)::text[])::uuid as course_id),
d as (
  select x.course_id, x.id, x.title, x.at from (
    select dd.course_id, dd.id, dd.title, dd.created_at as at from documents dd where dd.course_id in (select course_id from ids)
    union all
    select dc.course_id, dd.id, dd.title, dc.created_at from document_courses dc join documents dd on dd.id = dc.document_id
    where dc.course_id in (select course_id from ids) and dd.course_id <> dc.course_id
  ) x
  join documents f on f.id = x.id
  where f.status = 'READY' and f.visible_to_students and f.type <> 'ANSWER_KEY' and f.category is distinct from 'THREAD_KNOWLEDGE' and x.at > sqlc.arg(since)::timestamptz
)
select course_id, array_agg(title order by at desc, id)::text[] as titles, array_agg(at order by at desc, id)::timestamptz[] as ats
from d group by course_id;

-- name: TodayDeadLetters :many
-- DEAD_LETTER (P-11-122): dòng outbox chết trong cửa sổ `since`, gộp theo chủ đề. CHỈ topic, đếm, dead_at mới nhất — KHÔNG đọc payload / last_error (không PII).
select topic, count(*)::int as n, max(dead_at)::timestamptz as latest
from outbox
where dead_at is not null and dead_at > sqlc.arg(since)::timestamptz
group by topic
order by topic;

-- name: TodayAdminProviders :many
-- Nhà cung cấp AI đang bật: lỗi nếu lần kiểm gần nhất thất bại (mạch mở do Scheduler báo thêm).
select id, name, coalesce(last_test_ok, true)::boolean as ok from llm_providers where enabled order by name;

-- name: TodayAdminCoursesNoTeacher :many
select c.id, c.class_code
from courses c
where c.status = 'ACTIVE'
  and not exists (select 1 from enrollments e where e.course_id = c.id and e.role_in_course = 'TEACHER' and e.status = 'ACTIVE')
order by c.class_code, c.id
limit 50;

-- name: TodayAdminExpiredInvites :one
-- Giảng viên / TA được mời, chưa dùng, mọi lời mời còn sống đã hết hạn.
select count(*)::int
from users u
where u.status = 'INVITED' and u.role in ('TEACHER', 'TA')
  and exists (select 1 from auth_tokens t where t.user_id = u.id and t.kind = 'INVITE' and t.used_at is null and t.revoked_at is null and t.expires_at < sqlc.arg(now)::timestamptz)
  and not exists (select 1 from auth_tokens t where t.user_id = u.id and t.kind = 'INVITE' and t.used_at is null and t.revoked_at is null and t.expires_at >= sqlc.arg(now)::timestamptz);

-- name: TodayCourseStaff :many
-- Người bị ảnh hưởng khi lớp đổi: giảng viên + TA đang hoạt động (xoá cache "Hôm nay").
select user_id from enrollments where course_id = sqlc.arg(course_id) and role_in_course in ('TEACHER', 'TA') and status = 'ACTIVE';

-- name: TodayAdminIDs :many
select id from users where role = 'ADMIN' and status = 'ACTIVE';

-- name: TodayUserCourses :many
select course_id from enrollments where user_id = sqlc.arg(user_id) and status in ('ACTIVE', 'PENDING');

-- name: DismissCourseSetup :execrows
-- Ghi mốc bỏ qua một lần; gọi lại không đổi mốc (idempotent). Số dòng = 1 khi VỪA ghi.
update courses
set settings = jsonb_set(settings, '{setup}', coalesce(settings -> 'setup', '{}'::jsonb) || jsonb_build_object('dismissed_at', sqlc.arg(at)::text), true)
where id = sqlc.arg(id) and (settings #>> '{setup,dismissed_at}') is null;

-- name: TodayCourseMembers :many
-- Mọi người đang ở / chờ trong lớp: bị ảnh hưởng khi lớp đổi hoặc lưu trữ.
select user_id from enrollments where course_id = sqlc.arg(course_id) and status in ('ACTIVE', 'PENDING');

-- ===== Buổi học tối thiểu (US-P2-12) =====

-- name: MaxSessionNo :one
select coalesce(max(session_no), 0)::int from class_sessions where course_id = sqlc.arg(course_id);

-- name: SessionNoInRange :one
select exists (select 1 from class_sessions where course_id = sqlc.arg(course_id) and session_no between sqlc.arg(lo)::int and sqlc.arg(hi)::int) as taken;

-- name: ExistingSessionStarts :many
-- Giờ bắt đầu đã có trong lớp (chuỗi RFC 3339 → timestamptz) để bỏ qua buổi trùng.
select starts_at from class_sessions where course_id = sqlc.arg(course_id) and starts_at = any(sqlc.arg(starts)::text[]::timestamptz[]);

-- name: InsertSession :execrows
insert into class_sessions (course_id, session_no, starts_at, ends_at, room)
values (sqlc.arg(course_id), sqlc.arg(session_no), sqlc.arg(starts_at), sqlc.arg(ends_at), sqlc.narg(room))
on conflict (course_id, starts_at) do nothing;

-- name: ListSessions :many
-- Theo starts_at tăng dần; con trỏ = starts_at của dòng cuối trang trước.
select s.id, s.session_no, s.starts_at, s.ends_at, s.room, s.topic, s.version, s.attendance_done_at,
       exists (select 1 from attendance_records a where a.course_id = s.course_id and a.session_id = s.id) as has_attendance
from class_sessions s
where s.course_id = sqlc.arg(course_id) and (sqlc.narg(after)::timestamptz is null or s.starts_at > sqlc.narg(after)::timestamptz)
order by s.starts_at
limit sqlc.arg(lim);

-- name: TodayStudentFeed :many
-- Sinh viên: buổi học (như TodaySessions) VÀ tối đa 3 phiên chat RIÊNG của CHÍNH người xem có ≥ 1 tin trong 7 ngày, chưa xoá, mới nhất trước
-- (US-P3-08 AC3) trong MỘT truy vấn để giữ ngân sách ≤ 5 truy vấn. `kind` = 'S' (buổi học) | 'C' (phiên chat). `self_checkin` (buổi học): lớp bật điểm danh bằng mã — nguồn cờ `checkin_link` (P-11-137), không thêm truy vấn.
select * from (
  (select 'S'::text as kind, s.course_id, c.class_code, c.name as course_name, s.session_no, s.starts_at, s.ends_at, s.room, null::uuid as chat_id, ''::text as chat_title,
          coalesce((c.settings -> 'attendance' ->> 'self_checkin')::boolean, false)::boolean as self_checkin
   from class_sessions s join courses c on c.id = s.course_id
   where s.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and s.ends_at > sqlc.arg(from_at)::timestamptz and s.starts_at < sqlc.arg(to_at)::timestamptz
   order by s.starts_at, s.id limit 60)
  union all
  (select 'C'::text, ch.course_id, c.class_code, ''::text, 0, ch.last_message_at, ch.last_message_at, null::text, ch.id, coalesce(ch.title, '')::text, false::boolean
   from chat_sessions ch join courses c on c.id = ch.course_id
   where ch.user_id = sqlc.arg(user_id) and ch.course_id = any(sqlc.arg(course_ids)::text[]::uuid[]) and ch.channel = 'PRIVATE' and ch.deleted_at is null
     and ch.last_message_at >= sqlc.arg(since)::timestamptz
     and exists (select 1 from chat_messages m where m.session_id = ch.id and m.course_id = ch.course_id)
   order by ch.last_message_at desc, ch.id desc limit 3)
) f order by f.kind, case when f.kind = 'S' then f.starts_at end, f.starts_at desc;

-- name: TodayAdminStalled :many
-- US-P4-05 AC6 COURSE_TICKETS_STALLED (bậc 45, ADMIN): thông báo CHƯA đọc của chính Admin, mỗi lớp lấy cái mới nhất; chỉ mã lớp + số lượng (không nội dung ticket).
select n.course_id::uuid as course_id, c.class_code, max(n.title)::text as title, max(n.created_at)::timestamptz as newest
from notifications n join courses c on c.id = n.course_id
where n.user_id = sqlc.arg(user_id) and n.type = 'COURSE_TICKETS_STALLED' and n.read_at is null
group by n.course_id, c.class_code;

-- ===== Lịch buổi học: sửa / huỷ một buổi (US-P5-01) =====

-- name: LockSession :one
-- Khoá dòng buổi (tuần tự hoá với lưu điểm danh cùng buổi); chỉ thấy buổi của đúng lớp.
select * from class_sessions where course_id = sqlc.arg(course_id) and id = sqlc.arg(id) for update;

-- name: UpdateSession :one
update class_sessions
set starts_at = sqlc.arg(starts_at), ends_at = sqlc.arg(ends_at), room = sqlc.narg(room), topic = sqlc.narg(topic), version = version + 1
where course_id = sqlc.arg(course_id) and id = sqlc.arg(id) and version = sqlc.arg(version)
returning *;

-- name: SessionHasAttendance :one
select exists (select 1 from attendance_records where course_id = sqlc.arg(course_id) and session_id = sqlc.arg(session_id)) as has;

-- name: DeleteSession :execrows
delete from class_sessions where course_id = sqlc.arg(course_id) and id = sqlc.arg(id);
