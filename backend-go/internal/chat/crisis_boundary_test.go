package chat

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/store"
)

func TestHistoryAfterCrisis(t *testing.T) {
	user := func(text string) store.ChatHistoryRow {
		return store.ChatHistoryRow{Role: store.ChatRoleUSER, Content: text}
	}
	assistant := func(text string) store.ChatHistoryRow {
		return store.ChatHistoryRow{Role: store.ChatRoleASSISTANT, Content: text}
	}
	newest, old := user("Câu học tập mới"), user("Câu học tập cũ")
	crisis, support := user("Em không muốn sống nữa"), assistant("Hỗ trợ giả lập")
	tagged := assistant("Hỗ trợ được nhận diện qua intent")
	tagged.Crisis = true
	legacy := assistant("Hỗ trợ không có intent và USER ngoài trang")
	legacy.UnlabeledSource = crisis.Content
	orphan := assistant("Phản hồi cũ không dò được USER gốc")
	orphan.UnlinkedAssistant = true
	linked := assistant("Phản hồi cũ dò được USER gốc bình thường")
	linked.UnlabeledSource = old.Content
	delayed := assistant("Phản hồi mới cho lượt trước đã xác minh được nguồn")
	delayed.SourceID = uuid.New()
	delayed.UnlabeledSource = old.Content
	for _, tc := range []struct {
		name string
		rows []store.ChatHistoryRow
		want []store.ChatHistoryRow
	}{
		{"không có khủng hoảng", []store.ChatHistoryRow{newest, old}, []store.ChatHistoryRow{newest, old}},
		{"cặp có intent", []store.ChatHistoryRow{newest, tagged, crisis, old}, []store.ChatHistoryRow{newest}},
		{"cặp cũ thiếu cả nhãn và liên kết", []store.ChatHistoryRow{newest, support, crisis, old}, []store.ChatHistoryRow{newest}},
		{"chỉ có assistant thiếu nhãn vì LIMIT", []store.ChatHistoryRow{newest, legacy}, []store.ChatHistoryRow{newest}},
		{"cắt qua trợ lý mồ côi", []store.ChatHistoryRow{newest, orphan, old}, []store.ChatHistoryRow{newest}},
		{"giữ trợ lý không nhãn nhưng ghép được USER thường", []store.ChatHistoryRow{newest, linked, old}, []store.ChatHistoryRow{newest, linked, old}},
		{"lượt vừa rồi là hỗ trợ", []store.ChatHistoryRow{tagged, crisis, old}, nil},
		{"giữ phản hồi đã xác minh dù đứng sát USER hỗ trợ", []store.ChatHistoryRow{newest, delayed, crisis, old}, []store.ChatHistoryRow{newest, delayed}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := historyAfterCrisis(tc.rows)
			require.Len(t, got, len(tc.want))
			for i := range got {
				require.True(t, got[i] == tc.want[i], "giữ sai ngữ cảnh sau mốc hỗ trợ")
			}
		})
	}
}
