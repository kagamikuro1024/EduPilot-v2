"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { useUndoLine } from "@/shared/lib/useUndoLine";
import { Button, ConfirmIrreversible, Field, InlineNotice, Input, OverflowMenu, Select, StatusText, Textarea, type MenuItem } from "@/shared/ui";
import { REPORT_REASONS, threadsKey, type Hidden } from "./threadsApi";
import { fromBody, isEmptyDraft, plainText, serialize, threadErrorText, type ReadMention } from "./threadsText";
import { MentionTextarea } from "./MentionTextarea";
import { useSlow } from "./useSlow";
import { usePostGate } from "./usePostGate";
import r from "./RealThreads.module.css";

export type Target = { kind: "thread" | "post"; id: string; version: number };
/** Chọn câu hay nhất (SRS §6.5): `threadVersion` là của câu hỏi, `target.version` là của bài Staff đang nhìn thấy. */
export type BestInfo = { threadId: string; threadVersion: number; isBest: boolean; pendingAi: boolean };
const NOTE_MAX = 200;

const pathOf = (courseId: string, t: Target) => (t.kind === "thread" ? `/courses/${courseId}/threads/${t.id}` : `/courses/${courseId}/posts/${t.id}`);
const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK" }));

/** Dòng một câu cho bài đang ẩn: Staff thấy lý do; chủ bài thấy lời trấn an (tự ẩn) hoặc lý do (ẩn tay). */
export function HiddenNotice({ hidden, staff }: { hidden: Hidden; staff: boolean }) {
  const text = staff ? `Đã ẩn · ${hidden.reason}` : hidden.auto ? "Bài của bạn đang được giảng viên xem xét" : `Bài của bạn đã bị ẩn: ${hidden.reason}`;
  return <InlineNotice tone="warning" compact>{text}</InlineNotice>;
}

/**
 * Menu `…` của một bài (câu hỏi hoặc bình luận): Báo cáo cho người khác; Sửa / Xoá cho chủ bài; Ẩn bài / Bỏ ẩn / Giữ bài / Ghim cho Staff.
 * Báo cáo xong chỉ có dòng tĩnh "Đã báo cáo · Hoàn tác" 5 giây (không toast, không hộp xác nhận).
 */
