#!/usr/bin/env python3
"""Lớp thử riêng cho phần eval không được làm trên lớp demo (việc AI của giảng viên, giờ thi, đổi lịch). PM + chủ dự án duyệt 14/12/2026, đúng ba việc:
  1. ADMIN: chỉ mở MỘT lớp thử và lưu trữ chính lớp đó   2. mời 1 giảng viên + đăng ký 3 sinh viên @example.com   3. đọc đúng thư gửi tới 4 địa chỉ đó trong mailpit, qua ssh
Chạy từng bước: gv | mo-lop | sv <1..3> | vao-lop | xem | luu-tru. Trạng thái + mật khẩu tự sinh ở ~/Documents/EduPilot/lop-thu.json (600, ngoài repo). Không in mật khẩu, token, liên kết."""
import json, os, re, secrets, shlex, sys
from pathlib import Path
import run
if run.THU:
    sys.exit("DỪNG: lớp thử này chỉ dùng tài khoản và Mailpit của web")
ST = Path.home() / "Documents/EduPilot/lop-thu.json"
GV = ("gv.thunghiem@example.com", "Giảng Viên Thử")
SV = [(f"sv.thunghiem{i}@example.com", f"Sinh Viên Thử {t}") for i, t in ((1, "Một"), (2, "Hai"), (3, "Ba"))]
DUOC = {GV[0], *(e for e, _ in SV)}
def st(): return json.loads(ST.read_text()) if ST.exists() else {"tk": {}}
def luu(s):
    fd = os.open(ST, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600); os.write(fd, json.dumps(s, ensure_ascii=False, indent=1).encode()); os.close(fd)
def goi(m, r, tok=None, body=None):
    x = run.http(m, r, tok, body); return x.status, run.jbody(x)
def vao(email, mk):
    s, b = goi("POST", "/auth/login", None, {"email": email, "password": mk})
    if s != 200: sys.exit(f"đăng nhập {email}: {s} {((b or {}).get('error') or {}).get('code')}")
    return b["access_token"]
def admin():
    """Đọc admin-login.txt vào biến; chỉ báo TÊN khoá khi sai cấu trúc, không bao giờ in giá trị."""
    d = dict(l.split("=", 1) for l in run.ssh("cat /opt/edupilot/secrets/admin-login.txt").splitlines() if "=" in l and not l.startswith("#"))
    mk = [v.strip() for k, v in d.items() if re.search(r"PASS", k)]
    if len(mk) != 1: sys.exit(f"admin-login.txt: cần đúng một khoá mật khẩu, thấy {len(mk)}")
    em = [v.strip() for k, v in d.items() if re.search(r"EMAIL|USER|LOGIN", k) and "@" in v]
    return vao(em[0] if em else "admin@edupilot.local", mk[0])
def thu(email, loai):
    """Token trong thư mới nhất gửi tới ĐÚNG một địa chỉ của lớp thử."""
    assert email in DUOC
    api = lambda p: json.loads(run.ssh("sudo -n docker exec edupilot-mailpit-1 wget -qO- " + shlex.quote("http://127.0.0.1:8025/api/v1/" + p)))
    ms = [m for m in api(f"search?query=to:%22{email}%22&limit=5")["messages"] if {t["Address"] for t in m["To"]} == {email}]
    for m in ms:
        t = re.search(re.escape(loai) + r"([A-Za-z0-9_\-]{20,})", api("message/" + m["ID"])["Text"])
        if t: return t.group(1)
    sys.exit(f"chưa thấy liên kết trong {len(ms)} thư gửi tới {email}")
def main():
    v = sys.argv[1]; s = st()
    if v == "gv":
        ad = admin(); c, b = goi("POST", "/admin/users", ad, {"email": GV[0], "full_name": GV[1], "role": "TEACHER"}); print("mời giảng viên:", c, (b or {}).get("error")); s["gv_id"] = (b or {}).get("id"); s["tk"][GV[0]] = secrets.token_urlsafe(15) + "aA1!"; luu(s)
    elif v == "gv-nhan":
        c, b = goi("POST", "/auth/accept-invite", None, {"token": thu(GV[0], "/invite/"), "password": s["tk"][GV[0]]}); print("nhận lời mời:", c, (b or {}).get("error"))
    elif v == "mo-lop":
        if s.get("lop"): sys.exit("đã có lớp thử")
        ad = admin(); c, b = goi("POST", "/admin/courses", ad, {"subject_code": "THUNGHIEM", "class_code": "THU-01", "name": "LỚP THỬ (QC) — không dùng để học", "semester": "2026-2027-HK1", "capacity": 10, "teacher_id": s["gv_id"]}); print("mở lớp:", c, (b or {}).get("error")); s["lop"] = b["id"]; luu(s)
    elif v == "sv":
        e, t = SV[int(sys.argv[2]) - 1]; s["tk"].setdefault(e, secrets.token_urlsafe(15) + "aA1!"); luu(s)
        c, b = goi("POST", "/auth/register", None, {"email": e, "password": s["tk"][e], "full_name": t}); print("đăng ký", e, c, (b or {}).get("error"))
    elif v == "sv-nhan":
        e = SV[int(sys.argv[2]) - 1][0]; c, b = goi("POST", "/auth/verify-email", None, {"token": thu(e, "/verify-email?token=")}); print("xác minh", e, c, (b or {}).get("error"))
    elif v == "xem": print({"lop": s.get("lop"), "gv_id": s.get("gv_id"), "tai_khoan": list(s["tk"])})
    elif v == "luu-tru":
        c, b = goi("POST", f"/admin/courses/{s['lop']}/archive", admin(), {}); print("lưu trữ:", c, (b or {}).get("status") or b)
    else: sys.exit("bước lạ")
if __name__ == "__main__": main()
