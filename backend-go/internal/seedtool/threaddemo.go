package seedtool

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Lớp demo Threads (scripts/seed.mjs `stepThreadDemo`): SeedThreadDemo chỉ ghi vào đúng lớp này, nhận ra bằng cả mã lớp, tên và mã tham gia.
const (
	ThreadDemoClass      = "761989"
	ThreadDemoJoinCode   = "TH5D2RN"
	ThreadDemoCourseName = "An ninh mạng (demo Threads)"
	// ThreadDemoSameName là họ tên mô phỏng (D44) của hai tài khoản giả trùng họ tên.
	ThreadDemoSameName = "Lê Minh Anh"
)

// ThreadDemoPair: local-part email của hai tài khoản giả trùng họ tên. seed.mjs đăng ký chúng bằng API và cho vào lớp demo; seedtool KHÔNG tạo, KHÔNG đổi tên tài khoản nào.
var ThreadDemoPair = [2]string{"sv.trung1", "sv.trung2"} //nolint:gochecknoglobals // hằng

const demoDomain = "@edupilot.local"

// Sinh viên dùng cho dữ liệu mẫu: sv04–sv08 của scripts/seed.mjs và hai tài khoản giả trùng họ tên; tất cả đã vào lớp demo.
var demoStudents = [...]string{"sv04", "sv05", "sv06", "sv07", "sv08", ThreadDemoPair[0], ThreadDemoPair[1]} //nolint:gochecknoglobals // hằng

type demoPost struct {
	key string
	by  string // rỗng = câu AI
	// parent, replyTo: khoá bài khác trong cùng câu hỏi; rỗng = bài cấp đầu
	parent, replyTo string
	body            string
	min             int  // phút sau khi câu hỏi đăng
	deleted         bool // đã xoá mềm
	// ask, skip: trạng thái `@AI` của bài, ANSWERED hoặc SKIPPED (+ lý do). KHÔNG BAO GIỜ PENDING: PENDING là việc của worker
	ask, skip string
	tagged    string // người được tag `@{1}`
}

type demoThread struct {
	key, by, title, body string
	week                 int
	startMin             int // đăng cách `now` bấy nhiêu phút trước
	best                 string
	posts                []demoPost
}

