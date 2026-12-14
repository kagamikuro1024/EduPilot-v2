# FEAT-ui-refresh: Sửa giao diện theo bản đánh giá (Sprint 11.5)

Phiên bản 1.1 · 2026-12-14 · Trạng thái: **APPROVED (PM 14/12/2026). Chủ dự án cho code 14/12.** P-11-180 và P-11-183 áp theo SRS v1.1.
Nguồn: `docs/ui-review/README.md` + 61 ảnh (PR #39, đã merge). Mốc gốc `49333eca`; xem [plan mục 2](../../sprints/11.5/plan.md#2-soát-mã-trước-khi-code) để đối chiếu số dòng, tên tệp và phần đã có ở `main` @ `7973e9a8`.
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

**PM chốt 14/12: Q-UI-1…11 theo đề xuất.** Ghi thêm của PM: Q-UI-4, người trả lời ghi «Trợ lý AI» ở mọi nơi. Q-UI-5, đặc tả Sprint 12 đã sửa (`a28d1701`). Q-UI-6, danh sách chữ cũ → mới ở SRS 4.3. Q-UI-11, PR-15 chỉ merge khi chủ dự án đã xem ảnh trước / sau. Q-UI-1, Q-UI-2: dev làm ngay, trước sprint: N-1 ở #47, N-2 ở #48 (SRS 2.5).

**Cập nhật người duyệt Q-UI-11 (P-11-347):** PM duyệt ảnh trước/sau theo ủy quyền trước merge PR-15 và lưu để chủ dự án xem lại. Giữ thời điểm và nguồn ảnh theo K7.

**PM chốt tiếp 14/12: Q-UI-12 đồng ý** (Sổ điểm là ngoại lệ duy nhất của D3), **Q-UI-13, Q-UI-14 như cột đề xuất.** Không còn câu nào chờ ở mục này. Bảng tiêu chí cũ phải đổi (SRS 7.1) đã được chấp nhận cả 13 dòng: P-11-167…179.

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
| Q-UI-11 | Trang giới thiệu: chủ dự án đã duyệt bản v2 (P-91). Được bỏ dải đen và viết lại mục kỹ thuật không? | Bỏ dải đen (thành nền xám), giữ 9 mục. Chữ chốt và ba số ở khối thử tải theo P-11-210; video giữ nguyên. **PM duyệt ảnh trước/sau theo ủy quyền trước merge**, lưu cho chủ dự án xem lại (P-11-347). |
| Q-UI-12 | D3 ghi «bảng không cuộn riêng». Sổ điểm có nhiều cột, sửa trong ô, cần cả đầu bảng lẫn cột tên cùng dính | Cho **một ngoại lệ là Sổ điểm**. Trình duyệt không cho một bảng vừa cuộn ngang trong khung, vừa dính đầu bảng theo trang. Các bảng khác đều cuộn cùng trang |
| Q-UI-13 | Sprint 12 vẽ vạch đỏ 1 px ở bài mở từ chuông, với nghĩa «đang ở đâu». D1 bỏ nghĩa này | Đổi sang vạch mực. Đặc tả Sprint 12 đã sửa (`071ac199`) |
| Q-UI-14 | Nút tròn của Muộn, Vắng phép, Vắng ở Điểm danh giữ đỏ? | **Giữ**, theo US-UX91-12 |

## 5. Danh sách story

Tiêu chí nghiệm thu ở mục 6. «PR» là số thứ tự trong kế hoạch, không phải số PR trên GitHub.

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
| US-UIR-13 | Chat riêng (sau việc AI) | PR-13 |
| US-UIR-14 | Cấu hình LLM | PR-14 |
| US-UIR-15 | Đăng nhập và trang giới thiệu | PR-15 |
| US-UIR-16 | Dev chụp và rà các màn bản đánh giá chưa xem được | theo PR của màn đó |

## 6. Tiêu chí nghiệm thu

**Áp cho mọi story:** cổng của phần PR sửa theo [bảng G × PR](../../sprints/11.5/plan.md#bảng-g-theo-pr), không sinh vi phạm mới. PR-15 chạy đủ G1–G8 trên mọi màn thuộc sprint (P-11-186). Dưới đây chỉ ghi phần riêng. «Kiểm» là lệnh hoặc cách thử. Mã đối chiếu: `main` @ `49333eca`.

### US-UIR-00: Chữ do máy chủ sinh cũng theo bảng từ
Cỡ S · PR-00
- AC1. Given năm chuỗi ở SRS 4.3 When đổi Then đúng từng chữ cột «Mới»; không trường, khoá, mã lỗi nào đổi. Kiểm: `go test ./internal/{today,crm,decision,mail}/...`, contract test không đổi.
- AC2. Given lớp mới mở When giảng viên xem Hôm nay Then hàng thiết lập ghi «Xong 0/4 bước.» và vẫn mở được bốn bước.

### US-UIR-01: Màu, chữ, bóng đổi ở một nơi, cả ứng dụng đổi theo
Cỡ L · PR-01
- AC1. T1–T6 (SRS 3.5) đạt.
- AC2 (một token cho nút chính). Given đổi `--ep-primary` thành `var(--ep-ink)` When xem mọi màn Then chỉ nút chính và nút Gửi đổi màu.
- AC3 (đỏ đúng chỗ). Trong phần PR-01 sửa, mọi chỗ ở bảng «Bỏ» của 3.2 phải đổi đúng token, không thêm đỏ ngoài chỗ cho phép. Bật quét toàn kho ở PR-15 sau khi bỏ đỏ trang trí ở trang giới thiệu (P-11-187).
- AC4 (không đổi bố cục). Given ảnh trước và sau When so Then khác nhau về màu, cỡ và độ đậm chữ, bo góc, bóng; không khối nào đổi chỗ, đổi thứ tự hay biến mất. Chữ to hơn làm hàng cao hơn là đúng.

### US-UIR-02: Thành phần dùng chung một kiểu
Cỡ L · PR-02
- AC1. K1, K2, K7, K9, K10 đạt trên phần sửa; `/dev/ui` đủ trạng thái của thành phần đã đổi. Viền ô trống chưa focus đạt tương phản 3:1 ở 375 px theo 5.6.
- AC2 (rỗng). `EmptyState` căn trái, một tiêu đề, tối đa một nút. PR-02 dựng và kiểm `hint` ở `/dev/ui`; chỉ hai mã nội dung C-1 và C-2 được dùng cho `EmptyState.hint` trên màn người dùng. PR-09 và PR-11 áp vào các màn ở 5.8. Prop cùng tên ở thành phần khác không tính (P-11-215).
- AC3 (chưa có lớp). PR-02 sửa thành phần dùng chung theo 6.1. Từng PR của màn kiểm các trạng thái 6.1 trên màn đó.
- AC4 (ngày giờ). Cùng mục đích, cùng cách định dạng, kể cả khi máy ở múi giờ khác. `ExamTake` chỉ hiện giờ Việt Nam ở cảnh báo sắp đóng; lịch và hạn dùng `formatFull`, việc đã xảy ra dùng `formatWhen`, ngày lịch không dịch ngày. Kiểm theo 4.2.
- AC5 (không vỡ chỗ cũ). Xoá `bareMobile`, `barePanel`, `noDot` và `Switch.description`, gồm đường chuyển tiếp và nơi gọi trong PR-02. Khung chat bỏ hẳn ở PR-13. Không để lại prop vô tác dụng.
- AC6 (menu trong bảng). Tài liệu, Người dùng và Lớp học chỉ có một hàng: menu không bị khung cắt, tự lật khi thiếu chỗ. Mở và chọn bằng phím; Esc đóng và trả focus về nút mở (P-11-233).

### US-UIR-03: Hàng nào bấm được thì nhìn là biết, và bấm được bằng mọi cách
Cỡ L · PR-03
- AC1. K3, K4, K5, K6, K8 đạt.
- AC2 (Chấm bài trên điện thoại). PR-03 làm S10-5. Ở 390 px, quét axe trên `/grading?tab=assignments` và tab «Chưa khớp»: 0 lỗi `nested-interactive`. Tab Bài tập giữ liên kết sâu; tab «Chưa khớp» vẫn mở được tệp gốc. PR-10a chỉ soát lại (P-11-247).
- AC3 (trang 2). Bảng thường có 45 dòng, bấm «Tải thêm» để thấy dòng 31–45 mà không mất vị trí cuộn. Bảng ảo cuộn gần cuối để tự tải, không có nút «Tải thêm». Khi trang 2 lỗi, cả hai giữ 30 dòng đầu, hiện «Chưa tải được» ở chân bảng và tải tiếp được bằng «Thử lại» (P-11-188, P-11-216).
- AC4 (cuộn, quay lại). Mở hàng ở dòng 60 rồi bấm lùi về đúng vị trí. Khi bộ lọc phía trên đổi chiều cao, bảng vẫn cuộn đúng ở 375 px; kiểm giới hạn 1.000 dòng và ngoại lệ bảng rộng theo K6.
- AC5 (bảng ảo). Cả `RealStudents` và `QueueTab` mở đúng trang một lần khi bấm hàng hoặc Enter trên liên kết của hàng. `QueueTab` không còn liên kết «Duyệt» trùng ở cuối hàng. Điều khiển riêng trong ô Sổ điểm giữ hành vi (P-11-190).
- AC6 (hàng thiết lập lớp). Tab tới tiêu đề, «Xem 4 bước», các bước đã mở và «Bỏ qua» riêng. Enter trên nút chỉ mở phần bước; chọn từng bước bằng chuột hoặc phím mở đúng đích của bước, không đi theo liên kết của hàng (S09-8).

### US-UIR-04: Sinh viên đọc Hỏi đáp trên điện thoại không bị tràn và hiểu câu nào đã được xác nhận
Cỡ M · PR-04 · làm trước Sprint 12
- AC1. S04-1…S04-12 đạt.
- AC2 (hai vai). Sinh viên thấy «Chờ giảng viên xác nhận», staff thấy «Chờ xác nhận» ở hàng thường, hàng ghim, bộ lọc và chi tiết. Khi có 4/5 hàng chờ (tính cả bài ghim), nhãn danh sách nằm ở dòng tổng hợp, không lặp ở hàng. Tải thêm thành 4/6: bỏ dòng tổng hợp, hiện lại bốn nhãn chờ. Người viết ghi «Trợ lý AI» (P-11-219).
- AC3 (không mất chữ). Gõ bình luận rồi tải lại, chữ vẫn còn. Sinh viên có bản nháp bị khoá nút «Ẩn thông tin rồi đăng» theo S04-12: thấy đúng câu báo, đóng hộp thoại để sửa và thấy nguyên bản nháp (P-11-218).

### US-UIR-05: Giảng viên điểm danh một lượt, nút việc tiếp theo luôn ở cùng chỗ
Cỡ M · PR-05
- AC1. S05-1…S05-6 và bảng năm trạng thái đạt ở 1440 và 390.
- AC2 (một nút chính). Mỗi trạng thái của buổi có tối đa một nút hành động chính; không đếm các ô chọn đỏ trong lưới (P-11-225).
- AC3 (60 giây). US-UX91-12 AC10 vẫn đạt: 30 sinh viên, 2 vắng, 375 px, dưới 60 giây.
- AC4 (bàn phím). Phím 1–4, `P`, mũi tên như trước. Ở 375 px, dùng Tab và mũi tên tới hàng cuối, thanh đáy không che ô đang focus.
- AC5 (mất mạng, xung đột). US-UX91-12 AC7, AC8 không đổi.
- AC6 (lưu và mở vòng). Ở 375 px, lúc đang lưu, chờ mạng hoặc vừa lưu vẫn có «Mở điểm danh» nếu chưa mở vòng đầu. Sau khi đóng, mở vòng tiếp theo từ «⋯» nếu chưa hết lượt. «Đã lưu» chỉ thay nút «Lưu điểm danh» (P-11-224, P-11-225).

### US-UIR-06: Sinh viên mở Luyện đề là biết nên bấm gì
Cỡ M · PR-06
- AC1. S06-1…S06-7 đạt.
- AC2 (nút chính). Ở tab «Theo chủ đề», có lượt dở hoặc khuyến nghị hợp lệ thì có đúng một nút chính; không có cả hai thì không có nút chính. Chủ đề 4 câu không bấm được, chủ đề 5 câu tạo lượt 5 câu. Số trong nhãn nhìn, nhãn đọc và yêu cầu tạo lượt giống nhau. Sang «Thi thử», «Bắt đầu» là nút chính duy nhất khi dùng được, vẫn có lối tiếp tục lượt dở (P-11-226).
- AC3 (đang gửi). Bấm đúp hoặc kích hoạt bằng phím khi đang gửi không tạo thêm lượt; giữ một yêu cầu tạo.
- AC4 (lượt dở khi hết chủ đề). Máy chủ trả lượt dở nhưng không còn chủ đề: vẫn có «Tiếp tục»; chỉ vùng chọn lượt mới báo «Giảng viên chưa mở câu hỏi» (P-11-227).

### US-UIR-07: Giảng viên đổi cài đặt lớp mà không phải nhớ bấm lưu
Cỡ M · PR-07
- AC1. S07-1…S07-12 đạt.
- AC2 (gộp, tuần tự và rời trang). Giữ PUT đầu, đổi ba mục cùng `/settings`: PUT kế gộp đủ ba thay đổi và dùng version vừa nhận. Hai hàng đợi nháp/debounce/lỗi riêng cho `join-settings` và `settings`, nhưng cùng lớp chỉ một PUT đang chạy. Thử cả hai thứ tự: chỉ chuyển version thật từ phản hồi thành công của chính mình khi cùng lớp và base của đích kia khớp phiên bản đã gửi. Không nâng base khi lỗi, mất ACK hay `409`; người khác ghi xen phải có `409` theo lối riêng từng đích (S07-3/4, P-11-319). «Học từ lần sửa» giữ API riêng và «Hoàn tác». Đổi màn/lớp: ghi nháp hợp lệ vào lớp cũ trước khi đi; không mang version sang lớp mới. Lỗi hoặc nháp sai thì ở lại. Tải lại hay rời trình duyệt lúc còn thay đổi phải hỏi xác nhận, không khôi phục nháp nếu vẫn chọn rời (P-11-229).
- AC3 (giá trị sai). Nhập sĩ số «abc» lúc tên miền đang lưu: báo lỗi tại ô, không gửi sĩ số sai. Khi trả `200` hoặc `409`, giữ «abc» và focus nếu người dùng vẫn ở ô đó; GET giữ nguyên sĩ số.
- AC4 (máy chủ từ chối). `422`: báo lỗi tại dòng, giữ nguyên chữ người dùng đang gõ; GET vẫn trả giá trị đã lưu, không tự gửi lại (P-11-253). `500`: báo «Chưa lưu được» và quay về giá trị cũ. `409 VERSION_CONFLICT`: dùng lối ở S07-4; riêng mục tham gia, chỉ áp lựa chọn vào trường xung đột. `409` nghiệp vụ: giữ lý do và điều kiện khoá, không tự gửi lại. Các nhánh đều giữ nháp và focus ở dòng khác (P-11-228).

### US-UIR-08: Quản trị đọc nhật ký mà không cần biết mã
Cỡ M · PR-08
- AC1. S08-1…S08-7 đạt.
- AC2 (mã lạ). Quản trị thấy nguyên mã nếu `entity` không có nhãn hoặc `action` không khớp cả mã đầy đủ lẫn hậu tố. Không để trống (P-11-232).
- AC3 (không lộ thêm). Given phản hồi của API Then giao diện không hiện gì ngoài các trường đang hiện.
- AC4 (lọc và xem giờ). Đổi khoảng thời gian hoặc đổi đối tượng/người A → B → A: nếu A còn mới trong 60 giây và B chưa có dữ liệu, chỉ có một GET và một `VIEW_LIST` cho B. Hàng không có ID người thao tác không có mục lọc theo người. Dùng Tab hoặc chạm để xem giờ Việt Nam đủ giây, không mở lọc (P-11-231, P-11-232).

### US-UIR-09: Mở ứng dụng là thấy việc nào làm trước
Cỡ L · PR-09
- AC1. S09-1…S09-16 đạt ở bốn vai. S09-17: chỉ tự phục hồi một lần cho lỗi của cùng đường dẫn. Tải được hoặc rời màn thì xoá dấu; nếu vẫn lỗi thì chỉ có «Thử lại» và «Về Hôm nay» (P-11-235, P-11-257).
- AC2 (một nút đỏ). Giữ thứ tự. Việc đầu tiên có đích nhận nút chính, kể cả ở nhóm «Gấp»; bỏ qua hàng thiết lập và hàng không đích. Các việc có đích còn lại bấm được cả hàng. Hàng thiết lập giữ lối riêng. Không có việc đủ điều kiện thì không có nút chính. GET thành công với 0 việc: chỉ hiện tiêu đề cho phần việc, không khung rỗng; «Sắp tới» và «Lớp cần chú ý» của GV/TA vẫn hiện nếu có dữ liệu. ADMIN rỗng chỉ có tiêu đề (P-11-234, P-11-256, P-11-325).
- AC3 (thanh bên). Given giảng viên có 16 mục ở 1440 × 900 Then thấy đủ, không cuộn; mục đang chọn phân biệt được khi ảnh chuyển thang xám.
- AC4 (quản trị ở 360). Với cỡ chữ mặc định, thanh trên và thanh đáy mỗi nhãn một dòng. Ở chữ 200%, không ép nhãn phải một dòng (P-11-235).

### US-UIR-10: Các màn của giảng viên và trợ giảng theo cùng một kiểu
Cỡ L, tách 10a, 10b, 10c · PR-10
- AC1. S10-1…S10-24 đạt; PR-10a chỉ soát lại S10-5 đã làm ở PR-03 (P-11-247).
- AC2 (Sổ điểm). Chưa có bản công thức: giảng viên thấy một lối thiết lập, trợ giảng không có nút. Có bản nháp: «Xác nhận công thức» của giảng viên mở màn công thức, không xác nhận ngay; «Chốt điểm» vẫn khoá. Trợ giảng chỉ có lối xem công thức (P-11-237).
- AC3 (Tài liệu). Lệnh ở menu giữ quyền từng mục. Đáp án ở lớp gốc vẫn đổi loại được nhưng không bật hiển thị cho sinh viên; tài liệu chia sẻ không cho sửa ở lớp nhận. Lệnh khoá không gửi PATCH, «Hoàn tác» dùng version mới, lỗi trả lại giá trị cũ. Dùng phím được trong menu con. Thả một tệp hợp lệ vào vùng nội dung Tài liệu chỉ tải một lần; thả tệp sai không gọi upload (P-11-238).
- AC4 (bộ lọc). Ngân hàng câu hỏi có chữ tìm và hai bộ lọc: thấy hai chip, gỡ được từng chip. «Bỏ lọc» xoá chip nhưng giữ chữ tìm. Tải lại và Back/Forward khôi phục theo URL; lối mở bằng `review_status` vẫn dùng được (P-11-236).

### US-UIR-11: Các màn của sinh viên theo cùng một kiểu
Cỡ M · PR-11
- AC1. S11-1…S11-12 đạt.
- AC2 (không lộ). Given bài thi chưa công bố điểm, bài tập còn nháp Then không điểm, không đáp án, không nhãn rủi ro nào hiện ra (quét DOM và phản hồi API).
- AC3 (375 px). Màn sinh viên dùng được một tay, vùng bấm ≥ 44. Màn thi code ở 375 giữ cảnh báo cần màn ≥ 1.024 px theo §6.14, không yêu cầu chạy code trên màn hẹp (P-11-240).
- AC4 (hạn nộp). Đồng hồ giả chạy trước, đúng và qua hạn mà không tải lại trang: nút «Nộp bài» chỉ ở bài chưa nộp gần hạn nhất chưa quá; trùng hạn thì ở hàng đứng trước. Sau hạn chuyển sang bài kế tiếp hoặc biến mất. Bài quá hạn vẫn mở chi tiết (P-11-239).
- AC5 (thời gian học). Các tuần toàn 0 hoặc toàn 30 đều bỏ biểu đồ, giữ một dòng dùng số thật của tuần này. Kiểm thêm các tuần khác nhau và không có mẫu.
- AC6 (bài thi và thiết bị). Gộp lớp vẫn chỉ có một nút chính, xét giờ còn lại theo S11-6; trùng hạn chọn hàng đứng trước. Bài đã công bố phân biệt điểm 0, «Chưa có điểm» và «Không làm bài». Nút «Xem tất cả (N)» tính cả thiết bị này; đăng xuất mọi thiết bị khác gồm cả phiên đang ẩn (P-11-239, P-11-240, P-11-262).

### US-UIR-12: Các màn của quản trị theo cùng một kiểu
Cỡ M · PR-12
- AC1. S12-1…S12-10 đạt.
- AC2 (mỗi số một chỗ). Mỗi chỉ số 24 giờ qua hiện một lần, có nhãn riêng. Dù không có lượt gọi, khối vẫn hiện nếu còn bài chờ, đang chạy, lỗi hết lượt thử hoặc số liệu lượt chấm. Tổng quan rỗng không che «Quyết định nhanh» hay «Yêu cầu»; bộ lọc «Yêu cầu» không tải lại tổng quan (P-11-241).
- AC3 (Tích hợp). SMTP không có biểu mẫu lưu. Chỉ hiện «Bật» và «Lưu» ở IMAP/Teams khi có quyền sửa. Các lối thử, đồng bộ và điều kiện khoá giữ theo quyền hiện có. Vai không có quyền thử không thấy nút theo cả hai tên «Test kết nối» và «Kiểm tra kết nối» (P-11-242, P-11-266).

### US-UIR-13: Chat riêng thoáng hơn
Cỡ M · PR-13 · sau A3, D2 và các PR đụng `RealChat.tsx`
- AC1. S13-1…S13-7 đạt.
- AC2 (không lùi). Bốn lỗi đã sửa ở #33 không quay lại: ô soạn có viền, cột 820, phiên trống nằm giữa, chữ gợi ý không bị cắt ở 375.
- AC3 (chip và bàn phím). Ở 375 px khi bàn phím mở, chữ 200% hoặc màn thấp, chip xuống dòng không che tin hay nút Gửi. Chạm chỉ điền, không gửi. Có tin thì chip và khoảng chừa cùng biến mất.
- AC4 (hồi quy D2a). Sau K5, kiểm câu trả thẳng dài ở 375 px, chữ 200% và khi bàn phím mở: đọc hết, không che ô soạn, tải lại vẫn đủ chữ và khối đã nhận. Câu nối tiếp đúng ý; nguồn của câu dùng tài liệu còn khi nhận và sau tải lại. Không tự thêm nguồn/khối, không hiện thông tin định tuyến. Giữ luồng Chat theo S13-7 (P-11-244).

### US-UIR-14: Cấu hình AI đọc được trong một lượt
Cỡ M · PR-14 · #43 đã vào `main` (`4ea50e8a`)
- AC1. S14-1…S14-8 đạt, gồm khối nhập khoá do #43 thêm.
- AC2 (khoá). Không khoá nào hiện lại sau khi lưu; ô khoá luôn trống khi mở.
- AC3 (đường cấu hình). Không có nhà cung cấp, chỉ Jev, chỉ chat hoặc đã đổi một phần: vẫn có lối thêm đúng loại đang thiếu và chọn mô hình chính cho mọi tác vụ. Thu gọn tóm tắt không làm mất lối thêm, đổi thứ tự hay bỏ dự phòng; Jev không vào chuỗi chat (P-11-243).
- AC4 (hạn mức). Kiểm tỷ lệ trước và đúng 80%, trước và từ 100% trở lên. Có cả hai hạn mức thì dùng tỷ lệ ngày; chỉ có một thì dùng tỷ lệ đó. Màu dùng tỷ lệ chưa làm tròn, thanh không dài quá 100%; không có hạn mức thì không có thanh (P-11-243, P-11-268).

### US-UIR-15: Trang đăng nhập và trang giới thiệu cùng diện mạo với ứng dụng
Cỡ M · PR-15 · sau PR-13 · merge khi PM đã duyệt ảnh trước/sau theo ủy quyền và đủ K7 (P-11-347)
- AC1. S15-1…S15-9 đạt: đúng chữ chốt, khối thử tải có ba số, giữ nguyên video, nút mở và lời thay; thông báo sau yêu cầu gửi thư không phân biệt email có hay không có tài khoản (P-11-210).
- AC2 (trình duyệt lưu mật khẩu). Given biểu mẫu mới When đăng nhập trên Chrome và Safari Then vẫn hỏi lưu mật khẩu như sau #31.
- AC3 (tốc độ). LCP, JS, CLS trong hạn mức DESIGN §11.1.
- AC4 (ảnh đúng bản). Ảnh Chat chụp sau PR-13 lên web. Nếu sau áp và hậu kiểm còn cảnh thiếu dữ liệu mô phỏng, chỉ dùng nguồn riêng cho cảnh đó khi PO cấp lượt theo S15-7/P-11-350. Mọi cỡ có trong `src`/`srcset`, gồm 800 px và ảnh điện thoại 360 px, dùng ảnh mới; kiểm `currentSrc` ở các bề rộng và DPR.

### US-UIR-16: Không còn màn nào chưa ai nhìn
Cỡ M, rải trong các PR
- AC1. Given bảng SRS 6.14 When hết sprint Then mỗi dòng có ảnh 1440 và 390 cùng kết quả trong `docs/sprints/11.5/ra-man.md`.
- AC2. Lỗi tìm thấy: đã sửa, hoặc có dòng nợ trong `PROGRESS.md`.

### Ngoài phạm vi, ghi nợ

| Nợ | Vì sao không làm ở đây |
| --- | --- |
| Số liệu thật cho tab «Hoạt động» | cần backend |
| Xoá hẳn `Demo*` và phần `@/mock` chỉ nó dùng | dọn mã, không đổi giao diện |
| Tên người bị tác động, gộp hàng ở Nhật ký | cần API mới |
| Danh sách chủ đề của lớp cho ô lọc Hỏi đáp | cần API mới |
| Quay lại video giới thiệu | cần giao diện ổn định; làm sau khi cả sprint lên web |
| Giao diện tối | D59 chưa làm |
