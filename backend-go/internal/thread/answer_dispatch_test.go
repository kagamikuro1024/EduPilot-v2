package thread_test

import (
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/rag"
)

func TestAnswerSingleHTTPPerKind(t *testing.T) {
	for _, task := range []llm.Task{llm.TaskEmbedding, llm.TaskChat} {
		t.Run(string(task), func(t *testing.T) {
			r := newRig(t)
			a, callsA := dispatchTarget(t, "answer-a", func(_ int64, w http.ResponseWriter, req *http.Request) {
				if task == llm.TaskEmbedding {
					assert.Equal(t, "/v1/embeddings", req.URL.Path)
				} else {
					assert.Equal(t, "/v1/chat/completions", req.URL.Path)
				}
				dispatchDrop(t, w)
			})
			b, callsB := dispatchTarget(t, "answer-b", func(_ int64, w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
			route := llm.Route{Targets: []llm.Target{a, b}}
			aud := &auditSink{}
			gw := llm.New(llm.Options{NoMask: true, Registry: llm.NewStaticRegistry(map[llm.Task]llm.Route{
				llm.TaskEmbedding: route, llm.TaskChat: route,
			}), Auditor: llm.NewAuditor(t.Context(), aud.write, nil)})
			r.svc.LLM, r.svc.Embed = gw, agent.NewEmbedder(gw, nil)
			r.rag.hits = []rag.Hit{hit(.8)}
			id := r.mustCreate(r.sv, "Hàm băm", "Hàm băm là gì?")
			if task == llm.TaskChat {
				r.setVec(id, unitVec(0))
			}
			require.Error(t, r.svc.Answer(t.Context(), uuid.Nil, r.sv.UserID, id))
			require.EqualValues(t, 1, callsA.Load())
			require.Zero(t, callsB.Load())
			require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='PENDING'`, id))
			require.Zero(t, r.count(`select count(*) from forum_posts where thread_id=$1 and kind='AI'`, id))
			gw.FlushAudit(t.Context())
			aud.mu.Lock()
			defer aud.mu.Unlock()
			require.Len(t, aud.rows, 1)
			require.Equal(t, string(task), aud.rows[0].Task)
			require.Equal(t, 1, aud.rows[0].Attempts)
			if task == llm.TaskEmbedding {
				require.Equal(t, "INTERACTIVE", aud.rows[0].Lane)
			} else {
				require.Equal(t, "NEAR_REALTIME", aud.rows[0].Lane)
			}
		})
	}
}
