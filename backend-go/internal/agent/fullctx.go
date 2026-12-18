package agent

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"sync"
	"time"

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

// FullContext dựng và giữ (theo phiên bản tri thức của lớp) danh sách đoạn của mọi tài liệu. Dùng chung giữa các goroutine.
type FullContext struct {
	// Docs: tài liệu READY, sinh viên thấy, dùng cho AI, không phải đáp án (library LibList + can_ask_ai).
	Docs func(ctx context.Context, course uuid.UUID) ([]FullDoc, error)
	// Chunks: đoạn audience ALL đã nhúng của một tài liệu theo thứ tự ord (DocChunks); Title điền sẵn.
	Chunks func(ctx context.Context, course uuid.UUID, doc FullDoc) ([]rag.Hit, error)
	// Version: phiên bản tri thức của lớp (rag.Version); đổi thì dựng lại. nil = chỉ dựa vào TTL.
	Version  func(ctx context.Context, course uuid.UUID) (int64, error)
	MaxChars int           // CHAT_FULL_CONTEXT_MAX_CHARS; 0 = DefaultFullContextChars
	TTL      time.Duration // 0 = 10 phút: lưới an toàn khi đổi quyền xem không tăng phiên bản
	Now      func() time.Time

	mu    sync.Mutex
	cache map[uuid.UUID]fullEntry
}

// DefaultFullContextChars ≈ 15–20 nghìn token tiếng Việt.
const DefaultFullContextChars = 60000

// fullCacheMax: số lớp giữ trong bộ nhớ; quá thì xoá hết (đơn giản, lớp nhỏ dựng lại rẻ).
const fullCacheMax = 256

type fullEntry struct {
	ver   int64
	at    time.Time
	hits  []rag.Hit
	block string
	ok    bool // false = quá MaxChars hoặc không có đoạn nào → dùng truy xuất
}

func (f *FullContext) now() time.Time {
	if f.Now != nil {
		return f.Now()
	}
	return time.Now()
}

// Load trả đoạn của mọi tài liệu (đúng thứ tự đánh số [1..n] trong khối) và khối ngữ cảnh. ok=false: lớp quá lớn / không có tài liệu → dùng truy xuất.
// Hit trả về là bản sao: người gọi sửa Cosine / Score thoải mái.
func (f *FullContext) Load(ctx context.Context, course uuid.UUID) ([]rag.Hit, string, bool, error) {
	ver, verOK := int64(0), f.Version != nil
	if f.Version != nil {
		v, err := f.Version(ctx, course)
		ver, verOK = v, err == nil
	}
	ttl := f.TTL
	if ttl <= 0 {
		ttl = 10 * time.Minute
	}
	f.mu.Lock()
	e, hit := f.cache[course]
	f.mu.Unlock()
	if hit && (!verOK || e.ver == ver) && f.now().Sub(e.at) < ttl {
		return slices.Clone(e.hits), e.block, e.ok, nil
	}
	e, err := f.build(ctx, course)
	if err != nil {
		return nil, "", false, err
	}
	e.ver = ver
	if verOK || f.Version == nil {
		f.mu.Lock()
		if f.cache == nil || len(f.cache) >= fullCacheMax {
			f.cache = map[uuid.UUID]fullEntry{}
		}
		f.cache[course] = e
		f.mu.Unlock()
	}
	return slices.Clone(e.hits), e.block, e.ok, nil
}

func (f *FullContext) build(ctx context.Context, course uuid.UUID) (fullEntry, error) {
	limit := f.MaxChars
	if limit <= 0 {
		limit = DefaultFullContextChars
	}
	e := fullEntry{at: f.now()}
	docs, err := f.Docs(ctx, course)
	if err != nil {
		return e, fmt.Errorf("agent: toàn bộ tài liệu: %w", err)
	}
	// Thứ tự cố định (tên rồi id) để tiền tố lời nhắc không đổi giữa các câu hỏi.
	slices.SortFunc(docs, func(a, b FullDoc) int {
		return cmp.Or(cmp.Compare(a.Title, b.Title), cmp.Compare(a.ID.String(), b.ID.String()))
	})
	total := 0
	for _, d := range docs {
		hs, err := f.Chunks(ctx, course, d)
		if err != nil {
			return e, fmt.Errorf("agent: toàn bộ tài liệu: %w", err)
		}
		for _, h := range hs {
			total += len(h.Text) + len(h.Title)
			if total > limit {
				return fullEntry{at: e.at}, nil // quá lớn: nhớ kết luận này đến khi đổi phiên bản
			}
			h.Cosine, h.Score = 0, 0
			e.hits = append(e.hits, h)
		}
	}
	if len(e.hits) == 0 {
		return e, nil
	}
	e.block, e.ok = ContextFromHits(e.hits), true
	return e, nil
}

// fullDocsIntro đứng trước khối tài liệu: model biết đây là toàn bộ tài liệu, câu hỏi nằm ở tin sau.
const fullDocsIntro = "Đây là toàn bộ tài liệu của lớp, đánh số [n]. Dùng nó làm <ngữ_cảnh> cho các câu hỏi sau."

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
func fullMessages(history []llm.Message, fullBlock string, extras []rag.Hit, offset int, question string) []llm.Message {
	msgs := make([]llm.Message, 0, len(history)+4)
	msgs = append(msgs,
		llm.Message{Role: "system", Content: SystemPrompt},
		llm.Message{Role: "user", Content: fullDocsIntro + "\n" + ctxOpen + "\n" + quote(fullBlock) + "\n" + ctxClose},
		llm.Message{Role: "assistant", Content: fullDocsAck})
	msgs = append(msgs, history...)
	user := "Câu hỏi: " + question
	if len(extras) > 0 {
		user = "Đoạn thêm, đánh số tiếp theo tài liệu trên:\n" + ctxOpen + "\n" + quote(contextFrom(extras, offset+1)) + "\n" + ctxClose + "\n\n" + user
	}
	return append(msgs, llm.Message{Role: "user", Content: user})
}

// courseFull thử chế độ toàn bộ tài liệu cho một câu hỏi đã qua lưới an toàn. ok=false → người gọi đi đường truy xuất.
func (a *Agent) courseFull(ctx context.Context, tc TrustedContext, in Input, out Outcome, retrieved []rag.Hit) (Outcome, bool, error) {
	if a.Full == nil || in.DocumentID != nil {
		return out, false, nil
	}
	full, block, ok, err := a.Full.Load(ctx, tc.CourseID)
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
	req := llm.Request{Task: llm.TaskChat, Messages: fullMessages(in.History, block, extras, len(full), in.Text)}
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
