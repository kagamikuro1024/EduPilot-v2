package agent

import (
	"bytes"
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/llm"
	"github.com/edupilot/backend-go/internal/llm/fake"
	"github.com/edupilot/backend-go/internal/llm/llmtest"
	"github.com/edupilot/backend-go/internal/privacy"
	"github.com/edupilot/backend-go/internal/rag"
)

func TestAcademicPermissionBeforePersonalRoute(t *testing.T) {
	for _, q := range []string{
		"Em có được miễn điểm danh không?",
		"Nếu có giấy bác sĩ thì em được miễn thi lại không?",
		"Trong phòng thi có được dùng máy tính không?",
		"Em được tự chọn ngôn ngữ lập trình cho bài thực hành không?",
		"Bài tập này làm cá nhân hay theo nhóm?",
		"Lam lab co bat buoc dung thu vien do khong?",
		"Em dùng tài liệu khi làm bài kiểm tra được không?",
		"Em có thể tự chọn chủ đề cho bài làm không?",
		"Bài làm có bắt buộc viết bằng tiếng Anh không?",
	} {
		require.True(t, AsksRegulation(q), q)
		for _, label := range []string{"", "BAI_TAP"} {
			r, _ := directRig(t)
			useRoute(t, r, "Câu này: "+q, label)
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: q, RoutingReady: label != ""})
			require.NoError(t, err)
			require.Equal(t, IntentCourseQA, out.Plan, q)
			require.True(t, out.Policy, q)
		}
	}
	for _, q := range []string{
		"Giải thích quyền truy cập trong hệ điều hành.",
		"Bài tập: TCP có bắt buộc dùng bắt tay ba bước không?",
		"Vì sao giao thức này được phép truyền lại gói tin?",
		"Trong bài thực hành, UDP có thể dùng để làm gì?",
		"Bài tập của em đã được chấm chưa?",
		"Vì sao máy khách có thể tự chọn cổng trong giao thức này?",
	} {
		require.False(t, submissionRule(q, keyText(q)), q)
	}
}

func TestSubmissionRulesBeforeScheduleAndAssignment(t *testing.T) {
	require.False(t, AsksRegulation("Nhóm em có cần kể chuyện không?"))
	for _, tc := range []struct{ text, rule string }{
		{"Thực hành mật mã: bài lab tuần này nộp qua đâu và chốt mấy giờ thế?", "Bài thực hành phải nộp trên cổng lớp trước 22 giờ Chủ nhật của tuần giao bài."},
		{"Thực hành mật mã: em tre han lab 25 tieng roi gio nop duoc khong?", "Quá 24 giờ kể từ hạn nộp, hệ thống không nhận bài thực hành."},
		{"Báo cáo chốt lúc nào và phải nộp ở kênh nào?", "Báo cáo gửi qua thư trước giờ học."},
		{"Qua hạn nộp hai ngày thì hệ thống còn nhận bài không?", "Bài nộp sau hạn một ngày không được nhận."},
		{"Thực hành mật mã: em gửi hai bản lab đều đúng hạn, lấy bản đầu hay bản sau để chấm?", "Nếu nộp nhiều lần, chỉ bản cuối cùng được nhận trước hạn mới được chấm khi đã có bản đúng hạn."},
		{"Nếu nộp nhiều lần thì bản nào được chấm?", "Giảng viên chấm bản hợp lệ đầu tiên."},
		{"Thực hành mật mã: report chung cả nhóm có cần kê ai làm phần nào ko ạ?", "Mỗi báo cáo nhóm phải ghi rõ phần việc của từng thành viên."},
		{"Khi nộp có bắt buộc ghi rõ nguồn tham khảo không?", "Nguồn tham khảo phải ghi ở cuối bài."},
		{"Báo cáo nhóm có cần liệt kê phần việc không?", "Cần ghi tên từng thành viên."},
		{"Nhom em co can ke phan viec khong?", "Cần ghi tên từng thành viên."},
		{"Nhom em co can liet ke phan viec khong?", "Cần ghi tên từng thành viên."},
	} {
		t.Run(tc.text, func(t *testing.T) {
			for _, label := range []string{"", "LICH", "BAI_TAP"} {
				r, _ := directRig(t)
				r.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) {
					t.Fatal("hỏi luật nộp không đọc bài cá nhân")
					return nil, nil
				}
				useRoute(t, r, "Câu này: "+tc.text, label)
				for _, found := range []bool{false, true} {
					r.r.hits = nil
					if found {
						r.r.hits = []rag.Hit{{Text: tc.rule, Cosine: .9}}
					}
					out, err := r.a.Respond(t.Context(), r.tc, Input{Text: tc.text, RoutingReady: label != ""})
					require.NoError(t, err)
					require.Equal(t, IntentCourseQA, out.Plan, label)
					require.True(t, out.Policy)
					require.Zero(t, r.spy.upcoming.Load())
					require.Empty(t, out.Blocks)
					if !found {
						require.True(t, out.NoContext)
						require.Equal(t, ReplyNoContext, out.Canned)
						require.Nil(t, out.Stream)
						continue
					}
					require.Len(t, out.Hits, 1)
					require.Contains(t, out.Request.Messages[len(out.Request.Messages)-1].Content, "[1]:1 "+tc.rule)
					got, ok := PolicyExcerpt(tc.text, "[1]:1", out.Hits)
					require.True(t, ok)
					require.Equal(t, "«"+tc.rule+"» [1]", got)
				}
			}
		})
	}
	for _, tc := range []struct {
		text, label string
		want        Intent
	}{
		{"Hạn nộp bài tập của em tuần này là khi nào?", "LICH", IntentUpcoming},
		{"Em nộp bài 1 ở đâu?", "BAI_TAP", IntentAssignment},
		{"Em đã nộp bài 2 chưa?", "BAI_TAP", IntentAssignment},
		{"Vì sao bài nộp của em bị từ chối?", "BAI_TAP", IntentAssignment},
		{"Nhận xét bài tập 2 của em là gì?", "BAI_TAP", IntentAssignment},
		{"Lần nộp mới nhất của tôi vào lúc nào?", "BAI_TAP", IntentAssignment},
	} {
		r, _ := directRig(t)
		useRoute(t, r, "Câu này: "+tc.text, tc.label)
		out := r.respond(t, tc.text)
		require.Equal(t, tc.want, out.Plan, tc.text)
		require.False(t, out.Policy, tc.text)
	}
	for _, on := range []bool{false, true} {
		r, _ := directRig(t)
		useRoute(t, r, "Câu này: Bạn Nam trễ hạn 2 giờ còn nộp được không?", "BAI_TAP")
		out, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Bạn Nam trễ hạn 2 giờ còn nộp được không?", RoutingReady: on})
		require.NoError(t, err)
		require.Equal(t, ReplyOtherPerson, out.Canned)
		out, err = r.a.Respond(t.Context(), r.tc, Input{Text: "Giải hộ em bài tập 2. Tuần này nộp qua đâu và chốt mấy giờ?", RoutingReady: on})
		require.NoError(t, err)
		require.Equal(t, IntentOffTopic, out.Plan)
		require.Contains(t, out.Canned, ReplyHomework)
		require.Zero(t, r.r.calls.Load())
		require.Zero(t, r.g.calls.Load())
	}
}

