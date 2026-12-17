import { expect, test } from "@playwright/test";
import { QueryClient } from "@tanstack/react-query";
import { LOCK_KEY, postWithKey, threadWrite } from "../src/features/chat/examLock";
import {
  activeQuery, canReplyTo, fromBody, askStatus, bodyToMarkdown, branchItems, branchPendingLeft, canAddMember, decodeDraft, editDraft, emptyDraft, encodeDraft, insertTag, isEmptyDraft, markAsk, mergeTop, plainText, pollPending, replyFound, replyLine, replyLost,
  roleLabel, rowBadge, serialize, threadErrorText, type Draft, type ReadMention,
} from "../src/features/threads/threadsText";

// SRS FEAT-thread-discussion §5.7, §6.2–6.4, §7.2–7.5: phần thuần của Threads (không trình duyệt).
const M = (slot: number, name: string, extra: Partial<ReadMention> = {}): ReadMention => ({ slot, full_name: name, suffix: null, member_id: `m${slot}`, ...extra });
const tagOf = (d: Draft, name: string, id: string): Draft => ({ text: d.text + `@${name}`, tags: [...d.tags, { kind: "member", memberId: id, start: d.text.length, end: d.text.length + 1 + name.length, label: `@${name}` }] });

test("AC11: 409 chỉ khoá ô, giữ nháp; GET cũ và Đăng lại không vượt khoá, nộp xong không tự gửi", async () => {
  const qc = new QueryClient();
  const draft = { text: "Câu hỏi đang viết", tags: [] };
  const sent: string[] = [];
  const send = async () => {
    sent.push(draft.text);
    if (sent.length === 1) throw { status: 409, code: "EXAM_IN_PROGRESS", details: { until: "2030-06-01T10:00:00Z" } };
    draft.text = "";
    return "posted";
  };
  let finish!: () => void;
  const stale = qc.fetchQuery({ queryKey: LOCK_KEY, queryFn: () => new Promise((resolve) => { finish = () => resolve({ locked: false }); }) }).catch(() => undefined);
  expect(await threadWrite(qc, send)).toBeUndefined();
  finish();
  await stale;
  expect(qc.getQueryData(LOCK_KEY)).toEqual({ locked: true, until: "2030-06-01T10:00:00Z" });
  expect(await threadWrite(qc, send)).toBeUndefined();
  await qc.fetchQuery({ queryKey: LOCK_KEY, queryFn: async () => ({ locked: false }) });
  expect(draft.text).toBe("Câu hỏi đang viết");
  expect(sent).toEqual([draft.text]);
  expect(await threadWrite(qc, send)).toBe("posted");
  qc.clear();
});

test("AC11: thiếu until vẫn khoá đến GET mới; lỗi mạng và 409 mất đích vẫn tới ô đăng", async () => {
  const qc = new QueryClient();
  await threadWrite(qc, async () => { throw { status: 409, code: "EXAM_IN_PROGRESS" }; });
  expect(qc.getQueryData(LOCK_KEY)).toEqual({ locked: true });
  qc.setQueryData(LOCK_KEY, { locked: false });
  for (const error of [{ status: 0, code: "NETWORK" }, { status: 409, code: "REPLY_TARGET_GONE" }]) {
    await expect(threadWrite(qc, async () => { throw error; })).rejects.toBe(error);
  }
  expect(await threadWrite(qc, async () => "retry")).toBe("retry");
  qc.clear();
});

test("AC11: mất phản hồi rồi gặp khoá cache giữ key, 409 thật phải đổi key", async () => {
  const qc = new QueryClient();
  const ref = { current: null };
  const keys: string[] = [];
  let seq = 0;
  const post = () => postWithKey(qc, ref, "cùng nháp", () => String(++seq), async (key) => {
    keys.push(key);
    if (keys.length === 1) throw { status: 503, code: "POST_CHECK_UNAVAILABLE" };
    if (keys.length === 2) throw { status: 409, code: "EXAM_IN_PROGRESS" };
    return "posted";
  });
  await expect(post()).rejects.toMatchObject({ status: 503 });
  qc.setQueryData(LOCK_KEY, { locked: true });
  await post();
  expect(keys).toEqual(["1"]);
  qc.setQueryData(LOCK_KEY, { locked: false });
  await post();
  expect(keys).toEqual(["1", "1"]);
  qc.setQueryData(LOCK_KEY, { locked: false });
  expect(await post()).toBe("posted");
  expect(keys).toEqual(["1", "1", "2"]);
  qc.clear();
});

