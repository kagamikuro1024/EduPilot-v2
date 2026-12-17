// Phần THUẦN của Threads (không React, không mạng): cách lưu / đọc tag trong nội dung (SRS FEAT-thread-discussion §5.7), mô hình ô nhập có tag (§7.3),
// ghép nhánh (§6.3) và các câu chữ phụ thuộc trạng thái. Có test không cần trình duyệt: `e2e/threads-text.spec.ts`.
import type { Ask, Branch, ThreadPage, ThreadPost, ThreadRow } from "./threadsApi";

export type ReadMention = { slot: number; full_name?: string | null; suffix?: string | null; role?: string; is_me?: boolean; member_id?: string };
export type MentionRef = { slot: number; member_id: string };

// ---------- câu chữ ----------
/** Khoá đăng bài khi đang làm bài thi (SRS FEAT-private-chat-pii: «Đăng bài tạm khóa…», không phải chữ của chat). */
export const THREAD_LOCK_TEXT = "Đăng bài tạm khóa trong lúc bạn làm bài thi.";

const ANSWER_LABEL: Record<string, { tone: "amber" | "green" | "neutral"; text: string }> = {
  PENDING: { tone: "amber", text: "Chờ xác nhận" },
  VERIFIED: { tone: "green", text: "Đã được giảng viên xác nhận" },
  CORRECTED: { tone: "green", text: "Đã sửa bởi giảng viên" },
  REJECTED: { tone: "neutral", text: "Đã loại" },
};
const STUDENT_PENDING = { tone: "amber", text: "Chờ giảng viên xác nhận" } as const;
export const answerLabel = (state: string, staff: boolean) => (state === "PENDING" && !staff ? STUDENT_PENDING : ANSWER_LABEL[state]);

export const roleLabel = (role: string | undefined | null) => (role === "TEACHER" ? "Giảng viên" : role === "TA" ? "Trợ giảng" : "");
const withSuffix = (name: string | null | undefined, suffix: string | null | undefined) => `${name ?? ""}${suffix ? ` (${suffix})` : ""}`;
/** «Họ Tên (A)»: hậu tố chỉ có khi lớp có hai người trùng tên. */
export const personName = (a: { full_name?: string | null; suffix?: string | null }) => withSuffix(a.full_name, a.suffix);

/** Nhãn ở hàng danh sách: câu trả lời hay nhất thay nhãn AI (US-TH-03 AC4); «Đang chờ giảng viên» theo cờ của máy chủ, chưa có cờ thì theo luật cũ. */
export function rowBadge(t: ThreadRow, staff: boolean): { tone: "amber" | "green" | "neutral"; text: string } | null {
  if (t.has_best_answer) return { tone: "green", text: "Đã có câu trả lời" };
  if (t.answer_state) return answerLabel(t.answer_state, staff);
  return (t.awaiting_staff ?? t.ai_state === "SKIPPED") ? { tone: "amber", text: "Đang chờ giảng viên" } : null;
}

/** Dòng trạng thái của một bài đã gọi `@AI` (SRS §5.5, §7.4); `ANSWERED` không có dòng. `Thử lại` chỉ khi máy chủ cho (công tắc bật, đủ điều kiện) và lớp chưa lưu trữ. */
export function askStatus(ask: Ask | null | undefined, archived = false): { text: string; retry: boolean } | null {
  if (!ask || ask.state === "ANSWERED") return null;
  if (ask.state === "PENDING") return { text: "Trợ lý AI đang trả lời", retry: false };
  const text = ask.notice === "OUT_OF_TURNS" ? "Hết lượt AI hôm nay" : ask.notice === "NOT_FOUND" ? "Không có trong tài liệu" : "Trợ lý AI chưa trả lời được";
  return { text, retry: ask.can_retry === true && !archived };
}

