package agent

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"slices"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

// Đợt 3, mục 11: lớp ít tài liệu thì đưa TOÀN BỘ tài liệu vào lời nhắc thay cho 8 đoạn truy xuất. Bật bằng CHAT_FULL_CONTEXT (mặc định tắt).
// Khối tài liệu đứng ở tin user đầu tiên, ngay sau system và trước lịch sử: phần đầu lời nhắc giống hệt giữa các câu hỏi của cùng lớp, nên nhà cung cấp
// có bộ nhớ đệm tiền tố (prompt caching tự động theo tiền tố) tính phần đó rẻ hơn. Dữ liệu vẫn ở vai user (SRS 4.5), không đưa vào system.
// Tổng chữ vượt CHAT_FULL_CONTEXT_MAX_CHARS → quay về truy xuất như cũ. Truy xuất vẫn chạy: lưới an toàn RAG_GATE_FLOOR và độ tin cậy dùng cosine của nó.

// FullDoc là một tài liệu sinh viên hỏi AI được.
type FullDoc struct {
	ID    uuid.UUID
	Title string
}

// FullContext dựng danh sách đoạn của mọi tài liệu (hoặc của một tài liệu). Không giữ gì trong bộ nhớ tiến trình (luật 10, review #211):
// kết quả dựng chỉ nằm ở Redis (Cache), khoá theo phiên bản tri thức + dấu băm của đúng tập tài liệu được phép lúc hỏi.
// Mỗi lần hỏi đều đọc lại Docs, nên tài liệu bị ẩn / thu hồi quyền hỏi AI rời khối ngay ở câu sau dù phiên bản chưa tăng.
type FullContext struct {
	// Docs: tài liệu READY, sinh viên thấy, dùng cho AI, không phải đáp án (library LibList + can_ask_ai).
	Docs func(ctx context.Context, course uuid.UUID) ([]FullDoc, error)
	// Chunks: giao từng đoạn audience ALL đã nhúng của một tài liệu theo thứ tự ord (DocChunks) cho yield; Title điền sẵn.
	// yield trả false (đã vượt ngưỡng ký tự) thì dừng ngay, không đọc thêm trang nào: lớp lớn không bị đọc hết để rồi bỏ.
	Chunks func(ctx context.Context, course uuid.UUID, doc FullDoc, yield func(rag.Hit) bool) error
	// Version: phiên bản tri thức của lớp (rag.Version). Lỗi đọc phiên bản → không dùng chế độ này, người gọi quay về truy xuất.
	// nil = không có phiên bản: dựng lại mỗi lần, không cache.
	Version  func(ctx context.Context, course uuid.UUID) (int64, error)
	Cache    RedisKV       // nil = không cache (dựng lại mỗi câu hỏi)
	MaxChars int           // CHAT_FULL_CONTEXT_MAX_CHARS, đếm theo ký tự (rune); 0 = DefaultFullContextChars
	TTL      time.Duration // TTL của bản ở Redis; 0 = 10 phút (lưới an toàn, vô hiệu chính là phiên bản + tập tài liệu)
}

// DefaultFullContextChars ≈ 15–20 nghìn token tiếng Việt.
const DefaultFullContextChars = 60000

// fullRev đổi khi cách dựng khối đổi, để bản cũ ở Redis không được dùng lại.
const fullRev = "2" // Cần ord để nhận diện phần tiếp theo của điều khoản.

// fullEntry là bản dựng lưu ở Redis (JSON).
type fullEntry struct {
	Hits []rag.Hit `json:"hits,omitempty"`
	OK   bool      `json:"ok"` // false = quá MaxChars hoặc không có đoạn nào → dùng truy xuất
}

// Load trả đoạn của mọi tài liệu (đúng thứ tự đánh số [1..n] trong khối) và khối ngữ cảnh. ok=false: lớp quá lớn / không có tài liệu /
// không đọc được phiên bản → dùng truy xuất. Hit trả về là bản mới: người gọi sửa Cosine / Score thoải mái.
func (f *FullContext) Load(ctx context.Context, course uuid.UUID) ([]rag.Hit, string, bool, error) {
	return f.load(ctx, course, nil)
}

// LoadDoc như Load nhưng chỉ một tài liệu (sinh viên hỏi trong một tài liệu, ví dụ «tóm tắt tài liệu này»). Tài liệu không thuộc tập
// được phép (ẩn, không cho hỏi AI, là đáp án) → ok=false, người gọi đi đường truy xuất với bộ lọc của nó.
func (f *FullContext) LoadDoc(ctx context.Context, course, doc uuid.UUID) ([]rag.Hit, string, bool, error) {
	return f.load(ctx, course, &doc)
}

