package chat

import (
	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/store"
)

// historyAfterCrisis không lùi qua lượt hỗ trợ hoặc phản hồi không xác minh được USER gốc.
// rows mới nhất trước, chỉ dùng để dựng ngữ cảnh sinh chữ, không dùng cho lịch sử hiển thị.
func historyAfterCrisis(rows []store.ChatHistoryRow) []store.ChatHistoryRow {
	for i, row := range rows {
		user := row.Role == store.ChatRoleUSER
		boundary := row.Crisis || row.UnlinkedAssistant || (user && outsideHistory(row.Content)) ||
			(row.UnlabeledSource != "" && outsideHistory(row.UnlabeledSource))
		if !boundary {
			continue
		}
		if user { // bỏ phản hồi cũ không rõ nguồn, không bỏ phản hồi có USER gốc đã xác minh
			for i > 0 && rows[i-1].Role == store.ChatRoleASSISTANT && rows[i-1].SourceID == uuid.Nil {
				i--
			}
		}
		return rows[:i]
	}
	return rows
}

func outsideHistory(text string) bool {
	return agent.DetectIntent(text) == agent.IntentCrisis || agent.LessonPart(text) != text
}
