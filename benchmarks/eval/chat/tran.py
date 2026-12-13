#!/usr/bin/env python3
"""Trần cosine → nhãn «chưa chắc» + ticket tự mở. Dùng câu trả lời THẬT: groundedness suy ngược từ confidence đã lưu và cosine đo lại (cosine-out.jsonl), rồi tính lại confidence với trần khác.
  python3 tran.py --tag kt-A,nen-A --san 0.41 --tran-chay 0.65"""
import argparse, json
from pathlib import Path
H = Path(__file__).resolve().parent
doc = lambda p: [json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]
p = argparse.ArgumentParser(); p.add_argument("--tag", default="kt-A,nen-A"); p.add_argument("--san", type=float, default=.41); p.add_argument("--tran-chay", type=float, default=.65); p.add_argument("--nguong", type=float, default=.80)
a = p.parse_args(); clip = lambda x: min(1, max(0, x))
cos = {r["id"]: r["cos1"] for r in doc(H / "cosine-out.jsonl")}
D, X, lech = [], [], 0
for t in a.tag.split(","):
    d = {(x["id"], x["lan"]): x for x in (doc(H / f"doc/{t}.jsonl") if (H / f"doc/{t}.jsonl").exists() else [])}
    for r in doc(H / f"ketqua/{t}.jsonl"):
        b = r.get("db") or {}
        if r["luong"] != "chat" or b.get("intent") != "COURSE_QA" or not r.get("nguon") or b.get("conf") is None or r["id"] not in cos or r.get("truoc"): continue   # chỉ câu ĐÃ trả lời, có nguồn
        m = d.get((r["id"], r["lan"]))
        if not m: continue
        c = cos[r["id"]]; g = (float(b["conf"]) - .6 * clip((c - a.san) / (a.tran_chay - a.san))) / .4
        if not -.02 <= g <= 1.02: lech += 1; continue   # cosine đo lại không khớp confidence: bỏ, không đoán
        (D if m["st"] == 2 and m["yh"] == 2 else X).append((r["id"], c, clip(g), r["ticket"], r["chua_chac"]))
conf = lambda c, g, s, t: round(.6 * round(clip((c - s) / (t - s)), 3) + .4 * g, 3)
print(f"câu đúng {len(D)}, câu sai / thiếu {len(X)}, bỏ vì lệch {lech}")
for ten, L in (("ĐÚNG", D), ("SAI/THIẾU", X)):
    if not L: continue
    print(f"{ten}: đo thật lúc chạy: chưa chắc {sum(bool(x[4]) for x in L)}/{len(L)}, ticket {sum(bool(x[3]) for x in L)}/{len(L)}; groundedness trung vị {sorted(x[2] for x in L)[len(L)//2]:.2f}, đạt 1,0: {sum(x[2] > .99 for x in L)}/{len(L)}")
    for s, t in ((.25, .65), (a.san, .65), (a.san, .55), (a.san, .50)):
        k = sum(conf(x[1], x[2], s, t) < a.nguong for x in L); print(f"   sàn {s} trần {t}: chưa chắc + ticket {k}/{len(L)} = {100*k/len(L):.0f} %")
print("chi tiết:", [(i, round(c, 2), round(g, 2)) for i, c, g, *_ in D + X])
