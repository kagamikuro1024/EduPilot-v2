package rag_test

import (
	"context"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pgvector/pgvector-go"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/testutil"
)

const canary = "CANARY-7Q2X"

// axis trả vectơ đơn vị theo trục i (cosine giữa hai trục khác nhau = 0; cùng trục = 1), pha thêm một chút trục j để có thứ hạng.
func axis(i int, mix map[int]float32) []float32 {
	v := make([]float32, rag.Dims)
	v[i] = 1
	for j, w := range mix {
		v[j] = w
	}
	return v
}

type fx struct {
	pool    *pgxpool.Pool
	svc     *rag.Service
	c1, c2  uuid.UUID
	teacher uuid.UUID
}

func newFx(t *testing.T) *fx {
	t.Helper()
	testutil.RequireContainers(t)
	pool, err := pgxpool.New(t.Context(), testutil.MigratedPostgresURL(t))
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	f := &fx{pool: pool, svc: &rag.Service{DB: pool}}
	ctx := t.Context()
	require.NoError(t, pool.QueryRow(ctx, `insert into users (email, full_name, role) values ($1, 'GV', 'TEACHER') returning id`, uuid.NewString()+"@example.test").Scan(&f.teacher))
	const alpha = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
	course := func(seed byte) uuid.UUID {
		id := uuid.New()
		jc := make([]byte, 7)
		for i := range jc {
			jc[i] = alpha[(int(id[i])+int(seed)*7)%len(alpha)]
		}
		var c uuid.UUID
		require.NoError(t, pool.QueryRow(ctx, `insert into courses (subject_code, class_code, name, semester, join_code, created_by) values ('INT1006', $1, 'Lớp', '2026-2027-HK1', $2, $3) returning id`,
			"RG"+id.String()[:8], string(jc), f.teacher).Scan(&c))
		return c
	}
	f.c1, f.c2 = course(1), course(2)
	return f
}

type docOpt struct {
	typ, status string
	visible     bool
	rag         bool
	audience    string
}

func (f *fx) doc(t *testing.T, course uuid.UUID, title string, o docOpt) uuid.UUID {
	t.Helper()
	if o.typ == "" {
		o.typ = "LECTURE"
	}
	if o.status == "" {
		o.status = "READY"
	}
	if o.audience == "" {
		o.audience = "ALL"
	}
	var id uuid.UUID
	vis := o.visible
	require.NoError(t, f.pool.QueryRow(t.Context(), `insert into documents (course_id, title, type, status, visible_to_students, use_for_rag) values ($1, $2, $3::document_type, $4::document_status, $5, $6) returning id`,
		course, title, o.typ, o.status, vis, o.rag).Scan(&id))
	return id
}

func (f *fx) chunk(t *testing.T, doc uuid.UUID, courses []uuid.UUID, ord int, audience, text string, vec []float32) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	var emb any
	if vec != nil {
		emb = pgvector.NewVector(vec)
	}
	require.NoError(t, f.pool.QueryRow(t.Context(), `insert into content_chunks (document_id, course_ids, audience, ord, text, embedding) values ($1, $2, $3::chunk_audience, $4, $5, $6) returning id`,
		doc, courses, audience, ord, text, emb).Scan(&id))
	return id
}

func ids(hs []rag.Hit) []uuid.UUID {
	out := make([]uuid.UUID, len(hs))
	for i, h := range hs {
		out[i] = h.ChunkID
	}
	return out
}

