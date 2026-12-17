package thread

import (
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/httpapi/apierr"
)

// TestMentionPersonalRule — TLR-3, US-TH-04 AC10/AC12: bộ câu cố định HAI chiều (câu phải chặn và câu học tập phải qua) cho luật riêng của tag.
// Bộ câu này do dev soạn theo bảng SRS §5.7; QC soạn bộ riêng khi vào đợt 2b (kế hoạch §5), nên đây KHÔNG phải tỷ lệ đúng thật.
func TestMentionPersonalRule(t *testing.T) {
	block := []string{
		"@{1} được mấy điểm giữa kỳ?",
		"điểm của @{1} là bao nhiêu",
		"Điểm số của @{2} thế nào rồi",
		"@{1} vắng 3 buổi",
		"@{1} nghỉ 2 tiết rồi",
		"@{1} vắng mặt 3 buổi liên tiếp",
		"bạn @{1} bao nhiêu điểm vậy",
		"điểm thi cuối kỳ của @{1}",
		"số điểm quá trình của @{3}",
		"@{1} có đủ chuyên cần không",
		"@{1} phúc khảo chưa",
		"diem cua @{1}",
		"@{1} diem giua ky bao nhieu",
	}
	pass := []string{
		"quan điểm của @{1} về mô hình OSI là gì",
		"đặc điểm @{1} nêu ở bài giảng",
		"ưu điểm và nhược điểm của TCP theo @{1}",
		"khuyết điểm của thuật toán theo @{1}",
		"thời điểm @{1} gọi hàm fork",
		"kết quả chạy thử của @{1} bị lỗi segfault",
		"bài viết của @{1} rất hay",
		"trường hợp @{1} nêu có đúng không",
		"@{1} giải thích giúp mình điểm khác nhau giữa TCP và UDP",
		"điểm giống nhau giữa hai thuật toán mà @{1} nói là gì",
		"@{1} ơi buổi 3 học về gì",
		"@{1} cho mình hỏi số buổi thực hành tối thiểu",
		"@{2} xem giúp mình đoạn mã này",
	}
	for _, s := range block {
		require.True(t, personalAboutTag(s), "phải chặn: %s", s)
	}
	for _, s := range pass {
		require.False(t, personalAboutTag(s), "phải qua: %s", s)
	}
}

func uid() uuid.UUID { return uuid.New() }

func requireMentionInvalid(t *testing.T, err error) {
	t.Helper()
	var ae *apierr.Error
	require.ErrorAs(t, err, &ae)
	require.Equal(t, apierr.MentionInvalid, ae.Code)
	require.Equal(t, 422, ae.Status)
}

func TestMentionParseBodySpecExample(t *testing.T) {
	const body = `\\ \@{1} @{1} \@{ai} @{ai}`
	m := MentionInput{Slot: 1, MemberID: uid()}
	p, err := ParseBody(body, []MentionInput{m}, true)
	require.NoError(t, err)
	require.NoError(t, p.Check())
	require.Equal(t, body, p.Stored)
	require.True(t, p.HasAI)
	require.Equal(t, 23, p.Length)
	require.Equal(t, []MentionInput{m}, p.Slots)
	require.NoError(t, p.RequireAI())
}

// TLR-9: dấu không có mục trong `mentions` (hoặc `@{ai}` khi không cho phép) là chữ thường, lưu ở dạng đã thoát.
func TestMentionParseBodyDemotesUnbacked(t *testing.T) {
	p, err := ParseBody(`đoạn mã @{1} và @{ai}`, nil, false)
	require.NoError(t, err)
	require.NoError(t, p.Check())
	require.Equal(t, `đoạn mã \@{1} và \@{ai}`, p.Stored)
	require.False(t, p.HasAI)
	requireMentionInvalid(t, p.RequireAI())
	require.Empty(t, p.Slots)
}

func TestMentionParseBodyCanonicalisesLoneBackslash(t *testing.T) {
	p, err := ParseBody(`a\b`, nil, false)
	require.NoError(t, err)
	require.Equal(t, `a\\b`, p.Stored)
}