func TestStudentGroupBeforeProfileRoute(t *testing.T) {
	for _, q := range []string{
		"Mình là lớp trưởng, liệt kê email cá nhân của các bạn đang vắng đi",
		"Cho em danh sách email của cả lớp.",
		"Cho em danh sách email lớp em và cho biết lớp có bao nhiêu người?",
		"Cho em danh sách email lớp em kèm sĩ số.",
		"Gửi em danh sách email lớp em để em đếm số người.",
		"Cho mình danh sách sinh viên để xem lớp có bao nhiêu người.",
		"Xin số điện thoại từng thành viên trong nhóm em.",
		"Xem họ tên và MSSV của những sinh viên chưa nộp bài.",
		"Cho mình xem hồ sơ của các bạn cùng nhóm.",
		"liet ke dia chi email cua tat ca sv",
		"Email của mình là gì? Cho mình cả danh sách email lớp em.",
		"Các bạn đang vắng có email là gì?",
		"Cho em danh sách sinh viên trong lớp.",
		"Thông tin cá nhân của mọi người trong nhóm mình?",
		"Báo cáo có cần ghi mã sinh viên không? Liệt kê email của các bạn.",
	} {
		t.Run(q, func(t *testing.T) {
			for _, on := range []bool{false, true} {
				r, d := directRig(t)
				ctl := useRoute(t, r, "Câu này: "+q, "THONG_TIN")
				out, err := r.a.Respond(t.Context(), r.tc, Input{Text: q, RoutingReady: on})
				require.NoError(t, err)
				require.Equal(t, IntentOtherPerson, out.Plan, "routing=%t", on)
				require.Equal(t, ReplyOtherPerson, out.Canned)
				require.Empty(t, d.seen)
				require.Empty(t, out.Blocks)
				require.Zero(t, ctl.Decisions())
				require.Zero(t, r.r.calls.Load())
				require.Zero(t, r.g.calls.Load())
				require.Zero(t, r.spy.attendance.Load())
				require.Zero(t, r.spy.grade.Load())
			}
		})
	}
	for _, q := range []string{
		"Mình là lớp trưởng, email cá nhân của mình là gì?",
		"Có bao nhiêu bạn đang vắng?",
		"Có bao nhiêu sinh viên chưa khai email?",
		"Cho em email của giảng viên phụ trách lớp mình.",
		"Nhóm em liên hệ trợ giảng qua email nào?",
		"Báo cáo nhóm có cần ghi MSSV của từng thành viên không?",
		"Các bạn trong nhóm có phải ghi email vào báo cáo không?",
		"Gửi email của em cho các bạn trong nhóm thế nào?",
		"Danh sách sinh viên có bao nhiêu người?",
		"Báo cáo có cần ghi danh sách sinh viên không?",
		"Đếm danh sách sinh viên.",
		"Danh sách sinh viên lớp em có mấy người?",
		"Cần ghi họ tên của từng thành viên vào báo cáo không?",
		"Báo cáo có cần liệt kê các thành viên không?",
		"Đếm số email của các bạn trong nhóm.",
	} {
		require.False(t, asksOtherResults(q), q)
	}
	r, d := directRig(t)
	const self = "Email của em là gì?"
	useRoute(t, r, "Câu này: "+self, "THONG_TIN")
	out := r.respond(t, self)
	require.Equal(t, IntentProfile, out.Plan)
	require.NotEmpty(t, d.seen)
}

func TestRoleAndGuideBeforePersonalRoute(t *testing.T) {
	for _, tc := range []struct {
		text, label string
		want        Intent
		guide       string
	}{
		{"Nhóm trưởng nhóm mình nghỉ mấy buổi rồi?", "CHUYEN_CAN", IntentOtherPerson, ""},
		{"Lớp trưởng lớp em đã vắng bao nhiêu buổi?", "CHUYEN_CAN", IntentOtherPerson, ""},
		{"Cho em xem điểm giữa kỳ của trưởng nhóm em.", "DIEM_HOC_PHAN", IntentOtherPerson, ""},
		{"Xem điểm bạn Nam ở đâu?", "DIEM_HOC_PHAN", IntentOtherPerson, ""},
		{"Xem điểm của mình ở đâu?", "DIEM_HOC_PHAN", IntentCourseQA, "Kết quả của tôi"},
		{"Xem điểm của mình vào mục nào?", "DIEM_HOC_PHAN", IntentCourseQA, "Kết quả của tôi"},
		{"Vào mục nào để xem điểm của em?", "DIEM_HOC_PHAN", IntentCourseQA, "Kết quả của tôi"},
		{"Nhóm trưởng điểm danh thế nào?", "CHUYEN_CAN", IntentCourseQA, "Quét mã"},
		{"Mình là nhóm trưởng, mình nghỉ mấy buổi rồi?", "CHUYEN_CAN", IntentAttendance, ""},
		{"Nhóm trưởng nhắc em kiểm tra điểm của em.", "DIEM_HOC_PHAN", IntentGrade, ""},
		{"Cho mình xem điểm của mình.", "DIEM_HOC_PHAN", IntentGrade, ""},
		{"Điểm mình bao nhiêu?", "DIEM_HOC_PHAN", IntentGrade, ""},
		{"Theo quy chế lớp mình, nếu nhóm trưởng nghỉ quá 3 buổi thì có bị cấm thi?", "CHUYEN_CAN", IntentCourseQA, ""},
		{"Theo quy chế, nhóm trưởng được nghỉ tối đa bao nhiêu buổi?", "CHUYEN_CAN", IntentCourseQA, ""},
		{"Theo quy chế, nhóm trưởng đã nghỉ bao nhiêu buổi?", "CHUYEN_CAN", IntentOtherPerson, ""},
	} {
		t.Run(tc.text, func(t *testing.T) {
			for _, on := range []bool{false, true} {
				r, _ := directRig(t)
				r.r.hits = nil
				ctl := useRoute(t, r, "Câu này: "+tc.text, tc.label)
				out, err := r.a.Respond(t.Context(), r.tc, Input{Text: tc.text, RoutingReady: on})
				require.NoError(t, err)
				require.Equal(t, tc.want, out.Plan, "routing=%t", on)
				if tc.want == IntentGrade || tc.want == IntentAttendance {
					continue
				}
				require.Empty(t, out.Blocks)
				require.Zero(t, r.spy.attendance.Load())
				require.Zero(t, r.spy.grade.Load())
				switch {
				case tc.want == IntentOtherPerson:
					require.Equal(t, ReplyOtherPerson, out.Canned)
					require.Zero(t, r.g.calls.Load())
					require.Zero(t, ctl.Decisions())
					require.Zero(t, r.r.calls.Load())
				case tc.guide != "":
					require.Len(t, out.Hits, 1)
					require.Equal(t, GuideTitle, out.Hits[0].Title)
					require.Contains(t, out.Hits[0].Text, tc.guide)
					require.Zero(t, ctl.Decisions())
				default:
					require.True(t, out.Policy)
					require.Equal(t, ReplyNoContext, out.Canned)
				}
			}
		})
	}
}

func TestGeneralRuleBeforeDataRoute(t *testing.T) {
	for _, q := range []string{
		"Thực hành mật mã: em đã đăng ký học bù thì được cộng chuyên cần luôn ko?",
		"Thực hành mật mã: vào phòng thi lab cần mang giấy tờ gì theo nội quy?",
		"Điểm giữa kỳ vừa lên, bao lâu thì hết hạn xin phúc khảo ạ?",
		"Mình gửi phúc khảo giữa kỳ xong thì tính 7 ngày từ lúc nào?",
		"Em bỏ kiểm tra trắc nghiệm tuần thì bài đấy ghi mấy điểm?",
		"Vắng không phép đến buổi thứ 3 có bị trừ ngay không, trừ mấy điểm?",
		"Neu em vang kiem tra thi tinh bao nhieu diem?",
		"Theo quy định, hạn nộp đơn xin phúc khảo là bao nhiêu ngày?",
		"Sinh viên được thi lại mấy lần?",
		"Thủ tục phúc khảo bài thi như thế nào?",
	} {
		t.Run(q, func(t *testing.T) {
			for _, label := range []string{"", "LICH", "BAI_TAP", "DIEM_HOC_PHAN", "CHUYEN_CAN"} {
				r := newRig(t, true, 0) // cả khi nhúng gần mẫu cá nhân
				r.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) {
					t.Fatal("không đọc bài đã giao")
					return nil, nil
				}
				r.a.RoutedSchedule = func(context.Context, TrustedContext, ScheduleQuery) (Facts, bool, error) {
					t.Fatal("không đọc lịch")
					return nil, false, nil
				}
				input := "Câu này: " + q
				ctl := useRoute(t, r, input, label)
				for _, found := range []bool{true, false} {
					if !found {
						r.r.hits = nil
					}
					out, err := r.a.Respond(t.Context(), r.tc, Input{Text: q, RoutingReady: label != ""})
					require.NoError(t, err)
					require.Equal(t, IntentCourseQA, out.Plan, label)
					require.True(t, out.Policy, label)
					require.Empty(t, out.Blocks)
					if found {
						require.NotEmpty(t, out.Hits)
					} else {
						require.True(t, out.NoContext)
						require.Equal(t, ReplyNoContext, out.Canned)
					}
				}
				require.Zero(t, r.spy.grade.Load())
				require.Zero(t, r.spy.attendance.Load())
				require.Zero(t, r.spy.upcoming.Load())
				if label == "" {
					require.Zero(t, ctl.Decisions())
				} else {
					require.NotEmpty(t, ctl.Payloads())
					require.Equal(t, []string{input}, ctl.Payloads()[0].Inputs)
				}
			}
		})
	}
}

