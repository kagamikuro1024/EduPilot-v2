# Phiếu kiểm trước PR-03 đến PR-08

**Mốc đọc:** `main` `6c9d6856` (#76). `d280f759..6c9d6856` không đổi `frontend/` hoặc `backend-go/`; các dòng dưới trỏ vào mốc này. Đã đọc mã và test, **chưa chạy E2E, chưa nghiệm thu**. Khi nhánh dev thay đổi, tìm lại theo tên ca và hành vi, không áp theo số dòng cũ.

**Phạm vi:** [plan §§2–6](plan.md) · [US-UIR-03…08](../../specs/FEAT-ui-refresh/US.md) · [SRS §§5.3–5.4, 6.2–6.6, 7.4–7.5](../../specs/FEAT-ui-refresh/SRS.md). [P-11-247…255](proposals.md#soát-trước-pr-03-đến-pr-08) đã áp vào đặc tả. Chỉ đổi neo đã nêu ở §7.5; dev không sửa `qc-*`.

Dùng G × PR trong plan. Ghi SHA, vai, bề rộng và kết quả theo từng ca. Ảnh trước/sau ở 1440 và 390; kiểm tràn thêm ở 375. Ảnh mốc chỉ lấy từ CI sau duyệt. Chỗ có ngoại lệ API ghi riêng yêu cầu trước/sau; không coi việc đọc mã là bằng chứng đã đạt.

## PR-03 — Bảng và hàng

| Neo tại mốc đọc | Ca phải giữ hoặc chạy theo US/SRS |
| --- | --- |
| `shared/ui/DataTable.tsx`, `DataTableVirtual.tsx`, `ActionList.tsx`; `e2e/dev-ui.spec.ts:196–297,505–518` | Cuộn trang, đầu bảng dính; bảng rộng chỉ cuộn ngang bên trong và giữ cột đầu theo §5.3. Với 1.000 dòng giữ 44–52 px, tới dòng cuối < 1 giây, phím điều hướng, mở/đóng ngăn kéo và vị trí. K6 bắt buộc ≤ 60 dòng trong DOM; giữ thêm ca cũ < 80 (P-11-249). Tại 375, mở dòng 60 rồi Back; đổi chiều cao lọc không nhảy hàng. Vòng focus trên hàng vẫn nhìn thấy khi focus ở liên kết hoặc nút trong ô đầu. |
| `e2e/a11y.spec.ts:153,167`; `assignment-lifecycle.spec.ts:671`; `students.spec.ts:101,120` | Các neo `virtual-scroll` này còn đúng ở mốc đọc; đổi điểm cuộn, không bỏ kiểm dòng đang chọn, vị trí và tương tác. `exam.spec.ts:1425` kiểm không cuộn ngang ở trang kết quả thi (`exam/results/ResultsPage.tsx:177`), chỉ PR-10a đổi điểm đo (P-11-248). `gradebook.spec.ts:398–417` giữ nguyên. Bảy chữ ngày giờ trong `assignment-lifecycle.spec.ts` thuộc PR-02 theo P-11-245, không gộp với dòng 671. |
| `e2e/load-more.spec.ts:77–87`; demo cursor ở `dev-ui.spec.ts:264–297` | Bảng thường: 30 dòng đầu → tải đến dòng 45, không mất vị trí; chỉ đổi chữ ở dòng 82, giữ kiểm thử lại tải được dòng 31. Bảng ảo: tự tải gần cuối, không nút thứ hai; lỗi giữ hàng đã tải, thử lại đúng con trỏ, không gọi thêm khi đã hết. |
| `students/RealStudents.tsx`, `grading/QueueTab.tsx`, `assignments/AssignmentsTab.tsx:41–57`, `grading/UnmatchedTab.tsx:57–70,98–100`; `e2e/assignment-lifecycle.spec.ts:899–912` | P-11-247: ở 390 quét axe hai tab Chấm bài, 0 `nested-interactive`. Bài tập giữ đường dẫn sâu `?tab=assignments&open=…`, mở được bằng Enter, phím bổ trợ và chạm sát mép hàng ở 375; giữ vùng chạm ≥ 44 px. «Chưa khớp» mở đúng hàng và vẫn mở được tệp gốc bằng lối riêng. `RealStudents`/`QueueTab` mở đúng đích một lần bằng chuột hoặc Enter, không còn «Duyệt» trùng. Lối tương tác độc lập và bôi đen chữ không mở hàng. PR-10a chỉ soát lại S10-5. |
| `today/TodayActions.tsx` (hàng `COURSE_SETUP`); `threads/RealThreads.tsx:229` | Hàng thiết lập: Tab riêng tới tiêu đề, «Xem 4 bước», từng bước và «Bỏ qua»; mở bước không mở đích của hàng. Tab «Cần xem»: kiểm qua `rowHref` của thành phần chung; không sửa tệp Threads ở PR-03. |

## PR-04 — Hỏi đáp công khai

- `threads/RealThreads.tsx:102,229,238` còn hai nút «Xem thêm» riêng. PR-04: tab «Câu hỏi» đổi nhãn, tab «Cần xem» dùng chân `DataTable`; mỗi tab một lối tải và giữ dữ liệu khi trang kế lỗi. Giữ `data-part` theo SRS để Sprint 12 dùng tiếp.
- `e2e/threads.spec.ts:30,76–77,189,247–248` mới là các neo chữ phải đối chiếu, không phải 62/226/231 như §7.5 cũ (P-11-250). Kiểm vai sinh viên/staff ở hàng, bài ghim, bộ lọc và chi tiết. Tổng hợp ở 4/5, bỏ khi tải thành 4/6; có kiểm rỗng và thẻ ghim trong tập gợi ý. Tiêu đề dài 200 ký tự không dấu cách không tràn ở 390; lỗi 404 dùng «Câu hỏi».
- S04-12: đổi lý do khoá tại chỗ trong `threads/usePostGate.tsx`; nút vẫn khoá. Kiểm sinh viên đóng hộp thoại thấy nguyên nháp; giảng viên và trợ giảng thấy câu của staff. Giữ `threads.spec.ts:206–221` (503, thông báo, cùng khoá khi đăng lại), ca khoá giờ thi và lối chat riêng sẵn có.

## PR-05 — Điểm danh

- `attendance/RealAttendance.tsx:371,374,377`, `shared/domain/AttendanceGrid.tsx:184`: còn dòng hoàn tất riêng, `stickyHeight` và thanh đáy. Kiểm 60 sinh viên ở 1440 × 900, đầu bảng dính và chỉ một cuộn dọc; tại 375, Tab và mũi tên tới hàng cuối, ô focus không bị thanh đáy che. Giữ phím 1–4 và P.
- `e2e/support/frame.ts:74–79` đã kiểm đầu trang không có nút chính khi dock hiện, không giới hạn bề rộng; H6 không tự chứng minh dock có mặt. Kiểm thêm dock hiện cả hẹp và rộng. `attendance-window.spec.ts:49–55,117–126,136–169`: mở vòng đầu, không còn nút mở sau đóng, lối vòng kế ở menu, lỗi 422 giữ trạng thái. Dùng bảng năm trạng thái S05-3/4; đang lưu, chờ mạng hoặc vừa lưu vẫn mở được vòng đầu ở 375 nếu chưa mở.
- `e2e/attendance.spec.ts:141,157,256,269,362`: thay neo dòng «Đã lưu điểm danh · …» bằng trạng thái và nút lưu ở thanh đáy theo §7.5 (P-11-251). Ca offline phải tiếp tục phân biệt chưa gửi và đã hoàn tất. Giữ `complete:true`, các ô đã chọn, số bản ghi, đúng một yêu cầu hoàn tất, ngưỡng thời gian cũ và ca 30 sinh viên/2 vắng dưới 60 giây.

## PR-06 — Luyện đề

- S06-1…7 nằm ở `practice/PracticeHome.tsx` và `Practice.module.css`. «Lượt gần đây» nằm tại `PracticeHome.tsx:116` trở đi; `PracticeHistory.tsx` là màn riêng. Kiểm lịch sử, lượt luyện và kết quả ở §6.14, không mặc định bê bảng sang lịch sử (P-11-252).
- `e2e/practice.spec.ts:16–22,28,41,74,134`; `practice-flow.spec.ts:22,53,68,84`: đổi neo nút theo chủ đề và nút «Bắt đầu» theo §7.5. Giữ kiểm phản hồi, đáp án, quyền, mất mạng, `Idempotency-Key` và `X-Practice-Tab`.
- Kiểm chủ đề 4/5/9/24 câu; 4 không Tab được, các lượt tạo 5/9/10 câu khớp nhãn nhìn và nhãn đọc. Bấm đúp hoặc Enter/Space khi đang gửi: đúng một POST. Có lượt dở nhưng hết chủ đề: vẫn «Tiếp tục». Sang «Thi thử» vẫn vào được lượt dở nhưng chỉ có một nút chính khi dùng được.

## PR-07 — Cài đặt lớp

- Tệp §6.5 còn đúng: `members/ClassSettings.tsx` và năm tệp mục cài đặt cùng CSS. `e2e/class-join.spec.ts:750–808`: kiểm tự lưu tại dòng. Khi 422, giá trị `3` vẫn trong ô và GET giữ giá trị đã lưu. Dòng 845/847/854 và 1178/1189 đổi cách hiện tỷ lệ theo S07-10 (P-11-253); dòng 861 chỉ đổi «0,60» thành «60 %», giữ TA chỉ xem và 0 PUT (P-11-318). Giữ ca sao chép/tạo lại mã, thân PUT, hoàn nguyên và các lối giải quyết 409.
- Giữ PUT đầu, đổi ba trường cùng `/settings`: đúng một PUT kế, đủ ba thay đổi, dùng version máy chủ vừa trả. Nhập sĩ số sai trong lúc tên miền lưu: không gửi sai, không mất nháp/focus sau 200 hoặc 409. Chỉ `VERSION_CONFLICT` là xung đột; 409 nghiệp vụ không tự gửi lại. «Học từ lần sửa» dùng API riêng và giữ «Hoàn tác».
- P-11-319: kiểm hai chiều `join-settings ↔ settings`, cùng lớp không có hai PUT đang chạy. Chỉ chuyển version từ phản hồi thành công của chính mình nếu base đích kia khớp version đã gửi. Thử version trả không bằng +1, base không khớp, lỗi/mất ACK và người khác ghi xen; ngoại lệ không nâng base, giữ lối 409 riêng từng đích.
- P-11-322: QC phụ trách barrier và chạy ca; QC 2 chỉ góp tiêu chí đối chiếu và tiếp tục 0a. Hai ca cùng base `10`, DB cuối `13`: (a) PUT của trang đổi ba nhóm và tự commit `13`: body cài đặt, version và `ETag` thuộc tx đó; nháp cùng base được nối bằng ACK `13`. (b) PUT trang commit `11`; đặt barrier **ngay sau DB `COMMIT`, trước điểm đường cũ đọc `Detail`**. Chỉ giữ HTTP sau khi đã đọc body không bắt được lỗi. Cho người khác ghi `11→13` và xác nhận họ hoàn tất khi ACK vẫn chờ; không đòi ghi xen khi tx đầu còn khoá. Mở barrier: body cài đặt, version và `ETag` vẫn ở `11`; PUT kế dùng `11` nhận `409 VERSION_CONFLICT`, giữ các trường ghi ngoài, không tự retry.
- Đối chứng join xen của P-11-322: PUT `/settings` từ v1 commit v2, dừng tại cùng barrier; người khác ghi `join-settings` v3 với `X=900`, `Y=77`, rồi mới mở barrier và nhận ACK v2. Nháp `X=40` không được gửi với v3 và ghi đè `Y=1`. PUT dùng v2 phải nhận 409; không tự gửi lại. Giữ hành vi giải quyết xung đột của S07-4. Backend ACK phải áp trước UI PR-07.
- `class-join.spec.ts:1227–1245`: khi hàng đợi trống, blur chu kỳ `20`, đợi PUT đi với v3/`WEB` và đủ trường. Sau đó chọn «Chỉ app»: PUT kế v4/`APP`, chu kỳ vẫn `20`. Dời chỉ số lượt sau, giữ vị trí, bán kính, 422 CIDR `khong-hop-le` từ máy chủ, chữ còn và TA bị khoá/0 PUT. Không bắt tách nếu cả hai thay đổi chưa gửi.
- Đổi màn/lớp với nháp hợp lệ: ghi lớp cũ rồi mới đi, không mang version sang lớp mới. Lỗi hoặc nháp sai: ở lại. Tải lại khi còn thay đổi: thấy xác nhận; chọn ở lại, chờ lưu rồi đọc lại GET. Trợ giảng không phát sinh PUT.

## PR-08 — Nhật ký

- `admin/AdminAudit.tsx` và `admin.module.css` đúng; `auditLabels.ts` chưa có (tệp mới). Bảng hiện có nút «Tải thêm» riêng (`AdminAudit.tsx:77`), không phải «Xem thêm»; dùng một lối tải theo §5.3. Hai mục mới «Sự kiện lịch» và «Ca kiểm thử hồi quy» dùng mã đã ghi ở §6.6, không tăng số nhóm (P-11-255). Kiểm mã đầy đủ, hậu tố và mã lạ; bỏ `version` trước khi tính `+N`, không hiện giá trị trước/sau. Vai khác không thấy mục Nhật ký và mở URL không gọi API quản trị.
- `e2e/audit.spec.ts:18–64` là cột cũ, `.fill()` mã đối tượng, nút lọc bằng tên và tải trang kế. Các ca rỗng, lỗi, quyền và 375 từ dòng 66 giữ. Kiểm chọn «Bài nộp» gửi `entity=submissions`, lọc người từ «⋯» chỉ khi có ID, xem giờ đủ giây bằng Tab/chạm mà không đổi bộ lọc.
- `AdminAudit.tsx:41–55`: `staleTime` đã là 60 giây nhưng mỗi lần đổi khoảng lại tính `from`, nên trùng khoảng chưa chắc trùng khoá truy vấn. S08-7: thử A → B → A riêng từng chiều lọc với A còn mới, B chưa tải; về A không phát thêm GET, giữ `from` đã tải. Cần GET khi tải trang sau hoặc thử lại. `audit.spec.ts` dùng API giả, không có phép đếm dòng DB. Đối chiếu đường ghi ở `backend-go/internal/audit/audit.go:88,215` và `TestAuditViewIsAudited`; bằng chứng UI thật do QC bổ sung, không đổi spec QC (P-11-254).
