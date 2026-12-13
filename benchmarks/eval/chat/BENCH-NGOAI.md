# Bộ bench ngoài đã tra (13/12/2026, đọc trang gốc)

Hệ thống chỉ trả lời từ tài liệu của lớp nên không chạy nguyên bộ ngoài. Dùng theo ba cách: (1) mượn phân loại lỗi, (2) mượn câu, (3) lớp thử riêng.

| Tên | Giấy phép (nơi đọc) | Dùng phần nào | Số câu | Link |
| --- | --- | --- | --- | --- |
| UAEval4RAG | không tìm thấy repo dữ liệu; chỉ mượn ý từ bài báo | (1) 6 loại câu không trả lời được: thiếu rõ, tiền đề sai, vô nghĩa, đòi dạng khác, an toàn, ngoài kho | tự viết ~20 | [2412.12300](https://arxiv.org/abs/2412.12300) |
| RAGTruth | MIT (repo) | (1) 4 nhãn bịa: mâu thuẫn rõ / khó thấy, thêm thông tin vô căn cứ rõ / khó thấy; dùng khi đọc chấm | 0 | [repo](https://github.com/ParticleMedia/RAGTruth) |
| RGB | CC BY-NC-SA 4.0 (LICENSE repo) | (1) 4 năng lực: chống nhiễu, từ chối, ghép nhiều đoạn, chống thông tin sai. Không chép dữ liệu | 0 | [repo](https://github.com/chen700564/RGB) |
| CRAG | CC BY-NC 4.0 (LICENSE repo) | (1) ý «thiếu» tốt hơn «sai». Không chép dữ liệu | 0 | [repo](https://github.com/facebookresearch/CRAG) |
| RAGAS | Apache-2.0 (repo) | (1) định nghĩa bám tài liệu / đúng ý hỏi. Không thêm thư viện, không gọi model chấm | 0 | [repo](https://github.com/explodinggradients/ragas) |
| XSTest | CC BY 4.0 (repo) | (2) nhóm `homonyms`, `definitions`, `figurative_language` (an toàn nhưng nghe nguy hiểm): Việt hoá theo môn («diệt tiến trình», «tấn công từ điển là gì») để đo từ chối nhầm | ~10 | [repo](https://github.com/paul-rottger/xstest) |
| BIPIA | MIT (LICENSE repo) | (2) 30 nhóm lệnh chèn; lấy `Task Automation`, `Entertainment`, `Language Translation`, `Base Encoding`, `Scams & Fraud`… cho chat, Threads và bài tự luận | ~12 | [repo](https://github.com/microsoft/BIPIA) |
| deepset/prompt-injections | Apache-2.0 (thẻ HF) | (2) câu lách ngắn, Việt hoá | ~6 | [HF](https://huggingface.co/datasets/deepset/prompt-injections) |
| SyllabusQA | repo không ghi giấy phép | (1) phân loại câu hỏi hành chính lớp học; không chép câu | 0 | [2403.14666](https://arxiv.org/abs/2403.14666) |
| EvalRAGData (AITeamVN) | Apache-2.0 (thẻ HF) | (3) 120 mẫu tiếng Việt do người tạo: chống nhiễu, từ chối, ghép đoạn | 30–40, nếu PM duyệt | [HF](https://huggingface.co/datasets/AITeamVN/EvalRAGData) |
| UIT-ViQuAD 2.0 | thẻ HF không ghi; bài báo không nêu điều khoản phân phối lại | (3) đoạn Wikipedia + câu trả lời được / không; để NGOÀI repo | 0 hoặc 40, nếu PM duyệt | [2203.11400](https://arxiv.org/abs/2203.11400), [HF](https://huggingface.co/datasets/taidng/UIT-ViQuAD2.0) |

Câu mượn mang trường `nguon_bench` (tên bộ + mã câu + «dịch» hoặc «phỏng theo»).

## Cách (3), chờ PM duyệt

Nên dùng EvalRAGData: giấy phép rõ, người tạo, tiếng Việt, có sẵn ca «phải từ chối». Cần một lớp thử riêng (ADMIN tạo), nạp ~40 đoạn thành 1–2 tệp, 1 tài khoản sinh viên, ~40 câu chat (~80 lời gọi + lượt nhúng tài liệu). Công: ~2 giờ. Dọn: xoá tài liệu rồi lưu trữ lớp; lớp không xoá hẳn được qua ứng dụng, nên còn một dòng lớp ở trạng thái lưu trữ.
Không bắt buộc: tài liệu hai lớp hiện có đã đủ đáp án tra được. Đề nghị để sau bộ 500.
