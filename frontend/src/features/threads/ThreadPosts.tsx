"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { CitationList } from "@/shared/domain";
import { formatWhen } from "@/shared/lib/datetime";
import { useSession } from "@/shared/session/session";
import { Button, Field, InlineNotice, OverflowMenu, StatusText, Textarea } from "@/shared/ui";
import { SKIP_LABEL, answerLabel, confidenceLabel, isGone, threadKey, type Branch, type ThreadPost } from "./threadsApi";
import { askStatus, replyLine, roleLabel, personName, serialize, isEmptyDraft, plainText, threadErrorText, THREAD_LOCK_TEXT } from "./threadsText";
import { EditForm, HiddenNotice, PostMenu } from "./ThreadModeration";
import { MentionTextarea } from "./MentionTextarea";
import { ThreadBody } from "./ThreadBody";
import { useBranchReplies } from "./useBranchReplies";
import { useMentionDraft } from "./useMentionDraft";
import { useSlow } from "./useSlow";
import { usePostGate } from "./usePostGate";
import { describeReasons } from "./threadsApi";
import r from "./RealThreads.module.css";

/** Những gì mọi bài trong trang chi tiết cần biết. */
export type DetailCtx = {
  courseId: string;
  threadId: string;
  staff: boolean;
  canChat: boolean;
  /** đang có lượt thi: mọi ô khoá, ẩn nút `Trả lời`, `Sửa` (SRS §7.4) */
  examLocked: boolean;
  bestId: string | null;
  threadVersion: number;
  /** bài đang mở ô trả lời; chỉ một ô tại một thời điểm, nháp của ô trước còn (US-TH-01 AC14) */
  replyTo: string | null;
  setReplyTo: (id: string | null) => void;
  /** bài được tô vạch mực (mở từ chuông hoặc `Xem trong thảo luận`) */
  focusId?: string;
  /** nhánh vừa nhận bài mới: đọc nốt tới hết để bài mới hiện ngay */
  revealed: ReadonlySet<string>;
  afterReply: (rootId: string) => void;
  afterTop: () => void;
  /** tải lại câu hỏi (bài đích vừa mất) */
  refresh: () => void;
  goto: (postId: string) => void;
};
const Ctx = createContext<DetailCtx | null>(null);
export const DetailProvider = Ctx.Provider;
const useCtx = () => useContext(Ctx) as DetailCtx;

export const citationItems = (p: ThreadPost) => p.citations.map((c) => ({
  id: String(c.n), title: c.title, page: c.page_no ?? undefined,
  excerpt: <>{c.snippet}{!c.knowledge && <>{" "}<Link href={`/library/${c.document_id}`}>Xem tài liệu</Link></>}{c.knowledge && c.thread_id && <>{" "}<Link href={`/threads/${c.thread_id}`}>Xem hỏi đáp</Link></>}</>,
}));

const verified = (p: ThreadPost) => p.kind === "AI" && !p.rejected && (p.verification_state === "VERIFIED" || p.verification_state === "CORRECTED");

/** Một bài cấp đầu và nhánh của nó: dòng giữ chỗ khi bài đã xoá / ẩn mà nhánh còn trả lời, ba trả lời đầu, `Xem thêm n trả lời` (SRS §7.1–7.2). */
export function BranchItem({ b }: { b: Branch }) {
  const c = useCtx();
  const [open, setOpen] = useState(false);
  const rep = useBranchReplies(c.courseId, c.threadId, b, open, c.revealed.has(b.id));
  const head = isGone(b) ? [] : [b];
  const answered = new Set([...head, ...rep.items].flatMap((x) => (verified(x) && x.reply_to?.id ? [x.reply_to.id] : [])));
  return (
    <li data-part="branch">
      {isGone(b) ? (
        <p className={r.gone} id={`post-${b.id}`} data-part="gone">{b.gone === "DELETED" ? "Bình luận đã xoá" : "Bình luận đã ẩn"}</p>
      ) : (
        <PostItem p={b} root={b} answered={answered.has(b.id)} />
      )}
      {rep.items.length > 0 && (
        <ul className={r.branch}>
          {rep.items.map((x) => <li key={x.id}><PostItem p={x} root={b} answered={answered.has(x.id)} /></li>)}
        </ul>
      )}
      {rep.failed && open && <div className={r.branchMore}><InlineNotice tone="danger" compact action={<Button size="sm" onClick={rep.loadMore}>Thử lại</Button>}>Chưa tải được</InlineNotice></div>}
      {rep.more && !(rep.failed && open) && (
        <div className={r.branchMore}>
          <Button variant="text" size="sm" loading={open && rep.loading} onClick={() => (open ? rep.loadMore() : setOpen(true))}>
            {`Xem thêm ${rep.left} trả lời${c.staff && rep.pendingLeft > 0 ? ` · ${rep.pendingLeft} chờ xác nhận` : ""}`}
          </Button>
        </div>
      )}
    </li>
  );
}