// ---------- thoát dấu, ba cách đọc (S14, TLR-9) ----------
test("serialize: thoát `\\` và dấu @{n} / @{ai} gõ tay, tag thật nhận slot theo thứ tự xuất hiện", () => {
  expect(serialize({ text: "a\\b", tags: [] }).body).toBe("a\\\\b");
  expect(serialize({ text: "@{1} và @{ai}", tags: [] }).body).toBe("\\@{1} và \\@{ai}");
  expect(serialize({ text: "\\@{1}", tags: [] }).body).toBe("\\\\\\@{1}");
  expect(serialize({ text: "@{x} @{} @{1", tags: [] }).body).toBe("@{x} @{} @{1"); // không phải dấu: giữ nguyên
  let d = tagOf({ text: "", tags: [] }, "Bình", "mB");
  d = tagOf({ text: d.text + " ", tags: d.tags }, "An", "mA");
  d = tagOf({ text: d.text + " ", tags: d.tags }, "Bình", "mB"); // nhắc lại cùng người: dùng lại cùng số
  const s = serialize(d);
  expect(s.body).toBe("@{1} @{2} @{1}");
  expect(s.mentions).toEqual([{ slot: 1, member_id: "mB" }, { slot: 2, member_id: "mA" }]);
  expect(s.read.map((m) => m.full_name)).toEqual(["Bình", "An"]);
  expect(s.askAi).toBe(false);
});

test("serialize: tag AI chỉ khi có tag AI thật; chữ @AI gõ tay không gọi AI", () => {
  const d: Draft = { text: "hỏi @AI đi", tags: [{ kind: "ai", start: 4, end: 7, label: "@AI" }] };
  expect(serialize(d)).toMatchObject({ body: "hỏi @{ai} đi", askAi: true, mentions: [] });
  expect(serialize({ text: "hỏi @AI đi", tags: [] })).toMatchObject({ body: "hỏi @AI đi", askAi: false });
});

test("bodyToMarkdown: ví dụ POST → GET → PUT của SRS §6.2 dựng một dấu \\, chữ @{1}, tag 1, chữ @{ai}, tag AI", () => {
  const body = "\\\\ \\@{1} @{1} \\@{ai} @{ai}";
  expect(bodyToMarkdown(body, [M(1, "Bình")])).toBe("\\ @{1} **@Bình** @{ai} **@AI**");
});

test("bodyToMarkdown: chữ trùng token không chiếm slot; slot không có mục `mentions` giữ là chữ; tên có ký tự markdown không phá khung", () => {
  expect(bodyToMarkdown("@{1} @{2}", [M(1, "A*b_c`d")])).toBe("**@Abcd** @{2}");
  expect(bodyToMarkdown("\\\\@{1}", [M(1, "An")])).toBe("\\**@An**");
  expect(bodyToMarkdown("a \\ b", [])).toBe("a \\ b"); // `\` lẻ (không bao giờ do máy chủ ghi) vẫn là chữ
  expect(bodyToMarkdown("@{1}", [M(1, "An", { suffix: "A" })])).toBe("**@An (A)**");
});

test("fromBody ∘ serialize là phép nghịch với chữ tuỳ ý, kể cả `\\`, token gõ tay và tag liền chữ", () => {
  for (const t of ["", "x", "\\", "\\\\", "@{1}", "\\@{1}@{ai}", "a @{2} b \\@{ai}", "@{ai"]) {
    const at = t.length + 1;
    const text = `${t} @An ${t}@AI`;
    const d: Draft = { text, tags: [{ kind: "member", memberId: "mA", start: at, end: at + 3, label: "@An" }, { kind: "ai", start: text.length - 3, end: text.length, label: "@AI" }] };
    expect(decodeDraft(encodeDraft(d))).toEqual(d);
    expect(plainText(d)).toBe(text);
    const s = serialize(d);
    expect(bodyToMarkdown(s.body, s.read)).toBe(`${t} **@An** ${t}**@AI**`); // chữ gõ tay nguyên vẹn, tag đúng hai chỗ
  }
});

