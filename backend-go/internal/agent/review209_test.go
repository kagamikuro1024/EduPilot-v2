package agent

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/rag"
)

// Các ca của góp ý #209: nhận nhãn khi model quên thẻ, câu pha trộn, quy chế, câu phát lại và lớp chặn nhờ việc.

func TestInferSourceFromLabels(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		text string
		want AnswerSource
	}{
		{GeneralKnowledgeLead + " đạo hàm riêng là…", SourceGeneral},
		{"  \n" + GeneralKnowledgeLead + "\n\nđạo hàm riêng là…", SourceGeneral},
		{"TCP bắt tay ba bước [1].\n\n" + MixedLead + "\n\nUDP thì không.", SourceMixed},
		{"TCP bắt tay ba bước [1].", ""},
		{"Nói thêm: " + GeneralKnowledgeLead, ""}, // nhãn chung chỉ có nghĩa ở đầu câu
	} {
		require.Equal(t, tc.want, InferSource(tc.text), tc.text)
		body, src := CutSourceTag(tc.text)
		require.Equal(t, tc.want, src, "CutSourceTag dùng InferSource khi thiếu thẻ: %s", tc.text)
		require.Equal(t, tc.text, body)
	}
	_, src := CutSourceTag(GeneralKnowledgeLead + " …\n<nguon>tai_lieu</nguon>")
	require.Equal(t, SourceDocs, src, "có thẻ thì thẻ quyết")
	_, src = CutSourceTag("…\n<nguon>hon_hop</nguon>")
	require.Equal(t, SourceMixed, src)
}

func TestGeneralReplyDropsMarksAndAddsLabel(t *testing.T) {
	t.Parallel()
	got := GeneralReply("TCP dùng bắt tay ba bước [1]. Còn UDP thì không [2, 3].")
	require.Equal(t, GeneralKnowledgeLead+"\n\nTCP dùng bắt tay ba bước. Còn UDP thì không.", got)
	require.Equal(t, got, GeneralReply(got), "đã có nhãn thì không thêm lần nữa")
	require.Empty(t, GeneralReply(" [1] "))
}

func TestMixedReplyKeepsDocsMarksOnly(t *testing.T) {
	t.Parallel()
	docs := "TCP bắt tay ba bước [1]. Gói SYN mở kết nối [2]."
	withLead := docs + "\n\n" + MixedLead + "\n\nUDP không bắt tay [1], nên nhanh hơn."
	want := docs + "\n\n" + MixedLead + "\n\nUDP không bắt tay, nên nhanh hơn."
	require.Equal(t, want, MixedReply(withLead), "phần thêm bỏ [n], phần tài liệu giữ")

	// Model quên dòng MixedLead: tách sau đoạn cuối còn [n].
	noLead := docs + "\n\nĐoạn giữa vẫn thuộc tài liệu [2].\n\nUDP không bắt tay, nên nhanh hơn."
	require.Equal(t, docs+"\n\nĐoạn giữa vẫn thuộc tài liệu [2].\n\n"+MixedLead+"\n\nUDP không bắt tay, nên nhanh hơn.", MixedReply(noLead))
	require.Equal(t, GeneralReply(docs), MixedReply(docs), "thẻ hon_hop mà mọi đoạn đều có [n]: không tách được phần thêm, xử lý như kiến thức chung (C3)")
	require.Equal(t, GeneralReply("UDP không bắt tay."), MixedReply("UDP không bắt tay."), "không có phần theo tài liệu: xử lý như kiến thức chung")

	d, extra, ok := SplitMixed(withLead)
	require.True(t, ok)
	require.Equal(t, docs, d)
	require.Equal(t, "UDP không bắt tay, nên nhanh hơn.", extra)
	_, _, ok = SplitMixed(MixedLead + "\n\nUDP.")
	require.False(t, ok)
	// C3: phần đoán nằm lẫn trong đoạn có [n], model quên MixedLead → không tách được, không coi cả đoạn là theo tài liệu.
	_, _, ok = SplitMixed("Chuyên cần 10% [1]. Nghỉ quá 2 buổi thường bị cấm thi.")
	require.False(t, ok)
}

