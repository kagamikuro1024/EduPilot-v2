package thread

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/llm"
)

// Decider là phần của cổng LLM mà cổng THREADS_PRECHECK dùng: Structured (fallback) + Cascade (decision model, D60).
type Decider interface {
	llm.Client
	Cascade(ctx context.Context, gate llm.DecideGate, req llm.DecideRequest, pol llm.Policy, fb llm.Fallback, failClosed llm.Verdict) (llm.Verdict, llm.Path, llm.Cause)
}

// DefaultStructuredTimeout là hạn mặc định và tối đa của kiểm bài dự phòng (SRS-DOT-0 §2.3).
const DefaultStructuredTimeout = 6 * time.Second

const (
	privateQID = "private_or_named"
	// Chữ cố định trong mã (SRS 4.3): người dùng không sửa được; cùng câu hỏi cho decision và cho Structured.
	privateQuestion = "Bài sắp đăng công khai cho cả lớp. Bài có để lộ hoặc hỏi chuyện riêng của một sinh viên cụ thể không, kể cả của chính người viết và kể cả khi không nêu tên? Chuyện riêng: điểm và kết quả học, vắng mặt, vi phạm, sức khoẻ, gia đình, tiền bạc, tình cảm. Không tính: câu hỏi chung về quy chế, lịch của cả lớp, kiến thức môn học, nhân vật có trong bài giảng."
	// answer là chuỗi "no" | "yes" (không phải boolean): giá trị đầu của enum là "no" nên provider giả tất định mặc định "không" (đường fallback không chặn nhầm ở dev / demo).
	privateSchema = `{"type":"object","properties":{"answer":{"type":"string","enum":["no","yes"]}},"required":["answer"],"additionalProperties":false}`
)

// errCheckUnavailable: decision và model dự phòng đều lỗi nên chưa biết bài có riêng tư hay không. Không cho đăng, nhưng cũng KHÔNG kết luận là bài riêng tư.
var errCheckUnavailable = errors.New("thread: cổng kiểm bài không kết luận được")

// CheckPublish là tường lửa của MỌI đường LƯU bài công khai: luật (CheckPost) rồi cổng decision.
// Luật đã chặn → trả ngay, KHÔNG gọi decision (AC1/AC3: chỉ thêm chặn, không đường nào gỡ chặn của luật).
// Cổng tắt / chưa có provider → đúng kết quả của luật (như trước 10.5). `precheck` (đang gõ) và RecordSwitched vẫn dùng CheckPost: không gọi decision (AC5).
func (f *Firewall) CheckPublish(ctx context.Context, courseID uuid.UUID, title, body string) (Verdict, error) {
	v, err := f.CheckPost(ctx, courseID, title, body)
	if err != nil || !v.Allowed || f.Decider == nil {
		return v, err
	}
	return f.publishGate(ctx, courseID, title+"\n"+body, v, title, body)
}

// CheckPublishBody như CheckPublish cho nội dung ở dạng lưu có tag (SRS §5.7): luật chạy trên cách đọc «nhận diện», cổng riêng tư nhận cách đọc «trung tính».
// `RedactedBody` trả về ở dạng lưu, giữ nguyên tag.
func (f *Firewall) CheckPublishBody(ctx context.Context, courseID uuid.UUID, title, stored string) (Verdict, error) {
	v, err := f.CheckPostBody(ctx, courseID, title, stored)
	if err != nil || !v.Allowed || f.Decider == nil {
		return v, err
	}
	return f.publishGate(ctx, courseID, title+"\n"+NeutralText(stored, new(true)), v, title, stored)
}

// publishGate là cổng decision (THREADS_PRECHECK) sau khi luật đã cho qua. `input` là chữ đem hỏi mô hình; `title`, `body` là bản trả lại người gọi khi bị chặn.
func (f *Firewall) publishGate(ctx context.Context, courseID uuid.UUID, input string, v Verdict, title, body string) (Verdict, error) {
	ctx = llm.WithIdentity(ctx, llm.Identity{CourseID: &courseID})
	req := llm.DecideRequest{Lane: llm.LaneInteractive, Input: input, Questions: []llm.Question{llm.NoulQ{ID: privateQID, Text: privateQuestion}}}
	timeout := min(f.StructuredTimeout, DefaultStructuredTimeout)
	if timeout <= 0 {
		timeout = DefaultStructuredTimeout
	}
	fb := func(ctx context.Context, cause llm.Cause) (llm.Verdict, error) {
		if cause == llm.CauseQuota {
			return llm.Verdict{}, nil // hết lượt Jev: luật tất định đã cho qua, không gọi mô hình sinh chữ
		}
		ctx, cancel := context.WithTimeout(ctx, timeout)
		defer cancel()
		raw, err := f.Decider.Structured(llm.WithSingleDispatch(ctx), llm.Request{Task: llm.TaskClassify, Messages: []llm.Message{
			{Role: "system", Content: privateQuestion + " Trả lời answer=yes nếu có, answer=no nếu không."},
			{Role: "user", Content: input}}}, json.RawMessage(privateSchema))
		if errors.Is(err, llm.ErrDailyCap) {
			return llm.Verdict{}, nil // không dispatch mô hình dự phòng; luật đã cho qua
		}
		if err != nil {
			return llm.Verdict{}, err
		}
		var out struct {
			Answer string `json:"answer"`
		}
		if err := json.Unmarshal(raw, &out); err != nil || (out.Answer != "yes" && out.Answer != "no") {
			return llm.Verdict{}, llm.ErrBadRequest
		}
		return llm.Verdict{Yes: out.Answer == "yes"}, nil
	}
	dv, path, _ := f.Decider.Cascade(ctx, llm.GateThreads, req, llm.AddOnly{QID: privateQID}, fb, llm.Verdict{Yes: true}) // fail-closed = chặn
	if path == llm.PathFailClosed {
		return Verdict{}, errCheckUnavailable
	}
	if path == llm.PathNotUsed || !dv.Yes {
		return v, nil
	}
	v.Allowed, v.Personal = false, true
	v.Reasons = []Reason{{Type: "PERSONAL_QUESTION", Count: 1}}
	v.RedactedTitle, v.RedactedBody = title, body // câu hỏi riêng tư không có khoảng để thay
	return v, nil
}