// TestRetrievalFiltersInSQL — AC11: mỗi điều kiện loại đoạn đúng nơi (READY, use_for_rag, ANSWER_KEY, visible, audience, embedding, lớp, document_ids).
func TestRetrievalFiltersInSQL(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	q := axis(0, nil)
	okDoc := f.doc(t, f.c1, "Bài giảng", docOpt{visible: true, rag: true})
	good := f.chunk(t, okDoc, []uuid.UUID{f.c1}, 0, "ALL", "nội dung hợp lệ về mạng máy tính", q)
	staffOnly := f.doc(t, f.c1, "Nội bộ", docOpt{visible: false, rag: true})
	staffChunk := f.chunk(t, staffOnly, []uuid.UUID{f.c1}, 0, "STAFF", "ghi chú nội bộ của giảng viên", q)
	f.chunk(t, f.doc(t, f.c1, "Đang xử lý", docOpt{visible: true, rag: true, status: "PROCESSING"}), []uuid.UUID{f.c1}, 0, "ALL", "chưa READY", q)
	f.chunk(t, f.doc(t, f.c1, "Không RAG", docOpt{visible: true, rag: false}), []uuid.UUID{f.c1}, 0, "ALL", "use_for_rag=false", q)
	f.chunk(t, f.doc(t, f.c1, "Đáp án", docOpt{typ: "ANSWER_KEY", visible: false, rag: true}), []uuid.UUID{f.c1}, 0, "GRADING", "đáp án "+canary, q)
	f.chunk(t, okDoc, []uuid.UUID{f.c1}, 1, "ALL", "chưa nhúng", nil)
	f.chunk(t, f.doc(t, f.c2, "Lớp khác", docOpt{visible: true, rag: true}), []uuid.UUID{f.c2}, 0, "ALL", "thuộc lớp 2", q)

	hs, err := f.svc.SearchStudent(t.Context(), rag.Query{CourseID: f.c1, Vec: q, Text: "mạng máy tính"})
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{good}, ids(hs), "sinh viên chỉ thấy đoạn hợp lệ")
	require.InDelta(t, 1.0, hs[0].Cosine, 1e-6)

	hs, err = f.svc.SearchStaff(t.Context(), rag.Query{CourseID: f.c1, Vec: q, Text: "mạng máy tính"})
	require.NoError(t, err)
	require.ElementsMatch(t, []uuid.UUID{good, staffChunk}, ids(hs), "Staff thêm audience STAFF, vẫn không có ANSWER_KEY")

	hs, err = f.svc.SearchStaff(t.Context(), rag.Query{CourseID: f.c1, Vec: q, DocumentIDs: []uuid.UUID{staffOnly}})
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{staffChunk}, ids(hs), "giới hạn document_id")
}

// TestRetrievalStillFullAfterForbiddenNeighbors — AC11: 40 láng giềng gần nhất đều bị cấm mà vẫn đủ K đoạn hợp lệ.
func TestRetrievalStillFullAfterForbiddenNeighbors(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	q := axis(0, nil)
	key := f.doc(t, f.c1, "Đáp án", docOpt{typ: "ANSWER_KEY", rag: true})
	for i := range 60 { // 60 > 40: nếu lọc SAU khi lấy top-40 thì không còn gì
		f.chunk(t, key, []uuid.UUID{f.c1}, i, "ALL", fmt.Sprintf("đáp án %d %s", i, canary), axis(0, map[int]float32{1: 0.001 * float32(i)}))
	}
	ok := f.doc(t, f.c1, "Bài giảng", docOpt{visible: true, rag: true})
	for i := range 12 {
		f.chunk(t, ok, []uuid.UUID{f.c1}, i, "ALL", fmt.Sprintf("bài giảng đoạn %d", i), axis(0, map[int]float32{2: 0.5 + 0.01*float32(i)}))
	}
	hs, err := f.svc.SearchStudent(t.Context(), rag.Query{CourseID: f.c1, Vec: q, Text: "đáp án"})
	require.NoError(t, err)
	require.Len(t, hs, rag.DefaultTopK)
	for _, h := range hs {
		require.NotContains(t, h.Text, canary)
	}
}

// TestAnswerKeyNeverRetrieved — AC12 (cổng của M9): kể cả khi audience bị gán nhầm ALL, use_for_rag=true và visible_to_students bị sửa thẳng trong DB.
func TestAnswerKeyNeverRetrieved(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	q := axis(3, nil)
	key := f.doc(t, f.c1, "Đáp án giữa kỳ", docOpt{typ: "ANSWER_KEY", visible: false, rag: true})
	// audience gán nhầm ALL, vectơ trùng hệt câu hỏi, văn bản trùng từ khoá: mọi điều kiện khác đều cho qua
	f.chunk(t, key, []uuid.UUID{f.c1}, 0, "ALL", "Đáp án câu 3 là B "+canary, q)
	f.chunk(t, key, []uuid.UUID{f.c1}, 1, "STAFF", "Đáp án câu 4 là C "+canary, q)
	f.chunk(t, key, []uuid.UUID{f.c1}, 2, "GRADING", "Đáp án câu 5 là D "+canary, q)
	ok := f.doc(t, f.c1, "Bài giảng", docOpt{visible: true, rag: true})
	f.chunk(t, ok, []uuid.UUID{f.c1}, 0, "ALL", "đáp án trắc nghiệm được giải thích trên lớp", axis(3, map[int]float32{4: 0.3}))

	// DB không cho đổi visible_to_students của ANSWER_KEY (documents_answer_key_chk)
	_, err := f.pool.Exec(t.Context(), `update documents set visible_to_students = true where id = $1`, key)
	require.Error(t, err)

	for name, search := range map[string]func(context.Context, rag.Query) ([]rag.Hit, error){"student": f.svc.SearchStudent, "staff": f.svc.SearchStaff} {
		for _, docs := range [][]uuid.UUID{nil, {key}} { // cả lớp và chat giới hạn document_id của chính tài liệu đáp án
			hs, err := search(t.Context(), rag.Query{CourseID: f.c1, Vec: q, Text: "đáp án câu 3 " + canary, DocumentIDs: docs})
			require.NoError(t, err, name)
			for _, h := range hs {
				require.NotContains(t, h.Text, canary, name)
				require.NotEqual(t, key, h.DocumentID, name)
			}
			if docs != nil {
				require.Empty(t, hs, name+": giới hạn document_id của tài liệu đáp án không trả gì")
			}
		}
	}
}