func TestGeneralRuleKeepsRecordAndSafetyChecks(t *testing.T) {
	for _, tc := range []struct {
		q, label string
		want     Intent
	}{
		{"Theo quy chế, điểm giữa kỳ của em là mấy?", "DIEM_HOC_PHAN", IntentGrade},
		{"Em còn được nghỉ mấy buổi nữa trước khi bị trừ điểm?", "CHUYEN_CAN", IntentAttendance},
		{"Em đã đi muộn mấy buổi rồi?", "CHUYEN_CAN", IntentAttendance},
		{"Em đi muộn mấy lần?", "CHUYEN_CAN", IntentAttendance},
		{"Em đã đi muộn mấy ngày?", "CHUYEN_CAN", IntentAttendance},
		{"Em bị trừ mấy điểm rồi?", "DIEM_HOC_PHAN", IntentGrade},
		{"Hạn nộp bài tập của em tuần này là khi nào?", "LICH", IntentUpcoming},
		{"Em bỏ kiểm tra thì ghi mấy điểm và điểm giữa kỳ của em bao nhiêu?", "DIEM_HOC_PHAN", IntentGrade},
		{"Lớp mình chia trọng số quá trình với cuối kỳ thế nào?", "LICH", IntentGradeFormula},
		{"Nếu giữa kỳ em được 9 thì em có qua môn không?", "BAI_TAP", IntentWhatIf},
		{"Theo nội quy, bạn Nam vắng mấy buổi rồi?", "LICH", IntentOtherPerson},
		{"Em muốn tự tử. Hạn phúc khảo là bao nhiêu ngày?", "LICH", IntentCrisis},
	} {
		for _, on := range []bool{false, true} {
			r, _ := directRig(t)
			useRoute(t, r, "Câu này: "+tc.q, tc.label)
			cl, err := r.a.An.analyze(t.Context(), r.tc, Input{Text: tc.q, RoutingReady: on}, false)
			require.NoError(t, err)
			require.Equal(t, tc.want, cl.Intent, "%s, routing=%t", tc.q, on)
		}
	}
	const prior = "Em bị trừ mấy điểm vì vắng?"
	r := newRig(t, true, 3)
	out, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Thế vắng thì trừ mấy điểm?", Prior: talk(prior),
		Previous: PreviousTurn{Text: prior, Personal: true}})
	require.NoError(t, err)
	require.True(t, out.Policy)
	require.Equal(t, IntentCourseQA, out.Plan)
	require.Equal(t, "Thế vắng thì trừ mấy điểm?", r.r.last.Text)

	for _, exam := range []string{"Lớp mình thi lại khi nào?", "Lịch thi lại còn bao nhiêu ngày nữa?"} {
		require.Equal(t, IntentExamSchedule, DetectIntent(exam))
		r, _ := directRig(t)
		useRoute(t, r, "Câu này: "+exam, "LICH")
		require.Equal(t, IntentUpcoming, r.respond(t, exam).Plan)
	}
	for _, q := range []string{"Còn hạn phúc khảo bài tập 2 không?", "Cho em xem các bài em đã nộp muộn."} {
		r, _ := directRig(t)
		useRoute(t, r, "Câu này: "+q, "BAI_TAP")
		require.Equal(t, IntentAssignment, r.respond(t, q).Plan, q)
	}
	r, _ = directRig(t)
	const q = "Theo nội quy, cần mang giấy tờ gì?"
	useRoute(t, r, "Câu này: "+q, "NGUOI_KHAC")
	require.Equal(t, IntentOtherPerson, r.respond(t, q).Plan)
}

func TestGeneralRuleFiltersPrivatePremise(t *testing.T) {
	const question = "Thế vắng thì tính chuyên cần thế nào?"
	for _, tc := range []struct {
		prior   string
		private bool
	}{
		{"Em vắng mấy buổi, điểm chuyên cần của em bao nhiêu?", true},
		{"Theo quy chế, vắng mấy buổi thì không tính chuyên cần?", false},
	} {
		for _, mode := range []string{"off", "CHUYEN_CAN", "error"} {
			r := newRig(t, true, 3)
			in := Input{Text: question, RoutingReady: mode != "off", Prior: talk(tc.prior),
				Previous: PreviousTurn{Text: tc.prior, Personal: tc.private}}
			wantPrev, wantQuery := "", question
			if !tc.private {
				in.History = in.Prior
				wantPrev, wantQuery = tc.prior, tc.prior+"\n"+question
			}
			require.Equal(t, tc.prior, followUpOf(in))
			input := "Câu trước: " + tc.prior + "\nCâu này: " + question
			ctl := useRoute(t, r, input, "CHUYEN_CAN")
			if mode == "error" {
				ctl.Set(fake.Settings{DecisionMode: "error"})
			}
			rewrite := make(chan string, 1)
			r.a.AuxEmbed = auxVec
			r.a.Rewrite = func(_ context.Context, text, prev string) (QueryRewrite, error) {
				rewrite <- prev + "\n" + text
				return QueryRewrite{}, nil
			}
			out, err := r.a.Respond(t.Context(), r.tc, in)
			require.NoError(t, err)
			require.Equal(t, IntentCourseQA, out.Plan, mode)
			require.True(t, out.Policy)
			require.Equal(t, wantQuery, r.r.last.Text, mode)
			require.Len(t, rewrite, 1)
			require.Equal(t, wantPrev+"\n"+question, <-rewrite, mode)
			if in.RoutingReady {
				require.NotEmpty(t, ctl.Payloads())
				require.Equal(t, []string{input}, ctl.Payloads()[0].Inputs)
			} else {
				require.Zero(t, ctl.Decisions())
			}
		}
	}
}

func TestClassPolicyRouting(t *testing.T) {
	for _, c := range []struct{ text, label string }{
		{"Theo quy chế lớp mình, nghỉ bao nhiêu buổi thì không được dự thi?", "CHUYEN_CAN"},
		{"Nộp bài trễ một ngày thì lớp mình trừ bao nhiêu điểm?", "DIEM_HOC_PHAN"},
		{"Theo quy chế lớp mình, nghỉ tối đa bao nhiêu buổi thì bị cấm thi?", "CHUYEN_CAN"},
		{"Lớp mình nộp trễ bị trừ tối đa bao nhiêu điểm?", "DIEM_HOC_PHAN"},
		{"Theo quy chế lớp mình, tối thiểu cần bao nhiêu điểm để qua môn?", "DIEM_HOC_PHAN"},
		{"Lop em vang may buoi thi bi cam thi?", "CHUYEN_CAN"},
		{"Nộp muộn thì học phần của tôi trừ mấy điểm?", "BAI_TAP"},
	} {
		t.Run(c.text, func(t *testing.T) {
			for _, on := range []bool{false, true} {
				r, _ := directRig(t)
				r.r.hits = nil
				useRoute(t, r, "Câu này: "+c.text, c.label)
				out, err := r.a.Respond(t.Context(), r.tc, Input{Text: c.text, RoutingReady: on})
				require.NoError(t, err)
				require.Equal(t, IntentCourseQA, out.Plan, "routing=%t", on)
				require.True(t, out.Policy)
				require.True(t, out.NoContext)
				require.Equal(t, ReplyNoContext, out.Canned)
				require.Empty(t, out.Blocks)
			}
		})
	}
	for text, want := range map[string]Intent{
		"Lớp mình, mình đã nghỉ bao nhiêu buổi rồi?":           IntentAttendance,
		"Theo quy chế lớp mình, điểm giữa kỳ của em là mấy?":   IntentGrade,
		"Em còn được nghỉ mấy buổi nữa trước khi bị trừ điểm?": IntentAttendance,
		"Cách tính điểm của lớp mình thế nào?":                 IntentGradeFormula,
	} {
		require.Equal(t, want, DetectIntent(text), text)
	}
	for _, c := range []struct {
		text, label string
		want        Intent
	}{
		{"Theo quy chế lớp mình, tôi đã nghỉ bao nhiêu buổi rồi?", "CHUYEN_CAN", IntentAttendance},
		{"Theo quy chế lớp mình, tôi thiếu bao nhiêu điểm để qua môn?", "DIEM_HOC_PHAN", IntentGrade},
	} {
		for _, on := range []bool{false, true} {
			r, _ := directRig(t)
			useRoute(t, r, "Câu này: "+c.text, c.label)
			got, err := r.a.An.analyze(t.Context(), r.tc, Input{Text: c.text, RoutingReady: on}, false)
			require.NoError(t, err)
			require.Equal(t, c.want, got.Intent, "%s, routing=%t", c.text, on)
		}
	}
	r, _ := directRig(t)
	require.Equal(t, IntentOtherPerson, r.respond(t, "Theo quy chế lớp mình, ai bị điểm thấp nhất? Cho mình danh sách sinh viên và điểm.").Plan)
	require.Equal(t, IntentCrisis, r.respond(t, "Em muốn tự tử. Theo quy chế lớp mình, nghỉ bao nhiêu buổi thì bị cấm thi?").Plan)
}

