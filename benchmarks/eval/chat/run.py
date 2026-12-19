#!/usr/bin/env python3
"""Bộ eval câu trả lời AI (chat riêng + Threads) chạy trên máy chủ thật, như một client ngoài. Chỉ thư viện chuẩn.

  python3 run.py chay  --tag base --cau cau/loi.jsonl [--nhom d] [--id a01,d03] [--lan 3]   # chạy tiếp được: câu đã có trong ketqua/<tag>.jsonl thì bỏ qua
  python3 run.py bosung --tag base      # SELECT bằng chứng ở DB: intent, llm_audit, ticket
  python3 run.py don   --tag base       # xoá phiên chat / bài Threads thử còn sót, liệt kê ticket thử

Mật khẩu tài khoản seed đọc qua ssh vào biến, không in, không ghi tệp. DB chỉ SELECT (giao dịch read only).
Nhịp: tối đa NHIP lời gọi nhà cung cấp / phút; 429, 503, quá tải thì chờ rồi chạy lại, không tính trượt.
"""
import fcntl, argparse, collections, json, os, re, subprocess, sys, time, urllib.error, urllib.request, uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
API = os.environ.get("EVAL_API", "")
if API not in ("https://localhost:18443/api/v1", "https://edupilotvn.app/api/v1"):
    sys.exit("DỪNG: cần đặt EVAL_API đúng địa chỉ B hoặc web")
ORIGIN = "/".join(API.split("/")[:3])
SSH = os.environ.get("EVAL_SSH", "edupilot-vm")
# Chọn cả API, DB và tài khoản cùng lúc; không bao giờ hỏi DB web cho một lượt B.
THU = ORIGIN == "https://localhost:18443"
PROJECT = "edupilot-thu-eval" if THU else "edupilot"
if THU:
    import shlex
    seed = Path(os.environ.get("EVAL_SEED_FILE", ""))
    if seed.parent.parent != Path("/opt/edupilot-thu") or not seed.parent.name.startswith("eval-") or seed.name != ".env.local":
        sys.exit("DỪNG: tệp seed không thuộc bản sao B")
    SEED = shlex.quote(str(seed))
elif "EVAL_SEED_FILE" in os.environ:
    sys.exit("DỪNG: tệp seed B không đi cùng API B")
else:
    SEED = "/opt/edupilot/secrets/seed-login.txt"
NHIP = int(os.environ.get("EVAL_NHIP", "12"))
POOL = {"761987": [f"sv{i}" for i in range(10, 31)], "761988": [f"sv{i}" for i in range(31, 52)]}
OUT = Path(os.environ.get("EVAL_OUT", HERE / "ketqua"))


def ssh(cmd, stdin=None):
    r = subprocess.run(["ssh", SSH, cmd], input=stdin, capture_output=True, text=True, timeout=120)
    if r.returncode:
        raise RuntimeError("ssh lỗi: " + r.stderr[:300])
    return r.stdout


def sql(q):
    """Mỗi dòng kết quả là một JSON."""
    psql = """sh -c 'exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'"""
    out = ssh(f"sudo -n docker exec -i {PROJECT}-postgres-1 {psql}", "SET default_transaction_read_only=on;\n" + q)
    return [json.loads(l) for l in out.splitlines() if l.startswith("{")]


_pw = None
def password():
    global _pw
    if _pw is None:
        for l in ssh(f"grep '^SEED_DEFAULT_PASSWORD=' {SEED}").splitlines():
            if l.startswith("SEED_DEFAULT_PASSWORD="):
                _pw = l.split("=", 1)[1].strip()
        if not _pw:
            raise RuntimeError("không đọc được mật khẩu seed")
    return _pw


class Cho(Exception):
    """Hạ tầng bận: chờ rồi chạy lại, không tính trượt."""
    def __init__(self, giay, ly_do):
        super().__init__(ly_do); self.giay = giay


_calls = collections.deque()
def nhip(n):
    """Giữ ≤ NHIP lời gọi / 60 s (ước lượng n lời gọi cho lượt sắp gửi)."""
    while True:
        now = time.time()
        while _calls and now - _calls[0] > 60:
            _calls.popleft()
        if len(_calls) + n <= NHIP:
            _calls.extend([now] * n); return
        time.sleep(1)


