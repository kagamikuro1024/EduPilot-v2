package grading

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
)

type capClient struct {
	llm.Client
	calls int
}

func (c *capClient) Structured(context.Context, llm.Request, json.RawMessage) (json.RawMessage, error) {
	c.calls++
	return nil, fmt.Errorf("gateway: %w", &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)})
}

// Trích công thức (việc nền) gặp hết lượt AI trong ngày: trả NGUYÊN lỗi hết lượt (để Runner hoãn), đúng một lời gọi, không UserError «AI đang không dùng được».
func TestDailyCapDeferGradeSchemeExtract(t *testing.T) {
	c := &capClient{}
	s := &Service{LLM: c}
	_, err := s.callLLM(t.Context(), []Page{{No: 1, Text: "quy chế"}})
	if !errors.Is(err, llm.ErrDailyCap) {
		t.Fatalf("err = %v, muốn errors.Is ErrDailyCap", err)
	}
	var ue *jobs.UserError
	if errors.As(err, &ue) {
		t.Fatalf("không được đổi thành UserError: %v", ue)
	}
	if c.calls != 1 {
		t.Fatalf("calls = %d, muốn 1 (không thử lại)", c.calls)
	}
}
