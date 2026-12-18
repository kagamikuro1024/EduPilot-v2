package agent

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/edupilot/backend-go/internal/store"
)

// DocLister liệt kê tài liệu sinh viên được thấy (library.Service: cùng bộ lọc với màn Thư viện, trừ đề thi khi đang thi).
type DocLister interface {
	Titles(ctx context.Context, tc TrustedContext, limit int) ([]DocTitle, int, error)
}

// StoreDirectory cài Directory trên Postgres. Chỉ đọc; danh tính chỉ từ TrustedContext.
type StoreDirectory struct {
	Pool *pgxpool.Pool
	Docs DocLister
}

var _ Directory = StoreDirectory{}

// Course cài Directory.
func (s StoreDirectory) Course(ctx context.Context, tc TrustedContext) (CourseInfo, error) {
	q := store.New(s.Pool)
	c, err := q.GetCourseBasic(ctx, tc.CourseID)
	if err != nil {
		return CourseInfo{}, fmt.Errorf("agent: đọc lớp: %w", err)
	}
	staff, err := q.CourseStaffNames(ctx, tc.CourseID)
	if err != nil {
		return CourseInfo{}, fmt.Errorf("agent: đọc giảng viên: %w", err)
	}
	out := CourseInfo{Name: c.Name, Code: c.ClassCode, Semester: c.Semester}
	for _, p := range staff {
		if p.RoleInCourse == store.EnrollmentRoleTEACHER {
			out.Teachers = append(out.Teachers, p.FullName)
		} else {
			out.TAs = append(out.TAs, p.FullName)
		}
	}
	return out, nil
}

// Profile cài Directory.
func (s StoreDirectory) Profile(ctx context.Context, tc TrustedContext) (Profile, error) {
	r, err := store.New(s.Pool).AgentSelf(ctx, store.AgentSelfParams{UserID: tc.UserID, CourseID: tc.CourseID})
	if errors.Is(err, pgx.ErrNoRows) {
		return Profile{}, nil
	}
	if err != nil {
		return Profile{}, fmt.Errorf("agent: đọc hồ sơ: %w", err)
	}
	p := Profile{FullName: r.FullName, Email: r.Email}
	if r.StudentCodeSnapshot != nil {
		p.StudentCode = *r.StudentCodeSnapshot
	}
	return p, nil
}

// ExamScores cài Directory.
func (s StoreDirectory) ExamScores(ctx context.Context, tc TrustedContext) ([]ExamScore, error) {
	rows, err := store.New(s.Pool).MyPublishedExamScores(ctx, store.MyPublishedExamScoresParams{CourseID: tc.CourseID, UserID: tc.UserID})
	if err != nil {
		return nil, fmt.Errorf("agent: đọc điểm bài thi: %w", err)
	}
	out := make([]ExamScore, 0, len(rows))
	for _, r := range rows {
		e := ExamScore{Title: r.Title, Score: r.Score, Max: r.MaxScore, AppealDays: int(r.AppealDays)}
		if r.PublishedAt != nil {
			e.PublishedAt = *r.PublishedAt
		}
		out = append(out, e)
	}
	return out, nil
}

// Assignments lấy đúng bài và điểm đã công bố của chính người đang chat.
func (s StoreDirectory) Assignments(ctx context.Context, tc TrustedContext) ([]AssignmentFact, error) {
	rows, err := store.New(s.Pool).ChatMyAssignments(ctx, store.ChatMyAssignmentsParams{CourseID: tc.CourseID, UserID: tc.UserID})
	if err != nil {
		return nil, fmt.Errorf("agent: đọc bài tập: %w", err)
	}
	out := make([]AssignmentFact, 0, len(rows))
	for _, r := range rows {
		out = append(out, AssignmentFact{ID: r.ID, Title: r.Title, DueAt: r.DueAt, Submitted: r.Submitted, Graded: r.Graded,
			Score: r.Score, Max: r.MaxScore, Feedback: r.Feedback, PublishedAt: r.ResultAt, ReceivedAt: r.ReceivedAt, AppealDays: int(r.AppealDays)})
	}
	return out, nil
}

// Brief đọc đề bài đã công bố (tiêu đề, mô tả, hạn nộp) của một bài trong lớp; KHÔNG đọc đáp án mẫu hay rubric. ok = false khi bài chưa công bố / không thuộc lớp.
func (s StoreDirectory) Brief(ctx context.Context, tc TrustedContext, id uuid.UUID) (AssignmentBrief, bool, error) {
	r, err := store.New(s.Pool).AssignmentGet(ctx, store.AssignmentGetParams{CourseID: tc.CourseID, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return AssignmentBrief{}, false, nil
	}
	if err != nil {
		return AssignmentBrief{}, false, fmt.Errorf("agent: đọc đề bài tập: %w", err)
	}
	if r.PublishedAt == nil {
		return AssignmentBrief{}, false, nil
	}
	return AssignmentBrief{Title: r.Title, Description: r.Description, DueAt: r.DueAt, AllowLate: r.AllowLate}, true, nil
}

// Documents cài Directory.
func (s StoreDirectory) Documents(ctx context.Context, tc TrustedContext) ([]DocTitle, int, error) {
	return s.Docs.Titles(ctx, tc, DocListMax)
}
