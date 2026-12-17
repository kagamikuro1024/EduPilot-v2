package exam

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/stretchr/testify/require"
)

type cappedSuggestions struct{ calls int }

func (c *cappedSuggestions) Structured(context.Context, llm.Request, json.RawMessage) (json.RawMessage, error) {
	c.calls++
	return nil, fmt.Errorf("suggest: %w", llm.ErrDailyCap)
}

func TestSuggestionDefersAtDailyCap(t *testing.T) {
	for _, prompt := range []string{mcqPrompt, testsPrompt} {
		provider := &cappedSuggestions{}
		w := Worker{LLM: provider}
		_, err := w.llmCall(t.Context(), prompt, "TCP")
		require.ErrorIs(t, err, llm.ErrDailyCap)
		require.Equal(t, 1, provider.calls)
	}
}
