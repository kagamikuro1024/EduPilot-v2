package agent

import (
	"regexp"
	"strconv"
	"strings"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/rag"
)

// Citation là một nguồn được trích [n] trong câu trả lời (chat riêng và Threads dùng chung).
type Citation struct {
	N          int       `json:"n"`
	DocumentID uuid.UUID `json:"document_id"`
	Title      string    `json:"title"`
	PageNo     *int      `json:"page_no"`
	Snippet    string    `json:"snippet"`
	Knowledge  bool      `json:"knowledge,omitempty"` // nguồn là tri thức đã xác nhận: giao diện không liên kết tới tài liệu
	// ThreadID: đoạn tri thức nguồn POST → liên kết tới thread đã xác nhận (`/threads/{id}`).
	ThreadID *uuid.UUID `json:"thread_id,omitempty"`
}

// reMarker: `[1]` hoặc danh sách `[1, 2]` / `[2, 5, 7]` (mô hình hay gộp nhiều nguồn vào một cặp ngoặc; trước đây chỉ [1] được hiểu).
var reMarker = regexp.MustCompile(`\s?\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]`)

// reNotProse: những vùng chữ không bao giờ chứa dấu trích dẫn — khối mã (```…```), mã trong dòng (`…`) và công thức ($$…$$, \[…\], \(…\), $…$).
// Khoảng toán học [0,1] hay chỉ số mảng a[1] nằm trong đó phải giữ nguyên chữ gốc, không bị đổi thành [1] rồi hiểu là nguồn số 1 (review #209).
var reNotProse = regexp.MustCompile("(?s)```.*?```" + "|`[^`\n]*`" + `|\$\$.*?\$\$|\\\[.*?\\\]|\\\(.*?\\\)|\$[^\s$][^$\n]*?[^\s$\\]\$|\$[^\s$]\$`)

// citationMarkers trả vị trí (submatch index như FindAllStringSubmatchIndex) của các dấu trích dẫn thật: nằm ngoài vùng mã / công thức và mọi số đều ≥ 1,
// không có số 0 ở đầu. «[0,1]» hay «[01]» viết ngoài công thức cũng không phải trích dẫn (không có nguồn số 0) nên giữ nguyên.
func citationMarkers(s string) [][]int {
	if !strings.ContainsRune(s, '[') {
		return nil
	}
	skip := reNotProse.FindAllStringIndex(s, -1)
	var out [][]int
	for _, m := range reMarker.FindAllStringSubmatchIndex(s, -1) {
		inside := false
		for _, sp := range skip {
			if m[1] > sp[0] && m[0] < sp[1] {
				inside = true
				break
			}
		}
		if inside || !validMarker(s[m[2]:m[3]]) {
			continue
		}
		out = append(out, m)
	}
	return out
}

func validMarker(group string) bool {
	for _, f := range strings.Split(group, ",") {
		f = strings.TrimSpace(f)
		if f == "" || f[0] == '0' {
			return false
		}
	}
	return true
}

// replaceMarkers thay từng dấu trích dẫn thật (xem citationMarkers) bằng fn(dấu, nhóm số); phần còn lại của chữ giữ nguyên từng byte.
func replaceMarkers(s string, fn func(m, group string) string) string {
	ms := citationMarkers(s)
	if len(ms) == 0 {
		return s
	}
	var b strings.Builder
	last := 0
	for _, m := range ms {
		b.WriteString(s[last:m[0]])
		b.WriteString(fn(s[m[0]:m[1]], s[m[2]:m[3]]))
		last = m[1]
	}
	b.WriteString(s[last:])
	return b.String()
}

// markerGroups: nhóm số của từng dấu trích dẫn thật, theo thứ tự xuất hiện.
func markerGroups(s string) []string {
	ms := citationMarkers(s)
	out := make([]string, 0, len(ms))
	for _, m := range ms {
		out = append(out, s[m[2]:m[3]])
	}
	return out
}

// hasMarker: chữ có ít nhất một dấu trích dẫn thật.
func hasMarker(s string) bool { return len(citationMarkers(s)) > 0 }

// stripMarkers bỏ mọi dấu trích dẫn thật, giữ nguyên [ ] trong mã và công thức.
func stripMarkers(s string) string {
	return replaceMarkers(s, func(string, string) string { return "" })
}

// markerNums: các số trong một dấu trích dẫn (nhóm 1 của reMarker).
func markerNums(group string) []int {
	var out []int
	for _, f := range strings.Split(group, ",") {
		if n, err := strconv.Atoi(strings.TrimSpace(f)); err == nil {
			out = append(out, n)
		}
	}
	return out
}

// ExtractCitations giữ các [n] có trong danh sách hits (n = vị trí + 1), bỏ [n] lạ khỏi văn bản; citations theo thứ tự xuất hiện, không trùng, snippet ≤ 200 rune.
// Danh sách `[1, 2]` được tách thành `[1] [2]` (giao diện chỉ hiểu [n]); số lạ trong danh sách bị bỏ.
func ExtractCitations(text string, hits []rag.Hit) (string, []Citation) {
	cites := []Citation{}
	seen := map[int]bool{}
	out := replaceMarkers(text, func(m, group string) string {
		lead := ""
		if strings.HasPrefix(m, " ") || strings.HasPrefix(m, "\n") || strings.HasPrefix(m, "\t") {
			lead = m[:1]
		}
		var kept []string
		for _, n := range markerNums(group) {
			if n < 1 || n > len(hits) {
				continue
			}
			if !seen[n] {
				seen[n] = true
				cites = append(cites, CitationOf(n, hits[n-1]))
			}
			kept = append(kept, "["+strconv.Itoa(n)+"]")
		}
		if len(kept) == 0 {
			return ""
		}
		return lead + strings.Join(kept, " ")
	})
	return out, cites
}

// CitationOf dựng mục trích dẫn thứ n từ một đoạn.
func CitationOf(n int, h rag.Hit) Citation {
	return Citation{N: n, DocumentID: h.DocumentID, Title: h.Title, PageNo: h.PageNo, Snippet: Cut(h.Text, 200), Knowledge: h.Knowledge, ThreadID: h.ThreadID}
}

// Cut cắt tối đa n rune ở ranh giới câu / từ gần nhất.
func Cut(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	head := string(r[:n])
	if i := strings.LastIndexAny(head, ".!?"); i > n/3 {
		return head[:i+1]
	}
	if i := strings.LastIndex(head, " "); i > 0 {
		return head[:i]
	}
	return head
}
