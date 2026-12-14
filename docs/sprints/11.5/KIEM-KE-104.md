# Sprint 11.5 — Kiểm kê 104 phát hiện

**Nền gom `4cb9daca` (#177), tiếp từ kiểm kê `8cc06571` (#169).** Nguồn: [SRS §1](../../specs/FEAT-ui-refresh/SRS.md), [plan §9](plan.md#9-xong-sprint-khi), [báo cáo sprint](report.md), `QC-CONG-CUOI-11.5.md` và [sổ 16 màn](ra-man.md). Mỗi ID gốc có đúng một vị trí trong cột «ID». BA ghi bằng chứng, không đóng phát hiện thay PO/QC.

**Tách merge, áp và nghiệm thu.** Web: FE/worker `5da4f50a`; #146 lần hai chỉ áp gateway `28d8b5d5`. PR-03…14 đã merge; chưa ghi áp các PR UI đó. Chỉ gán ảnh/log cho SHA, vai, trạng thái được kiểm. **CHƯA ĐẠT** là đã kiểm và trượt ở ô đó; **CHƯA CHẠY** là chưa chạy phép kiểm đó. Thiếu ảnh hay thiếu log đúng SHA không tự chứng minh một trong hai.

## 1. Ưu tiên: chưa thấy bằng chứng đủ tiêu chí trên SHA ứng viên

| ID | Bằng chứng và SHA | Cần bổ sung trước khi chốt |
| --- | --- | --- |
| F-49 | 10c #168 merge `f96881f8`, CI 23/23 trên `4000cd8e`; chưa áp. `00198f3d` là ca **CHƯA ĐẠT** lệch H1 trên nền, không phải kết quả #168. | Cần log GV/TA đúng SHA: GET 200 rỗng thẳng H1, không hiện rỗng khi tải, lỗi có «Thử lại», 375 không tràn, bộ lọc ≥44 px. Delta P-11-338 `2d7aa15144` đã ghép: `v2 CLAIMED` giữ tên/giờ người thắng; `409→OPEN` nhận version mới chỉ khi bấm và đổi lớp không GET phiếu cũ. Merge/CI không thay log riêng hai ca. |
| F-64, F-65, F-66 | SRS §1 bỏ phương án tab số liệu giả ở F-64, không bỏ S10-23 trên số liệu thật. #47 và L41 không thay ảnh UI #168 `4000cd8e`. | GV/TA: 1440 trục tên dài không chồng, trỏ/chạm ra tên đủ; 390 không cuộn ngang, lọc số gốc và rỗng riêng khối câu sai; giữ API/thứ tự/đích. Thành viên: trang toàn `ROSTER`, tải thêm có hàng khác nguồn, đổi lọc/tab; Lỗ hổng: dòng tiến độ tại chỗ, nháp và ghim. Thiếu log theo từng phép kiểm trên SHA đích, không dùng CI làm kết quả từng ô. |
| F-76, F-77, F-80, F-81, F-83, F-84, F-85 | #171 merge `d678787a`, CI 23/23 exact `0b911832`. QC2 đạt phần PR trên mã `f79f0adb` (`pr11/qc2/ket-qua-0b911832.md`); không dùng thay kiểm DB/gateway. | SV: mỗi hàng Bài tập đúng đích, toàn trang 1/0 CTA, đồng hạn/qua hạn/hồi tab không GET lặp, đủ L28; chi tiết và nộp đúng quyền. Thi: có lượt chưa có điểm, điểm 0, không làm, phúc khảo; Điểm danh: có/không mã, lệch vị trí, mốc 60 giây/mở vòng. Thư viện: mép `›`, lọc, quyền; `/me`: không mẫu vs mẫu toàn 0/khác nhau; Bảo mật: >4 phiên và đăng xuất cả phiên ẩn. |
| F-72, F-73, F-74 | #161 merge `30493162` (head `8ffba020`). `8312b59e`: **CHƯA ĐẠT** hình học 375×420/200%/bàn phím giả; `7947296f` S13-7 **4/4** SSE giả và `cc9b4c03` dock **7/7** trên từng SHA. | SV: kiểm lại 375×420/200% và màn thấp, nhìn được tin/ô soạn/«Gửi lại» sau 503, nháp và idempotency; 0 Panel ở các cỡ P337, chip không gửi, giữ câu riêng tư, đủ S13-7 đúng SHA. Không lấy đây làm kiểm D2a/A3; không bật cờ. |
| F-36, F-37, F-38, F-39, F-40, F-44 | Chữ đã chốt, chưa thấy bằng chứng ứng viên PR-15. K7 chưa đủ: phải áp PR-04…13 rồi mới chụp ảnh sản phẩm. Video giữ nguyên. | Đọc đủ ba màn kể chuyện và 4 mục mỗi vai, đúng hai khối số; 14 nguồn ảnh đang dùng và `currentSrc` nhiều DPR. Giữ hai danh sách khi tắt JS, ảnh dưới ở điện thoại, giảm chuyển động và lỗi đúng nguồn đang dùng. Auth: năm đường thường/lỗi/xong, thứ tự Tab và email có/không tài khoản cùng câu trả về. U15-01 hộp hỏi lưu mật khẩu **chưa chạy** trên Chrome/Safari thật; không lấy Playwright làm bằng chứng. PM duyệt ảnh trước/sau theo ủy quyền, lưu cho chủ dự án xem lại; giữ AC13. |

## 2. Hai phát hiện ngang: chỉ thiếu hoặc có bằng chứng theo từng ô

| ID | Bằng chứng có thể dùng | Còn thiếu / không được suy rộng |
| --- | --- | --- |
| F-17, F-104 | [Sổ 16 dòng](ra-man.md): 1–3/12 có ảnh `f79f0adb`; 4/6/8 có ảnh thường `01da52da`, tải/lỗi `8361a502`; 5/11 có tải/503 ở `6a11ede4`; 14–16 có đúng vai/SHA `e2b61458`. #157 merge `92f0ce44`, QC2 28/28 và CI 23/23 trên `d60e1f72`; đối chứng Linux 3/3 mỗi SHA cha/head. | Dòng 1 **CHƯA ĐẠT** retry trên `f79f0adb`; #176 `6a41f23b` QC2 21/21 Mac, chờ CI và gói cuối. Dòng 7 giữ cổng P-11-330 trên gói. Dòng 9 `@real` **CHƯA CHẠY**; dòng 10 cần ảnh/log có chủ đề/so sánh và lỗi; dòng 12 fixture không chứng minh geofence/gateway; dòng 13 thiếu ảnh/log ứng viên; dòng 14 thiếu WebKit BFCache. 15/16 là trạng thái cuối, không giả GET 500. Giữ tải/lỗi trong từng dòng, không thêm dòng 17. |

## 3. Đã có bằng chứng một phần: giữ các ô còn thiếu

| ID | Đã có theo phạm vi | Phần cần đối chiếu hoặc dẫn log đích danh |
| --- | --- | --- |
| F-01–F-06, F-21, F-43, F-82 | #64 `fea883ed`, QC2 `a2757e9c`, ảnh CI Linux `b34eb98f`, T6 `/` và `/chat` trên cặp đã đo. | Dẫn lại token/typography, focus, nút login khóa, viền Thư viện đúng caller. Trên SHA tích hợp chỉ kiểm lại phần thay đổi; không dùng T6 thay axe, kết quả landing hoặc ảnh cuối. |
| F-10, F-11, F-13, F-15, F-25, F-30 | #77 `b40a5a54`, `33fb4559` CI 23/23; QC2 U02 và ảnh. | K10 ảnh thang xám; khung ở 390 và biên 719/720; ngày giờ tại caller đã đổi sau #77. F-13 chỉ sửa thanh trượt, không mở lại màu công tắc. |
| F-08, F-18, F-20, F-50 | #77/#95: K và U03 riêng; P-11-247 có quét hai tab Chấm bài GV 390. F-20: ADMIN Cấu hình LLM `6a11ede4` có 39/39 mỗi cỡ; không suy sang hai màn khác. | K3/6/7 trên caller đã đổi và vai hợp lệ; không có log **Safari thật** cho dòng 60 → Back/đổi lọc/cỡ (WebKit là đối chứng, không thay). F-20 cần dẫn đúng vùng bấm Nhật ký/Ngân hàng câu hỏi; caller LLM trên SHA chốt nếu khác. |
| F-09, F-14, F-27 | #95 `97bd5728`, QC2 U03 7/7 và nhãn 9/9; #155 đã merge. | Kiểm hàng có/không đích và nút độc lập sau gộp Hôm nay, 390 giữ không mở nhầm; không suy từ ảnh nhãn sang keyboard/touch. |
| F-23, F-28, F-60, F-75 | #103 merge `9a4521f9`; QC2 U04-01…05 trên `0ee87f7a`. | Tiêu đề/thẻ dài 390, nhãn theo vai, một Panel/đường kẻ, lọc chủ đề và nháp khi khóa trên SHA cuối; không ghi Sprint 12 đã giao từ F-75. |
| F-53, F-55, F-78, F-79 | #108 `430772b4`, #119 `0e9e83dd`, có ảnh luyện và màn chiếu ở `6a11ede4`. | Giữ hai ca WebKit mất mạng hoàn toàn từng đỏ cả trên nền, không ghi đạt hay chưa chạy. Ghép lượt mở vòng/thanh lưu, và luyện đang làm dở, kết quả/bảng ở SHA chốt. |
| F-12, F-16, F-29, F-32, F-42 | Nhiều PR nền đã merge, chỉ một phần đã áp FE. | Không đóng theo một caller: SettingRow lớp/Tích hợp/LLM; CTA rỗng Tài liệu–Sổ điểm–LLM; bảng chữ Insights còn #168, nhãn Nhật ký/LLM phải giữ; placeholder ở hai màn; viền/bóng AuthShell sau PR-15. |
| F-67, F-68 | #150 `6a11ede4`, head `6f344007` QC 20/20; backend ACK #146 áp **gateway**, không phải UI 07. | Lượt ghép 07↔09: hai nháp/version chung, ghi xen, mất ACK/422/500; tọa độ–bán kính, chặn rời qua AppShell/Palette, không mất chữ. |
| F-95, F-96 | #113 `55805211`, head `1138fdce`, QC2 4/4. | Đối chiếu ADMIN đúng vai/cỡ trạng thái, nhãn và lọc; ca `qc-real-audit` giữ phép tra đối tượng theo S08, không dựa vào cột bị bỏ, không ghi đã kiểm thật nếu chưa có log. |
| F-24, F-33, F-45–F-48, F-69–F-71, F-86, F-103 | #155 merge `c1eb108a`, `80ee2a4e` CI 23/23. QC2 F-24/F-103 **5/5** trên `80ee2a4e`, có ảnh 360/390/1440. PR-00 đóng 5/5; `e2b61458` có lát lỗi/guard. | Không chuyển verdict F-24/F-103 sang cả nhóm. Còn chốt Hôm nay bốn vai, ADMIN có việc/rỗng, hai cột và một CTA, SV C-1/mã sai, AppShell/Palette trên SHA gộp. |
| F-51, F-52, F-57, F-58, F-59 | #153 merge `e1abf9a1`, head `af1d71a4` CI 23/23; QC2 X1 5/5, có lượt `8361a502` đối chứng Kết quả Staff lỗi. | Dẫn theo màn: Sinh viên bốn cột đúng giá trị, Back/scroll; Chấm bài đúng trạng thái; câu hỏi bộ lọc và chip; Bài thi ngày/đích, Kết quả `virtual-page`/thử lại. Không thay dữ liệu SV hoặc trạng thái phúc khảo. |
| F-56, F-61, F-62, F-63 | #164 merge `76a26fb3`, `ed5229af` CI 23/23, Linux 190 đạt, frame 0/368; `@real` chưa chạy. | Tài liệu P-11-327: đúng ID READY hai lớp, menu, hoàn nguyên/Thử lại, lẻ 5 lần/reload, quyền và trở về ban đầu; đối chứng quyền gateway thật trên fixture cô lập, không dùng mock. Sổ điểm X3 và dòng 9 sổ; Lịch ICS theo vai/phím/375 và liên kết từ thông báo. L44 trên web thiếu dữ liệu thông báo, không phải lỗi xác nhận. |
| F-87–F-94, F-102 | #117 `5f20c44a`, TL/QC2 trên `48db9bc2`, CI 23/23. QC F-91 **5/5** trên `48db9bc2`, có ảnh ADMIN 1440/390. | Không chuyển verdict F-91 sang cả nhóm. Dẫn phần dữ liệu/rỗng/lỗi của Quan sát AI (thư lỗi chỉ khi có hoặc GET lỗi, dữ liệu che), menu/trạng thái Người dùng và Tích hợp theo quyền. |
| F-98–F-101 | #109 `220861e8`, QC 18/18 trên `d230f739`, CI cuối `bf76e6f3`. | Dẫn riêng ca 0/một/nhiều provider, hạn mức, «⋯»/công tắc đúng tên truy cập, GV chỉ xem và không lộ khóa. Không lấy số vùng bấm F-20 để thay kiểm chữ, quyền hoặc dữ liệu. |

## 4. Không cần tìm bằng chứng sửa cho phần đã quyết bỏ

| ID | Lý do theo SRS §1 |
| --- | --- |
| F-07, F-22, F-31, F-34, F-35, F-54 | Trái quyết định hiện hành: giữ nền/phông/đỏ đúng vai, ô ngày gốc, logo/chuông và hướng dẫn phím tắt Điểm danh trên desktop. |
| F-19, F-26, F-41 | Phát hiện sai hoặc đã có: vùng bấm Điểm danh 44×44, tab có mép mờ, khung đăng nhập căn giữa. |
| F-97 | Không gộp hàng Nhật ký vì phân trang làm sai số đếm. |

## Giao chốt kỳ tổng kết

- **Kiểm theo hệ thống, không tự lấp ô:** G1–G8 và axe/K theo vai × 1440/390, có bản cha, ghi trạng thái/lớp phủ, bổ sung mốc 375 và 719/720 đúng ca. U03-02 Safari thật và U15-01 native theo phiếu buổi sáng. Bảy luồng F1/F3/F4/F6/F9/F11/F14 trong `FLOWS` ở 1440/375 vẫn chưa có một lượt trọn đủ trên cùng SHA tích hợp; mã luồng không phải F-ID của bảng này. Không lấy tổng CI hoặc ảnh để chấm luồng.
- **Cách đếm:** 72 ID ở §3 có ít nhất một lát đối chứng, **không phải 72 ID đạt**. «Thiếu ảnh» nghĩa là thiếu ảnh đáp ứng SHA/vai/cỡ/trạng thái cần chốt, kể cả khi đã có log; «chưa kiểm thật» không phủ nhận một ca giả lập đã chạy. Không suy «thiếu dữ liệu» khi chưa thử.
- QC `t1h` giữ phần PR-15 theo P-11-332. PM duyệt ảnh sản phẩm theo ủy quyền (P-11-347); chủ dự án vẫn trực tiếp quan sát hộp hỏi lưu mật khẩu. QC2 giữ P-11-330 theo plan. Chỉ PO ghi đã sửa/bỏ/ghi nợ sau cổng. Không cấp quyền chạy web, không đụng Sprint 12.

### Dẫn chứng theo SHA và người chốt

Phân công do PM chốt. Giữ SHA của từng lượt thay vì gán lên mốc gom. Đường dẫn dưới đây tương đối với hồ sơ bằng chứng 11.5, không phải ảnh cuối trên SHA tích hợp.

| Ô / người chốt | Đã kiểm hoặc đã chụp, theo SHA | Thiếu ảnh đúng SHA | Chưa kiểm thật / chưa có kết quả ứng viên |
| --- | --- | --- | --- |
| F-24/F-103 · QC2 | `80ee2a4e`: QC2 **5/5**, Chromium cục bộ, API giả (`pr09/qc2-f24-f103-80ee2a4e.md`, `pr09/80ee2a4e-f24-f103.log`). ADMIN 360/390 mặc định: topbar 56 px, «Toàn hệ thống» và mỗi nhãn đáy một dòng; 200%: nhãn đáy hai dòng không cắt, topbar có ellipsis. 1440 sidebar đủ chữ; click đúng đích. SV/TA bị chặn ba deep link, 0 API quản trị. Giữ ảnh/log lịch sử `aebcf1c7`/`8df65801` riêng. | Đủ ảnh cho phép kiểm trên `80ee2a4e`, gồm hai mức chữ và sidebar; không còn thiếu ảnh trên head này. | Ba tệp `AppShell.tsx`, `AppShell.module.css`, `nav.ts` không đổi giữa `80ee2a4e` và #169. Đây là đối chiếu mã, không phải lượt chạy ở SHA tích hợp, kiểm RBAC ở gateway thật hay hậu kiểm web. |
| F-91 ADMIN · QC | `48db9bc2`: QC **5/5** trong `pr12/qc/48db9bc2-f91/playwright.log`. 1440 đầu bảng dùng `surface-subtle`; 390 là danh sách, không tràn. Giữ tải/500/«Thử lại», trang kế không trùng và đúng trạng thái lưu trữ. `6e101965` giữ làm đối chứng S12-9. | Đủ ảnh 1440/390 trên `48db9bc2` cho tải, 500, dữ liệu và đã lưu trữ (`pr12/qc/48db9bc2-f91/`). Không cần lấy ảnh dev không ghim SHA thay. | Phép kiểm dùng API giả cục bộ; không ghi đã kiểm trên SHA tích hợp, gateway thật hoặc web. |
| Sổ PR-11 dòng 1–3/12 · QC2 | `pr11/qc2/ket-qua-0b911832.md`: ảnh `f79f0adb`, log 18 đạt/2 trượt đều ở retry MCQ; ảnh mốc `ee84742f` và lưới GV `430772b4` là đối chứng. | Có 49 PNG trên `f79f0adb` cho phạm vi đã kiểm, cảnh báo code có thêm 375. Không lấy ảnh đó cho gói cuối hoặc đòi ảnh chạy code ở 390. | #176 `6a41f23b` QC2 21/21 Mac, chờ CI. Dòng 12 chỉ UI/HTTP giả; còn thiếu kiểm gateway cho lệch vị trí, mở vòng và mã hết hạn 60 giây. |
| U03-02 Safari · Chủ dự án, lượt sáng | `43537b6c`: `pr03/43537b6c/webkit.log` và `webkit-isolate-v2.log` có đối chứng Playwright cho Back dòng 60 và đổi lọc/cỡ. | Không lấy ảnh WebKit làm ảnh Safari; ưu tiên log quan sát đúng trình duyệt. Dùng [phiếu kiểm tay](KIEM-PR10C-13-15.md#phiếu-kiểm-tay-buổi-sáng--safari-và-hộp-hỏi-lưu-mật-khẩu), nguồn `0c8e37c9e3`. | **CHƯA CHẠY Safari trên macOS**: dòng 60 → Back, đổi lọc và 1440↔390. Chỉ bản thử tách biệt và tài khoản giả, không dùng tài khoản cá nhân. |
| Dòng 7 và 9 · cổng áp FE / `@real` | #157 `d60e1f72`: `p11-330/qc2/d60e1f72.log` 28/28 đúng fixture; `p11-330/linux-157-run-final.log` 3/3 mỗi nền `0035b94c` và head. #164 `ed5229af`: CI 23/23 và log Linux 190 ca, frame 0/368. | Dòng 7 có ảnh cũ đúng fixture #157, chỉ chốt SHA qua cổng. Dòng 9 có ảnh `89b467d4`, cần ảnh đúng ô 409/tải/lỗi/vai trên SHA bàn giao. | #157 chưa khép cổng áp FE từ bằng chứng này. #164 chưa chạy `@real`; không suy quyền gateway thật của Tài liệu hoặc Sổ điểm từ log mock. |