test("nháp: lưu cả tag lẫn chữ gõ tay; bản nháp cũ (chữ thô) mở lại thành chữ thường; chữ trông như JSON không bị hiểu nhầm", () => {
  const d: Draft = { text: "gửi @An nhé @{1}", tags: [{ kind: "member", memberId: "mA", start: 4, end: 7, label: "@An" }] };
  const raw = encodeDraft(d);
  expect(JSON.parse(raw)).toMatchObject({ v: 1, body: "gửi @{1} nhé \\@{1}", mentions: [{ slot: 1, member_id: "mA", name: "An" }] });
  expect(decodeDraft(raw)).toEqual(d);
  expect(decodeDraft("bài cũ @{1}")).toEqual({ text: "bài cũ @{1}", tags: [] });
  const tricky = '{"v":1,"body":"x","mentions":[]}';
  expect(decodeDraft(encodeDraft({ text: tricky, tags: [] }))).toEqual({ text: tricky, tags: [] });
  expect(encodeDraft(emptyDraft)).toBe("");
  expect(decodeDraft("")).toEqual(emptyDraft);
  expect(isEmptyDraft({ text: "  \n", tags: [] })).toBe(true);
  expect(decodeDraft('{"v":1,"body":5}')).toEqual({ text: '{"v":1,"body":5}', tags: [] }); // hỏng cấu trúc: coi là chữ
});

test("fromBody dựng lại bài của chính mình: có member_id thì là tag, thiếu member_id thì là chữ thường", () => {
  const d = fromBody("@{1} giúp mình @{2}", [M(1, "An", { suffix: "B" }), { slot: 2, full_name: "Chi", suffix: null }]);
  expect(d.text).toBe("@An (B) giúp mình @Chi");
  expect(d.tags).toEqual([{ kind: "member", memberId: "m1", start: 0, end: 7, label: "@An (B)" }]);
});

// ---------- sửa trong ô nhập (SRS §7.3) ----------
const withTag = (): Draft => ({ text: "gửi @An nhé", tags: [{ kind: "member", memberId: "mA", start: 4, end: 7, label: "@An" }] });

test("editDraft: gõ trước, sau tag giữ tag và dịch vị trí; gõ vào giữa tag trả tag về chữ thường", () => {
  expect(editDraft(withTag(), "ơi gửi @An nhé", 3).tags[0]).toMatchObject({ start: 7, end: 10 });
  expect(editDraft(withTag(), "gửi @An, nhé", 8).tags[0]).toMatchObject({ start: 4, end: 7 });
  expect(editDraft(withTag(), "gửi @A.n nhé", 7)).toEqual({ text: "gửi @A.n nhé", tags: [] });
});

test("editDraft: xoá lùi ở cuối tag xoá cả tag; chọn đè một phần tag thì tag thành chữ thường", () => {
  expect(editDraft(withTag(), "gửi @A nhé", 6)).toEqual({ text: "gửi  nhé", tags: [] });
  expect(editDraft(withTag(), "gửi n nhé", 5)).toEqual({ text: "gửi n nhé", tags: [] }); // chọn cả tag rồi gõ đè
  expect(editDraft(withTag(), "gửi  nhé", 4)).toEqual({ text: "gửi  nhé", tags: [] }); // xoá trọn tag
});

test("editDraft: có vị trí con trỏ thì chèn `@` ngay trước tag không bị tính là chèn vào giữa tag", () => {
  const d: Draft = { text: "@An", tags: [{ kind: "member", memberId: "mA", start: 0, end: 3, label: "@An" }] };
  expect(editDraft(d, "@@An", 1)).toEqual({ text: "@@An", tags: [{ kind: "member", memberId: "mA", start: 1, end: 4, label: "@An" }] });
});

test("editDraft: thay toàn bộ chữ (dán đè) bỏ hết tag; không đổi gì thì giữ nguyên", () => {
  expect(editDraft(withTag(), "xin chào")).toEqual({ text: "xin chào", tags: [] });
  expect(editDraft(withTag(), withTag().text, 5)).toEqual(withTag());
});

