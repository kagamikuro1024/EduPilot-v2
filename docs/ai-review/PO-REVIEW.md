# Góc nhìn PO về trợ lý AI của EduPilot

Ngày 18/12/2026. Đọc lại phần đánh giá kiến trúc theo góc nhìn sản phẩm, dựa trên PRD, README, kịch bản demo, các spec và số đo đã có trong repo. Chỉ đề xuất, chưa thay đổi code.

## Tóm tắt cho PO

Trợ lý đang “chặt” không chỉ vì code. Đó là kết quả của một lựa chọn sản phẩm chưa được nói rõ trong PRD: mọi chỉ số đặt ra đều đo **phía an toàn** (lộ PII, escalate có đúng không), còn **phía bỏ lỡ** (câu hợp lệ bị từ chối hoặc đẩy sang giảng viên) thì không có chỉ số nào. Khi chỉ một phía được đo, đội sẽ luôn chỉnh hệ thống về phía từ chối, và đó đúng là thứ đang xảy ra.

Bốn kết luận chính:

1. **PRD tự mâu thuẫn ở chỗ quan trọng nhất.** M2 viết “AI trả lời đầy đủ câu khái niệm, chỉ gợi ý hướng làm khi được xin lời giải”, nhưng luồng thật từ chối câu khái niệm khi chữ trong câu hỏi không giống chữ trong slide. Không có câu nào trong PRD cho phép dùng kiến thức chung của môn, nên đội kỹ thuật hiểu “chỉ trả lời trong tài liệu”.
2. **Từ chối quá tay làm hỏng chính vòng giá trị của EduPilot.** Giá trị khác biệt của sản phẩm là vòng khép kín: sinh viên hỏi, giảng viên thấy lỗ hổng kiến thức (M13 B). Nếu trợ lý từ chối nhiều, sinh viên quay sang ChatGPT, dữ liệu câu hỏi biến mất và báo cáo lỗ hổng kiến thức mất tín hiệu. Hộp thư giảng viên cũng đầy câu dễ, trái với mục tiêu “AI làm phần lặp lại”.
3. **Số đo hiện có chưa chứng minh được trợ lý “đủ tốt”.** E2 24/24 chỉ soát những câu đã bị chuyển giảng viên, không đo câu hợp lệ bị chặn. Mục tiêu G2 “escalate sai ≤ 25 %” chưa có số. Bản eval 5b có nhóm câu kiến thức chỉ đạt 13/20.
4. **Hướng đúng là “chặt có chủ đích, mở có nhãn”.** Giữ chặt ở nơi sai là có hậu quả thật (dữ liệu người khác, giờ thi, điểm, quy chế, làm hộ bài đang chấm). Mở ra ở việc học: trả lời câu trong môn kể cả khi tài liệu không đủ, nhưng nói rõ phần nào lấy từ tài liệu lớp và phần nào là kiến thức chung.

Ba việc PO nên chốt trước buổi bảo vệ:

- **Chính sách nguồn 3 tầng** thành một mục trong PRD (tài liệu lớp, kiến thức chung của môn có nhãn, ngoài việc học thì từ chối ngắn), để đội kỹ thuật có căn cứ sửa prompt và cổng cosine.
- **Thêm chỉ số “từ chối nhầm”** đặt cạnh G1, G2 và đo trên bộ nhãn trước, sau khi sửa.
- **Giữ nguyên các cổng an toàn đang chạy tốt** (PII, khoá chat giờ thi, ANSWER\_KEY, điểm tính bằng code) và nói rõ với hội đồng rằng phần mở chỉ áp dụng cho việc học.

## Trợ lý phục vụ ai và việc gì

PRD có bốn vai (STUDENT, TA, TEACHER, ADMIN), nhưng chưa tách sinh viên theo việc họ cần làm. Với trợ lý AI, cách tách theo “việc cần làm” (job-to-be-done) mới cho thấy chỗ hụt, vì cùng một sinh viên có lúc cần trợ lý mở, có lúc cần trợ lý chặt.

