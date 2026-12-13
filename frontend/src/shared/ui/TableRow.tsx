"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import type { Column } from "./DataTable";
import s from "./DataTable.module.css";

const controls = 'a, button, input, select, textarea, label, [role="button"], [contenteditable], [data-row-control]';

export function followRow(e: MouseEvent<HTMLElement>) {
  if (e.defaultPrevented || e.button !== 0 || (e.target as Element).closest(controls)) return;
  const selection = e.currentTarget.ownerDocument.getSelection();
  if (selection && !selection.isCollapsed && e.currentTarget.contains(selection.anchorNode)) return;
  const target = e.currentTarget.querySelector<HTMLAnchorElement | HTMLButtonElement>("[data-row-target]");
  if (target instanceof HTMLAnchorElement && (e.metaKey || e.ctrlKey)) window.open(target.href, "_blank", "noopener");
  else if (target) {
    target.focus({ preventScroll: true });
    target.click();
  }
}

export function primaryColumn<T>(columns: Column<T>[]) {
  return columns.find((c) => c.primary) ?? columns.find((c) => c.frozen) ?? columns[0];
}

export function RowTarget({ href, run, beforeNavigate, label, children }: { href?: string; run?: () => void; beforeNavigate?: () => void; label?: string; children: ReactNode }) {
  if (href) return <Link className={s.target} data-row-target aria-label={label} href={href} prefetch={false} onNavigate={run ? (e) => { e.preventDefault(); run(); } : beforeNavigate}>{children}</Link>;
  if (run) return <button type="button" className={s.target} data-row-target aria-label={label} onClick={run}>{children}</button>;
  return children;
}

export function RowChevron() {
  return <span className={s.chevron} aria-hidden>›</span>;
}

export function MobileRow<T>({ row, columns, href, run, beforeNavigate, chevron, extra, label }: {
  row: T;
  columns: Column<T>[];
  href?: string;
  run?: () => void;
  beforeNavigate?: () => void;
  chevron: boolean;
  extra?: ReactNode;
  label?: string;
}) {
  const main = primaryColumn(columns);
  const fields: ReactNode[] = [];
  if (!extra) {
    for (const c of columns) {
      if (c === main) continue;
      const value = c.render(row);
      if (value == null || value === false || value === "") continue;
      const label = c.mobileLabel ?? (typeof c.header === "string" ? c.header : "");
      fields.push(<div key={c.key} className={s.itemField}>
        {label && <><span className={s.itemLabel}>{label}:</span>{"\u00a0"}</>}{value}
      </div>);
    }
  }
  return <div className={s.itemStatic}>
    <div className={s.itemMain}><RowTarget href={href} run={run} beforeNavigate={beforeNavigate} label={label}>
      {extra ?? <>{main.mobileLabel && <span className={s.itemLabel}>{main.mobileLabel}: </span>}{main.render(row)}</>}
    </RowTarget></div>
    {fields.length > 0 && <div className={s.itemMeta}>{fields}</div>}
    {chevron && (href || run) && <RowChevron />}
  </div>;
}
