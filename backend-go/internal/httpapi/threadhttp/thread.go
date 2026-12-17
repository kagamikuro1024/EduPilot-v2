// Package threadhttp: route Threads (SRS FEAT-private-chat-pii 6, #12–#20). Quyền theo guard của từng route (Member không gồm ADMIN; Staff cho quyết định).
package threadhttp

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/httpapi/httpx"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/thread"
)

// Handler là nhóm route Threads.
type Handler struct {
	Svc   *thread.Service
	Guard func(auth.GuardMode) func(http.Handler) http.Handler
	Idem  func(http.Handler) http.Handler
	Log   *slog.Logger
}

// Mount đăng ký trong nhóm đã qua auth.Middleware.
func (h *Handler) Mount(r chi.Router) {
	member, staff := h.Guard(auth.MemberRole), h.Guard(auth.StaffRole)
	const c = "/courses/{id}"
	r.With(member).Get(c+"/threads", h.list)
	r.With(member).Post(c+"/threads/precheck", h.precheck)
	r.With(member).Post(c+"/threads/mentionable", h.mentionable)
	r.With(member).Post(c+"/posts/{pid}/ask-ai/retry", h.retryAsk)
	r.With(staff).Put(c+"/threads/{tid}/best-answer", h.best)
	r.With(staff).Delete(c+"/threads/{tid}/best-answer", h.best)
	r.With(member).Post(c+"/threads/similar-confirmed", h.similarConfirmed)
	r.With(member, h.Idem).Post(c+"/threads", h.create)
	r.With(member).Get(c+"/threads/{tid}", h.get)
	r.With(member).Get(c+"/posts/{pid}/replies", h.replies)
	r.With(member).Get(c+"/threads/{tid}/similar", h.similar)
	r.With(member, h.Idem).Post(c+"/threads/{tid}/posts", h.comment)
	r.With(staff).Post(c+"/posts/{pid}/verify", h.decide(thread.Verify))
	r.With(staff).Put(c+"/posts/{pid}/correct", h.decide(thread.Correct))
	r.With(staff).Post(c+"/posts/{pid}/reject", h.decide(thread.Reject))

	// Kiểm duyệt (US-P4-06): báo cáo — mọi thành viên (không ADMIN); xử lý / ghim / hàng chờ — Staff; sửa / xoá — chỉ chủ bài (kiểm trong service).
	r.With(member).Post(c+"/threads/{tid}/report", h.report(thread.KindThread, "tid"))
	r.With(member).Delete(c+"/threads/{tid}/report", h.unreport(thread.KindThread, "tid"))
	r.With(member).Post(c+"/posts/{pid}/report", h.report(thread.KindPost, "pid"))
	r.With(member).Delete(c+"/posts/{pid}/report", h.unreport(thread.KindPost, "pid"))
	r.With(staff).Get(c+"/moderation/queue", h.queue)
	r.With(staff).Post(c+"/threads/{tid}/hide", h.hide(thread.KindThread, "tid"))
	r.With(staff).Post(c+"/threads/{tid}/unhide", h.unhide(thread.KindThread, "tid"))
	r.With(staff).Post(c+"/threads/{tid}/dismiss-reports", h.dismiss(thread.KindThread, "tid"))
	r.With(staff).Post(c+"/posts/{pid}/hide", h.hide(thread.KindPost, "pid"))
	r.With(staff).Post(c+"/posts/{pid}/unhide", h.unhide(thread.KindPost, "pid"))
	r.With(staff).Post(c+"/posts/{pid}/dismiss-reports", h.dismiss(thread.KindPost, "pid"))
	r.With(staff).Post(c+"/threads/{tid}/pin", h.pin(true))
	r.With(staff).Post(c+"/threads/{tid}/unpin", h.pin(false))
	r.With(member).Put(c+"/threads/{tid}", h.editThread)
	r.With(member).Delete(c+"/threads/{tid}", h.deleteOwn(thread.KindThread, "tid"))
	r.With(member).Put(c+"/posts/{pid}", h.editPost)
	r.With(member).Delete(c+"/posts/{pid}", h.deleteOwn(thread.KindPost, "pid"))
}

type ctxIDs struct {
	a      thread.Actor
	course uuid.UUID
}

func (h *Handler) ids(w http.ResponseWriter, r *http.Request) (ctxIDs, bool) {
	var x ctxIDs
	p, ok := auth.FromContext(r.Context())
	uid, err := uuid.Parse(p.Sub)
	if !ok || err != nil {
		apierr.Write(w, r, apierr.New(http.StatusUnauthorized, apierr.Unauthenticated))
		return x, false
	}
	ca, _ := auth.CourseFromContext(r.Context())
	if x.course, err = uuid.Parse(chi.URLParam(r, "id")); err != nil {
		apierr.Write(w, r, apierr.New(http.StatusNotFound, apierr.NotFound))
		return x, false
	}
	x.a = thread.Actor{UserID: uid, Role: ca.CourseRole, TraceID: llm.TraceID(r.Context())}
	return x, true
}