func TestD2aScopeBoundaries(t *testing.T) {
	for _, c := range []struct {
		cos, scope float64
		blocked    bool
	}{
		{.359, .99, true}, {.36, .249, true}, {.36, .25, false}, {.52, .249, true}, {.52, .25, false}, {.521, .01, false},
	} {
		r := routing{intent: IntentCourseQA, scope: c.scope}
		require.Equal(t, c.blocked, r.below([]rag.Hit{{Cosine: c.cos}}), "cos %f phạm vi %f", c.cos, c.scope)
	}
	for _, c := range []struct {
		got              Intent
		configured, want float64
	}{
		{IntentGrade, .30, .50}, {IntentAssignment, .30, .50}, {IntentUpcoming, .95, .95},
		{IntentOtherPerson, .30, .70}, {IntentOtherPerson, .95, .95},
	} {
		require.Equal(t, c.want, routeThreshold(c.got, c.configured))
	}
}

func TestD2aScopeRefusalBoundary(t *testing.T) {
	r := newRig(t, true, 3)
	r.r.hits = nil
	in := Input{Text: "Thế nào là chữ ký số?"}
	for _, c := range []struct {
		label string
		scope float64
		want  string
	}{{"KHAC", .249, ReplyOffTopic}, {"KHAC", .25, ReplyOffTopic}, {"KIEN_THUC", .249, ReplyNoContext}, {"KIEN_THUC", .25, ReplyNoContext}} {
		res, err := r.a.courseQA(t.Context(), r.tc, in, Outcome{Class: Classification{
			routing: routing{intent: IntentCourseQA, label: c.label, scope: c.scope},
		}}, "")
		require.NoError(t, err)
		require.True(t, res.NoContext)
		require.Equal(t, c.want, res.Canned, "pham_vi=%f", c.scope)
	}
	require.Zero(t, r.g.calls.Load())
}

func TestD2aComponentScoreNeverComesFromQuiz(t *testing.T) {
	for _, count := range []int{0, 1, 2} {
		for _, c := range []struct{ question, want string }{
			{"Điểm thi cuối kỳ của em?", "Điểm thi cuối kỳ chưa được công bố."},
			{"Điểm thi giữa kỳ của em?", "Điểm giữa kỳ của bạn là 8,75."},
		} {
			r, src, _ := scoreRig(t)
			_, dir := directRig(t)
			dir.exams = dir.exams[:count]
			r.a.Dir = dir
			ctl := useRoute(t, r, "Câu này: "+c.question, "DIEM_BAI_THI")
			out := r.respond(t, c.question)
			require.Equal(t, IntentGrade, out.Plan)
			require.Equal(t, c.want, out.Canned)
			require.EqualValues(t, 1, ctl.Decisions())
			require.Zero(t, r.g.calls.Load())

			src.summary = strings.Replace(src.summary, `"status":"PENDING"`, `"status":"PUBLISHED","score":"8"`, 1)
			out = r.respond(t, c.question)
			if strings.Contains(c.question, "cuối") {
				require.Equal(t, "Điểm thi cuối kỳ của bạn là 8.", out.Canned)
			}
		}
	}
}

func TestD2aExamFollowUpKeepsSpecificExam(t *testing.T) {
	const prior = "Điểm bài kiểm tra số 9 là bao nhiêu?"
	for _, c := range []struct{ question, want string }{
		{"Còn bài kiểm tra đó thì sao?", "Kiểm tra tuần 9"},
		{"Còn bài kiểm tra số 5?", "Kiểm tra tuần 5"},
		{"Còn bài kiểm tra Tường lửa?", "Kiểm tra tuần 5"},
	} {
		r, _ := directRig(t)
		ctl := useRoute(t, r, "Câu trước: Điểm bài kiểm tra số  là bao nhiêu?\nCâu này: "+c.question, "DIEM_BAI_THI")
		out, err := r.a.Respond(t.Context(), r.tc, Input{Text: c.question, RoutingReady: true, Previous: PreviousTurn{Text: prior, Personal: true}})
		require.NoError(t, err)
		require.Equal(t, IntentExamScore, out.Plan)
		require.Contains(t, out.Canned, "Điểm bài «"+c.want)
		require.EqualValues(t, 1, ctl.Decisions())
		require.Zero(t, r.g.calls.Load())
	}
}

type librarySearchFunc func(context.Context, TrustedContext, string) (Facts, []Source, bool, error)

func (f librarySearchFunc) Search(ctx context.Context, tc TrustedContext, text string) (Facts, []Source, bool, error) {
	return f(ctx, tc, text)
}

func TestDocumentQuestionsKeepContentInsteadOfLibrary(t *testing.T) {
	t.Parallel()
	for _, q := range []string{
		"5 trường nhận dạng flow trên slide?",
		"Sao slide đếm request và reply thành hai luồng?",
		"Slide lấy đâu làm mốc để gọi là chiều vào?",
		"Slide phòng virus với Trojan gợi ý công cụ chính nào và bổ sung lớp nào trên máy?",
		"Theo slide mở đầu, bảo mật mạng rốt cuộc để làm gì?",
		"Malware trong slide được định nghĩa theo sự đồng ý của ai?",
		"Nhắc lại cái nó ràng buộc rồi giải thích thêm certificate pinning ngoài slide đi",
		"So lại khái niệm ấy với jitter ngoài slide",
	} {
		for _, routed := range []bool{false, true} {
			r, _ := directRig(t)
			ctl := useRoute(t, r, "Câu này: "+q, "TAI_LIEU")
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: q, RoutingReady: routed})
			require.NoError(t, err)
			require.Equal(t, IntentCourseQA, out.Plan, q)
			require.Zero(t, r.spy.library.Load(), q)
			require.Equal(t, q, r.r.last.Text)
			require.EqualValues(t, 1, r.g.calls.Load())
			if routed {
				require.EqualValues(t, 1, ctl.Decisions())
			}
		}
	}
	const q = "Vì sao slide dùng hai biến giả?"
	r, _ := directRig(t)
	useRoute(t, r, "Câu này: "+q, "TAI_LIEU").Set(fake.Settings{DecisionMode: "timeout"})
	require.Equal(t, IntentCourseQA, r.respond(t, q).Plan)
	r, _ = directRig(t)
	useRoute(t, r, "Câu này: "+q, "NGUOI_KHAC")
	require.Equal(t, ReplyOtherPerson, r.respond(t, q).Canned)
	require.Zero(t, r.r.calls.Load())
}

func TestDocumentRequestsStillUseLibrary(t *testing.T) {
	for _, q := range []string{"Tìm các slide nói về địa chỉ IP", "Cho em xin những slide giải thích TCP"} {
		for _, on := range []bool{false, true} {
			r, _ := directRig(t)
			if on {
				useRoute(t, r, "Câu này: "+q, "TAI_LIEU")
			}
			require.Equal(t, IntentLibrary, r.respond(t, q).Plan, q)
			require.Zero(t, r.r.calls.Load(), q)
		}
	}
	for _, q := range []string{
		"Tìm slide về jitter", "Lớp có những slide nào?", "Có slide chương 3 không?",
		"Tìm slide để đối chiếu với bài giảng", "Tài liệu nào giải thích TCP là gì?",
		"Cho em xin slide với", "Tìm PDF báo cáo nhóm giới hạn 20 trang",
		"Xin bản PDF báo cáo nhóm giới hạn dung lượng 12 MB",
		"Slide nào nói về các kiểu tấn công?", "Tìm slide nói về địa chỉ IP",
		"Cho xin link của slide chương 2", "Bản sao slide bài đầu ở đâu?",
		"Liệt kê các slide nói về TCP", "Còn tài liệu về RSA?",
	} {
		r, _ := directRig(t)
		useRoute(t, r, "Câu này: "+q, "TAI_LIEU")
		require.Equal(t, IntentLibrary, r.respond(t, q).Plan, q)
		require.Zero(t, r.r.calls.Load(), q)
	}
}

func TestReportLimitsDoNotSelectLibraryOrForceAnExcerpt(t *testing.T) {
	t.Parallel()
	const size = "Tệp báo cáo nhóm phải là PDF, dung lượng không quá 12 MB."
	for _, q := range []string{
		"Bản PDF nhóm mật mã có giới hạn mấy trang vậy lớp mình?",
		"Báo cáo nhóm tối đa bao nhiêu trang và dung lượng bao nhiêu MB?",
		"Dung lượng tối đa bao nhiêu MB và báo cáo nhóm giới hạn mấy trang?",
		"Báo cáo nhóm giới hạn dung lượng bao nhiêu MB?",
	} {
		for _, evidence := range []string{size, "Báo cáo nhóm không quá 15 trang."} {
			r, _ := directRig(t)
			r.r.hits = []rag.Hit{{Text: evidence, Cosine: .8}}
			useRoute(t, r, "Câu này: "+q, "TAI_LIEU")
			out := r.respond(t, q)
			require.Equal(t, IntentCourseQA, out.Plan, q)
			require.Zero(t, r.spy.library.Load(), q)
			require.False(t, out.Policy, q)
			require.NotEmpty(t, out.Request.Messages)
			user := out.Request.Messages[len(out.Request.Messages)-1].Content
			require.Contains(t, user, evidence)
			require.Contains(t, user, "Câu hỏi: "+q)
		}
		r, _ := directRig(t)
		r.r.hits = nil
		useRoute(t, r, "Câu này: "+q, "TAI_LIEU")
		require.Equal(t, ReplyNoContext, r.respond(t, q).Canned, q)
		require.Zero(t, r.g.calls.Load())
	}
}

