# FEAT-ui-refresh: Sửa giao diện theo bản đánh giá (Sprint 11.5)

Phiên bản 0.2 (M2) · 2026-12-14 · Trạng thái: **DRAFT**, chờ PM duyệt. **Chưa code.**
Nguồn: `docs/ui-review/README.md` + 61 ảnh (PR #39, đã merge), kiểm lại với `main` @ `49333eca`.
PM duyệt M1 ngày 14/12: Q-UI-1…10 theo đề xuất, Q-UI-11 theo đề xuất kèm điều kiện. Đi kèm: `SRS.md` (bảng truy vết, token, thành phần, từng màn), `docs/sprints/11.5/plan.md` (M4).

## 1. Mục tiêu

Giao diện yên hơn, dễ đọc hơn, một cách làm cho một việc: đỏ chỉ ở nút chính và việc khẩn, chữ to hơn, bớt khung, hàng nào bấm được thì nhìn là biết.

**Ngoài phạm vi:** đổi API, migration, đổi luồng nghiệp vụ (D6). Việc cần backend được tách riêng ở mục 4.

## 2. Quyết định của PM áp cho cả sprint

| Mã | Quyết định |
| --- | --- |
| D1 | Đỏ `#CE1628` chỉ cho logo, **nút chính**, việc khẩn / lỗi / xoá. Bỏ đỏ ở thanh trượt, công tắc, chấm thường, liên kết, vòng focus, nhãn, vạch nav. Không dùng `#C96442`, không chép bảng màu của Claude. Bỏ nền ánh hồng, thay bằng xám trung tính; nền trang giữ trắng. Màu nút chính đi qua **một token riêng** |
| D2 | Một họ chữ Be Vietnam Pro, không serif. Thân bài 16, phụ 14, meta 13; không dùng 12 cho chữ cần đọc. Chỉ 400 / 500 / 600 |
| D3 | Mỗi vùng tối đa một Panel, không bóng ở bề mặt tĩnh, không lồng khung, bảng không cuộn riêng, đầu bảng dính. Ở ≤ 640 px bỏ khung, nội dung chạm lề (xem Q-UI-3) |
| D4 | **Bản sửa 14/12 của chủ dự án.** Được thêm câu giải thích ở mức tối thiểu: chỉ khi thiếu câu đó người dùng không biết làm gì tiếp hoặc dễ làm sai. Mỗi màn tối đa **một** câu, một dòng ở 1440, nói việc cần làm. Trạng thái rỗng: một tiêu đề, một câu nếu thật cần, tối đa một nút. Tooltip giữ luật cũ, không icon Info. Mọi câu thêm mới nằm ở bảng SRS 2.4 để PM duyệt |
| D5 | Sinh viên không thấy chữ «AI» mang nghĩa kỹ thuật. Câu trả lời chờ duyệt ghi «Chờ giảng viên xác nhận» |
| D6 | Không đổi API, không migration, không đổi nghiệp vụ |

## 3. Kết quả kiểm bản đánh giá

Cách kiểm: đọc mã `main` và xem ảnh. **Chưa chạy ứng dụng, chưa chạy axe**; dev chụp ảnh «trước» ở mỗi PR.

| Kết quả | Số phát hiện |
| --- | :---: |
| Làm | 57 |
| Làm một phần, phần còn lại bỏ kèm lý do | 32 |
| Bỏ: kiểm thấy sai hoặc đã sửa | 3 |
| Bỏ: trái quyết định D1–D6 hoặc quyết định cũ còn hiệu lực | 6 |
| Cần PM quyết (mục 4) | 6 |
| **Tổng** | **104** |

Phát hiện **sai** đáng chú ý: công tắc không hề đỏ; ô điểm danh đã có vùng bấm 44 × 44 px (máy đếm đo `input` 20 px bên trong); biểu mẫu đăng nhập đã nằm giữa trang; nhãn nhóm ở Hôm nay đã 14 px; Thư viện đã không tự focus trên điện thoại; hàng chọn ở Người dùng đã có mép mờ báo cuộn.

**Hai lỗi bản đánh giá bỏ sót, BA thấy khi kiểm:**

| Mã | Lỗi | Bằng chứng | Mức |
| --- | --- | --- | --- |
| N-1 | `/analytics`, tab «Hoạt động» hiện **số liệu giả** cho lớp thật có mã 761987, 761988. Lớp khác thì rỗng. Giảng viên dễ tin là thật | `AnalyticsScreen.tsx:4` đọc `@/mock/analytics`; `myCourses.ts:80` ghép lớp thật với lớp mô phỏng theo mã | **Cao** |
| N-2 | Thành viên lớp, Người dùng, Lớp học (quản trị) chỉ hiện **30 dòng đầu**, không có cách xem tiếp. Sinh viên thứ 31 không tìm thấy nếu không gõ ô tìm | Ba màn truyền `pagination` nhưng `DataTable.tsx:164` chỉ chuyển nó cho bảng có `virtual`; `limit: 30` | **Cao** |

## 4. Câu cần PM quyết

**PM chốt 14/12: Q-UI-1…11 theo đề xuất.** Ghi thêm của PM: Q-UI-4, người trả lời ghi «Trợ lý AI» ở mọi nơi. Q-UI-5, đặc tả Sprint 12 đã sửa (`a28d1701`). Q-UI-6, danh sách chữ cũ → mới ở SRS 4.3. Q-UI-11, PR-15 chỉ merge khi chủ dự án đã xem ảnh trước / sau. Q-UI-1, Q-UI-2: dev làm ngay, trước sprint (SRS 2.5).

**Còn chờ PM:** Q-UI-12.

| Mã | Câu hỏi | Đề xuất của BA |
| --- | --- | --- |
| Q-UI-1 | N-1: làm gì với tab «Hoạt động» đang hiện số giả? | Sprint này **ẩn tab**, `/analytics` chỉ còn «Điểm thi» (dữ liệu thật). Nối API thật là việc riêng, cần backend. Nên ẩn sớm, không chờ sprint |
| Q-UI-2 | N-2: sửa ở PR-03 của sprint hay tách ra làm ngay? | **Tách, làm ngay**: ba tệp, thêm nút «Tải thêm» như Nhật ký đang có |
| Q-UI-3 | D3 ghi bỏ khung ở ≤ 640 px, trong khi mọi thành phần đang đổi bố cục ở < 720 px | Dùng **một mốc 720**. Giữ 640 thì khoảng 640–719 có bảng dạng danh sách nhưng vẫn có khung |
| Q-UI-4 | «Không chữ AI kỹ thuật» có cấm luôn chữ «AI» làm tên người trả lời không? Sprint 12 dùng `@AI`, «AI đang trả lời», «AI đã trả lời bạn» | **Không cấm tên «AI»**, vì sinh viên phải gõ `@AI`. Cấm từ kỹ thuật (độ tin cậy, mô hình, dự phòng…) và nhãn cụt «Chờ xác nhận». Ở Hỏi đáp và Chat đều ghi người trả lời là «Trợ lý AI» |
| Q-UI-5 | Sprint 12 đang ghi «Chờ xác nhận» cho cả hai phía (US-TH-05 AC1, US-TH-06 AC5, FLOWS F4). Sửa cho khớp D5? | Sinh viên thấy «Chờ giảng viên xác nhận»; giảng viên và trợ giảng vẫn thấy «Chờ xác nhận». **Sprint 11.5 làm trước**, Sprint 12 dùng lại. PM đồng ý thì BA sửa đặc tả Sprint 12 |
| Q-UI-6 | Chữ «Thread», «Threads», chuỗi mũi tên nằm ở **câu chữ do backend sinh** (`today/providers.go:279,347`, `crm/risk.go:183`, `decision/alert.go:93`, `mail/templates.go:136`) | Cho **một PR Go chỉ đổi chữ**, không đổi trường API. Nếu không, màn Hôm nay vẫn còn chữ «Thread» |
| Q-UI-7 | Ẩn mục «Điểm danh» của sinh viên khi lớp không điểm danh bằng mã? | **Không ẩn.** Quyết định P-11-137 cố ý giữ mục này; nav cũng không có dữ liệu để biết. Chỉ sửa trạng thái rỗng |
| Q-UI-8 | Thu nhóm «Hệ thống» của giảng viên vào một mục ở đáy? | **Không.** Thanh bên có 16 mục, vừa một màn 1440 × 900; thu lại thêm một lần bấm |
| Q-UI-9 | Quan sát AI: «24 giờ qua» đổi thành 4 ô số lớn? DESIGN và INTEGRATION (dòng 10) cấm tường KPI | Đổi chuỗi chữ thành **lưới nhãn / giá trị** (`DefinitionList`), chữ 16, không ô số 28 px. Cần sửa US-UX91-17 AC3 |
| Q-UI-10 | Nhật ký: «TS. A ghi điểm cộng cho B» và gộp hàng giống nhau | Sprint này **dịch mã sang tiếng Việt ở frontend** («Điểm cộng · Thêm»). Tên người bị tác động không có trong API; gộp khi phân trang dễ sai số đếm. Cả hai bỏ |
| Q-UI-11 | Trang giới thiệu: chủ dự án đã duyệt bản v2 (P-91). Được bỏ dải đen và viết lại mục kỹ thuật không? | Bỏ dải đen (thành nền xám), giữ 9 mục; mục kỹ thuật đổi sang lợi ích cho lớp học, số đo giữ nguyên. **Cần chủ dự án xem ảnh** trước khi merge PR-15 |

| Q-UI-12 | D3 ghi «bảng không cuộn riêng». Sổ điểm có nhiều cột, sửa trong ô, cần cả đầu bảng lẫn cột tên cùng dính | Cho **một ngoại lệ là Sổ điểm**. Trình duyệt không cho một bảng vừa cuộn ngang trong khung, vừa dính đầu bảng theo trang. Các bảng khác đều cuộn cùng trang |

## 5. Danh sách story

Tiêu chí nghiệm thu của từng story viết ở M3. «PR» là số thứ tự trong kế hoạch, không phải số PR trên GitHub.

| Story | Nội dung | PR |
| --- | --- | --- |
| US-UIR-00 | Đổi chữ do backend sinh (Go, không đổi API) | PR-00 |
| US-UIR-01 | Token màu, chữ, bo góc, bóng, vòng focus | PR-01 |
| US-UIR-02 | Nút, khung, bộ chọn phân đoạn, công tắc, dòng cài đặt, trạng thái rỗng, ngày giờ | PR-02 |
| US-UIR-03 | Bảng cuộn cùng trang, đầu bảng dính, hàng bấm được, tải thêm, hết `nested-interactive` | PR-03 |
| US-UIR-04 | Hỏi đáp công khai: hết tràn ngang, nhãn cho sinh viên, bớt khung | PR-04 |
| US-UIR-05 | Điểm danh | PR-05 |
| US-UIR-06 | Luyện đề | PR-06 |
| US-UIR-07 | Cài đặt lớp: một cách lưu | PR-07 |
| US-UIR-08 | Nhật ký đọc được bằng tiếng Việt | PR-08 |
| US-UIR-09 | Khung ứng dụng và Hôm nay của bốn vai | PR-09 |
| US-UIR-10 | Các màn còn lại của giảng viên và trợ giảng | PR-10 |
| US-UIR-11 | Các màn còn lại của sinh viên | PR-11 |
| US-UIR-12 | Các màn còn lại của quản trị | PR-12 |
| US-UIR-13 | Chat riêng (sau #40) | PR-13 |
| US-UIR-14 | Cấu hình LLM (sau #40) | PR-14 |
| US-UIR-15 | Đăng nhập và trang giới thiệu | PR-15 |
| US-UIR-16 | Dev chụp và rà các màn bản đánh giá chưa xem được | theo PR của màn đó |