/** Câu lỗi riêng của Sprint 12 theo mã (SRS §6.7); mã khác dùng câu chung của `ApiError`. */
export function threadErrorText(e: { code: string; userMessage: string }, target: "thread" | "post" = "post"): string {
  switch (e.code) {
    case "NOT_FOUND": return target === "thread" ? "Câu hỏi này không còn nữa." : e.userMessage;
    case "REPLY_TARGET_GONE": return "Bình luận này không còn nữa.";
    case "MENTION_INVALID": return "Không tag được người này.";
    case "EDIT_LOCKED_BEST": return target === "thread" ? "Câu hỏi đã có câu trả lời được chọn nên không sửa được." : "Câu trả lời đang được chọn nên không sửa được.";
    case "EXAM_IN_PROGRESS": return THREAD_LOCK_TEXT;
    default: return e.userMessage;
  }
}

/**
 * «Trả lời {tên}» chỉ khi trả lời một bài TRONG nhánh (trả lời thẳng đầu nhánh thì không hiện); bài đích đã mất thì không có dòng (SRS §7.2).
 * Câu AI luôn nêu người đã gọi nó, kể cả ngay dưới đầu nhánh (US-TH-05 AC1).
 */
export function replyLine(p: ThreadPost): string | null {
  const to = p.reply_to;
  if (!to || to.gone || !p.root_id || (to.id === p.root_id && p.kind !== "AI")) return null;
  return `Trả lời ${to.kind === "AI" ? "Trợ lý AI" : personName(to)}`;
}

/** Nút `Trả lời` có mặt dưới bài: không ở bài đang ẩn, lúc thi, hay khi lớp đã lưu trữ (máy chủ trả `COURSE_ARCHIVED`). */
export const canReplyTo = (hidden: boolean, o: { examLocked: boolean; archived: boolean }) => !hidden && !o.examLocked && !o.archived;

/** Ô trả lời đang mở (SRS §7.2). `lost`: bài đích không còn trong trang (xoá, ẩn, loại) nên ô được vẽ riêng ở cuối, chữ giữ nguyên (US-TH-01 AC8, SRS E1). */
export type ReplyTarget = { id: string; who: string; rootId: string };
export type ReplyState = { to: ReplyTarget; lost: boolean } | null;
/** Ô dưới bài `id` vừa gỡ ra: chỉ đánh dấu mất khi ô còn mở ở bài đó (đã `Huỷ`, đăng xong hay mở bài khác thì bỏ qua). */
export const replyLost = (s: ReplyState, id: string): ReplyState => (s && s.to.id === id && !s.lost ? { ...s, lost: true } : s);
/** Bài đích hiện lại (tải lại sau khi bỏ ẩn): ô về dưới bài. */
export const replyFound = (s: ReplyState, id: string): ReplyState => (s && s.to.id === id && s.lost ? { ...s, lost: false } : s);

// ---------- nhánh ----------
/** Trang đã tải → danh sách bài cấp đầu: loại trùng theo ID (giữ chỗ của lần đầu, nội dung mới nhất); nhánh `focus` thay đúng nhánh trùng hoặc đứng đầu (S15). */
export function mergeTop(pages: ThreadPage[]): Branch[] {
  const order: string[] = [];
  const byId = new Map<string, Branch>();
  for (const p of pages) for (const b of p.posts) {
    if (!byId.has(b.id)) order.push(b.id);
    byId.set(b.id, b);
  }
  const focus = pages.map((p) => p.focus?.branch).find(Boolean);
  if (focus) {
    if (!byId.has(focus.id)) order.unshift(focus.id);
    byId.set(focus.id, focus);
  }
  return order.map((id) => byId.get(id) as Branch);
}

/** Trả lời đã đọc liên tục: các bài máy chủ gửi kèm rồi các trang đã tải thêm, không trùng theo ID. */
export function branchItems(b: Branch, extras: readonly ThreadPost[]): ThreadPost[] {
  const base = b.replies ?? [];
  if (extras.length === 0) return base;
  const seen = new Set(base.map((x) => x.id));
  return [...base, ...extras.filter((x) => !seen.has(x.id))];
}

const isPendingAi = (p: ThreadPost) => p.kind === "AI" && p.verification_state === "PENDING" && !p.hidden && !p.rejected;
/** Số câu AI chờ duyệt còn nằm ngoài phần đã mở (chỉ Staff có `pending_rest`). */
export function branchPendingLeft(b: Branch, extras: readonly ThreadPost[]): number {
  const seen = new Set((b.replies ?? []).map((x) => x.id));
  return Math.max(0, (b.pending_rest ?? 0) - extras.filter((x) => !seen.has(x.id) && isPendingAi(x)).length);
}