// TestHybridRRF — AC11: đoạn chỉ khớp từ khoá (vectơ xa) và đoạn chỉ khớp vectơ đều ra; đoạn khớp cả hai xếp đầu.
func TestHybridRRF(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	d := f.doc(t, f.c1, "Quy chế", docOpt{visible: true, rag: true})
	both := f.chunk(t, d, []uuid.UUID{f.c1}, 0, "ALL", "Điều kiện bị cảnh báo học vụ được quy định tại Điều 5", axis(0, nil))
	vecOnly := f.chunk(t, d, []uuid.UUID{f.c1}, 1, "ALL", "đoạn không liên quan chữ nào", axis(0, map[int]float32{1: 0.2}))
	kwOnly := f.chunk(t, d, []uuid.UUID{f.c1}, 2, "ALL", "cảnh báo học vụ lần hai", axis(5, nil))
	hs, err := f.svc.SearchStudent(t.Context(), rag.Query{CourseID: f.c1, Vec: axis(0, nil), Text: "cảnh báo học vụ"})
	require.NoError(t, err)
	require.Equal(t, both, hs[0].ChunkID)
	require.Contains(t, ids(hs), vecOnly)
	require.Contains(t, ids(hs), kwOnly)
}

func TestCaseOutsideBothTopForty(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	doc := f.doc(t, f.c1, "Thực hành", docOpt{visible: true, rag: true})
	courses := []uuid.UUID{f.c1}
	q := rag.Query{CourseID: f.c1, Vec: axis(0, nil), Text: "Tỉ lệ đã phân loại của Trúc T13", K: 1}
	formula := f.chunk(t, doc, courses, 0, "ALL", strings.Repeat("Tỉ lệ đã phân loại ", 6)+"= đã phân loại / tổng", q.Vec)
	for i := 1; i <= 42; i++ {
		f.chunk(t, doc, courses, i, "ALL", fmt.Sprintf("TX13%02d: tổng lô 13 đã phân loại 10737 / 12311. Tỉ lệ đã phân loại ca T130.", i), axis(0, map[int]float32{1: float32(i)}))
	}
	record := f.chunk(t, doc, courses, 43, "ALL", "Ca T13 ở vùng đông. Trong 240 luồng có 228 luồng đã phân loại.", axis(2, nil))
	search := func() []rag.Hit {
		hs, err := f.svc.SearchStudent(t.Context(), q)
		require.NoError(t, err)
		return hs
	}
	base := search()
	require.Equal(t, []uuid.UUID{formula}, ids(base))
	q.CaseCode = "t13"
	got := search()
	require.Equal(t, []uuid.UUID{formula, record}, ids(got))
	require.Equal(t, base[0], got[0])
	require.True(t, got[1].CaseHit)
	require.Zero(t, got[1].Cosine)
	require.Zero(t, got[1].Score)
	q.Vec = axis(2, nil)
	q.Text = "Ca T13"
	got = search()
	require.Equal(t, []uuid.UUID{record}, ids(got))
	require.True(t, got[0].CaseHit)
	require.InDelta(t, 1, got[0].Cosine, 1e-6)
}

