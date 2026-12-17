package insight

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/llm"
)

type capNamer struct {
	llm.Client
	err   error
	calls int
}

func (c *capNamer) Structured(context.Context, llm.Request, json.RawMessage) (json.RawMessage, error) {
	c.calls++
	return nil, c.err
}

func namedPayload() Payload {
	t := Topic{Rank: 1, Name: "tukhoa1", Keywords: []string{"tukhoa1"}, NamedBy: namedByFallback, Examples: []string{"TCP bắt tay thế nào?"}}
	t.samples = t.Examples
	return Payload{Schema: PayloadSchema, Topics: []Topic{t}}
}

// Gom chủ đề (việc nền) gặp hết lượt AI trong ngày ở bước đặt tên: trả NGUYÊN lỗi để Runner hoãn sang ngày mai, KHÔNG lưu báo cáo với tên tạm
// (tên tạm chỉ dành cho lỗi nhà cung cấp, AC10).
func TestDailyCapDeferInsightName(t *testing.T) {
	p := namedPayload()
	cap := &capNamer{err: fmt.Errorf("gateway: %w", &llm.DailyCapError{ResetAt: time.Now().Add(time.Hour)})}
	err := (&Service{LLM: cap}).name(t.Context(), &p, 0)
	if !errors.Is(err, llm.ErrDailyCap) {
		t.Fatalf("err = %v, muốn errors.Is ErrDailyCap", err)
	}
	if cap.calls != 1 {
		t.Fatalf("calls = %d", cap.calls)
	}

	// Lỗi nhà cung cấp thường vẫn rơi về tên tạm, không lỗi.
	p = namedPayload()
	cap = &capNamer{err: &llm.ErrUnavailable{Reason: llm.ReasonAllFailed}}
	if err := (&Service{LLM: cap}).name(t.Context(), &p, 0); err != nil {
		t.Fatalf("lỗi thường phải dùng tên tạm, nhận %v", err)
	}
	if p.Topics[0].NamedBy != namedByFallback {
		t.Fatalf("NamedBy = %q", p.Topics[0].NamedBy)
	}
}
