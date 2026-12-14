"use client";

import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { markRedThread } from "@/shared/motion/redThread";
import s from "./ActionList.module.css";

export type Tone = "red" | "amber" | "green" | "blue" | "neutral";

/** Danh sách việc: hàng ngăn bằng đường kẻ, không card (DESIGN.md §10.3). */
export function ActionList({ children, label, loading, compact }: { children?: ReactNode; label?: string; /** đang tải: từng ấy hàng khung xương cao đúng bằng hàng thật (tiêu đề + một dòng bối cảnh) */ loading?: number; compact?: boolean }) {
  const className = compact ? s.compact : undefined;
  if (loading) {
    return (
      <ul className={className} aria-label={label} aria-busy="true" data-ep-action-list>
        {Array.from({ length: loading }, (_, i) => (
          <li key={i} className={s.row} aria-hidden>
            <div className={s.main}>
              <span className={s.text}>
                <span className={[s.title, s.sk].join(" ")}>&nbsp;</span>
                <span className={[s.context, s.sk].join(" ")}>&nbsp;</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className={className} aria-label={label} data-ep-action-list>
      {children}
    </ul>
  );
}

/**
 * Một việc: chấm trạng thái, tiêu đề, một dòng bối cảnh, siêu dữ liệu, một hành động.
 * `href` làm cả hàng bấm được; `redThread` bật chuyển động sợi chỉ đỏ khi chọn.
 */
export function ActionRow({
  tone = "neutral",
  title,
  context,
  meta,
  action,
  expanded,
  href,
  redThread,
  selected,
  onSelect,
  buttonProps,
  trailing,
  lead,
  data,
  inlineAction,
}: {
  tone?: Tone;
  title: ReactNode;
  context?: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  expanded?: ReactNode;
  href?: string;
  redThread?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  buttonProps?: Pick<ComponentPropsWithoutRef<"button">, "aria-label" | "disabled" | "aria-busy">;
  /** Nội dung không tương tác, ở bên phải trước dấu ›; toàn hàng vẫn có một đích. */
  trailing?: ReactNode;
  lead?: ReactNode;
  /** thuộc tính `data-*` cho hàng (móc đo / kiểm), ví dụ `{ "data-part": "thread-row" }` */
  data?: Record<`data-${string}`, string>;
  /** dưới 720 px hành động vẫn nằm cuối cùng hàng (mặc định xuống hàng riêng): cho hành động nhỏ như «⋯» */
  inlineAction?: boolean;
}) {
  const dotted = tone === "red" || tone === "amber";
  const titleClass = dotted ? `${s.title} ${s.dotted}` : s.title;
  const label = dotted ? (
    <><span className={`${s.dot} ${s[tone]}`} data-ep-action-dot aria-hidden /><span className={s.titleText}>{title}</span></>
  ) : title;
  return (
    <li className={[s.row, selected ? s.selected : "", inlineAction ? s.inline : ""].join(" ")} aria-busy={buttonProps?.["aria-busy"]} {...data}>
      <div className={s.main}>
        {lead}
        <div className={s.text}>
          {href ? (
            <Link href={href} prefetch={false} className={s.target} onClick={(e) => redThread && markRedThread(e.currentTarget)} aria-current={selected ? "true" : undefined}><span className={titleClass}>{label}</span></Link>
          ) : onSelect ? (
            <button type="button" className={s.target} onClick={onSelect} aria-pressed={selected} {...buttonProps}><span className={titleClass}>{label}</span></button>
          ) : <span className={titleClass}>{label}</span>}
          {context && <div className={s.context}>{context}</div>}
          {meta && <span className={s.meta}>{meta}</span>}
          {expanded && <div className={s.expanded}>{expanded}</div>}
        </div>
        {trailing && <span className={s.trailing}>{trailing}</span>}
        {!action && (href || onSelect) && <span className={s.chevron} aria-hidden>›</span>}
      </div>
      {action && <span className={s.action}>{action}</span>}
    </li>
  );
}