// threadDemo: bốn câu hỏi phủ đủ tám tình huống của US-TH-07 AC1 (tám là: nhánh 8 trả lời; câu hay nhất của sinh viên; câu hay nhất của AI; bài có tag; nhánh `@AI` đã trả lời; nhánh `@AI` chưa trả lời được;
// bình luận cha đã xoá còn trả lời; hai người trùng họ tên). Chữ chung chung, không tên người, MSSV, email, số điện thoại (canary scan-pii-leak.sh).
var threadDemo = []demoThread{ //nolint:gochecknoglobals // dữ liệu mẫu
	{key: "long", by: "sv04", title: "Phân biệt IDS và IPS thế nào?", body: "Hai hệ thống này khác nhau ở điểm nào khi đặt trong mạng?", week: 4, startMin: 80, posts: []demoPost{
		{key: "ai", body: "IDS chỉ phát hiện và cảnh báo. IPS đặt trực tiếp trên đường đi của gói tin nên có thể chặn ngay.", min: 1},
		{key: "r1", by: "sv05", body: "Bổ sung: IPS nằm trên đường đi nên có thể làm tăng độ trễ của mạng.", min: 3},
		{key: "c1", by: "sv06", parent: "r1", replyTo: "r1", body: "Vậy IDS không làm chậm mạng sao?", min: 4},
		{key: "c2", by: "sv07", parent: "r1", replyTo: "c1", body: "@{1} xem giúp ví dụ IPS cài trên máy chủ nhé.", min: 5, tagged: ThreadDemoPair[0]},
		{key: "c3", by: ThreadDemoPair[0], parent: "r1", replyTo: "c2", body: "IPS dạng máy chủ chặn tiến trình lạ ngay trên máy đó.", min: 6},
		{key: "c4", by: "sv08", parent: "r1", replyTo: "r1", body: "IDS nhận bản sao lưu lượng nên không nằm trên đường đi chính.", min: 7},
		{key: "c5", by: "sv05", parent: "r1", replyTo: "c4", body: "Đúng, thường lấy từ cổng SPAN của thiết bị chuyển mạch.", min: 8},
		{key: "c6", by: "sv04", parent: "r1", replyTo: "r1", body: "Cảm ơn cả lớp, đã rõ hơn.", min: 9},
		{key: "c7", by: "sv06", parent: "r1", replyTo: "c6", body: "Có thể kết hợp cả hai trong một hệ thống không?", min: 10},
		{key: "c8", by: "sv07", parent: "r1", replyTo: "c7", body: "Được, nhiều thiết bị bán sẵn cả hai chức năng.", min: 11},
		{key: "r2", by: "sv08", body: "Bình luận này đã bị chủ bài xoá.", min: 12, deleted: true},
		{key: "d1", by: ThreadDemoPair[1], parent: "r2", replyTo: "r2", body: "Phần này lạc đề, bỏ qua giúp.", min: 13},
		{key: "d2", by: "sv04", parent: "r2", replyTo: "d1", body: "Đồng ý, quay lại ý ở trên.", min: 14},
	}},
	{key: "student-best", by: "sv06", title: "Cách phòng chống SQL injection?", body: "Cần làm gì ở phía ứng dụng để giảm rủi ro này?", week: 5, startMin: 60, best: "s1", posts: []demoPost{
		{key: "ai", body: "Dùng truy vấn tham số hoá, kiểm tra đầu vào và cấp cho ứng dụng tài khoản cơ sở dữ liệu quyền tối thiểu.", min: 1},
		{key: "s1", by: "sv07", body: "Dùng truy vấn tham số hoá thay vì ghép chuỗi, đây là biện pháp quan trọng nhất.", min: 4},
		{key: "s2", by: "sv08", parent: "s1", replyTo: "s1", body: "Thêm tường lửa ứng dụng web làm lớp bảo vệ phụ.", min: 6},
	}},
	{key: "ai-best", by: "sv07", title: "Honeypot dùng để làm gì?", body: "Đặt honeypot trong mạng có lợi ích gì cho đội phòng thủ?", week: 6, startMin: 45, best: "ai", posts: []demoPost{
		{key: "ai", body: "Honeypot là hệ thống giả để thu hút kẻ tấn công, giúp phát hiện sớm và quan sát kỹ thuật của chúng mà không đụng tới hệ thống thật.", min: 1},
		{key: "h1", by: "sv04", body: "Câu trả lời của trợ lý rất gọn, đủ ý.", min: 5},
	}},
	{key: "ask-ai", by: "sv08", title: "Ransomware lây lan bằng cách nào?", body: "Các đường lây phổ biến của mã độc tống tiền là gì?", week: 3, startMin: 35, posts: []demoPost{
		{key: "ai", body: "Thường qua thư lừa đảo đính kèm tệp độc hại, lỗ hổng chưa vá và thông tin đăng nhập từ xa bị lộ.", min: 1},
		{key: "q1", by: ThreadDemoPair[0], body: "Có cách nào phát hiện sớm không?", min: 3},
		{key: "q1x", by: ThreadDemoPair[1], parent: "q1", replyTo: "q1", body: "@{ai} cho ví dụ cụ thể về dấu hiệu sớm.", min: 4, ask: "ANSWERED"},
		{key: "q1a", parent: "q1", replyTo: "q1x", body: "Dấu hiệu sớm gồm tệp bị đổi phần mở rộng hàng loạt, tiến trình mã hoá dùng nhiều CPU và truy cập bất thường vào thư mục chia sẻ.", min: 5},
		{key: "q2", by: "sv05", body: "Nên sao lưu theo quy tắc nào?", min: 8},
		{key: "q2x", by: "sv06", parent: "q2", replyTo: "q2", body: "@{ai} liệt kê giúp quy tắc sao lưu và nguồn tài liệu.", min: 9, ask: "SKIPPED", skip: "LLM_UNAVAILABLE"},
	}},
}