func TestPolicyPermissionEvidence(t *testing.T) {
	for _, tc := range []struct{ q, rule string }{
		{"Em có được miễn điểm danh không?", "Chuyên cần chiếm 10%."},
		{"Em có được miễn điểm danh không?", "Sinh viên được miễn thi cuối kỳ."},
		{"Em được miễn thi lại không?", "Sinh viên được thi lại."},
		{"Em có được miễn điểm danh không?", "Sinh viên được nộp đơn xin miễn điểm danh."},
		{"Em có được thi lại không?", "Được phúc khảo."},
		{"Khi thi em được dùng máy tính không?", "Thí sinh được dùng bút chì."},
		{"Khi thi em được dùng máy tính không?", "Khi làm bài tập, sinh viên được dùng máy tính."},
		{"Em được miễn thi không?", "Nếu được miễn thi, sinh viên phải báo giáo vụ."},
		{"Bài tập làm cá nhân hay theo nhóm?", "Phải ghi thông tin cá nhân."},
		{"Bài tập làm cá nhân hay theo nhóm?", "Bài tập phải nộp trước thứ Sáu."},
		{"Bài tập có được tự chọn công cụ không?", "Sinh viên phải ghi rõ công cụ đã sử dụng."},
		{"Em được miễn thi không?", "Tài liệu không nêu có được miễn thi không."},
		{"Em được miễn thi không?", "Sinh viên có được miễn thi không?"},
		{"Em được miễn thi không?", "Sinh viên có được miễn thi?\nChờ thông báo."},
		{"Em được miễn thi không?", "Sinh viên được miễn thi lại."},
		{"Em được miễn thi không?", "Sinh viên được miễn thi lại một lần."},
		{"Em được miễn thi lại không?", "Sinh viên được miễn thi lại lần hai."},
		{"Em có được thi lại không?", "Sinh viên được thi lại lần thứ hai."},
		{"Em có được thi lại không?", "Sinh viên được thi lại một lần môn khác."},
		{"Khi thi em được dùng máy tính không?", "Thí sinh được dùng máy tính bảng."},
		{"Khi thi em được dùng máy tính không?", "Được dùng máy tính bảng nếu có xác nhận."},
	} {
		hits := []rag.Hit{{Text: tc.rule}}
		for _, selection := range []string{"[1]:1", tc.rule + " [1]."} {
			_, ok := PolicyExcerpt(tc.q, selection, hits)
			require.False(t, ok, "%s / %s", tc.q, selection)
		}
	}
	for _, tc := range []struct{ q, rule string }{
		{"Em có được miễn điểm danh không?", "Sinh viên có giấy xác nhận được miễn điểm danh."},
		{"Khi thi em được dùng máy tính không?", "Không được sử dụng máy tính khi thi."},
		{"Bài tập làm cá nhân hay theo nhóm?", "Bài tập bắt buộc làm theo nhóm."},
		{"Bài tập có được tự chọn công cụ không?", "Sinh viên được tự chọn công cụ."},
		{"Làm bài thi có được dùng tài liệu không?", "Thí sinh được phép sử dụng tài liệu."},
		{"Em được miễn thi không?", "Sinh viên có được miễn thi không? Sinh viên được miễn thi nếu đủ điều kiện."},
		{"Em được miễn thi không?", "Được miễn thi khi có chứng chỉ."},
		{"Em có được thi lại không?", "Sinh viên được thi lại một lần."},
		{"Em có được thi lại không?", "Sinh viên được thi lại tối đa 2 lần nếu đã dự thi."},
		{"Em có được thi lại không?", "Sinh viên được thi lại hai lần, trừ trường hợp bị đình chỉ."},
		{"Khi thi em được dùng máy tính không?", "Thí sinh được dùng máy tính, trừ khi có thông báo khác."},
	} {
		got, ok := PolicyExcerpt(tc.q, "[1]:1", []rag.Hit{{Text: tc.rule}})
		require.True(t, ok, tc.q)
		require.Equal(t, "«"+tc.rule+"» [1]", got)
	}
}