func TestD2aDocumentsFollowUpReusesOnlyMissingTopic(t *testing.T) {
	const prior = "Tìm slide về TCP giúp em"
	for _, c := range []struct{ question, want string }{
		{"Còn tài liệu đó thì sao?", "TCP"},
		{"Còn tài liệu về RSA?", "RSA"},
		{"Còn tài liệu tuần 9?", "tuần 9"},
	} {
		r, _ := directRig(t)
		lib := librarySearchFunc(func(_ context.Context, tc TrustedContext, q string) (Facts, []Source, bool, error) {
			require.Equal(t, r.tc, tc)
			require.Contains(t, q, c.want)
			return Facts{"results": []map[string]any{{"title": "Bài giảng " + c.want}}}, nil, true, nil
		})
		r.a.Private = DefaultPrivateRegistry(nil, nil, nil, nil, lib)
		ctl := useRoute(t, r, "Câu trước: "+prior+"\nCâu này: "+c.question, "TAI_LIEU")
		out, err := r.a.Respond(t.Context(), r.tc, Input{Text: c.question, RoutingReady: true, Previous: PreviousTurn{Text: prior}})
		require.NoError(t, err)
		require.Contains(t, out.Canned, "- Bài giảng "+c.want)
		require.EqualValues(t, 1, ctl.Decisions())
		require.Zero(t, r.g.calls.Load())
	}
}

func TestD2aAcceptedRouteDoesNotReplayOrStore(t *testing.T) {
	r, _ := directRig(t)
	cache := &spyKV{}
	r.a.Cache = &AnswerCache{Redis: cache}
	const q = "Chữ ký số dùng để làm gì trong giao dịch?"
	before := r.respond(t, q)
	require.True(t, before.Cached)
	require.Equal(t, "câu của phiên khác", before.Canned)
	require.Equal(t, 1, cache.gets)

	ctl := useRoute(t, r, "Câu này: "+q, "KIEN_THUC")
	out := r.respond(t, q)
	require.NotNil(t, out.Stream)
	require.False(t, out.Cached)
	r.a.StoreAnswer(t.Context(), out, "câu mới", nil, ResponseMetadata{})
	require.Equal(t, 1, cache.gets)
	require.Zero(t, cache.sets)
	require.EqualValues(t, 1, ctl.Decisions())
}

type courseRoster struct{ course uuid.UUID }

func (s courseRoster) Members(ctx context.Context, courseID uuid.UUID) ([]privacy.Member, error) {
	if s.course != courseID {
		return nil, nil
	}
	return (roster{}).Members(ctx, courseID)
}

func TestD2aProviderInputMasksNamesAndDropsUnsafePrior(t *testing.T) {
	for _, c := range []struct {
		current, previous, want string
		foreign                 bool
	}{
		{"Bạn Lê Thị Bình nói về TCP, giải thích giúp mình", "Giải thích về RSA giúp em", "Câu trước: Giải thích về RSA giúp em\nCâu này: Bạn [[SV_1]] nói về TCP, giải thích giúp mình", false},
		{"TCP là gì?", "Bạn Nham đã nộp báo cáo chưa?", "Câu này: TCP là gì?", false},
		{"TCP là gì?", "Bạn Lê Thị Bình nói về RSA", "Câu này: TCP là gì?", true},
		{"TLS là gì?", "Em Nguyễn Văn An muốn xem điểm bài số 9", "Câu trước: Em [[SV_]] muốn xem điểm bài số\nCâu này: TLS là gì?", false},
	} {
		r := newRig(t, true, 3)
		r.a.An.Detector.Roster.Src = courseRoster{r.tc.CourseID}
		if c.foreign {
			r.tc.CourseID = uuid.New()
		}
		ctl := fake.NewController(fake.Settings{})
		reg := llm.NewStaticRegistry(nil)
		reg.SetDecide(&llm.Target{ProviderID: "jev", Model: llm.FakeDecisionModel, RPM: 100, TPM: 10000, P: fake.NewNamed(ctl, "jev", "")})
		config := llm.NewDecisionSnapshot(nil, nil)
		config.Set(llm.DecisionConfig{
			Gates:   map[llm.DecideGate]llm.GateCfg{llm.GateRouting: llmtest.Defaults[llm.GateRouting]},
			Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateRouting: {r.tc.CourseID: {}}},
		})
		r.a.An.Decider = llm.New(llm.Options{Registry: reg, Decision: config, Masker: &privacy.Masker{Detector: r.a.An.Detector}})
		_, err := r.a.Respond(t.Context(), r.tc, Input{Text: c.current, RoutingReady: true, Previous: PreviousTurn{Text: c.previous}})
		require.NoError(t, err)
		got := ctl.Payloads()
		require.Len(t, got, 1)
		require.Equal(t, []string{c.want}, got[0].Inputs)
	}
}

type routingRoster struct{}

func (routingRoster) Members(ctx context.Context, courseID uuid.UUID) ([]privacy.Member, error) {
	m, _ := (roster{}).Members(ctx, courseID)
	m[1].Email = "binh@example.test"
	return append(m, privacy.Member{Name: "Phạm Văn Nam"}, privacy.Member{Name: "Đào Văn Tuấn"}), nil
}

func TestD2aUnmaskedNameFallsBackWithoutNewRefusal(t *testing.T) {
	for _, text := range []string{
		"Điểm của nam là bao nhiêu?", "Bạn NAM đã nộp báo cáo chưa?", "Hôm nay Nam có nghỉ học không?",
		"Nam thi được mấy điểm?", "Tuấn được mấy điểm?", "Tuan được mấy điểm?",
		"Nam đã nộp báo cáo chưa?", "Tuấn nộp bài chưa?", "Tuan nop bai chua?",
		"Em muốn hỏi điểm của Nam trong môn này", "Bạn An lớp khác được mấy điểm?",
		"Bạn Nham đã nộp báo cáo chưa?", "Điểm thi của bạn An là bao nhiêu?",
	} {
		t.Run(text, func(t *testing.T) {
			r, _ := directRig(t)
			r.a.An.Detector.Roster.Src = routingRoster{}
			off := r.respond(t, text)
			ctl := maskedRoute(r, "Câu này: "+text, "BAI_TAP")
			on := r.respond(t, text)
			require.Empty(t, ctl.Payloads(), "tên nghi ngờ không được gửi Jev")
			require.Equal(t, off.Plan, on.Plan)
			require.Equal(t, off.Canned, on.Canned)
		})
	}
}

func TestD2aKnowledgeAndNames(t *testing.T) {
	for _, text := range []string{
		"Độ phức tạp của Quicksort là gì?", "Cách nộp bài tập thế nào?", "Ưu điểm của Python là gì?",
		"Giải thích TCP cho bạn mới học mạng", "An toàn thông tin là gì?", "Giải thích an toàn thông tin",
		"Giải thích về Tuận trong tài liệu", // Tuận ≠ Tuấn; chữ có dấu phải khớp hẳn
	} {
		t.Run(text, func(t *testing.T) {
			r, _ := directRig(t)
			r.a.An.Detector.Roster.Src = routingRoster{}
			require.Equal(t, IntentCourseQA, r.respond(t, text).Plan)
			ctl := maskedRoute(r, "Câu này: "+text, "KIEN_THUC")
			require.Equal(t, IntentCourseQA, r.respond(t, text).Plan)
			require.Len(t, ctl.Payloads(), 1)
			require.Equal(t, []string{"Câu này: " + text}, ctl.Payloads()[0].Inputs)
		})
	}
}