// ---------- gợi ý (SRS §7.3, US-TH-04 AC1, AC13) ----------
test("activeQuery: `@` đầu từ mở gợi ý, `@` giữa từ (email) hoặc trong tag thì không", () => {
  expect(activeQuery("hỏi @", 5, [])).toEqual({ from: 4, to: 5, q: "" });
  expect(activeQuery("hỏi @ng", 7, [])).toEqual({ from: 4, to: 7, q: "ng" });
  expect(activeQuery("@An", 3, [])).toEqual({ from: 0, to: 3, q: "An" });
  expect(activeQuery("a@b.com", 7, [])).toBeNull();
  expect(activeQuery("hỏi @ng", 4, [])).toBeNull(); // con trỏ trước `@`
  expect(activeQuery("hỏi @\nng", 8, [])).toBeNull();
  expect(activeQuery("x @Nguyễn Văn", 13, [])).toEqual({ from: 2, to: 13, q: "Nguyễn Văn" });
  expect(activeQuery("x @a b c d e", 12, [])).toBeNull(); // quá dài: không phải tên
  const d = withTag();
  expect(activeQuery(d.text, 6, d.tags)).toBeNull();
});

test("insertTag: thay `@truy vấn` bằng tag + một dấu cách (nếu chưa có), dịch các tag phía sau", () => {
  const d: Draft = { text: "@a và @An", tags: [{ kind: "member", memberId: "mA", start: 6, end: 9, label: "@An" }] };
  const r = insertTag(d, 0, 2, { kind: "member", memberId: "mB", label: "@Bình" });
  expect(r.draft.text).toBe("@Bình và @An"); // đã có dấu cách sau truy vấn thì không thêm
  expect(r.draft.tags.map((t) => [t.start, t.end])).toEqual([[0, 5], [9, 12]]);
  expect(r.caret).toBe(6);
  const ai = insertTag({ text: "hỏi @", tags: [] }, 4, 5, { kind: "ai", label: "@AI" });
  expect(ai.draft).toEqual({ text: "hỏi @AI ", tags: [{ kind: "ai", start: 4, end: 7, label: "@AI" }] });
});

test("canAddMember: tối đa 5 người khác nhau, người đã tag không tính thêm", () => {
  let d: Draft = { text: "", tags: [] };
  for (const id of ["a", "b", "c", "d", "e"]) d = tagOf({ text: d.text + " ", tags: d.tags }, id, id);
  expect(canAddMember(d, "f")).toBe(false);
  expect(canAddMember(d, "c")).toBe(true);
  expect(canAddMember({ text: "", tags: [] }, "a")).toBe(true);
});

// ---------- nhánh (SRS §6.3–6.4, §7.2, S15) ----------
const P = (id: string, over: Record<string, unknown> = {}) => ({ id, kind: "HUMAN" as const, author: { full_name: id, role: "STUDENT", is_me: false }, body: id, verification_state: null, citations: [], version: 1, created_at: "2026-12-15T01:00:00Z", ...over });
const G = (id: string, over: Record<string, unknown> = {}) => ({ id, gone: "DELETED" as const, ...over });
const page = (posts: unknown[], over: Record<string, unknown> = {}) => ({ thread: {}, posts, next_cursor: null, ...over }) as never;

test("mergeTop: ghép trang theo ID, giữ chỗ của lần đầu và nội dung mới nhất; nhánh `focus` thay đúng nhánh trùng, không nhân bản", () => {
  const p1 = page([P("a", { replies: [P("a1")], reply_total: 1 }), P("b")], { next_cursor: "c1", focus: { root_id: "b", branch: P("b", { replies: [P("b1"), P("b2"), P("b3"), P("b4")], reply_total: 9, replies_cursor: "r4" }) } });
  const p2 = page([P("b"), P("c")]); // đầu nhánh b cũng nằm ở trang 2
  const out = mergeTop([p1, p2]);
  expect(out.map((x) => x.id)).toEqual(["a", "b", "c"]);
  expect(out[1].replies?.map((x) => x.id)).toEqual(["b1", "b2", "b3", "b4"]);
  expect(out[1].replies_cursor).toBe("r4");
});

