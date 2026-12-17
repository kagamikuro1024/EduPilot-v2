// Package seedtool: việc của seed sprint 7 mà API không làm được: ghi thời gian QUÁ KHỨ (FEAT-crm-360 SRS 4.10) và lịch sử chat không tự mở ticket (chat.go).
// Chỉ gọi từ `gateway admin …` và chỉ khi APP_ENV nằm trong danh sách cho phép (xem cmd/gateway/seedcmd.go). Không đổi nội dung nghiệp vụ có sẵn.
package seedtool

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ict = time.FixedZone("Asia/Ho_Chi_Minh", 7*3600) //nolint:gochecknoglobals // múi giờ cố định, bất biến

// areas là năm khu vực đo của `study_time_daily` (CHECK ở 00015).
var areas = [...]string{"CHAT", "THREADS", "PRACTICE", "LIBRARY", "CALENDAR"} //nolint:gochecknoglobals // hằng

// CourseID tìm lớp theo mã lớp.
func CourseID(ctx context.Context, pool *pgxpool.Pool, classCode string) (uuid.UUID, error) {
	var id uuid.UUID
	err := pool.QueryRow(ctx, `select id from courses where class_code = $1`, classCode).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, fmt.Errorf("không có lớp %q", classCode)
	}
	return id, err
}

// StudyPlan là số phút mỗi tuần của một sinh viên; `Weeks` ghi đè từng tuần (khoá "1".."N", 1 = tuần xa nhất của khoảng, N = tuần hiện tại).
type StudyPlan struct {
	MinutesPerWeek int            `json:"minutes_per_week"`
	Weeks          map[string]int `json:"weeks"`
}

// StudyProfile là `seed/study_profile.json`: `default` cho mọi sinh viên ACTIVE, `students` ghi đè theo email.
type StudyProfile struct {
	Default  StudyPlan            `json:"default"`
	Students map[string]StudyPlan `json:"students"`
}

// ParseProfile đọc JSON; khoá lạ bị từ chối để lỗi chính tả không âm thầm thành "mặc định".
func ParseProfile(raw []byte) (StudyProfile, error) {
	var p StudyProfile
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&p); err != nil {
		return p, fmt.Errorf("study_profile: %w", err)
	}
	return p, nil
}

func (p StudyProfile) minutes(email string, week int) int {
	plan, ok := p.Students[email]
	base := p.Default.MinutesPerWeek
	if ok && plan.MinutesPerWeek > 0 {
		base = plan.MinutesPerWeek
	}
	key := fmt.Sprint(week)
	if v, has := p.Default.Weeks[key]; has {
		base = v
	}
	if ok {
		if v, has := plan.Weeks[key]; has {
			base = v
		}
	}
	return base
}

type studyRow struct {
	student uuid.UUID
	day     time.Time
	area    string
	seconds int
}

// monday trả 00:00 thứ Hai (giờ Việt Nam) của tuần chứa t.
func monday(t time.Time) time.Time {
	l := t.In(ict)
	d := time.Date(l.Year(), l.Month(), l.Day(), 0, 0, 0, 0, time.UTC)
	return d.AddDate(0, 0, -((int(d.Weekday()) + 6) % 7))
}

// studyRows dựng các dòng của một sinh viên: tuần `n` (1..weeks) có `minutes` phút, chia đều cho các ngày đã trôi qua (tuần hiện tại: chỉ tới hôm nay, số phút nhân tỉ lệ),
// mỗi ngày 1–3 khu vực luân phiên. Tổng giây mỗi tuần = đúng `minutes × 60` (× tỉ lệ) nên `floor(Σ/60)` đúng số phút.
func studyRows(student uuid.UUID, email string, p StudyProfile, weeks int, now time.Time) []studyRow {
	cur := monday(now)
	today := time.Date(now.In(ict).Year(), now.In(ict).Month(), now.In(ict).Day(), 0, 0, 0, 0, time.UTC)
	var out []studyRow
	for n := 1; n <= weeks; n++ {
		minutes := p.minutes(email, n)
		if minutes <= 0 {
			continue
		}
		start := cur.AddDate(0, 0, -7*(weeks-n))
		days := 7
		if n == weeks {
			days = int(today.Sub(start).Hours()/24) + 1
		}
		total := minutes * 60 * days / 7
		for d := range days {
			sec := total / days
			if d < total%days {
				sec++
			}
			if sec == 0 {
				continue
			}
			k := 1 + (n+d)%3
			first := (n*3 + d) % len(areas)
			for a := range k {
				s := sec / k
				if a < sec%k {
					s++
				}
				if s == 0 {
					continue
				}
				out = append(out, studyRow{student: student, day: start.AddDate(0, 0, d), area: areas[(first+a)%len(areas)], seconds: s})
			}
		}
	}
	return out
}

