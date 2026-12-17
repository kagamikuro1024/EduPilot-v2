# Sprint 12: quyết định sau thẩm định

PM chấp nhận S01–S16 ngày **14/12/2026**. Nguồn: lượt thẩm định Sprint 12 của Tech Lead và quyết định PM cùng ngày. Bảng ghi trạng thái **tài liệu** tại thời điểm duyệt. Mốc cho phép viết mã xem K1 của [plan](plan.md); thời điểm áp dụng K8 theo S23.

| # | Vấn đề | PM chốt | Nơi nhận | Trạng thái |
| --- | --- | --- | --- | --- |
| S01 | Đếm ở đầu chuỗi bỏ sót lô nhúng và có thể tính decision. | Tính mỗi lần thực gửi sinh chữ hoặc nhúng, kể cả probe. Không tính decision. Hết trần nhả permit, ngắt chuỗi, không fallback hay báo breaker. | Đợt 0 §3.1, §4; US-TH-09 AC1, AC6 | Đã vá |
| S02 | Worker có thể tính câu AI của SV vào nhóm việc nền. | Máy chủ lấy vai trong lớp lúc đăng và lưu nhóm theo việc; không đổi khi thay danh tính, người đăng đổi vai hay rời lớp. | Đợt 0 §3.2, §4; SRS §5.12; US-TH-09 AC5 | Đã vá |
| S03 | Một mẫu `429` rồi im lặng không xác nhận hết lượt; chuỗi liên tục không được mất ở phút 61. | Hai mẫu `429` cách nhau ít nhất 10 phút, không có thành công ở giữa. `5xx` và im lặng không ngắt cũng không thêm mẫu; lời gọi thành công xoá chuỗi. | Đợt 0 §2.2, §4; SRS §3.2; US-TH-08 AC1 | Đã vá tài liệu; 0a vẫn chờ K1 |
| S04 | Nhánh hoãn cũ có thể coi job đã giao xong hoặc làm mất lần thử của chấm bài. | Job về `QUEUED` cùng giao dịch dời outbox; chấm bài hoàn lần thử, bỏ lease. Giữ mốc hoãn đầu qua giao lại để áp giới hạn 3 ngày. | Đợt 0 §3.6, §4; US-TH-09 AC9 | Đã vá |
| S05 | Bật giữa ngày khi bộ đếm mới bằng 0, hoặc khi worker chưa biết hoãn, cho kết quả sai. | Bật lúc 00:00 giờ Việt Nam khi cả gateway và worker có 0c. Đối chiếu lần thực gửi, tách probe, decision và lô nhúng. | Đợt 0 §5; US-TH-09 AC10; plan §2 | Đã vá |
| S06 | Luật chặn sáng tác là ngoại lệ của chế độ tắt; số lời gọi khi kiểm đăng khác khi worker trả lời. | Luật chặn sáng tác luôn áp. Khi tắt/lỗi dùng luật và sàn cũ. Threads chỉ hỏi `pham_vi`, dùng bảng phạm vi D2a với biên cosine 0,36/0,52 và `pham_vi` 0,25. Sàn nhãn 0,50 và 0,70 cho `NGUOI_KHAC` chỉ áp với `duong` ở Chat. Đếm riêng lúc đăng và khi worker trả lời; đo có/không có vectơ dùng lại. | Đợt 0 §2.5, §4; US-TH-08 AC6–AC11, US-TH-05 AC23; plan §5 | Đã vá theo #70 (`378ea6df`), K9 đạt. K1 vẫn chờ chủ dự án. |
| S07 | Chỉ mục thiếu lớp; bản sao cũ chưa thể có hai lý do mới. | Bắt đầu chỉ mục bằng `course_id`, giữ `(created_at, id)` và hai khoá duy nhất của AI. `Up` trước khi thêm hai lý do, kiểm ánh xạ khi `Down` rồi `Up` lại. Tách ca `Down` từ chối. | SRS §5.3, §5.14; US-TH-01 AC15; G4 | Đã vá |
| S08 | Chỉ xoá chữ và tên chưa đủ để giữ kín bài không còn hiện. | Dùng cùng phép chiếu theo người đọc tại mọi góc đọc; dòng giữ chỗ chỉ có ID, trạng thái mất, điều hướng và đếm theo quyền. | SRS §2, §6.4; US-TH-01 AC7 | Đã vá |
| S09 | Bài không công khai có thể lọt vào ngữ cảnh; câu hỏi có thể mất hiển thị khi job đang chạy. | Chỉ dùng nội dung cả lớp thấy, trung tính hoá tag, kiểm lại dưới khoá khi lưu. Worker xác nhận câu ẩn thì kết thúc job và ACK; không ghi AI, skip giả, chuông hay outbox trả lời. Chỉ `Unhide` và «Giữ bài» thực sự làm `THREAD` ẩn→hiện cuối giao dịch mới xếp lại nếu chưa xoá và `PENDING`: `EnqueueTx` đúng một lần trong tx, owner tác giả gốc, không `Take`/`queueAnswer`, lỗi thì rollback. Không đặt trong helper `unhide`; tự ẩn→ẩn tay, bỏ ẩn lặp và trạng thái cuối có 0 enqueue. Không áp kết quả sai `version`. | SRS §3.3; đợt 0 §2.5/§4; US-TH-05 AC6 và US-TH-08 AC6 | Đã vá; PO/TL chốt ranh job câu AI đầu. |
| S10 | Mục tri thức không cập nhật khi bài người đã tag bị ẩn hoặc xoá. | Ẩn, tự ẩn, bỏ ẩn, xoá bài người đã tag thì chỉ đồng bộ mục AI trỏ vào bài đó; kiểm cả kết quả truy xuất. | SRS §5.9; US-TH-06 AC3 | Đã vá |
| S11 | Lượt đã hết hạn có thể ghi hoặc hoàn nhầm lượt mới. | Mỗi lượt có mã riêng. Quá 10 phút thì hết hiệu lực, hoàn lượt cũ; kết quả muộn không ghi, không báo, không đổi lượt mới. | SRS §3.3, §5.2, §5.11–12, §6.6; US-TH-05 AC11, AC19 | Đã vá |
| S12 | Chọn câu hay nhất tăng version nhưng không đổi chữ. | So chữ sau khi trung tính hoá tag dưới khoá. Chỉ sinh lại khi đầu vào đổi, tối đa một lần; chọn/bỏ chọn không tự gây gọi lại. | SRS §3.3; US-TH-05 AC16 | Đã vá |
| S13 | Đổi khoá chuông làm chủ câu hỏi cũ nhận lại chuông. | Giữ `reply:{post}` cho ba loại liên quan tới cùng bài; khi sửa chỉ báo người mới chưa từng được báo về bài đó. | SRS §5.13; US-TH-02 AC3 | Đã vá |
| S14 | Dấu gõ hoặc dán trùng với tag thật. | Thoát dấu trong chữ người dùng khi lưu. Chỉ bộ chọn tạo tag; dùng cùng cách đọc khi kiểm, lưu, đọc, sửa và mở nháp. | SRS §5.7, §6.2, §7.3; US-TH-04 AC7 | Đã vá |
| S15 | Thay quyền có thể làm sót bài trước con trỏ; mở từ chuông có thể lặp nhánh. | Tải lại từ đầu khi bỏ ẩn/đổi quyền. Ghép theo ID và chỉ tiếp con trỏ từ đoạn đã đọc liên tục. | SRS §6.3, §7.5; US-TH-01 AC3; US-TH-02 AC1 | Đã vá |
| S16 | Tắt `@AI` nhưng đường thử lại vẫn có thể nhận việc mới. | Tắt thì chặn cả thử lại, `can_retry=false`. Việc đã nhận vẫn chạy; chờ cả outbox và hàng cạn rồi mới hạ worker. | SRS §5.14, §6.6, §6.8; US-TH-05 AC11; plan §4 | Đã vá |