test("mergeTop: nhánh `focus` chưa có trong các trang đã tải thì đứng đầu; `focus` rỗng hoặc null không đổi gì", () => {
  const p1 = page([P("a")], { focus: { root_id: "z", branch: P("z", { replies: [P("z1")] }) } });
  expect(mergeTop([p1]).map((x) => x.id)).toEqual(["z", "a"]);
  expect(mergeTop([page([P("a")], { focus: null })]).map((x) => x.id)).toEqual(["a"]);
  expect(mergeTop([page([P("a")], { focus: { root_id: "q", branch: null } })]).map((x) => x.id)).toEqual(["a"]);
});

test("branchItems: ba trả lời đầu rồi các trang đã tải thêm, loại trùng theo ID, không nhảy qua phần chưa tải", () => {
  const b = P("r", { replies: [P("1"), P("2"), P("3")], reply_total: 8, replies_cursor: "c3" });
  expect(branchItems(b, []).map((x) => x.id)).toEqual(["1", "2", "3"]);
  expect(branchItems(b, [P("3"), P("4"), P("5")] as never).map((x) => x.id)).toEqual(["1", "2", "3", "4", "5"]);
  expect(branchItems(G("g"), []).length).toBe(0);
});

test("branchPendingLeft: số câu AI chờ duyệt còn nằm ngoài phần đã mở (chỉ Staff có pending_rest)", () => {
  const ai = (id: string, st: string) => P(id, { kind: "AI", verification_state: st });
  const b = P("r", { pending_rest: 2 });
  expect(branchPendingLeft(b, [])).toBe(2);
  expect(branchPendingLeft(b, [ai("x", "PENDING") as never, ai("y", "VERIFIED") as never])).toBe(1);
  expect(branchPendingLeft(b, [ai("x", "PENDING") as never, ai("y", "PENDING") as never, ai("z", "PENDING") as never])).toBe(0);
  expect(branchPendingLeft(P("r"), [])).toBe(0);
});

test("replyLine: «Trả lời {tên}» chỉ khi trả lời bài TRONG nhánh; «Trả lời Trợ lý AI» cho câu AI; bài đích mất thì không có dòng", () => {
  expect(replyLine(P("c", { root_id: "r", reply_to: { id: "r", kind: "HUMAN", full_name: "An", suffix: null, gone: false } }) as never)).toBeNull();
  expect(replyLine(P("c", { root_id: "r", reply_to: { id: "x", kind: "HUMAN", full_name: "Bình", suffix: "B", gone: false } }) as never)).toBe("Trả lời Bình (B)");
  expect(replyLine(P("c", { root_id: "r", reply_to: { id: "x", kind: "AI", full_name: null, suffix: null, gone: false } }) as never)).toBe("Trả lời Trợ lý AI");
  expect(replyLine(P("c", { root_id: "r", reply_to: { id: "x", gone: true } }) as never)).toBeNull();
  expect(replyLine(P("c", { kind: "AI", root_id: "r", reply_to: { id: "r", kind: "HUMAN", full_name: "An", suffix: null } }) as never)).toBe("Trả lời An"); // câu AI nêu người gọi dù ngay dưới đầu nhánh
  expect(replyLine(P("c") as never)).toBeNull();
});

// ---------- trạng thái AI trong nhánh (SRS §5.5, §6.4, §7.4–7.5) ----------
test("askStatus: ba câu theo `notice`, «đang trả lời», nút Thử lại chỉ khi máy chủ cho; ANSWERED và null không có dòng", () => {
  expect(askStatus({ state: "PENDING", notice: null, can_retry: false })).toEqual({ text: "Trợ lý AI đang trả lời", retry: false });
  expect(askStatus({ state: "SKIPPED", notice: "OUT_OF_TURNS", can_retry: false })).toEqual({ text: "Hết lượt AI hôm nay", retry: false });
  expect(askStatus({ state: "SKIPPED", notice: "NOT_FOUND", can_retry: false })).toEqual({ text: "Không có trong tài liệu", retry: false });
  expect(askStatus({ state: "SKIPPED", notice: "UNAVAILABLE", can_retry: true })).toEqual({ text: "Trợ lý AI chưa trả lời được", retry: true });
  expect(askStatus({ state: "SKIPPED", notice: "UNAVAILABLE", can_retry: false })).toEqual({ text: "Trợ lý AI chưa trả lời được", retry: false });
  expect(askStatus({ state: "ANSWERED", notice: null, can_retry: false })).toBeNull();
  expect(askStatus(null)).toBeNull();
  expect(askStatus(undefined)).toBeNull();
});