// SeedStudyTime ghi `study_time_daily` của mọi sinh viên ACTIVE của lớp (xoá hàng không còn trong tập, ghi đè giây của hàng trùng khoá; chạy lại không nhân đôi) và trả số dòng đã ĐỔI (thêm mới hoặc tăng).
func SeedStudyTime(ctx context.Context, pool *pgxpool.Pool, courseID uuid.UUID, weeks int, p StudyProfile, now time.Time) (int64, error) {
	if weeks < 1 || weeks > 52 {
		return 0, errors.New("--weeks phải từ 1 đến 52")
	}
	rs, err := pool.Query(ctx, `select e.user_id, u.email from enrollments e join users u on u.id = e.user_id where e.course_id = $1 and e.role_in_course = 'STUDENT' and e.status = 'ACTIVE' order by u.email`, courseID)
	if err != nil {
		return 0, err
	}
	type stu struct {
		id    uuid.UUID
		email string
	}
	var studs []stu
	for rs.Next() {
		var s stu
		if err := rs.Scan(&s.id, &s.email); err != nil {
			rs.Close()
			return 0, err
		}
		studs = append(studs, s)
	}
	rs.Close()
	if err := rs.Err(); err != nil {
		return 0, err
	}
	var ids []uuid.UUID
	var days []time.Time
	var ar []string
	var secs []int32
	for _, s := range studs {
		for _, r := range studyRows(s.id, s.email, p, weeks, now) {
			ids, days, ar, secs = append(ids, r.student), append(days, r.day), append(ar, r.area), append(secs, int32(r.seconds)) //nolint:gosec // ≤ 86400
		}
	}
	if len(ids) == 0 {
		return 0, nil
	}
	// Lịch seed dịch ngày (lùi 7 / 30 ngày): hàng của lần seed trước nằm ở ngày khác khoá tự nhiên mới nên không bị ghi đè và làm lệch tín hiệu STUDY (+2.580 hàng, WATCH 2 thay vì 3).
	// Lịch sử thời gian học của lớp seed THUỘC seed (lệnh chỉ chạy ở dev / test): xoá hàng KHÔNG còn trong tập của lần này rồi upsert phần còn lại — chạy lại ở độ lệch nào cũng ra đúng bấy nhiêu hàng,
	// cùng ngày thì không đổi dòng nào.
	if _, err := pool.Exec(ctx, `delete from study_time_daily d where d.course_id = $1 and not exists (
		select 1 from unnest($2::uuid[], $3::date[], $4::text[]) as x(s, dt, a) where x.s = d.student_id and x.dt = d.date and x.a = d.area)`, courseID, ids, days, ar); err != nil {
		return 0, fmt.Errorf("xoá thời gian học cũ của seed: %w", err)
	}
	tag, err := pool.Exec(ctx, `
insert into study_time_daily (course_id, student_id, date, area, active_seconds)
select $1, x.s, x.d, x.a, x.n from unnest($2::uuid[], $3::date[], $4::text[], $5::int[]) as x(s, d, a, n)
on conflict (course_id, student_id, date, area) do update set active_seconds = excluded.active_seconds
where study_time_daily.active_seconds <> excluded.active_seconds`, courseID, ids, days, ar, secs)
	if err != nil {
		return 0, fmt.Errorf("ghi study_time_daily: %w", err)
	}
	// Tín hiệu STUDY của crm.risk chỉ có khi sinh viên đã xác nhận thông báo TỪ TRƯỚC tuần đó (SRS 4.7.1): lịch sử đã gieo thì coi như đã xác nhận trước tuần 1.
	// Không có bước này, sinh viên mới đăng ký hôm nay không có STUDY ở mọi tuần quá khứ và kết quả at-risk của seed phụ thuộc hoạt động chat rải ngẫu nhiên.
	first := monday(now).AddDate(0, 0, -7*weeks-1)
	if _, err := pool.Exec(ctx, `update users set tracking_notice_ack_at = $2 where id = any($1) and (tracking_notice_ack_at is null or tracking_notice_ack_at > $2)`, ids, first); err != nil {
		return 0, fmt.Errorf("xác nhận thông báo đo thời gian học: %w", err)
	}
	return tag.RowsAffected(), nil
}

