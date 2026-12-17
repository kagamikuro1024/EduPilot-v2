package thread_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/edupilot/backend-go/internal/auth"
	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/platform/clock"
	"github.com/edupilot/backend-go/internal/thread"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

func TestDailyCapThreadSuggestGroup(t *testing.T) {
	for role, want := range map[auth.Role]llm.CallGroup{auth.RoleStudent: llm.GroupStudent, auth.RoleTeacher: llm.GroupStaff, auth.RoleTA: llm.GroupStaff} {
		var got llm.CallGroup
		svc := thread.Service{Suggest: thread.SuggestConfig{Gate: suggestGate(true)}, FW: &thread.Firewall{Embed: func(ctx context.Context, _ string) ([]float32, error) {
			got = llm.CallGroupFrom(ctx)
			return nil, llm.ErrDailyCap
		}}}
		rows, err := svc.SimilarConfirmed(t.Context(), thread.Actor{Role: role}, uuid.New(), "Khóa công khai")
		require.NoError(t, err)
		require.Empty(t, rows)
		require.Equal(t, want, got)
	}
}
func TestDailyCapThreadFrozenRole(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	sv := r.mustCreate(r.sv, "Câu hỏi sinh viên", clean)
	ta := r.mustCreate(r.ta, "Câu hỏi trợ giảng", clean)
	_, err := r.pool.Exec(ctx, `update enrollments set role_in_course='STUDENT' where course_id=$1 and user_id=$2`, r.course, r.ta.UserID)
	require.NoError(t, err)
	for _, tc := range []struct {
		id, owner uuid.UUID
		want      llm.CallGroup
	}{{sv, r.sv.UserID, llm.GroupStudent}, {ta, r.ta.UserID, llm.GroupStaff}} {
		var got llm.CallGroup
		r.svc.Embed = func(c context.Context, _ string) ([]float32, error) {
			got = llm.CallGroupFrom(c)
			return nil, llm.ErrDailyCap
		}
		require.NoError(t, r.svc.Answer(ctx, uuid.Nil, tc.owner, tc.id))
		require.Equal(t, tc.want, got)
	}
}

type disconnectOnCommit struct{ cancel context.CancelFunc }

func (d disconnectOnCommit) TraceQueryStart(ctx context.Context, _ *pgx.Conn, q pgx.TraceQueryStartData) context.Context {
	if q.SQL == "commit" {
		d.cancel()
	}
	return ctx
}

func (disconnectOnCommit) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestEditPendingDisconnectKeepsReservedTurn(t *testing.T) {
	r := newRig(t)
	r.svc.Limits.AIDaily = 2
	id := r.answered()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	cfg := r.pool.Config()
	cfg.ConnConfig.Tracer = disconnectOnCommit{cancel}
	pool, err := pgxpool.NewWithConfig(t.Context(), cfg)
	require.NoError(t, err)
	defer pool.Close()
	r.svc.Pool = pool
	// Sau commit, đọc lại kết quả có thể thất bại do người sửa đã ngắt kết nối.
	_, _ = r.svc.EditThread(ctx, r.sv, r.course, id, thread.EditThreadIn{Title: "Hỏi lại", Body: "Điều 6 quy chế nói gì?", Version: 1})
	require.ErrorIs(t, ctx.Err(), context.Canceled)
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and version=2 and ai_state='PENDING'`, id))
	require.Equal(t, 2, r.count(`select count(*) from jobs where kind='thread.answer'`))
	r.svc.Pool = r.pool
	next := r.mustCreate(r.sv, "Vượt hạn mức", clean)
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_skip_reason='QUOTA'`, next))
}

func TestDailyCapThreadRefund(t *testing.T) {
	r := newRig(t)
	ctx := t.Context()
	r.svc.Clock = clock.NewFake(time.Date(2026, 12, 13, 16, 59, 59, 0, time.UTC))
	r.svc.Limits.AIDaily = 2
	id := r.mustCreate(r.sv, "Câu hỏi", clean)
	r.mustCreate(r.sv, "Câu khác", clean)
	r.svc.Embed = func(context.Context, string) ([]float32, error) { return nil, fmt.Errorf("embed: %w", llm.ErrDailyCap) }
	for range 2 {
		require.NoError(t, r.svc.Answer(ctx, uuid.Nil, r.sv.UserID, id))
	}
	require.Equal(t, 1, r.count(`select count(*) from forum_threads where id=$1 and ai_state='SKIPPED' and ai_skip_reason='LLM_UNAVAILABLE'`, id))
	require.Zero(t, r.llm.calls.Load())
	r.mustCreate(r.sv, "Sau hoàn", clean)
	r.mustCreate(r.sv, "Quá trần riêng", clean)
	require.Equal(t, 3, r.count(`select count(*) from jobs where kind=$1`, thread.KindAnswer))
}