func (f *FullContext) load(ctx context.Context, course uuid.UUID, only *uuid.UUID) ([]rag.Hit, string, bool, error) {
	ver := int64(0)
	if f.Version != nil {
		v, err := f.Version(ctx, course)
		if err != nil {
			return nil, "", false, fmt.Errorf("agent: phiên bản tri thức: %w", err)
		}
		ver = v
	}
	docs, err := f.Docs(ctx, course)
	if err != nil {
		return nil, "", false, fmt.Errorf("agent: toàn bộ tài liệu: %w", err)
	}
	if only != nil {
		docs = slices.DeleteFunc(docs, func(d FullDoc) bool { return d.ID != *only })
		if len(docs) == 0 {
			return nil, "", false, nil
		}
	}
	// Thứ tự cố định (tên rồi id) để tiền tố lời nhắc không đổi giữa các câu hỏi.
	slices.SortFunc(docs, func(a, b FullDoc) int {
		return cmp.Or(cmp.Compare(a.Title, b.Title), cmp.Compare(a.ID.String(), b.ID.String()))
	})
	key := ""
	if f.Cache != nil && f.Version != nil {
		key = f.key(course, ver, docs)
		if raw, hit, err := f.Cache.GetString(ctx, key); err == nil && hit {
			var e fullEntry
			if json.Unmarshal([]byte(raw), &e) == nil {
				return f.result(e)
			}
		}
	}
	e, err := f.build(ctx, course, docs)
	if err != nil {
		return nil, "", false, err
	}
	if key != "" {
		if raw, err := json.Marshal(e); err == nil {
			ttl := f.TTL
			if ttl <= 0 {
				ttl = 10 * time.Minute
			}
			_ = f.Cache.SetString(ctx, key, string(raw), int(ttl/time.Second)) // lỗi Redis: lần sau dựng lại, không ảnh hưởng câu này
		}
	}
	return f.result(e)
}

func (f *FullContext) result(e fullEntry) ([]rag.Hit, string, bool, error) {
	if !e.OK || len(e.Hits) == 0 {
		return nil, "", false, nil
	}
	return e.Hits, ContextFromHits(e.Hits), true, nil
}

// key: phiên bản + dấu băm của tập tài liệu (id, tên) theo đúng thứ tự dựng + ngưỡng ký tự.
func (f *FullContext) key(course uuid.UUID, ver int64, docs []FullDoc) string {
	h := sha256.New()
	_, _ = fmt.Fprintf(h, "%s|%d|", fullRev, f.limit())
	for _, d := range docs {
		_, _ = fmt.Fprintf(h, "%s|%s|", d.ID, d.Title)
	}
	return fmt.Sprintf("ep:fullctx:%s:%d:%s", course, ver, hex.EncodeToString(h.Sum(nil)))
}

func (f *FullContext) limit() int {
	if f.MaxChars <= 0 {
		return DefaultFullContextChars
	}
	return f.MaxChars
}

func (f *FullContext) build(ctx context.Context, course uuid.UUID, docs []FullDoc) (fullEntry, error) {
	limit := f.limit()
	var e fullEntry
	total, over := 0, false
	for _, d := range docs {
		err := f.Chunks(ctx, course, d, func(h rag.Hit) bool {
			total += utf8.RuneCountInString(h.Text) + utf8.RuneCountInString(h.Title) // ký tự, không phải byte: tiếng Việt có dấu 2–3 byte mỗi chữ
			if h.Heading != nil {
				total += utf8.RuneCountInString(*h.Heading) // tiêu đề mục cũng nằm trong khối gửi model
			}
			if total > limit {
				over = true
				return false
			}
			h.Cosine, h.Score = 0, 0
			e.Hits = append(e.Hits, h)
			return true
		})
		if err != nil {
			return e, fmt.Errorf("agent: toàn bộ tài liệu: %w", err)
		}
		if over {
			return fullEntry{}, nil // quá lớn: nhớ kết luận này đến khi đổi phiên bản / tập tài liệu; không đọc tài liệu sau
		}
	}
	e.OK = len(e.Hits) > 0
	return e, nil
}

// fullDocsIntro đứng trước khối tài liệu: model biết đây là toàn bộ tài liệu, câu hỏi nằm ở tin sau.
const fullDocsIntro = "Đây là toàn bộ tài liệu của lớp, đánh số [n]. Dùng nó làm <ngữ_cảnh> cho các câu hỏi sau."

