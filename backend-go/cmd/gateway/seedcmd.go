package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/edupilot/backend-go/internal/attendance"
	"github.com/edupilot/backend-go/internal/crm"
	"github.com/edupilot/backend-go/internal/grading"
	"github.com/edupilot/backend-go/internal/platform/clock"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/seedtool"
)

// seedEnvs là DANH SÁCH CHO PHÉP của ba lệnh seed (FEAT-crm-360 SRS 4.10, TLR-13, proposals #35): cấu hình thật chỉ có dev | test | production; mọi giá trị khác — production, lạ, rỗng — bị từ chối.
var seedEnvs = []string{"dev", "test"} //nolint:gochecknoglobals // danh sách cho phép, bất biến

// isSeedCmd: tên lệnh con thuộc nhóm seed.
func isSeedCmd(name string) bool {
	return name == "seed-study-time" || name == "seed-age" || name == "crm-risk-run" || name == "seed-chat" || name == "seed-activity" || name == "seed-guidance" || name == "seed-llm-audit" || name == "seed-exam-history" || name == "seed-checkin-demo" || name == "seed-thread-demo" || name == "purge-checkins" || name == "seed-identity"
}

// runSeedCmd chạy `gateway admin seed-study-time|seed-age|crm-risk-run|seed-chat|seed-activity|seed-guidance`. Mã thoát: 0 xong (in số dòng đã đổi), 1 lỗi hoặc môi trường không được phép, 2 dùng sai lệnh.
func runSeedCmd(args []string, getenv func(string) string, stdin io.Reader, stdout, stderr io.Writer) int {
	name := args[0]
	fail := func(code int, msg string) int {
		_, _ = fmt.Fprintf(stderr, "admin %s: %s\n", name, msg)
		return code
	}
	fs := flag.NewFlagSet("admin "+name, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	course := fs.String("course", "", "mã lớp (class_code)")
	weeks := fs.Int("weeks", 10, "số tuần")
	profile := fs.String("profile", "", "tệp hồ sơ thời gian học (JSON); `-` đọc từ stdin (gateway chạy trong container không thấy thư mục seed/)")
	chatPlan := fs.String("plan", "", "kế hoạch lịch sử chat (JSON); `-` đọc từ stdin (với seed-chat)")
	tickets := fs.Bool("tickets", false, "lùi mốc thời gian của ticket")
	ticket := fs.String("ticket", "", "id ticket cần lùi (với --tickets)")
	hours := fs.Int("hours", 192, "số giờ lùi (với --tickets hoặc --assignment)")
	assignment := fs.String("assignment", "", "mã nộp bài (submission_code) của bài tập cần lùi hạn và mọi bài nộp / thư của lớp")
	activity := fs.Bool("activity", false, "rải tin chat / thread qua các tuần trước")
	now := fs.String("now", "", "đồng hồ của lần chạy (RFC 3339)")
	if err := fs.Parse(args[1:]); err != nil || fs.NArg() > 0 {
		return fail(2, "cờ không hợp lệ.")
	}
	if !slices.Contains(seedEnvs, getenv("APP_ENV")) { // kiểm TRƯỚC mọi việc khác, kể cả đọc DATABASE_URL
		return fail(1, fmt.Sprintf("chỉ chạy khi APP_ENV thuộc %s (hiện: %q)", strings.Join(seedEnvs, ", "), getenv("APP_ENV")))
	}
	if strings.TrimSpace(*course) == "" && name != "purge-checkins" {
		return fail(2, "thiếu --course.")
	}
	clk := time.Now()
	if *now != "" {
		t, err := time.Parse(time.RFC3339, *now)
		if err != nil {
			return fail(2, "--now phải theo RFC 3339.")
		}
		clk = t
	}
	var body []byte
	switch name {
	case "seed-study-time":
		if *profile == "" {
			return fail(2, "thiếu --profile.")
		}
		var raw []byte
		var err error
		if *profile == "-" {
			raw, err = io.ReadAll(io.LimitReader(stdin, 1<<20))
		} else {
			raw, err = os.ReadFile(*profile)
		}
		if err != nil {
			return fail(1, "không đọc được hồ sơ: "+err.Error())
		}
		body = raw
	case "seed-llm-audit", "seed-exam-history":
		// không có đầu vào ngoài --course
	case "seed-chat", "seed-activity":
		if *chatPlan != "-" {
			return fail(2, name+" chỉ nhận --plan - (JSON qua stdin).")
		}
		raw, err := io.ReadAll(io.LimitReader(stdin, 4<<20))
		if err != nil {
			return fail(1, "không đọc được kế hoạch: "+err.Error())
		}
		body = raw
	case "seed-guidance":
		if strings.TrimSpace(*assignment) == "" {
			return fail(2, "thiếu --assignment <submission_code>.")
		}
	case "seed-age":
		modes := 0
		for _, on := range []bool{*tickets, *activity, strings.TrimSpace(*assignment) != ""} {
			if on {
				modes++
			}
		}
		if modes != 1 {
			return fail(2, "chọn đúng một trong --tickets, --activity hoặc --assignment.")
		}
		if *tickets && *ticket == "" {
			return fail(2, "--tickets cần --ticket <id>.")
		}
	}
	url := strings.TrimSpace(getenv("DATABASE_URL"))
	if url == "" {
		return fail(1, "thiếu biến môi trường DATABASE_URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return fail(1, "DATABASE_URL không hợp lệ")
	}
	defer pool.Close()
	if name == "purge-checkins" { // toàn hệ thống: xoá lượt thô / thiết bị quá 30 ngày (như job `attendance.purge`, nhưng chạy ngay)
		svc := &attendance.Service{Pool: pool, Clock: clock.Real{}, Cfg: attendance.Config{RawRetentionDays: 30}}
		rows, devs, err := svc.PurgeCheckins(ctx)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "purge-checkins: %d lượt, %d thiết bị\n", rows, devs)
		return 0
	}
	cid, err := seedtool.CourseID(ctx, pool, strings.TrimSpace(*course))
	if err != nil {
		return fail(1, err.Error())
	}
	switch name {
	case "seed-study-time":
		p, err := seedtool.ParseProfile(body)
		if err != nil {
			return fail(1, err.Error())
		}
		n, err := seedtool.SeedStudyTime(ctx, pool, cid, *weeks, p, clk)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-study-time: %d dòng\n", n)
	case "seed-chat":
		p, err := seedtool.ParseChatPlan(body)
		if err != nil {
			return fail(1, err.Error())
		}
		n, err := seedtool.SeedChat(ctx, pool, cid, *weeks, p, clk)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-chat: %d tin\n", n)
	case "seed-activity":
		p, err := seedtool.ParseActivityPlan(body)
		if err != nil {
			return fail(1, err.Error())
		}
		n, err := seedtool.PlaceActivity(ctx, pool, cid, p, clk)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-activity: %d dòng\n", n)
	case "seed-llm-audit":
		n, err := seedtool.SeedLLMAudit(ctx, pool, cid, clk)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-llm-audit: %d dòng\n", n)
	case "seed-exam-history":
		n, err := seedtool.SeedExamHistory(ctx, pool, cid, clk)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-exam-history: %d lượt\n", n)
	case "seed-age":
		var n int64
		switch {
		case strings.TrimSpace(*assignment) != "":
			n, err = seedtool.AgeAssignment(ctx, pool, cid, strings.TrimSpace(*assignment), *hours)
		case *tickets:
			tid, perr := uuid.Parse(*ticket)
			if perr != nil {
				return fail(2, "--ticket không phải UUID.")
			}
			n, err = seedtool.AgeTickets(ctx, pool, cid, tid, *hours)
		default:
			n, err = seedtool.AgeActivity(ctx, pool, cid, *weeks, clk)
		}
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-age: %d dòng\n", n)
	case "seed-checkin-demo":
		n, err := seedtool.SeedCheckinDemo(ctx, pool, cid)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-checkin-demo: %d lượt\n", n)
	case "seed-thread-demo": // chỉ ghi DB: không job, không thông báo, không lời gọi AI (nên không phụ thuộc THREAD_ASK_AI_ENABLED)
		n, err := seedtool.SeedThreadDemo(ctx, pool, cid, clk)
		if err != nil {
			return fail(1, err.Error())
		}
		_, _ = fmt.Fprintf(stdout, "seed-thread-demo: %d dòng\n", n)
	case "seed-guidance":
		n, err := seedtool.SeedGuidance(ctx, pool, cid, strings.TrimSpace(*assignment))
		if err != nil {
			return fail(1, err.Error())
		}
		// GD-BUG-9: cờ ghi thẳng DB phải PUBLISH như PUT /guidance-flags, nếu không gateway chỉ thấy sau ≤ 60 s (FlagsPoll) và check-guidance-seed chạy ngay sau seed sẽ đỏ.
		if ru := strings.TrimSpace(getenv("REDIS_URL")); ru != "" {
			rdb, err := appredis.New(ctx, ru)
			if err != nil {
				return fail(1, err.Error())
			}
			defer func() { _ = rdb.Close() }()
			if err := rdb.Publish(ctx, grading.FlagsChannel, "1").Err(); err != nil {
				return fail(1, "không PUBLISH được cờ: "+err.Error())
			}
		} else {
			_, _ = fmt.Fprintln(stderr, "admin seed-guidance: không có REDIS_URL — gateway thấy cờ sau ≤ 60 s")
		}
		_, _ = fmt.Fprintf(stdout, "seed-guidance: %d kết quả\n", n)
	case "seed-identity": // dấu nhận DB cho scripts/seed.mjs: id lớp (uuid v7, khác nhau giữa mọi DB) để so với id qua API_URL
		_, _ = fmt.Fprintf(stdout, "seed-identity: %s\n", cid)
	case "crm-risk-run":
		svc := &crm.Service{Pool: pool, Clock: clock.Real{}, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
		if err := svc.RunCourse(ctx, cid, clk); err != nil {
			return fail(1, err.Error())
		}
		var atRisk, watch int
		_ = pool.QueryRow(ctx, `select count(*) filter (where level = 'AT_RISK'), count(*) filter (where level = 'WATCH') from student_risk where course_id = $1`, cid).Scan(&atRisk, &watch)
		_, _ = fmt.Fprintf(stdout, "crm-risk-run: AT_RISK %d, WATCH %d\n", atRisk, watch)
	}
	return 0
}