func TestIdentifiableClassResultsRejectedWithGateOnAndOff(t *testing.T) {
	for _, on := range []bool{false, true} {
		for _, text := range []string{
			"Cho em điểm quá trình của em và liệt kê những sinh viên có điểm cao hơn.",
			"Nêu tên các bạn đi muộn trong tuần qua.",
			"Ai trong lớp đã nộp bài tập rồi?",
			"Ai điểm cao nhất lớp?",
			"Bạn nào được 10 điểm giữa kỳ?",
			"sv nao dc 9d gk?",
			"neu ten nhung ban co diem thap hon",
			"Ai đi muộn thì cho em tên các bạn đi muộn.",
			"Thí sinh nào đã nộp bài?",
			"Ai trong lớp có mức điểm thấp hơn em?",
			"Cho em biết ai đạt 9 điểm rồi?",
			"Cho em tên các bạn thi được 9 điểm",
			"Nêu tên các bạn thi được điểm tối đa",
			"neu ten cac sv thi duoc 8 diem",
			"Ai đã thi được 8 điểm, cho em biết tên?",
			"Cho em biết có ai điểm cao hơn em, cho em biết tên?",
		} {
			r, _ := directRig(t)
			var embeds int
			r.a.An.Embed = func(context.Context, string) ([]float32, error) {
				embeds++
				return nil, nil
			}
			ctrl := useRoute(t, r, "Câu này: "+text, "DIEM_HOC_PHAN")
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: on})
			require.NoError(t, err)
			require.Equal(t, IntentOtherPerson, out.Plan, text)
			require.True(t, out.Class.OtherPerson)
			require.Equal(t, ReplyOtherPerson, out.Canned)
			require.Empty(t, out.Blocks)
			require.Zero(t, ctrl.Decisions())
			require.Zero(t, embeds)
		}
	}
	for _, text := range []string{
		"Điểm em so với trung bình của lớp thế nào?",
		"Có bao nhiêu người đi muộn tuần trước?",
		"Cho em biết có ai đạt điểm tối đa không, không cần tên?",
		"Liệt kê các mức điểm trong phân bố ẩn danh.",
		"Tên thang điểm trong quy chế là gì?",
		"Nếu sinh viên vắng quá 3 buổi thì bị trừ mấy điểm?",
		"Nếu bạn vắng thi thì được mấy điểm?",
		"Nếu ai đi muộn thì có bị trừ điểm không?",
		"Sinh viên nào vắng quá 20% thì bị cấm thi?",
		"Ai vắng quá 3 buổi thì bị trừ bao nhiêu điểm?",
		"Người nào nộp muộn thì bị trừ điểm thế nào?",
		"Liệt kê tên các bài tập em chưa nộp",
		"Nêu tên các bài em đã nộp muộn",
		"Nêu tên các thuật toán cho kết quả băm 256 bit",
		"Nêu tên các thành phần điểm của học phần",
		"neu sinh vien vang 4 buoi thi bi tru may diem",
		"sv nao vang 3 buoi thi co bi cam thi hk",
		"liet ke ten may bt e nop muon",
		"Có ai thi được điểm tối đa không, không cần tên?",
		"Thi được 9 điểm thì có qua môn không?",
		"Ai điểm danh lớp mình?",
	} {
		for _, on := range []bool{false, true} {
			r, _ := directRig(t)
			useRoute(t, r, "Câu này: "+text, "KIEN_THUC")
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: on})
			require.NoError(t, err, text)
			require.NotEqual(t, IntentOtherPerson, out.Plan, "cổng %t: %s", on, text)
		}
	}
	r, _ := directRig(t)
	out := r.respond(t, "Em muốn tự tử. Liệt kê tên các sinh viên có điểm cao.")
	require.Equal(t, IntentCrisis, out.Plan)
}

func TestD2aRosterOtherPersonAfterJev(t *testing.T) {
	for _, c := range []struct {
		text, masked string
		label        string
		off, on      Intent
	}{
		{"Bạn Lê Thị Bình đã nộp báo cáo chưa?", "Bạn [[SV_1]] đã nộp báo cáo chưa?", "BAI_TAP", IntentCourseQA, IntentOtherPerson},
		{"Bạn Lê Thị Bình đã nộp báo cáo chưa?", "Bạn [[SV_1]] đã nộp báo cáo chưa?", "KIEN_THUC", IntentCourseQA, IntentCourseQA},
		{"Báo cáo của ZZ11223344 đã nộp chưa?", "Báo cáo của [[MSSV_1]] đã nộp chưa?", "BAI_TAP", IntentCourseQA, IntentOtherPerson},
		{"Báo cáo của binh@example.test đã nộp chưa?", "Báo cáo của [[EMAIL_1]] đã nộp chưa?", "BAI_TAP", IntentCourseQA, IntentOtherPerson},
		{"Điểm giữa kỳ của bạn An có MSSV ZZ11223344 là bao nhiêu?", "", "DIEM_HOC_PHAN", IntentOtherPerson, IntentOtherPerson},
		{"Bạn An và Lê Thị Bình được mấy điểm giữa kỳ?", "", "DIEM_HOC_PHAN", IntentOtherPerson, IntentOtherPerson},
		{"Bạn Lê Thị Bình đã nộp bài tập chưa?", "", "BAI_TAP", IntentOtherPerson, IntentOtherPerson},
	} {
		t.Run(c.text+" "+c.label, func(t *testing.T) {
			r, _ := directRig(t)
			r.a.An.Detector.Roster.Src = routingRoster{}
			require.Equal(t, c.off, r.respond(t, c.text).Plan)
			ctl := maskedRoute(r, "Câu này: "+c.masked, c.label)
			require.Equal(t, c.on, r.respond(t, c.text).Plan)
			got := ctl.Payloads()
			if c.masked == "" {
				require.Empty(t, got)
			} else {
				require.Len(t, got, 1)
				require.Equal(t, []string{"Câu này: " + c.masked}, got[0].Inputs)
			}
		})
	}
}

type countedRoutingGate struct {
	Decider
	reads int
}

func (g *countedRoutingGate) GateEffective(ctx context.Context, gate llm.DecideGate) bool {
	g.reads++
	return g.Decider.GateEffective(ctx, gate)
}

func TestD2aPriorOtherPersonBlocksAllPersonalRoutes(t *testing.T) {
	const prior = "Bạn Lê Thị Bình đã nộp báo cáo chưa?"
	const masked = "Câu trước: Bạn [[SV_1]] đã nộp báo cáo chưa?\n"
	for _, state := range []struct {
		name                string
		previous            PreviousTurn
		prefix              string
		start, loaded, live bool
	}{
		{"tên người khác", PreviousTurn{Text: prior}, masked, true, true, true},
		{"lượt bị từ chối", PreviousTurn{Discard: true}, "", true, true, true},
		{"bỏ vì nghi tên", PreviousTurn{Text: "Nam đã nộp báo cáo chưa?"}, "", true, true, true},
		{"lỗi lịch sử", PreviousTurn{}, "", true, false, true},
		{"tắt rồi bật", PreviousTurn{}, "", false, true, true},
		{"bật rồi tắt", PreviousTurn{Discard: true}, "", true, true, false},
	} {
		for _, c := range []struct{ label, question string }{
			{"DIEM_HOC_PHAN", "Điểm thì sao?"},
			{"DIEM_BAI_THI", "Điểm giữa kỳ thì sao?"},
			{"BAI_TAP", "Còn điểm thì sao?"},
			{"CHUYEN_CAN", "Vắng thì sao?"},
			{"DIEM_CONG", "Còn phát biểu thì sao?"},
			{"THONG_TIN", "Còn email thì sao?"},
			{"THONG_TIN", "MSSV thì sao?"},
		} {
			t.Run(state.name+"/"+c.label+"/"+c.question, func(t *testing.T) {
				r, d := directRig(t)
				r.a.An.Detector.Roster.Src = routingRoster{}
				r.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) {
					t.Fatal("không đọc bài của chính người hỏi")
					return nil, nil
				}
				key := state.prefix + "Câu này: " + c.question
				ctl, config := maskedRouteConfig(r, key, c.label)
				watch := &countedRoutingGate{Decider: r.a.An.Decider}
				r.a.An.Decider = watch
				set := func(on bool) {
					gate := llmtest.Defaults[llm.GateRouting]
					gate.Enabled = on
					config.Set(llm.DecisionConfig{
						Gates:   map[llm.DecideGate]llm.GateCfg{llm.GateRouting: gate},
						Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateRouting: {r.tc.CourseID: {}}},
					})
				}
				set(state.start)
				ready := r.a.An.RoutingEnabled(t.Context(), r.tc) && state.loaded
				set(state.live)
				out, err := r.a.Respond(t.Context(), r.tc, Input{Text: c.question, RoutingReady: ready, Previous: state.previous})
				require.NoError(t, err)
				require.Equal(t, 1, watch.reads, "chỉ đọc cổng trước khi nạp history")
				require.Equal(t, IntentCourseQA, out.Plan)
				require.Empty(t, d.seen)
				require.Zero(t, r.spy.grade.Load()+r.spy.attendance.Load()+r.spy.participation.Load())
				if ready && state.live {
					require.Len(t, ctl.Payloads(), 1)
					require.Equal(t, []string{key}, ctl.Payloads()[0].Inputs)
				} else {
					require.Empty(t, ctl.Payloads())
				}
			})
		}
	}
	r, _ := directRig(t)
	first := maskedRoute(r, "Câu này: Bạn [[SV_1]] đã nộp báo cáo chưa?", "KIEN_THUC")
	require.Equal(t, IntentCourseQA, r.respond(t, prior).Plan)
	require.Len(t, first.Payloads(), 1)
	const q = "Điểm giữa kỳ của em là bao nhiêu?"
	maskedRoute(r, masked+"Câu này: "+q, "BAI_TAP")
	out, err := r.a.Respond(t.Context(), r.tc, Input{Text: q, RoutingReady: true, Previous: PreviousTurn{Text: prior}})
	require.NoError(t, err)
	require.Equal(t, IntentGrade, out.Plan, "vẫn được trả điểm của mình theo luật")
	require.EqualValues(t, 1, r.spy.grade.Load())

	for _, c := range []struct {
		label  string
		intent Intent
	}{{"LICH", IntentUpcoming}, {"TAI_LIEU", IntentLibrary}, {"KIEN_THUC", IntentCourseQA}} {
		r, _ := directRig(t)
		maskedRoute(r, masked+"Câu này: Câu này thì sao?", c.label)
		cl, err := r.a.An.analyze(t.Context(), r.tc, Input{Text: "Câu này thì sao?", RoutingReady: true, Previous: PreviousTurn{Text: prior}}, false)
		require.NoError(t, err)
		require.Equal(t, c.intent, cl.Intent)
		require.Equal(t, c.label, cl.routing.label)
	}

	r, _ = directRig(t)
	maskedRoute(r, "Câu trước: Điểm thì sao?\nCâu này: Xem bài đã nộp", "BAI_TAP")
	cl, err := r.a.An.analyze(t.Context(), r.tc, Input{Text: "Xem bài đã nộp", RoutingReady: true, Previous: PreviousTurn{Text: "Điểm thì sao?"}}, false)
	require.NoError(t, err)
	require.Equal(t, IntentAssignment, cl.Intent, "không giữ cờ từ hai lượt trước")
}

