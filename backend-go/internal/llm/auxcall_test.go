package llm_test

import (
	"encoding/json"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/provider"
)

// Lời gọi phụ (viết lại câu hỏi, nhúng câu viết lại) chỉ được thu lượt khi sau đó còn lượt cho lần sinh CHAT cuối; vẫn bị tính lượt, và kiểm + thu nguyên tử khi chạy song song.
func TestCallKeepPreservesFinalChatCall(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	aux := llm.WithCallKeep(ctx, 1)

	t.Run("chat phụ rồi chat chính", func(t *testing.T) {
		cc := llm.NewMemCallCap()
		g, _ := capGW(t, llm.CapLimits{Max: 3}, cc, &stub{name: "A"})
		for range 2 {
			_, err := g.Chat(aux, chatReq())
			require.NoError(t, err)
		}
		_, err := g.Chat(aux, chatReq())
		require.ErrorIs(t, err, llm.ErrDailyCap, "lượt cuối dành cho CHAT")
		_, err = g.Chat(ctx, chatReq())
		require.NoError(t, err, "lần sinh câu trả lời vẫn gửi được")
		total, _, _ := cc.Usage(ctx, "22371214")
		require.EqualValues(t, 3, total, "lời gọi phụ không được miễn tính lượt")
	})
	t.Run("nhúng phụ cũng bị giữ chỗ", func(t *testing.T) {
		g, _ := capGW(t, llm.CapLimits{Max: 2}, llm.NewMemCallCap(), &stub{name: "A"})
		_, err := g.Embed(aux, embedN(1))
		require.NoError(t, err)
		_, err = g.Embed(aux, embedN(1))
		require.ErrorIs(t, err, llm.ErrDailyCap)
		_, err = g.Chat(ctx, chatReq())
		require.NoError(t, err)
	})
	t.Run("sinh viên: phần riêng cũng giữ một lượt", func(t *testing.T) {
		g, _ := capGW(t, llm.CapLimits{Max: 10, StudentMax: 2}, llm.NewMemCallCap(), &stub{name: "A"})
		stu := llm.WithCallGroup(aux, llm.GroupStudent)
		_, err := g.Chat(stu, chatReq())
		require.NoError(t, err)
		_, err = g.Chat(stu, chatReq())
		require.ErrorIs(t, err, llm.ErrDailyCap)
		_, err = g.Chat(llm.WithCallGroup(ctx, llm.GroupStudent), chatReq())
		require.NoError(t, err)
	})
	t.Run("song song: không lời gọi phụ nào ăn lượt cuối", func(t *testing.T) {
		cc := llm.NewMemCallCap()
		g, _ := capGW(t, llm.CapLimits{Max: 5}, cc, &stub{name: "A"})
		var wg sync.WaitGroup
		for range 12 {
			wg.Go(func() { _, _ = g.Chat(aux, chatReq()) })
		}
		wg.Wait()
		total, _, _ := cc.Usage(ctx, "22371214")
		require.EqualValues(t, 4, total)
		_, err := g.Chat(ctx, chatReq())
		require.NoError(t, err)
	})
}

// Đầu ra đúng JSON nhưng sai schema thì nhà vẫn sống: không tính vào mạch ngắt dùng chung với CHAT. Đầu ra không đọc được thành JSON vẫn tính như trước.
func TestSchemaOnlyFailureDoesNotCountToBreaker(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct {
		out       string
		wantKinds []provider.Kind
	}{
		"sai schema":        {`{"label":"khac","confidence":2}`, []provider.Kind{""}},
		"không phải JSON":   {`<html>502</html>`, []provider.Kind{provider.KindBadResponse}},
		"JSON thiếu trường": {`{"label":"hoi_dap"}`, []provider.Kind{""}},
	} {
		bg := &breakerGate{}
		g, _ := newGatewayWithGate(t, bg, &stub{name: "A", chat: func(int, provider.ChatOpts) (provider.Result, error) {
			return provider.Result{Text: c.out}, nil
		}})
		_, err := g.Structured(t.Context(), llm.Request{Task: llm.TaskClassify, Messages: userMsg("hỏi")}, json.RawMessage(classifySchema))
		require.ErrorIs(t, err, llm.ErrAllProvidersFailed, name)
		bg.mu.Lock()
		require.Equal(t, c.wantKinds, bg.reports, name)
		bg.mu.Unlock()
	}
}