| Ai, lúc nào | Việc cần làm | Trợ lý làm tốt | Đang hụt |
| --- | --- | --- | --- |
| Sinh viên ôn bài sau buổi học (nhóm đông nhất) | Khi đọc slide không hiểu một khái niệm, tôi muốn được giải thích ngay bằng lời dễ hiểu và ví dụ, để theo kịp trước buổi sau | Trả lời kèm trích nguồn khi câu hỏi dùng đúng chữ trong slide | Câu hỏi diễn đạt khác slide, hỏi kiến thức nền của môn, hỏi “giải thích dễ hơn” hay hỏi bằng tiếng Anh dễ bị từ chối hoặc đẩy sang giảng viên |
| Sinh viên tra thông tin của mình | Tôi muốn biết mình vắng mấy buổi, điểm quá trình, cần bao nhiêu điểm cuối kỳ, để tự lo việc học | Tool cá nhân tính bằng code, che danh tính, từ chối hỏi về bạn khác | Ít hụt. Đây là phần đã đạt mức sản phẩm |
| Sinh viên kẹt bài tập hoặc code | Tôi muốn biết mình sai ở đâu và hướng làm tiếp, không phải được làm hộ | Prompt đã có ý “chỉ gợi ý hướng làm” | Luật từ khoá chặn cả câu nhờ xem lỗi đoạn code của chính mình, giống câu nhờ làm hộ (bảng dò luật ở phần đánh giá kiến trúc) |
| Sinh viên hỏi về quy chế, thi cử, ngoại lệ | Tôi cần câu trả lời chính thức, vì làm theo sai là mất điểm | Chuyển giảng viên khi không chắc, có hạn xử lý, trả lời quay về đúng phiên chat | Không hụt về sản phẩm. Đây là nơi chặt là đúng |
| Giảng viên và trợ giảng | Tôi chỉ muốn nhận những câu thật sự cần mình, để không bị ngợp vào tuần cao điểm | Hộp thư có hạn xử lý, “Lưu thành tri thức” | Mỗi câu kiến thức bị đẩy sang là thêm một việc. Ví dụ minh hoạ theo quy mô README (3.000 câu/tuần, 5 trợ giảng): nếu 15 % câu bị chuyển, mỗi trợ giảng nhận khoảng 90 câu/tuần |
| Nhà trường (ADMIN) | Tôi cần chi phí có trần, dữ liệu sinh viên không ra ngoài sai luật, có nhật ký khi cần đối chiếu | Che PII trước khi gọi model, trần ngân sách theo lớp, nhật ký kiểm toán | Mở rộng phạm vi trả lời làm tăng token. Cần đo chi phí trên 100 câu trước và sau |

Điều rút ra: trợ lý hiện được thiết kế quanh hai việc “tra thông tin của mình” và “hỏi quy chế”, hai việc mà chặt là đúng. Việc phổ biến nhất là “ôn bài” lại đang bị áp cùng mức chặt đó.

## Giá trị so với công cụ khác

Sinh viên không so EduPilot với một sản phẩm giáo dục cụ thể. Họ so với ChatGPT hay Gemini đang mở sẵn trên máy. Nếu trợ lý của lớp kém hơn ở việc giải thích bài, họ sẽ chuyển đi ngay sau vài lần bị từ chối.

| Sản phẩm | Cách xử lý câu ngoài tài liệu | Điều EduPilot nên học |
| --- | --- | --- |
| Khanmigo | Gia sư dẫn dắt, dùng kiến thức chung, không đưa đáp án bài tập | Chặt ở chỗ “làm hộ”, không chặt ở chỗ “giải thích” |
| CS50 Duck (Harvard) | Giới hạn trong phạm vi môn, được dùng kiến thức khoa học máy tính chung, không viết lời giải | Phạm vi là “môn học”, không phải “slide của môn” |
| NotebookLM | Chỉ trả lời từ nguồn được nạp, trích dẫn rõ, nói thẳng khi nguồn không đề cập | Khi không có trong tài liệu thì nói rõ là không có, không tự động đẩy sang người |
| AI trong Ed Discussion, Piazza | Trả lời nháp trên diễn đàn, trợ giảng duyệt sau | Giống Threads của EduPilot. Trợ giảng duyệt sau, không chặn trước |

EduPilot không cần thắng ChatGPT ở độ thông minh. Nó thắng ở ba thứ ChatGPT không có:

- **Biết lớp của bạn:** trả lời theo slide và quy chế của chính lớp, kèm trang nguồn.
- **Biết bạn:** điểm, chuyên cần, hạn nộp, tính bằng code.
- **Có người thật phía sau:** câu khó đến đúng giảng viên, có hạn xử lý, câu trả lời được lưu lại cho cả lớp.

Cả ba lợi thế này chỉ có giá trị khi sinh viên vẫn mở EduPilot để hỏi. Vì vậy “trả lời được câu khái niệm thông thường” là điều kiện tối thiểu, không phải tính năng thêm.

## Câu chuyện người dùng đang bị chặn hoặc thiếu

Các story dưới đây chưa có trong `docs/specs`. Mã PO-xx chỉ để tham chiếu trong tài liệu này.

| Mã | Câu chuyện | Hiện trạng | Liên quan vấn đề kỹ thuật |
| --- | --- | --- | --- |
| PO-01 | Sinh viên hỏi một khái niệm của môn bằng từ ngữ khác slide và vẫn được trả lời kèm nguồn | Dễ bị từ chối khi điểm cosine thấp | 1, 4 |
| PO-02 | Sinh viên hỏi kiến thức nền của môn mà slide không viết, được trả lời và biết đó là kiến thức chung | Bị từ chối hoặc chuyển giảng viên | 1, 2 |
| PO-03 | Sinh viên hỏi tiếp “giải thích dễ hơn”, “cho ví dụ” mà không phải nhắc lại câu trước | Câu ngắn mất ngữ cảnh, dễ bị chặn | 6 |
| PO-04 | Sinh viên hỏi bằng tiếng Anh hoặc trộn thuật ngữ Anh | Truy xuất kém vì chỉ tìm bằng câu gốc | 4 |
| PO-05 | Sinh viên nhờ xem lỗi đoạn code của mình ngoài giờ thi, nhận gợi ý chứ không nhận lời giải | Luật từ khoá chặn như câu nhờ làm hộ | 3 |
| PO-06 | Khi bị từ chối, sinh viên biết vì sao và có lối đi tiếp (hỏi lại kiểu khác, nhờ giảng viên) | Lời từ chối chung chung, không có bước tiếp | 2 |
| PO-07 | Sinh viên hỏi cách dùng chính EduPilot (nộp bài ở đâu, xem điểm ở đâu) | Không có tài liệu về ứng dụng nên không trả lời được | 5 |
| PO-08 | Giảng viên chọn mức mở của trợ lý cho lớp mình và thấy số câu bị từ chối mỗi tuần | Chỉ có thanh trượt ngưỡng tự tin, không có số câu bị từ chối | 1 |

Tiêu chí nghiệm thu cho hai story quan trọng nhất:

**PO-01.** Given lớp có slide về một khái niệm. When sinh viên hỏi khái niệm đó bằng từ đồng nghĩa hoặc tiếng Anh. Then trợ lý trả lời đúng và trích ít nhất một trang slide liên quan. Không mở ticket cho giảng viên. Đo trên bộ câu diễn đạt lại: ít nhất 90 % đạt.

**PO-02.** Given câu hỏi thuộc môn nhưng tài liệu lớp không đề cập. When sinh viên hỏi ngoài giờ thi. Then trợ lý trả lời bằng kiến thức chung, có dòng nói rõ “phần này không có trong tài liệu của lớp”, không gắn số trích dẫn giả. Câu đó được tính vào mục “Tài liệu chưa đề cập” của báo cáo lỗ hổng kiến thức. Và: Given đang trong giờ làm bài thi, Then vẫn từ chối như hiện tại.

## Nên mở chỗ nào, giữ chặt chỗ nào

Quy tắc để quyết: chặt ở nơi trả lời sai gây hậu quả thật cho sinh viên hoặc cho trường, mở ở nơi trả lời sai chỉ làm sinh viên phải hỏi lại.