const ASK_WINDOW = 120_000;
// Mốc `Thử lại` do trình duyệt ghi (hợp đồng chưa có thời điểm gọi AI gần nhất). Chỉ của một người dùng: đổi người thì bỏ; bài khác không dùng chung.
// ponytail: mốc nằm trong bộ nhớ trang, tải lại trang thì mất; cần `ask.asked_at` từ máy chủ nếu muốn bền hơn.
let askMarks = { owner: undefined as string | undefined, at: new Map<string, number>() };
/** Ghi lúc người `owner` bấm `Thử lại` ở bài `postId`; mốc cũ quá 2 phút bị bỏ để bảng không phình. */
export function markAsk(owner: string | undefined, postId: string, at: number) {
  if (askMarks.owner !== owner) askMarks = { owner, at: new Map() };
  for (const [id, t] of askMarks.at) if (at - t >= ASK_WINDOW) askMarks.at.delete(id);
  askMarks.at.set(postId, at);
}
/** Có bài của MÌNH đang chờ AI dưới 2 phút, đo từ lần `Thử lại` gần nhất (không có thì từ lúc đăng): trang tải lại mỗi 3 giây (SRS §7.5). */
export const isAskingMine = (p: ThreadPost | undefined, now: number) => Boolean(p && p.author?.is_me && p.ask?.state === "PENDING" && now - (askMarks.at.get(p.id) ?? Date.parse(p.created_at)) < ASK_WINDOW);
export function pollPending(pages: readonly ThreadPage[], now: number): boolean {
  const live = (p: ThreadPost | undefined) => isAskingMine(p, now);
  const branch = (b: Branch | null | undefined) => Boolean(b && (("gone" in b && b.gone ? false : live(b as ThreadPost)) || (b.replies ?? []).some(live)));
  return pages.some((pg) => pg.posts.some(branch) || branch(pg.focus?.branch));
}

// ---------- tag trong nội dung (§5.7) ----------
// Lưu: `\` ghi `\\`; dấu `@{n}` / `@{ai}` do người dùng gõ hoặc dán ghi `\@{n}`; chỉ dấu chưa thoát do bộ chọn tạo mới là tag.
const ESCAPABLE = /\\|@\{(?:\d+|ai)\}/g;
const READER = /\\(\\|@\{(?:\d+|ai)\})|@\{(\d+|ai)\}/g;
const escapeText = (s: string) => s.replace(ESCAPABLE, (m) => `\\${m}`);

type Seg = { t: "text"; v: string } | { t: "slot"; slot: number } | { t: "ai" };
function segments(body: string): Seg[] {
  const out: Seg[] = [];
  const text = (v: string) => {
    const last = out.at(-1);
    if (last?.t === "text") last.v += v;
    else if (v) out.push({ t: "text", v });
  };
  let at = 0;
  for (const m of body.matchAll(READER)) {
    text(body.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) text(m[1]);
    else if (m[2] === "ai") out.push({ t: "ai" });
    else out.push({ t: "slot", slot: Number(m[2]) });
  }
  text(body.slice(at));
  return out;
}

