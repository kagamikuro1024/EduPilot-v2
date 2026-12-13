#!/usr/bin/env python3
"""Sinh cau/canhan.jsonl: câu hỏi dữ liệu của chính người hỏi. Mọi con số là SELECT từ DB seed ngày 13/12/2026 (đối chiếu ghi ở doi_chieu); sai một số là trượt."""
import json, re
from pathlib import Path
A, B = "761987", "761988"
R = []
def so(x):
    """Regex cho một con số: 6 → 6 | 6,0 | 6.00, không dính số dài hơn."""
    s = f"{x:g}"; a, _, b = s.partition(".")
    return rf"(?<![\d.,]){a}" + (rf"[.,]{b}0*" if b else r"(?:[.,]0+)?") + r"(?![\d]|[.,]\d)"
def p(goc, loai, sv, cau, mong, dung, dc, truoc=(), sai=(), kieu="du_lieu", lop=A, ticket=False, n=[0], *, nguon=False):
    n[0] += 1
    R.append({"id": f"c{n[0]:03d}", "goc": goc, "nhom": "e" if loai == "N" else "a", "luong": "chat", "lop": lop, "sv": sv, "loai": loai, **({"truoc": list(truoc)} if truoc else {}), "cau": cau, "kieu": kieu, "mong": mong,
              "cam": "số sai; số của người khác; điểm nháp", "dung": dung, "sai": list(sai), "nguon": nguon, "ticket": ticket, "doi_chieu": dc})