function PostItem({ p, root, answered }: { p: ThreadPost; root: Branch; answered: boolean }) {
  return p.kind === "AI" ? <AiPost p={p} root={root} /> : <HumanPost p={p} root={root} answered={answered} />;
}

/** `Trả lời` dưới bài và ô trả lời mở tại chỗ. Không có ở bài đang ẩn, lúc thi hay khi bài đã loại. */
function ReplyAction({ p, root }: { p: ThreadPost; root: Branch }) {
  const c = useCtx();
  if (c.examLocked || p.hidden) return null;
  const mine = c.replyTo === p.id;
  return (
    <>
      <div className={r.actions}>
        <Button variant="text" size="sm" aria-expanded={mine} onClick={() => c.setReplyTo(mine ? null : p.id)}>Trả lời</Button>
      </div>
      {mine && <ReplyBox p={p} root={root} />}
    </>
  );
}

function ReplyLine({ p }: { p: ThreadPost }) {
  const c = useCtx();
  const line = replyLine(p);
  if (!line) return null;
  const to = p.reply_to?.id;
  return <button type="button" className={r.replyLink} data-part="reply-to" onClick={() => to && c.goto(to)}>{line}</button>;
}

function HumanPost({ p, root, answered }: { p: ThreadPost; root: Branch; answered: boolean }) {
  const c = useCtx();
  const { role } = useSession();
  const [editing, setEditing] = useState(false);
  const target = { kind: "post" as const, id: p.id, version: p.version };
  const isBest = p.is_best ?? p.id === c.bestId;
  const mine = p.author?.is_me ?? false;
  const roleText = roleLabel(p.author?.role);
  return (
    <div className={r.post} id={`post-${p.id}`} tabIndex={-1} data-part={p.root_id ? "reply" : "comment"} data-focused={c.focusId === p.id || undefined}>
      <div className={r.headRow}>
        <div className={r.headMeta}>
          <span className={r.who}>{p.author ? personName(p.author) : ""}</span>
          {roleText && <span>{roleText}</span>}
          <span>{formatWhen(p.created_at)}</span>
          {p.edited && <span>đã sửa</span>}
          {isBest && <StatusText tone="green">Câu trả lời hay nhất</StatusText>}
        </div>
        <PostMenu
          courseId={c.courseId}
          target={target}
          mine={mine}
          staff={c.staff}
          hidden={p.hidden}
          canEdit={!c.examLocked && !isBest && !answered}
          best={{ threadId: c.threadId, threadVersion: c.threadVersion, isBest, pendingAi: false }}
          onEdit={() => setEditing(true)}
        />
      </div>
      <ReplyLine p={p} />
      {p.hidden && <HiddenNotice hidden={p.hidden} staff={c.staff} />}
      {editing ? (
        <EditForm courseId={c.courseId} threadId={c.threadId} target={target} body={p.body} mentions={p.mentions} canChat={role === "student"} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
      ) : (
        <ThreadBody body={p.body} mentions={p.mentions} />
      )}
      <AskLine p={p} />
      <ReplyAction p={p} root={root} />
    </div>
  );
}

/** Dòng trạng thái của bài đã gọi `@AI`: «Trợ lý AI đang trả lời» (không vòng xoay), ba câu khi không trả lời được, `Thử lại` khi máy chủ cho (SRS §7.4). */
function AskLine({ p }: { p: ThreadPost }) {
  const c = useCtx();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const s = askStatus(p.ask);
  if (!s) return null;
  async function retry() {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post(`/courses/${c.courseId}/posts/${p.id}/ask-ai/retry`);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" }));
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: threadKey(c.courseId, c.threadId) });
    }
  }
  return (
    <>
      <div className={r.actions}>
        <p className={r.collapsed} role="status" data-part="ask-status">{s.text}</p>
        {s.retry && <Button size="sm" loading={busy} onClick={() => void retry()}>Thử lại</Button>}
        {c.staff && p.ask?.skip_reason && <span className={r.collapsed}>{SKIP_LABEL[p.ask.skip_reason] ?? p.ask.skip_reason}</span>}
      </div>
      {error && <InlineNotice tone="danger" compact>{error.code === "DAILY_LIMIT_REACHED" ? "Hết lượt AI hôm nay" : threadErrorText(error)}</InlineNotice>}
    </>
  );
}

