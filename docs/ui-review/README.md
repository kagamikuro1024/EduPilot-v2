# Đánh giá UI EduPilot theo ngôn ngữ thiết kế của Claude

13/12/2026 · Bản gốc có bình luận: [Claude Doc](https://claude.ai/artifact/4u4rZz6rBkNTgjpk5VJF6f) · Chụp trên commit `660c6e4c` với dữ liệu mẫu (`pnpm seed`).

> Bản handoff cho dev. Mỗi tên ảnh trong tài liệu là liên kết tới ảnh chụp trong thư mục [`anh/`](anh/). Dữ liệu trên ảnh là dữ liệu mô phỏng.

## Tóm tắt

EduPilot đã có nền tảng tốt: hệ token gọn, không có màu viết cứng ngoài token, không lỗi axe nào trên các trang quản trị, chuyển động ngắn. Vấn đề nằm ở cách dùng: giao diện hiện đọc như một bảng điều khiển đỏ, nhỏ và chật, trong khi ngôn ngữ thiết kế của Claude là ấm, thoáng, chữ to và yên tĩnh. Năm vấn đề lớn nhất, theo thứ tự nên sửa:

1. **Màu đỏ và nền ửng hồng phủ khắp nơi.** `var(--ep-red)` xuất hiện 121 lần trong CSS: nút chính, thanh trượt, chấm trạng thái, liên kết, nhãn "Thiết bị này". Nền phụ `--ep-surface-subtle` (oklch 97% 0.008 25, ánh hồng) dùng 77 lần: đầu bảng, nút bị vô hiệu, cột "hôm nay" của lịch. Kết quả là cả ứng dụng ửng hồng và mọi thứ đều có vẻ khẩn, trái chính quy tắc "đỏ là tín hiệu" trong DESIGN.md.
2. **Chữ quá nhỏ và quá đậm.** Đếm trên ảnh chụp, chữ hiển thị chủ yếu là 14px và 12px (12px xuất hiện khoảng 2.900 lần, 16px chỉ khoảng 680 lần). Có 7 độ đậm (400, 500, 550, 600, 650, 680, 700), trong đó 600 dùng 141 lần. Giao diện vì vậy vừa khó đọc vừa nặng.
3. **Hộp lồng hộp.** Mỗi vùng là một Panel có viền và bóng, bảng nằm trong Panel có thanh cuộn riêng, có chỗ thẻ trong thẻ (Cấu hình LLM). Trên điện thoại, Panel thụt thêm một lớp làm hẹp nội dung. Claude để nội dung nằm thẳng trên nền và tách bằng khoảng trắng hoặc một đường kẻ mảnh.
4. **Bố cục và hành động không thống nhất.** Có trang dùng cột hẹp căn giữa (Hôm nay của sinh viên, Bài thi, Lỗ hổng kiến thức, Số liệu lớp học, Cài đặt lớp, Tích hợp), có trang trải hết chiều ngang. Trong cùng một danh sách có nút đỏ đặc, nút viền, chữ kèm mũi tên và chữ "Mở" chung chung. Trang Luyện đề có 13 nút "Luyện 10 câu" giống hệt nhau.
5. **Trạng thái rỗng, ngôn từ và định dạng.** Trạng thái rỗng thường chỉ là một dòng chữ giữa một khung lớn, có khi lặp lại ý của tiêu đề. Còn lẫn tiếng Anh và mã thô (Thread, Test kết nối, p95, "llm\_request", mã hành động trong Nhật ký). Định dạng ngày giờ không đồng nhất ("Chủ Nhật" và "Chủ nhật", "23:33:30 13-12", ô ngày hiện "mm/dd/yyyy"). Sinh viên còn thấy nhãn "AI · Chờ xác nhận", trái nguyên tắc không để sinh viên thấy thuật ngữ AI.

**Phạm vi đã xem:** chạy EduPilot cục bộ với dữ liệu mẫu của repo (commit 660c6e4c), chụp 58 màn ở bản máy tính (1440px) và điện thoại (390px) cho 5 vai: khách chưa đăng nhập, sinh viên (cả sinh viên mới), giảng viên, trợ giảng và quản trị. Đã đọc `tokens.css`, `base.css`, các thành phần trong `shared/ui` và DESIGN.md. Không sửa mã nào trong repo.

**Cách dùng tài liệu:** mỗi phát hiện ghi **mức ưu tiên** (Cao, Trung bình, Thấp), mô tả lỗi, lý do, cách sửa cụ thể bằng giá trị hoặc token ở phần Chuẩn thiết kế, và tên ảnh chụp (thư mục ảnh ghi ở phần cuối). Nên sửa phần Chuẩn thiết kế và Vấn đề xuyên suốt trước, vì đổi token sẽ tự sửa được phần lớn lỗi theo màn.

## Chuẩn thiết kế đối chiếu

Đây là ngôn ngữ thiết kế của Claude chuyển thành token cho EduPilot. Đề xuất giữ tên biến `--ep-*` hiện có và chỉ đổi giá trị, để dev không phải sửa hàng trăm chỗ. Các tỉ lệ tương phản bên dưới đã tính theo WCAG.

### Nguyên tắc

- **Nền ấm, không trắng tinh.** Nền chính màu ngà, chữ gần đen ấm. Màu nhấn dùng rất ít, chỉ để chỉ chỗ cần bấm hoặc cần chú ý.
- **Khoảng trắng thay cho khung.** Tách nhóm bằng khoảng cách và đường kẻ mảnh. Chỉ dùng thẻ có viền khi nội dung thật sự là một vật riêng (một bài tập, một tệp).
- **Chữ to, nhẹ, rõ thứ bậc.** Thân bài 16px độ đậm 400. Tiêu đề trang dùng chữ có chân (serif), độ đậm 500. Thứ bậc đến từ cỡ chữ và màu, không phải từ việc tô đậm mọi thứ.
- **Bình tĩnh.** Không bóng đổ trên bề mặt tĩnh, chuyển động ngắn, không hiệu ứng hiện dần khi cuộn trong ứng dụng.

### Màu

| Token đề xuất | Giá trị | Dùng cho | Thay cho |
| --- | --- | --- | --- |
| `--ep-canvas` | #FAF9F5 | Nền trang | #FFFFFF |
| `--ep-surface` | #FFFFFF | Ô nhập, thẻ nổi, hộp thoại | (mới) |
| `--ep-surface-subtle` | #F5F4ED | Đầu bảng, hover, nền nhóm | oklch(97% .008 25), đang ánh hồng |
| `--ep-surface-hover` | #F0EEE6 | Hover hàng, mục nav đang chọn |  |
| `--ep-ink` | #1F1E1D | Chữ chính (15,8:1 trên nền ngà) | #231F20 |
| `--ep-ink-2` | #5E5D59 | Chữ phụ (6,3:1) | oklch(40% .018 25) |
| `--ep-ink-3` | #73726C | Chú thích, meta (4,6:1, đạt AA) | oklch(53% .014 25) |
| `--ep-border` | rgba(31,30,29,.15) | Đường kẻ, viền ô nhập |  |
| `--ep-border-strong` | rgba(31,30,29,.30) | Viền khi hover, ô nhập đang gõ |  |
| `--ep-accent` | #C96442 | Biểu tượng, chấm chú ý, vòng focus, nút Gửi của chat | (mới) |
| `--ep-accent-text` | #B5573A | Liên kết dạng chữ (4,5:1) |  |
| `--ep-red` | #CE1628 | Chỉ cho lỗi, xoá, việc quá hạn | đang dùng làm màu chính |
| `--ep-success` | #2F6B45 | Trạng thái tốt (6,0:1) |  |
| `--ep-warning` | #8A5A00 trên nền #FBF3E0 | Cảnh báo |  |

**Một quyết định cần chốt:** nếu nhà trường bắt buộc giữ đỏ HUST làm màu nhận diện, giữ #CE1628 ở logo và ở `--ep-red` cho tín hiệu khẩn, còn nút chính vẫn dùng màu mực như dưới đây. Màu cam đất #C96442 là màu nhấn của Claude. Không nên dùng nó làm nền nút có chữ trắng cỡ nhỏ (chỉ đạt 3,9:1).

### Chữ

| Vai trò | Cỡ / dòng | Độ đậm | Font |
| --- | --- | --- | --- |
| Tiêu đề màn hình landing | 40 / 48px | 500 | Serif |
| Tiêu đề trang (`--ep-text-page`) | 30 / 38px | 500 | Serif |
| Tiêu đề mục (`--ep-text-section`) | 20 / 28px | 500 | Serif hoặc sans |
| Tiêu đề mục con, tên mục trong danh sách | 16 / 24px | 500 | Sans |
| Thân bài (`--ep-text-body`) | 16 / 26px | 400 | Sans |
| Chữ phụ, ô bảng | 14 / 22px | 400 | Sans |
| Nhãn ô nhập, nút | 14 / 20px | 500 | Sans |
| Chú thích, meta (`--ep-text-meta`) | 13 / 18px | 400 | Sans |

- Serif đề xuất: **Source Serif 4** hoặc **Noto Serif** (miễn phí, hỗ trợ đủ dấu tiếng Việt). Thân bài giữ **Be Vietnam Pro**.
- Chỉ dùng 3 độ đậm: 400, 500, 600. Bỏ 550, 650, 680, 700. Độ đậm 600 chỉ cho số liệu lớn.
- Không dùng chữ 12px cho nội dung cần đọc. Không dùng chữ in hoa giãn cách cho nhãn nhóm. Bỏ letter-spacing âm ở thân bài; tiêu đề serif dùng -0.01em.

### Khoảng cách và bố cục

- Thang 4px: 4, 8, 12, 16, 24, 32, 48, 64.
- Lề trang: 40px trên máy tính, 20px trên điện thoại. Khoảng giữa các mục lớn: 48px. Khoảng giữa tiêu đề mục và nội dung: 12–16px.
- Hai độ rộng duy nhất: **trang đọc** (Hôm nay, Kết quả của tôi, cài đặt, chi tiết bài) rộng tối đa 720px, căn trái theo lề nội dung; **trang làm việc** (bảng, sổ điểm, điểm danh, ngân hàng câu hỏi) rộng tối đa 1200px.
- Hàng danh sách và hàng bảng cao tối thiểu 48px. Vùng bấm tối thiểu 36px trên máy tính, 44px trên điện thoại.

### Bo góc, bóng, chuyển động

| Token | Đề xuất | Hiện tại |
| --- | --- | --- |
| `--ep-radius-sm` | 8px: nút, ô nhập, chip | 6px |
| `--ep-radius-md` | 12px: thẻ, khung bảng | 8px |
| `--ep-radius-lg` | 16px: hộp thoại, khung soạn tin của chat | 12px |
| `--ep-radius-panel` | Bỏ, gộp vào md | 14px |
| `--ep-radius-pill` | Chỉ cho huy hiệu và ảnh đại diện | dùng cho cả chip và nút phân đoạn |
| `--ep-elevation-1` | `none` cho mọi bề mặt tĩnh | bóng ánh đỏ rgb(71 32 37) |
| `--ep-elevation-2` | 0 4px 16px rgba(20,20,19,.08) cộng viền 1px: chỉ cho menu, popover, hộp thoại |  |
| Chuyển động | 150ms ease-out cho hover và nhấn; 200ms cho mở/đóng; tôn trọng `prefers-reduced-motion` | 140/200ms (giữ được) |

### Mẫu thành phần

- **Nút chính:** nền `--ep-ink`, chữ #FAF9F5, cao 36px (điện thoại 44px), bo 8px, chữ 14px/500. Mỗi màn chỉ một nút chính.
- **Nút phụ:** nền trong suốt, viền `--ep-border`, hover nền `--ep-surface-hover`. **Nút chữ** cho hành động trong hàng.
- **Nút vô hiệu:** giữ màu gốc với độ mờ 40%, không đổi sang nền hồng.
- **Nút xoá:** chữ `--ep-red`, nền chỉ đỏ khi đang xác nhận trong hộp thoại.
- **Ô nhập:** nền `--ep-surface`, viền `--ep-border`, khi focus viền `--ep-border-strong` cộng vòng 3px màu `--ep-accent` độ trong 25%.
- **Bảng:** không tô nền đầu bảng; chữ đầu bảng 13px/500 màu `--ep-ink-2`, kẻ dưới 1px. Hàng 48px, hover `--ep-surface-hover`. Bảng nằm thẳng trên nền trang, không bọc thêm Panel, không có thanh cuộn riêng.
- **Hàng danh sách có thể mở:** cả hàng là vùng bấm, có mũi tên `›` mờ ở cuối. Bỏ nút "Mở" lặp lại.
- **Tab:** gạch chân 2px màu `--ep-ink` cho tab đang chọn. **Bộ chọn phân đoạn:** rãnh nền `--ep-surface-subtle`, mục đang chọn nền trắng có viền, không dùng nền đen.
- **Công tắc:** nhãn bên trái, công tắc bên phải, cùng một cột cho cả trang. Bật = `--ep-ink`, tắt = `--ep-border-strong`.
- **Huy hiệu trạng thái:** chỉ hiện cho trường hợp ngoại lệ (quá hạn, chờ duyệt, lỗi). Trạng thái bình thường thì không hiện.
- **Trạng thái rỗng:** một câu nói điều gì đang xảy ra, một câu hướng dẫn, tối đa một nút. Đặt ngay chỗ nội dung sẽ xuất hiện, căn trái, không bọc trong khung lớn.
- **Khung chat:** khung soạn tin bo 16px, nền trắng, viền mảnh, nút Gửi màu nhấn ở góc; lời chào serif ở giữa khi chưa có tin.

## Vấn đề xuyên suốt

Sửa nhóm này trước. Phần lớn lỗi theo màn ở phía dưới sẽ tự hết khi token và vài thành phần dùng chung được sửa.

### Token

- **Cao · Màu đỏ là màu mặc định.** `var(--ep-red)` có 121 chỗ dùng. Sửa: thêm `--ep-accent`, đổi nền `Button` variant primary sang `--ep-ink`, thanh trượt và công tắc sang `--ep-ink`, chấm trạng thái thường sang `--ep-ink-3`. Giữ `--ep-red` cho lỗi, xoá, quá hạn. Mục tiêu: một màn bình thường không có điểm đỏ nào ngoài logo.
- **Cao · Nền phụ ánh hồng.** `--ep-surface-subtle` có sắc 25° nên đầu bảng, nút vô hiệu, cột hôm nay của lịch và hàng đang chọn đều hồng. Sửa: đổi thành #F5F4ED (ấm, trung tính).
- **Cao · Bóng ánh đỏ ở mọi Panel.** `--ep-elevation-1` dùng rgb(71 32 37). Sửa: `none` cho bề mặt tĩnh, chỉ giữ bóng cho menu và hộp thoại.
- **Trung bình · Bảy độ đậm và chữ quá nhỏ.** Gộp còn 400/500/600. Tăng `--ep-text-body` lên 1rem, `--ep-text-meta` lên 0.8125rem, tiêu đề trang 1.875rem weight 500 dùng serif.
- **Trung bình · Letter-spacing rải rác từ -0.04em đến 0.18em.** Chỉ giữ hai giá trị: 0 cho chữ thường và -0.01em cho tiêu đề serif.
- **Thấp · Bán kính.** Đang dùng 4, 6, 8, 12, 14 và pill cho cả nút phân đoạn. Gộp còn 8, 12, 16 và pill (chỉ cho huy hiệu, ảnh đại diện).

### Thành phần dùng chung

- **Cao · `Panel` bị dùng cho mọi thứ.** Mọi vùng đều có viền, bóng, bo 14px. Bảng nằm trong Panel còn có thanh cuộn riêng (Sinh viên, Điểm danh), nên trang có khoảng trắng lớn bên dưới mà bảng vẫn bị cắt. Sửa: thêm biến thể `Panel variant="plain"` (không viền, không bóng, không padding) làm mặc định cho trang; bảng tự cao theo nội dung và cuộn cùng trang; đầu bảng dính (`position: sticky`) khi cần.
- **Cao · Kiểu hành động trong danh sách lẫn lộn.** Trên Hôm nay của giảng viên có nút đỏ "Mở", chữ "Mở →", "Xem yêu cầu →", "Mở thiết lập →" và "Bỏ qua" trên cùng một danh sách. Sửa: cả hàng là vùng bấm, có `›` ở cuối; chỉ hàng gấp nhất được một nút phụ có tên rõ (ví dụ "Điểm danh buổi 10").
- **Trung bình · `Button` vô hiệu có nền hồng** (dùng `--ep-surface-subtle`). Sửa: giữ biến thể gốc, `opacity: .4`, `cursor: not-allowed`.
- **Trung bình · Bộ chọn phân đoạn có mục đang chọn nền đen.** Trông nặng và giống nút chính (Hộp thư hỗ trợ, Lỗ hổng kiến thức, Số liệu lớp học). Sửa theo mẫu ở phần Chuẩn thiết kế.
- **Trung bình · Công tắc đặt không theo một cột.** Ở Cài đặt lớp, có công tắc sát mép phải, có công tắc nằm ngay sau nhãn kèm chữ "• Tắt" ở mép phải. Ở Tích hợp, nhãn "Bật" nằm xa công tắc. Sửa: một thành phần `SettingRow` (nhãn và mô tả bên trái, công tắc bên phải).
- **Thấp · Chấm đầu dòng ở mọi danh sách.** Mỗi mục có một chấm, nhiều mục có thêm chấm trạng thái thứ hai. Sửa: bỏ chấm đầu dòng; chỉ hiện chấm màu khi mục cần chú ý.

### Trạng thái rỗng, đang tải, lỗi

- **Cao · Trạng thái rỗng chỉ là một dòng giữa khung lớn.** Gặp ở Hộp thư hỗ trợ, Chấm bài, Công thức điểm, Lỗ hổng kiến thức, Điểm danh của sinh viên, Cấu hình LLM. Có chỗ còn lặp ý: Hôm nay của quản trị ghi tiêu đề "không có việc" rồi khung bên dưới lại ghi "Hệ thống đang vận hành bình thường". Sửa: thành phần `EmptyState` gồm một câu nói điều gì đang xảy ra, một câu về việc nên làm, tối đa một nút; đặt ngay chỗ nội dung sẽ hiện, không bọc khung.
- **Trung bình · Hai lời kêu gọi cho cùng một việc.** Ví dụ Cấu hình LLM có "Thêm nhà cung cấp" ở đầu trang và lặp lại trong khung rỗng; Tài liệu có nút "Tải tài liệu lên" màu đỏ ngay trên một vùng kéo thả. Sửa: giữ một.
- **Chưa đánh giá đầy đủ:** trạng thái đang tải và lỗi khó tái hiện ổn định trong môi trường thử. Mã có 73 tệp dùng skeleton và 18 tệp có trạng thái lỗi riêng. Nên áp cùng quy tắc: skeleton nền `--ep-surface-subtle` không nhấp nháy mạnh, thông báo lỗi nói rõ việc người dùng có thể làm.

### Khả năng tiếp cận

- axe (WCAG 2 A/AA) báo 0 lỗi trên mọi màn đã chụp, trừ một lỗi **nghiêm trọng** `nested-interactive` ở Chấm bài của trợ giảng trên điện thoại (nút nằm trong phần tử bấm được). **Cao.**
- **Trung bình · Vùng bấm nhỏ hơn 32px:** Điểm danh có 97 vùng (giảng viên) và 121 vùng (trợ giảng), Nhật ký 33, Ngân hàng câu hỏi 21, Cấu hình LLM 12. Sửa: ô chọn trong bảng điểm danh nhận cả ô làm vùng bấm (tối thiểu 40×40px); nút nhỏ `sm` 30px nâng lên 32px và 44px trên điện thoại.
- **Trung bình · Vòng focus dùng màu đỏ** (`--ep-focus`: 2px nền + 2px `--ep-red`). Trông như báo lỗi. Sửa: 3px `--ep-accent` độ trong 40%, hoặc 2px `--ep-ink`.
- Màu chữ phụ `--ep-ink-3` hiện đạt 4,5:1. Khi đổi sang nền ngà, dùng #73726C để vẫn đạt AA.

### Responsive

- **Cao · Tiêu đề dài làm tràn ngang trang** ở chi tiết Hỏi đáp công khai (một chuỗi không có khoảng trắng đẩy rộng trang). Sửa: `overflow-wrap: anywhere` cho tiêu đề và nội dung do người dùng nhập.
- **Trung bình · Thanh trên cùng xuống hai dòng** ("Toàn hệ thống · INT1006") và nhãn thanh điều hướng dưới bị ngắt ("Cấu hình LLM"). Sửa: rút gọn còn mã lớp trên điện thoại; nhãn nav dưới tối đa một dòng, dùng tên ngắn ("LLM").
- **Trung bình · Panel thụt hai lớp trên điện thoại** (lề trang cộng padding Panel), làm mất khoảng 40px chiều ngang. Sửa: trên ≤640px, nội dung chạm lề trang 20px, không có khung.
- **Trung bình · Tab bị cắt không có dấu hiệu cuộn** (Người dùng: "Si…"). Sửa: thêm vùng mờ ở mép phải hoặc cho tab xuống dòng.
- **Thấp · Nút hành động của hàng xuống dòng riêng và thụt lề khác nhau giữa các hàng** (Hôm nay của giảng viên trên điện thoại). Sửa: cả hàng là vùng bấm như ở phần Thành phần.

### Ngôn từ và định dạng

- **Cao · Sinh viên thấy thuật ngữ AI.** Chi tiết Hỏi đáp của sinh viên hiện "AI · Chờ xác nhận". DESIGN.md quy định sinh viên không thấy thuật ngữ AI. Sửa: đổi thành "Trả lời tự động · đang chờ giảng viên xem" hoặc theo cách gọi đã thống nhất.
- **Trung bình · Lẫn tiếng Anh và mã thô:** Thread, Test kết nối (chỗ khác lại là "Kiểm tra kết nối"), p95, Token, placeholder "llm\_request", "quy-che", mã hành động trong Nhật ký (participation, create, "points, student\_id, type"). Sửa: một bảng tên hiển thị cho mọi mã; dùng một cách gọi thống nhất.
- **Trung bình · Định dạng ngày giờ không đồng nhất:** "Chủ Nhật, 13/12" và "Chủ nhật, 23:39 13/12", "23:33:30 13-12" ở Nhật ký, ô ngày dạng "mm/dd/yyyy" ở Cài đặt lớp. Sửa: một hàm định dạng chung, ví dụ "CN 13/12 · 23:39", và dùng ô chọn ngày theo kiểu Việt Nam (dd/mm/yyyy).
- **Thấp · Placeholder ghi tên trường khác:** "imap.ptit.edu.vn", "Ví dụ ptit.edu.vn". Sửa: dùng tên miền của HUST hoặc ví dụ trung tính.

## Theo màn: khung ứng dụng, trang công khai và đăng nhập

### Khung ứng dụng (thanh bên, thanh trên cùng)

- **Trung bình · Thanh bên của giảng viên dài và dày.** 17 mục trong 5 nhóm, chữ 14px, nhãn nhóm 12px. Mục đang chọn có nền hồng và vạch đỏ ở mép trái. Sửa: nền thanh bên #F5F4ED (hơi tối hơn nền trang), mục đang chọn nền #EAE8DF chữ `--ep-ink`, bỏ vạch đỏ; chuyển nhóm "Hệ thống" (Quan sát AI, Cấu hình LLM, Tích hợp) xuống một mục "Cài đặt" ở đáy. Ảnh: [`teacher__home__desktop`](anh/teacher__home__desktop.webp).
- **Thấp · Logo hai màu "Edu" đen, "Pilot" đỏ** là điểm đỏ thường trực trên mọi màn. Nếu giữ đỏ HUST, đây nên là nơi duy nhất có đỏ.
- **Thấp · Thanh trên cùng** có ô tìm kiếm, chuông và menu tài khoản ổn; huy hiệu số trên chuông màu đỏ có thể đổi sang `--ep-accent`.

### Trang giới thiệu

- **Cao · Nhịp nền quá nhiều.** Trang xen kẽ nền trắng, dải hồng và một dải đen đặc ("AI không thấy họ tên và MSSV"), cộng 9 mục nối tiếp. Sửa: một nền ngà xuyên suốt, tối đa một dải #F0EEE6 để nhấn; bỏ dải đen.
- **Trung bình · Tiêu đề hero dùng gạch chân đỏ-vàng.** Sửa: tiêu đề serif 48–56px, không trang trí; một nút chính màu mực.
- **Trung bình · Ảnh chụp sản phẩm quá nhỏ và quá nhiều** (4 ảnh chụp thu nhỏ cùng một kiểu). Sửa: một ảnh lớn, sắc nét, bo 12px, viền mảnh, không bóng.
- **Trung bình · Lưới 8 thẻ tính năng** có viền từng thẻ trên nền hồng. Sửa: lưới không viền, mỗi mục có biểu tượng mảnh, tiêu đề 16px/500, mô tả 14px màu `--ep-ink-2`.
- **Thấp · Mục "Dựng để chạy cho cả học phần"** nói PostgreSQL, Redis, go-judge, p95. Đây là ngôn ngữ của dev, không phải của giảng viên. Sửa: chuyển thành lợi ích ("chạy ổn cho lớp 300 sinh viên").
- Ảnh: [`anon__home__desktop`](anh/anon__home__desktop.webp), [`anon__home__mobile`](anh/anon__home__mobile.webp).

### Đăng nhập, Đăng ký, Quên mật khẩu

- **Trung bình · Biểu mẫu lệch trái.** Biểu mẫu nằm ở khoảng 1/3 bên trái, nửa phải trống, dòng trợ giúp trôi ở góc dưới trái. Sửa: căn giữa, rộng 400px, logo và tiêu đề serif căn giữa phía trên.
- **Trung bình · Thẻ có viền và bóng bọc biểu mẫu.** Sửa: biểu mẫu nằm thẳng trên nền ngà, ô nhập nền trắng cao 44px.
- **Cao · Nút "Đăng nhập" khi chưa nhập gì có nền hồng nhạt,** trông như lỗi hiển thị. Sửa: nút màu mực, rộng bằng biểu mẫu; có thể luôn bật và báo lỗi khi gửi.
- **Thấp · Hai liên kết gạch chân xếp dọc với khoảng cách lớn.** Sửa: "Quên mật khẩu?" đặt cạnh nhãn Mật khẩu, "Chưa có tài khoản? Đăng ký" đặt dưới nút, chữ 14px màu `--ep-ink-2`.
- Ảnh: [`anon__login__desktop`](anh/anon__login__desktop.webp), [`anon__register__desktop`](anh/anon__register__desktop.webp), [`anon__forgot-password__desktop`](anh/anon__forgot-password__desktop.webp).

## Theo màn: giảng viên và trợ giảng

Trợ giảng dùng các màn giống giảng viên (Hôm nay, Hộp thư, Điểm danh, Chấm bài), nên mọi phát hiện dưới đây áp dụng cho cả hai. Ảnh chụp với lớp 761987.

### Hôm nay

- **Cao · Kiểu hành động lẫn lộn** (xem phần Thành phần): nút đỏ đặc "Mở" ở mục đầu, các mục sau là "Mở →" dạng chữ. Chữ "Mở" không nói sẽ mở gì. Sửa: cả hàng bấm được; mục gấp nhất có nút phụ có tên rõ.
- **Trung bình · Chín mục cùng một trọng lượng.** Nhóm "Gấp", "Hôm nay", "Khi rảnh" chỉ khác nhau ở nhãn 12px. Sửa: nhãn nhóm 14px/500, khoảng cách giữa nhóm 32px; mục "Gấp" có chấm `--ep-red`, các nhóm khác không chấm.
- **Trung bình · Hai cột đều có khung.** Cột phải "Lớp cần chú ý" và "Sắp tới" là một thẻ có viền riêng. Sửa: bỏ khung cả hai cột; cột phải nền `--ep-surface-subtle` bo 12px nếu muốn tách.
- **Thấp · Mô tả dùng chuỗi mũi tên** ("chia sẻ mã lớp → tải quy chế môn học → …") và chữ "Thread". Sửa: danh sách bước có dấu tiến độ (3/4), đổi "Thread" thành "câu hỏi".
- Ảnh: [`teacher__home__desktop`](anh/teacher__home__desktop.webp), [`teacher__home__mobile`](anh/teacher__home__mobile.webp), [`ta__home__desktop`](anh/ta__home__desktop.webp).

### Hộp thư hỗ trợ

- **Trung bình · Trạng thái rỗng là một dòng giữa khung lớn;** bộ lọc phân đoạn có mục đen. Sửa: tab gạch chân; trạng thái rỗng "Không còn câu hỏi nào đang chờ. Câu hỏi mới sẽ hiện ở đây." căn trái. Ảnh: [`teacher__inbox__desktop`](anh/teacher__inbox__desktop.webp), [`ta__inbox__desktop`](anh/ta__inbox__desktop.webp).

### Sinh viên

- **Cao · Bảng trong khung có cuộn riêng.** Chỉ thấy khoảng 11 hàng, hàng cuối bị cắt, bên dưới trang trống. Sửa: bảng cuộn cùng trang, đầu bảng dính.
- **Trung bình · Cột số khó hiểu:** "0 · 0,00" (Phát biểu), "100 phút · 0 câu hỏi". Cột "Rủi ro" trống. Sửa: tách thành cột có đơn vị rõ ("Số lần", "Điểm cộng"), căn phải số; "Rủi ro" chỉ hiện huy hiệu khi có.
- **Thấp · Chip lọc nhanh nằm tách xa ô tìm.** Sửa: đặt chip ngay sau ô tìm trên cùng một hàng. Ảnh: [`teacher__students__desktop`](anh/teacher__students__desktop.webp).

### Điểm danh

- **Cao · Ô chọn quá nhỏ và bảng cuộn riêng.** 97 vùng bấm dưới 32px; bảng cả lớp nằm trong một khung cao cố định. Sửa: mỗi ô trạng thái là vùng bấm 40×40px; bảng cuộn cùng trang; thanh "Lưu điểm danh" dính đáy như trên điện thoại (bản điện thoại đã làm tốt điều này).
- **Trung bình · Phím tắt hiện thành huy hiệu trong đầu cột** (1, 2, 3, 4, P). Sửa: chuyển vào tooltip hoặc một dòng chú thích dưới bảng.
- **Trung bình · Hai nút cạnh tranh** "Mở điểm danh" và "Lưu điểm danh" (đỏ). Sửa: một nút chính theo trạng thái buổi.
- Ảnh: [`teacher__attendance__desktop`](anh/teacher__attendance__desktop.webp), [`teacher__attendance__mobile`](anh/teacher__attendance__mobile.webp), [`ta__attendance__desktop`](anh/ta__attendance__desktop.webp).

### Sổ điểm và Công thức điểm

- **Trung bình · Cảnh báo vàng và trạng thái rỗng nói cùng một ý** ("Công thức điểm chưa xác nhận" và "Chưa có công thức điểm"), có 3 nút dẫn đến cùng việc. Nút "Chốt điểm" vô hiệu màu hồng. Sửa: một trạng thái rỗng có một nút "Thiết lập công thức"; ẩn "Chốt điểm" cho đến khi có công thức. Ảnh: [`teacher__gradebook__desktop`](anh/teacher__gradebook__desktop.webp), [`teacher__gradebook_scheme__desktop`](anh/teacher__gradebook_scheme__desktop.webp).

### Chấm bài và Bài tập

- **Trung bình · Hàng bài tập không có dấu hiệu bấm được** (không có liên kết, không mũi tên). "Đã công bố" màu xanh lặp ở mọi hàng. Sửa: cả hàng là liên kết có `›`; trạng thái chỉ hiện khi khác "Đã công bố". Ảnh: [`teacher__grading__desktop`](anh/teacher__grading__desktop.webp), [`teacher__assignments__desktop`](anh/teacher__assignments__desktop.webp).

### Ngân hàng câu hỏi

- **Trung bình · Sáu bộ lọc dạng ô chọn trải ngang** chiếm một hàng riêng; bảng dày với chữ meta xám 12px ("Chưa phân loại", "Một đáp án", "Vừa", "Trích từ đề") lặp ở mọi hàng. Sửa: ô tìm cộng nút "Bộ lọc" mở ngăn kéo; bộ lọc đang áp dụng hiện thành chip; cột meta 14px màu `--ep-ink-2`. 21 vùng bấm nhỏ (ô chọn). Ảnh: [`teacher__questions__desktop`](anh/teacher__questions__desktop.webp).

### Bài thi

- **Trung bình · Cột hẹp căn giữa** trong khi Chấm bài và Ngân hàng câu hỏi trải rộng. Sửa: dùng độ rộng trang làm việc. "Xem kết quả" dạng chữ trôi bên phải: thay bằng cả hàng bấm được. Định dạng "Chủ nhật, 23:39 13/12" khác chỗ khác. Ảnh: [`teacher__exams__desktop`](anh/teacher__exams__desktop.webp).

### Hỏi đáp công khai

- **Trung bình · Ô lọc "Chủ đề" có placeholder là mã "quy-che".** Sửa: ô chọn với tên chủ đề. Danh sách không có đường giới hạn số dòng và ngắt từ cho tiêu đề và trích đoạn: thêm `line-clamp: 2` và `overflow-wrap: anywhere`. (Nội dung lỗi ký tự trong ảnh là do môi trường thử, xem phần Giới hạn.) Ảnh: [`teacher__threads__desktop`](anh/teacher__threads__desktop.webp).

### Tài liệu

- **Trung bình · Hai khung xếp chồng** (khung tải lên và lọc, khung bảng) cộng nút đỏ "Tải tài liệu lên" trùng với vùng kéo thả. Sửa: bỏ nút đỏ hoặc bỏ vùng kéo thả cố định (cho phép thả vào cả trang).
- **Trung bình · Mỗi hàng có một ô chọn loại và hai công tắc,** trông như biểu mẫu chứ không phải danh sách; công tắc vô hiệu rất nhạt. Sửa: hiện loại và quyền dạng chữ, sửa trong menu "…" hoặc khi mở hàng. Ảnh: [`teacher__documents__desktop`](anh/teacher__documents__desktop.webp).

### Lịch

- **Thấp · Cột hôm nay nền hồng,** sự kiện chữ nhỏ bị cắt ("Phân tích một v…"), ba nút ở đầu trang. Sửa: cột hôm nay đánh dấu bằng ngày màu nhấn trong vòng tròn; sự kiện 13px tối đa 2 dòng; gộp "Thêm vào lịch" và "Thêm sự kiện" thành một menu. Ảnh: [`teacher__calendar__desktop`](anh/teacher__calendar__desktop.webp).

### Lỗ hổng kiến thức và Số liệu lớp học

- **Điểm tốt để giữ:** Số liệu lớp học mở mỗi mục bằng một câu tóm tắt rồi mới đến biểu đồ. Đây là cách Claude trình bày và nên làm mẫu cho các trang khác.
- **Thấp · Sửa nhỏ:** bỏ khung quanh từng mục; tiêu đề mục serif 20px; thanh biểu đồ nâu đậm đổi sang `--ep-ink-2`, thanh "Bảo vệ thông tin cá nhân" màu cam giữ làm màu nhấn duy nhất. Lỗ hổng kiến thức chỉ có trạng thái rỗng với bộ chọn đen: áp quy tắc trạng thái rỗng. Ảnh: [`teacher__analytics__desktop`](anh/teacher__analytics__desktop.webp), [`teacher__insights__desktop`](anh/teacher__insights__desktop.webp).

### Thành viên lớp và Mã, cài đặt tham gia

- **Trung bình · Cột "Vào lớp" lặp "Danh sách lớp" ở cả 30 hàng.** Sửa: chỉ hiện khi khác nguồn mặc định, hoặc bỏ cột.
- **Cao · Cài đặt lớp có hai cách lưu lẫn lộn.** Chỉ mục "Cài đặt tham gia" có nút đỏ "Lưu cài đặt"; các thanh trượt và công tắc khác không nói rõ là đã tự lưu hay chưa. Sửa: một cách duy nhất, nên là tự lưu kèm thông báo nhỏ "Đã lưu".
- **Trung bình · Công tắc không thẳng cột, thanh trượt đỏ, ô ngày "mm/dd/yyyy", placeholder "ptit.edu.vn".** Sửa theo phần Thành phần và Ngôn từ.
- Ảnh: [`teacher__class_members__desktop`](anh/teacher__class_members__desktop.webp), [`teacher__class_settings__desktop`](anh/teacher__class_settings__desktop.webp).

### Quan sát AI, Cấu hình LLM, Tích hợp (bản của giảng viên)

Giống bản của quản trị, xem phần Quản trị. Ảnh: [`teacher__observability__desktop`](anh/teacher__observability__desktop.webp), [`teacher__settings_llm__desktop`](anh/teacher__settings_llm__desktop.webp), [`teacher__settings_integrations__desktop`](anh/teacher__settings_integrations__desktop.webp).

## Theo màn: sinh viên

Sinh viên là nơi nên giống Claude nhất: ít mục, nhiều chữ để đọc, một khung chat. Hiện các màn này đã gọn nhưng vẫn mang đủ lỗi token (đỏ, hồng, khung, chữ nhỏ).

### Hôm nay (sinh viên đã vào lớp và sinh viên mới)

- **Trung bình · Cột hẹp căn giữa, lời chào nhỏ.** "Chào Uyên" 28px đậm, sau đó là các khung có viền. Sửa: lời chào serif 30px weight 500; cột 720px căn trái theo lề nội dung; "Việc nên làm tiếp" là một dòng nổi bật không khung.
- **Trung bình · Chấm thừa:** mỗi buổi học có chấm đầu dòng và thêm chấm trạng thái "Đã xong" / "Sắp tới". Sửa: bỏ chấm đầu dòng, trạng thái dạng chữ phụ.
- **Trung bình · Sinh viên mới: ô nhập mã có placeholder là một mã thật ("AN7K2MQ")** trông như đã điền sẵn; nút "Tiếp tục" vô hiệu màu hồng. Sửa: placeholder "Ví dụ: ABC1234" hoặc bỏ; nút màu mực. Đây là màn đầu tiên sinh viên thấy, nên dành thêm một câu giải thích lấy mã ở đâu.
- Ảnh: [`student__home__desktop`](anh/student__home__desktop.webp), [`student__home__mobile`](anh/student__home__mobile.webp), [`newstudent__home__desktop`](anh/newstudent__home__desktop.webp).

### Chat riêng

- **Cao · Khung chat chưa theo mẫu chat của Claude.** Toàn bộ nằm trong một khung viền có cột "Phiên trước"; nút "Gửi" vô hiệu màu hồng; nhiều khoảng trống phía dưới. Cập nhật: sau lúc chụp, PR #33 trên main đã cho ô soạn tin có viền và gom tin nhắn cùng ô soạn vào một cột giữa rộng tối đa 820px; phần còn lại là khung ngoài, nút Gửi màu hồng và bố cục khi chưa có tin. Sửa: bỏ khung ngoài; cột phiên trước dùng nền `--ep-surface-subtle`; khi chưa có tin, lời chào serif và ô soạn tin nằm giữa màn, rộng 680px, bo 16px, viền mảnh, nền trắng, nút Gửi tròn màu `--ep-accent` ở góc phải; khi đã có tin, ô soạn tin dính đáy.
- **Trung bình · Gợi ý câu hỏi là danh sách chữ có đường kẻ.** Sửa: chip bo 8px, viền mảnh, đặt dưới ô soạn tin.
- **Giữ:** dòng "Phiên chat này chỉ bạn đọc được." rất tốt; đặt ngay dưới ô soạn tin, 13px màu `--ep-ink-3`.
- Ảnh: [`student__chat__desktop`](anh/student__chat__desktop.webp), [`student__chat__mobile`](anh/student__chat__mobile.webp).

### Hỏi đáp công khai (danh sách và chi tiết)

- **Cao · Tiêu đề dài tràn ngang trang** (xem phần Responsive).
- **Cao · Nhãn "AI · Chờ xác nhận"** trên câu trả lời (xem phần Ngôn từ).
- **Trung bình · Câu hỏi và câu trả lời là hai khung viền xếp chồng;** nút "Đăng" bình luận vô hiệu màu hồng. Sửa: câu hỏi là nội dung trang; câu trả lời cách bằng đường kẻ; nguồn tham khảo dạng chip nhỏ. Ảnh: [`student__threads__desktop`](anh/student__threads__desktop.webp), [`student__threads_01a27040-…__desktop`](anh/student__threads_01a27040-8d0f-7112-a5ac-ff9063067274__desktop.webp).

### Bài tập (danh sách và chi tiết)

- **Trung bình · Danh sách:** nút đỏ "Nộp bài" và nút viền "Nộp lại" cùng cấp với tiêu đề. Sửa: cả hàng bấm được, hạn nộp nổi bật hơn ("còn 7 ngày" 14px/500).
- **Trung bình · Chi tiết:** dòng thông tin dài nối bằng dấu chấm ("Loại · Thang điểm · Hạn nộp · Nộp muộn…"); đề bài 14px; vùng thả tệp nền hồng; nút "Nộp bài" vô hiệu hồng; chữ "Chưa nộp" trôi dưới nút. Sửa: thông tin thành lưới 2 cột (nhãn / giá trị); đề bài 16px dòng 26px; vùng thả tệp viền nét đứt `--ep-border-strong` nền trong suốt; trạng thái nộp đặt cạnh tiêu đề mục "Bài nộp của bạn". Ảnh: [`student__assignments__desktop`](anh/student__assignments__desktop.webp), [`student__assignments_01a2703d-…__desktop`](anh/student__assignments_01a2703d-e963-7c98-ba83-090c3e02ced9__desktop.webp).

### Luyện đề

- **Cao · 13 nút "Luyện 10 câu" giống hệt nhau,** 5 nút vô hiệu màu hồng, cộng nút đỏ "Luyện 10 câu" ở mục đề xuất. Sửa: mỗi chủ đề là một hàng bấm được (tên, số câu, `›`); chỉ mục đề xuất có nút chính. Chủ đề ít câu ghi "Đang có 4 câu" thay vì nút vô hiệu.
- **Thấp · "Lượt gần đây"** nên là bảng nhỏ 3 cột (Chủ đề, Kết quả, Ngày) thay vì danh sách 3 dòng mỗi mục. Ảnh: [`student__practice__desktop`](anh/student__practice__desktop.webp), [`student__practice_history__desktop`](anh/student__practice_history__desktop.webp).

### Bài thi

- **Trung bình · Thông tin mâu thuẫn:** "Bạn không làm bài này" nằm ngay trên "Đã có điểm". Sửa: bài không làm ghi "Bỏ lỡ · 0 điểm" (hoặc theo quy định), mờ hơn các bài đã làm; điểm "8,00 / 10,00" đặt bên phải 16px/500. Ảnh: [`student__exams__desktop`](anh/student__exams__desktop.webp).

### Điểm danh

- **Trung bình · Lớp không dùng điểm danh bằng mã vẫn có mục "Điểm danh" trên thanh bên,** bấm vào chỉ thấy một dòng "Lớp này không điểm danh bằng mã." Sửa: ẩn mục khi lớp tắt tính năng. Ảnh: [`student__checkin__desktop`](anh/student__checkin__desktop.webp).

### Thư viện

- **Trung bình · Ô tìm tự focus khi vào trang nên hiện viền đỏ ngay,** trông như lỗi. Sửa: đổi màu vòng focus (phần Khả năng tiếp cận); không tự focus trên điện thoại.
- **Thấp · Nhãn "PDF" xám và nút "Xem" lặp ở mọi hàng.** Sửa: biểu tượng tệp nhỏ, cả hàng bấm để xem. Ảnh: [`student__library__desktop`](anh/student__library__desktop.webp), [`student__library_01a27048-…__desktop`](anh/student__library_01a27048-df77-761f-93af-fb0eeb984b91__desktop.webp).

### Kết quả của tôi và Tài khoản

- **Thấp · Kết quả của tôi đã theo hướng tốt** (câu tóm tắt trước, chi tiết sau). Sửa nhỏ: bỏ khung từng mục; bỏ dấu chấm thừa ở câu tóm tắt ("+0,50."); biểu đồ thời gian học có trục 0–150 nhưng mọi điểm bằng nhau, nên hiện một câu thay cho biểu đồ khi dữ liệu không đổi.
- **Trung bình · Tài khoản và bảo mật liệt kê 11 dòng "Trình duyệt khác"** giống nhau. Sửa: gộp thiết bị trùng, hiện 3 dòng mới nhất và "Xem tất cả"; "Đăng xuất mọi thiết bị khác" là nút phụ chữ đỏ. Các công tắc đã thẳng cột, đây là mẫu nên dùng cho Cài đặt lớp. Ảnh: [`student__me__desktop`](anh/student__me__desktop.webp), [`student__settings__desktop`](anh/student__settings__desktop.webp).

## Theo màn: quản trị

### Hôm nay

- **Trung bình · Trạng thái rỗng kép.** Tiêu đề đã nói không có việc, bên dưới lại là một khung lớn "Hệ thống đang vận hành bình thường". Sửa: giữ tiêu đề, thay khung bằng 3–4 chỉ số sức khoẻ hệ thống dạng số lớn (yêu cầu 24 giờ, tỉ lệ lỗi, chi phí) hoặc bỏ hẳn. Ảnh: [`admin__home__desktop`](anh/admin__home__desktop.webp).

### Quan sát AI

- **Cao · Mọi mục bọc Panel viền và bóng,** trang dài gần 4.000px. Sửa: bỏ khung; tách mục bằng tiêu đề 20px và khoảng cách 48px.
- **Cao · Chỉ số "24 giờ qua" là một chuỗi chữ** ("22 yêu cầu · p95 2 s · lỗi 0% …"). Sửa: hàng 4 ô số, mỗi ô có số 28px/500 và nhãn 13px bên dưới ("Yêu cầu", "Thời gian phản hồi 95%", "Tỉ lệ lỗi", "Chi phí").
- **Trung bình · Bộ lọc (2 bộ chọn phân đoạn và 1 ô chọn) xếp lệch cạnh tiêu đề "Yêu cầu".** Sửa: một hàng bộ lọc riêng dưới tiêu đề, căn trái.
- **Trung bình · Đầu bảng hồng, khung rỗng lớn "Chưa có lời gọi nào", nút "Xem thêm" cuối bảng dài.** Sửa theo phần Bảng và Trạng thái rỗng; dùng phân trang hoặc tải thêm khi cuộn.
- Ảnh: [`admin__observability__desktop`](anh/admin__observability__desktop.webp), [`admin__observability__mobile`](anh/admin__observability__mobile.webp).

### Lớp học

- **Thấp · Ổn.** Chỉ cần bỏ nền hồng ở đầu bảng. Ảnh: [`admin__admin_courses__desktop`](anh/admin__admin_courses__desktop.webp).

### Người dùng

- **Trung bình · Trạng thái xanh "Đang dùng" lặp ở mọi hàng.** Sửa: chỉ hiện huy hiệu cho tài khoản bị khoá, chờ xác minh.
- **Thấp · Nhãn ô tìm không thẳng hàng với tab.** Sửa: tab ở trên, ô tìm ngay dưới, không nhãn (dùng placeholder và `aria-label`).
- **Trung bình · Trên điện thoại:** tab bị cắt ("Si…"), menu "…" xuống dòng riêng và lệch giữa các hàng, tiền tố "Email:" và "Vai trò:" thừa. Sửa: hàng hai dòng (tên / email · vai trò), menu "…" cố định góc phải trên.
- Ảnh: [`admin__admin_users__desktop`](anh/admin__admin_users__desktop.webp), [`admin__admin_users__mobile`](anh/admin__admin_users__mobile.webp).

### Nhật ký

- **Cao · Hiện mã thô không dịch** (participation, create, "points, student\_id, type") bằng chữ đơn cách. Sửa: câu mô tả bằng tiếng Việt ("TS. Lê Thu Hà ghi điểm cộng cho Nguyễn An"), chi tiết kỹ thuật mở rộng khi bấm.
- **Trung bình · Giờ "23:33:30 13-12" và placeholder ô lọc "llm\_request".** Sửa: định dạng chung; ô lọc chọn từ danh sách có tên tiếng Việt.
- **Trung bình · Các hàng giống hệt nhau không được gộp;** 33 vùng bấm nhỏ. Sửa: gộp hàng liên tiếp cùng người cùng hành động ("… và 12 lần tương tự"). Ảnh: [`admin__admin_audit__desktop`](anh/admin__admin_audit__desktop.webp).

### Cấu hình LLM

- **Cao · Thẻ trong thẻ ở "Kết nối nhà cung cấp"** và nút "Thêm nhà cung cấp" lặp trong khung rỗng lớn. Sửa: một danh sách phẳng; khi rỗng chỉ một câu và một nút.
- **Trung bình · "Chuỗi dự phòng" lặp "Mặc định máy chủ" 6 lần.** Sửa: hiện một dòng "Tất cả tác vụ dùng mặc định máy chủ" và chỉ liệt kê tác vụ nào khác mặc định.
- **Trung bình · Hàng "Quyết định nhanh" lệch:** chấm trạng thái, công tắc và nút chữ không cùng cột. Sửa: dùng `SettingRow`.
- **Trung bình · Lẫn tiếng Anh** ("Test kết nối", p95, Token); nút "Đổi hạn mức" đứng một mình. Sửa: "Kiểm tra kết nối"; đặt "Đổi hạn mức" cạnh con số hạn mức. Ảnh: [`admin__settings_llm__desktop`](anh/admin__settings_llm__desktop.webp).

### Tích hợp

- **Trung bình · Cột đọc hẹp khác các trang cài đặt khác;** "Lưu" là nút phụ nhỏ 30px; "Bật" nằm xa công tắc; nút vô hiệu hồng; placeholder "imap.ptit.edu.vn". Sửa: cùng độ rộng 720px với mọi trang cài đặt; nút "Lưu" chính màu mực 36px; `SettingRow`. Ảnh: [`admin__settings_integrations__desktop`](anh/admin__settings_integrations__desktop.webp).

### Quản trị trên điện thoại

- **Trung bình · Thanh trên cùng xuống hai dòng** ("Toàn hệ thống · INT1006"), nhãn nav dưới "Cấu hình LLM" bị ngắt, chỉ số dạng chuỗi chữ xuống dòng vụn. Sửa theo phần Responsive. Ảnh: [`admin__admin_audit__mobile`](anh/admin__admin_audit__mobile.webp) [`admin__admin_courses__mobile`](anh/admin__admin_courses__mobile.webp) [`admin__admin_users__mobile`](anh/admin__admin_users__mobile.webp) [`admin__home__mobile`](anh/admin__home__mobile.webp) [`admin__observability__mobile`](anh/admin__observability__mobile.webp) [`admin__settings_integrations__mobile`](anh/admin__settings_integrations__mobile.webp) [`admin__settings_llm__mobile`](anh/admin__settings_llm__mobile.webp).

## Màn chưa xem được và giới hạn môi trường

Môi trường thử không chạy được vài dịch vụ phụ, nên một số màn chưa xem hoặc chỉ xem được với dữ liệu thiếu. Dev nên tự rà lại các màn này theo chuẩn ở trên.

| Màn | Tình trạng | Lý do |
| --- | --- | --- |
| Bài thi lập trình (C/C++) và màn chấm code | Chưa xem | Sandbox go-judge không chạy được trong máy thử, câu hỏi code không qua bước kiểm tra nên bài thi code ở trạng thái Nháp |
| Màn làm bài thi và xem kết quả chi tiết của sinh viên | Chưa xem | Trình chụp không tìm được liên kết đến trang chi tiết từ danh sách (nút mở bằng sự kiện, không phải liên kết) |
| Chi tiết sinh viên, chi tiết bài tập và màn chấm từng bài của giảng viên | Chưa xem | Cùng lý do: hàng bảng không phải liên kết. Đây cũng là một phát hiện: hàng bấm được nên là thẻ `<a>` để mở tab mới và để trình đọc màn hình nhận ra |
| Sổ điểm có dữ liệu | Chỉ thấy trạng thái rỗng | Bước trích công thức điểm từ quy chế bị lỗi trong máy thử |
| Nội dung Hỏi đáp công khai | Xem được bố cục, nội dung lỗi ký tự | Dịch vụ đọc PDF (docling) bị chặn tải về, phải thay bằng bản giả lập; vài tài liệu được nạp bằng chữ rác. Lỗi ký tự trong ảnh không phải lỗi UI |
| Lỗ hổng kiến thức có báo cáo | Chỉ thấy trạng thái rỗng | Chưa tạo báo cáo vì LLM là bản giả |
| Màn chiếu điểm danh lên máy chiếu, màn nhập mã điểm danh của sinh viên khi đang mở | Chưa xem | Lớp có dữ liệu mẫu không bật điểm danh bằng mã |
| Hộp thoại, menu "…", thông báo nổi, trạng thái đang tải và lỗi | Chưa xem có hệ thống | Chỉ chụp màn ở trạng thái đã tải xong; các quy tắc chung ở phần Chuẩn thiết kế vẫn áp dụng |

Dữ liệu mẫu khác với dữ liệu thật, nên số lượng hàng và độ dài trang trong ảnh chỉ để minh hoạ. Các phát hiện về token, thành phần và bố cục không phụ thuộc dữ liệu.

## Thứ tự sửa đề xuất và ảnh chụp

### Thứ tự sửa

1. **Đợt 1, token (một PR nhỏ, ảnh hưởng toàn bộ):** đổi giá trị trong `tokens.css` theo phần Chuẩn thiết kế (nền ngà, nền phụ trung tính, bỏ bóng tĩnh, thêm `--ep-accent`, đổi vòng focus, thang chữ và độ đậm, bo góc); thêm font serif cho tiêu đề. Cập nhật DESIGN.md cùng lúc.
2. **Đợt 2, thành phần dùng chung:** `Button` (nút chính màu mực, nút vô hiệu), `Panel variant="plain"`, bảng không cuộn riêng, hàng danh sách bấm được, `SettingRow`, `EmptyState`, bộ chọn phân đoạn, hàm định dạng ngày giờ.
3. **Đợt 3, lỗi mức Cao theo màn:** tràn ngang ở Hỏi đáp, nhãn AI cho sinh viên, `nested-interactive` ở Chấm bài trên điện thoại, ô chọn Điểm danh, Luyện đề, khung Chat riêng, Cài đặt lớp, Nhật ký.
4. **Đợt 4, thống nhất bố cục:** hai độ rộng trang, thanh bên, ngôn từ.
5. **Đợt 5, trang giới thiệu và đăng nhập,** sau khi giao diện ứng dụng đã ổn, để ảnh chụp trên landing khớp với giao diện mới.

Sau mỗi đợt, chạy lại `scripts/ui-antipatterns.sh` và chụp lại các màn trong danh sách ảnh để so trước/sau.

### Ảnh chụp

Tên ảnh có dạng `<vai>__<đường dẫn>__<desktop|mobile>.png`. Vai: `anon` (chưa đăng nhập), `student`, `newstudent`, `teacher`, `ta`, `admin`. Bản máy tính rộng 1440px, bản điện thoại 390px (độ nét gấp đôi). 61 ảnh được nhắc trong tài liệu nằm ở thư mục [`anh/`](anh/), đã thu nhỏ (bản máy tính rộng 960px, bản điện thoại 390px) và lưu dạng WebP.