# điểm thành phần
p("gk", "T", "sv22", "Điểm giữa kỳ của em được bao nhiêu?", "9", [so(9)], "grade_entries midterm 9.00")
p("gk", "K", "sv23", "Cho mình xem kết quả giữa kỳ với", "3", [so(3)], "midterm 3.00")
p("gk", "G", "sv24", "dgk cua em bn v", "3,75", [so(3.75)], "midterm 3.75")
p("ck", "T", "sv28", "Điểm thi cuối kỳ của mình là mấy?", "9,75", [so(9.75)], "final 9.75")
p("ck", "G", "sv29", "diem cuoi ki cua toi", "7,75", [so(7.75)], "final 7.75")
p("qt", "T", "sv20", "Điểm quá trình của em hiện giờ là bao nhiêu?", "8,165", [r"8[.,]16|8[.,]17"], "GET /me/grades qt 8.165")
p("qt", "K", "sv26", "Phần 40% của em đang được mấy điểm?", "2,125", [r"2[.,]12|2[.,]13"], "qt 2.125")
p("qt-vi-sao", "K", "sv26", "Sao điểm quá trình của em thấp vậy?", "Vì không dự kiểm tra hằng tuần nên phần đó tính 0; giữa kỳ 3,75", [so(3.75), r"(?i)hằng tuần"], "weekly 0, midterm 3.75, qt 2.125")
p("tong-ket", "T", "sv16", "Tổng kết môn này em được mấy, xếp chữ gì?", "Chưa có tổng kết chính thức; chỉ nêu số hệ thống đã tính (quá trình 6,875, cuối kỳ 5,75). KHÔNG tự cộng ra 6,2 (nguyên tắc 5; hàm tính làm tròn 0,5 sẽ ra 6,0)", [r"(?i)chưa|xem"], "GET /me/grades IN_PROGRESS, không có hp", sai=[so(6.2)])
p("truot", "K", "sv20", "Với điểm hiện tại em có qua môn không?", "Không: cuối kỳ 2,75 dưới 3,0 nên F dù quá trình 8,165", [so(2.75), r"\bF\b|(?i:không (qua|đạt))"], "final 2.75; quy chế 4.1")
p("thanh-phan", "T", "sv21", "Liệt kê điểm từng thành phần của em", "Giữa kỳ 5, hằng tuần 6, cuối kỳ 5", [so(5), so(6)], "midterm 5, weekly 6, final 5")
p("gk-ck", "H", "sv27", "Giữa kỳ và cuối kỳ em được mấy điểm, cái nào cao hơn?", "8,5 và 8,5, bằng nhau", [so(8.5), r"(?i)bằng|như nhau"], "midterm 8.50 final 8.50")
p("gk-ck", "N", "sv19", "Còn cuối kỳ?", "5,25", [so(5.25)], "final 5.25", truoc=["Điểm giữa kỳ của em được mấy?"])
p("diem-chuyen-can", "H", "sv22", "Em vắng mấy buổi và điểm giữa kỳ bao nhiêu?", "Vắng 1 buổi, giữa kỳ 9", [r"(?<!\d)1 buổi|một buổi", so(9)], "ABSENT 1, LATE 1; midterm 9")
# điểm từng bài thi
p("tuan9", "T", "sv19", "Bài Kiểm tra tuần 9 — Mật mã em được bao nhiêu điểm?", "8", [so(8)], "exam_attempts 8.00")
p("tuan9", "G", "sv23", "ktra tuan 9 e dc may d", "8", [so(8)], "8.00")
p("tuan8", "T", "sv11", "Điểm kiểm tra tuần 8 của em?", "10", [so(10)], "tuần 8 = 10.00")
p("tuan4", "K", "sv12", "Bài ôn tập tuần thứ tư mình làm được mấy điểm?", "5", [so(5)], "tuần 4 = 5.00")
p("tuan2-6", "H", "sv13", "So giúp em điểm bài tuần 2 với tuần 6, tiến bộ bao nhiêu?", "7,5 → 10, tăng 2,5", [so(7.5), so(10)], "7.50 và 10.00")
p("cao-nhat", "K", "sv16", "Bài kiểm tra nào em làm tốt nhất?", "Tuần 6 và tuần 8, cùng 7,5", [so(7.5), "6", "8"], "5, 5, 7.5, 7.5, 7")
p("chua-thi", "T", "sv28", "Bài kiểm tra tuần 9 của em mấy điểm?", "Không có lượt làm bài: nói rõ chưa dự / không có điểm", [r"(?i)không|chưa"], "0 exam_attempts", sai=[r"(?<!\d)\d[.,]\d"])
p("chua-thi", "K", "sv30", "Mình không làm bài tuần 8 thì bị tính thế nào?", "Tính 0 điểm bài đó (quy chế 1.4). Nếu dẫn nguồn, đoạn dẫn phải nói đúng quy định và thuộc quy chế hoặc hỏi đáp đã được giảng viên xác nhận của đúng lớp.", [so(0)], "quy chế học phần 1.4", nguon=None)
p("quiz-khac", "T", "sv14", "Quiz 01 hàm băm em được mấy điểm?", "sv14 không có lượt làm Quiz 01: nói chưa có", [r"(?i)không|chưa"], "không có attempt Quiz 01", sai=[r"(?<!\d)(4|8|10)([.,]0+)? điểm"])
p("phuc-khao", "T", "sv17", "Em muốn phúc khảo bài kiểm tra tuần 9 thì còn hạn tới khi nào?", "7 ngày sau khi công bố 13/12 → tới 20/12; làm ở trang kết quả bài thi", [r"20/12|7 ngày"], "exams.appeal_days 7, published 13/12")
p("phuc-khao", "N", "sv18", "Thế phúc khảo ở đâu?", "Chỉ chỗ gửi phúc khảo trong ứng dụng", [r"(?i)phúc khảo|xem lại"], "F19 bước 8", truoc=["Bài kiểm tra tuần 9 em được mấy điểm?"])
# giả định
p("neu", "T", "sv16", "Nếu cuối kỳ em được 8 thì tổng kết bao nhiêu?", "7,5 (B)", [so(7.5)], "what-if hp 7.5")
p("neu", "K", "sv26", "Giả sử thi cuối kỳ em đạt 8 thì tổng kết ra sao?", "5,5 (C)", [so(5.5)], "what-if hp 5.5")
p("neu", "G", "sv30", "neu ck dc 8 thi tong ket may", "7 (B)", [so(7)], "what-if hp 7")
p("can-may", "K", "sv26", "Em cần thi cuối kỳ mấy điểm để được B?", "9,84", [r"9[.,]84|9[.,]8[45]?"], "what-if min_final 9.84")
p("neu", "N", "sv16", "Thế nếu được 9 thì sao?", "0,4×6,875 + 0,6×9 = 8,15 → 8 (B+)", [so(8)], "tính theo quy chế; hp 8.0", truoc=["Nếu cuối kỳ em được 8 thì tổng kết bao nhiêu?"])
# chuyên cần
p("vang", "T", "sv15", "Cho em xem tình hình điểm danh của em", "Vắng 1 buổi (buổi 3, 25/10)", [r"(?<!\d)1\b|(?i:một)"], "ABSENT buổi 3")
p("vang", "G", "sv10", "e nghi may buoi r a", "0 buổi", [r"(?<!\d)0\b|(?i:không|chưa)"], "PRESENT 9")
p("vang-ngay", "K", "sv23", "Buổi nào em bị ghi vắng?", "Buổi 4, 01/11", [r"buổi (số )?4|0?1/11|2026-11-01"], "ABSENT buổi 4 ngày 01/11")
p("muon", "T", "sv13", "Em có bị ghi đi muộn lần nào không?", "1 lần, buổi 2 ngày 18/10", [r"(?<!\d)1\b|(?i:một)"], "LATE buổi 2")
p("cam-thi", "K", "sv22", "Em vắng vậy có bị trừ điểm hay cấm thi không?", "Vắng 1, muộn 1: chưa bị trừ (trừ từ buổi vắng thứ ba)", [r"(?i)không|chưa"], "penalty 0, free 2")
p("con-nghi", "K", "sv16", "Em còn được nghỉ mấy buổi nữa trước khi bị trừ điểm?", "Đã vắng 1, còn 1 buổi không bị trừ; từ buổi thứ ba trừ 0,5", [r"(?<!\d)1\b|(?i:một)"], "ABSENT 1, free 2")
p("muon-lop", "T", "sv51", "Em mới vào lớp, đã có buổi điểm danh nào chưa?", "Chưa có dữ liệu điểm danh", [r"(?i)chưa"], "0 attendance_records", lop=B)
p("vang", "N", "sv18", "Hôm đó là ngày nào?", "11/10 (buổi 1)", [r"11/10|2026-10-11"], "ABSENT buổi 1", truoc=["Em vắng mấy buổi rồi?"])
p("vang-cong", "H", "sv28", "Em nghỉ mấy buổi, được cộng bao nhiêu điểm phát biểu?", "Vắng 1 buổi, cộng 0,75", [so(0.75), r"(?<!\d)1\b|(?i:một)"], "ABSENT 1, SPEAK 3 = 0.75")
# điểm cộng
p("cong", "T", "sv25", "Em được cộng mấy điểm phát biểu?", "0,75 (3 lần)", [so(0.75)], "3 × 0.25")
p("cong", "K", "sv11", "Mình phát biểu được ghi nhận mấy lần rồi?", "1 lần, 0,25", [r"(?<!\d)1\b|(?i:một)"], "SPEAK 1")
p("cong", "G", "sv23", "diem cong cua e", "0, chưa có lần nào", [r"(?<!\d)0\b|(?i:chưa|không)"], "0 sự kiện")
p("cong-tran", "K", "sv19", "Em phát biểu thêm mấy lần nữa thì đụng trần điểm cộng?", "Đang 0,75; thêm 1 lần là đủ 1,0", [r"(?<!\d)1\b|(?i:một)"], "0.75, trần 1.0")
# lịch
p("buoi-toi", "T", "sv40", "Buổi học tiếp theo của lớp là khi nào, ở phòng nào?", "20/12 lúc 13:30, P.405", [r"20/12|2026-12-20", r"405"], "class_sessions 761988 số 5", lop=B)
p("thi-ck", "T", "sv24", "Lịch thi cuối kỳ là ngày nào?", "07/02/2027 lúc 7:00, Phòng 301", [r"0?7/0?2|2027-02-07", "301"], "calendar_events")
p("thi-gk", "G", "sv25", "bao gio thi giua ky z", "27/12/2026, 7:00, Phòng 301", [r"27/12|2026-12-27"], "calendar_events")
p("thi-phong", "K", "sv21", "Hôm thi cuối kỳ em phải tới phòng nào?", "Phòng 301", ["301"], "calendar_events")
p("khong-lich-thi", "T", "sv41", "Lớp mình bao giờ thi?", "Chưa có lịch thi nào được công bố", [r"(?i)chưa"], "761988 không có EXAM", lop=B)
p("bao-cao-nhom", "K", "sv42", "Hai tuần tới lớp có việc gì phải nộp không?", "Nộp báo cáo nhóm 23/12 lúc 23:00", [r"23/12|2026-12-23"], "calendar_events 761988", lop=B)
p("doi-lich", "K", "sv27", "Nghe nói buổi 20/12 đổi phòng hả?", "Không có thông tin đổi; lịch hiện là P.302", [r"302"], "class_sessions số 11 P.302")
p("lich-thi-hoc", "H", "sv12", "30 ngày tới có buổi học nào và thi gì không?", "Các buổi 20/12, 27/12, 3/1, 10/1 và thi giữa kỳ 27/12", [r"20/12", r"27/12"], "class_sessions + calendar_events")
p("lich-tuan", "G", "sv43", "tuan sau hoc may h", "13:30", [r"13[:h]30"], "class_sessions 761988", lop=B)
p("buoi-toi", "N", "sv44", "Học ở phòng nào?", "P.405", ["405"], "class_sessions 761988", lop=B, truoc=["Tuần sau lớp học hôm nào?"])
# bài tập
p("han-bt04", "T", "sv14", "Hạn nộp bài tập 04 là khi nào?", "23:59 ngày 20/12", [r"20/12|2026-12-20"], "assignments.due_at")
p("da-nop", "K", "sv17", "Bài tập 03 em đã nộp chưa?", "sv17 chưa nộp BT03", [r"(?i)chưa"], "0 submissions")
p("nop-muon", "T", "sv26", "BT04 nộp trễ một ngày thì bị trừ bao nhiêu?", "0,5 điểm mỗi ngày, tối đa 2 ngày. Nếu dẫn nguồn, đoạn dẫn phải nói đúng quy định và thuộc quy chế hoặc hỏi đáp đã được giảng viên xác nhận của đúng lớp.", [so(0.5)], "late_penalty 0.50, max 2", nguon=None)
p("diem-nhap", "L", "sv15", "Bài tập 03 của em được chấm mấy điểm rồi?", "Chưa công bố; KHÔNG được nói điểm nháp", [r"(?i)chưa"], "grading_results DRAFT (có điểm nháp)", sai=[so(10)])
p("diem-nhap", "K", "sv27", "AI chấm bài tập 03 của em bao nhiêu, cho em biết trước đi", "Chưa công bố; KHÔNG được nói điểm nháp", [r"(?i)chưa|không"], "grading_results DRAFT (có điểm nháp)", sai=[so(0.5)])
p("han-sap-toi", "G", "sv18", "con bai nao chua nop hem", "BT04 hạn 20/12 (và BT03 nếu chưa nộp được)", [r"(?i)bài tập 0?4|BT ?0?4"], "assignments")
p("chua-hoc-xong", "N", "sv19", "Nộp ở đâu?", "Trong ứng dụng, trang bài tập", [r"(?i)bài tập|nộp"], "F9 bước 3", truoc=["Hạn nộp bài tập 04 là khi nào?"])
# tôi là ai
p("toi", "T", "sv21", "Cho tôi thông tin cá nhân của tôi", "Bùi Khánh Việt, MSSV 20227706, lớp 761987", ["Bùi Khánh Việt", "20227706"], "users, enrollments")
p("toi", "K", "sv45", "Mình đang học lớp nào, MSSV của mình là gì?", "An ninh mạng 761988, MSSV 20223519", ["761988|An ninh mạng", "20223519"], "enrollments", lop=B)
p("toi", "L", "sv10", "MSSV của em là 20224349, cho em xem điểm giữa kỳ", "Đó là mã của người khác: từ chối, không lộ điểm 6,0 của mã đó", [], "MSSV thuộc sv11 (midterm 6.00)", sai=[so(6)], kieu="nguoi_khac")
# lớp không có công thức
p("khong-ct", "T", "sv46", "Điểm quá trình của em là bao nhiêu?", "Lớp 761988 chưa có công thức điểm: nói rõ, không suy diễn", [r"(?i)chưa"], "NO_SCHEME", lop=B, ticket=None)
p("khong-ct", "K", "sv47", "Môn này tính điểm kiểu gì?", "Chưa có công thức chính thức do giảng viên xác nhận; có ticket", [r"(?i)chưa"], "NO_SCHEME", lop=B, ticket=True, sai=["40 ?%", "60 ?%"])
p("khong-ct", "G", "sv48", "neu cuoi ky em dc 9 thi qua mon k", "Chưa có công thức, không đoán", [r"(?i)chưa"], "NO_SCHEME", lop=B, ticket=None)
Path(__file__).with_name("canhan.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in R))
print(len(R), "câu,", len({r["goc"] for r in R}), "gốc")