## Vòng hai — PM đã duyệt 14/12/2026

| # | Phần còn hở ở `f72fa75460` | Chốt bổ sung | Nơi nhận |
| --- | --- | --- | --- |
| S11 | A đã hết hạn rồi bị xoá có thể bị đếm lại qua dấu đã sinh. | Hết hạn trước khi xoá thì chốt hết hạn, hoàn lượt cũ, không đếm lại. Xoá lúc còn hiệu lực và đã sinh thì giữ T-7, không hoàn sau 10 phút. Worker tự chốt lượt thất lạc theo mã. | SRS §3.3, §5.11, §5.15; US-TH-05 AC17, AC19, AC25 |
| S14 | Bỏ thoát `body` trước khi trả JSON làm tag thật trùng với chữ. | `\` là ký tự thoát; giữ dạng đã thoát qua POST → GET → PUT, chỉ bỏ khi dựng chữ. Đếm 8.000 ký tự trước thoát; bài cũ không tag vẫn hiện chữ gốc. | SRS §5.7, §6.2, §6.4, §7.3; US-TH-04 AC7 |
| S16 | AC25 vẫn hứa nút khi tắt; câu hỏi mới vẫn có thể đưa việc vào hàng đang vét. | Chỉ hiện `Thử lại` khi bật và còn đủ điều kiện. Chuyển nguồn `thread.answer` mới về `ep:ingest` trước; vét outbox/hàng/việc đang chạy rồi mới hạ worker. | US-TH-05 AC25; SRS §5.14; plan §4–5 |

## S18 — Tắt trần tổng khi lùi đợt 0

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S18 | `MAX=0` tắt cả ba trần dù hai biến phụ còn dương, không truy cập Redis cho trần. Việc đã hoãn vẫn chạy đúng giờ. Chỉ so từng biến phụ ≤ `MAX` khi `MAX>0`; sai định dạng hoặc âm luôn báo lỗi. Đồng bộ SRS đợt 0 §3.3, §4 và §5. | QC 2 thêm ca lùi với cả hai biến phụ còn dương và kiểm giờ chạy lại. Selector giữ `TestSystemCapAlert`, chạy đúng các package có ca; không tính lượt không chạy ca. | **CHẤP NHẬN** 14/12/2026. Chỉ đặc tả; không bật cổng hay đổi máy. |

## S17 — Điểm gọi cổng phạm vi cho câu AI đầu

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S17 | Giữ đúng ba cổng D60. Chỉ thêm một lời gọi `Cascade` ở `backend-go/internal/thread/scope.go`, trong `(*Service).decideScope` (`thread.decideScope`), cho worker trả lời câu AI đầu. Không thêm lời gọi trực tiếp `Decide`. Không bật cổng. | `TestDecideCallersAllowlist` ghim đúng tệp, hàm, một lời gọi và tên `Cascade`. Spy kiểm đúng một câu `pham_vi` qua `CHAT_ROUTING`, làn `NEAR_REALTIME`; chỉ gửi tiêu đề và thân đã che, không tác giả, ID, lịch sử hay log thô. Khủng hoảng và sáng tác dừng trước mọi lời gọi. `search_library` chạy với quyền `STUDENT`, kể cả người hỏi là giảng viên. Tắt ở hệ thống hoặc lớp: 0 lời gọi decision. Giữ ngưỡng và fallback của [S06](../../specs/FEAT-thread-discussion/SRS-DOT-0.md#25-câu-ai-đầu-đi-qua-cổng-phạm-vi). | **CHẤP NHẬN** — PO và Tech Lead, 14/12/2026. Dev triển khai sau khi xử lý sự cố D60. D60 chỉ cập nhật cùng K6. |

## S19 — Một lần gửi dự phòng khi kiểm bài đăng

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S19 | Đợt 0a: mỗi lượt `CheckPublish` thực gửi tối đa một lần dự phòng (`M ≤ 1`) trong hạn 6 giây; kiểm lại bản đã che là lượt mới. Có thể bỏ đích hở mạch trước gửi; đã gửi thì không retry/chuyển đích, kể cả `429`, `5xx`, lỗi mạng, quá hạn hoặc JSON sai. Dự phòng lỗi trả `503 POST_CHECK_UNAVAILABLE`, giữ chữ, không lưu, không `pii_events`. Chỉ `ErrDailyCap` trước gửi cho phép về luật vì trần hệ thống; giữ nhánh Jev `QUOTA`, audit, breaker và permit. | Spy hai đích, kiểm lần thực gửi khi đích đầu lỗi hoặc hở mạch; trần trước gửi là 0, kiểm lại bản che có hạn riêng. Đối chứng người gọi `CLASSIFY` khác vẫn retry/fallback. | **CHẤP NHẬN** — PO/TL, 14/12/2026. Chấp nhận thêm 503 khi lỗi thoáng qua; dev làm riêng 0a sau khi xử lý ưu tiên áp D60 web. Không bật cổng. |

## S21 — Xác nhận lượt gửi và chuỗi 429 Jev qua Redis

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S21 | Bổ sung S03: mọi caller Jev thật dùng trạng thái Redis chung theo provider/model. Qua che dữ liệu, budget, permit, breaker rồi mới `begin` có ID/deadline; kiểm trần và cấp lượt nguyên tử. Bị chặn không tăng; Redis xác nhận hết trần vẫn `QUOTA`. Không xác nhận `begin`: 0 HTTP Jev, `ERROR`, `CheckPublish` vẫn theo Structured S19. Mất ACK có thể đã giữ lượt nhưng chưa gửi HTTP. `finish` nguyên tử theo thứ tự Redis: thành công xoá mốc, `5xx` không thêm/xoá, mẫu `429` hiện tại cách mốc ≥10 phút mới `QUOTA`. Pending còn hạn không cản xét, không tính lỗi. Pending quá hạn chưa finish làm mất căn cứ dùng chuỗi cũ; bỏ finish muộn/trùng. Không TTL mốc 429, dọn có giới hạn trong hạn 800 ms, không map cục bộ. | SRS đợt 0 §2.2/§4; US-TH-08 AC1/2; plan 0a. QC 2 kiểm gateway/worker, `t0 429 → t6 thành công mất finish → t12 429 = ERROR`, tải chồng, mất ACK, trần, lượt giữ và HTTP thật. | **CHẤP NHẬN** 14/12/2026 — PO/TL. Chỉ đặc tả; chưa chạy CI. |

## S22 — Chỉ trả lời vế học độc lập trong câu ghép sáng tác

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S22 | D60, PII, quyền và hỏi hộ xét bản gốc. Chỉ khi có yêu cầu sáng tác **và** vế học độc lập mới đưa nguyên văn vế học đã che vào nhúng/Jev/truy xuất/sinh. Giữ bản hiển thị, không đọc/ghi cache đáp án ghép. Threads kiểm toàn văn ở `CheckPublish`/`CheckPost` khi tạo, sửa, kiểm bản che, kể cả nhúng riêng tư. `Answer` không dùng embedding toàn bài vào RAG/cosine sau khi cắt; chỉ nhúng vế học tối đa một HTTP/lần xử lý, cache nhúng theo chữ + tuyến, không lưu vào cột toàn bài. `ThreadSimilar`/`ThreadSetSimilarOf` vẫn dùng vectơ toàn bài đã lưu đúng phiên bản; thiếu thì không nhúng bù hoặc gán bằng vectơ vế học. Chat `Send`/`Retry`/lượt sau lọc `Previous`/`Prior`/`History`, không lùi qua ranh, không để mồ côi; không chắc thì bỏ cả cặp. `@AI` đợt 3 chọn tối đa 6 bài đúng quyền trước khi lọc từng phần kể cả bài gốc, không lấy bài thứ 7 bù. | SRS đợt 0 §2.5, US-TH-08 AC11, US-TH-05 AC6, Chat §4.5/§4.7.6 và AC D2a/A3. T0A-15/18 spy nội dung, không chỉ đếm: có/thiếu vectơ toàn bài, sau sửa, Chat `Send`/`Retry` và lượt sau; tách HTTP kiểm đăng và worker. Giữ một `pham_vi` cho câu AI đầu, quyền `STUDENT`, không ID/`duong`; đối chứng câu thường, nhiều ý cá nhân không sáng tác và rào an toàn trên bản gốc. | **CHẤP NHẬN** — PO/TL. Không đổi schema, ngưỡng, hạn 800 ms, số lời gọi Chat hay công tắc; không tự bật đợt 3. QC 2 quản lý tệp ca thử. |

**Làm rõ ranh lịch sử Chat (S22, PO/TL chốt).** `Send` và `Retry` cắt từ mới đến cũ trước `Previous`/`Prior`/`History`, giữ cặp hợp lệ mới hơn. Lượt cũ ghép đã lọc hoặc thuần sáng tác: cắt cả cặp và mọi lượt cũ hơn, không giữ riêng vế học vì không chứng minh được câu trả lời cũ sạch. `ASSISTANT` không xác minh được `USER` gốc cũng là ranh, kể cả đã có `intent`. Chỉ `JOIN` đúng `reply_to`, cùng phiên và vai `USER` mới xác minh được. Không suy cặp bằng thứ tự, giờ, trace hay `intent`. Tin gốc ngoài `LIMIT` chỉ dùng xét ranh, không thêm vào trang hay xuất trợ lý lẻ. `USER` thường chưa có trợ lý không tự tạo ranh. Giữ bốn intent loại khỏi ngữ cảnh và lượt cá nhân chỉ vào `Prior` trong hai danh sách. Không đổi lịch sử hiển thị. Lượt hiện tại `Send`/`Retry` vẫn giữ vế học đã che; `@AI` đợt 3 vẫn lọc từng phần. Ca đối chiếu ở AC D2a/A3.

## S23 — Thứ tự phát triển và áp Sprint 12

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S23 | Một PR cho cả sprint. K8 không chặn viết mã và kiểm thử cách ly đợt 3. QC kiểm tay khi dev bàn giao toàn bộ; TL rà toàn bộ diff trước merge. | Giữ commit đủ 0a/0b/0c trước migration `00033`; CI phải đạt trên chính SHA đó trước khi áp riêng đợt 0. K7/K8/G0 phải đạt trước khi áp phần phụ thuộc. G9 và PM duyệt trước khi bật `@AI`. Giữ S05, S16 và mọi ngưỡng. | **CHẤP NHẬN** 17/12/2026, PO và TL theo chỉ đạo của chủ dự án. [Plan §§1–4, 6](plan.md), thứ tự story trong [US](../../specs/FEAT-thread-discussion/US.md). |

## S24 — Lý do bỏ qua sau `00033` và số câu hỏi trong một decision

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S24 | Đổi kỳ vọng kiểm thử theo mốc lược đồ và loại lượt AI. [SRS](../../specs/FEAT-thread-discussion/SRS.md) §5.2 dẫn tới §5.5 cho `forum_posts.ask_skip_reason`; §5.4 quy định `forum_threads.ai_skip_reason` của câu AI đầu. | Kiểm riêng các trường hợp dưới đây. Giữ ngưỡng, số lượt gọi và các kiểm tra tác dụng phụ. | **CHẤP NHẬN** 17/12/2026, PO. Chỉ đổi kỳ vọng tương ứng, không sửa AC hay lược đồ. |

- **Đợt 0, trước `00033`:** giữ kỳ vọng cũ cho câu AI đầu: hết lượt người dùng ghi `LLM_UNAVAILABLE`, bị cổng phạm vi chặn ghi `LOW_SCORE`. Khi đủ điều kiện gọi cổng, S06/S17 chỉ hỏi `pham_vi` một lần, không `duong` hay `xin_loi_giai`.
- **Từ `00033`:** `TestThreadAIDailyQuota` đòi `QUOTA` khi xác nhận hết lượt người dùng. Redis lỗi không đọc được hạn mức vẫn là `LLM_UNAVAILABLE`. Cả hai ca vẫn đăng bài, không xếp việc AI.
- **Phạm vi sau `00033`:** trong `TestThreadScopeGate` và các ca chặn theo luật sáng tác, chỉ kết luận ngoài phạm vi mới ghi `OUT_OF_SCOPE`; câu AI đầu bị loại vì lý do này không thành việc chờ Staff. Không có tài liệu được phép ghi `NO_CONTEXT`; có tài liệu nhưng dưới sàn ghi `LOW_SCORE`. Không đổi đồng loạt các ca `LOW_SCORE` thành `OUT_OF_SCOPE`.
- **Đợt 3, cả câu AI đầu và `@AI`** (FR-20, [US-TH-05 AC5/15/23/24](../../specs/FEAT-thread-discussion/US.md), [SRS đợt 0 §2.5](../../specs/FEAT-thread-discussion/SRS-DOT-0.md)): kiểm riêng từng loại lượt. Khi gọi cổng, mỗi lượt gửi đúng một decision chứa cả `pham_vi` và `xin_loi_giai`. Cả hai áp dụng cùng luật phạm vi và liêm chính: ngoài phạm vi thì không sinh chữ; trong phạm vi thì trả lời đầy đủ câu khái niệm, chỉ gợi ý khi xin lời giải hoặc không xác định chắc về liêm chính.

## S25 — Đọc lại các đoạn đã trích để nhúng tiếp

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S25 | Chỉ thêm `IngestPartialChunks` vào danh sách đường đọc của `TestNoUnscopedChunkQuery`. Khi hết lượt giữa lúc nhúng, worker giữ phần đã trích và chỉ nhúng tiếp phần còn thiếu theo [SRS đợt 0 §3.6](../../specs/FEAT-thread-discussion/SRS-DOT-0.md). | Giữ kiểm `course_ids` cho mọi đường đọc, kể cả `IngestPartialChunks`. Chỉ trả đoạn đúng `document_id`, có lớp yêu cầu trong `course_ids`, tài liệu chưa `READY` và không thuộc loại `THREAD_KNOWLEDGE`. Kiểm riêng hai ca: đúng tài liệu nhưng sai lớp; đúng lớp nhưng là `THREAD_KNOWLEDGE` chưa `READY`. Cả hai phải trả 0 đoạn. | **CHẤP NHẬN** 17/12/2026, PO. Không miễn kiểm hoặc thêm đường đọc khác. |

## S26 — Năm thao tác HTTP mới sau `00033`

**CHẤP NHẬN** 17/12/2026, PO. Mốc đợt 0 giữ **345** thao tác OpenAPI. Sau `00033`, khi đủ năm thao tác mới ở [SRS §6.1, dòng 3–7](../../specs/FEAT-thread-discussion/SRS.md), đổi số kỳ vọng và thông báo lỗi trong `backend-go/internal/contract/contract_test.go` thành **350**. Đếm theo phương thức và đường dẫn, không tính lại các thao tác chỉ đổi hợp đồng.

Tiền tố `/api/v1/courses/{id}`. Với từng thao tác, gửi yêu cầu HTTP thật và đối chiếu phản hồi với OpenAPI cho **mọi mã trạng thái** đã khai báo, kể cả lỗi chung. Không miễn kiểm thao tác hay mã nào.

| # | Thao tác | Quyền | Thành công |
| --- | --- | --- | --- |
| 3 | `GET /posts/{pid}/replies` | Thành viên | `200` |
| 4 | `PUT /threads/{tid}/best-answer` | TA, TEACHER | `200` |
| 5 | `DELETE /threads/{tid}/best-answer` | TA, TEACHER | `204` |
| 6 | `POST /threads/mentionable` | Thành viên | `200` |
| 7 | `POST /posts/{pid}/ask-ai/retry` | Chỉ thành viên đã tag | `202` |

Theo [US-TH-07 AC8](../../specs/FEAT-thread-discussion/US.md), kiểm **từng thao tác** với đủ sáu nhóm: STUDENT, TA, TEACHER, ADMIN, người ngoài lớp và người đã rời lớp. Chỉ tính thành viên `ACTIVE`; ADMIN nhận `403` ở cả năm đường. Với dòng 7, kiểm cả thành viên không phải người đã tag. Kiểm quyền không thay kiểm hợp đồng HTTP và ngược lại.

## S27 — QC kiểm tay thay cho E2E mới (N7)

**CHẤP NHẬN** 17/12/2026, PO theo lệnh chủ dự án. Dev đưa unit/integration test vào cùng PR. Không viết hoặc chạy E2E mới cho Sprint 12. Giữ kiểm hồi quy sẵn có trong CI. QC dùng trình duyệt omp kiểm tay **từng tình huống ở cả 1440 và 375 px**: F4 đường chính và mọi nhánh lỗi (US-TH-07 AC2–3), duyệt nhiều câu AI và các ca hết trần ở đợt 0. Giữ toàn bộ AC, phân quyền, bộ đo và ngưỡng; kiểm tay không thay kiểm HTTP hay số đo. Xem [plan G5](plan.md), SRS §9.1 và SRS đợt 0 §4.

## S28 — Bổ sung mã HTTP còn thiếu trong hợp đồng (N4)

**CHẤP NHẬN** 17/12/2026, PO. Khai báo đúng phản hồi thực tế trong `backend-go/api/openapi.yaml`. Với từng cặp thao tác và mã bổ sung, kiểm bằng HTTP thật trong `internal/contract`, đối chiếu cả mã trạng thái và nội dung lỗi. Không miễn kiểm, không thay mã đang có hay thêm thao tác. Giữ số đếm S26: đợt 0 là 345, đủ năm thao tác mới sau `00033` là 350.

| Mốc | Thao tác | Mã cần bổ sung và kiểm |
| --- | --- | --- |
| 0 | `createLLMProvider` | `429 AI_DAILY_LIMIT`, `503` |
| 0 | `updateLLMProvider` | `429 AI_DAILY_LIMIT`, `503` |
| 0 | `editDocumentChunk` | `429 AI_DAILY_LIMIT` |
| 3 | `retryThreadAskAI` | `503` khi Redis lỗi hoặc không tra được khoá thi; kiểm cả hai nguyên nhân |

## S29 — Cột của hai bảng Threads sau `00033`

**CHẤP NHẬN** 17/12/2026, PO. Đợt 0 giữ nguyên `TestSchemaChat` (`backend-go/internal/store/chat_schema_test.go`). Chỉ sau `00033_thread_discussion.sql`, nối vào sau `edited_at` trong danh sách kỳ vọng của từng bảng, đúng thứ tự `Up`:

| Bảng | Cột thêm theo thứ tự |
| --- | --- |
| `forum_posts` | `parent_id`, `reply_to_id`, `ask_state`, `ask_skip_reason`, `ask_at`, `ask_attempt_id`, `ai_started_at`, `ai_quota_day`, `body_escaped` |
| `forum_threads` | `best_post_id`, `best_by`, `best_at`, `ai_quota_day`, `ai_started_at`, `body_escaped` |

Giữ mọi cột cũ, các bảng khác và phép so bằng toàn bộ danh sách theo `ordinal_position`. Không giảm kiểm `CHECK`, `UNIQUE` hay mã lỗi.

**Áp dụng S24 cho ca worker ngoài phạm vi:** chỉ đổi lý do kỳ vọng từ `LOW_SCORE` ở đợt 0 sang `OUT_OF_SCOPE` sau `00033` khi cổng kết luận ngoài phạm vi. Giữ nguyên vectơ đầu vào và số lần gọi từng loại, kể cả 0 lần sinh chữ. Không đổi ca thiếu tài liệu (`NO_CONTEXT`) hay dưới sàn (`LOW_SCORE`).

## S30 — Bình luận trong giờ thi và đích của chuông trả lời

**CHẤP NHẬN** 17/12/2026, PO. Chỉ sau `00033` mới cập nhật hai ca trong `backend-go/internal/thread/thread_test.go`. Đợt 0 giữ nguyên kỳ vọng cũ.

| Ca | Thay đổi | Giữ nguyên |
| --- | --- | --- |
| `TestThreadReadAllowedWhileLocked` | Khi sinh viên đang thi, `Comment` phải trả `409 EXAM_IN_PROGRESS`. So số bài của câu hỏi trước và sau lần gọi để xác nhận không thêm bài ([US-TH-01 AC11](../../specs/FEAT-thread-discussion/US.md)). | `List`, `Get` và `Precheck` vẫn thành công trong cùng thời gian khoá. |
| `TestPosterNotified` | Chỉ `THREAD_REPLY` đổi đích thành `/threads/{id}?post={post}`. So khớp toàn bộ liên kết với ID câu hỏi và ID bình luận vừa được `Comment` trả về ([SRS §7.7](../../specs/FEAT-thread-discussion/SRS.md)). | Chủ câu hỏi nhận đúng một chuông mỗi loại. `THREAD_ANSWERED` và `THREAD_VERIFIED` vẫn trỏ tới `/threads/{id}`. |

## S31 — Mã thành viên trong bài có tag

**CHẤP NHẬN** 17/12/2026, PO. Chỉ sửa kỳ vọng của `TestThreadReadBestAndMentions` theo [SRS, trường `mentions`](../../specs/FEAT-thread-discussion/SRS.md). Không đổi sản phẩm hay quyền.

- `r.sv` là tác giả bài `root`. Khi đọc lại để sửa, `root.mentions[0].member_id` phải bằng đúng `enrollments.id` của `twin` trong lớp đó, không chỉ khác `nil`. `is_me` vẫn là `false`.
- Khi `twin` hoặc người đọc khác không phải tác giả xem cùng bài `root`, giữ kiểm `MemberID == nil`. Được tag không phải là tác giả. Giữ các kiểm còn lại, kể cả khi `twin` đọc bài do chính mình viết.

## S32 — Thử trần trong ngày 18/12 và hậu kiểm việc hoãn ngày 19/12

**CHẤP NHẬN** 01:08 ngày 18/12/2026, PO theo quyết định của chủ dự án. Ngoại lệ vận hành duy nhất ngày 18/12, giờ Việt Nam, cho thời điểm thử trần (S05, US-TH-09 AC10, SRS đợt 0 §5) và thời điểm kiểm việc hoãn của G0 (S23, plan §2 và §4). Không đổi ngưỡng, không phát sinh phí mới.

1. Áp riêng bản đợt 0 đủ 0a/0b/0c đã qua CI, cả ba biến trần bằng 0. Chỉ khi cả gateway và worker đã có 0c mới bật cùng cấu hình thử thấp trên cả hai trong một khoảng có kiểm soát: `MAX=20`, `STAFF_RESERVE=10`, trần SV thấp hơn phần còn dùng được. Ghi giờ bắt đầu, kết thúc và đối chiếu bộ đếm với từng lần thực gửi trong khoảng đó theo S05. Không tính phần trước khi bật, không gọi đây là số đo cả ngày hay cho phép bật trần chính thức giữa ngày.
2. Giữ K7, K8 và G0 trước khi áp toàn bộ `2b50f2f8` trong ngày 18/12. Phải có kết quả SV dừng trước, GV vẫn hỏi được, tài liệu đã hoãn đúng lịch và bộ câu Threads chặn oan ≤ 5 %. **Chỉ bước xác nhận việc hoãn tự chạy xong được hậu kiểm**; ghi chờ, không ghi G0 đã đạt trọn vẹn. Nếu điều kiện phải kiểm trước chưa đạt thì dừng, không áp phần phụ thuộc.
3. Giữ `@AI` tắt cho đến khi đo G9 thật trên cấu hình máy chủ thật, đạt đủ US-TH-07 AC5 và PO đồng ý bật. Báo cả số câu trượt và nguyên văn từng câu trượt cho PO, kể cả khi tỷ lệ vẫn trong ngưỡng.
4. **00:00–00:30 ngày 19/12:** đối chiếu đúng tài liệu đã hoãn với lịch chạy lại và kết quả nạp xong; không chạy tay thay cho tự chạy. Trượt kiểm trần hoặc việc hoãn thì đặt `MAX=0` trên cả hai dịch vụ và khởi động lại theo S18. Trượt G9 thì không bật hoặc tắt `@AI`. Giữ consumer xử lý việc đã nhận, không hạ khi hàng còn việc (S16). Báo PO phần trượt, không ghi đạt.

Ngoài hai mốc trên, giữ nguyên quy trình thường lệ. Đây là quyết định cho phép thực hiện, không phải biên bản đã đo hay đã áp.

## S20 — Quyết định phạm vi và giao lại việc Answer 0a

| # | Chốt bổ sung | Ca kiểm bắt buộc | Quyết định |
| --- | --- | --- | --- |
| S20 | `pham_vi = 0,50` hợp lệ là `FAST`, không phải `duong`: cosine `0,38` qua S06. `UNSURE` từ Cascade và không có kết quả dùng được về sàn cũ `0,41`; không đặt khoảng phân vân số. Mỗi `Answer` hợp lệ gửi ≤ 1 HTTP mỗi loại khi cần: Jev, nhúng, sinh chữ; không retry/chuyển đích. Đếm lỗi tạm bằng `appredis.Key("thread", "ans", uuid, version)` (`version` thập phân), TTL trượt 1 giờ sau lỗi ghi nhận. Lỗi thứ ba chỉ chốt `SKIPPED` nếu vẫn cùng bản, `PENDING`, hiện và chưa xoá. Hoãn do trần không tính lỗi. Không thêm `version` vào payload; hai job đọc cùng bản mới là giao song song, không reservation mới, không trần HTTP suốt đời câu. | QC 2 giữ ca `FAST`/`UNSURE`/không kết quả, Redis lỗi/hết TTL, crash trước ghi nhận, nhận trước ACK, hoãn và giao song song. T0A-12/15: đếm HTTP thực từng lần và tổng. Thử nhả HTTP A lúc còn ẩn và sau bỏ ẩn; xoá khi ẩn, tự ẩn, đổi tự ẩn→ẩn tay, lỗi enqueue và tách counter theo version. CAS chỉ một kết quả, bài, chuông, outbox trả lời nếu đủ điều kiện, một lượt người. Sau `ANSWERED`/`SKIPPED`: 0 HTTP, 0 tác dụng phụ. | **CHẤP NHẬN** — PO/TL, 14/12/2026; bổ sung ranh S09 theo chốt PO/TL. Chỉ câu AI đầu 0a, không áp cho `CheckPublish` (S19) hay `@AI` đợt 3; không đổi giao thức, thêm dịch vụ hay bật cổng. |