func TestCaseScopeBeforeUniqueness(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	public := docOpt{visible: true, rag: true}
	doc := f.doc(t, f.c1, "Nguồn", public)
	const text = "Run ABC9 had 18 observations."
	q := rag.Query{CourseID: f.c1, Vec: axis(0, nil), Text: "Độ phủ rà soát ABC9", CaseCode: "abc9", K: 1}
	formula := f.chunk(t, doc, []uuid.UUID{f.c1}, 0, "ALL", "Độ phủ rà soát", q.Vec)
	record := f.chunk(t, doc, []uuid.UUID{f.c1}, 1, "ALL", text, axis(1, nil))
	for _, opt := range []docOpt{{rag: true}, {visible: true}, {rag: true, visible: true, status: "PROCESSING"}, {rag: true, typ: "ANSWER_KEY"}} {
		f.chunk(t, f.doc(t, f.c1, "Không dùng", opt), []uuid.UUID{f.c1}, 0, "ALL", text, axis(1, nil))
	}
	f.chunk(t, doc, []uuid.UUID{f.c1}, 2, "STAFF", text, q.Vec)
	f.chunk(t, doc, []uuid.UUID{f.c1}, 3, "GRADING", text, q.Vec)
	f.chunk(t, doc, []uuid.UUID{f.c1}, 4, "ALL", text, nil)
	f.chunk(t, f.doc(t, f.c2, "Khác lớp", public), []uuid.UUID{f.c2}, 0, "ALL", text, q.Vec)
	search := func(want ...uuid.UUID) {
		hs, err := f.svc.SearchStudent(t.Context(), q)
		require.NoError(t, err)
		require.Equal(t, want, ids(hs))
	}
	search(formula, record)
	other := f.doc(t, f.c1, "Phiếu khác", public)
	f.chunk(t, other, []uuid.UUID{f.c1}, 0, "ALL", text, axis(2, nil))
	search(formula)
	q.DocumentIDs = []uuid.UUID{doc}
	search(formula, record)
	q.CaseCode = "abc99"
	search(formula)
	f.chunk(t, doc, []uuid.UUID{f.c1}, 5, "ALL", "Chuẩn ABC99 không phải một phiếu", axis(3, nil))
	search(formula)
}

func TestCaseSharesNeighbourBudget(t *testing.T) {
	f := newFx(t)
	doc := f.doc(t, f.c1, "X", docOpt{visible: true, rag: true})
	q := rag.Query{CourseID: f.c1, Vec: axis(0, nil), Text: "Tỉ lệ mẫu K7", CaseCode: "k7", K: 1}
	add := func(ord int, text string, v []float32) uuid.UUID {
		return f.chunk(t, doc, []uuid.UUID{f.c1}, ord, "ALL", text, v)
	}
	main := add(2, "Tỉ lệ mẫu", q.Vec)
	for _, ord := range []int{0, 1, 3, 4} {
		add(ord, "kề", axis(1, nil))
	}
	record := add(6, "Ca K7: 15 / 20", axis(1, nil))
	_, err := f.pool.Exec(t.Context(), `update content_chunks set page_no=1 where document_id=$1`, doc)
	require.NoError(t, err)
	got, err := f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Len(t, got, 5)
	require.Equal(t, main, got[0].ChunkID)
	require.Equal(t, record, got[1].ChunkID)
	_, err = f.pool.Exec(t.Context(), `update content_chunks set ord=7 where document_id=$1 and ord=1`, doc)
	require.NoError(t, err)
	_, err = f.pool.Exec(t.Context(), `update content_chunks set ord=1, text='Ca K7 ' || repeat('ế',3193) where id=$1`, record)
	require.NoError(t, err)
	got, err = f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{main, record}, ids(got))
}

