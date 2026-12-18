package thread_test

import (
	"encoding/json"
	"net/http"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/ingest"
	"github.com/edupilot/backend-go/internal/jobs"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/notify"
	appredis "github.com/edupilot/backend-go/internal/platform/redis"
	"github.com/edupilot/backend-go/internal/rag"
	"github.com/edupilot/backend-go/internal/thread"
)

func TestOnlyActualThreadReopenQueuesPendingAnswer(t *testing.T) {
	for _, mode := range []string{"manual", "auto-dismiss", "auto-to-manual", "keep-manual", "terminal", "deleted"} {
		t.Run(mode, func(t *testing.T) {
			r := newRig(t)
			r.svc.Limits.AIDaily = 1
			r.rag.hits = []rag.Hit{hit(.8)}
			id := r.mustCreate(r.sv, "TCP", "Giao thức TCP hoạt động thế nào?")
			if mode == "terminal" {
				r.setVec(id, unitVec(0))
				require.Equal(t, answered, r.run(r.sv, id))
			}
			version := int32(2)
			auto := mode == "auto-dismiss" || mode == "auto-to-manual"
			if auto {
				_, err := r.pool.Exec(t.Context(), `update forum_threads set hidden_at=now(), hidden_reason='Bị báo cáo', version=version+1 where id=$1`, id)
				require.NoError(t, err)
			} else {
				m, err := r.svc.Hide(t.Context(), r.teacher, r.course, thread.KindThread, id, "Kiểm thử", 1)
				require.NoError(t, err)
				version = m.Version
			}
			want := 1
			switch mode {
			case "auto-dismiss", "keep-manual":
				_, err := r.svc.DismissReports(t.Context(), r.teacher, r.course, thread.KindThread, id, version)
				require.NoError(t, err)
				if mode == "auto-dismiss" {
					want++
				}
			case "auto-to-manual":
				_, err := r.svc.Hide(t.Context(), r.teacher, r.course, thread.KindThread, id, "Kiểm thử", version)
				require.NoError(t, err)
			case "deleted":
				require.NoError(t, r.svc.DeleteThread(t.Context(), r.sv, r.course, id))
				_, err := r.svc.Unhide(t.Context(), r.teacher, r.course, thread.KindThread, id, version+1)
				require.Error(t, err)
			default:
				m, err := r.svc.Unhide(t.Context(), r.teacher, r.course, thread.KindThread, id, version)
				require.NoError(t, err)
				_, err = r.svc.Unhide(t.Context(), r.teacher, r.course, thread.KindThread, id, m.Version)
				require.Error(t, err, "không xếp mới khi đã hiện")
				if mode == "manual" {
					want++
				}
			}
			require.Equal(t, want, r.count(`select count(*) from jobs where kind=$1 and owner_id=$2`, thread.KindAnswer, r.sv.UserID))
		})
	}
}

