package store_test

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// TestForumBodyReadersRender — SRS FEAT-thread-discussion §5.7, TLR-10, kế hoạch G2 đợt 2: sót MỘT nơi đọc `body` của forum_threads / forum_posts là lộ dấu `@{1}` ra màn hình,
// vào lời nhắc AI hay báo cáo. Quét SQL thật (cùng kiểu TestForumQueriesFilterHidden): truy vấn trả cột `body` (kể cả `left(t.body, 160)`, `p.body`) phải CÙNG trả `body_escaped`
// để nơi gọi dựng đúng cách đọc bằng gói forumbody (hiển thị, nhận diện hay trung tính), hoặc có dòng `-- body-ok: <lý do>` (nội bộ, không trả ra ngoài / chữ AI không có dấu).
func TestForumBodyReadersRender(t *testing.T) {
	files, err := filepath.Glob("queries/*.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("không thấy queries/*.sql: %v", err)
	}
	table := regexp.MustCompile(`(?i)\b(from|join|update|into)\s+forum_(threads|posts)\b`)
	bodyWord := regexp.MustCompile(`(?i)\bbody\b`)
	comment := regexp.MustCompile(`--[^\n]*`)
	scanned := 0
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		for _, block := range strings.Split(string(raw), "-- name:")[1:] {
			if !table.MatchString(block) {
				continue
			}
			name := strings.TrimSpace(strings.SplitN(block, "\n", 2)[0])
			code := comment.ReplaceAllString(block, "")
			code = strings.TrimSpace(code[strings.Index(code, "\n")+1:])
			low := strings.ToLower(code)
			reads := low
			if !strings.HasPrefix(low, "select") && !strings.HasPrefix(low, "with") { // ghi: chỉ đáng kể khi `returning` trả body
				i := strings.Index(low, "returning")
				if i < 0 {
					continue
				}
				reads = low[i:]
			}
			if !bodyWord.MatchString(reads) {
				continue
			}
			scanned++
			if strings.Contains(low, "body_escaped") || strings.Contains(strings.ToLower(block), "-- body-ok:") || strings.Contains(low, "returning *") {
				continue
			}
			t.Errorf("%s: truy vấn %q trả `body` mà không trả `body_escaped` cũng không có `-- body-ok: <lý do>`: nơi gọi không biết bài cũ hay mới nên không dựng đúng được chữ", f, name)
		}
	}
	if scanned < 8 {
		t.Fatalf("chỉ quét được %d truy vấn đọc body — bộ quét hỏng?", scanned)
	}
}