const mdName = (name: string) => name.replace(/[*_`]/g, "");
/** Nội dung đã thoát + tag → nguồn Markdown để hiển thị: tag đậm «@Họ Tên»; dấu gõ tay và slot không có người là chữ. */
export function bodyToMarkdown(body: string, mentions: readonly ReadMention[]): string {
  const by = new Map(mentions.map((m) => [m.slot, m]));
  return segments(body).map((s) => {
    if (s.t === "text") return s.v;
    if (s.t === "ai") return "**@AI**";
    const m = by.get(s.slot);
    return m ? `**@${mdName(personName(m) || "bạn học")}**` : `@{${s.slot}}`;
  }).join("");
}

// ---------- ô nhập có tag (§7.3) ----------
export type Tag = { kind: "member"; memberId: string; start: number; end: number; label: string } | { kind: "ai"; start: number; end: number; label: string };
/** `text` là chữ người dùng thấy («@Họ Tên»); `tags` là vùng do bộ chọn tạo, không chồng nhau, theo thứ tự. */
export type Draft = { text: string; tags: Tag[] };
export const emptyDraft: Draft = { text: "", tags: [] };
export const isEmptyDraft = (d: Draft) => !d.text.trim();
export const plainText = (d: Draft) => d.text;
export const MAX_MENTIONS = 5;

/** Đọc bài của chính mình để sửa: tag có `member_id` dựng lại thành tag, còn lại là chữ. */
export function fromBody(body: string, mentions: readonly ReadMention[]): Draft {
  const by = new Map(mentions.map((m) => [m.slot, m]));
  let text = "";
  const tags: Tag[] = [];
  for (const s of segments(body)) {
    if (s.t === "text") { text += s.v; continue; }
    const m = s.t === "slot" ? by.get(s.slot) : undefined;
    if (s.t === "slot" && !m) { text += `@{${s.slot}}`; continue; }
    const label = s.t === "ai" ? "@AI" : `@${personName(m as ReadMention) || "bạn học"}`;
    if (s.t === "ai") tags.push({ kind: "ai", start: text.length, end: text.length + label.length, label });
    else if (m?.member_id) tags.push({ kind: "member", memberId: m.member_id, start: text.length, end: text.length + label.length, label });
    text += label;
  }
  return { text, tags };
}

/** Gửi và kiểm: nội dung đã thoát, tag theo slot (mỗi người một số theo thứ tự xuất hiện), cờ `ask_ai`, và bản có tên để hiện ngay bài vừa đăng. */
export function serialize(d: Draft): { body: string; mentions: MentionRef[]; read: ReadMention[]; askAi: boolean } {
  const slots = new Map<string, number>();
  const mentions: MentionRef[] = [];
  const read: ReadMention[] = [];
  let body = "";
  let at = 0;
  for (const t of d.tags) {
    body += escapeText(d.text.slice(at, t.start));
    at = t.end;
    if (t.kind === "ai") { body += "@{ai}"; continue; }
    let slot = slots.get(t.memberId);
    if (slot === undefined) {
      slot = slots.size + 1;
      slots.set(t.memberId, slot);
      mentions.push({ slot, member_id: t.memberId });
      read.push({ slot, full_name: t.label.slice(1), suffix: null, member_id: t.memberId });
    }
    body += `@{${slot}}`;
  }
  body += escapeText(d.text.slice(at));
  return { body, mentions, read, askAi: d.tags.some((t) => t.kind === "ai") };
}

/** Nháp lưu cả chữ lẫn tag (kèm bảng tên và `member_id`); luôn bọc JSON nên chữ giống JSON không bị hiểu nhầm. Nháp cũ (chữ thô) mở lại thành chữ thường. */
export function encodeDraft(d: Draft): string {
  if (d.text === "") return "";
  const s = serialize(d);
  return JSON.stringify({ v: 1, body: s.body, mentions: s.read.map((m) => ({ slot: m.slot, member_id: m.member_id, name: m.full_name })) });
}
export function decodeDraft(raw: string): Draft {
  if (!raw) return emptyDraft;
  if (raw.startsWith("{")) {
    try {
      const j = JSON.parse(raw) as { v?: unknown; body?: unknown; mentions?: unknown };
      if (j.v === 1 && typeof j.body === "string" && Array.isArray(j.mentions)) {
        const ms: ReadMention[] = [];
        for (const m of j.mentions as { slot?: unknown; member_id?: unknown; name?: unknown }[]) {
          if (typeof m?.slot === "number" && typeof m.member_id === "string" && typeof m.name === "string") ms.push({ slot: m.slot, member_id: m.member_id, full_name: m.name, suffix: null });
        }
        return fromBody(j.body, ms);
      }
    } catch { /* không phải nháp có tag: chữ thường */ }
  }
  return { text: raw, tags: [] };
}

const prefixLen = (a: string, b: string, max: number) => { let i = 0; while (i < max && a[i] === b[i]) i++; return i; };
const suffixLen = (a: string, b: string, max: number) => { let i = 0; while (i < max && a[a.length - 1 - i] === b[b.length - 1 - i]) i++; return i; };

/**
 * Người dùng sửa chữ trong ô: tag nằm ngoài chỗ sửa giữ nguyên và dịch vị trí; sửa vào giữa tag thì tag thành chữ thường (kiểm như tên gõ tay);
 * xoá lùi ở cuối tag thì xoá cả tag. `caret` (vị trí con trỏ SAU khi sửa) giúp xác định đúng chỗ sửa khi chữ lặp, vd chèn `@` ngay trước một tag.
 */
export function editDraft(prev: Draft, next: string, caret?: number): Draft {
  const old = prev.text;
  if (next === old) return prev;
  let prefix: number;
  let suffix: number;
  if (caret !== undefined && caret >= 0 && caret <= next.length && next.length - caret <= old.length && old.endsWith(next.slice(caret))) {
    suffix = next.length - caret;
    prefix = prefixLen(old, next, Math.min(old.length, next.length) - suffix);
  } else {
    prefix = prefixLen(old, next, Math.min(old.length, next.length));
    suffix = suffixLen(old, next, Math.min(old.length, next.length) - prefix);
  }
  const delStart = prefix;
  const delEnd = old.length - suffix;
  const delta = next.length - suffix - prefix - (delEnd - delStart);
  const inserted = next.length - suffix > prefix;
  let cut: Tag | null = null;
  const kept: Tag[] = [];
  for (const t of prev.tags) {
    if (t.end <= delStart) kept.push(t);
    else if (t.start >= delEnd) kept.push({ ...t, start: t.start + delta, end: t.end + delta });
    else if (!inserted && delEnd === t.end && delStart > t.start) cut = t;
  }
  if (!cut) return { text: next, tags: kept };
  const back = delStart - cut.start; // phần đầu của tag còn lại trong chữ mới, bỏ nốt
  return { text: next.slice(0, cut.start) + next.slice(delStart), tags: kept.map((t) => (t.start >= cut.start ? { ...t, start: t.start - back, end: t.end - back } : t)) };
}

/** Gõ `@` ở đầu từ mở gợi ý; `@` giữa một từ (email) hoặc trong tag thì không. Chữ tìm tối đa 60 ký tự, 4 từ, một dòng. */
export function activeQuery(text: string, caret: number, tags: readonly Tag[]): { from: number; to: number; q: string } | null {
  for (let i = caret - 1; i >= 0 && caret - i <= 61; i--) {
    const c = text[i];
    if (c === "\n") return null;
    if (c !== "@") continue;
    if ((i > 0 && !/\s/.test(text[i - 1])) || tags.some((t) => i >= t.start && i < t.end)) return null;
    const q = text.slice(i + 1, caret);
    return q.length > 60 || q.split(" ").length > 4 ? null : { from: i, to: caret, q };
  }
  return null;
}

/** Thay `@truy vấn` bằng tag và một dấu cách (nếu chưa có); `caret` là vị trí sau dấu cách. */
export function insertTag(d: Draft, from: number, to: number, tag: { kind: "member"; memberId: string; label: string } | { kind: "ai"; label: string }): { draft: Draft; caret: number } {
  const space = /^\s/.test(d.text.slice(to)) ? "" : " ";
  const ins = tag.label + space;
  const delta = ins.length - (to - from);
  const made: Tag = { ...tag, start: from, end: from + tag.label.length };
  const tags = [...d.tags.filter((t) => t.end <= from), made, ...d.tags.filter((t) => t.start >= to).map((t) => ({ ...t, start: t.start + delta, end: t.end + delta }))];
  return { draft: { text: d.text.slice(0, from) + ins + d.text.slice(to), tags }, caret: from + tag.label.length + 1 };
}

/** Tối đa 5 người khác nhau mỗi bài; người đã tag không tính thêm (§5.6). */
export function canAddMember(d: Draft, memberId: string): boolean {
  const ids = new Set(d.tags.flatMap((t) => (t.kind === "member" ? [t.memberId] : [])));
  return ids.has(memberId) || ids.size < MAX_MENTIONS;
}
