package seedtool

import (
	"os"
	"regexp"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestDemoUnknownQuestionCannotProduceEmptyAnswer(t *testing.T) {
	_, err := ParseChatPlan([]byte(`{"sessions":[{"turns":[{"q":"Câu mới chưa có đáp án", "a":""}]}]}`))
	require.Error(t, err)
}

func TestDemoUnsourcedAndScopedAnswers(t *testing.T) {
	general, err := (ChatTurn{Question: "Ransomware hoạt động như thế nào?"}).reply()
	require.NoError(t, err)
	require.Regexp(t, `^Minh hoạ kiến thức chung: .+`, general.text)
	require.Empty(t, general.sources)
	missing, err := (ChatTurn{Question: "Điều kiện để được dự thi cuối kỳ là gì?"}).reply()
	require.NoError(t, err)
	require.Contains(t, missing.text, "Mình chưa tìm thấy")
	require.Empty(t, missing.sources)
	for _, question := range []string{
		"Sinh viên bị cảnh báo học vụ khi nào?",
		"Khi nào sinh viên bị buộc thôi học?",
		"Sinh viên được bảo lưu kết quả học tập trong trường hợp nào?",
	} {
		answer, err := (ChatTurn{Question: question}).reply()
		require.NoError(t, err)
		require.Contains(t, answer.text, "Trường Quốc tế, ĐHQGHN")
		require.Len(t, answer.sources, 1)
		require.Equal(t, rulesPDF, answer.sources[0].sha)
	}
}

func TestDemoTurnScope(t *testing.T) {
	s := ChatSession{Email: "sv.gioi@edupilot.local", Key: "seed-chat-session-sv.gioi-0"}
	require.True(t, s.demoTurn("761987", "seed-chat-sv.gioi-0-0", 0))
	require.False(t, s.demoTurn("761988", "seed-chat-sv.gioi-0-0", 0))
	require.False(t, s.demoTurn("761987", "seed-chat-sv.kha-0-0", 0))
	s.Email = "sv.gioi@example.org"
	require.False(t, s.demoTurn("761987", "seed-chat-sv.gioi-0-0", 0))
	s = ChatSession{Email: "sv31@edupilot.local", Key: "seed-chat2-session-sv31"}
	require.True(t, s.demoTurn("761988", "seed-chat2-sv31-1", 1))
	require.False(t, s.demoTurn("761988", "seed-chat2-sv31-2", 2))
}

func TestDemoCatalogAnswersEverySeedQuestion(t *testing.T) {
	data, err := os.ReadFile("../../../scripts/chat-seed-data.mjs")
	require.NoError(t, err)
	topics := regexp.MustCompile(`(?s)export const TOPIC_[ABCD] = \[(.*?)\];`).FindAllSubmatch(data, -1)
	questions := regexp.MustCompile(`(?m)^  "([^"]+)",`)
	answers := map[string]string{}
	for _, topic := range topics {
		for _, match := range questions.FindAllSubmatch(topic[1], -1) {
			q := string(match[1])
			reply, ok := demoReply(q)
			require.True(t, ok, q)
			require.NotEmpty(t, reply.text)
			require.NotContains(t, answers, reply.text, q)
			answers[reply.text] = q
		}
	}
	require.Len(t, answers, 55)
	reply, ok := demoReply("Phishing là gì và làm sao nhận ra một email lừa đảo?")
	require.True(t, ok)
	require.Contains(t, reply.text, "mật khẩu")
	require.Contains(t, reply.text, "[1]")
	require.Contains(t, reply.text, "[2]")
	require.Len(t, reply.sources, 2)
	require.Equal(t, 24, reply.sources[0].page)
	require.Equal(t, 116, reply.sources[1].page)
	require.Contains(t, reply.sources[0].excerpt, "credit card numbers or passwords")
	require.Contains(t, reply.sources[1].excerpt, "validate identities")
}
