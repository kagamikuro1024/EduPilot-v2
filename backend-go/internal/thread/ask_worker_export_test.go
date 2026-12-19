package thread

import (
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

// Lối vào cho thread_test: phần thuần của worker `@AI` (không DB, không Redis).

// AskLine là một dòng của khối <thảo_luận>.
type AskLine = askLine

func BuildDiscussion(question, branch []AskLine) string {
	text, _ := buildDiscussion(question, branch)
	return text
}

func AskMessages(discussion string, hits []rag.Hit, asked string, hint bool) []llm.Message {
	return askMessages(discussion, hits, asked, hint, regulationQuestion(asked, discussion) != "")
}

func AskPart(text string, escaped *bool) string { return askPart(text, escaped) }

func AskRole(kind, role string, questioner bool) string { return askRole(kind, role, questioner) }

// AnswerHint: ok = kết quả decision dùng được; p = P(xin lời giải); has = có câu trả lời cho câu hỏi thứ hai.
func AnswerHint(got, ok, has bool, p float64) bool {
	return answerHint(scopeResult{ok: ok, hint: p, hintOK: has}, got)
}

const AskDiscussionMax = askDiscussionMax