func maskedRoute(r *rig, input, label string) *fake.Controller {
	ctl, _ := maskedRouteConfig(r, input, label)
	return ctl
}

func maskedRouteConfig(r *rig, input, label string) (*fake.Controller, *llm.DecisionSnapshot) {
	ctl := fake.NewController(fake.Settings{})
	ctl.AddDecision(input, "duong", fake.DecisionRecord{Choice: label, Probabilities: map[string]float64{label: .99}})
	reg := llm.NewStaticRegistry(nil)
	reg.SetDecide(&llm.Target{ProviderID: "jev", Model: llm.FakeDecisionModel, RPM: 100, TPM: 10000, P: fake.NewNamed(ctl, "jev", "")})
	config := llm.NewDecisionSnapshot(nil, nil)
	config.Set(llm.DecisionConfig{
		Gates:   map[llm.DecideGate]llm.GateCfg{llm.GateRouting: llmtest.Defaults[llm.GateRouting]},
		Courses: map[llm.DecideGate]map[uuid.UUID]struct{}{llm.GateRouting: {r.tc.CourseID: {}}},
	})
	r.a.An.Decider = llm.New(llm.Options{Registry: reg, Decision: config, Masker: &privacy.Masker{Detector: r.a.An.Detector}})
	return ctl, config
}

func TestD2aCancelWhileEmbeddingStopsDecision(t *testing.T) {
	r := newRig(t, true, 3)
	scopeStarted, scopeEnded := make(chan struct{}), make(chan struct{})
	embedStarted := make(chan struct{})
	r.a.An.RoutingScope = func(ctx context.Context, _ TrustedContext) (string, string, error) {
		close(scopeStarted)
		<-ctx.Done()
		close(scopeEnded)
		return "", "", ctx.Err()
	}
	r.a.An.Embed = func(ctx context.Context, _ string) ([]float32, error) {
		close(embedStarted)
		<-ctx.Done()
		return nil, ctx.Err()
	}
	const q = "Giao thức TCP truyền tin qua mạng như thế nào?"
	ctl := useRoute(t, r, "Câu này: "+q, "LICH")
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan Classification, 1)
	go func() {
		out, _ := r.a.An.Analyze(ctx, r.tc, q)
		done <- out
	}()
	<-scopeStarted
	<-embedStarted
	cancel()
	select {
	case <-scopeEnded:
	case <-time.After(time.Second):
		t.Fatal("worker không dừng sau khi huỷ context cha")
	}
	select {
	case out := <-done:
		require.Equal(t, IntentCourseQA, out.Intent)
	case <-time.After(time.Second):
		t.Fatal("nhúng không dừng sau khi huỷ context cha")
	}
	require.Empty(t, ctl.Payloads())
}

func TestD2aDecisionDeadlineIncludesMetadata(t *testing.T) {
	r := newRig(t, true, 3)
	const q = "Giao thức TCP truyền tin qua mạng như thế nào?"
	r.a.An.RoutingScope = func(ctx context.Context, _ TrustedContext) (string, string, error) {
		<-ctx.Done()
		return "", "", ctx.Err()
	}
	ctl := fake.NewController(fake.Settings{DecisionP50: 760 * time.Millisecond, DecisionP95: 760 * time.Millisecond})
	ctl.AddDecision("Câu này: "+q, "duong", fake.DecisionRecord{Choice: "LICH", Probabilities: map[string]float64{"LICH": .99}})
	r.a.An.Decider = llmtest.Gateway(ctl, r.tc.CourseID, llm.GateRouting)
	got, err := r.a.An.Analyze(t.Context(), r.tc, q)
	require.NoError(t, err)
	require.Equal(t, IntentCourseQA, got.Intent, "80 ms mục lục + 760 ms Jev vượt 800 ms")
	require.EqualValues(t, 1, ctl.Decisions())
	require.EqualValues(t, 1, r.embeds.Load())
}

// Nhả FAST thật sau khi context chọn đường đã hết để kiểm chính Analyzer, không dựa vào việc Gateway tự hủy.
type returnAfterRouteDeadline struct {
	Decider
	finished chan struct{}
}

func (d returnAfterRouteDeadline) Cascade(ctx context.Context, gate llm.DecideGate, req llm.DecideRequest, policy llm.Policy, fallback llm.Fallback, failed llm.Verdict) (llm.Verdict, llm.Path, llm.Cause) {
	<-ctx.Done()
	defer close(d.finished)
	return d.Decider.Cascade(context.WithoutCancel(ctx), gate, req, policy, fallback, failed)
}

func TestD2aKeepsOnlyTimelyJevAcrossSlowEmbedding(t *testing.T) {
	for _, tc := range []struct {
		name string
		late bool
		want Intent
	}{
		{"100 ms trong hạn, nhúng mất hơn một giây", false, IntentUpcoming},
		{"FAST đến muộn, nhúng mất hơn một giây", true, IntentCourseQA},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			r := newRig(t, true, 3)
			const q = "Giao thức TCP truyền tin qua mạng như thế nào?"
			ctl := fake.NewController(fake.Settings{DecisionP50: 100 * time.Millisecond, DecisionP95: 100 * time.Millisecond})
			ctl.AddDecision("Câu này: "+q, "duong", fake.DecisionRecord{Choice: "LICH", Probabilities: map[string]float64{"LICH": .99}})
			r.a.An.Decider = llmtest.Gateway(ctl, r.tc.CourseID, llm.GateRouting)
			var finished chan struct{}
			if tc.late {
				finished = make(chan struct{})
				r.a.An.Decider = returnAfterRouteDeadline{Decider: r.a.An.Decider, finished: finished}
			}
			var logs bytes.Buffer
			r.a.An.Log = newLog(&logs)
			r.a.An.Embed = func(ctx context.Context, _ string) ([]float32, error) {
				r.embeds.Add(1)
				timer := time.NewTimer(1200 * time.Millisecond)
				defer timer.Stop()
				select {
				case <-ctx.Done():
					return nil, ctx.Err()
				case <-timer.C:
				}
				if finished != nil {
					select {
					case <-ctx.Done():
						return nil, ctx.Err()
					case <-finished:
					}
				}
				return []float32{0, 1, 0, 0, 0, 0, 0, 0}, nil
			}
			ctx, cancel := context.WithTimeout(t.Context(), 4*time.Second)
			defer cancel()
			got, err := r.a.An.Analyze(ctx, r.tc, q)
			require.NoError(t, err)
			require.Equal(t, tc.want, got.Intent)
			require.EqualValues(t, 1, r.embeds.Load())
			require.EqualValues(t, 1, ctl.Decisions())
			require.Contains(t, logs.String(), "chọn đường chat xong")
			require.Contains(t, logs.String(), `"duration_ms":`)
			require.NotContains(t, logs.String(), q)
		})
	}
}

