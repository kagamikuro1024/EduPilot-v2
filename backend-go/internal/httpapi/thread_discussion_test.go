//go:build testroutes

package httpapi

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/jobs"
)

// Từng đường mới đi qua JWT, ghi danh thật và kiểm tác giả độc lập với vai trò.
func TestThreadDiscussionRBAC(t *testing.T) {
	c := tAsgCourse(t)
	_, d := tStack(t)
	d.Cfg.ThreadAskAIEnabled = true
	d.Jobs = jobs.NewService(d.DB)
	d.Thread = threadService(d, &aiStack{})
	router := NewRouter(d)
	user := func(role auth.Role, state string) (string, string) {
		var id string
		require.NoError(t, d.DB.QueryRow(t.Context(), `insert into users(email,full_name,role) values($1,'Người thử',$2) returning id`, uuid.NewString()+"@example.test", string(role)).Scan(&id))
		if state != "" {
			_, err := d.DB.Exec(t.Context(), `insert into enrollments(course_id,user_id,role_in_course,status,joined_via,removed_at) values ($1,$2,$3,$4,'ADMIN',case when $4::enrollment_status='REMOVED' then now() end)`, c.id, id, string(role), state)
			require.NoError(t, err)
		}
		return id, tTokenRole(t, id, role)
	}
	ta, taToken := user(auth.RoleTA, "ACTIVE")
	_, outside := user(auth.RoleStudent, "")
	_, left := user(auth.RoleStudent, "REMOVED")
	_, pending := user(auth.RoleStudent, "PENDING")
	for _, actor := range []struct {
		name, id, token string
		member, staff   bool
	}{
		{"student", c.student, c.sTok, true, false}, {"TA", ta, taToken, true, true}, {"teacher", c.teacher, c.tTok, true, true},
		{"admin", c.student, c.adminTk, false, false}, {"outside", c.student, outside, false, false}, {"removed", c.student, left, false, false}, {"pending", c.student, pending, false, false},
	} {
		t.Run(actor.name, func(t *testing.T) {
			var tid string
			require.NoError(t, d.DB.QueryRow(t.Context(), `insert into forum_threads(course_id,author_id,title,body) values($1,$2,'Hỏi','Bài học') returning id`, c.id, c.student).Scan(&tid))
			post := func(author string, parent *string) string {
				var id string
				require.NoError(t, d.DB.QueryRow(t.Context(), `insert into forum_posts(course_id,thread_id,author_id,kind,body,verification_state,ask_state,ask_at,ask_attempt_id,parent_id,reply_to_id) values($1,$2,$3,'HUMAN','@{ai} giải thích thêm','NONE','PENDING',now(),gen_random_uuid(),$4,$4) returning id`, c.id, tid, author, parent).Scan(&id))
				return id
			}
			own := post(actor.id, nil)
			other := c.teacher
			if actor.id == c.teacher {
				other = c.student
			}
			reply := post(other, &own)
			check := func(method, path, body string, allowed bool, want int) {
				t.Helper()
				if !allowed {
					want = 403
				}
				req := httptest.NewRequestWithContext(t.Context(), method, "/api/v1/courses/"+c.id+path, strings.NewReader(body))
				req.Header.Set("Authorization", "Bearer "+actor.token)
				req.Header.Set("Content-Type", "application/json")
				w := httptest.NewRecorder()
				router.ServeHTTP(w, req)
				require.Equal(t, want, w.Code, "%s %s", method, path)
			}
			check("GET", "/threads/"+tid, "", actor.member, 200)
			check("GET", "/posts/"+own+"/replies", "", actor.member, 200)
			check("POST", "/threads/mentionable", `{"q":"","thread_id":"`+tid+`"}`, actor.member, 200)
			check("POST", "/posts/"+own+"/ask-ai/retry", "", actor.member, 202)
			check("POST", "/posts/"+reply+"/ask-ai/retry", "", false, 403)
			best := "/threads/" + tid + "/best-answer"
			check("PUT", best, fmt.Sprintf(`{"post_id":%q,"post_version":1,"version":1}`, reply), actor.staff, 200)
			check("DELETE", best+"?version=2", "", actor.staff, 204)
		})
	}
}