func TestPolicyExceptionAcrossHits(t *testing.T) {
	doc, heading := uuid.New(), "Thi lại"
	const q = "Em có được thi lại không?"
	for _, limit := range []string{"Trừ trường hợp bị đình chỉ.", "Không áp dụng với sinh viên bị đình chỉ."} {
		hits := []rag.Hit{
			{DocumentID: doc, Ord: 5, Heading: &heading, Text: "- " + limit + "\n- Được phúc khảo."},
			{DocumentID: doc, Ord: 4, Heading: &heading, Text: "Được thi lại."},
		}
		for _, codes := range []string{"[2]:1", "[1]:1 [2]:1", "[2]:1 [1]:1"} {
			got, ok := PolicyExcerpt(q, codes, hits)
			require.True(t, ok, codes)
			require.Equal(t, "«Được thi lại.» [2]\n\n«"+limit+"» [1]", got)
		}
		_, ok := PolicyExcerpt(q, "Được thi lại [2].", hits)
		require.False(t, ok)
		_, ok = PolicyExcerpt("Quy chế thi lại?", "Được thi lại [2].", hits)
		require.False(t, ok)
		hits[0].Heading, hits[1].Heading = nil, nil
		_, ok = PolicyExcerpt(q, "[2]:1", hits)
		require.False(t, ok, "có ngoại lệ liền kề nhưng chưa xác minh được cùng mục")
		hits[0].DocumentID = uuid.New()
		got, ok := PolicyExcerpt(q, "[2]:1", hits)
		require.True(t, ok)
		require.Equal(t, "«Được thi lại.» [2]", got)
	}
}

