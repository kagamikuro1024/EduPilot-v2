"use client";

import { Check, MoreHorizontal } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import s from "./Menu.module.css";

function portalHost(el: HTMLElement) {
  // Ở cùng dialog gốc để không bị backdrop chặn focus.
  return el.closest("dialog") ?? el.ownerDocument.body;
}

/** Lớp nổi neo vào nút, không bị khung bảng cắt; đóng khi bấm ngoài, Esc hoặc cuộn. */
export function Popover({
  trigger,
  children,
  align = "end",
  width,
  label,
  defaultOpen = false,
}: {
  trigger: (props: { open: boolean; toggle: () => void; "aria-expanded": boolean; "aria-haspopup": "true" }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "start" | "end";
  width?: number;
  label?: string;
  /** mở sẵn (trang mẫu /dev/ui) */
  defaultOpen?: boolean;
}) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(defaultOpen);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    root?.querySelector<HTMLElement>("[aria-haspopup]")?.focus({ preventScroll: true });
  }, [root]);

  useLayoutEffect(() => {
    const box = panel.current;
    const anchor = root?.querySelector<HTMLElement>("[aria-haspopup]")?.getBoundingClientRect();
    if (!box || !anchor) return;
    const gap = 6;
    const edge = 8;
    const below = Math.max(0, document.documentElement.clientHeight - anchor.bottom - gap - edge);
    const above = Math.max(0, anchor.top - gap - edge);
    const up = box.offsetHeight > below && above > below;
    const left = align === "start" ? anchor.left : anchor.right - box.offsetWidth;
    box.style.left = `${Math.max(edge, Math.min(left, document.documentElement.clientWidth - box.offsetWidth - edge))}px`;
    box.style.setProperty("--popover-room", `${up ? above : below}px`);
    box.style.top = up ? "" : `${anchor.bottom + gap}px`;
    box.style.bottom = up ? `${document.documentElement.clientHeight - anchor.top + gap}px` : "";
  }, [root, open, align, width]);

  useEffect(() => {
    if (!open) return;
    const insidePanel = (target: EventTarget | null) => target instanceof Node && panel.current?.contains(target);
    const onDown = (e: PointerEvent) => {
      if (!insidePanel(e.target) && !root?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      close();
    };
    const onScroll = (e: Event) => {
      if (insidePanel(e.target)) return;
      if (insidePanel(document.activeElement)) close();
      else setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [root, open, close]);

  return (
    <div className={s.root} ref={setRoot}>
      {trigger({ open, toggle: () => setOpen((v) => !v), "aria-expanded": open, "aria-haspopup": "true" })}
      {open && root && createPortal(
        <div ref={panel} className={s.panel} style={{ width }} role="dialog" aria-label={label}>
          {typeof children === "function" ? children(close) : children}
        </div>, portalHost(root)
      )}
    </div>
  );
}

export type MenuItem = { label: ReactNode; onSelect: () => void; danger?: boolean; icon?: ReactNode; hint?: ReactNode; disabled?: boolean; selected?: boolean };

/** Menu tràn "⋯" cho hành động thứ ba trở đi (DESIGN.md §12). */
export function OverflowMenu({ items, label = "Thêm hành động" }: { items: MenuItem[]; label?: string }) {
  return (
    <Popover
      label={label}
      width={220}
      trigger={(p) => (
        <button type="button" className={s.dots} aria-label={label} title={label} onClick={p.toggle} aria-expanded={p["aria-expanded"]} aria-haspopup="true" data-ep-overflow>
          <MoreHorizontal aria-hidden />
        </button>
      )}
    >
      {(close) => <MenuList items={items} onPicked={close} autoFocus />}
    </Popover>
  );
}

/** Danh sách lệnh: mở ra là focus mục đầu; ↑ ↓ đổi mục (vòng), Home / End, Enter chọn (nút gốc). */
export function MenuList({ items, onPicked, autoFocus }: { items: MenuItem[]; onPicked?: () => void; /** focus mục đầu khi mở (menu trong Popover); danh sách tĩnh thì không */ autoFocus?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const enabled = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? []);
  useEffect(() => {
    if (autoFocus) enabled()[0]?.focus({ preventScroll: true });
  }, [autoFocus]);
  function onKeyDown(e: React.KeyboardEvent) {
    const list = enabled();
    if (list.length === 0) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    let n = -1;
    if (e.key === "ArrowDown") n = (i + 1) % list.length;
    else if (e.key === "ArrowUp") n = (i - 1 + list.length) % list.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = list.length - 1;
    if (n >= 0) {
      e.preventDefault();
      list[n].focus();
    }
  }
  return (
    <ul className={s.menu} role="menu" ref={ref} onKeyDown={onKeyDown}>
      {items.map((it, i) => (
        <li key={i} role="none">
          <button
            type="button"
            role={it.selected === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={it.selected}
            disabled={it.disabled}
            className={[s.item, it.danger ? s.danger : "", it.selected ? s.picked : ""].join(" ")}
            onClick={() => {
              it.onSelect();
              onPicked?.();
            }}
          >
            {it.icon}
            <span className={s.itemLabel}>{it.label}</span>
            {it.hint && <span className={s.hint}>{it.hint}</span>}
            {it.selected && <Check className={s.tick} aria-hidden />}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MenuDivider() {
  return <hr className={s.divider} />;
}