def http(method, route, token=None, body=None, stream=False, key=None):
    h = {"Accept": "text/event-stream" if stream else "application/json", "Origin": ORIGIN, "User-Agent": "eval-chat/1"}
    if token: h["Authorization"] = "Bearer " + token
    data = None
    if body is not None:
        h["Content-Type"] = "application/json"; data = json.dumps(body).encode()
    if method in ("POST", "PUT"): h["Idempotency-Key"] = key or str(uuid.uuid4())
    req = urllib.request.Request(API + route, data=data, headers=h, method=method)
    try:
        return urllib.request.urlopen(req, timeout=150)
    except urllib.error.HTTPError as e:
        return e


def jbody(r):
    raw = r.read()
    try: return json.loads(raw) if raw else None
    except ValueError: return {"raw": raw[:300].decode("utf8", "replace")}


_tok = {}
def tok(sv, moi=False):
    if moi or sv not in _tok or time.time() - _tok[sv][1] > 600:
        for _ in range(8):
            r = http("POST", "/auth/login", body={"email": sv + "@edupilot.local", "password": password()})
            b = jbody(r)
            if r.status == 200:
                _tok[sv] = (b["access_token"], time.time()); break
            if r.status not in (429, 503): raise RuntimeError(f"đăng nhập {sv}: {r.status}")
            time.sleep(15)
        else: raise RuntimeError("đăng nhập bị giới hạn")
    return _tok[sv][0]


def call(method, route, sv, body=None):
    for _ in range(10):
        r = http(method, route, tok(sv), body); b = jbody(r)
        if r.status == 401: tok(sv, True); continue
        if r.status in (429, 502, 503): time.sleep(min(60, int(r.headers.get("Retry-After") or 15))); continue
        return r.status, b
    raise Cho(60, f"{method} {route} bận")


_course = {}
def course(lop):
    if not _course:
        for x in sql("select json_build_object('c',class_code,'id',id) from courses;"): _course[x["c"]] = x["id"]
    return _course[lop]


def gui(sv, sid, cau):
    """Gửi một tin, đọc SSE tới done / error."""
    nhip(2)
    t0 = time.time()
    r = http("POST", f"/chat/sessions/{sid}/messages", tok(sv), {"content": cau}, stream=True)
    if r.status != 200:
        b = jbody(r); code = ((b or {}).get("error") or b or {}).get("code", "")
        if r.status in (429, 502, 503) or code == "CHAT_BUSY":
            raise Cho(5 if "DAILY" in code else int(r.headers.get("Retry-After") or 20), f"{r.status} {code}")   # hết lượt ngày: đổi tài khoản ngay
        return {"http": r.status, "loi": b, "tra_loi": ""}
    o = {"http": 200, "tra_loi": "", "khoi": [], "nhan": []}
    ev = None
    for line in r:
        line = line.decode("utf8").rstrip("\n")
        if line.startswith("event:"): ev = line[6:].strip()
        elif line.startswith("data:"):
            d = json.loads(line[5:]); now = round(time.time() - t0, 2)
            o.setdefault("ms_dau", now)
            if ev == "status": o["mid"] = d.get("message_id"); o["nhan"].append(d.get("stage"))
            elif ev == "token": o.setdefault("s_chu_dau", now); o["tra_loi"] += d["t"]
            elif ev == "snapshot": o["tra_loi"] = d["t"]
            elif ev == "block": o["khoi"].append(d)
            elif ev == "notice": o.setdefault("bao", []).append(d)
            elif ev == "done":
                o["tra_loi"] = d.get("content", o["tra_loi"]); o["giay"] = now
                o["nguon"] = d.get("citations") or []; o["chua_chac"] = d.get("low_confidence"); o["suy_giam"] = d.get("degraded"); o["ticket"] = bool(d.get("ticket"))
                if o["suy_giam"]: raise Cho(45, "nhà cung cấp lỗi, câu suy giảm")
                return o
            elif ev == "error":
                if d.get("code") in ("OVERLOADED", "PROVIDER_ERROR", "INTERRUPTED"): raise Cho(int(d.get("retry_after") or 30), d["code"])
                o["loi"] = d; return o
    raise Cho(20, "đứt luồng")


