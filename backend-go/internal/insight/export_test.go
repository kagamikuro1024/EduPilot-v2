package insight

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
)

// Generate đồng bộ (không qua hàng đợi) cho test.
func (s *Service) RunNow(ctx context.Context, owner, course uuid.UUID, days int) (any, error) {
	return s.generate(ctx, owner, payload{CourseID: course, PeriodDays: days}, func(int, string) {})
}

type unavailableNamer struct {
	llm.Client
	input string
}

func (n *unavailableNamer) Structured(_ context.Context, r llm.Request, _ json.RawMessage) (json.RawMessage, error) {
	n.input = r.Messages[1].Content
	return nil, errors.New("nhà cung cấp gián đoạn")
}

func TestZeroSampleReportJSONAndExport(t *testing.T) {
	failing := &unavailableNamer{}
	for _, c := range []struct {
		name string
		llm  llm.Client
	}{
		{"không có LLM", nil},
		{"LLM lỗi khi đặt tên nhóm có mẫu", failing},
	} {
		t.Run(c.name, func(t *testing.T) {
			topics := make([]Topic, 9)
			for i := range topics {
				token := fmt.Sprintf("tukhoa%d", i+1)
				topics[i] = Topic{Rank: i + 1, Name: token, Keywords: []string{token}, Recommendation: token, NamedBy: namedByFallback, Examples: []string{}}
			}
			topics[0].Examples = []string{"TCP bắt tay thế nào?"}
			topics[0].samples = topics[0].Examples
			p := Payload{Schema: PayloadSchema, Topics: topics}
			s := &Service{LLM: c.llm}
			require.NoError(t, s.name(t.Context(), &p, 0))
			raw, err := json.Marshal(p)
			require.NoError(t, err)
			md := markdown(Report{Payload: p})
			for _, rank := range []int{8, 9} {
				topic := p.Topics[rank-1]
				require.Equal(t, fmt.Sprintf("Chủ đề %d", rank), topic.Name)
				require.Empty(t, topic.Recommendation)
				require.Equal(t, namedByFallback, topic.NamedBy)
				require.NotNil(t, topic.Keywords, "JSON phải là []")
				require.Empty(t, topic.Keywords)
				require.Contains(t, md, fmt.Sprintf("## %d. Chủ đề %d", rank, rank))
				token := fmt.Sprintf("tukhoa%d", rank)
				require.NotContains(t, string(raw), token)
				require.NotContains(t, md, token)
			}
			require.Equal(t, "tukhoa1", p.Topics[0].Name, "lỗi đặt tên không bỏ tên tạm của nhóm có mẫu")
			if c.llm != nil {
				require.Contains(t, failing.input, "TCP bắt tay thế nào?")
				require.NotContains(t, failing.input, "tukhoa8")
			}
		})
	}
}