test("pollPending: tải lại khi bài của mình đang PENDING dưới 2 phút; quá hạn, của người khác, hay đã xong thì dừng", () => {
  const now = Date.parse("2026-12-15T01:01:00Z");
  const mine = (over: Record<string, unknown>) => P("m", { author: { full_name: "T", role: "STUDENT", is_me: true }, ask: { state: "PENDING", notice: null, can_retry: false }, ...over });
  expect(pollPending([page([P("a", { replies: [mine({})] })])], now)).toBe(true);
  expect(pollPending([page([mine({})])], now)).toBe(true);
  expect(pollPending([page([mine({ created_at: "2026-12-15T00:58:00Z" })])], now)).toBe(false);
  expect(pollPending([page([mine({ ask: { state: "ANSWERED", notice: null, can_retry: false } })])], now)).toBe(false);
  expect(pollPending([page([P("o", { ask: { state: "PENDING", notice: null, can_retry: false } })])], now)).toBe(false);
  expect(pollPending([page([G("g")])], now)).toBe(false);
  expect(pollPending([page([mine({})], { focus: { root_id: "r", branch: P("r", { replies: [mine({})] }) } })], now)).toBe(true);
});

// ---------- lớp đã lưu trữ (N6): máy chủ chặn mọi thao tác ghi, giao diện không mời bấm ----------
test("askStatus: lớp đã lưu trữ thì không có nút Thử lại dù máy chủ cho; dòng chữ giữ nguyên", () => {
  const ask = { state: "SKIPPED", notice: "UNAVAILABLE", can_retry: true } as const;
  expect(askStatus(ask, true)).toEqual({ text: "Trợ lý AI chưa trả lời được", retry: false });
  expect(askStatus(ask, false)).toEqual({ text: "Trợ lý AI chưa trả lời được", retry: true });
});

test("canReplyTo: không có nút Trả lời ở bài ẩn, lúc thi, hay khi lớp đã lưu trữ", () => {
  expect(canReplyTo(false, { examLocked: false, archived: false })).toBe(true);
  expect(canReplyTo(true, { examLocked: false, archived: false })).toBe(false);
  expect(canReplyTo(false, { examLocked: true, archived: false })).toBe(false);
  expect(canReplyTo(false, { examLocked: false, archived: true })).toBe(false);
});

// ---------- ô trả lời khi bài đích mất (C2, US-TH-01 AC8, SRS E1) ----------
test("ô trả lời: bài đích mất khi ô còn mở thì đánh dấu mất; ô đã đóng hoặc đã chuyển bài thì bỏ qua; bài trở lại thì gỡ dấu", () => {
  const to = { id: "p1", who: "An", rootId: "r" };
  const open = { to, lost: false };
  expect(replyLost(open, "p1")).toEqual({ to, lost: true });
  expect(replyLost(null, "p1")).toBeNull(); // đã Huỷ / đăng xong rồi mới gỡ ô
  expect(replyLost(open, "p2")).toBe(open); // đã mở ô ở bài khác
  expect(replyFound({ to, lost: true }, "p1")).toEqual({ to, lost: false });
  expect(replyFound(open, "p1")).toBe(open);
  expect(replyFound(null, "p1")).toBeNull();
});

// ---------- tải lại sau Thử lại (N5, SRS §7.5) ----------
test("pollPending: Thử lại đo 2 phút từ lúc bấm, không từ lúc đăng bài; quá hạn thì dừng", () => {
  const posted = Date.parse("2026-12-15T00:00:00Z"); // bài đăng từ lâu
  const click = Date.parse("2026-12-15T01:00:00Z");
  const mine = P("rt", { created_at: "2026-12-15T00:00:00Z", author: { full_name: "T", role: "STUDENT", is_me: true }, ask: { state: "PENDING", notice: null, can_retry: false } });
  expect(pollPending([page([mine])], click)).toBe(false); // chưa bấm: bài quá cũ
  markAsk("u1", "rt", click);
  expect(pollPending([page([mine])], click + 90_000)).toBe(true);
  expect(pollPending([page([mine])], click + 120_000)).toBe(false);
  expect(posted).toBeLessThan(click);
});

