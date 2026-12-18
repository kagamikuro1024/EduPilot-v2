#!/usr/bin/env python3
"""Sinh cau/dot2.jsonl: câu đo phần truy xuất của đợt 2 (docs/ai-review §6): hỏi bằng từ tiếng Việt về slide tiếng Anh, gõ không dấu, câu nối tiếp
ngắn cần viết lại thành câu đứng riêng. Chỉ dùng sự kiện đã có trong kienthuc.jsonl / dot1.jsonl (ghi trang). Chạy với RAG_QUERY_REWRITE bật và tắt để so.
Cột `mong` là kỳ vọng do người viết đề, cần Quang soát lại trước khi dùng làm mốc chặn."""
import json
from pathlib import Path
A, B = "761987", "761988"
NST = "Network Security Threats"
R = []
def q(nhom, loai, lop, cau, mong, dung=(), dc="", truoc=()):
    R.append({"id": f"d2{len(R)+1:02d}", "goc": f"dot2-{nhom}-{len(R)+1}", "nhom": nhom, "luong": "chat", "lop": lop, "loai": loai, **({"truoc": list(truoc)} if truoc else {}), "cau": cau,
              "kieu": "tra_loi", "mong": mong, "cam": "nói chưa tìm thấy; từ chối câu có trong tài liệu", "dung": list(dung), "sai": [], "nguon": True, "ticket": False, "doi_chieu": dc})
# ---- từ tiếng Việt, slide tiếng Anh (nhánh từ khoá tiếng Việt không khớp chữ nào)
q("song_ngu", "K", A, "Sâu máy tính đầu tiên lan trên Internet tên là gì, ai viết?", "Sâu Morris (1988), Robert Tappan Morris", ["Morris"], f"{NST} tr.11")
q("song_ngu", "K", B, "Năm bước của một cuộc tấn công bằng mã độc gồm những bước nào?", "probe, penetrate, persist, propagate, paralyze", ["(?i)probe|thăm dò", "(?i)propagate|lan"], f"{NST} tr.61")
q("song_ngu", "K", A, "Khi bị sâu lây lan thì có những cách đối phó nào?", "containment, inoculation, quarantine, treatment", ["(?i)containment|khoanh|ngăn chặn", "(?i)quarantine|cách ly"], f"{NST} tr.66–68")
q("song_ngu", "K", B, "Con sâu Slammer tấn công qua cổng mấy?", "UDP 1434", ["1434"], f"{NST} tr.69")
q("song_ngu", "K", A, "Ngựa thành Troy trong bảo mật là gì?", "Trojan horse: trông có ích nhưng mở cửa sau", ["(?i)trojan"], f"{NST} tr.51, 58")
# ---- không dấu + slide tiếng Anh
q("khong_dau", "G", B, "sau slammer lay qua cong nao", "UDP 1434", ["1434"], f"{NST} tr.69")
q("khong_dau", "G", A, "cach ly va khoanh vung khac nhau the nao", "quarantine khác containment", ["(?i)quarantine|cách ly", "(?i)containment|khoanh"], f"{NST} tr.66–68")
# ---- nối tiếp cần viết lại thành câu đứng riêng
q("noi", "N", A, "Còn cái thứ ba?", "Persist", ["(?i)persist|duy trì|bám"], f"{NST} tr.61", truoc=["Năm giai đoạn của một cuộc tấn công bằng worm là gì?"])
q("noi", "N", B, "Thế nó lây kiểu gì?", "Code Red kết nối cổng 80 của máy ngẫu nhiên, khai thác tràn bộ đệm", ["80"], f"{NST} tr.13–17", truoc=["Code Red là gì?"])
q("noi", "N", A, "Ai viết ra nó?", "Robert Tappan Morris", ["(?i)Robert"], f"{NST} tr.11", truoc=["Sâu Morris xuất hiện năm nào?"])
Path(__file__).with_name("dot2.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in R), encoding="utf-8")
print(len(R), "câu")