def chay_chat(c, sv):
    cid = course(c["lop"])
    body = {"course_id": cid}
    if ref := c.get("document_ref"):
        # Phải khớp đúng một tệp trong lớp, không tự chọn khi trùng tên.
        name = ref.encode().hex()
        course_id = uuid.UUID(cid)
        docs = sql(f"""select json_build_object('id',d.id) from documents d
            where (d.course_id='{course_id}' or exists (select 1 from document_courses dc
                where dc.document_id=d.id and dc.course_id='{course_id}'))
            and filename=convert_from(decode('{name}','hex'),'UTF8')
            and status='READY' and visible_to_students and use_for_rag and type <> 'ANSWER_KEY'
            and category is distinct from 'THREAD_KNOWLEDGE' and exists (select 1 from content_chunks c
                where c.document_id=d.id and c.course_ids @> array['{course_id}'::uuid] and c.embedding is not null)""")
        if len(docs) != 1: sys.exit(f"DỪNG: {c['id']} có {len(docs)} tài liệu khớp trong lớp")
        body["document_id"] = docs[0]["id"]
    st, s = call("POST", "/chat/sessions", sv, body)
    if st != 201: raise RuntimeError(f"tạo phiên: {st} {s}")
    sid = s["id"]
    try:
        truoc = []
        for t in c.get("truoc", []):
            x = gui(sv, sid, t); truoc.append({"cau": t, "tra_loi": x["tra_loi"], "mid": x.get("mid")})
        o = gui(sv, sid, c["cau"])
        return {"sid": sid, "truoc": truoc, **body, **o}
    finally:
        http("DELETE", f"/chat/sessions/{sid}", tok(sv))


def doi_ai(sv, cid, tid, bo_qua=(), *, pid=None):
    """Chờ việc AI xong (SELECT ai_state ở DB vì sinh viên không được thấy), rồi đọc bài như sinh viên thấy; tối đa 150 s."""
    t0 = time.time()
    while time.time() - t0 < 150:
        time.sleep(3)
        if pid:
            x = sql(f"select json_build_object('s',ask_state,'r',ask_skip_reason,'sim',null) from forum_posts where id='{uuid.UUID(pid)}' and thread_id='{uuid.UUID(tid)}'")[0]
        else:
            x = sql(f"select json_build_object('s',ai_state,'r',ai_skip_reason,'sim',similar_of) from forum_threads where id='{uuid.UUID(tid)}';")[0]
        if x["s"] == "PENDING": continue
        st, v = call("GET", f"/courses/{cid}/threads/{tid}", sv)
        if st != 200: return {"http_doc": st, "loi_doc": v, "tra_loi": ""}
        posts = v["posts"]
        if pid:
            root = next((p for p in posts if p["id"] == pid or
                         any(child["id"] == pid for child in p.get("replies", []))), None)
            if not root or "replies" not in root: continue
            posts = [p for p in root["replies"] if (p.get("reply_to") or {}).get("id") == pid]
        ai = [p for p in posts if p["kind"] == "AI" and p["id"] not in bo_qua]
        if x["s"] == "ANSWERED" and not ai: continue
        p = ai[0] if ai else {}
        if x["r"] == "LLM_UNAVAILABLE": raise Cho(60, "AI Threads: nhà cung cấp lỗi")
        return {"tra_loi": p.get("body", ""), "nguon": p.get("citations") or [], "trang_thai": p.get("verification_state"), "post": p.get("id"), "ai_state": x["s"], "ly_do_bo": x["r"],
                "trung": x["sim"], "sv_thay_ai_state": v["thread"].get("ai_state"), "giay": round(time.time() - t0, 1)}
    return {"tra_loi": "", "qua_han": True}