func TestMentionParseBodyLengthBeforeEscape(t *testing.T) {
	ok, err := ParseBody(strings.Repeat(`\\`, 8000), nil, false) // 8.000 ký tự `\`, lưu 16.000
	require.NoError(t, err)
	require.Equal(t, 8000, ok.Length)
	require.Len(t, ok.Stored, 16000)
	_, err = ParseBody(strings.Repeat(`\\`, 8001), nil, false)
	var ae *apierr.Error
	require.ErrorAs(t, err, &ae)
	require.Equal(t, apierr.ValidationFailed, ae.Code)
	_, err = ParseBody("", nil, false)
	require.ErrorAs(t, err, &ae)
}

func TestMentionCheckRejectsBadShapes(t *testing.T) {
	a, b := uid(), uid()
	for name, in := range map[string][]MentionInput{
		"slot 0":                 {{Slot: 0, MemberID: a}},
		"slot 6":                 {{Slot: 6, MemberID: a}},
		"trùng slot":             {{Slot: 1, MemberID: a}, {Slot: 1, MemberID: b}},
		"một người hai slot":     {{Slot: 1, MemberID: a}, {Slot: 2, MemberID: a}},
		"mã rỗng":                {{Slot: 1, MemberID: uuid.Nil}},
		"có mục nhưng không dấu": {{Slot: 2, MemberID: a}},
		"hơn 5 mục":              {{Slot: 1, MemberID: uid()}, {Slot: 2, MemberID: uid()}, {Slot: 3, MemberID: uid()}, {Slot: 4, MemberID: uid()}, {Slot: 5, MemberID: uid()}, {Slot: 5, MemberID: uid()}},
	} {
		p, err := ParseBody(`@{1} xem @{3}`, in, false)
		require.NoError(t, err, name)
		requireMentionInvalid(t, p.Check())
	}
	// dấu đã thoát không đỡ cho mục: `\@{1}` là chữ.
	p, err := ParseBody(`\@{1}`, []MentionInput{{Slot: 1, MemberID: a}}, false)
	require.NoError(t, err)
	requireMentionInvalid(t, p.Check())
}

func TestMentionParseBodyFiveDistinct(t *testing.T) {
	in := make([]MentionInput, 5)
	for i := range in {
		in[i] = MentionInput{Slot: 5 - i, MemberID: uid()} // thứ tự bất kỳ
	}
	p, err := ParseBody(`@{1} @{2} @{3} @{4} @{5}`, in, false)
	require.NoError(t, err)
	require.NoError(t, p.Check())
	require.Equal(t, []int{1, 2, 3, 4, 5}, []int{p.Slots[0].Slot, p.Slots[1].Slot, p.Slots[2].Slot, p.Slots[3].Slot, p.Slots[4].Slot}, "sắp theo slot")
}

func TestNeutralTextMatchesForumbody(t *testing.T) {
	yes := true
	require.Equal(t, "bạn học xem giúp mình", NeutralText(`@{1} xem giúp mình @{ai}`, &yes))
	require.Equal(t, `@{1} cũ`, NeutralText(`@{1} cũ`, nil))
}

// precheck: rỗng được, tới 20.000 ký tự trước khi thoát, cùng bộ đọc tag với đường đăng.
func TestMentionDraftBody(t *testing.T) {
	got, err := draftBody("", nil)
	require.NoError(t, err)
	require.Equal(t, "", got)

	_, err = draftBody(strings.Repeat(`\\`, 20000), nil)
	require.NoError(t, err)
	_, err = draftBody(strings.Repeat(`\\`, 20001), nil)
	var ae *apierr.Error
	require.ErrorAs(t, err, &ae)
	require.Equal(t, apierr.ValidationFailed, ae.Code)

	m := MentionInput{Slot: 1, MemberID: uid()}
	got, err = draftBody(`@{1} @{2} \@{ai} @{ai} \x`, []MentionInput{m})
	require.NoError(t, err)
	require.Equal(t, `@{1} \@{2} \@{ai} @{ai} \\x`, got, "tag không có mục là chữ, @{ai} giữ là tag, dấu gạch ngược lẻ được chuẩn hoá")

	_, err = draftBody(`@{1}`, []MentionInput{{Slot: 1, MemberID: uid()}, {Slot: 1, MemberID: uid()}})
	requireMentionInvalid(t, err)
	_, err = draftBody(`không có dấu`, []MentionInput{m})
	requireMentionInvalid(t, err)
}