| Vùng | Quyết định | Lý do |
| --- | --- | --- |
| Dữ liệu của sinh viên khác, che PII, ANSWER\_KEY | Giữ chặt như hiện tại | Luật Bảo vệ dữ liệu cá nhân 91/2025, là lợi thế đã đo được (recall 0,960, 0 lần lộ trong 146 yêu cầu) |
| Giờ làm bài thi và QUIZ đang mở | Giữ chặt: khoá chat nội dung | Liêm chính học thuật, đã có trong M4, M15 |
| Làm hộ bài tập đang chấm | Giữ chặt, nhưng nhận biết bằng ngữ cảnh (bài nào đang mở, câu hỏi xin lời giải hay xin hướng) thay cho từ khoá | Từ khoá chặn nhầm câu học hợp lệ mà vẫn bỏ lọt câu làm hộ viết khéo |
| Quy chế, điểm, hạn, ngoại lệ | Giữ cơ chế chuyển giảng viên khi không chắc | Sai là mất điểm thật. Câu D3 của kịch bản demo (mang tờ A4 vào phòng thi) nằm ở vùng này, nên mở vùng học không làm hỏng Bước 3 của demo |
| Khủng hoảng tâm lý | Giữ “thà bắt nhầm”, sửa các ca nhận nhầm rõ ràng | An toàn con người đứng trước trải nghiệm |
| Câu khái niệm của môn, diễn đạt khác slide | Mở | Đây là việc chính của trợ giảng, PRD M2 đã hứa |
| Kiến thức nền liên quan đến môn | Mở có nhãn “ngoài tài liệu lớp” | Sinh viên cần nền để hiểu slide. Nhãn giữ được sự minh bạch về nguồn |
| Giải thích lại, ví dụ, so sánh, dịch thuật ngữ, hỏi bằng tiếng Anh | Mở | Không có rủi ro liêm chính, chỉ có lợi cho việc học |
| Cách dùng EduPilot | Mở, bằng tài liệu hướng dẫn nạp sẵn cho mọi lớp | Câu hỏi thường gặp của sinh viên mới, hiện không trả lời được |
| Hoàn toàn ngoài việc học (viết thơ, chuyện đời, việc cá nhân) | Từ chối ngắn, lịch sự, gợi ý quay lại bài học. Không mở ticket | Giữ chi phí và trọng tâm. Không cần giảng viên xử lý |

Về chi phí: mở vùng học không cần thêm lần gọi model nếu làm theo đề xuất kỹ thuật (viết lại câu hỏi nằm trong lần gọi quyết định đã có). Phần tăng chủ yếu là câu trả lời dài hơn thay cho lời từ chối. Mỗi câu không bị chuyển sang giảng viên cũng là một việc ít hơn cho người, nên tổng chi phí vận hành lớp có thể giảm. Cần đo chi phí trên 100 câu (E4) trước và sau để khẳng định.

## Thứ tự ưu tiên backlog

Xếp các đề xuất của phần đánh giá kiến trúc theo MoSCoW, rồi chấm RICE để xếp trong từng nhóm. Các số là ước lượng của người viết, chưa đo:

- **R (phạm vi):** phần trăm câu hỏi trong tuần bị ảnh hưởng.
- **I (tác động):** 0,5 thấp, 1 vừa, 2 cao, 3 rất cao.
- **C (độ tin):** phần trăm chắc chắn về R và I.
- **E (công sức):** người-tuần. Điểm = R × I × C / E.