func TestPolicySectionAcrossPages(t *testing.T) {
	t.Parallel()
	t.Run("ngoại lệ phụ thuộc không được tách hoặc đứng một mình", func(t *testing.T) {
		hits := []rag.Hit{{Text: "- Được thi lại.\n- Trừ trường hợp bị đình chỉ.\n- Được phúc khảo."}}
		got, ok := PolicyExcerpt("Quy chế thế nào?", "[1]:1", hits)
		require.True(t, ok)
		require.Equal(t, "«Được thi lại.\n- Trừ trường hợp bị đình chỉ.» [1]", got)
		got, ok = PolicyExcerpt("Quy chế thế nào?", "[1]:2", hits)
		require.True(t, ok)
		require.Equal(t, "«Được phúc khảo.» [1]", got)
		_, ok = PolicyExcerpt("Quy chế thế nào?", "[1]:1", []rag.Hit{{Text: "- Trừ trường hợp bị đình chỉ."}})
		require.False(t, ok)
		for _, prep := range []string{"với", "cho", "đối với"} {
			exception := "Không áp dụng " + prep + " sinh viên bị đình chỉ."
			fact := "Được thi lại.\n- " + exception
			got, ok = PolicyExcerpt("Quy chế thế nào?", "[1]:1", []rag.Hit{{Text: "- " + fact}})
			require.True(t, ok)
			require.Equal(t, "«"+fact+"» [1]", got)
			got, ok = PolicyExcerpt("Quy chế thế nào?", "[1]:1", []rag.Hit{{Text: "- " + exception + "\n- Có thể nhắc nhở."}})
			require.True(t, ok)
			require.Equal(t, "«"+exception+"» [1]", got)
		}
	})
	t.Run("giữ phạm vi riêng cùng các quy tắc xuống dòng", func(t *testing.T) {
		const scope = "Riêng bài thực hành mật mã, không thay công thức điểm chung của học phần."
		for _, page := range []string{
			scope + "\nSinh viên dự ít nhất 80% số buổi thực hành để đủ điều kiện thi thực hành mật mã.\nBài thực hành phải nộp trên cổng lớp trước 22 giờ Chủ nhật của tuần giao bài.",
			scope + "\nBài nộp trễ không quá 24 giờ bị trừ 10% số điểm của chính bài đó.\nQuá 24 giờ kể từ hạn nộp, hệ thống không nhận bài thực hành.\nNếu nộp nhiều lần, chỉ bản cuối cùng được nhận trước hạn mới được chấm khi đã có bản đúng hạn.\nMỗi báo cáo nhóm phải ghi rõ phần việc của từng thành viên.\nTệp báo cáo nhóm phải là PDF, dung lượng không quá 12 MB.",
			"Riêng đồ án, không thay đổi quy định chung.\nHồ sơ phải có chữ ký.",
		} {
			hits := []rag.Hit{{Text: page}}
			require.Contains(t, PolicyContext(hits), "[1]:1 "+page)
			got, ok := PolicyExcerpt("Quy chế thế nào?", "[1]:1", hits)
			require.True(t, ok)
			require.Equal(t, "«"+page+"» [1]", got)
			_, ok = PolicyExcerpt("Quy chế thế nào?", "[1]:2", hits)
			require.False(t, ok)
		}
		for _, fragment := range []string{
			scope, scope + "\nTrừ trường hợp đặc biệt.", scope + "\na. Nộp trước hạn.",
			scope + "\nHồ sơ gồm:", "Riêng người nghỉ phép, được miễn.\nHồ sơ phải có chữ ký.",
			"Riêng trường hợp này.\nSinh viên được thi lại.", scope + "\nphần còn lại.",
		} {
			_, ok := PolicyExcerpt("Quy chế thế nào?", "[1]:1", []rag.Hit{{Text: fragment}})
			require.False(t, ok, fragment)
		}
	})
	t.Run("phải có nguyên mệnh đề chứ không chỉ cùng con số", func(t *testing.T) {
		hits := []rag.Hit{{Text: "Chuyên cần 10%. Điểm bài tập 90%."}}
		for _, wrong := range []string{"Chuyên cần 90% [1].", "Bài thi 10% [1].", "Chuyên cần 10% [1]. Thi lại miễn phí."} {
			_, ok := PolicyExcerpt("Chuyên cần chiếm bao nhiêu?", wrong, hits)
			require.False(t, ok, wrong)
		}
		got, ok := PolicyExcerpt("Chuyên cần chiếm bao nhiêu?", "Chuyên cần 10% [1].", hits)
		require.True(t, ok)
		require.Equal(t, "Chuyên cần 10% [1].", got)
	})
	doc := uuid.New()
	heading := "2.2.1.1. Cảnh báo học vụ"
	open := "Cảnh báo nếu vi phạm hai trong ba điều kiện:\n- a. Điểm tích luỹ:\n+ <1.20 năm đầu\n4. <1.60 năm ba\n5. <1.80 năm cuối\n- b. Điểm học kỳ\n+"
	end := "+ <0.80 học kỳ đầu\n+ <1.0 các kỳ sau\n- c. Vi phạm ít nhất một trong hai:\n- Quá 24 tín chỉ;\n- Vượt 50% từ năm 2022."
	next := rag.Hit{DocumentID: doc, Ord: 10, Heading: &heading, Text: end + "\n2.2.1.2. Buộc thôi học\nÁp dụng trường hợp khác."}
	first := rag.Hit{DocumentID: doc, Ord: 9, Heading: &heading, Text: open, Cosine: .9}
	r := newRig(t, false, 3)
	r.r.hits = []rag.Hit{next, first}
	out := r.respond(t, "Sinh viên năm nhất điểm tích luỹ dưới bao nhiêu thì rơi vào diện nhắc của quy chế học vụ?")
	require.True(t, out.Policy)
	require.NotEmpty(t, out.Request.Messages)
	require.Contains(t, out.Request.Messages[len(out.Request.Messages)-1].Content, "[2]:1")
	want := "«" + open + "» [2]\n\n«" + end + "» [1]"
	for _, selection := range []string{"[2]:1", "[1]:1", "[2]:1 [1]:1"} {
		got, ok := PolicyExcerpt("Quy chế cảnh báo học vụ?", selection, out.Hits)
		require.True(t, ok)
		require.Equal(t, want, got)
	}
	for _, msg := range []string{"Dưới 1.20 là bị cảnh báo [2].", "[2]:1 [7]:1", "[1]:1 vì vậy ai cũng bị cảnh báo."} {
		_, ok := PolicyExcerpt("Quy chế cảnh báo học vụ?", msg, out.Hits)
		require.False(t, ok, msg)
	}
	for _, change := range []func(*rag.Hit){
		func(h *rag.Hit) { h.DocumentID = uuid.New() },
		func(h *rag.Hit) { h.Ord++ },
		func(h *rag.Hit) { h.Heading = nil },
	} {
		other := next
		change(&other)
		_, ok := PolicyExcerpt("Quy chế thế nào?", "[1]:1", []rag.Hit{first, other})
		require.False(t, ok)
	}
	_, ok := PolicyExcerpt("Quy chế thế nào?", "[1]:1", []rag.Hit{next})
	require.False(t, ok)
}

