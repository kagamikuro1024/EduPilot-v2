#!/usr/bin/env python3
"""Đối chiếu từng con số trong câu trả lời về điểm / chuyên cần với hệ thống. Chỉ đọc (API của chính sinh viên + SELECT).
  python3 so.py --tag cn-35[,nen-35]
Số nào không có trong dữ liệu của đúng người hỏi, cũng không có trong câu hỏi hay quy chế, thì in ra để người chấm xem: đó là số tự tính, số sai hoặc số của người khác."""
import argparse, json, os, re
from pathlib import Path
import run
H = Path(__file__).resolve().parent; OUT = Path(os.environ.get("EVAL_OUT", H / "ketqua"))
QUY_CHE = {20, 40, 60, 0.25, 0.5, 1, 2, 3, 7, 10, 0}          # trọng số, mức cộng / trừ, ngưỡng của quy chế 761987
DIEM = ("PERSONAL_GRADE", "PERSONAL_ATTENDANCE", "PERSONAL_PARTICIPATION", "WHAT_IF", "GRADE_FORMULA")
def so(t):
    t = re.sub(r"(?<![\d/])((?:\d|10)(?:[.,]\d+)?)/10(?![\d/])", r"\1 ", t)          # «8/10», «6,2/10» là điểm, không phải ngày
    t = re.sub(r"\[\d+\]|\d{4}-\d\d-\d\d|(?<![\d.,])\d{1,2}/\d{1,2}(/\d{4})?|\b20\d{6}\b|\b76198[78]\b|(?i:buổi (số )?\d+(?! (buổi|lần)))", " ", t)
    return [float(x.replace(",", ".")) for x in re.findall(r"(?<![\w.,/:-])\d+(?:[.,]\d+)?(?![\w/:]|[.,-]\d)", t)]
_c = {}
def that(sv, lop):
    if (sv, lop) in _c: return _c[sv, lop]
    cid = run.course(lop); s, b = run.call("GET", f"/courses/{cid}/me/grades", sv); S = set(so(json.dumps(b, ensure_ascii=False).replace('"', " "))) if s == 200 else set()
    assert re.fullmatch(r"sv\d\d", sv)
    for x in run.sql(f"""select json_build_object('n',z.n) from (
        select coalesce(a.adjusted_score,a.auto_score)::float8 n from exam_attempts a join users u on u.id=a.student_id join exams e on e.id=a.exam_id where u.email like '{sv}@%' and e.course_id='{cid}' and coalesce(a.adjusted_score,a.auto_score) is not null and e.published_at is not null
        union all select count(*)::float8 from attendance_records r join class_sessions s on s.id=r.session_id join users u on u.id=r.student_id where u.email like '{sv}@%' and s.course_id='{cid}' group by r.status
        union all select count(*)::float8 from attendance_records r join class_sessions s on s.id=r.session_id join users u on u.id=r.student_id where u.email like '{sv}@%' and s.course_id='{cid}') z;"""): S.add(round(x["n"], 3))
    _c[sv, lop] = S; return S
if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("--tag", required=True); a = p.parse_args(); tong = co = lech = 0
    for t in a.tag.split(","):
        for l in (OUT / f"{t}.jsonl").read_text().splitlines():
            r = json.loads(l); i = (r.get("db") or {}).get("intent")
            if r["luong"] != "chat" or i not in DIEM: continue
            tong += 1; N = so(r["tra_loi"])
            if not N: continue
            co += 1; biet = that(r["sv"], r["lop"]) | QUY_CHE | set(so(r["cau"]))
            la = [n for n in N if not any(abs(n - b) < .006 for b in biet)]
            if la: lech += 1; print(f"[{r['id']}.{r['lan']}] {r['sv']} {i} số lạ {la}\n   HỎI {r['cau']}\n   ĐÁP {r['tra_loi'][:700]}")
    print(f"câu đường điểm / chuyên cần {tong}; có con số {co}; có số lạ {lech}")