test("pollPending: mốc Thử lại không sang người dùng khác và không kéo dài cho bài khác", () => {
  const t = Date.parse("2026-12-15T01:00:00Z");
  const mine = (id: string) => P(id, { created_at: "2026-12-15T00:00:00Z", author: { full_name: "T", role: "STUDENT", is_me: true }, ask: { state: "PENDING", notice: null, can_retry: false } });
  markAsk("u1", "a", t);
  expect(pollPending([page([mine("b")])], t + 1_000)).toBe(false);
  markAsk("u2", "c", t); // phiên khác: mốc của u1 bị bỏ
  expect(pollPending([page([mine("a")])], t + 1_000)).toBe(false);
  expect(pollPending([page([mine("c")])], t + 1_000)).toBe(true);
});

// ---------- nhãn, lỗi, vai ----------
test("rowBadge: có câu hay nhất thay nhãn AI; «Đang chờ giảng viên» theo awaiting_staff, rơi về luật cũ khi máy chủ chưa gửi cờ", () => {
  const row = (over: Record<string, unknown>) => ({ answer_state: "PENDING", ai_state: undefined, ...over }) as never;
  expect(rowBadge(row({ has_best_answer: true, answer_state: "PENDING" }), false)).toEqual({ tone: "green", text: "Đã có câu trả lời" });
  expect(rowBadge(row({ answer_state: "PENDING" }), false)).toEqual({ tone: "amber", text: "Chờ giảng viên xác nhận" });
  expect(rowBadge(row({ answer_state: "PENDING" }), true)).toEqual({ tone: "amber", text: "Chờ xác nhận" });
  expect(rowBadge(row({ answer_state: "VERIFIED" }), false)).toEqual({ tone: "green", text: "Đã được giảng viên xác nhận" });
  expect(rowBadge(row({ answer_state: null, awaiting_staff: true }), false)).toEqual({ tone: "amber", text: "Đang chờ giảng viên" });
  expect(rowBadge(row({ answer_state: null, awaiting_staff: false, ai_state: "SKIPPED" }), false)).toBeNull(); // OUT_OF_SCOPE: không hiện chờ giảng viên
  expect(rowBadge(row({ answer_state: null, ai_state: "SKIPPED" }), false)).toEqual({ tone: "amber", text: "Đang chờ giảng viên" }); // luật cũ
  expect(rowBadge(row({ answer_state: null }), false)).toBeNull();
});

test("threadErrorText: câu riêng của Sprint 12 theo mã; khoá sửa câu hỏi khác khoá sửa bài; mã lạ dùng câu chung", () => {
  expect(threadErrorText({ code: "REPLY_TARGET_GONE", userMessage: "x" })).toBe("Bình luận này không còn nữa.");
  expect(threadErrorText({ code: "MENTION_INVALID", userMessage: "x" })).toBe("Không tag được người này.");
  expect(threadErrorText({ code: "EDIT_LOCKED_BEST", userMessage: "x" }, "post")).toBe("Câu trả lời đang được chọn nên không sửa được.");
  expect(threadErrorText({ code: "EDIT_LOCKED_BEST", userMessage: "x" }, "thread")).toBe("Câu hỏi đã có câu trả lời được chọn nên không sửa được.");
  expect(threadErrorText({ code: "EXAM_IN_PROGRESS", userMessage: "x" })).toBe("Đăng bài tạm khóa trong lúc bạn làm bài thi.");
  expect(threadErrorText({ code: "POST_CHECK_UNAVAILABLE", userMessage: "Chưa đăng được, thử lại sau." })).toBe("Chưa đăng được, thử lại sau.");
  expect(threadErrorText({ code: "NOT_FOUND", userMessage: "chung" }, "thread")).toBe("Câu hỏi này không còn nữa.");
  expect(threadErrorText({ code: "NOT_FOUND", userMessage: "chung" })).toBe("chung");
  expect(threadErrorText({ code: "BAD", userMessage: "chung" })).toBe("chung");
});

test("roleLabel: chỉ Staff có nhãn vai", () => {
  expect(roleLabel("TEACHER")).toBe("Giảng viên");
  expect(roleLabel("TA")).toBe("Trợ giảng");
  expect(roleLabel("STUDENT")).toBe("");
  expect(roleLabel(undefined)).toBe("");
});