// AgeTickets lùi `created_at`, `waiting_since`, `claimed_at`, `answered_at`, `closed_at` của MỘT ticket `hours` giờ (nếu chỉ lùi created_at thì ca "quá hạn" không bao giờ quá hạn: SLA tính từ waiting_since).
// Không đổi trạng thái, nội dung, `sla_stage`. Trả số dòng đổi (0 khi ticket không thuộc lớp).
func AgeTickets(ctx context.Context, pool *pgxpool.Pool, courseID, ticketID uuid.UUID, hours int) (int64, error) {
	if hours < 1 {
		return 0, errors.New("--hours phải ≥ 1")
	}
	tag, err := pool.Exec(ctx, `
update escalation_tickets set
  created_at = created_at - make_interval(hours => $3),
  waiting_since = waiting_since - make_interval(hours => $3),
  claimed_at = claimed_at - make_interval(hours => $3),
  answered_at = answered_at - make_interval(hours => $3),
  closed_at = closed_at - make_interval(hours => $3)
where course_id = $1 and id = $2`, courseID, ticketID, hours)
	if err != nil {
		return 0, fmt.Errorf("lùi ticket: %w", err)
	}
	return tag.RowsAffected(), nil
}

// AgeAssignment lùi `hours` giờ hạn nộp của bài tập `code` cùng `received_at` / `submitted_at` của mọi bài nộp và `received_at` của mọi thư nhận vào của lớp (US-S9-SEED): seed nộp bài lúc hạn còn mở rồi
// đưa cả bộ về quá khứ NGUYÊN khoảng cách tương đối (muộn / đúng hạn giữ nguyên). Chạy lại không lùi thêm: bài đã có hạn trước `now − hours/2` (đã lùi) thì không bị chạm. Trả số dòng đổi.
func AgeAssignment(ctx context.Context, pool *pgxpool.Pool, courseID uuid.UUID, code string, hours int) (int64, error) {
	if hours < 1 {
		return 0, errors.New("--hours phải ≥ 1")
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("lùi bài tập: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// P-11-13: hạn sau khi lùi PHẢI là 23:59 giờ Việt Nam (+07) cho khớp mô tả «Hạn nộp 23:59»: lùi ≥ `hours` giờ về 23:59 gần nhất. Mọi mốc cùng lùi một khoảng nên
	// khoảng cách tương đối (muộn / đúng hạn, kể cả «trễ 2 giây») giữ nguyên.
	var id uuid.UUID
	var due time.Time
	err = tx.QueryRow(ctx, `select id, due_at from assignments where course_id = $1 and submission_code = $2 and due_at > now() - make_interval(hours => $3::int / 2) for update`, courseID, code, hours).Scan(&id, &due)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil // đã lùi rồi (hoặc không có bài)
	}
	if err != nil {
		return 0, fmt.Errorf("lùi bài tập: %w", err)
	}
	secs := due.Sub(DueTarget(due, hours)).Seconds()
	if _, err = tx.Exec(ctx, `update assignments set due_at = due_at - make_interval(secs => $2), published_at = published_at - make_interval(secs => $2), created_at = created_at - make_interval(secs => $2) where id = $1`, id, secs); err != nil {
		return 0, fmt.Errorf("lùi bài tập: %w", err)
	}
	n := int64(1)
	for _, q := range []string{
		`update submissions set received_at = received_at - make_interval(secs => $2), submitted_at = submitted_at - make_interval(secs => $2) where course_id = $1 and (assignment_id = $3 or assignment_id is null)`,
		`update mail_inbound set received_at = received_at - make_interval(secs => $2) where course_id = $1 and $3::uuid is not null`,
	} {
		tag, err := tx.Exec(ctx, q, courseID, secs, id)
		if err != nil {
			return 0, fmt.Errorf("lùi bài nộp: %w", err)
		}
		n += tag.RowsAffected()
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("lùi bài tập: %w", err)
	}
	return n, nil
}

// DueTarget: mốc 23:59:00 giờ Việt Nam (+07) muộn nhất không sau `due − hours` giờ.
func DueTarget(due time.Time, hours int) time.Time {
	t := due.Add(-time.Duration(hours) * time.Hour).In(ict)
	target := time.Date(t.Year(), t.Month(), t.Day(), 23, 59, 0, 0, ict)
	if target.After(t) {
		target = target.AddDate(0, 0, -1)
	}
	return target
}

// AgeActivity đưa `created_at` của tin chat (USER) và thread của lớp nằm trong tuần hiện tại về một mốc ngẫu nhiên-nhưng-ổn-định (băm của `id`) trong `weeks` tuần TRƯỚC tuần hiện tại.
// Mọi bài của thread (người và AI, cả bài trong nhánh) dời CÙNG khoảng với thread, nên thứ tự và khoảng cách trong nhánh giữ nguyên, trả lời không bao giờ có trước bài cha (TLR-25). Khoảng dời tối thiểu 1 giờ:
// bài cách câu hỏi dưới 1 giờ vẫn nằm trước đầu tuần hiện tại. Chạy lại không đổi gì thêm: thread đã ở trước đầu tuần hiện tại không bị chạm. Không đổi nội dung; mọi truy vấn đếm theo tuần lọc bằng `created_at`, không bằng khoảng `id`.
func AgeActivity(ctx context.Context, pool *pgxpool.Pool, courseID uuid.UUID, weeks int, now time.Time) (int64, error) {
	if weeks < 1 || weeks > 52 {
		return 0, errors.New("--weeks phải từ 1 đến 52")
	}
	cur := monday(now)
	from := time.Date(cur.Year(), cur.Month(), cur.Day(), 0, 0, 0, 0, ict)
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("rải hoạt động: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var total int64
	for _, q := range []string{
		`update chat_messages m set created_at = $2 - make_interval(days => abs(hashtext(m.id::text)) % ($3 * 7), hours => 1 + abs(hashtext(m.id::text || 'h')) % 20)
		 where m.course_id = $1 and m.role = 'USER' and m.created_at >= $2`,
		// bài trước, thread sau: khoảng dời tính từ `created_at` CŨ của thread
		`with tgt as (select t.id, $2::timestamptz - make_interval(days => abs(hashtext(t.id::text)) % ($3 * 7), hours => 1 + abs(hashtext(t.id::text || 'h')) % 20) - t.created_at as d
		   from forum_threads t where t.course_id = $1 and t.created_at >= $2)
		 update forum_posts p set created_at = p.created_at + tgt.d from tgt where p.course_id = $1 and p.thread_id = tgt.id`,
		`update forum_threads t set created_at = $2 - make_interval(days => abs(hashtext(t.id::text)) % ($3 * 7), hours => 1 + abs(hashtext(t.id::text || 'h')) % 20)
		 where t.course_id = $1 and t.created_at >= $2`,
	} {
		tag, err := tx.Exec(ctx, q, courseID, from, weeks)
		if err != nil {
			return 0, fmt.Errorf("rải hoạt động: %w", err)
		}
		total += tag.RowsAffected()
	}
	return total, tx.Commit(ctx)
}