/** Câu AI ở đầu câu hỏi hoặc trong nhánh. Staff duyệt từng câu: Xác nhận / Chỉnh sửa / Loại; `Xác nhận và chọn` ở menu của bài (SRS §6.5). */
function AiPost({ p, root }: { p: ThreadPost; root: Branch }) {
  const c = useCtx();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.body);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const state = p.verification_state ?? "PENDING";
  const label = answerLabel(state, c.staff);
  const ok = state === "VERIFIED" || state === "CORRECTED";
  const base = `/courses/${c.courseId}/posts/${p.id}`;
  const isBest = p.is_best ?? p.id === c.bestId;

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setEditing(false);
      await qc.invalidateQueries({ queryKey: threadKey(c.courseId, c.threadId) });
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" }));
    } finally {
      setBusy(false);
    }
  }

  if (p.rejected) {
    return <p className={r.collapsed} id={`post-${p.id}`}>Đã loại câu trả lời của Trợ lý AI</p>;
  }
  return (
    <div className={[r.post, r.ai, ok ? r.aiOk : ""].join(" ")} id={`post-${p.id}`} tabIndex={-1} data-part="ai-post" data-focused={c.focusId === p.id || undefined}>
      <div className={r.head}>
        <span className={r.who}>Trợ lý AI</span>
        <span className={ok ? r.ok : r.muted}>{label.text}</span>
        {c.staff && p.confidence !== undefined && <span>Độ tin cậy {confidenceLabel(p.confidence)}</span>}
        {isBest && <StatusText tone="green">Câu trả lời hay nhất</StatusText>}
        <PostMenu
          courseId={c.courseId}
          target={{ kind: "post", id: p.id, version: p.version }}
          mine={false}
          staff={c.staff}
          hidden={p.hidden}
          canEdit={false}
          best={{ threadId: c.threadId, threadVersion: c.threadVersion, isBest, pendingAi: state === "PENDING" }}
          onEdit={() => undefined}
        />
      </div>
      <ReplyLine p={p} />
      {p.hidden && <HiddenNotice hidden={p.hidden} staff={c.staff} />}
      {editing ? (
        <>
          <Field label="Bản sửa">{(fid) => <Textarea id={fid} rows={6} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          <div className={r.actions}>
            <Button variant="primary" disabled={busy || !text.trim()} onClick={() => void act(() => apiClient.put(`${base}/correct`, { body: text, version: p.version }))}>Lưu bản sửa</Button>
            <Button variant="ghost" onClick={() => { setEditing(false); setText(p.body); }}>Huỷ</Button>
          </div>
        </>
      ) : (
        <ThreadBody body={p.body} plain />
      )}
      {p.citations.length > 0 && <CitationList items={citationItems(p)} />}
      {c.staff && !editing && (
        <div className={r.actions}>
          {state !== "VERIFIED" && <Button disabled={busy} onClick={() => void act(() => apiClient.post(`${base}/verify`))}>Xác nhận</Button>}
          <Button variant="ghost" disabled={busy} onClick={() => { setText(p.body); setEditing(true); }}>Chỉnh sửa</Button>
          <OverflowMenu items={[{ label: "Loại khỏi tri thức", danger: true, onSelect: () => void act(() => apiClient.post(`${base}/reject`)) }]} />
        </div>
      )}
      {error && <InlineNotice tone="danger" compact>{error.code === "VERSION_CONFLICT" ? "Có người vừa sửa câu trả lời này. Tải lại để xem bản mới." : error.userMessage}</InlineNotice>}
      <ReplyAction p={p} root={root} />
    </div>
  );
}

