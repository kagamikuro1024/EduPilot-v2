package chat

import (
	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/store"
)

// historyAfterCrisis không lùi qua lượt hỗ trợ hoặc phản hồi cũ thiếu cả nhãn lẫn USER gốc.
// rows mới nhất trước, chỉ dùng để dựng ngữ cảnh sinh chữ, không dùng cho lịch sử hiển thị.
func historyAfterCrisis(rows []store.ChatHistoryRow) []store.ChatHistoryRow {
	for i, row := range rows {
		user := row.Role == store.ChatRoleUSER
		boundary := row.Crisis || row.UnlinkedAssistant || (user && agent.DetectIntent(row.Content) == agent.IntentCrisis) ||
			(row.UnlabeledSource != "" && agent.DetectIntent(row.UnlabeledSource) == agent.IntentCrisis)
		if !boundary {
			continue
		}
		if user { // phản hồi cũ thiếu nhãn/quan hệ rõ ràng: bỏ cả ASSISTANT sát ngay sau USER này
			for i > 0 && rows[i-1].Role == store.ChatRoleASSISTANT {
				i--
			}
		}
		return rows[:i]
	}
	return rows
}