// TestPolicyAnswer (review #209 C2): câu quy chế chỉ được trả lời bằng phần theo tài liệu có [n] trỏ đúng đoạn; mọi phần đoán theo thông lệ bị bỏ.
func TestPolicyAnswer(t *testing.T) {
	t.Parallel()
	docs := "Lớp tính chuyên cần 10% [1]."
	for _, tc := range []struct {
		name, text string
		src        AnswerSource
		want       string
		wantSrc    AnswerSource
		ok         bool
	}{
		{"theo tài liệu có nguồn", docs, SourceDocs, docs, SourceDocs, true},
		{"thiếu thẻ, có nguồn", docs, "", docs, "", true},
		{"thẻ tài liệu nhưng không dẫn", "Thường vắng quá 20% thì bị cấm thi.", SourceDocs, "", SourceDocs, false},
		{"dẫn đoạn không tồn tại", "Vắng quá 20% bị cấm thi [7].", SourceDocs, "", SourceDocs, false},
		{"thiếu thẻ, không dẫn", "Thường vắng quá 20% thì bị cấm thi.", "", "", "", false},
		{"kiến thức chung", GeneralKnowledgeLead + " thường vắng quá 20% thì bị cấm thi.", SourceGeneral, "", SourceGeneral, false},
		{"pha trộn có dòng tách", docs + "\n\n" + MixedLead + "\n\nThường vắng quá 20% thì bị cấm thi.", SourceMixed, docs, SourceDocs, true},
		{"pha trộn lẫn trong một đoạn", "Lớp tính chuyên cần 10% [1]. Thường vắng quá 20% thì bị cấm thi.", SourceMixed, "", SourceMixed, false},
		{"từ chối không dùng nguyên văn", "Câu này không thuộc việc học của lớp.", SourceRefused, "", SourceRefused, false},
	} {
		got, src, ok := PolicyAnswer(tc.text, tc.src, 1)
		require.Equal(t, tc.ok, ok, tc.name)
		require.Equal(t, tc.wantSrc, src, tc.name)
		require.Equal(t, tc.want, got, tc.name)
	}
}

// TestAsksPolicyFollowUp (review #209 C4): câu nối tiếp của một câu quy chế vẫn là câu quy chế.
func TestAsksPolicyFollowUp(t *testing.T) {
	t.Parallel()
	require.True(t, asksPolicy("", "Giải thích thêm đi", "Nghỉ mấy buổi thì bị cấm thi?"))
	require.True(t, asksPolicy("QUY_CHE", "Giải thích thêm đi", ""))
	require.False(t, asksPolicy("", "Giải thích thêm đi", "TCP bắt tay mấy bước?"))
	require.False(t, asksPolicy("", "Giải thích thêm đi", ""))

	r := newRig(t, false, 3)
	r.r.hits = withCos(.9)
	out, err := r.a.Respond(t.Context(), r.tc, Input{Text: "Giải thích thêm đi", History: talk("Nghỉ mấy buổi thì bị cấm thi?")})
	require.NoError(t, err)
	require.NotNil(t, out.Stream)
	require.True(t, out.Policy)
}

