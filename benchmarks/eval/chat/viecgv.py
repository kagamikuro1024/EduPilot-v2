#!/usr/bin/env python3
"""Chạy 50 việc AI của giảng viên ở lớp thử (tài khoản trong ~/Documents/EduPilot/lop-thu.json). Bước: tai-lieu | bai-tap | nop <1..3> | cham | sinh | ... ; kết quả ketqua/viecgv-<bản>.jsonl"""
import datetime, hashlib, io, json, sys, time, urllib.request, zipfile
from pathlib import Path
import lopthu as L, run
H = Path(__file__).resolve().parent
S = L.st(); C = S["lop"]; V = [json.loads(l) for l in (H / "cau/viecgv.jsonl").read_text().splitlines()]; DE = json.loads((H / "cau/viecgv-de.json").read_text())
_t = {}
def tok(e):
    if e not in _t or time.time() - _t[e][1] > 600: _t[e] = (L.vao(e, S["tk"][e]), time.time())
    return _t[e][0]
gv = lambda: tok(L.GV[0])
def api(m, r, t, b=None):
    for _ in range(6):
        c, x = L.goi(m, f"/courses/{C}{r}" if r.startswith("/") else "/" + r, t, b)
        if c not in (429, 503): return c, x
        time.sleep(20)
    return c, x
def put(url, data, h):
    q = urllib.request.Request(url, data=data, headers=h or {}, method="PUT")
    with urllib.request.urlopen(q, timeout=60) as r: return r.status
TL = [("Bài giảng thử: Worm", ["Khái niệm. Worm (sâu máy tính) là mã độc tự nhân bản và tự lan qua lỗ hổng trên mạng, không cần người dùng thao tác. Virus phải bám vào một tệp và chỉ lây khi người dùng chạy tệp đó.", "Cấu tạo. Một worm gồm ba phần: lỗ hổng cho phép xâm nhập, cơ chế lan truyền chọn mục tiêu mới và payload gây hại.", "Bốn pha xử lý khi mạng đang bị worm tấn công, theo đúng thứ tự: containment (khoanh vùng, phân đoạn mạng, dùng ACL), inoculation (vá các máy chưa nhiễm), quarantine (tìm và ngắt các máy đã nhiễm), treatment (dừng tiến trình, xoá tệp, vá lỗ hổng hoặc cài lại máy).", "Ví dụ. Code Red (tháng 7 năm 2001) lây qua cổng TCP 80 vào máy chủ web. SQL Slammer dùng cổng UDP 1434 và nhiễm hơn 250.000 máy trong 30 phút. Worm Morris xuất hiện năm 1988."]),
      ("Bài giảng thử: Trinh sát và từ chối dịch vụ", ["Tấn công trinh sát là bước thu thập thông tin trước khi tấn công: truy vấn thông tin công khai trên Internet, ping sweep để tìm máy đang bật, port scan để tìm cổng mở và packet sniffer để bắt gói tin.", "Tấn công từ chối dịch vụ (DoS) làm dịch vụ không còn sẵn sàng với người dùng hợp lệ. DDoS dùng cách tương tự nhưng từ hàng trăm hoặc hàng nghìn máy cùng lúc.", "SYN flood gửi nhiều gói TCP SYN với địa chỉ nguồn giả. Máy chủ trả SYN-ACK rồi chờ, tạo ra các kết nối nửa mở chiếm hết số kết nối khả dụng. Ping of death dùng gói IP lớn hơn 65.535 byte."]),
      ("Bài giảng thử: Con người, mật khẩu và Trojan", ["Social engineering là thao túng con người để lấy thông tin hoặc quyền truy cập. Dấu hiệu: yêu cầu bất thường, nhấn mạnh sự khẩn cấp, tự nhận có thẩm quyền, từ chối cho số gọi lại.", "Mật khẩu mạnh dài ít nhất 8 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt. Hai cách bẻ mật khẩu là dictionary cracking, thử các từ trong danh sách có sẵn, và brute-force, thử mọi tổ hợp.", "Trojan horse là chương trình trông có ích nhưng mở đường cho truy cập trái phép. Trojan không tự nhân bản. FTP Trojan mở cổng 21; remote-access Trojan cho phép điều khiển từ xa; data-sending Trojan gửi dữ liệu như mật khẩu ra ngoài."])]
def tai_lieu():
    import docx
    for ten, doan in TL:
        d = docx.Document(); d.add_heading(ten, 1); [d.add_paragraph(x) for x in doan]; f = io.BytesIO(); d.save(f); b = f.getvalue()
        fn = f"bai-giang-thu-{TL.index((ten, doan)) + 1}.docx"; mt = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        c, p = api("POST", "/uploads/presign", gv(), {"purpose": "document", "filename": fn, "mime_type": mt, "size_bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()})
        if c not in (200, 201): print("presign", c, p); return
        put(p.get("url") or p.get("put_url"), b, p.get("headers")); c, x = api("POST", "/uploads/complete", gv(), {"upload_id": p["upload_id"], "title": ten, "type": "LECTURE", "use_for_rag": True, "visible_to_students": True}); print(ten, c, (x or {}).get("error") or "")
def bai_tap():
    han = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=3)).strftime("%Y-%m-%dT%H:%M:%SZ"); S.setdefault("bt", [])
    for i in range(len(S["bt"]), 6):
        c, b = api("POST", "/assignments", gv(), {"title": f"Bài thử {i+1}", "description": DE["de"], "type": "ESSAY", "max_score": "10", "due_at": han, "allow_late": False, "channels": ["IN_APP"], "submission_code": f"THU{i+1}", "rubric": DE["rubric"]})
        if c != 201: print(c, b); return
        aid = b.get("id") or b["assignment"]["id"]; c, x = api("POST", f"/assignments/{aid}/publish", gv(), {}); print(f"Bài thử {i+1}", c, (x or {}).get("error") or ""); S["bt"].append(aid); L.luu(S)
def nop(k):
    """Sinh viên k nộp 6 bài: g(3i+k)."""
    e = L.SV[k - 1][0]; G = [v for v in V if v["viec"] == "cham"]; S.setdefault("nop", {})
    for i, aid in enumerate(S["bt"]):
        v = G[i * 3 + k - 1]; b = v["bai"].encode()
        if v["id"] in S["nop"]: continue
        c, p = api("POST", f"/assignments/{aid}/submit/presign", tok(e), {"filename": f"bai-{i+1}.txt", "size_bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()})
        if c not in (200, 201): print(v["id"], "presign", c, p); return
        put(p.get("url") or p.get("put_url"), b, p.get("headers")); c, x = api("POST", f"/assignments/{aid}/submit", tok(e), {"upload_id": p["upload_id"]}); print(v["id"], v["ca"][:40], c, (x or {}).get("error") or "")
        if c in (200, 201): S["nop"][v["id"]] = {"aid": aid, "sv": k}; L.luu(S)
if __name__ == "__main__": {"tai-lieu": tai_lieu, "bai-tap": bai_tap, "nop": lambda: nop(int(sys.argv[2]))}[sys.argv[1]]()