export function PostMenu({
  courseId,
  target,
  mine,
  staff,
  hidden,
  archived = false,
  pinned,
  canEdit,
  replyCount = 0,
  best,
  onEdit,
  onDeleted,
}: {
  courseId: string;
  target: Target;
  mine: boolean;
  staff: boolean;
  hidden?: Hidden | null;
  /** lớp đã lưu trữ: mọi mục của menu là thao tác ghi mà máy chủ chặn (`COURSE_ARCHIVED`), nên không có menu */
  archived?: boolean;
  pinned?: boolean;
  canEdit: boolean;
  replyCount?: number;
  /** có = bài này chọn được làm câu hay nhất (chỉ Staff thấy mục) */
  best?: BestInfo;
  onEdit: () => void;
  onDeleted?: () => void;
}) {
  const qc = useQueryClient();
  const undo = useUndoLine();
  const base = pathOf(courseId, target);
  const [dialog, setDialog] = useState<"report" | "hide" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [reason, setReason] = useState("SPAM");
  const [text, setText] = useState("");
  const [again, setAgain] = useState<(() => void) | null>(null); // mất mạng khi chọn: lỗi tại chỗ có `Thử lại`
  const [bestErr, setBestErr] = useState(false);

  const close = () => {
    setDialog(null);
    setError(null);
    setText("");
  };
  const refresh = () => qc.invalidateQueries({ queryKey: threadsKey(courseId) });
  /** Bỏ ẩn, ẩn, giữ bài đổi quyền đọc: tải lại câu hỏi từ trang đầu, không dùng tiếp con trỏ cũ (S15). */
  const reload = async () => {
    await qc.resetQueries({ queryKey: [...threadsKey(courseId), "one"] });
    await refresh();
  };

  async function run(fn: () => Promise<unknown>, done?: () => void, how: { reload?: boolean; best?: boolean } = {}) {
    setBusy(true);
    setError(null);
    setAgain(null);
    setBestErr(Boolean(how.best));
    try {
      await fn();
      close();
      await (how.reload ? reload() : refresh());
      done?.();
    } catch (e) {
      setError(asApiError(e));
      if (how.best) setAgain(() => () => void run(fn, done, how));
    } finally {
      setBusy(false);
    }
  }

  const bestPath = best ? `/courses/${courseId}/threads/${best.threadId}/best-answer` : "";
  const putBest = (version: number) => apiClient.put(bestPath, { post_id: target.id, post_version: target.version, version });
  // Hoàn tác sau `Bỏ chọn`: bỏ chọn đã tăng version câu hỏi, nên nếu máy chủ báo lệch thì dùng đúng version nó nêu, một lần.
  const reselect = async () => {
    try {
      await putBest(best?.threadVersion ?? 0).catch((e) => {
        if (e instanceof ApiError && e.conflict) return putBest(e.conflict.currentVersion);
        throw e;
      });
    } catch { /* hoàn tác không được thì dòng trạng thái đã đủ: bài vẫn đang ở trạng thái bỏ chọn */ }
    await refresh();
  };
  const errorText = (e: ApiError) => (bestErr && e.code === "VERSION_CONFLICT" ? "Có người vừa đổi câu được chọn. Xem lại rồi chọn lại." : threadErrorText(e, target.kind));

  const report = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post(`${base}/report`, { reason, note: reason === "OTHER" && text.trim() ? text.trim() : null });
      close();
      undo.push("Đã báo cáo", () => void apiClient.delete(`${base}/report`).then(refresh, () => undefined));
      await refresh();
    } catch (e) {
      const err = asApiError(e);
      if (err.code === "ALREADY_REPORTED") {
        close();
        undo.push("Bạn đã báo cáo bài này");
      } else setError(err);
    } finally {
      setBusy(false);
    }
  };

  const items: MenuItem[] = [];
  if (!mine) items.push({ label: "Báo cáo", onSelect: () => setDialog("report") });
  if (mine && canEdit) items.push({ label: "Sửa", onSelect: onEdit });
  if (mine) items.push({ label: "Xoá", danger: true, onSelect: () => setDialog("delete") });
  if (staff) {
    if (best && !hidden) {
      if (best.isBest) items.push({ label: "Bỏ chọn", onSelect: () => void run(() => apiClient.delete(bestPath, { query: { version: best.threadVersion } }), () => undo.push("Đã bỏ chọn", () => void reselect()), { best: true }) });
      else items.push({ label: best.pendingAi ? "Xác nhận và chọn" : "Chọn câu hay nhất", onSelect: () => void run(() => putBest(best.threadVersion), undefined, { best: true }) });
    }
    if (hidden) items.push({ label: "Bỏ ẩn", onSelect: () => void run(() => apiClient.post(`${base}/unhide`, { version: target.version }), undefined, { reload: true }) });
    else items.push({ label: "Ẩn bài", onSelect: () => setDialog("hide") });
    if (hidden?.auto) items.push({ label: "Giữ bài", onSelect: () => void run(() => apiClient.post(`${base}/dismiss-reports`, { version: target.version }), undefined, { reload: true }) });
    if (target.kind === "thread") items.push({ label: pinned ? "Bỏ ghim" : "Ghim", onSelect: () => void run(() => apiClient.post(`/courses/${courseId}/threads/${target.id}/${pinned ? "unpin" : "pin"}`)) });
  }
  if (archived || items.length === 0) return null;

  return (
    <>
      <OverflowMenu items={items} label="Tuỳ chọn bài" />
      {undo.node}
      {!dialog && error && <InlineNotice tone="danger" compact action={again ? <Button size="sm" onClick={again}>Thử lại</Button> : undefined}>{errorText(error)}</InlineNotice>}

      {dialog === "report" && (
        <form className={`${r.composer} ${r.wide}`} data-part="report-form" onSubmit={(e) => { e.preventDefault(); void report(); }}>
          <Field label="Lý do báo cáo">
            {(id) => (
              <Select id={id} value={reason} onChange={(e) => setReason(e.target.value)}>
                {REPORT_REASONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </Select>
            )}
          </Field>
          {reason === "OTHER" && <Field label="Ghi chú">{(id) => <Textarea id={id} rows={3} maxLength={NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)} />}</Field>}
          {error && <InlineNotice tone="danger" compact>{error.userMessage}</InlineNotice>}
          <div className={r.actions}>
            <Button type="submit" variant="primary" loading={busy}>Gửi báo cáo</Button>
            <Button variant="ghost" onClick={close}>Để sau</Button>
          </div>
        </form>
      )}

      {dialog === "hide" && (
        <form className={`${r.composer} ${r.wide}`} data-part="hide-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void run(() => apiClient.post(`${base}/hide`, { reason: text.trim(), version: target.version }), undefined, { reload: true }); }}>
          <Field label="Lý do ẩn" required>{(id) => <Textarea id={id} rows={3} maxLength={NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          {error && <InlineNotice tone="danger" compact>{errorText(error)}</InlineNotice>}
          <div className={r.actions}>
            <Button type="submit" variant="primary" loading={busy} disabled={!text.trim()}>Ẩn bài</Button>
            <Button variant="ghost" onClick={close}>Để sau</Button>
          </div>
        </form>
      )}

      <ConfirmIrreversible
        open={dialog === "delete"}
        onClose={close}
        title="Xoá bài này"
        consequence={target.kind === "thread" ? `Câu hỏi và ${replyCount} bình luận sẽ bị xoá.` : "Bình luận sẽ bị xoá."}
        confirmLabel="Xoá"
        loading={busy}
        error={error ? errorText(error) : undefined}
        onConfirm={() => void run(() => apiClient.delete(base), onDeleted)}
      />
    </>
  );
}

/** Sửa tại chỗ (chủ bài). Cùng tường lửa PII như lúc đăng: 422 → hộp hai lối `Chuyển sang chat riêng` / `Ẩn thông tin rồi lưu`. Ô nội dung dựng lại tag từ `body` đã thoát; lưu không tạo lượt `@AI` mới (SRS §6.2). */
export function EditForm({
  examLocked,
  courseId,
  threadId,
  target,
  title: title0,
  tags,
  weekNo,
  body: body0,
  mentions: mentions0,
  canChat,
  onDone,
  onCancel,
}: {
  courseId: string;
  examLocked: boolean;
  /** câu hỏi đang đọc (gợi ý tag xếp người có mặt trong câu hỏi trước) */
  threadId: string;
  target: Target;
  title?: string;
  /** Thẻ và tuần hiện có: PUT thay cả bài nên phải gửi lại, không thì máy chủ xoá. */
  tags?: string[];
  weekNo?: number | null;
  body: string;
  mentions?: ReadMention[];
  canChat: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(title0 ?? "");
  const [draft, setDraft] = useState(() => fromBody(body0, mentions0 ?? []));
  const [hold, setHold] = useState(false);
  const isThread = target.kind === "thread";
  const sent = serialize(draft);
  const withTags = sent.mentions.length > 0 ? { mentions: sent.mentions } : {};
  const gate = usePostGate<unknown>({
    courseId,
    path: pathOf(courseId, target),
    method: "PUT",
    title: isThread ? title : undefined,
    body: sent.body,
    mentions: sent.mentions,
    chatBody: plainText(draft),
    hold,
    payload: isThread ? { title, body: sent.body, tags: tags ?? [], week_no: weekNo ?? null, version: target.version, ...withTags } : { body: sent.body, version: target.version, ...withTags },
    canChat,
    redactLabel: "Ẩn thông tin rồi lưu",
    onPosted: () => {
      void qc.invalidateQueries({ queryKey: threadsKey(courseId) });
      onDone();
    },
    onSwitched: onCancel,
  });
  const empty = isEmptyDraft(draft) || (isThread && !title.trim());
  const slow = useSlow(gate.pending, 800);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!empty && !examLocked) void gate.submit(false); }} className={r.composer} data-part="edit-form">
      {isThread && <Field label="Tiêu đề" required>{(id) => <Input id={id} disabled={examLocked} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}</Field>}
      <Field label="Nội dung" required>{(id) => <MentionTextarea id={id} disabled={examLocked} rows={4} value={draft} onChange={setDraft} courseId={courseId} threadId={threadId} onOpenChange={setHold} />}</Field>
      {gate.error && <InlineNotice tone="danger" compact>{threadErrorText(gate.error, target.kind)}</InlineNotice>}
      <div className={r.actions}>
        <Button type="submit" variant="primary" disabled={examLocked || empty || gate.pending}>Lưu</Button>
        <Button variant="ghost" onClick={onCancel}>Huỷ</Button>
        {slow && <StatusText tone="neutral">Đang kiểm tra</StatusText>}
      </div>
      {gate.dialog}
    </form>
  );
}