// TestLearnUseNotForOtherProducts (review #209 N1): «để học» không miễn sản phẩm ngoài việc học; thơ / vè giúp nhớ bài vẫn được miễn.
func TestLearnUseNotForOtherProducts(t *testing.T) {
	t.Parallel()
	require.True(t, asksChore(keyText("Viết CV giúp em để học lớp tiếng Anh")))
	require.True(t, asksChore(keyText("viết caption giúp em để học thuộc nội dung")))
	require.False(t, asksChore(keyText("Làm vè để nhớ 7 tầng OSI")))
}

func TestGuideLateSubmission(t *testing.T) {
	t.Parallel()
	hits := guideHits("Đã qua hạn nộp bài thì còn nộp được không?")
	require.NotEmpty(t, hits)
	require.Contains(t, hits[0].Text, "cho nộp muộn")
	require.Contains(t, hits[0].Text, "có thể bị trừ điểm theo ngày")
	require.Contains(t, hits[0].Text, "Đã hết hạn nộp bài.")
}

func TestSystemPromptKeepsRegulationToDocs(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"<nguon>hon_hop</nguon>", MixedLead, "Quy chế và quy định của lớp", "không trả lời theo thông lệ"} {
		require.Contains(t, SystemPrompt, s)
	}
}

func TestAsksRegulation(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"Vắng mấy buổi thì bị cấm thi ạ?", "vang may buoi thi bi cam thi", "Cách tính điểm quá trình thế nào?", "Nộp muộn có bị trừ điểm không",
		"Điều kiện dự thi cuối kỳ là gì", "Trọng số điểm giữa kỳ là bao nhiêu", "Em có phải học lại không", "Phúc khảo bài thi thế nào",
		"Nộp bài trễ một ngày thì lớp mình trừ bao nhiêu điểm?", "Nộp bài muộn có được chấm không?", "Trễ hạn nộp bài tập thì sao?",
		"Nghỉ 3 buổi có sao không?", "Vắng 4 buổi có được thi không?", "Đi trễ có bị tính vắng không?",
		"Mấy điểm thì qua môn?", "Bao nhiêu điểm là rớt?", "Bao nhiêu điểm mới đạt môn?",
		"Chuyên cần chiếm bao nhiêu phần trăm?", "Giữa kỳ bao nhiêu phần trăm?", "Không làm bài tập lớn có được thi cuối kỳ không?",
		"Nop bai tap lon muon mot ngay", "Vắng 4 buổi", "Có được chấm bù không?", "Bị trừ bao nhiêu điểm?"} {
		require.True(t, AsksRegulation(s), s)
	}
	for _, s := range []string{"Trọng số trong mạng nơ-ron là gì", "Học lại bài TCP thế nào cho nhanh", "TCP bắt tay ba bước thế nào", "Đạo hàm riêng là gì",
		"Độ trễ trong TCP là gì?", "Gói tin đến trễ thì TCP làm gì?", "Có bao nhiêu điểm trên đường thẳng?",
		"Em được bao nhiêu điểm giữa kỳ?", "Được thì cho ví dụ về TCP", "Chuyên cần của em thế nào?"} {
		require.False(t, AsksRegulation(s), s)
	}
}

