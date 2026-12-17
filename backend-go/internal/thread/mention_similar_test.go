package thread_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/thread"
)

// TLR-10: `similar-confirmed` nhúng cách đọc «trung tính» của chữ đang soạn: tag người → «bạn học», `@{ai}` bỏ, dấu thoát bỏ; dấu không có mục `mentions` là chữ.
func TestMentionSimilarConfirmedEmbedsNeutral(t *testing.T) {
	var embedded string
	svc := thread.Service{Suggest: thread.SuggestConfig{Gate: suggestGate(true)}, FW: &thread.Firewall{Embed: func(_ context.Context, text string) ([]float32, error) {
		embedded = text
		return nil, errors.New("dừng ở đây: chỉ xem chữ đem nhúng")
	}}}
	m := thread.MentionInput{Slot: 1, MemberID: uuid.New()}
	for _, tc := range []struct {
		q    string
		in   []thread.MentionInput
		want string
	}{
		{`@{1} giải thích giúp mình @{ai} về TCP`, []thread.MentionInput{m}, "bạn học giải thích giúp mình về TCP"},
		{`@{1} giải thích giúp mình \@{1} về \\ TCP`, []thread.MentionInput{m}, `bạn học giải thích giúp mình @{1} về \ TCP`},
		{`giải thích @{1} giúp mình về TCP`, nil, "giải thích @{1} giúp mình về TCP"},
		{`câu hỏi thường không dấu đặc biệt`, nil, "câu hỏi thường không dấu đặc biệt"},
	} {
		embedded = ""
		rows, err := svc.SimilarConfirmed(t.Context(), thread.Actor{}, uuid.New(), tc.q, tc.in...)
		require.NoError(t, err)
		require.Empty(t, rows)
		require.Equal(t, tc.want, embedded, tc.q)
	}
	// hình dạng `mentions` sai không chặn việc soạn bài và không nhúng gì.
	embedded = ""
	rows, err := svc.SimilarConfirmed(t.Context(), thread.Actor{}, uuid.New(), `không có dấu nào cả`, m)
	require.NoError(t, err)
	require.Empty(t, rows)
	require.Empty(t, embedded)
}