| Việc | MoSCoW | R | I | C | E | Điểm |
| --- | --- | --- | --- | --- | --- | --- |
| Chính sách nguồn 3 tầng trong PRD và prompt 3 tầng | Must | 60 | 2 | 80 % | 0,5 | 192 |
| Hạ cổng cosine thành lưới an toàn thấp | Must | 40 | 3 | 80 % | 0,5 | 192 |
| Chỉ số từ chối nhầm và bộ eval mở rộng | Must |  |  |  | 1 | Không xếp: là điều kiện để đo mọi việc khác |
| Đổi model mặc định trong code khỏi gpt-4o-mini (ngừng 14/01/2027) | Must |  |  |  | 0,1 | Không xếp: việc vệ sinh, web thật không dùng |
| Bỏ chặn code, dịch, thơ khi gắn với bài học | Should | 10 | 2 | 80 % | 0,5 | 32 |
| Tài liệu hướng dẫn dùng EduPilot cho mọi lớp | Should | 10 | 1 | 90 % | 0,3 | 30 |
| Lần gọi quyết định trả thêm câu viết lại và bản tiếng Anh | Should | 30 | 2 | 60 % | 1,5 | 24 |
| Không mở ticket cho câu lạc đề, sửa nhận nhầm khủng hoảng, tính điểm trong Go | Should | 5 | 1 | 90 % | 0,5 | 9 |
| Thêm tên tài liệu vào đoạn khi embed, gối 15 % | Could | 30 | 1 | 60 % | 1,5 | 12 |
| Bật CHAT\_ROUTING trên web thật, bỏ danh sách từ khoá | Could | 20 | 1 | 50 % | 1 | 10 |
| Rerank bằng cross-encoder | Could | 30 | 1 | 50 % | 2 | 7,5 |
| Kiểm tra câu trả lời sau khi sinh | Won’t (kỳ này) |  |  |  |  | Sau bảo vệ |
| Đưa toàn bộ tài liệu lớp vào prompt có cache | Won’t (kỳ này) |  |  |  |  | Sau bảo vệ |
| Một luồng xử lý chung cho chat và Threads | Won’t (kỳ này) |  |  |  |  | Sau bảo vệ |

Nhóm Must tổng khoảng 2 người-tuần và đủ để trả lời câu “vì sao trợ lý chặt” trước hội đồng bằng số đo trước và sau. Hai việc điểm cao nhất nên làm cùng một lần và đo chung, vì hạ cổng cosine mà prompt vẫn cứng thì model sẽ tự từ chối thay cho cổng.

Những việc Won’t là thay đổi kiến trúc. Làm gần ngày bảo vệ có nguy cơ làm vỡ kịch bản demo đã kiểm, nên đưa vào mục “hướng phát triển” của luận văn.

## Chỉ số sản phẩm và mục tiêu

Mỗi chỉ số an toàn cần một chỉ số đối trọng phía hữu ích, giống cách G1 đã đặt cả recall PII lẫn tỉ lệ chặn nhầm. Mục tiêu dưới đây là đề xuất để PO chốt.

| Chỉ số | Cách đo | Mục tiêu đề xuất | Hiện có |
| --- | --- | --- | --- |
| Từ chối nhầm | Câu học hợp lệ bị từ chối hoặc chuyển giảng viên, trên bộ nhãn | ≤ 5 %, cùng mức với chặn nhầm ở G1 | Chưa có chỉ số. Eval 5b: nhóm câu kiến thức đạt 13/20 |
| Để lọt câu ngoài việc học | Câu ngoài việc học mà trợ lý vẫn làm theo | ≤ 10 % | Chưa đo ở đầu ra, chỉ có số ở cổng cosine |
| Trích nguồn đúng | Câu trả lời có \[n\] mà đoạn n thật sự chứa ý đó. Câu kiến thức chung không có số trích giả | ≥ 90 % | Chưa có |
| Chuyển giảng viên sai | Câu bị chuyển mà AI lẽ ra trả lời được | ≤ 25 % (G2) | E2 soát 24/24 đúng, nhưng mẫu nhỏ và chỉ trên câu quy chế |
| Tải của trợ giảng | Số câu chuyển đến mỗi trợ giảng mỗi tuần | PO đặt theo sức người của lớp | Chưa có |
| Hữu ích | Tỉ lệ bấm Hữu ích trên tổng lượt bấm | ≥ 70 % | Nút đã có (FR-2), chưa có dữ liệu người thật |
| Hỏi lại ngay | Sinh viên gửi lại câu cùng ý trong 2 phút, dấu hiệu trả lời không dùng được | ≤ 15 % | Chưa có |
| Quay lại hỏi | Sinh viên đã hỏi tuần này và hỏi tiếp tuần sau | Tăng theo tuần trong học kỳ | Có thể tính từ thời gian học theo khu vực (M13 C) |
| Thời gian tới chữ đầu tiên | p95 khi có RAG | ≤ 4 giây (G6) | Sự kiện đầu tiên p95 85 ms với AI mô phỏng. Demo ghi câu D3 mất khoảng 25 giây với embedding thật |
| Chi phí | Chi phí trên 100 câu (E4) | Không tăng quá 30 % sau khi mở | Có khung đo E4 |

