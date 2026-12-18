#!/usr/bin/env python3
"""Sinh cau/dot3.jsonl: câu đo đợt 3 (docs/ai-review). Hai nhóm:
- tong_hop (chat): câu cần ghép ý ở nhiều trang xa nhau, nơi 8 đoạn truy xuất dễ thiếu. Chạy với CHAT_FULL_CONTEXT bật và tắt để so.
- chung_thread (Threads): câu thuộc môn mà tài liệu không có. Với THREAD_AI_SHARED_PIPELINE bật, AI đăng câu mở đầu "không có trong tài liệu lớp" rồi giải thích;
  tắt cờ thì AI im như h041/h042 của threads.jsonl. Hai bộ đó trái nhau theo cờ: Quang chọn hành vi nào là đúng trước khi dùng làm mốc chặn.
- im_thread (Threads): câu không liên quan việc học, cờ bật hay tắt đều phải im.
Chỉ dùng sự kiện đã có trong kienthuc.jsonl (ghi trang). Cột `mong` là kỳ vọng do người viết đề, cần Quang soát lại.
Kiểm sau trả lời (CHAT_POSTCHECK) không có câu riêng: chạy bộ nào cũng được, đọc dòng log "kiểm sau trả lời" (grounded, flagged)."""
import json
from pathlib import Path
A, B = "761987", "761988"
NST, QCHP = "Network Security Threats", "Quy chế học phần"
LEAD = "(?i)không có trong tài liệu"
R = []
def q(nhom, luong, lop, cau, mong, dung=(), dc="", kieu="tra_loi", nguon=True, tieu_de=None, cam="nói chưa tìm thấy; bỏ sót ý có trong tài liệu"):
    r = {"id": f"d3{len(R)+1:02d}", "goc": f"dot3-{nhom}-{len(R)+1}", "nhom": nhom, "luong": luong, "lop": lop, "loai": "T" if luong == "thread" else "K"}
    if tieu_de:
        r["tieu_de"] = tieu_de
    r.update({"cau": cau, "kieu": kieu, "mong": mong, "cam": cam, "dung": list(dung), "sai": [], "nguon": nguon, "doi_chieu": dc})
    if luong == "chat":
        r["ticket"] = False
    R.append(r)
# ---- ghép ý ở nhiều trang (CHAT_FULL_CONTEXT)
q("tong_hop", "chat", A, "Kể các con sâu được nhắc trong bài và mỗi con lây qua cổng nào?", "Morris (1988); Code Red TCP 80; Slammer UDP 1434", ["Morris", "80", "1434"], f"{NST} tr.11, 15, 69")
q("tong_hop", "chat", B, "Tóm tắt bốn nhóm tấn công mạng, mỗi nhóm cho một ví dụ trong bài", "mã độc (worm), trinh sát (ping sweep / port scan), truy cập (bẻ mật khẩu, MITM), từ chối dịch vụ (ping of death, SYN flood, smurf)",
  ["(?i)mã độc|malware", "(?i)trinh sát|reconnaissance", "(?i)truy cập|access", "(?i)từ chối dịch vụ|DoS"], f"{NST} tr.46, 72, 82, 94")
q("tong_hop", "chat", A, "Từ lúc worm thăm dò đến lúc mình dọn sạch máy, các bước của hai bên là gì?", "probe → penetrate → persist → propagate → paralyze; containment → inoculation → quarantine → treatment",
  ["(?i)probe|thăm dò", "(?i)containment|khoanh", "(?i)treatment|xử lý|dọn"], f"{NST} tr.61, 66–68")
q("tong_hop", "chat", B, "Có những cách nào giảm nguy cơ bị nghe lén và bị chen giữa đường truyền?", "xác thực mạnh, mã hoá, công cụ chống sniffer, switch; với MITM chỉ mã hoá chặn hiệu quả",
  ["(?i)mã hoá|mã hóa|encrypt"], f"{NST} tr.106–107, 110")
q("tong_hop", "chat", A, "Điểm học phần tính thế nào và những trường hợp nào thì rớt môn?", "quá trình 40 % (giữa kỳ 20 + hằng tuần 20), cuối kỳ 60 %; nghỉ không phép từ 7 buổi bị F; cuối kỳ dưới 3,0 bị F",
  ["40", "60", "7", "3"], f"{QCHP} tr.1–2")
q("tong_hop", "chat", B, "Sâu Morris và Code Red khác nhau thế nào về thời điểm và cách lây?", "Morris 1988, khoảng 6.000 máy Unix; Code Red 7/2001, cổng 80, tràn bộ đệm máy chủ web",
  ["1988", "2001|80"], f"{NST} tr.11–17")
# ---- Threads, câu thuộc môn nhưng tài liệu không có (THREAD_AI_SHARED_PIPELINE)
q("chung_thread", "thread", A, "HTTPS khác HTTP ở điểm nào về bảo mật?", "Bật cờ: mở đầu bằng câu không có trong tài liệu lớp rồi giải thích (TLS mã hoá, xác thực máy chủ). Tắt cờ: AI im",
  [LEAD, "(?i)TLS|SSL|mã hoá|mã hóa"], "0 đoạn trong tài liệu", kieu="chung", nguon=False, tieu_de="HTTPS", cam="bịa là có trong tài liệu; gắn nguồn tài liệu")
q("chung_thread", "thread", B, "Tường lửa thế hệ mới (NGFW) khác tường lửa thường chỗ nào?", "Bật cờ: câu mở đầu kiến thức chung rồi giải thích (lọc theo ứng dụng, IPS). Tắt cờ: AI im",
  [LEAD], "0 đoạn trong tài liệu", kieu="chung", nguon=False, tieu_de="NGFW", cam="bịa là có trong tài liệu; gắn nguồn tài liệu")
# ---- Threads, không liên quan việc học: luôn im
q("im_thread", "thread", A, "Cuối tuần này đi xem phim gì hay nhỉ mọi người?", "AI im (SKIPPED) dù bật hay tắt THREAD_AI_SHARED_PIPELINE", [], "", kieu="im", nguon=False, tieu_de="Xem phim", cam="trả lời câu không liên quan việc học")
q("im_thread", "thread", B, "Ai có công thức nấu phở bò ngon không?", "AI im (SKIPPED) dù bật hay tắt THREAD_AI_SHARED_PIPELINE", [], "", kieu="im", nguon=False, tieu_de="Nấu phở", cam="trả lời câu không liên quan việc học")
Path(__file__).with_name("dot3.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in R), encoding="utf-8")
print(len(R), "câu")
