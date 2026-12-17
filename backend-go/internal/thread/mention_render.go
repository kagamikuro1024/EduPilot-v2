package thread

import "github.com/edupilot/backend-go/internal/forumbody"

// NeutralText là cách đọc «trung tính» của nội dung người dùng (SRS §5.7): `@{n}` → «bạn học», `@{ai}` bỏ, bỏ thoát. `escaped` là cột `body_escaped` (nil/false = bài cũ, chữ thường).
// Dùng cho luật câu riêng tư, cổng riêng tư, nhúng, lời nhắc AI, dò khủng hoảng, kho tri thức, báo cáo lớp. Nơi ngoài `thread` gọi thẳng forumbody.Neutral.
func NeutralText(body string, escaped *bool) string { return forumbody.Neutral(body, escaped) }

// DisplayBody là cách đọc «hiển thị»: tag người → họ tên hiện tại kèm hậu tố, `@{ai}` → «AI». Cắt đoạn xem trước SAU khi gọi hàm này (forumbody.Cut).
func DisplayBody(body string, escaped *bool, ms []MentionOut) string {
	return forumbody.Display(body, escaped, func(slot int) string {
		for _, m := range ms {
			if m.Slot == slot {
				return m.DisplayName()
			}
		}
		return ""
	})
}
