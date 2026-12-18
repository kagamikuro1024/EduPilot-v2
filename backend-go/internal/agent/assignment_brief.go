package agent

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Đề bài tập (đợt 1, docs/ai-review §5.2): «Bài tập 04 yêu cầu gì» trước đây đi truy xuất tài liệu, mà đề bài nằm ở bảng assignments chứ không ở thư viện,
// nên luôn bị từ chối. Giờ câu hỏi yêu cầu của MỘT bài tập nêu tên / số được Go trả thẳng từ đề bài giảng viên đã công bố (0 lần sinh chữ, như phần điểm cá nhân).

// AssignmentBrief là phần đề bài sinh viên được xem. Không bao giờ chứa đáp án mẫu hay rubric.
type AssignmentBrief struct {
	Title       string
	Description string
	DueAt       time.Time
	AllowLate   bool
}

// briefMax: đề dài thì cắt, kèm chỉ dẫn mở trang bài tập.
const briefMax = 1500

var (
	reBriefNoun = regexp.MustCompile(`\b(bai tap|bt|de bai)\b`)
	reBriefAsk  = regexp.MustCompile(`\b(yeu cau|lam gi|lam nhung gi|lam ve gi|de bai|noi dung|gom (nhung )?gi|bao gom|nop (nhung )?gi|can (lam|nop) (nhung )?gi|ve (cai )?gi|de la gi|de nhu the nao|de ra sao)\b`)
)

// asksAssignmentBrief: hỏi yêu cầu / đề của bài tập (không phải xin lời giải, không phải hỏi điểm hay hạn nộp).
func asksAssignmentBrief(text string) bool {
	k := scoreText(text)
	return reBriefNoun.MatchString(k) && reBriefAsk.MatchString(k) && !asksHomeworkSolution(text) && !reAskScore.MatchString(k)
}

// assignmentBriefReply: ok = false khi câu không hỏi đề bài, không chọn được đúng một bài, hoặc chưa nối nguồn dữ liệu → đi tiếp đường truy xuất.
func (a *Agent) assignmentBriefReply(ctx context.Context, tc TrustedContext, text string) (string, bool, error) {
	if a.Assignments == nil || a.Brief == nil || !asksAssignmentBrief(text) {
		return "", false, nil
	}
	all, err := a.Assignments(ctx, tc)
	if err != nil {
		return "", false, fmt.Errorf("agent: bài tập: %w", err)
	}
	candidates := make([]ExamScore, len(all))
	for i, r := range all {
		candidates[i].Title = zeroless(r.Title)
	}
	got, specific := matchExams(zeroless(scoreText(text)), candidates, true)
	if !specific || len(got) != 1 {
		return "", false, nil
	}
	var id uuid.UUID
	for _, r := range all {
		if zeroless(r.Title) == got[0].Title {
			id = r.ID
			break
		}
	}
	b, ok, err := a.Brief(ctx, tc, id)
	if err != nil || !ok {
		return "", false, err
	}
	return briefText(b), true, nil
}

func briefText(b AssignmentBrief) string {
	s := fmt.Sprintf("«%s», hạn nộp %s.", b.Title, chatDate(b.DueAt))
	if b.AllowLate {
		s += " Bài này cho nộp muộn theo quy định của giảng viên."
	}
	desc, cut := cutKeepLines(b.Description, briefMax)
	if desc == "" {
		return s + "\n\nGiảng viên chưa ghi mô tả cho bài này. Bạn mở mục Bài tập → «" + b.Title + "» để xem tệp đề, hoặc hỏi giảng viên nhé."
	}
	s += "\n\nYêu cầu giảng viên ghi trong đề:\n" + desc
	if cut {
		s += "\n\nĐề còn dài hơn, bạn xem đầy đủ ở mục Bài tập → «" + b.Title + "»."
	}
	return s
}

// cutKeepLines cắt theo số ký tự nhưng giữ xuống dòng (đề bài hay có danh sách ý); cut = đã cắt bớt.
func cutKeepLines(s string, n int) (string, bool) {
	s = strings.TrimSpace(s)
	r := []rune(s)
	if len(r) <= n {
		return s, false
	}
	return strings.TrimRightFunc(string(r[:n]), func(c rune) bool { return c == ' ' || c == '\n' || c == '\t' }) + "…", true
}
