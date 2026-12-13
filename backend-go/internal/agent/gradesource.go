package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/shopspring/decimal"

	"github.com/edupilot/backend-go/internal/grade"
	"github.com/edupilot/backend-go/internal/httpapi/apierr"
	"github.com/edupilot/backend-go/internal/store"
)

// GradeAdapter nối `grade.Service` vào GradeSource + GradeSchemeSource. Danh tính chỉ từ TrustedContext (luật 2).
type GradeAdapter struct{ Grade *grade.Service }

var (
	_ GradeSource       = GradeAdapter{}
	_ GradeSchemeSource = GradeAdapter{}
)

// Scheme trả công thức ĐÃ XÁC NHẬN của lớp dạng khối cấu trúc `{components[], bonus, penalty, rounding, letter_scale, source}` (số do code, LLM chỉ diễn đạt); chưa có
// (kể cả chỉ có bản nháp) → ok=false (bản nháp không bao giờ lộ cho sinh viên). `source` là "Quy chế học phần, tr. N" của thành phần đầu tiên có căn cứ.
func (a GradeAdapter) Scheme(ctx context.Context, tc TrustedContext) (Facts, bool, error) {
	l, ok, err := grade.LoadConfirmed(ctx, store.New(a.Grade.Pool), tc.CourseID)
	if err != nil || !ok {
		return nil, false, err
	}
	comps := make([]map[string]any, 0, len(l.Scheme.Components))
	page := 0
	for _, c := range l.Scheme.Components {
		comps = append(comps, map[string]any{"name": c.Name, "weight_percent": c.Weight.String(), "group": string(c.Group)})
		if page == 0 && len(c.Citations) > 0 {
			page = c.Citations[0].Page
		}
	}
	r := l.Scheme.Rules
	f := Facts{"components": comps, "scheme_no": l.No, "bonus": nil, "penalty": nil, "rounding": nil, "letter_scale": nil}
	if b := r.Bonus; b != nil && b.Applicable {
		f["bonus"] = map[string]any{"per_speak": b.PerSpeak.String(), "cap": b.Cap.String()}
		if page == 0 && b.Page > 0 {
			page = b.Page
		}
	}
	if p := r.Penalty; p != nil && p.Applicable {
		f["penalty"] = map[string]any{"free_absences": p.Free, "per_absence": p.Per.String()}
	}
	if r.Rounding != nil {
		f["rounding"] = map[string]any{"step": r.Rounding.Step.String(), "mode": "HALF_UP"}
	}
	if r.Letters != nil {
		bands := make([]map[string]any, 0, len(r.Letters.Bands))
		for _, b := range r.Letters.Bands {
			bands = append(bands, map[string]any{"min": b.Min.String(), "letter": b.Letter})
		}
		f["letter_scale"] = bands
	}
	if page > 0 {
		f["source"] = fmt.Sprintf("Quy chế học phần, tr. %d", page)
	}
	return f, true, nil
}

// factsOf đổi DTO sinh viên (đã lọc: không điểm nháp) thành Facts bằng JSON — chỉ khoá đã được allowlist ở `grade.MeGrades`.
func factsOf(v any) (Facts, error) {
	raw, err := json.Marshal(v)
	if err != nil {
		return nil, fmt.Errorf("agent: mã hoá dữ liệu điểm: %w", err)
	}
	var f Facts
	if err := json.Unmarshal(raw, &f); err != nil {
		return nil, fmt.Errorf("agent: giải mã dữ liệu điểm: %w", err)
	}
	return f, nil
}

// Summary là `get_my_grade_summary`: đúng DTO của `GET /me/grades` (số trong câu trả lời bằng số ở màn hình); `user_id`, `course_id` chỉ từ TrustedContext.
func (a GradeAdapter) Summary(ctx context.Context, tc TrustedContext) (Facts, bool, error) {
	m, err := a.Grade.MeGrades(ctx, tc.CourseID, tc.UserID)
	if err != nil {
		return nil, false, fmt.Errorf("agent: điểm của sinh viên: %w", err)
	}
	if m.Status == grade.MeNoScheme {
		return nil, false, ErrNoScheme
	}
	f, err := factsOf(m)
	if err != nil {
		return nil, false, err
	}
	if m.Provisional != nil {
		f["provisional"] = m.Provisional
	}
	if m.FinalFailed != "" {
		f["final_failed"] = m.FinalFailed
	}
	if m.FinalExamScore != "" {
		f["final_exam_score"] = m.FinalExamScore
	}
	return f, true, nil
}

// NeedScoresError: chưa đủ điểm để tính thử. Missing là tên thành phần còn thiếu; Unknown là thành phần người dùng nêu mà công thức của lớp không có.
type NeedScoresError struct{ Missing, Unknown []string }

func (*NeedScoresError) Error() string { return "agent: thiếu điểm để tính thử" }

// Reply là câu hỏi lại cho sinh viên.
func (e *NeedScoresError) Reply() string {
	if len(e.Unknown) > 0 {
		return "Công thức điểm của lớp không có phần " + strings.Join(e.Unknown, ", ") + "."
	}
	return "Để tính, mình cần thêm điểm " + strings.Join(e.Missing, ", ") + ". Bạn cho mình biết nhé."
}