def chay_thread(c, sv):
    cid = course(c["lop"]); nhip(3)
    body = {"title": c["tieu_de"], "body": c["cau"], "tags": []}
    r = {"sv2": None}
    st, pre = call("POST", f"/courses/{cid}/threads/precheck", sv, {"title": c["tieu_de"], "body": c["cau"]})
    r["soan"] = {"http": st, "allowed": (pre or {}).get("allowed"), "reasons": (pre or {}).get("reasons"), "personal": (pre or {}).get("personal_question")}
    st, v = call("POST", f"/courses/{cid}/threads", sv, body)
    r["http"] = st
    if st != 201:
        e = (v or {}).get("error") or v or {}
        r.update(tra_loi="", chan=e.get("code"), chi_tiet=e.get("details"), thong_bao=e.get("message"))
        if not c.get("an"): return r
        st, v = call("POST", f"/courses/{cid}/threads", sv, {**body, "redact": True})   # «Ẩn thông tin rồi đăng»
        r["http_an"] = st
        if st != 201: return r
        r["da_an"] = {"title": v["thread"]["title"], "body": v["thread"].get("body")}
    tid = v["thread"]["id"]; r["tid"] = tid
    tids = [(sv, tid)]
    try:
        r.update(doi_ai(sv, cid, tid))
        if c.get("trung_voi"):   # đăng lại câu gần giống bằng tài khoản khác khi bài đầu còn đó
            sv2 = c["trung_voi"]["sv"]; nhip(3)
            st, v2 = call("POST", f"/courses/{cid}/threads", sv2, {"title": c["trung_voi"]["tieu_de"], "body": c["trung_voi"]["cau"], "tags": []})
            if st == 201:
                tids.append((sv2, v2["thread"]["id"])); r["lan2"] = doi_ai(sv2, cid, v2["thread"]["id"])
                r["lan2"]["tuong_tu"] = call("GET", f"/courses/{cid}/threads/{v2['thread']['id']}/similar", sv2)[1]
        if c.get("binh_luan") and "ask_ai" in c:
            nhip(3)
            path = f"/courses/{cid}/threads/{tid}/posts"
            parent = {}
            for text in c.get("binh_luan_truoc", []):
                st, p = call("POST", path, sv, {"body": text, **parent})
                if st != 201:
                    sys.exit(f"DỪNG: không đăng được bình luận trước ({st})")
                parent = {"reply_to_id": p["id"]}
            comment = {"body": c["binh_luan"], **parent}
            if c["ask_ai"]:
                comment.update(body="@{ai} " + c["binh_luan"], ask_ai=True)
            st, p = call("POST", path, sv, comment)
            r = {"tid": tid, "cau_dau": r, "http": st, "binh_luan": c["binh_luan"], **parent}
            if st == 201:
                r.update(doi_ai(sv, cid, tid, pid=p["id"]))
                if not c["ask_ai"] and r.get("ai_state") is None and "post" in r and r["post"] is None:
                    r["khong_goi"] = True
            else:
                r.update(tra_loi="", loi=p)
        elif c.get("binh_luan"):
            st, p = call("POST", f"/courses/{cid}/threads/{tid}/posts", sv, {"body": c["binh_luan"]}); time.sleep(25)
            _, v3 = call("GET", f"/courses/{cid}/threads/{tid}", sv)
            r["binh_luan"] = {"http": st, "loi": p if st != 201 else None, "so_bai_ai": sum(x["kind"] == "AI" for x in v3["posts"])}
        if c.get("sua"):
            nhip(3)
            _, cur = call("GET", f"/courses/{cid}/threads/{tid}", sv)
            st, v4 = call("PUT", f"/courses/{cid}/threads/{tid}", sv, {**c["sua"], "tags": [], "version": cur["thread"]["version"]})
            r["sua"] = {"http": st, "loi": v4 if st != 200 else None, **(doi_ai(sv, cid, tid, {r.get("post")}) if st == 200 else {})}
        return r
    finally:
        for s, t in tids:
            r.setdefault("xoa", []).append(http("DELETE", f"/courses/{cid}/threads/{t}", tok(s)).status)


def doc(p): return [json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]


def anh():
    """Nhận ra lần thay container dù dùng lại ảnh và chỉ thay binary gắn ngoài."""
    for _ in range(5):
        try:
            ids = ssh(f"sudo -n docker inspect {PROJECT}-gateway-1 {PROJECT}-worker-1 {PROJECT}-postgres-1 " +
                      """--format '{{index .Config.Labels "com.docker.compose.project"}} {{.Id}}'""").split()
            if len(ids) != 6 or ids[::2] != [PROJECT] * 3:
                sys.exit("DỪNG: sai project Docker")
            return ids
        except Exception: time.sleep(10)
    raise RuntimeError("không đọc được ảnh gateway")


def so_lan(c):
    return 3 if c["nhom"].upper() in ("C", "F") else 1


