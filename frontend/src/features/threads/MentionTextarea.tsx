"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "@/shared/data";
import { Textarea } from "@/shared/ui";
import { activeQuery, canAddMember, editDraft, insertTag, personName, roleLabel, type Draft } from "./threadsText";
import s from "./MentionTextarea.module.css";

type Candidate = { member_id: string; full_name: string; suffix: string | null; role: string; in_thread: boolean };
type Result = { q: string; items: Candidate[]; ai: boolean; failed: boolean };
type Option = { key: string; label: string; role: string; memberId?: string };

const fold = (v: string) => v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

/**
 * Ô nhập có tag người và `@AI` (SRS FEAT-thread-discussion §7.3), bọc `Textarea`. Chữ trong ô là «@Họ Tên»; vùng tag do bộ chọn tạo được nhớ trong `value.tags`.
 * Gợi ý: `combobox` + `listbox` như `CommandPalette`, tìm sau 200 ms (huỷ yêu cầu cũ), tối đa 8 dòng; ở < 720 px nằm trên ô nhập. `@AI` chỉ khi `allowAi` và máy chủ bật.
 */
export function MentionTextarea({ id, describedBy, value, onChange, courseId, threadId, allowAi = false, rows = 3, disabled, autoFocus, onOpenChange }: {
  id: string;
  describedBy?: string;
  value: Draft;
  onChange: (d: Draft) => void;
  courseId: string;
  /** câu hỏi đang đọc: người đã có mặt trong câu hỏi xếp trước */
  threadId?: string;
  /** ô bình luận / trả lời mới; ô sửa và ô câu hỏi mới không gợi ý `@AI` */
  allowAi?: boolean;
  rows?: number;
  disabled?: boolean;
  /** ô trả lời mở tại chỗ: đưa tiêu điểm vào ngay */
  autoFocus?: boolean;
  /** gợi ý đang mở: cha tạm dừng dòng «Phát hiện họ tên» của chữ đang gõ dở (US-TH-04 AC13) */
  onOpenChange?: (open: boolean) => void;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const afterPick = useRef<number | null>(null);

  const query = useMemo(() => activeQuery(value.text, caret, value.tags), [value, caret]);
  const open = Boolean(query) && focused && !disabled && dismissed !== query?.from;
  const q = open && query ? query.q : null;

  useEffect(() => {
    if (q === null) return;
    const c = new AbortController();
    const t = setTimeout(() => {
      apiClient.post<{ items: Candidate[]; ai: boolean }>(`/courses/${courseId}/threads/mentionable`, { q, thread_id: threadId }, { signal: c.signal, idempotent: false }).then(
        (r) => setResult({ q, items: r.data.items, ai: r.data.ai, failed: false }),
        (e) => { if (!c.signal.aborted && e?.code !== "ABORTED") setResult({ q, items: [], ai: false, failed: true }); },
      );
    }, 200);
    return () => { clearTimeout(t); c.abort(); };
  }, [courseId, threadId, q]);

  const ready = q !== null && result?.q === q ? result : null;
  const options = useMemo<Option[]>(() => {
    if (!ready) return [];
    const list: Option[] = ready.items.map((m) => ({ key: m.member_id, label: personName(m), role: roleLabel(m.role), memberId: m.member_id }));
    if (allowAi && ready.ai && "ai".startsWith(fold(q ?? "").trim())) list.unshift({ key: "ai", label: "AI", role: "" });
    return list;
  }, [ready, allowAi, q]);
  const shown = Math.min(active, Math.max(0, options.length - 1));
  const full = options.some((o) => o.memberId && !canAddMember(value, o.memberId));

  useEffect(() => { if (autoFocus) ta.current?.focus(); }, [autoFocus]);
  useEffect(() => { onOpenChange?.(open); }, [open, onOpenChange]);
  useEffect(() => () => onOpenChange?.(false), [onOpenChange]);

  useLayoutEffect(() => {
    const at = afterPick.current;
    if (at === null || !ta.current) return;
    afterPick.current = null;
    ta.current.setSelectionRange(at, at);
    setCaret(at); // con trỏ trong <textarea> chỉ đặt được sau khi chữ mới đã vẽ
  }, [value]);

  function pick(o: Option | undefined) {
    if (!o || !query || (o.memberId && !canAddMember(value, o.memberId))) return;
    const r = insertTag(value, query.from, query.to, o.memberId ? { kind: "member", memberId: o.memberId, label: `@${o.label}` } : { kind: "ai", label: "@AI" });
    afterPick.current = r.caret;
    setActive(0);
    onChange(r.draft);
  }

  const sync = (el: HTMLTextAreaElement) => setCaret(el.selectionStart);
  const status = !open ? null : ready?.failed ? "Không tải được" : !ready ? "Đang tìm" : options.length === 0 ? "Không có ai khớp" : null;

  return (
    <div className={s.wrap}>
      <Textarea
        ref={ta}
        id={id}
        rows={rows}
        value={value.text}
        disabled={disabled}
        aria-describedby={describedBy}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options.length > 0 ? `${listId}-${shown}` : undefined}
        onChange={(e) => {
          setDismissed(null);
          setActive(0);
          onChange(editDraft(value, e.target.value, e.target.selectionStart));
          sync(e.target);
        }}
        onSelect={(e) => sync(e.currentTarget)}
        onClick={(e) => sync(e.currentTarget)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setDismissed(query?.from ?? null);
          } else if (options.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setActive((shown + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
          } else if (options.length > 0 && (e.key === "Enter" || e.key === "Tab") && !e.nativeEvent.isComposing) {
            e.preventDefault(); // Enter chọn người, không xuống dòng hay gửi bài khi gợi ý đang mở
            pick(options[shown]);
          }
        }}
      />
      {open && (
        <div className={s.pop} data-part="mention-list">
          {options.length > 0 && (
            <ul id={listId} role="listbox" aria-label="Gợi ý người để tag" className={s.list}>
              {options.map((o, i) => {
                const blocked = Boolean(o.memberId) && !canAddMember(value, o.memberId as string);
                return (
                  <li key={o.key} id={`${listId}-${i}`} role="option" aria-selected={i === shown} aria-disabled={blocked || undefined}>
                    <button type="button" tabIndex={-1} className={s.opt} disabled={blocked} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(o)}>
                      <span className={s.name}>{o.label}</span>
                      {o.role && <span className={s.role}>{o.role}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {status && <p className={s.status} role="status">{status}</p>}
          {full && <p className={s.status}>Chỉ tag được 5 người.</p>}
        </div>
      )}
    </div>
  );
}
