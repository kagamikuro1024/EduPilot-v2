package thread

import (
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/store"
)

// Test đơn vị (chạy với -short, không cần Docker): luật chọn câu hay nhất (SRS 3.4, 6.5) và dựng mục tri thức theo từng câu AI (SRS 5.9).

func TestPlanBest(t *testing.T) {
	cur, other := uuid.New(), uuid.New()
	human := bestPost{ID: other, Kind: store.PostKindHUMAN, State: store.PostVerificationNONE, Version: 3}
	ai := func(st store.PostVerification) bestPost {
		return bestPost{ID: other, Kind: store.PostKindAI, State: st, Version: 3}
	}
	with := func(p bestPost, f func(*bestPost)) bestPost { f(&p); return p }
	in := BestIn{PostID: other, PostVersion: 3, Version: 7}
	th := bestThread{Version: 7, BestPostID: &cur}

	for _, c := range []struct {
		name   string
		th     bestThread
		p      bestPost
		in     BestIn
		want   bestAction
		code   string
		status int
	}{
		{name: "bài của người", th: th, p: human, in: in, want: bestSelect},
		{name: "câu AI đã xác nhận", th: th, p: ai(store.PostVerificationVERIFIED), in: in, want: bestSelect},
		{name: "câu AI đã sửa", th: th, p: ai(store.PostVerificationCORRECTED), in: in, want: bestSelect},
		{name: "câu AI chờ: xác nhận rồi chọn", th: th, p: ai(store.PostVerificationPENDING), in: in, want: bestVerifyThenSelect},
		{name: "chưa có câu nào được chọn", th: bestThread{Version: 7}, p: human, in: in, want: bestSelect},
		{name: "chọn lại câu đang chọn: không đổi, không cần khớp version", th: bestThread{Version: 9, BestPostID: &other}, p: with(human, func(p *bestPost) { p.Version = 99 }), in: in, want: bestNoop},
		{name: "version câu hỏi cũ", th: bestThread{Version: 8, BestPostID: &cur}, p: human, in: in, code: apierr.VersionConflict, status: http.StatusConflict},
		{name: "version bài cũ (tác giả vừa sửa)", th: th, p: with(human, func(p *bestPost) { p.Version = 4 }), in: in, code: apierr.VersionConflict, status: http.StatusConflict},
		{name: "bài đã xoá", th: th, p: with(human, func(p *bestPost) { p.Deleted = true }), in: in, code: apierr.PostStateConflict, status: http.StatusConflict},
		{name: "bài đang ẩn", th: th, p: with(human, func(p *bestPost) { p.Hidden = true }), in: in, code: apierr.PostStateConflict, status: http.StatusConflict},
		{name: "câu AI đã loại", th: th, p: ai(store.PostVerificationREJECTED), in: in, code: apierr.PostStateConflict, status: http.StatusConflict},
		{name: "version cũ thắng trạng thái (Staff cần tải lại trước)", th: th, p: with(human, func(p *bestPost) { p.Hidden, p.Version = true, 4 }), in: in, code: apierr.VersionConflict, status: http.StatusConflict},
	} {
		t.Run(c.name, func(t *testing.T) {
			act, err := planBest(c.th, c.p, c.in)
			if c.code == "" {
				require.Nil(t, err)
				require.Equal(t, c.want, act)
				return
			}
			require.NotNil(t, err)
			require.Equal(t, c.code, err.Code)
			require.Equal(t, c.status, err.Status)
			if c.code == apierr.VersionConflict { // 6.5: kèm {current_version, best_post_id} để Staff tải lại lựa chọn hiện tại
				d, ok := err.Details.(map[string]any)
				require.True(t, ok)
				require.Equal(t, c.th.Version, d["current_version"])
				require.Equal(t, c.th.BestPostID, d["best_post_id"])
			}
		})
	}
}

func TestKnowledgeEntry(t *testing.T) {
	esc := true
	first := knowledgeSrc{PostID: uuid.New(), State: "VERIFIED", Answer: "Được thi lại một lần.", Title: "Thi lại", Question: "Quy chế nói gì?"}
	tag := "@{1} biết hạn nộp không?"
	branch := first
	branch.ReplyTo = new(uuid.New())
	branch.Question = "NỘI DUNG CÂU HỎI GỐC KHÔNG ĐƯỢC LỌT"
	branch.TaggedBody, branch.TaggedEscaped = &tag, &esc

	t.Run("câu AI đầu: tiêu đề + câu hỏi gốc", func(t *testing.T) {
		q, keep := knowledgeEntry(first)
		require.True(t, keep)
		require.Equal(t, "Thi lại\nQuy chế nói gì?", q)
	})
	t.Run("câu AI trong nhánh: tiêu đề + bài đã tag ở dạng trung tính, không có câu hỏi gốc", func(t *testing.T) {
		q, keep := knowledgeEntry(branch)
		require.True(t, keep)
		require.Equal(t, "Thi lại\nbạn học biết hạn nộp không?", q)
		require.NotContains(t, q, "KHÔNG ĐƯỢC LỌT")
	})
	t.Run("bài đã tag không còn hiện: chỉ còn tiêu đề (S10)", func(t *testing.T) {
		b := branch
		b.TaggedBody, b.TaggedEscaped = nil, nil
		q, keep := knowledgeEntry(b)
		require.True(t, keep)
		require.Equal(t, "Thi lại", q)
	})
	t.Run("đã sửa cũng nạp", func(t *testing.T) {
		c := first
		c.State = "CORRECTED"
		_, keep := knowledgeEntry(c)
		require.True(t, keep)
	})
	for _, st := range []string{"PENDING", "REJECTED", "NONE"} {
		t.Run("không nạp khi "+st, func(t *testing.T) {
			c := first
			c.State = st
			_, keep := knowledgeEntry(c)
			require.False(t, keep)
		})
	}
	t.Run("ẩn / xoá (bài, câu hỏi) thì gỡ", func(t *testing.T) {
		c := first
		c.Unavailable = true
		_, keep := knowledgeEntry(c)
		require.False(t, keep)
	})
}