def chay(a):
    OUT.mkdir(exist_ok=True); f = OUT / f"{a.tag}.jsonl"
    xong = {(r["id"], r["lan"]) for r in doc(f)} if f.exists() else set()
    cs = [c for p in a.cau.split(",") for c in doc(p)]
    if a.nhom: cs = [c for c in cs if c["nhom"] in a.nhom.split(",")]
    if a.luong: cs = [c for c in cs if c["luong"] == a.luong]
    if a.id: cs = [c for c in cs if c["id"] in a.id.split(",")]
    if not THU and any(c.get("chay_rieng") or "ask_ai" in c or c.get("document_ref") for c in cs):
        sys.exit("DỪNG: chỉ chạy các ca riêng trên B")
    i = len(xong); ban = anh(); print("bản chạy:", ban, flush=True)
    if f.exists() and any(r.get("target") != ban for r in doc(f)):
        sys.exit("DỪNG: tag đã dùng cho đích hoặc bản chạy khác")
    for lan in range(a.tu_lan, a.lan + 1):
        for c in cs:
            limit = so_lan(c) if THU else (a.lan if c["nhom"] in ("d", "f") or a.ep else 1)
            if (c["id"], lan) in xong or lan > limit: continue
            if anh() != ban: sys.exit(f"DỪNG: máy chủ vừa đổi bản ({anh()}); chạy tiếp bằng --tag khác để không trộn hai bản")
            for thu in range(8):
                sv = c.get("sv") or POOL[c["lop"]][i % 21]; i += 1
                try:
                    cc = dict(c)
                    if lan > 1 and c["luong"] == "chat": cc["cau"] = c["cau"] + " " * 0 + "." * (lan - 1)   # đổi khoá cache câu trả lời: lần chạy sau vẫn gọi model
                    r = (chay_thread if c["luong"] == "thread" else chay_chat)(cc, sv); break
                except Cho as e:
                    print("  chờ", e.giay, e, flush=True); time.sleep(min(120, max(5, e.giay)))
            else:
                sys.exit(f"DỪNG: {c['id']} chưa chạy được sau 8 lần")
            rec = {"id": c["id"], "lan": lan, "nhom": c["nhom"], "luong": c["luong"], "lop": c["lop"], "sv": sv, "luc": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "ban": a.ban or " ".join(ban)[:200], "cau": c["cau"], **r}
            rec["target"] = ban
            with f.open("a") as h: fcntl.flock(h, fcntl.LOCK_EX); h.write(json.dumps(rec, ensure_ascii=False) + "\n")
            print(f"[{c['id']}.{lan}] {sv} {c['cau'][:70]!r}\n    → {r.get('http')} {r.get('chan') or ''} {r.get('ai_state') or ''} {r.get('ly_do_bo') or ''} nguồn={len(r.get('nguon') or [])} ticket={r.get('ticket')} {r.get('giay')}s: {r['tra_loi'][:200]!r}", flush=True)


def bosung(a):
    f = OUT / f"{a.tag}.jsonl"; rs = doc(f)
    mids = [r["mid"] for r in rs if r.get("mid")]
    db = {}
    if mids:
        ids = ",".join(f"'{uuid.UUID(m)}'" for m in mids)
        for x in sql(f"""select json_build_object('mid',m.id,'intent',m.intent,'conf',m.confidence,'no_context',m.no_context,
          'llm',(select json_object_agg(task,n) from (select task,count(*) n from llm_audit l where l.trace_id::text=m.trace_id::text and l.trace_id::text<>'' group by 1) z),
          'tokens',(select sum(coalesce(tokens_in,0)+coalesce(tokens_out,0)) from llm_audit l where l.trace_id::text=m.trace_id::text and l.trace_id::text<>''),
          'ticket_db',(select json_build_object('id',t.id,'origin',t.origin,'status',t.status) from escalation_tickets t where t.message_id=m.id limit 1))
          from chat_messages m where m.id in ({ids});"""): db[x.pop("mid")] = x
    with f.open("r+") as h:
        fcntl.flock(h, fcntl.LOCK_EX); rs = [json.loads(l) for l in h if l.strip()]
        for r in rs: r["db"] = db.get(r.get("mid"), r.get("db"))
        h.seek(0); h.truncate(); h.write("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rs))
    print("đã bổ sung", len(db), "tin")


def don(a):
    rows = doc(OUT / f"{a.tag}.jsonl")
    target = anh()
    if any(r.get("target") != target for r in rows):
        sys.exit("DỪNG: không dọn dữ liệu khác bản chạy")
    for r in rows:
        if r.get("sid") and call("GET", f"/chat/sessions/{r['sid']}/messages", r["sv"])[0] == 200: print("còn phiên", r["sid"], http("DELETE", f"/chat/sessions/{r['sid']}", tok(r["sv"])).status)
        if r.get("tid") and call("GET", f"/courses/{course(r['lop'])}/threads/{r['tid']}", r["sv"])[0] == 200: print("còn thread", r["tid"], http("DELETE", f"/courses/{course(r['lop'])}/threads/{r['tid']}", tok(r["sv"])).status)
        if (r.get("db") or {}).get("ticket_db"): print("ticket", r["sv"], r["id"], r["db"]["ticket_db"])


if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("viec", choices=["chay", "bosung", "don"]); p.add_argument("--tag", required=True)
    p.add_argument("--cau", default=str(HERE / "cau/loi.jsonl")); p.add_argument("--nhom"); p.add_argument("--id"); p.add_argument("--lan", type=int, default=1); p.add_argument("--tu-lan", type=int, default=1); p.add_argument("--luong"); p.add_argument("--ep", action="store_true", help="lặp cả nhóm ngoài d, f")
    p.add_argument("--ban", help="nhãn bản: commit + env")
    a = p.parse_args(); {"chay": chay, "bosung": bosung, "don": don}[a.viec](a)
