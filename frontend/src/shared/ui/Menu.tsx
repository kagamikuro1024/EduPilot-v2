"use client";

import { Check, ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import s from "./Menu.module.css";

function portalHost(el: HTMLElement) {
  // Ở cùng dialog gốc để không bị backdrop chặn focus.
  return el.closest("dialog") ?? el.ownerDocument.body;
}

function reveal(box: HTMLElement, item: Element) {
  const inner = box.getBoundingClientRect();
  const { top, bottom } = item.getBoundingClientRect();
  const start = inner.top + box.clientTop;
  if (top < start) box.scrollTop += top - start;
  else if (bottom > start + box.clientHeight) box.scrollTop += bottom - start - box.clientHeight;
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
    const trigger = root?.querySelector<HTMLElement>("[aria-haspopup]");
    if (!open || !box || !trigger) return;
    const doc = document.documentElement;
    const viewport = window.visualViewport;
    const initialHeight = viewport?.height ?? doc.clientHeight;
    const insidePanel = (target: EventTarget | null) => target instanceof Node && box.contains(target);
    const editingWithKeyboard = () => {
      const active = document.activeElement;
      return insidePanel(active)
        && active?.matches("input, textarea, [contenteditable=true]")
        && (viewport?.height ?? doc.clientHeight) < initialHeight
        && (viewport?.scale ?? 1) === 1;
    };
    const bounds = () => {
      const startX = viewport?.offsetLeft ?? 0;
      const startY = viewport?.offsetTop ?? 0;
      return { startX, startY, endX: startX + (viewport?.width ?? doc.clientWidth), endY: startY + (viewport?.height ?? doc.clientHeight) };
    };
    const overlaps = (a: DOMRect, { startX, startY, endX, endY }: ReturnType<typeof bounds>) =>
      a.bottom > startY && a.top < endY && a.right > startX && a.left < endX;
    const triggerDisplayed = () => trigger.getClientRects().length > 0 && getComputedStyle(trigger).visibility !== "hidden";
    const dismiss = () => {
      box.hidden = true;
      setOpen(false);
    };

    const place = () => {
      const anchor = trigger.getBoundingClientRect();
      const frame = bounds();
      if (!triggerDisplayed() || (!overlaps(anchor, frame) && !editingWithKeyboard())) {
        dismiss(); // neo mất: đóng, không chuyển focus về nút khuất
        return;
      }
      const { startX, startY, endX, endY } = frame;
      const active = document.activeElement;
      const edge = 8;
      const gap = 6;
      const clampY = (y: number) => Math.max(startY + edge, Math.min(y, endY - edge));
      const top = clampY(anchor.bottom + gap);
      const bottom = clampY(anchor.top - gap);
      const below = endY - edge - top;
      const above = bottom - startY - edge;
      box.style.setProperty("--popover-width", `${endX - startX - 2 * edge}px`);
      const { offsetWidth, offsetHeight, clientHeight, scrollHeight } = box;
      const up = scrollHeight + offsetHeight - clientHeight > below && above > below;
      const preferredLeft = align === "start" ? anchor.left : anchor.right - offsetWidth;
      const left = Math.max(startX + edge, Math.min(preferredLeft, endX - offsetWidth - edge));
      const centerY = anchor.top + anchor.height / 2;
      const originY = up ? `calc(100% + ${centerY - bottom}px)` : `${centerY - top}px`;
      box.style.left = `${left}px`;
      box.style.setProperty("--popover-room", `${up ? above : below}px`);
      box.style.top = up ? "" : `${top}px`;
      box.style.bottom = up ? `${doc.clientHeight - bottom}px` : "";
      box.style.transformOrigin = `${anchor.left + anchor.width / 2 - left}px ${originY}`;
      if (active && box.contains(active)) reveal(box, active);
    };

    place();
    // Sự kiện scroll được gửi theo khung hình. Click có thể mở menu sau khi cuộn tới nút nhưng trước khi sự kiện đó tới.
    const openedAt = new Map<Element, [number, number]>();
    for (let el: Element | null = trigger; el; el = el.parentElement) {
      openedAt.set(el, [el.scrollLeft, el.scrollTop]);
    }
    const onDown = (e: PointerEvent) => {
      if (!insidePanel(e.target) && !root?.contains(e.target as Node)) dismiss();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || box.hidden) return;
      if (!insidePanel(e.target) && !root?.contains(e.target as Node)) {
        if (e.target instanceof Element && e.target.closest(`.${s.panel}, [aria-haspopup][aria-expanded=true]`)) return;
        const panels = document.querySelectorAll(`.${s.panel}:not([hidden])`);
        if (panels[panels.length - 1] !== box) return;
      }
      if (!triggerDisplayed() || !overlaps(trigger.getBoundingClientRect(), bounds())) {
        if (!editingWithKeyboard()) { dismiss(); return; }
        dismiss(); // Esc có thể đóng ô đang nhập, nhưng không giật focus về neo khuất.
      } else {
        close();
      }
      e.preventDefault();
    };
    const onScroll = (e: Event) => {
      if (insidePanel(e.target)) return;
      const scroller = e.target instanceof Element ? e.target : document.scrollingElement;
      const start = scroller && openedAt.get(scroller);
      if (scroller && start && scroller.scrollLeft === start[0] && scroller.scrollTop === start[1]) return;
      if (editingWithKeyboard()) {
        place(); // bàn phím có thể vừa co cửa sổ vừa dịch để lộ ô đang nhập
        return;
      }
      if (insidePanel(document.activeElement) && triggerDisplayed() && overlaps(trigger.getBoundingClientRect(), bounds())) close();
      else dismiss();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [root, open, close, align, width]);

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

type MenuLabel = {
  label: ReactNode;
  danger?: boolean;
  icon?: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  disabledReason?: string;
  selected?: boolean;
};
type MenuCommand = MenuLabel & { onSelect: () => void; submenu?: never };
export type MenuItem = MenuCommand | (MenuLabel & { submenu: MenuCommand[]; onSelect?: never });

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
  const id = useId();
  const [parent, setParent] = useState<number | null>(null);
  const returnTo = useRef<number | null>(null);
  const submenu = parent === null ? undefined : items[parent]?.submenu;
  const level = submenu ?? items;
  const enabled = () => Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []);
  useEffect(() => {
    if (autoFocus || parent !== null || returnTo.current !== null) {
      const target = returnTo.current === null
        ? enabled()[parent === null ? 0 : 1]
        : ref.current?.querySelector<HTMLButtonElement>(`[data-menu-index="${returnTo.current}"]:not(:disabled)`);
      (target ?? enabled()[0])?.focus({ preventScroll: true });
      returnTo.current = null;
    }
  }, [autoFocus, parent]);
  function back() {
    returnTo.current = parent;
    setParent(null);
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (submenu && (e.key === "Escape" || e.key === "ArrowLeft")) {
      e.preventDefault();
      back();
      return;
    }
    if (e.key === "ArrowRight" && document.activeElement instanceof HTMLButtonElement && document.activeElement.hasAttribute("data-menu-submenu")) {
      e.preventDefault();
      document.activeElement.click();
      return;
    }
    const list = enabled();
    if (list.length === 0) return;
    const i = list.findIndex((item) => item === document.activeElement);
    let n = -1;
    if (e.key === "ArrowDown") n = (i + 1) % list.length;
    else if (e.key === "ArrowUp") n = (i - 1 + list.length) % list.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = list.length - 1;
    if (n >= 0) {
      e.preventDefault();
      list[n].focus({ preventScroll: true });
      const box = ref.current?.closest<HTMLElement>(`.${s.panel}`);
      if (box) reveal(box, list[n]);
    }
  }
  return (
    <ul className={s.menu} role="menu" ref={ref} onKeyDown={onKeyDown}>
      {submenu && (
        <li role="none">
          <button type="button" role="menuitem" className={s.item} onClick={back}><ChevronLeft aria-hidden /><span className={s.itemLabel}>Quay lại</span></button>
        </li>
      )}
      {level.map((it, i) => (
        <li key={i} role="none">
          <button
            type="button"
            role={it.selected === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={it.selected}
            disabled={it.disabled}
            aria-disabled={it.disabledReason ? true : undefined}
            aria-label={it.disabledReason && typeof it.label === "string" ? it.label : undefined}
            aria-describedby={it.disabledReason ? `${id}-${i}` : undefined}
            aria-haspopup={it.submenu ? "menu" : undefined}
            data-menu-index={i}
            data-menu-submenu={it.submenu ? "" : undefined}
            className={[s.item, it.danger ? s.danger : "", it.selected ? s.picked : ""].join(" ")}
            onClick={() => {
              if (it.disabledReason) return;
              if (it.submenu) setParent(i);
              else {
                it.onSelect();
                onPicked?.();
              }
            }}
          >
            {it.icon}
            <span className={s.itemLabel}>
              {it.label}
              {it.disabledReason && <span id={`${id}-${i}`} className={s.disabledReason}>{it.disabledReason}</span>}
            </span>
            {it.hint && <span className={s.hint}>{it.hint}</span>}
            {it.selected && <Check className={s.tick} aria-hidden />}
            {it.submenu && <ChevronRight aria-hidden />}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MenuDivider() {
  return <hr className={s.divider} />;
}