func param(w http.ResponseWriter, r *http.Request, name string) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, name))
	if err != nil {
		apierr.Write(w, r, apierr.New(http.StatusNotFound, apierr.NotFound))
		return id, false
	}
	return id, true
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	var ae *apierr.Error
	if errors.As(err, &ae) {
		apierr.Write(w, r, ae)
		return
	}
	h.Log.ErrorContext(r.Context(), "thread: lỗi không lường trước", "error", err.Error(), "path", r.URL.Path)
	apierr.Write(w, r, apierr.New(http.StatusInternalServerError, apierr.Internal))
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	pg, aerr := httpx.ParsePageParams(r)
	if aerr != nil {
		apierr.Write(w, r, aerr)
		return
	}
	q := r.URL.Query()
	f := thread.Filter{Tag: q.Get("tag"), State: q.Get("state"), Q: q.Get("q")}
	if f.State != "" && f.State != "pending" && f.State != "verified" && f.State != "none" {
		apierr.Write(w, r, apierr.Validation(apierr.FieldError{Field: "state", Code: "enum", Message: "state phải là pending, verified hoặc none."}))
		return
	}
	if v := q.Get("week"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 20 {
			apierr.Write(w, r, apierr.Validation(apierr.FieldError{Field: "week", Code: "range", Message: "week từ 1 đến 20."}))
			return
		}
		f.Week = &n
	}
	out, err := h.Svc.List(r.Context(), x.a, x.course, f, pg)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	tid, ok := param(w, r, "tid")
	if !ok {
		return
	}
	pg, aerr := httpx.ParsePageParams(r)
	if aerr != nil {
		apierr.Write(w, r, aerr)
		return
	}
	var out thread.ThreadView
	var err error
	if raw := r.URL.Query().Get("focus"); raw != "" {
		focus, perr := uuid.Parse(raw)
		if perr != nil {
			apierr.Write(w, r, apierr.Validation(apierr.FieldError{Field: "focus", Code: "invalid", Message: "focus phải là mã bài."}))
			return
		}
		out, err = h.Svc.GetFocus(r.Context(), x.a, x.course, tid, pg, focus)
	} else {
		out, err = h.Svc.Get(r.Context(), x.a, x.course, tid, pg)
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// replies đọc tiếp một nhánh: GET …/posts/{pid}/replies?cursor=&limit= (SRS §6.1 #3).
func (h *Handler) replies(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	pid, ok := param(w, r, "pid")
	if !ok {
		return
	}
	pg, aerr := httpx.ParsePageParams(r)
	if aerr != nil {
		apierr.Write(w, r, aerr)
		return
	}
	out, err := h.Svc.Replies(r.Context(), x.a, x.course, pid, pg)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) similar(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	tid, ok := param(w, r, "tid")
	if !ok {
		return
	}
	items, err := h.Svc.SimilarFor(r.Context(), x.a, x.course, tid)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) best(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	id, ok := param(w, r, "tid")
	if !ok {
		return
	}
	if r.Method == http.MethodDelete {
		v, err := strconv.ParseInt(r.URL.Query().Get("version"), 10, 32)
		if err != nil || v < 1 {
			apierr.Write(w, r, apierr.Validation(apierr.FieldError{Field: "version", Code: "range", Message: "Phiên bản phải là số nguyên dương."}))
			return
		}
		if err = h.Svc.ClearBest(r.Context(), x.a, x.course, id, int32(v)); err != nil {
			h.fail(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	var in thread.BestIn
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	post, v, err := h.Svc.ChooseBest(r.Context(), x.a, x.course, id, in)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"best_answer": post, "version": v})
}

func (h *Handler) mentionable(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	var in struct {
		Q        string     `json:"q"`
		ThreadID *uuid.UUID `json:"thread_id"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	out, err := h.Svc.Mentionable(r.Context(), x.a, x.course, thread.MentionableIn{Q: in.Q, ThreadID: in.ThreadID, AI: h.Svc.AskAIEnabled})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) retryAsk(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	id, ok := param(w, r, "pid")
	if !ok {
		return
	}
	out, err := h.Svc.RetryAsk(r.Context(), x.a, x.course, id)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusAccepted, out)
}

func (h *Handler) precheck(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	var in struct {
		Title    string                `json:"title"`
		Body     string                `json:"body"`
		Mentions []thread.MentionInput `json:"mentions"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	out, err := h.Svc.Precheck(r.Context(), x.a, x.course, in.Title, in.Body, in.Mentions...)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// similarConfirmed: thân `{q}` (chữ đang soạn chưa qua tường lửa nên KHÔNG đặt trong URL); chỉ đọc, không Idempotency-Key, không ghi log thân.
func (h *Handler) similarConfirmed(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	var in struct {
		Q        string                `json:"q"`
		Mentions []thread.MentionInput `json:"mentions"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	out, err := h.Svc.SimilarConfirmed(r.Context(), x.a, x.course, in.Q, in.Mentions...)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	var in thread.CreateIn
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	out, err := h.Svc.Create(r.Context(), x.a, x.course, in)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) comment(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	tid, ok := param(w, r, "tid")
	if !ok {
		return
	}
	var in thread.CommentIn
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	out, err := h.Svc.Comment(r.Context(), x.a, x.course, tid, in)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func (h *Handler) decide(d thread.Decision) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		x, ok := h.ids(w, r)
		if !ok {
			return
		}
		pid, ok := param(w, r, "pid")
		if !ok {
			return
		}
		var in struct {
			Body    string `json:"body"`
			Version int32  `json:"version"`
		}
		if d == thread.Correct {
			if !httpx.DecodeJSON(w, r, &in) {
				return
			}
		}
		out, err := h.Svc.Decide(r.Context(), x.a, x.course, pid, d, in.Body, in.Version)
		if err != nil {
			h.fail(w, r, err)
			return
		}
		httpx.WriteJSON(w, http.StatusOK, out)
	}
}

// ---- kiểm duyệt (US-P4-06) ----------------------------------------------------------------------------------------------------------

func (h *Handler) report(kind, param_ string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		x, ok := h.ids(w, r)
		if !ok {
			return
		}
		id, ok := param(w, r, param_)
		if !ok {
			return
		}
		var in thread.ReportIn
		if !httpx.DecodeJSON(w, r, &in) {
			return
		}
		if err := h.Svc.Report(r.Context(), x.a, x.course, kind, id, in); err != nil {
			h.fail(w, r, err)
			return
		}
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"reported": true})
	}
}

func (h *Handler) unreport(kind, param_ string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		x, ok := h.ids(w, r)
		if !ok {
			return
		}
		id, ok := param(w, r, param_)
		if !ok {
			return
		}
		if err := h.Svc.Unreport(r.Context(), x.a, x.course, kind, id); err != nil {
			h.fail(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) queue(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	pg, aerr := httpx.ParsePageParams(r)
	if aerr != nil {
		apierr.Write(w, r, aerr)
		return
	}
	status := r.URL.Query().Get("status")
	if status == "" {
		status = "OPEN"
	}
	out, err := h.Svc.Queue(r.Context(), x.course, status, pg)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, out)
}

type modIn struct {
	Reason  string `json:"reason"`
	Version int32  `json:"version"`
}

func (h *Handler) hide(kind, param_ string) http.HandlerFunc {
	return h.mod(param_, func(r *http.Request, x ctxIDs, id uuid.UUID, in modIn) (thread.ModResult, error) {
		return h.Svc.Hide(r.Context(), x.a, x.course, kind, id, in.Reason, in.Version)
	})
}

func (h *Handler) unhide(kind, param_ string) http.HandlerFunc {
	return h.mod(param_, func(r *http.Request, x ctxIDs, id uuid.UUID, in modIn) (thread.ModResult, error) {
		return h.Svc.Unhide(r.Context(), x.a, x.course, kind, id, in.Version)
	})
}

func (h *Handler) dismiss(kind, param_ string) http.HandlerFunc {
	return h.mod(param_, func(r *http.Request, x ctxIDs, id uuid.UUID, in modIn) (thread.ModResult, error) {
		return h.Svc.DismissReports(r.Context(), x.a, x.course, kind, id, in.Version)
	})
}

func (h *Handler) mod(param_ string, fn func(*http.Request, ctxIDs, uuid.UUID, modIn) (thread.ModResult, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		x, ok := h.ids(w, r)
		if !ok {
			return
		}
		id, ok := param(w, r, param_)
		if !ok {
			return
		}
		var in modIn
		if !httpx.DecodeJSON(w, r, &in) {
			return
		}
		out, err := fn(r, x, id, in)
		if err != nil {
			h.fail(w, r, err)
			return
		}
		httpx.WriteJSON(w, http.StatusOK, out)
	}
}

func (h *Handler) pin(pin bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		x, ok := h.ids(w, r)
		if !ok {
			return
		}
		tid, ok := param(w, r, "tid")
		if !ok {
			return
		}
		if err := h.Svc.Pin(r.Context(), x.a, x.course, tid, pin); err != nil {
			h.fail(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) editThread(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	tid, ok := param(w, r, "tid")
	if !ok {
		return
	}
	var in thread.EditThreadIn
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	out, err := h.Svc.EditThread(r.Context(), x.a, x.course, tid, in)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) editPost(w http.ResponseWriter, r *http.Request) {
	x, ok := h.ids(w, r)
	if !ok {
		return
	}
	pid, ok := param(w, r, "pid")
	if !ok {
		return
	}
	var in thread.EditPostIn
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	out, err := h.Svc.EditPost(r.Context(), x.a, x.course, pid, in)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) deleteOwn(kind, param_ string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		x, ok := h.ids(w, r)
		if !ok {
			return
		}
		id, ok := param(w, r, param_)
		if !ok {
			return
		}
		var err error
		if kind == thread.KindThread {
			err = h.Svc.DeleteThread(r.Context(), x.a, x.course, id)
		} else {
			err = h.Svc.DeletePost(r.Context(), x.a, x.course, id)
		}
		if err != nil {
			h.fail(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