// oneDocIntro thay fullDocsIntro khi chỉ có MỘT tài liệu (hỏi theo document_id): không nói «toàn bộ tài liệu của lớp», để model không kết luận lớp không có gì ngoài khối này.
const oneDocIntro = "Đây là toàn văn một tài liệu lớp mà người hỏi đang mở, đánh số [n]; lớp còn tài liệu khác không có ở đây. Dùng nó làm <ngữ_cảnh> cho các câu hỏi sau."

// fullDocsAck là lượt assistant giữ đúng thứ tự user / assistant sau khối tài liệu; cố định để không phá tiền tố được đệm.
const fullDocsAck = "Mình đã đọc tài liệu của lớp."

// mergeFull chép cosine / điểm của các đoạn truy xuất vào đoạn tương ứng của danh sách đầy đủ; đoạn truy xuất không có trong đó
// (tri thức từ Threads, hướng dẫn dùng ứng dụng) đi vào extras, giữ thứ tự truy xuất.
func mergeFull(full, retrieved []rag.Hit) (extras []rag.Hit) {
	at := make(map[uuid.UUID]int, len(full))
	for i, h := range full {
		at[h.ChunkID] = i
	}
	for _, h := range retrieved {
		if i, ok := at[h.ChunkID]; ok && h.ChunkID != uuid.Nil {
			full[i].Cosine, full[i].Score = max(full[i].Cosine, h.Cosine), max(full[i].Score, h.Score)
			continue
		}
		extras = append(extras, h)
	}
	return extras
}

// fullMessages: system (quy tắc) + user (toàn bộ tài liệu) + assistant (cố định) + lịch sử + user (đoạn thêm nếu có + câu hỏi).
func fullMessages(history []llm.Message, fullBlock string, extras []rag.Hit, offset int, question string, oneDoc, policy bool) []llm.Message {
	intro := fullDocsIntro
	if oneDoc {
		intro = oneDocIntro
	}
	msgs := make([]llm.Message, 0, len(history)+4)
	msgs = append(msgs,
		llm.Message{Role: "system", Content: SystemPrompt},
		llm.Message{Role: "user", Content: intro + "\n" + ctxOpen + "\n" + quote(fullBlock) + "\n" + ctxClose},
		llm.Message{Role: "assistant", Content: fullDocsAck})
	msgs = append(msgs, history...)
	user := "Câu hỏi: " + question
	if len(extras) > 0 {
		user = "Đoạn thêm, đánh số tiếp theo tài liệu trên:\n" + ctxOpen + "\n" + quote(contextFrom(extras, offset+1, policy)) + "\n" + ctxClose + "\n\n" + user
	}
	return append(msgs, llm.Message{Role: "user", Content: user})
}

// courseFull thử chế độ toàn bộ tài liệu cho một câu hỏi đã qua lưới an toàn. ok=false → người gọi đi đường truy xuất.
func (a *Agent) courseFull(ctx context.Context, tc TrustedContext, in Input, out Outcome, retrieved []rag.Hit) (Outcome, bool, error) {
	if a.Full == nil {
		return out, false, nil
	}
	load := a.Full.Load
	if in.DocumentID != nil { // hỏi trong một tài liệu (ví dụ «tóm tắt tài liệu này»): đọc trọn tài liệu đó thay cho vài đoạn truy xuất
		doc := *in.DocumentID
		load = func(ctx context.Context, course uuid.UUID) ([]rag.Hit, string, bool, error) {
			return a.Full.LoadDoc(ctx, course, doc)
		}
	}
	full, block, ok, err := load(ctx, tc.CourseID)
	if err != nil {
		if a.Log != nil {
			a.Log.WarnContext(ctx, "agent: dựng toàn bộ tài liệu lỗi, dùng truy xuất", "error", err, "trace_id", tc.TraceID)
		}
		return out, false, nil
	}
	if !ok {
		return out, false, nil
	}
	extras := mergeFull(full, retrieved)
	out.Hits, out.Retrieved = append(full, extras...), retrieved
	if out.Policy {
		block = contextFrom(full, 1, true)
	}
	req := llm.Request{Task: llm.TaskChat, Messages: fullMessages(in.History, block, extras, len(full), in.Text, in.DocumentID != nil, out.Policy)}
	if out.Policy {
		req.Messages[0].Content += PolicyInstructions
	}
	for _, b := range out.Blocks {
		req.Tools = append(req.Tools, b.Kind)
	}
	for _, h := range retrieved { // đường suy giảm trích các đoạn truy xuất được, không phải tài liệu đầu tiên
		req.Passages = append(req.Passages, llm.Passage{Text: h.Text, Source: h.Title, Score: h.Cosine})
	}
	ch, err := a.Gen.Stream(ctx, req)
	if err != nil {
		return out, true, err
	}
	out.Request, out.Stream = req, ch
	return out, true, nil
}