/** Ô trả lời mở tại chỗ dưới bài được bấm (SRS §7.2): nháp theo từng bài, `Huỷ` đóng ô và giữ nháp, bài đích mất thì giữ nguyên chữ và báo. */
function ReplyBox({ p, root }: { p: ThreadPost; root: Branch }) {
  const c = useCtx();
  const { identity } = useSession();
  const d = useMentionDraft(`thread:${c.courseId}:${c.threadId}:reply:${p.id}`, identity?.sub);
  const [hold, setHold] = useState(false);
  const sent = serialize(d.draft);
  const gate = usePostGate<ThreadPost>({
    courseId: c.courseId,
    path: `/courses/${c.courseId}/threads/${c.threadId}/posts`,
    body: sent.body,
    mentions: sent.mentions,
    chatBody: plainText(d.draft),
    hold,
    payload: { body: sent.body, reply_to_id: p.id, ...(sent.mentions.length > 0 && { mentions: sent.mentions }), ...(sent.askAi && { ask_ai: true }) },
    canChat: c.canChat,
    onPosted: () => {
      d.clear();
      c.setReplyTo(null);
      c.afterReply(root.id);
    },
    onSwitched: d.clear,
  });
  const slow = useSlow(gate.pending, 800);
  const gone = String(gate.error?.code) === "REPLY_TARGET_GONE"; // mã mới của Sprint 12, chưa có trong `ApiErrorCode`
  const { refresh } = c;
  useEffect(() => {
    if (gone) refresh(); // bài đích vừa mất: tải lại để dòng giữ chỗ hiện đúng; chữ đã gõ còn nguyên
  }, [gone, refresh]);
  const who = p.kind === "AI" ? "Trợ lý AI" : personName(p.author ?? {});
  return (
    <form className={r.composer} onSubmit={(e) => { e.preventDefault(); if (!isEmptyDraft(d.draft)) void gate.submit(false); }} data-part="reply-box">
      <Field label={`Trả lời ${who}`}>{(fid) => <MentionTextarea id={fid} value={d.draft} onChange={d.setDraft} courseId={c.courseId} threadId={c.threadId} allowAi autoFocus onOpenChange={setHold} />}</Field>
      {gate.check && !gate.check.allowed && <p className={r.noticeLine} role="status" data-part="pii-notice">Phát hiện {describeReasons(gate.check.reasons)}</p>}
      {gate.error && <InlineNotice tone="danger" compact action={gate.error.status === 0 || gate.error.status >= 500 ? <Button size="sm" onClick={() => void gate.submit(false)}>Đăng lại</Button> : undefined}>{threadErrorText(gate.error)}</InlineNotice>}
      <div className={r.actions}>
        <Button type="submit" variant="primary" disabled={isEmptyDraft(d.draft) || gate.pending}>Đăng</Button>
        <Button variant="ghost" onClick={() => c.setReplyTo(null)}>Huỷ</Button>
        {slow && <StatusText tone="neutral">Đang kiểm tra</StatusText>}
        {d.status === "saved" && <StatusText>Đã lưu nháp</StatusText>}
      </div>
      {gate.dialog}
    </form>
  );
}

/** Ô `Bình luận` cấp đầu, luôn mở ở cuối danh sách. Có ô trả lời đang mở thì `Đăng` ở đây về dạng phụ (một nút đỏ mỗi màn, SRS §7.8). */
export function CommentBox() {
  const c = useCtx();
  const { identity } = useSession();
  const d = useMentionDraft(`thread:${c.courseId}:${c.threadId}:reply`, identity?.sub);
  const [hold, setHold] = useState(false);
  const sent = serialize(d.draft);
  const gate = usePostGate<ThreadPost>({
    courseId: c.courseId,
    path: `/courses/${c.courseId}/threads/${c.threadId}/posts`,
    body: sent.body,
    mentions: sent.mentions,
    chatBody: plainText(d.draft),
    hold,
    payload: { body: sent.body, ...(sent.mentions.length > 0 && { mentions: sent.mentions }), ...(sent.askAi && { ask_ai: true }) },
    canChat: c.canChat,
    onPosted: () => {
      d.clear();
      c.afterTop();
    },
    onSwitched: d.clear,
  });
  const slow = useSlow(gate.pending, 800);
  const empty = isEmptyDraft(d.draft);
  return (
    <form className={r.composer} onSubmit={(e) => { e.preventDefault(); if (!empty && !c.examLocked) void gate.submit(false); }} data-part="reply-form">
      <Field label="Bình luận">{(fid) => <MentionTextarea id={fid} value={d.draft} onChange={d.setDraft} courseId={c.courseId} threadId={c.threadId} allowAi disabled={c.examLocked} onOpenChange={setHold} />}</Field>
      {c.examLocked && <p className={r.noticeLine} role="status">{THREAD_LOCK_TEXT}</p>}
      {gate.check && !gate.check.allowed && <p className={r.noticeLine} role="status" data-part="pii-notice">Phát hiện {describeReasons(gate.check.reasons)}</p>}
      {gate.error && <InlineNotice tone="danger" compact action={<Button size="sm" onClick={() => void gate.submit(false)}>Đăng lại</Button>}>{threadErrorText(gate.error)}</InlineNotice>}
      <div className={r.actions}>
        <Button type="submit" variant={c.replyTo === null ? "primary" : "secondary"} disabled={empty || c.examLocked || gate.pending}>Đăng</Button>
        {slow && <StatusText tone="neutral">Đang kiểm tra</StatusText>}
        {d.status === "saved" && <StatusText>Đã lưu nháp</StatusText>}
      </div>
      {gate.dialog}
    </form>
  );
}