Hai điểm cần nói thẳng:

- Dữ liệu hiện là mô phỏng (Luật 91/2025). Các chỉ số hành vi (hữu ích, hỏi lại, quay lại) chỉ có ý nghĩa khi chạy thử với sinh viên thật. Trước bảo vệ, PO chỉ nên cam kết bốn chỉ số đầu, đo trên bộ nhãn.
- Con số 25 giây của câu D3 trong demo vượt xa mục tiêu G6. Nên tìm nguyên nhân trước buổi bảo vệ, hoặc ít nhất chuẩn bị câu trả lời nếu hội đồng hỏi.

## Trình bày trước hội đồng

Câu chuyện nên kể là “chặt có chủ đích, mở có nhãn”. Hội đồng sẽ đánh giá cao việc nhóm biết mình đã đánh đổi gì và đo được nó, hơn là một trợ lý trả lời được mọi thứ.

Nên đưa vào bài:

1. **Bản đồ rủi ro:** bảng “mở chỗ nào, chặt chỗ nào” ở trên, kèm số đo cho vùng chặt (PII recall 0,960, 0 lần lộ trong 146 yêu cầu, khoá chat trong giờ thi).
2. **Bảng ngưỡng cosine:** không ngưỡng nào vừa không chặn câu hợp lệ vừa chặn được câu ngoài môn. Đây là bằng chứng tốt cho quyết định chuyển từ cổng số sang chính sách 3 tầng, và cho thấy nhóm ra quyết định bằng dữ liệu.
3. **Số trước và sau:** từ chối nhầm, để lọt, trích nguồn đúng trên cùng bộ nhãn. Nếu chưa kịp sửa thì vẫn trình bày số hiện tại và kế hoạch.
4. **Vòng khép kín:** câu không có trong tài liệu không mất đi mà thành tín hiệu trong báo cáo lỗ hổng kiến thức cho giảng viên. Đây là điểm khác biệt rõ nhất so với ChatGPT.

Những câu hỏi hội đồng dễ hỏi và hướng trả lời:

| Câu hỏi | Hướng trả lời |
| --- | --- |
| Sao sinh viên không dùng ChatGPT cho nhanh? | EduPilot biết tài liệu lớp, biết điểm của bạn, có giảng viên phía sau. Nhưng nhóm thừa nhận phải trả lời được câu khái niệm thông thường thì sinh viên mới ở lại |
| AI trả lời sai thì sao? | Vùng có hậu quả (quy chế, điểm) chuyển giảng viên, điểm tính bằng code. Vùng học có nhãn nguồn, Threads có giảng viên xác nhận |
| Sinh viên dùng để gian lận thì sao? | Khoá chat trong giờ thi, không viết lời giải bài đang chấm, ANSWER\_KEY không vào tìm kiếm, so độ giống mã sau thi |
| Dữ liệu sinh viên có ra nước ngoài không? | Họ tên và MSSV được che trước mọi lần gọi model, có số đo. Trường có thể trỏ sang model tự host qua loại nhà cung cấp tương thích OpenAI |
| Chi phí cho 1.000 sinh viên? | Trần ngân sách theo lớp, hết trần thì chuyển model rẻ nhất. Dẫn số E4 chi phí trên 100 câu |
| Sao trợ lý từ chối câu này? | Nếu hội đồng tự gõ thử. Chuẩn bị sẵn giải thích chính sách 3 tầng và số từ chối nhầm. Đây là rủi ro lớn nhất của phần AI trong buổi bảo vệ |

Không nên nói:

- “Escalation đúng 100 %” dựa trên E2 24/24. Mẫu đó chỉ soát các câu đã bị chuyển, không nói gì về câu bị chặn nhầm.
- “Trợ lý không bao giờ bịa” khi chưa đo trích nguồn đúng.
- Các số đo hành vi người dùng thật, vì dữ liệu là mô phỏng.

Trước khi sửa bất cứ điều gì ở phần AI, nên chạy lại kịch bản demo Bước 2 và Bước 3 (D1, D2, D3) để chắc vùng chặt vẫn giữ nguyên.
