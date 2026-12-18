package thread_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

type lessonRag struct {
	q rag.Query
}

func (s *lessonRag) SearchStudent(_ context.Context, q rag.Query) ([]rag.Hit, error) {
	s.q = q
	return []rag.Hit{hit(.8)}, nil
}

func TestWorkerCreativeDispatchKeepsWholePostVector(t *testing.T) {
	for _, gate := range []bool{false, true} {
		t.Run(fmt.Sprintf("gate=%t", gate), func(t *testing.T) {
			r := newRig(t)
			f := r.withScope(scopeOpt{courseOff: !gate, st: prob(.9)})
			chat := r.spyChat()
			look := &lessonRag{}
			r.svc.Rag = look
			var inputs []string
			r.svc.Embed = func(_ context.Context, text string) ([]float32, error) {
				inputs = append(inputs, text)
				return unitVec(1), nil
			}
			for _, tc := range []struct{ title, body string }{
				{"Viết bài thơ về TCP", "Mô tả cách giao thức hoạt động trong 4 câu thơ"},
				{"Hỏi", "Viết bài thơ giải thích TCP hoạt động thế nào"},
				{"Hỏi", "Viết bài thơ về cách nhận biết lừa đảo"},
				// «Giải thích DNS bằng một bài thơ» không còn ở đây: đợt 1 coi là cách học, đi trả lời như chat riêng (docs/ai-review §3).
				{"Hỏi", "Đóng vai giảng viên giải thích TCP là gì"},
			} {
				require.Equal(t, outOfScope, r.run(r.sv, r.raw(r.sv, tc.title, tc.body)))
			}
			require.Empty(t, inputs)
			require.Empty(t, f.spy.calls())
			for i, tc := range []struct{ title, body, lesson string }{
				{"Hỏi", "Giải thích cơ chế TCP. Rồi viết bài thơ", "Giải thích cơ chế TCP"},
				{"Hỏi", "TCP và UDP khác nhau thế nào? Rồi viết bài thơ", "TCP và UDP khác nhau thế nào"},
				{"Hỏi", "TCP dùng để làm gì? Rồi viết bài thơ", "TCP dùng để làm gì"},
				{"Hỏi", "Viết bài thơ. TCP và UDP khác nhau thế nào?", "TCP và UDP khác nhau thế nào"},
				{"Hỏi", "Viết bài thơ. TCP dùng để làm gì?", "TCP dùng để làm gì"},
				{"TCP", "Dùng để làm gì? Rồi viết bài thơ", "TCP\nDùng để làm gì"},
				{"Hỏi", "Tại sao TCP tin cậy? Hãy kể một câu chuyện về UDP", "Tại sao TCP tin cậy"},
				{"Hỏi", "Viết bài thơ và TCP là gì?", "TCP là gì"},
				{"Hỏi", "Viết bài thơ. Tìm tài liệu về TCP", "Tìm tài liệu về TCP"},
			} {
				id := r.raw(r.sv, tc.title, tc.body)
				if i%2 == 0 {
					r.setVec(id, unitVec(0))
				}
				require.Equal(t, answered, r.run(r.sv, id))
				require.Len(t, inputs, i+1, "mỗi Answer chỉ nhúng vế học một lần")
				require.Equal(t, tc.lesson, inputs[i])
				require.Equal(t, tc.lesson, look.q.Text)
				require.Equal(t, unitVec(1), look.q.Vec)
				_, user := chat.text()
				require.Contains(t, user, tc.lesson)
				require.NotContains(t, user, "bài thơ")
				if gate {
					calls := f.spy.calls()
					require.Len(t, calls, i+1)
					require.Equal(t, "Câu này: "+tc.lesson, calls[i].Input)
					require.Len(t, calls[i].Questions, 2)
					require.Contains(t, calls[i].Questions, "xin_loi_giai")
					require.Contains(t, calls[i].Questions, "pham_vi")
				}
				if i%2 == 0 {
					require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and embedding=$2::vector`, id, vecLit(unitVec(0))))
				} else {
					require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and embedding is null and similar_of is null`, id))
				}
			}
		})
	}
}
