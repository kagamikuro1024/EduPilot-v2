package chat

import (
	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/store"
)

// historyAfterCrisis chỉ giữ các lượt mới hơn lần hỗ trợ gần nhất. Không lùi qua mốc này
// để nhúng lại câu cũ hoặc dựng lời nhắc. rows mới nhất trước, chỉ dùng trong luồng sinh chữ.
func historyAfterCrisis(rows []store.ChatHistoryRow) []store.ChatHistoryRow {
	for i, row := range rows {
		user := row.Role == store.ChatRoleUSER
		if !row.Crisis && !(user && agent.DetectIntent(row.Content) == agent.IntentCrisis) &&
			!(row.UnlabeledSource != "" && agent.DetectIntent(row.UnlabeledSource) == agent.IntentCrisis) {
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