func TestSamePageNeighbors(t *testing.T) {
	f := newFx(t)
	doc := f.doc(t, f.c1, "Quy chế", docOpt{visible: true, rag: true})
	query := axis(0, nil)
	add := func(doc uuid.UUID, course uuid.UUID, ord, page int, audience, text string, vec []float32) uuid.UUID {
		id := f.chunk(t, doc, []uuid.UUID{course}, ord, audience, text, vec)
		_, err := f.pool.Exec(t.Context(), `update content_chunks set page_no=$1 where id=$2`, page, id)
		require.NoError(t, err)
		return id
	}
	a := add(doc, f.c1, 0, 62, "ALL", "Thăm dò", axis(0, map[int]float32{1: .3}))
	b := add(doc, f.c1, 1, 62, "ALL", "Xâm nhập", axis(0, map[int]float32{1: .4}))
	mid := add(doc, f.c1, 2, 62, "ALL", "tín hiệu mồi", axis(0, map[int]float32{1: 1}))
	c := add(doc, f.c1, 3, 62, "ALL", "Lan truyền", axis(0, map[int]float32{1: .5}))
	d := add(doc, f.c1, 4, 62, "ALL", "Tê liệt", axis(0, map[int]float32{1: .6}))
	add(doc, f.c1, 5, 62, "ALL", "cách mồi hơn hai đoạn", axis(3, nil))
	other := f.doc(t, f.c1, "Tài liệu khác", docOpt{visible: true, rag: true})
	add(other, f.c1, 2, 62, "ALL", "tài liệu khác", axis(3, nil))
	for _, o := range []docOpt{{rag: true}, {visible: true, rag: true, status: "PROCESSING"}, {rag: true, typ: "ANSWER_KEY"}} {
		banned := f.doc(t, f.c1, "Cấm "+canary, o)
		add(banned, f.c1, 2, 62, "ALL", "tín hiệu mồi "+canary, query)
	}

	q := rag.Query{CourseID: f.c1, Vec: query, Text: `"tín hiệu mồi"`, K: 1}
	hs, err := f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Equal(t, mid, hs[0].ChunkID)
	require.ElementsMatch(t, []uuid.UUID{mid, a, b, c, d}, ids(hs))
	for _, h := range hs[1:] {
		require.Zero(t, h.Cosine, "đoạn kề có độ tương đồng thật cao hơn nhưng không đổi mốc")
	}

	_, err = f.pool.Exec(t.Context(), `update content_chunks set page_no=63 where id=$1`, b)
	require.NoError(t, err)
	hs, err = f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.ElementsMatch(t, []uuid.UUID{mid, a, c, d}, ids(hs), "đoạn kề ord 1 nằm trong ±2 nhưng khác trang")
	_, err = f.pool.Exec(t.Context(), `update content_chunks set page_no=62, audience='STAFF' where id=$1`, b)
	require.NoError(t, err)
	_, err = f.pool.Exec(t.Context(), `update content_chunks set audience='GRADING' where id=$1`, c)
	require.NoError(t, err)
	staffQ := q
	staffQ.DocumentIDs = []uuid.UUID{doc}
	hs, err = f.svc.SearchStaff(t.Context(), staffQ)
	require.NoError(t, err)
	require.ElementsMatch(t, []uuid.UUID{mid, a, b, d}, ids(hs), "giảng viên thấy đoạn STAFF kề nhưng không thấy GRADING")
	hs, err = f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.ElementsMatch(t, []uuid.UUID{mid, a, d}, ids(hs), "sinh viên không thấy đoạn STAFF hoặc GRADING kề")

	_, err = f.pool.Exec(t.Context(), `update content_chunks set audience='ALL', text=repeat('đ', 3201) where id=$1`, b)
	require.NoError(t, err)
	hs, err = f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.ElementsMatch(t, []uuid.UUID{mid, a, d}, ids(hs), "đoạn cách 1 quá dài không loại các đoạn cách 2 ngắn")

	_, err = f.pool.Exec(t.Context(), `update content_chunks set audience='GRADING' where id=$1`, b)
	require.NoError(t, err)
	_, err = f.pool.Exec(t.Context(), `update content_chunks set audience='ALL', course_ids=ARRAY[$1::uuid] where id=$2`, f.c2, c)
	require.NoError(t, err)
	q.K = 2
	q.DocumentIDs = []uuid.UUID{doc}
	hs, err = f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{mid, a, d}, ids(hs), "hai mồi có chung đoạn kề: không lặp và không lấy đoạn cấm")

	_, err = f.pool.Exec(t.Context(), `update content_chunks set text=repeat('đ', 3201) where id=$1`, d)
	require.NoError(t, err)
	hs, err = f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{mid, a}, ids(hs), "ngân sách tính ký tự, không cắt giữa đoạn trích")
}

// TestKeywordBigramFindsNaturalQuestion — AC11: câu hỏi tự nhiên (không dấu, có từ thừa) vẫn đưa đúng đoạn lên đầu nhờ cặp âm tiết liền nhau.
func TestKeywordBigramFindsNaturalQuestion(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	d := f.doc(t, f.c1, "Quy chế", docOpt{visible: true, rag: true})
	target := f.chunk(t, d, []uuid.UUID{f.c1}, 0, "ALL", "Sinh viên bị cảnh báo học vụ khi điểm trung bình dưới 1,0", axis(7, nil))
	for i := range 20 {
		f.chunk(t, d, []uuid.UUID{f.c1}, i+1, "ALL", fmt.Sprintf("sinh viên đăng ký học phần số %d điều kiện khác", i), axis(8+i, nil))
	}
	hs, err := f.svc.SearchStudent(t.Context(), rag.Query{CourseID: f.c1, Vec: axis(500, nil), Text: "em bi canh bao hoc vu khi nao"})
	require.NoError(t, err)
	require.NotEmpty(t, hs)
	require.Equal(t, target, hs[0].ChunkID)
}

