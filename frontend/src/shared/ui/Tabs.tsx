"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useScrollRow } from "@/shared/lib/useScrollRow";
import s from "./Tabs.module.css";

type Option<V extends string> = { value: V; label: ReactNode; count?: number; disabled?: boolean; /** gợi ý trên chính nhãn (chỉ khi thiếu nó người dùng hiểu sai) */ title?: string };

/** Chuyển giữa các phần lớn của MỘT đối tượng (DESIGN.md §10.8). */
export function Tabs<V extends string>({ value, onChange, options, label }: { value: V; onChange: (v: V) => void; options: Option<V>[]; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollRow(ref, options.length);
  // thiếu chỗ thì hàng tab cuộn ngang; tab đang chọn tự cuộn vào khung (chỉ theo chiều ngang, không kéo cả trang)
  useEffect(() => {
    const box = ref.current;
    const el = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!box || !el) return;
    const left = el.offsetLeft;
    if (left < box.scrollLeft) box.scrollLeft = left;
    else if (left + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = left + el.offsetWidth - box.clientWidth;
  }, [value]);
  return (
    <div role="tablist" aria-label={label} className={s.tabs} ref={ref}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          className={s.tab}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            const i = options.findIndex((x) => x.value === value);
            if (e.key === "ArrowRight") onChange(options[(i + 1) % options.length].value);
            if (e.key === "ArrowLeft") onChange(options[(i - 1 + options.length) % options.length].value);
          }}
        >
          <span className={s.tabLabel}>
            <span aria-hidden className={s.tabSizer}>{o.label}</span>
            <span>{o.label}</span>
          </span>
          {o.count !== undefined && <span className={s.count}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** 2–4 chế độ loại trừ nhau đổi khung nhìn cục bộ (DESIGN.md §10.7). */
export function SegmentedControl<V extends string>({ value, onChange, options, label, id, "aria-describedby": describedBy }: { value: V; onChange: (v: V) => void; options: Option<V>[]; label: string; id?: string; "aria-describedby"?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollRow(ref, options.length);
  const current = options.some((o) => o.value === value && !o.disabled) ? value : options.find((o) => !o.disabled)?.value;
  return (
    <div role="radiogroup" aria-label={label} aria-describedby={describedBy} className={s.segmented} ref={ref}
      onKeyDown={(e) => {
        const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!delta) return;
        const available = options.filter((o) => !o.disabled);
        if (!available.length) return;
        e.preventDefault();
        const at = available.findIndex((o) => o.value === current);
        const to = (at + delta + available.length) % available.length;
        onChange(available[to].value);
        e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")[to]?.focus();
      }}
    >
      {options.map((o) => (
        <button key={o.value} id={o.value === value ? id : undefined} type="button" role="radio" tabIndex={o.value === current ? 0 : -1} aria-checked={o.value === value} className={s.segment} disabled={o.disabled} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count !== undefined && <span className={s.count}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Bộ lọc nhanh dạng chip bật/tắt (nhiều lựa chọn). */
export function FilterChips<V extends string>({ value, onChange, options, label }: { value: V[]; onChange: (v: V[]) => void; options: Option<V>[]; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollRow(ref, options.length);
  return (
    <div role="group" aria-label={label} className={s.chips} ref={ref}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            className={s.chip}
            disabled={o.disabled}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
          >
            {o.label}
            {o.count !== undefined && <span className={s.count}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
