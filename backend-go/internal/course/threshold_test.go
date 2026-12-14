package course_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/course"
	"github.com/edupilot/backend-go/internal/crm"
	"github.com/edupilot/backend-go/internal/httpapi/httpx"
)

func (r *rig) thresholdOf(courseID string) (string, int) {
	r.t.Helper()
	var th string
	var v int
	require.NoError(r.t, r.pool.QueryRow(r.t.Context(), `select escalation_threshold::text, version from courses where id = $1`, courseID).Scan(&th, &v))
	return th, v
}

func TestSettingsThresholdRange(t *testing.T) {
	r := newRig(t)
	k := r.klass(nil)
	_, v := r.thresholdOf(k.id)
	put := func(val string, ver int) resp {
		return r.put(k.a.G, "/courses/"+k.id+"/settings", map[string]any{"escalation_threshold": val, "version": ver})
	}
	for _, bad := range []string{"0.45", "0.96", "1", "0.77", "0.801", "abc", ""} {
		require.Equal(t, http.StatusUnprocessableEntity, put(bad, v).code, bad)
	}
	for i, ok := range []string{"0.50", "0.95", "0.65", "0.8"} {
		res := put(ok, v+i)
		require.Equal(t, http.StatusOK, res.code, ok+" "+string(res.body))
	}
	th, _ := r.thresholdOf(k.id)
	require.Equal(t, "0.80", th)
	require.Equal(t, 4, r.count(`select count(*) from audit_log where action = 'course_threshold_updated' and entity_id = $1`, k.id), "mỗi lần đặt một dòng audit (cũ / mới)")
}

func TestSettingsThresholdRBAC(t *testing.T) {
	r := newRig(t)
	k := r.klass(nil)
	_, sv := r.student("")
	_, v := r.thresholdOf(k.id)
	for name, s := range map[string]session{"TA": k.a.T, "SV": sv, "Admin": k.a.A, "GV lớp khác": k.a.G2} {
		res := r.put(s, "/courses/"+k.id+"/settings", map[string]any{"escalation_threshold": "0.60", "version": v})
		require.Equal(t, http.StatusForbidden, res.code, name)
	}
	th, _ := r.thresholdOf(k.id)
	require.Equal(t, "0.80", th, "không ai ngoài giảng viên của lớp đổi được")
	// TA đọc được giá trị (chỉ đọc)
	got := r.do(req{method: http.MethodGet, path: "/courses/" + k.id, bearer: k.a.T.access})
	require.Equal(t, http.StatusOK, got.code)
	require.Equal(t, "0.80", got.json()["settings"].(map[string]any)["escalation_threshold"])
	require.NotContains(t, r.do(req{method: http.MethodGet, path: "/courses/" + k.id, bearer: sv.access}).json(), "settings", "sinh viên không thấy cài đặt")
}

func TestSettingsThresholdVersion(t *testing.T) {
	r := newRig(t)
	k := r.klass(nil)
	_, v := r.thresholdOf(k.id)
	saved := r.put(k.a.G, "/courses/"+k.id+"/settings", map[string]any{"escalation_threshold": "0.70", "version": v})
	require.Equal(t, http.StatusOK, saved.code)
	require.Equal(t, httpx.ETagVersion(v+1), saved.hdr.Get("ETag"))
	require.Equal(t, "0.70", saved.json()["settings"].(map[string]any)["escalation_threshold"])
	require.EqualValues(t, v+1, saved.json()["settings"].(map[string]any)["version"])
	res := r.put(k.a.G, "/courses/"+k.id+"/settings", map[string]any{"escalation_threshold": "0.60", "version": v})
	require.Equal(t, http.StatusConflict, res.code)
	require.Equal(t, "VERSION_CONFLICT", res.errCode())
	require.EqualValues(t, v+1, res.details()["current_version"])
	require.Equal(t, saved.hdr.Get("ETag"), res.hdr.Get("ETag"))
	require.Equal(t, saved.json(), res.details()["current"])
	th, _ := r.thresholdOf(k.id)
	require.Equal(t, "0.70", th)
}

type cancelSettingsQuery string

func (needle cancelSettingsQuery) TraceQueryStart(ctx context.Context, _ *pgx.Conn, q pgx.TraceQueryStartData) context.Context {
	if q.SQL == string(needle) || strings.HasPrefix(q.SQL, string(needle)+"\n") {
		cancelled, cancel := context.WithCancel(ctx)
		cancel()
		return cancelled
	}
	return ctx
}

func (cancelSettingsQuery) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestSettingsTransaction(t *testing.T) {
	r := newRig(t)
	makeService := func(t *testing.T, fail cancelSettingsQuery) course.Service {
		t.Helper()
		cfg := r.pool.Config()
		cfg.MaxConns = 1
		cfg.ConnConfig.Tracer = nil
		if fail != "" {
			cfg.ConnConfig.Tracer = fail
		}
		pool, err := pgxpool.NewWithConfig(t.Context(), cfg)
		require.NoError(t, err)
		t.Cleanup(pool.Close)
		return course.Service{Pool: pool}
	}

	t.Run("single_connection", func(t *testing.T) {
		k := r.klass(nil)
		svc := makeService(t, "")
		ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
		defer cancel()
		_, v := r.thresholdOf(k.id)
		value := "0.65"
		in := course.SettingsIn{EscalationThreshold: &value}
		saved, err := svc.PutSettings(ctx, k.a.gv.ID, k.course, v, in)
		require.NoError(t, err)
		require.Equal(t, "0.65", saved.Settings.EscalationThreshold)
		require.EqualValues(t, v+1, saved.Settings.Version)
		_, err = svc.PutSettings(ctx, k.a.gv.ID, k.course, v, in)
		var conflict *course.ThresholdConflictError
		require.ErrorAs(t, err, &conflict)
		require.Equal(t, saved, conflict.Current)
	})

	for _, failure := range []struct {
		name, step string
		query      cancelSettingsQuery
	}{
		{"detail_read_rolls_back", "đọc giảng viên", "-- name: ListCourseTeacherNames :many"},
		{"commit_error_no_ack", "commit cài đặt", "commit"},
	} {
		t.Run(failure.name, func(t *testing.T) {
			k := r.klass(nil)
			svc := makeService(t, failure.query)
			before, v := r.thresholdOf(k.id)
			threshold, activity := "0.65", 4
			got, err := svc.PutSettings(t.Context(), k.a.gv.ID, k.course, v, course.SettingsIn{
				EscalationThreshold: &threshold,
				Risk:                &crm.RiskIn{ActivityMinPerWeek: &activity},
			})
			require.ErrorContains(t, err, failure.step)
			require.Empty(t, got)
			after, afterVersion := r.thresholdOf(k.id)
			require.Equal(t, before, after)
			require.Equal(t, v, afterVersion)
			require.Zero(t, r.count(`select count(*) from audit_log where action = 'course_threshold_updated' and entity_id = $1`, k.id))
			require.Zero(t, r.count(`select count(*) from outbox where topic = $1 and payload->>'course_id' = $2`, crm.TopicSettingsChanged, k.id))
		})
	}
}