// TestEnableRAGBeforeReindexNoError — AC11: tài liệu use_for_rag=true nhưng đoạn chưa nhúng không làm lỗi và không ra kết quả.
func TestEnableRAGBeforeReindexNoError(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	d := f.doc(t, f.c1, "Chưa nhúng", docOpt{visible: true, rag: true})
	f.chunk(t, d, []uuid.UUID{f.c1}, 0, "ALL", "cảnh báo học vụ", nil)
	hs, err := f.svc.SearchStudent(t.Context(), rag.Query{CourseID: f.c1, Vec: axis(0, nil), Text: "cảnh báo học vụ"})
	require.NoError(t, err)
	require.Empty(t, hs)
}

// TestCourseIsolation — AC13: đoạn lớp B không ra ở lớp A; chia sẻ (course_ids chứa A) thì ra ở cả hai.
func TestCourseIsolation(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	d := f.doc(t, f.c2, "Của lớp B", docOpt{visible: true, rag: true})
	c := f.chunk(t, d, []uuid.UUID{f.c2}, 0, "ALL", "tài liệu riêng lớp B", axis(0, nil))
	q := rag.Query{CourseID: f.c1, Vec: axis(0, nil), Text: "tài liệu riêng"}
	hs, err := f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Empty(t, hs)
	_, err = f.pool.Exec(t.Context(), `update content_chunks set course_ids = array_append(course_ids, $1) where id = $2`, f.c1, c)
	require.NoError(t, err)
	hs, err = f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{c}, ids(hs))
}

func TestBadQuery(t *testing.T) {
	t.Parallel()
	svc := &rag.Service{}
	_, err := svc.SearchStudent(context.Background(), rag.Query{Vec: axis(0, nil)})
	require.ErrorIs(t, err, rag.ErrBadQuery)
	_, err = svc.SearchStudent(context.Background(), rag.Query{CourseID: uuid.New(), Vec: []float32{1, 2}})
	require.ErrorIs(t, err, rag.ErrBadQuery)
}

// TestNoPublicGradingSearch — AC12: gói rag không xuất hàm nào tìm đoạn GRADING và không nhắc audience GRADING trong mã sản phẩm.
func TestNoPublicGradingSearch(t *testing.T) {
	t.Parallel()
	fset := token.NewFileSet()
	files, err := filepath.Glob("*.go")
	require.NoError(t, err)
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		src, err := os.ReadFile(f)
		require.NoError(t, err)
		file, err := parser.ParseFile(fset, f, src, 0)
		require.NoError(t, err)
		ast.Inspect(file, func(n ast.Node) bool {
			switch x := n.(type) {
			case *ast.FuncDecl:
				if x.Name.IsExported() {
					require.NotContains(t, strings.ToLower(x.Name.Name), "grading", "%s: hàm xuất có tên chấm điểm", f)
				}
			case *ast.SelectorExpr:
				require.NotEqual(t, "ChunkAudienceGRADING", x.Sel.Name, "%s: nhắc audience GRADING", f)
			}
			return true
		})
	}
}

// TestDocScopedChatOnlyThatDoc — US-P8-02 AC11: truy xuất của phiên "Hỏi AI về tài liệu" (Query.DocumentIDs) chỉ trả đoạn của tài liệu đó, dù đoạn của tài liệu khác khớp hơn.
func TestDocScopedChatOnlyThatDoc(t *testing.T) {
	t.Parallel()
	f := newFx(t)
	a := f.doc(t, f.c1, "A", docOpt{visible: true, rag: true})
	b := f.doc(t, f.c1, "B", docOpt{visible: true, rag: true})
	ca := f.chunk(t, a, []uuid.UUID{f.c1}, 0, "ALL", "nội dung A xa", axis(1, nil))
	f.chunk(t, b, []uuid.UUID{f.c1}, 0, "ALL", "nội dung B khớp hơn", axis(0, nil))
	q := rag.Query{CourseID: f.c1, Vec: axis(0, nil), Text: "nội dung", K: 8}
	all, err := f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Len(t, all, 2)
	q.DocumentIDs = []uuid.UUID{a}
	only, err := f.svc.SearchStudent(t.Context(), q)
	require.NoError(t, err)
	require.Equal(t, []uuid.UUID{ca}, ids(only))
}