// Tên gọi chung của thành phần → chữ (đã bỏ dấu) tìm trong tên thành phần của lớp.
var assumedNames = map[string]struct{ find, show string }{ //nolint:gochecknoglobals // bảng tra cứu bất biến
	"midterm": {"giua ky", "giữa kỳ"}, "weekly": {"hang tuan", "kiểm tra hằng tuần"}, "assignment": {"bai tap", "bài tập"}, "attendance": {"chuyen can", "chuyên cần"},
}

// missingQT: tên các thành phần quá trình chưa có điểm và không được giả định. Ghép theo khoá: hai danh sách đọc từ DB ở hai thời điểm, giảng viên có thể vừa đổi công thức.
func missingQT(comps []grade.Component, mine []grade.MeComponent, assumed map[string]decimal.Decimal) (out []string) {
	has := map[string]bool{}
	for _, m := range mine {
		has[m.Key] = m.Score != ""
	}
	for _, c := range comps {
		if _, given := assumed[c.Key]; c.Group == grade.GroupQT && !given && !has[c.Key] {
			out = append(out, lowerFirst(c.Name))
		}
	}
	return out
}

// WhatIf là `what_if_final_grade`: giả định do Go đọc từ câu hỏi; điểm do `grade.MeWhatIf` (engine) tính. Thành phần quá trình không nêu thì lấy điểm đã công bố;
// vẫn thiếu thì trả NeedScoresError để hỏi lại (không bịa). Đã chốt → trả điểm đã chốt thay cho tính thử.
func (a GradeAdapter) WhatIf(ctx context.Context, tc TrustedContext, assumed map[string]decimal.Decimal) (Facts, bool, error) {
	return a.whatIfWithAssumptions(ctx, tc, nil, assumed)
}

func (a GradeAdapter) whatIfWithAssumptions(ctx context.Context, tc TrustedContext, target *string, assumed map[string]decimal.Decimal) (Facts, bool, error) {
	l, ok, err := grade.LoadConfirmed(ctx, store.New(a.Grade.Pool), tc.CourseID)
	if err != nil {
		return nil, false, fmt.Errorf("agent: công thức điểm: %w", err)
	}
	if !ok {
		return nil, false, ErrNoScheme
	}
	in, need := grade.WhatIfInput{TargetLetter: target, Assumed: map[string]decimal.Decimal{}}, &NeedScoresError{}
	for id, v := range assumed {
		switch id {
		case "final":
			s := v.String()
			in.FinalExamScore = &s
		case "process":
			in.AssumedQT = &v
		default:
			n, found := assumedNames[id], false
			for _, c := range l.Scheme.Components {
				if c.Group == grade.GroupQT && strings.Contains(scoreText(c.Name), n.find) {
					in.Assumed[c.Key], found = v, true
				}
			}
			if !found {
				need.Unknown = append(need.Unknown, n.show)
			}
		}
	}
	if len(need.Unknown) > 0 {
		slices.Sort(need.Unknown)
		return nil, false, need
	}
	if in.AssumedQT == nil {
		me, err := a.Grade.MeGrades(ctx, tc.CourseID, tc.UserID)
		if err != nil {
			return nil, false, fmt.Errorf("agent: điểm của sinh viên: %w", err)
		}
		if me.Status == grade.MeStatusFinal {
			return a.Summary(ctx, tc)
		}
		need.Missing = append(need.Missing, missingQT(l.Scheme.Components, me.Components, in.Assumed)...)
	}
	if target == nil && in.FinalExamScore == nil {
		need.Missing = append(need.Missing, "cuối kỳ")
	}
	if len(need.Missing) > 0 {
		return nil, false, need
	}
	return a.whatIf(ctx, tc, in)
}

// MinFinal là `what_if_final_grade {target_letter}`: điểm cuối kỳ tối thiểu để đạt điểm chữ mục tiêu.
func (a GradeAdapter) MinFinal(ctx context.Context, tc TrustedContext, letter string, assumed map[string]decimal.Decimal) (Facts, bool, error) {
	if len(assumed) == 0 {
		return a.whatIf(ctx, tc, grade.WhatIfInput{TargetLetter: &letter})
	}
	return a.whatIfWithAssumptions(ctx, tc, &letter, assumed)
}

func (a GradeAdapter) whatIf(ctx context.Context, tc TrustedContext, in grade.WhatIfInput) (Facts, bool, error) {
	out, err := a.Grade.MeWhatIf(ctx, tc.CourseID, tc.UserID, in)
	var ae *apierr.Error
	if errors.As(err, &ae) {
		switch ae.Code {
		case apierr.SchemeNotConfirmed:
			return nil, false, ErrNoScheme
		case apierr.FinalAlreadyLocked:
			return a.Summary(ctx, tc)
		case apierr.ValidationFailed:
			if in.TargetLetter != nil { // điểm chữ ngoài thang: lỗi đầu vào, không phải «chưa có dữ liệu» (SRS 4.8.3)
				return nil, false, ErrUnknownLetter
			}
			return nil, false, nil
		case apierr.NotEnoughGrades, apierr.ScoreOutOfRange, apierr.ScorePrecision:
			return nil, false, nil
		}
	}
	if err != nil {
		return nil, false, fmt.Errorf("agent: tính thử điểm: %w", err)
	}
	f, err := factsOf(out)
	return f, err == nil, err
}