func TestAnswerDoesNotCommitAnOlderVersion(t *testing.T) {
	for _, mode := range []string{"embed", "answer", "skip", "third-error", "hide", "unhide-before-reply", "delete-hidden", "answer-before-edit"} {
		t.Run(mode, func(t *testing.T) {
			r := newRig(t)
			r.svc.Limits.AIDaily = 1
			r.svc.Notify = notify.New(r.pool, nil, nil)
			r.svc.Run = jobs.NewRunner(r.pool, nil, r.svc.Clock, r.svc.Log)
			r.rag.hits = []rag.Hit{hit(.8)}
			id := r.mustCreate(r.sv, "TCP", "Giao thức TCP hoạt động thế nào?")
			var job uuid.UUID
			require.NoError(t, r.pool.QueryRow(t.Context(), `select id from jobs where kind=$1 and owner_id=$2`, thread.KindAnswer, r.sv.UserID).Scan(&job))
			if mode != "embed" {
				r.setVec(id, unitVec(0))
			}
			if mode == "third-error" {
				require.NoError(t, r.rdb.Set(t.Context(), appredis.Key("thread", "ans", id.String(), "1"), 2, time.Hour).Err())
			}
			entered, unblock := make(chan struct{}), make(chan struct{})
			release := sync.OnceFunc(func() { close(unblock) })
			var blockFirst sync.Once
			a, calls := dispatchTarget(t, "versioned", func(_ int64, w http.ResponseWriter, req *http.Request) {
				first := false
				blockFirst.Do(func() { first = true; close(entered) })
				if first {
					select {
					case <-unblock:
					case <-req.Context().Done():
						return
					}
					if mode == "third-error" {
						dispatchDrop(t, w)
						return
					}
				}
				if req.URL.Path == "/v1/embeddings" {
					_ = json.NewEncoder(w).Encode(map[string]any{"data": []any{map[string]any{"index": 0, "embedding": unitVec(0)}}})
					return
				}
				switch {
				case mode == "third-error":
					dispatchDrop(t, w)
				case first && mode == "skip":
					dispatchJSON(w, "[NO_EVIDENCE]")
				case first:
					dispatchJSON(w, "Đáp án riêng của bản A [1].\n<nguon>tai_lieu</nguon>")
				default:
					dispatchJSON(w, "Đáp án của bản đang xử lý [1].\n<nguon>tai_lieu</nguon>")
				}
			})
			t.Cleanup(release)
			route := llm.Route{Targets: []llm.Target{a}}
			g := llm.New(llm.Options{NoMask: true, Registry: llm.NewStaticRegistry(map[llm.Task]llm.Route{llm.TaskChat: route, llm.TaskEmbedding: route})})
			r.svc.Embed, r.svc.LLM = agent.NewEmbedder(g, nil), g
			firstDone := make(chan error, 1)
			go func() { firstDone <- r.svc.Answer(t.Context(), job, r.sv.UserID, id) }()
			select {
			case <-entered:
			case <-time.After(5 * time.Second):
				t.Fatal("worker không tới HTTP barrier")
			}
			jobsN := func() int {
				return r.count(`select count(*) from jobs where kind=$1 and owner_id=$2`, thread.KindAnswer, r.sv.UserID)
			}
			pending := func() int {
				return r.count(`select count(*) from forum_threads where id=$1 and ai_state='PENDING' and ai_skip_reason is null`, id)
			}
			answers := func() int { return r.count(`select count(*) from forum_posts where thread_id=$1 and kind='AI'`, id) }
			if mode == "answer-before-edit" {
				release()
				require.NoError(t, <-firstDone)
				require.Equal(t, 1, answers())
				_, err := r.edit(r.sv, id, "UDP", "Giao thức UDP hoạt động thế nào?", 1, false)
				require.NoError(t, err)
				require.Equal(t, 1, r.count(`select count(*) from forum_posts where thread_id=$1 and kind='AI' and verification_state='REJECTED'`, id))
				return
			}
			hiding := mode == "hide" || mode == "unhide-before-reply" || mode == "delete-hidden"
			if hiding {
				hidden, err := r.svc.Hide(t.Context(), r.teacher, r.course, thread.KindThread, id, "Nội dung thử", 1)
				require.NoError(t, err)
				switch mode {
				case "unhide-before-reply":
					_, err = r.svc.Unhide(t.Context(), r.teacher, r.course, thread.KindThread, id, hidden.Version)
					require.NoError(t, err)
					require.Equal(t, 2, jobsN(), "chỉ một job mới, đúng owner ban đầu, dù trần người đã đầy")
				case "delete-hidden":
					require.NoError(t, r.svc.DeleteThread(t.Context(), r.sv, r.course, id))
				}
			} else {
				_, err := r.edit(r.sv, id, "UDP", "Giao thức UDP hoạt động thế nào?", 1, false)
				require.NoError(t, err)
				require.Equal(t, 1, jobsN(), "sửa lúc PENDING không cấp lại lượt")
			}
			release()
			if mode == "hide" || mode == "delete-hidden" {
				require.NoError(t, <-firstDone)
				before := calls.Load()
				require.NoError(t, r.svc.Answer(t.Context(), job, r.sv.UserID, id))
				require.Equal(t, before, calls.Load(), "bài ẩn/xóa không phát HTTP khi giao lại")
				require.Zero(t, answers())
				require.Equal(t, 1, r.count(`select count(*) from jobs where id=$1 and finished_at is not null`, job))
				if mode == "delete-hidden" {
					return
				}
				_, err := r.svc.Unhide(t.Context(), r.teacher, r.course, thread.KindThread, id, 2)
				require.NoError(t, err)
				require.Equal(t, 2, jobsN())
				require.NoError(t, r.pool.QueryRow(t.Context(), `select id from jobs where kind=$1 and owner_id=$2 and finished_at is null`, thread.KindAnswer, r.sv.UserID).Scan(&job))
			} else {
				require.ErrorIs(t, <-firstDone, ingest.ErrBusy)
				require.Equal(t, 1, r.count(`select count(*) from jobs where id=$1 and finished_at is null`, job))
			}
			require.Equal(t, 1, pending())
			require.Zero(t, answers())
			if !hiding {
				require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and version=2 and embedding is null and similar_of is null`, id))
			}
			if mode == "third-error" {
				require.Equal(t, "2", r.rdb.Get(t.Context(), appredis.Key("thread", "ans", id.String(), "1")).Val())
				key := appredis.Key("thread", "ans", id.String(), "2")
				require.Zero(t, r.rdb.Exists(t.Context(), key).Val())
				for i := 1; i <= 3; i++ {
					err := r.svc.Answer(t.Context(), job, r.sv.UserID, id)
					if i < 3 {
						require.Error(t, err)
						require.Equal(t, 1, pending())
						require.Equal(t, 1, r.count(`select count(*) from jobs where id=$1 and finished_at is null`, job))
					} else {
						require.NoError(t, err)
					}
					require.Equal(t, strconv.Itoa(i), r.rdb.Get(t.Context(), key).Val())
					require.Greater(t, r.rdb.TTL(t.Context(), key).Val(), 59*time.Minute)
				}
				require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason=$2`, id, thread.SkipLLMUnavailable))
				require.Equal(t, 1, r.count(`select count(*) from jobs where id=$1 and result->>'ai_state'='SKIPPED'`, job))
				require.Zero(t, answers())
				return
			}
			require.NoError(t, r.svc.Answer(t.Context(), job, r.sv.UserID, id))
			require.Equal(t, 1, answers())
			require.Equal(t, 1, r.count(`select count(*) from notifications where dedupe_key=$1`, "answered:"+id.String()))
			require.Equal(t, 1, r.count(`select count(*) from outbox where topic=$1 and payload->>'thread_id'=$2`, thread.TopicAIAnswerd, id.String()))
			before := calls.Load()
			require.NoError(t, r.svc.Answer(t.Context(), job, r.sv.UserID, id))
			require.Equal(t, before, calls.Load(), "đã chốt, không thêm HTTP")
		})
	}
}
