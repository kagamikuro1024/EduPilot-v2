# Sprint 11.5: Sửa giao diện

BA soạn 2026-12-14. **APPROVED (PM 14/12/2026). Chủ dự án cho code 14/12.**
Nguồn: `docs/specs/FEAT-ui-refresh/US.md`, `SRS.md` (v1.2), `proposals.md`, bản đánh giá `docs/ui-review/README.md`.

**Mục tiêu:** đỏ chỉ ở nút chính và việc khẩn; chữ to hơn; bớt khung; hàng nào bấm được thì nhìn là biết. Không đổi API, migration, nghiệp vụ.

**Mã gốc của SRS:** `49333eca`. **Mã soát trước khi code:** `main` @ `7973e9a8` (14/12/2026).

## 1. Điều kiện bắt đầu

| # | Điều kiện | Chặn |
| --- | --- | --- |
| K1 | **Chủ dự án cho code 14/12** | – |
| K2 | PM duyệt SRS và 13 tiêu chí cũ phải đổi: **xong** (P-11-167…179) | – |
| K3 | Soát mã đã đổi (mục 2) | mọi PR |
| K4 | **Xong:** #47 (`ffd2b16b`, N-1, N-3, N-4) và #48 (`433b6bfb`, N-2) đã lên `main` | – |
| K4b | #52 có nhánh lỗi L28; [#55](https://github.com/kagamikuro1024/EduPilot-v2/pull/55) làm tiêu đề và khung xương khi chờ danh sách lớp. Sau khi #55 vào `main`, PR-02 chỉ kiểm lại, không làm lại. PR-11 kiểm đủ AC L28 (P-11-211). | PR-02, PR-11 |
| K5 | **Đã khép về phụ thuộc; PO mở PR-13.** Nền đối chiếu `cd9312e3` đã chứa #47, D2a #70, mã A3 #85, 7b-1 #81, #95, #97 và #101. Canary A3 vẫn dừng; 7b-2 trượt, tách nợ ingest hai tiêu đề. Web thật vẫn tắt `CHAT_ROUTING` theo P-11-246. | – |
| K6 | #43 đã lên `main`: **xong** (`4ea50e8a`) | – |
| K7 | PR-04…PR-13 đã lên web và qua hậu kiểm trước khi chụp ảnh sản phẩm. Chỉ cảnh thiếu được dùng nguồn mô phỏng riêng theo P-11-350, khi PO cấp lượt cho cảnh đó. PM duyệt ảnh trước/sau trước merge theo ủy quyền, lưu để chủ dự án xem lại. | Phần ảnh và merge PR-15. P-11-347 chỉ cho rà Draft ở §3, không cấp chụp. |

## 2. Soát mã trước khi code

SRS ghi tên tệp, lớp CSS, số dòng theo `49333eca`. Dev chạy một lần khi bắt đầu, và chạy lại cho tệp của mình trước mỗi PR:

```bash
# 1. tệp giao diện nào đã đổi từ lúc viết đặc tả
git diff --stat 49333eca..origin/main -- frontend/src frontend/e2e scripts/ui-antipatterns.sh docs/design docs/UX.md
# 2. các con số SRS dựa vào
grep -rohE 'var\(--ep-red\)' frontend/src --include='*.css' | wc -l          # 121
grep -rohE 'surface-subtle' frontend/src --include='*.css' | wc -l           # 79
grep -rlE 'fmtWhen|fmtClock|fmtLong' frontend/src | wc -l                    # 26 tệp
bash scripts/ui-antipatterns.sh --selftest                                  # 35 ca sau #47; ghi kết quả theo môi trường chạy
# 3. chữ do máy chủ sinh (PR-00): phải ra đúng 5 dòng
grep -rnE '^[^/]*"[^"]*(\bThreads?\b|→)[^"]*"' backend-go/internal/{today,crm,decision,mail} --include='*.go' | grep -v _test
# 4. mã nhật ký mới chưa có trong bảng dịch (PR-08)
git diff 49333eca..origin/main -- backend-go | grep -E '^\+.*(Action|audit\()'
```

| Thấy gì | Làm gì |
| --- | --- |
| Chỉ lệch số dòng | làm tiếp |
| Màn đã đổi bố cục | làm theo ý của dòng trong SRS; không rõ thì hỏi PM, không đoán |
| Phát hiện đã được sửa | ghi «đã có» trong mô tả PR, bỏ dòng đó |
| Màn hoặc thành phần mới | áp mục 3–5 của SRS và G1–G8 |

