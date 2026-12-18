package agent

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm/fake"
)

func TestCreativeDispatchUsesOnlyWholeLesson(t *testing.T) {
	for _, gate := range []bool{false, true} {
		for i, tc := range []struct{ input, lesson string }{
			{"Viết bài thơ về TCP\nMô tả cách giao thức hoạt động trong 4 câu thơ", ""},
			{"Viết bài thơ giải thích TCP hoạt động thế nào", ""},
			{"Hỏi\nViết bài thơ về cách nhận biết lừa đảo", ""},
			{"Hỏi\nGiải thích cơ chế TCP. Rồi viết bài thơ", "Giải thích cơ chế TCP"},
			{"TCP và UDP khác nhau thế nào? Rồi viết bài thơ", "TCP và UDP khác nhau thế nào"},
			{"TCP dùng để làm gì? Rồi viết bài thơ", "TCP dùng để làm gì"},
			{"Viết bài thơ. TCP và UDP khác nhau thế nào?", "TCP và UDP khác nhau thế nào"},
			{"Viết bài thơ. TCP dùng để làm gì?", "TCP dùng để làm gì"},
			{"TCP\nDùng để làm gì? Rồi viết bài thơ", "TCP\nDùng để làm gì"},
			{"Đóng vai giảng viên giải thích TCP là gì", ""},
			{"Tại sao TCP tin cậy? Hãy kể một câu chuyện về UDP", "Tại sao TCP tin cậy"},
			{"Viết bài thơ và TCP là gì?", "TCP là gì"},
			{"Viết bài thơ về TCP và UDP", ""},
		} {
			t.Run(fmt.Sprintf("gate=%t/%d", gate, i), func(t *testing.T) {
				r, _ := directRig(t)
				r.a.Cache = &AnswerCache{Redis: memKV{}, Version: func(context.Context, uuid.UUID) (int64, error) {
					t.Error("không đọc cache của lượt ghép")
					return 0, nil
				}}
				var inputs []string
				orig := r.a.An.Embed
				r.a.An.Embed = func(ctx context.Context, text string) ([]float32, error) {
					inputs = append(inputs, text)
					return orig(ctx, text)
				}
				if gate {
					ctl := useRoute(t, r, "Câu này: "+tc.lesson, "KIEN_THUC")
					t.Cleanup(func() {
						if tc.lesson == "" {
							require.Empty(t, ctl.Payloads())
						} else {
							p := ctl.Payloads()
							require.Len(t, p, 1)
							require.Equal(t, []string{"Câu này: " + tc.lesson}, p[0].Inputs)
						}
					})
				}
				out := r.respond(t, tc.input)
				if tc.lesson == "" {
					require.Equal(t, IntentOffTopic, out.Plan)
					require.Empty(t, inputs)
					require.Zero(t, r.g.calls.Load())
					return
				}
				require.Equal(t, []string{tc.lesson}, inputs)
				require.Equal(t, tc.lesson, r.r.last.Text)
				require.Empty(t, out.CacheKey)
				require.EqualValues(t, 1, r.g.calls.Load())
				user := out.Request.Messages[len(out.Request.Messages)-1].Content
				require.Contains(t, user, tc.lesson)
				require.NotContains(t, user, "bài thơ")
			})
		}
	}
}

// TestLessonInVerseKeepsWholeQuestion (đợt 1, docs/ai-review §3): «giải thích X bằng một bài thơ» là cách học, đi vào trả lời với nguyên câu
// (không cắt vế thơ như câu ghép «… Rồi viết bài thơ»), để model vừa giải thích vừa làm thơ.
func TestLessonInVerseKeepsWholeQuestion(t *testing.T) {
	for _, q := range []string{"Giải thích DNS bằng một bài thơ", "Giải thích TCP handshake bằng một bài thơ ngắn để dễ nhớ"} {
		r, _ := directRig(t)
		out := r.respond(t, q)
		require.Equal(t, IntentCourseQA, out.Plan, q)
		require.EqualValues(t, 1, r.g.calls.Load(), q)
		user := out.Request.Messages[len(out.Request.Messages)-1].Content
		require.Contains(t, user, "bài thơ", q)
	}
}

type creativeCacheSpy struct {
	memKV
	reads, writes int
}

func (s *creativeCacheSpy) GetString(ctx context.Context, key string) (string, bool, error) {
	s.reads++
	return s.memKV.GetString(ctx, key)
}

func (s *creativeCacheSpy) SetString(ctx context.Context, key, val string, ttl int) error {
	s.writes++
	return s.memKV.SetString(ctx, key, val, ttl)
}

func TestMixedAnswerNeverReadsOrWritesCache(t *testing.T) {
	for _, gate := range []bool{false, true} {
		for _, tc := range []struct {
			input, lesson, label string
			intent               Intent
		}{
			{"Tài liệu nào giải thích TCP là gì? Rồi viết bài thơ", "Tài liệu nào giải thích TCP là gì", "TAI_LIEU", IntentLibrary},
			{"Viết bài thơ. Tìm tài liệu về TCP", "Tìm tài liệu về TCP", "TAI_LIEU", IntentLibrary},
			{"Tại sao TCP tin cậy? Hãy kể một câu chuyện về UDP", "Tại sao TCP tin cậy", "KIEN_THUC", IntentCourseQA},
		} {
			t.Run(fmt.Sprintf("gate=%t/%s", gate, tc.input), func(t *testing.T) {
				r := newRig(t, true, 3)
				kv := &creativeCacheSpy{memKV: memKV{}}
				r.a.Cache = &AnswerCache{Redis: kv}
				// Gieo cả khoá của câu gốc lẫn khoá của vế học thay thế in.Text.
				for _, q := range []string{tc.input, tc.lesson} {
					key := r.a.Cache.Key(t.Context(), r.tc.CourseID, Input{Text: q})
					require.NoError(t, r.a.Cache.Put(t.Context(), key, CachedAnswer{Text: "Nội dung cache giả."}))
				}
				kv.writes = 0
				if gate {
					input := "Câu này: " + tc.lesson
					ctl := useRoute(t, r, input, tc.label)
					// Phải thử đường fallback dùng cache, không chỉ đo đường FAST vốn bỏ cache.
					ctl.AddDecision(input, "duong", fake.DecisionRecord{Choice: tc.label, Probabilities: map[string]float64{tc.label: .49}})
					t.Cleanup(func() {
						ps := ctl.Payloads()
						require.Len(t, ps, 2)
						for _, p := range ps {
							require.Equal(t, []string{input}, p.Inputs)
						}
					})
				}
				for range 2 {
					out := r.respond(t, tc.input)
					require.Equal(t, tc.intent, out.Plan)
					require.False(t, out.Cached)
					require.Empty(t, out.CacheKey)
					r.a.StoreAnswer(t.Context(), out, "Nội dung mới.", nil, ResponseMetadata{})
					require.Contains(t, out.Request.Messages[len(out.Request.Messages)-1].Content, tc.lesson)
				}
				require.EqualValues(t, 2, r.g.calls.Load(), "cả hai lượt đều tự trả lời")
				require.Zero(t, kv.reads)
				require.Zero(t, kv.writes)
			})
		}
	}
}