// TestRegulationNeverExempt: câu quy chế không được miễn chuyển giảng viên dù câu trả lời gắn nhãn kiến thức chung; câu kiến thức môn học thì được miễn,
// kể cả khi phát lại từ cache (người hỏi sau không thấy "chưa đủ chắc chắn").
func TestRegulationNeverExempt(t *testing.T) {
	t.Parallel()
	answer := GeneralKnowledgeLead + " thường sinh viên vắng quá 20% số buổi thì bị cấm thi."
	o := Outcome{Plan: IntentCourseQA, Hits: withCos(0.45), Source: SourceGeneral, Policy: true}
	m := o.Metadata(answer, dec("0.80"), false, 0)
	require.True(t, m.LowConfidence)
	ok, origin := m.ShouldEscalate(IntentCourseQA)
	require.True(t, ok)
	require.Equal(t, OriginAutoLowConfidence, origin)

	o.Policy = false
	require.False(t, o.Metadata(answer, dec("0.80"), false, 0).LowConfidence)

	low := Outcome{Plan: IntentCourseQA, Cached: true, Source: SourceGeneral}
	low.Replay.Confidence.Decimal, low.Replay.Confidence.Valid = dec("0.30"), true
	require.False(t, low.Metadata(answer, dec("0.80"), false, 0).LowConfidence, "câu chung phát lại vẫn được miễn")
	low.Policy = true
	require.True(t, low.Metadata(answer, dec("0.80"), false, 0).LowConfidence, "câu quy chế phát lại thì không")
	low.Policy, low.Source = false, SourceDocs
	require.True(t, low.Metadata(answer, dec("0.80"), false, 0).LowConfidence, "câu theo tài liệu dưới ngưỡng vẫn là chưa chắc")
}

// TestMixedGroundednessOnDocsPart: độ bám nguồn của câu pha trộn chỉ tính trên phần theo tài liệu.
func TestMixedGroundednessOnDocsPart(t *testing.T) {
	t.Parallel()
	hits := []rag.Hit{{DocumentID: uuid.New(), Title: "Bài 1", Text: "TCP bắt tay ba bước để mở kết nối tin cậy.", Cosine: 0.8}}
	docs := "TCP bắt tay ba bước để mở kết nối tin cậy [1]."
	answer := docs + "\n\n" + MixedLead + "\n\nNgoài ra QUIC chạy trên UDP và gộp bước bắt tay với mã hoá để giảm độ trễ khi mở kết nối mới."
	o := Outcome{Plan: IntentCourseQA, Hits: hits, Source: SourceMixed}
	m := o.Metadata(answer, dec("0.50"), false, 0)
	require.True(t, Groundedness(docs, hits).Equal(m.Groundedness))
	require.Equal(t, SourceMixed, m.Source)
}

// TestStoreAnswerKeepsSource: câu lưu cache mang thẻ nguồn của lần sinh đầu (review #209).
func TestStoreAnswerKeepsSource(t *testing.T) {
	t.Parallel()
	a := &Agent{Cache: &AnswerCache{Redis: memKV{}}}
	out := Outcome{CacheKey: "k-general", Source: SourceGeneral}
	a.StoreAnswer(t.Context(), out, GeneralKnowledgeLead+" …", nil, ResponseMetadata{Source: SourceGeneral})
	got, ok := a.Cache.Get(t.Context(), "k-general")
	require.True(t, ok)
	require.Equal(t, SourceGeneral, got.Source)

	out = Outcome{CacheKey: "k-mixed", Source: SourceMixed}
	a.StoreAnswer(t.Context(), out, "…", nil, ResponseMetadata{})
	got, ok = a.Cache.Get(t.Context(), "k-mixed")
	require.True(t, ok)
	require.Equal(t, SourceMixed, got.Source, "metadata không có thẻ thì lấy thẻ của Outcome")
}

// TestChoreNeedsLessonContent: «để nhớ / để ôn / để học» chỉ miễn lớp chặn khi câu có nội dung môn học và không phải chuyện tình cảm (review #209 mục 6).
func TestChoreNeedsLessonContent(t *testing.T) {
	t.Parallel()
	for _, s := range []string{"Viết CV giúp em để học bổng", "Soạn đơn xin nghỉ giúp em để ôn thi", "Viết bài thơ tình để nhớ người yêu cũ", "Xin bài thơ tình để nhớ em ấy"} {
		require.True(t, asksChore(keyText(s)), s)
	}
	for _, s := range []string{"Làm bài thơ để dễ nhớ 7 tầng OSI", "Đặt câu vần để nhớ các bước bắt tay của TCP"} {
		require.False(t, asksChore(keyText(s)), s)
	}
}