### Đối chiếu PR-00–03 tại `7973e9a8`

| PR | Đã có / còn làm |
| --- | --- |
| 00 | Còn nguyên **5 chuỗi trong 4 tệp Go**, đúng tên tệp và dòng của SRS 4.3. Bốn bước đã có qua `steps` và «Xem 4 bước» (`features/today/TodayActions.tsx`). Dữ liệu giả cùng chữ cũ còn tại `today.spec.ts:256,342`, `panels.spec.ts:413`, `support/screens.ts:28`. Chỉ đổi chuỗi, không đổi hợp đồng. |
| 01 | Số đo không đổi: 121 chỗ `var(--ep-red)`, 79 `surface-subtle`, 3 `surface-strong`; 52 khai báo độ đậm 500 và 141 khai báo 600 theo đường quét CSS của SRS. Từ mốc gốc, `DataTable.module.css` thêm CSS cho hàng tải thêm; khung ứng dụng và cấu hình LLM có thay đổi TSX, chưa đổi token. Dùng ảnh trước từ mã mới. |
| 02 | 26 tệp chứa `fmtWhen`, `fmtClock` hoặc `fmtLong`. **Đã có** `shared/session/CourseGate.tsx` (#47) và `shared/ui/PageState.tsx` chuyển tiếp nội dung lỗi của `Panel`; dùng lại, không dựng cổng thứ hai. #55 làm khung chờ; PR-02 chỉ kiểm lại theo K4b. Các màn còn lại trong SRS 6.1 vẫn phải rà. |
| 03 | **Đã có** nút «Tải thêm» trên `DataTable` thường và sáu nơi gọi (#48): `MembersView`, `AdminUsers`, `AdminCourses`, `FinalizeGrades`, `RealProfile`, `QueueTab`. Dùng `cursorPagination` từ `shared/data/useCursorList.ts`; không thêm nút thứ hai. Lỗi trang kế đang ghi «Chưa tải được trang kế.» với «Thử lại»; vẫn cần đồng nhất theo SRS 5.3. Còn việc cuộn theo trang, đầu bảng dính, hàng tương tác và các nút phân trang riêng; `DataTable.tsx:293` vẫn có `div role="button"`. |

**Kết quả kiểm tại Mac:** `--selftest` bắt **34/35**; không bắt ca «Emoji làm icon chức năng». Chưa chạy trên CI Linux; không coi cổng này đã xanh. `mock-courses.spec.ts` và `load-more.spec.ts` đã có ca cho phần #47/#48; chưa chạy E2E trong lượt soát.

### Đối chiếu PR-04–15 tại `7973e9a8`

So theo các tệp đổi sau `49333eca` và các chỗ SRS chỉ đích danh. «Đã có» chỉ áp cho phần ghi trong bảng, không thay nghiệm thu của PR. Các dòng đề xuất chờ PM không đổi tiêu chí gốc.

| PR | Đã có / còn làm |
| --- | --- |
| 04 | **Đã có** cổng lớp ở `ThreadsScreen.tsx` và `ThreadDetail.tsx` (#47). Giữ lỗi 503 «Chưa đăng được, thử lại sau.» và nháp (`threads.spec.ts:206`). S04-1…11 vẫn áp ở `RealThreads.tsx`, `RealThreadDetail.tsx` và `threadsApi.ts`; ca nhãn sinh viên đã dời tới `threads.spec.ts:243–248`. |
| 05 | Tệp Điểm danh không đổi từ mốc gốc. `RealAttendance.tsx:374` vẫn truyền `stickyHeight`; thanh đáy đã có tại dòng 71 và 377, dùng lại điểm neo `att-save-bar`, còn phải áp luật mọi bề rộng. |
| 06 | Tệp Luyện đề không đổi từ mốc gốc. `PracticeHome.tsx` và `PracticeHistory.tsx` giữ đầu việc, gồm đối chứng bấm đúp. |
| 07 | Tệp Cài đặt lớp không đổi từ mốc gốc. `ClassSettings.tsx:198` vẫn có «Lưu cài đặt»; các mục tự lưu và xung đột giữ phạm vi S07. |
| 08 | Không thấy mã hành động audit mới trong diff backend theo lệnh mục 2; giữ fallback hiện nguyên mã. `features/admin/AdminAudit.tsx` không đổi; `auditLabels.ts` vẫn là tệp mới của PR này. |
| 09 | **Đã có** bỏ mã môn của quản trị: `AppShell.tsx:199` chỉ ghi «Toàn hệ thống» (#47). Còn kiểm một dòng ở 360/390, bỏ vạch đỏ và áp S09-4…16. P-11-180 chốt `Ví dụ: ABC2345`. `today.spec.ts:70` kiểm mã URL, không phải placeholder; `panels.spec.ts:662` kiểm không lộ mã. Giữ cả hai assertion. |
| 10a | **Đã có** «Tải thêm» ở hàng chờ chấm trên điện thoại (`QueueTab.tsx:593`) và hồ sơ sinh viên, tab Chuyên cần (`RealProfile.tsx:124`); giữ `pagination`. Ca hồi quy: `load-more.spec.ts:100` và `students.spec.ts:206`. Còn S10-1…9. |
| 10b | **Đã có** «Tạo lịch buổi học» là nút chính (P-11-177); không đổi tên hay thêm nút thứ hai. `Documents.tsx` và `CalendarScreen.tsx` đã qua cổng lớp #47, sửa giao diện ở `RealDocuments.tsx` và `RealCalendar.tsx`. Bản chốt điểm đã có «Tải thêm» (`FinalizeGrades.tsx:128`); không đổi ngoại lệ cuộn của Sổ điểm. |
| 10c | **Đã có** ẩn «Hoạt động» và bỏ thanh tab của màn số liệu thật: `analytics/AnalyticsScreen.tsx` dựng thẳng `ExamStats` trong `CourseGate` (#47). Giữ «Theo bài / Theo tuần»; áp S10-23 (bố cục, màu, nhãn trục, bảng hẹp và lọc `wrong_rate > 0` chỉ ở UI theo P-11-288). Thành viên đã có «Tải thêm» (#48); vẫn làm S10-20. |
| 11 | `StudentAssignmentList` dùng `CourseGate`; nhánh lỗi thuộc #52, nhánh chờ thuộc #55. PR-11 kiểm đủ [AC L28](../../specs/FEAT-assignments/AC-L28.md) và giữ nguyên màn chưa vào lớp. Số phiên theo P-11-179/S11-11: thiết bị này + ba phiên mới nhất. P-11-183 và P-11-204 chốt nút nộp chuyển khi qua hạn; bài quá hạn chỉ là liên kết vào chi tiết. |
| 12 | **Đã có** `pagination` ở Người dùng (`AdminUsers.tsx:209`) và Lớp học (`AdminCourses.tsx:113`); giữ hồi quy #48. Còn cột trạng thái, hàng trên điện thoại, Quan sát AI và Tích hợp. |
| 13 | #47: vỏ `ChatScreen.tsx` dùng cổng lớp; bản trả lời lại giữ nguồn, độ tin cậy và kiểm tài liệu còn hiện (P-11-164). Giữ hợp đồng SSE, đọc lại tin và bốn sửa của #33; không thêm logic định tuyến ở UI. Dùng [phiếu PR-13](KIEM-PR10C-13-15.md#pr-13--chat-riêng), đối chiếu lại và ghi SHA nền thực khi mở nhánh sau PR-09; `cd9312e3` chỉ là mốc đóng phụ thuộc. |
| 14 | #43 **đã có**: mô hình quyết định dùng chung `ProviderSection.tsx` và `ProviderForm.tsx`; không sửa mẫu nhập riêng đã bị xoá khỏi `DecisionSection.tsx`. Còn S14-1…8; nhãn «Test kết nối» nằm ở `ProviderSection.tsx:99`, thử cả cấu hình thường lẫn Jev. Giữ các ca đổi địa chỉ cần nhập lại khoá, không hiện lại khoá và giới hạn lượt mỗi ngày. |
| 15 | `app/login/LoginForm.tsx:87–95` có `method="post"`, `name` và `autocomplete` từ #31; giữ nguyên. Chụp lại mọi nguồn ảnh sản phẩm đang dùng sau khi PR-04…13 lên web, kể cả `-800.webp`; PM duyệt ảnh trước/sau theo K7 và lưu để chủ dự án xem lại. |

**Cổng CI:** workflow chạy `ui-antipatterns.sh` trên mã thật. Bước `lint-selftest.sh` gọi `ui-antipatterns.sh --selftest` và kiểm đủ số phép. Đọc kết quả bước này trên CI Linux; lượt soát chỉ có số đo Mac ở trên.

## 3. Các PR

Cỡ: S dưới nửa ngày, M khoảng một ngày, L hai ngày trở lên. Mỗi PR tự lên web được.

| PR | Story | Cỡ | Bắt đầu được khi | Tệp chính |
| --- | --- | :---: | --- | --- |
| 00 | US-UIR-00 | S | K1. **Không chờ PR nào, không chờ việc AI** | 5 chuỗi trong 4 tệp Go (SRS 4.3) |
| 01 | US-UIR-01 | L | K1, K3. **Không chờ PR nào, không chờ việc AI** | `shared/styles/*`, `app/layout.tsx`, `shared/ui/*.css`, `shared/shell/*.css`, và CSS có đỏ ở mọi màn |
| 02 | US-UIR-02 | L | 01, K4 | `shared/ui/*`, `shared/lib/datetime.ts`, nơi gọi hàm ngày giờ (26 tệp), `RealChat.tsx` và `RealCalendar.tsx` (gỡ prop cũ). Dựng và kiểm `Range` và `EmptyState.hint`; áp vào màn ở 07, 09, 11. Sửa Menu dùng chung, kiểm ba bảng một hàng theo SRS 5.9 (P-11-233). |
| 03 | US-UIR-03 | L | 02 | `DataTable.*`, `DataTableVirtual.tsx`, `ActionList.*`, `RealStudents.tsx`, `QueueTab.tsx`, `TodayActions.tsx` (S09-8); `assignments/AssignmentsTab.tsx`, `grading/UnmatchedTab.tsx` (S10-5, P-11-247). Kiểm liên kết tab «Cần xem» qua `rowHref` chung, không sửa Threads. Giữ lưới Điểm danh tới 05 và kết quả thi tới 10a theo SRS 7.4. |
| 04 | US-UIR-04 | M | 03 | `features/threads/Real*`, `threadsApi.ts`, `usePostGate.tsx` (chỉ lời khoá). Đổi nút của tab «Câu hỏi» và đưa phân trang tab «Cần xem» vào bảng theo S04-9. |
| 05 | US-UIR-05 | M | 03 | `features/attendance/*`, `shared/domain/AttendanceGrid.*` |
| 06 | US-UIR-06 | M | 03 | `features/practice/PracticeHome.tsx`, `Practice.module.css`. S06-6 chỉ đổi «Lượt gần đây» ở màn đầu; kiểm lịch sử, lượt đang làm và kết quả theo §6.14 (P-11-252). |
| 07 | US-UIR-07 | M | 02 và PR backend ACK `/settings` đã merge (P-11-322) | `features/members/*Settings*`, `*Section.tsx`. Áp backend trước UI; không gộp hai PR. |
| 08 | US-UIR-08 | M | 03 | `features/admin/AdminAudit.tsx`, `auditLabels.ts` |
| 09 | US-UIR-09 | L | 03 | `shared/shell/*`, `features/today/*`, `features/join/JoinScreen.tsx`, `app/error.tsx`. Nav desktop đã có nền và vòng focus mới (#64); giữ ca kiểm. Đếm tự phục hồi theo đường dẫn, kiểm xoá dấu khi rời màn hoặc tải được (S09-17). |
| 10a | US-UIR-10 | M | 03 | `students`, `grading`, `questions`, `exam` (phần Staff). Chỉ soát lại hai tab ở S10-5; kiểm URL bộ lọc theo S10-6. |
| 10b | US-UIR-10 | M | 03 | `gradebook`, `documents`, `calendar`. Kiểm Sổ điểm theo vai, thả tệp trong vùng nội dung Tài liệu. |
| 10c | US-UIR-10 | S | 03, K4 | `members/MembersView.tsx`, `insights`, `analytics`, `inbox`. Kiểm cột «Vào lớp» khi tải thêm/đổi lọc, một dòng tiến độ, biểu đồ và «Gỡ» theo §7.5 (P-11-271…273). |
| 11 | US-UIR-11 | M | 03, **sau 10a**, K4b | `assignments/Student*`, `exam` (phần SV), `checkin`, `library`, `me`, `settings/security`. Kiểm gộp lớp, trùng hạn chọn hàng đứng trước, và phiên thiết bị đang ẩn; giữ ngoại lệ thi code ở 375. |
| 12 | US-UIR-12 | M | 03 | `observability`, `admin/Admin{Users,Courses}.tsx`, `settings/IntegrationsSettings.tsx`. Kiểm từng khối khi tổng quan rỗng. Vai không có quyền thử kết nối: 0 nút theo cả tên cũ và tên mới (§7.5); giữ quyền đồng bộ hiện có. |
| 13 | US-UIR-13 | M | 03, sau 09; K5 đã khép | `features/chat/*`, `shared/ui/Composer.*`, `Layout.tsx` (`Split`). Khi mở nhánh, chốt SHA nền thực; kiểm S13-7 trên SHA ứng viên, không đổi ngưỡng. Chuyển neo đo từ `Panel` sang ngăn hội thoại/thanh dưới (P-11-244/274); ca `panels.spec.ts` chỉ đổi nhánh `/chat` (P-11-331). |
| 14 | US-UIR-14 | M | 03 | `features/settings/llm/*`. Kiểm chỉnh dự phòng sau thu gọn và bốn tổ hợp nhà cung cấp. Kiểm mức dùng qua ngưỡng; cả hai hạn mức dùng tỷ lệ ngày, không hạn mức không vẽ thanh. |
| 15 | US-UIR-15 | M | 04…13 đã merge vào `main`: chỉ rà Draft theo P-11-347. Phần ảnh vẫn chờ K7; chốt cổng toàn sprint sau 14. | `features/landing/*`, `app/login/*`, `AuthShell.*`, mọi nguồn ảnh S15-7. Kiểm riêng hai khối số và nguồn ảnh; ở màn tài khoản chỉ đổi chữ và thứ tự Tab, giữ luồng xác thực và câu trả về giống hệt cho email có/không có tài khoản (P-11-275/276). QC `t1h` sửa hai ca landing cũ theo S15, giữ AC13 (P-11-332). |

**P-11-347 — Draft PR-15:** Chỉ rà diff mã/test độc lập và chạy CI `pull_request` trên nhánh Draft để phát hiện sớm lỗi tích hợp đăng nhập và trang giới thiệu trong lúc chờ áp FE an toàn. Giữ trạng thái Draft: không Ready for review, auto-merge, merge hay áp; không chụp, thay ảnh, cập nhật ảnh mốc hoặc đổi cặp gói đích/lùi. CI Draft không chốt K7, S15-7, AC13 hoặc G1–G8 cuối sprint. Giữ điều kiện K7 gốc trước phần ảnh; giữ nguồn và thời điểm chụp. Trước merge, kiểm lại trên SHA cuối theo §6 và §7; PM duyệt ảnh trước/sau theo §5.

US-UIR-16 (chụp và rà màn chưa xem) đi theo PR của màn đó.

**P-11-330 (F-17/F-104):** PR vá riêng `AssignmentDrawer`, không gộp #153. Dev `t1f` làm sau PR-09 trong lúc chờ PR-13, trước PR-11. Chặn áp FE cho tới khi bản vá qua cổng merge và QC2 kiểm độc lập trên SHA ứng viên. Chỉ dùng fixture giả cục bộ, không thử trên web.

```
00                      (độc lập)
01 → 02 → 03 ─┬─ 04 → Sprint 12
      │       ├─ 05
      │       ├─ 06
      │       ├─ 08
      │       ├─ 09
      │       ├─ 10a → 11
      │       ├─ 10b
      │       ├─ 10c
      │       ├─ 12
      │       ├─ 13  (chờ việc AI)
      │       └─ 14  (#43 đã xong)
      └─ 07 ← backend ACK /settings (P-11-322)
04…13 → 15 (merge sau 14)
```

## 4. Chạy song song và chỗ đụng tệp

**Với việc AI đang chạy**

| PR | Song song được không |
| --- | --- |
| 00 | Được. Chỉ đụng nếu việc AI sửa `decision/alert.go` (D2b): lúc đó xin lại đúng một dòng chữ |
| 01 | Được, có một chỗ chung: `ChatScreen.module.css`, `RealChat.module.css`, `llm.module.css`. PR-01 **chỉ đổi giá trị màu, độ đậm**, không đổi cấu trúc; ai merge sau thì gộp lại |
| 02 | Được. Trong `features/chat/` và `settings/llm/` chỉ sửa chỗ **không biên dịch được** vì prop bị xoá |
| 03…12 | Được, không chạm tệp của việc AI |
| 13 | K5 đã khép; mở nhánh sau PR-09. Không gộp canary A3, ingest 7b-2 hay bật `CHAT_ROUTING` vào PR giao diện. |
| 14 | Được, sau 03 |

**Giữa các PR của sprint**

| Tệp | PR cùng chạm | Thứ tự |
| --- | --- | --- |
| `shared/ui/Layout.*` | 01, 02, 05 (dock), 13 (`Split`) | đúng thứ tự này |
| `shared/ui/DataTable.*`, `ActionList.*` | 01, 02, 03 | đúng thứ tự này |
| `features/today/TodayActions.tsx` | 03, 09 | 03 tách liên kết và khối bước; 09 giữ cấu trúc này |
| `shared/shell/AppShell.*` | 01 (màu), 09 (bố cục) | 01 trước |
| `features/exam/ExamsHome.tsx`, `examApi.ts` | 02 (ngày giờ), 10a, 11 | 10a trước 11 |
| `features/assignments/*` | 02, 03, 11 | 02 → 03 (S10-5) → 11; 10a chỉ soát lại S10-5 |
| `features/members/*` | 07 và 10c, khác tệp | song song được |
| `scripts/ui-antipatterns.sh` | 01, 02, 03 | đúng thứ tự này |
| `e2e/support/frame.ts` | 02, 05, 13 | đúng thứ tự này |
| `docs/design/DESIGN.md` | gần như mọi PR | mỗi PR chỉ sửa dòng của mình ở SRS 7.2 |
| `e2e/visual.spec.ts-snapshots/*` | mọi PR | xem mục 5 |

**Xếp người:** một dev làm 01 → 02 → 03 liền mạch, vì cả ba cùng sửa `shared/ui`. Dev thứ hai (nếu có) làm 00 rồi soạn bảng dịch của 08 và bộ dữ liệu test của 05, 07. Sau 03, tối đa **ba nhánh song song**: {04, 05, 06}, {09, 08, 12}, {07, 10a, 10b, 10c, 11}.

## 5. Ảnh mốc

`visual.spec.ts` có 26 ảnh (13 màn × 1440, 390). PR-01 đổi gần như cả 26, nên duyệt theo đợt thay vì duyệt lẻ.

**Lấy ảnh ở đâu:** từ CI, không sinh trên máy dev. CI đỏ ở `visual` thì tải artifact `e2e-reports-<shard>`, trong `frontend/test-results` có ba tệp mỗi ảnh: `expected`, `actual`, `diff`. Duyệt xong, dev chép `actual` thành ảnh mốc, commit riêng: «ảnh mốc: PR-xx, N ảnh, duyệt bởi <ai>».

| Đợt | PR | Ảnh đổi | Ai xem | Xem gì |
| --- | --- | --- | --- | --- |
| A | 01 | 26 | dev tự lọc → **PM xem hết 26** | Chỉ được khác: màu, cỡ và độ đậm chữ, bo góc, bóng. Không khối nào đổi chỗ, mất, tràn. Đỏ còn ở đâu: đối chiếu 3.2 |
| B | 02, 03 | khoảng 20 | dev tự lọc → PM xem | Khung, đệm, bảng: 1440 còn một viền; 390 hết khung, chữ cách mép 16. Không thanh cuộn thứ hai |
| C | 04…12 | 1–4 mỗi PR | dev → PM | Đúng bảng của màn ở SRS 6 |
| D | 13, 14 | 4 | PM | như trên; chat so thêm với #33 |
| E | 15 | không có ảnh mốc; chụp trước/sau và làm mới mọi nguồn ảnh S15-7 | **PM duyệt theo ủy quyền** (`BAN-GIAO-PM.md`); lưu ảnh và biên bản để chủ dự án xem lại | Q-UI-11, P-11-347, P-11-350. Ảnh Chat sau PR-13 lên web; cảnh thiếu dùng nguồn riêng sau hậu kiểm, có biên nhận đối chiếu theo P-11-350. Giữ đủ 6 cảnh, 14 tệp và `currentSrc` theo bề rộng/DPR. Duyệt trên SHA cuối trước merge. |

Luật duyệt:

1. Dev ghi vào PR một bảng: tên ảnh · đổi vì dòng nào của SRS · thấy gì lạ. Ảnh đổi mà không trỏ được về một dòng SRS thì là **lỗi**, không cập nhật.
2. Hai ảnh phải xem ở cỡ thật, không thu nhỏ: `attendance-390`, `gradebook-1440`.
3. Trong lúc PR-01 chờ duyệt, không merge PR nào khác đổi giao diện, nếu không 26 ảnh phải lấy lại.
4. Không nâng `maxDiffPixelRatio` (đang 0,005) hay `threshold` (0,2).
5. Sau đợt B, thêm ba màn vào `visual.spec.ts` vì sửa nhiều mà chưa có ảnh: `practice`, `class-settings`, `thread-detail`. Từ đó có 32 ảnh.

## 6. Điều kiện merge, mọi PR

| # | Điều kiện |
| --- | --- |
| 1 | Tiêu chí story đạt; cổng trong bảng dưới đạt trên phần PR sửa; không có vi phạm G mới so với commit cha (P-11-186). |
| 2 | CI xanh: lint, build, e2e bốn shard, Lighthouse, `ui-antipatterns.sh` và `--selftest`; bật phép mới đúng PR ở SRS 7.4 (P-11-187). |
| 3 | Assertion đổi đúng theo SRS 7.5, không hơn |
| 4 | Ảnh trước và sau ở 1440, 390 trong mô tả PR |
| 5 | DESIGN.md, UX.md sửa dòng của PR đó (SRS 7.2, 7.3) |
| 6 | Không chữ mới ngoài bảng 2.4 và bảng 4.1 |
| 7 | Kiểm tràn ở 375 px trước merge trên phần PR sửa; lên web xong PM mở lại ở 1440 và 375 (P-11-195). |

**Chặn áp FE — P-11-345, P-11-349:** Giữ cổng merge và kiểm độc lập đúng cặp bản vá, ma trận 30/30, sao lưu và đường lùi trước khi PO cấp lượt áp. Sau áp phải hậu kiểm đúng cặp. Accept `49363322672` của cặp cũ không thay các phép kiểm. Chỉ bỏ bước kiểm chuyển bản với tab cũ từ `5da4f50a`; không tính là đã đạt. Trước áp, mỗi người lưu nháp rồi đóng tab web của mình và báo riêng PO. Nếu chưa lưu được, giữ tab và báo PO; không ép tải lại hoặc xóa nháp. PO nhắc chủ dự án trước áp. Giữ K7, AC13 và kiểm tay.

### Bảng G theo PR

`✓` là cổng phải đạt trên phần PR sửa; `–` không buộc sửa lỗi có sẵn ở phần khác. Cả hai đều không được sinh thêm vi phạm. Không bỏ test đang xanh. Với thành phần dùng chung, kiểm ở màn dùng thành phần đó nhưng chỉ chấm phần thay đổi; ví dụ PR-01 không phải sửa hàng lồng nút và khung hẹp của PR-02/03. PR-00 chỉ đổi chữ máy chủ; đối chiếu năm chuỗi và giữ hợp đồng. PR-15 kiểm toàn bộ màn thuộc sprint, kể cả màn chưa có ảnh cũ ở SRS 6.14.

| PR | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G8 | Phần kiểm trước khi merge |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 00 | – | – | – | – | – | ✓ | – | ✓ | Chữ, trường và mã lỗi do Go trả |
| 01 | ✓ | ✓ | – | ✓ | ✓ | – | ✓ | – | Token, tương phản, bóng, vòng focus; G5 chỉ kiểm bóng/viền vừa đổi |
| 02 | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ | ✓ | Thành phần chung, định dạng ngày giờ, cổng lớp chung; cổng của từng màn kiểm khi màn đổi |
| 03 | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ | Bảng và hàng, cuộn, đích, phân trang; G6 chỉ chữ tải thêm; gồm hàng thiết lập lớp (S09-8) và hai tab Chấm bài (S10-5) |
| 04 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Hỏi đáp |
| 05 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Điểm danh, lưới, thanh đáy |
| 06 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Luyện đề |
| 07 | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ | ✓ | Cài đặt lớp, tự lưu |
| 08 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Nhật ký, lọc, phân trang |
| 09 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Khung ứng dụng, Hôm nay, tham gia lớp |
| 10a | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Sinh viên, chấm bài, đề thi phía staff |
| 10b | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Sổ điểm, tài liệu, lịch |
| 10c | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Thành viên, lỗ hổng, số liệu, hộp thư |
| 11 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Màn sinh viên, bảo mật tài khoản |
| 12 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Quản trị và Tích hợp |
| 13 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Chat riêng và khung chat |
| 14 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Cấu hình LLM và Quyết định nhanh |
| 15 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Toàn bộ màn thuộc sprint, gồm đăng nhập và trang giới thiệu |

PR-03 chỉ đổi chữ lỗi ở `load-more.spec.ts:82`; giữ kiểm trang 1 và thử lại. Kiểm cả mở hàng bằng chuột và Enter ở `RealStudents` và `QueueTab`. Cổng K6 **≤ 60 dòng trong DOM** là bắt buộc, giữ thêm ca cũ < 80 (P-11-249). Ca không cuộn ngang ở kết quả thi `exam.spec.ts:1425` chỉ đổi tại PR-10a (P-11-248); không lẫn với ca giờ đóng thi của PR-02.

PR-01 ghi kết quả T6: mỗi bản 5 lượt `/` và 5 lượt `/chat` trên cùng một máy Linux cách ly. Có thể dùng máy thử theo `MAY-THU.md` nội bộ. Giữ dữ liệu, trình duyệt/mạng, phiên của từng trang và cache lạnh mỗi lượt. So trung vị với commit cha theo ngưỡng 5%, ghi byte phông tải. CI vẫn là cổng merge và là nguồn ảnh mốc (P-11-223). PR-02 kiểm ô nhập trống chưa focus ở 375 px và ngày lịch trên máy khác múi giờ. P-11-269 chỉ đổi hai phép kiểm lề 12 → 16 px và hai phần ngày Insights ở §7.5; P-11-270 giao QC 2 sửa điểm dò tooltip, dev không sửa. PR-03 kiểm hàng không đích và độ lệch đầu bảng lúc bộ lọc đổi chiều cao.

Lùi: mỗi PR là một commit gộp, `revert` được riêng. PR-01 lùi thì phải lùi mọi PR sau nó, nên để PR-01 chạy trên web **ít nhất một ngày** trước khi merge PR-02.

## 7. QC

| Lượt | Sau PR | Việc |
| --- | --- | --- |
| 1 | 03 | axe và K1–K10 theo phần đã sửa ở PR-01…03, theo vai và hai bề rộng; sửa `qc-*-real.spec.ts` theo chữ mới. Đối chiếu phần còn lại để không có vi phạm mới. |
| 2 | 12 | đi trọn F1, F3, F4, F6, F9, F11, F14 ở 1440 và 375; điểm danh 60 giây và giữ lối mở vòng; kiểm gộp cài đặt, xác nhận khi tải lại, đồng hồ hạn bài tập; rà `ra-man.md` |
| 3 | 15 | G1–G8 trên toàn bộ màn thuộc sprint; đăng nhập lưu mật khẩu trên Chrome, Safari; LCP và nguồn ảnh trang giới thiệu |

## 8. Rủi ro

| Rủi ro | Cách giữ |
| --- | --- |
| Chữ 15 → 16 làm vỡ chỗ chật (thanh đáy, bảng nhiều cột) | đợt A xem riêng `attendance-390`, `gradebook-1440`, `settings-llm-390` |
| Ảo hoá theo trang làm mất vị trí cuộn khi bấm lùi | US-UIR-03 AC4; thử trên Safari |
| Tự lưu ở Cài đặt lớp gây `409` với chính mình | S07-3, test gạt ba công tắc liền nhau |
| Đầu bảng không dính vì cha có `overflow` | chỉ đặt `overflow-x` khi bảng thật sự rộng hơn khung; K6 đo vị trí |
| Việc AI và sprint cùng đổi màn Chat | K5 đã khép; đối chiếu SHA nền khi mở PR-13 sau PR-09, kiểm S13-7 trên SHA ứng viên. |
| Mã đổi nhiều trước khi code | mục 2 |

## 9. Xong sprint khi

- 104 phát hiện đều có kết quả: đã sửa, bỏ có lý do, hoặc ghi nợ.
- `ra-man.md` đủ 16 dòng.
- `PROGRESS.md` cập nhật; nợ ở US mục 6 được chép sang.
- Sprint 12 bắt đầu được phần giao diện (cần PR-04).