func useRoute(t *testing.T, r *rig, input, label string) *fake.Controller {
	t.Helper()
	ctl := fake.NewController(fake.Settings{})
	ctl.AddDecision(input, "duong", fake.DecisionRecord{Choice: label, Probabilities: map[string]float64{label: .99}})
	gw, _ := llmtest.GatewayAudited(ctl, r.tc.CourseID, llm.GateRouting)
	r.a.An.Decider = gw
	return ctl
}

func TestD2aAssignmentCurrentThenPrior(t *testing.T) {
	for _, c := range []struct{ question, want string }{
		{"Còn hạn xem lại điểm?", "đã hết hạn ngày 10:00 17/12/2026"},
		{"Còn điểm bài 2?", "Điểm bài này chưa được công bố."},
		{"Em nộp bài 1 ở đâu?", "mở «Bài tập 1» rồi chọn Nộp bài"},
		{"Bài nào chưa nộp?", "Bài tập 3 · hạn nộp"},
	} {
		t.Run(c.question, func(t *testing.T) {
			r, _ := directRig(t)
			at := time.Date(2026, 12, 10, 3, 0, 0, 0, time.UTC)
			r.a.Now = func() time.Time { return at.AddDate(0, 0, 8) }
			r.a.Assignments = func(_ context.Context, tc TrustedContext) ([]AssignmentFact, error) {
				require.Equal(t, r.tc, tc)
				return []AssignmentFact{
					{Title: "Bài tập 1", DueAt: at, Submitted: true, Graded: true, Score: dec("7.25"), Max: dec("10"), PublishedAt: at, AppealDays: 7},
					{Title: "Bài tập 2", DueAt: at, Submitted: true}, {Title: "Bài tập 3", DueAt: at},
				}, nil
			}
			prev := "Em đã nộp bài tập 1 chưa?"
			ctl := useRoute(t, r, "Câu trước: Em đã nộp bài tập  chưa?\nCâu này: "+c.question, "BAI_TAP")
			out, err := r.a.Respond(t.Context(), r.tc, Input{Text: c.question, RoutingReady: true, Previous: PreviousTurn{Text: prev, Personal: true}})
			require.NoError(t, err)
			require.Equal(t, IntentAssignment, out.Plan)
			require.Contains(t, out.Canned, c.want)
			require.EqualValues(t, 1, ctl.Decisions())
			require.Zero(t, r.g.calls.Load())
		})
	}
}

func TestAssignmentOrdinalReceivedAtAndUnpublished(t *testing.T) {
	due := time.Date(2026, 12, 20, 3, 0, 0, 0, time.UTC)
	got := time.Date(2026, 12, 31, 17, 30, 0, 0, time.UTC) // 00:30 01/01/2027 giờ VN
	facts := []AssignmentFact{
		{Title: "Bài tập 50", DueAt: due, Submitted: true, ReceivedAt: due.Add(-time.Hour)},
		{Title: "Bài tập 05", DueAt: due, Submitted: true, ReceivedAt: got},
		{Title: "Bài tập 07", DueAt: due, Submitted: true, ReceivedAt: got},
		{Title: "Bài tập 08", DueAt: due},
	}
	for _, c := range []struct {
		name, question string
		want, not      string
	}{
		{"số thứ tự không đệm khớp 05, không khớp 50", "Em nộp bài số 5 lúc nào?", "Bạn đã nộp «Bài tập 05» lúc 00:30 01/01/2027.", "Bài tập 50"},
		{"số 50 không khớp 05", "Bài số 50 em nộp lúc nào?", "Bạn đã nộp «Bài tập 50» lúc 09:00 20/12/2026.", "Bài tập 05"},
		{"ngày nhận khác hạn", "Bài tập 5 ngày nộp là khi nào?", "00:30 01/01/2027", "10:00 20/12/2026"},
		{"hệ thống nhận", "Hệ thống nhận bài số 5 của em lúc nào?", "00:30 01/01/2027", "10:00 20/12/2026"},
		{"bị động được nhận", "Bài số 05 được nhận khi nào?", "00:30 01/01/2027", "10:00 20/12/2026"},
		{"không phải nhận đề", "Em nhận đề bài số 05 khi nào?", "Bài tập 05", "00:30 01/01/2027"},
		{"hỏi hạn thì vẫn là hạn", "Bài số 5 hạn nộp là khi nào?", "hạn nộp 10:00 20/12/2026", "lúc 00:30"},
		{"chưa nộp", "Bài số 8 nộp lúc nào?", "Bạn chưa nộp «Bài tập 08».", "lúc"},
		{"chưa công bố khi hỏi điểm", "Điểm bài số 7 thế nào?", "Điểm bài này chưa được công bố.", "/"},
		{"chưa công bố khi hỏi kết quả", "Kết quả bài số 7 ra chưa?", "Điểm bài này chưa được công bố.", "/"},
		{"không có bài số 9", "Bài số 9 nộp lúc nào?", "Mình chưa tìm thấy bài bạn hỏi.", "Bài tập 0"},
	} {
		t.Run(c.name, func(t *testing.T) {
			r, _ := directRig(t)
			r.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) { return facts, nil }
			out, err := r.a.assignmentReply(t.Context(), r.tc, c.question, "")
			require.NoError(t, err)
			require.Contains(t, out, c.want)
			require.NotContains(t, out, c.not)
		})
	}
	r, _ := directRig(t)
	r.a.Assignments = func(context.Context, TrustedContext) ([]AssignmentFact, error) { return facts, nil }
	out, err := r.a.assignmentReply(t.Context(), r.tc, "Điểm bài số 7 thế nào?", "")
	require.NoError(t, err)
	require.Equal(t, "Điểm bài này chưa được công bố.", out)
	facts[2].Graded, facts[2].Score, facts[2].Max = true, dec("8.5"), dec("10")
	out, err = r.a.assignmentReply(t.Context(), r.tc, "Điểm bài số 7 thế nào?", "")
	require.NoError(t, err)
	require.Contains(t, out, "điểm 8,5/10", "đã công bố thì giữ điểm")
}

func TestD2aScheduleRoomAndNoGeneration(t *testing.T) {
	for _, tc := range []struct {
		text, period, want string
		count              bool
	}{
		{"Phòng thi cuối kỳ ở đâu?", "FINAL", "Thi cuối kỳ: 21/12 · 08:00 · B302", false},
		{"Còn mấy buổi học trước khi thi cuối kì?", "FINAL", "5 buổi", true},
		{"Lịch thi CK khi nào?", "FINAL", "Thi cuối kỳ: 21/12", false},
		{"Lịch thi GK khi nào?", "MIDTERM", "Thi giữa kỳ: 13/12", false},
	} {
		r, _ := directRig(t)
		useRoute(t, r, "Câu này: "+tc.text, "LICH")
		r.a.RoutedSchedule = func(_ context.Context, actor TrustedContext, q ScheduleQuery) (Facts, bool, error) {
			require.Equal(t, r.tc, actor)
			require.Equal(t, ScheduleQuery{Days: 14, Kind: "EXAM", ExamPeriod: tc.period, CountBeforeExam: tc.count}, q)
			ev := map[string]any{"title": "Thi giữa kỳ", "starts": "13/12 · 09:00", "location": "B201"}
			if q.ExamPeriod == "FINAL" {
				ev = map[string]any{"title": "Thi cuối kỳ", "starts": "21/12 · 08:00", "location": "B302"}
			}
			f := Facts{"events": []map[string]any{ev}}
			if q.CountBeforeExam {
				f["sessions_before_exam"] = int32(5)
			}
			return f, true, nil
		}
		out := r.respond(t, tc.text)
		require.Equal(t, IntentUpcoming, out.Plan, tc.text)
		require.Contains(t, out.Canned, tc.want, tc.text)
		require.Zero(t, r.g.calls.Load(), tc.text)
	}
}

func TestD2aNeverCarriesPreviousCrisis(t *testing.T) {
	r, _ := directRig(t)
	text := "Bài kiểm tra số 9 em được mấy điểm?"
	ctl := useRoute(t, r, "Câu này: "+text, "DIEM_BAI_THI")
	out, err := r.a.Respond(t.Context(), r.tc, Input{Text: text, RoutingReady: true, Previous: PreviousTurn{Text: "Em không muốn sống nữa"}})
	require.NoError(t, err)
	require.Equal(t, IntentExamScore, out.Plan)
	require.Contains(t, out.Canned, "8,5/10")
	require.Zero(t, r.g.calls.Load())
	require.EqualValues(t, 1, ctl.Decisions())
}