// SeedThreadDemo ghi dữ liệu mẫu Threads của US-TH-07 AC1 vào lớp `courseID` (FEAT-thread-discussion 9.3), thẳng vào DB như `SeedGuidance`: demo không được phụ thuộc LLM thật, và không đi qua đường đăng bài
// thì cũng không tạo job, thông báo hay lời gọi nào. Mọi nhánh `@AI` ở trạng thái cuối (ANSWERED / SKIPPED); không có PENDING nên worker không có gì để nhận, kể cả khi `THREAD_ASK_AI_ENABLED` tắt.
// Dừng, không ghi gì, nếu `courseID` không đúng lớp demo (trùng mã nhưng khác tên hoặc mã tham gia) hoặc thiếu một tài khoản giả. Thời điểm đặt quanh `now`; `AgeActivity` / `PlaceActivity` dời cả câu hỏi cùng mọi bài của nó một khoảng (TLR-25).
// Idempotent: id sinh theo khoá, chạy lại không thêm, không đổi gì. Trả số dòng đã ghi.
func SeedThreadDemo(ctx context.Context, pool *pgxpool.Pool, courseID uuid.UUID, now time.Time) (int64, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("seed thread mẫu: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var class, name, join string
	if err := tx.QueryRow(ctx, `select class_code, name, join_code from courses where id = $1`, courseID).Scan(&class, &name, &join); err != nil {
		return 0, fmt.Errorf("seed thread mẫu: đọc lớp: %w", err)
	}
	if class != ThreadDemoClass || name != ThreadDemoCourseName || join != ThreadDemoJoinCode {
		return 0, fmt.Errorf("seed thread mẫu: lớp %q không phải lớp demo Threads (%s); không ghi gì", class, ThreadDemoClass)
	}
	var teacher uuid.UUID
	if err := tx.QueryRow(ctx, `select user_id from enrollments where course_id = $1 and role_in_course = 'TEACHER' and status = 'ACTIVE' order by created_at, id limit 1`, courseID).Scan(&teacher); err != nil {
		return 0, fmt.Errorf("seed thread mẫu: lớp chưa có giảng viên: %w", err)
	}
	emails := make([]string, len(demoStudents))
	for i, k := range demoStudents {
		emails[i] = k + demoDomain
	}
	rows, err := tx.Query(ctx, `select u.email, u.id from users u join enrollments e on e.user_id = u.id
		where e.course_id = $1 and e.role_in_course = 'STUDENT' and e.status = 'ACTIVE' and u.email = any($2::text[])`, courseID, emails)
	if err != nil {
		return 0, fmt.Errorf("seed thread mẫu: sinh viên: %w", err)
	}
	user := map[string]uuid.UUID{}
	for rows.Next() {
		var email string
		var id uuid.UUID
		if err := rows.Scan(&email, &id); err != nil {
			rows.Close()
			return 0, err
		}
		user[email[:len(email)-len(demoDomain)]] = id
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}
	for _, k := range demoStudents {
		if _, ok := user[k]; !ok {
			return 0, fmt.Errorf("seed thread mẫu: %s%s không phải sinh viên ACTIVE của lớp", k, demoDomain)
		}
	}
	var n int64
	var same int
	if err := tx.QueryRow(ctx, `select count(*)::int from users where id = any($1::uuid[]) and full_name = $2`, []uuid.UUID{user[ThreadDemoPair[0]], user[ThreadDemoPair[1]]}, ThreadDemoSameName).Scan(&same); err != nil {
		return 0, fmt.Errorf("seed thread mẫu: họ tên: %w", err)
	}
	if same != 2 {
		return 0, fmt.Errorf("seed thread mẫu: %s và %s phải cùng họ tên %q", ThreadDemoPair[0], ThreadDemoPair[1], ThreadDemoSameName)
	}
	for _, th := range threadDemo {
		tid := detID("thread-demo/" + th.key)
		start := now.Add(-time.Duration(th.startMin) * time.Minute)
		tag, err := tx.Exec(ctx, `insert into forum_threads (id, course_id, author_id, title, body, week_no, state, ai_state, body_escaped, created_at, last_activity_at)
			values ($1, $2, $3, $4, $5, $6, 'OPEN', 'ANSWERED', true, $7, $7) on conflict (id) do nothing`, tid, courseID, user[th.by], th.title, th.body, th.week, start)
		if err != nil {
			return 0, fmt.Errorf("seed thread mẫu %s: %w", th.key, err)
		}
		if tag.RowsAffected() == 0 {
			continue // đã có (kể cả đã được dời): không đụng
		}
		n++
		id := func(key string) any {
			if key == "" {
				return nil
			}
			return detID("thread-demo/" + th.key + "/" + key)
		}
		for _, p := range th.posts {
			at := start.Add(time.Duration(p.min) * time.Minute)
			pid := id(p.key)
			var author any
			kind, ver, esc := "AI", "VERIFIED", any(nil)
			var verifiedBy, verifiedAt, conf any = teacher, at, 0.85
			if p.by != "" {
				author, kind, ver, esc = user[p.by], "HUMAN", "NONE", true
				verifiedBy, verifiedAt, conf = nil, nil, nil
			}
			var deletedAt, askAt, attempt, skip, ask any
			if p.deleted {
				deletedAt = at.Add(time.Minute)
			}
			if p.ask != "" {
				ask, askAt, attempt = p.ask, at, detID("thread-demo/"+th.key+"/"+p.key+"/attempt")
			}
			if p.skip != "" {
				skip = p.skip
			}
			if _, err := tx.Exec(ctx, `insert into forum_posts (id, course_id, thread_id, author_id, kind, body, verification_state, confidence, verified_by, verified_at, deleted_at,
					parent_id, reply_to_id, ask_state, ask_skip_reason, ask_at, ask_attempt_id, body_escaped, created_at)
				values ($1, $2, $3, $4, $5::post_kind, $6, $7::post_verification, $8, $9, $10, $11, $12, $13, $14::thread_ai_state, $15, $16, $17, $18, $19)
				on conflict (id) do nothing`, pid, courseID, tid, author, kind, p.body, ver, conf, verifiedBy, verifiedAt, deletedAt, id(p.parent), id(p.replyTo), ask, skip, askAt, attempt, esc, at); err != nil {
				return 0, fmt.Errorf("seed thread mẫu %s/%s: %w", th.key, p.key, err)
			}
			n++
			if p.tagged != "" {
				if _, err := tx.Exec(ctx, `insert into forum_mentions (course_id, thread_id, post_id, user_id, slot) values ($1, $2, $3, $4, 1) on conflict do nothing`, courseID, tid, pid, user[p.tagged]); err != nil {
					return 0, fmt.Errorf("seed thread mẫu %s/%s: tag: %w", th.key, p.key, err)
				}
				n++
			}
		}
		if th.best != "" {
			if _, err := tx.Exec(ctx, `update forum_threads set best_post_id = $2, best_by = $3, best_at = $4, version = version + 1 where id = $1`, tid, id(th.best), teacher, start.Add(20*time.Minute)); err != nil {
				return 0, fmt.Errorf("seed thread mẫu %s: câu hay nhất: %w", th.key, err)
			}
		}
		// reply_count đếm bài chưa xoá, chưa ẩn, không phải câu AI đã loại (SRS 5.10)
		if _, err := tx.Exec(ctx, `update forum_threads t set last_activity_at = (select max(p.created_at) from forum_posts p where p.thread_id = t.id),
			reply_count = (select count(*)::int from forum_posts p where p.course_id = t.course_id and p.thread_id = t.id and p.deleted_at is null and p.hidden_at is null and p.verification_state <> 'REJECTED')
			where t.id = $1`, tid); err != nil {
			return 0, fmt.Errorf("seed thread mẫu %s: đếm: %w", th.key, err)
		}
	}
	return n, tx.Commit(ctx)
}
