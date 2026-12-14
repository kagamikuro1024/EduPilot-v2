"use client";

import { observeWindowOffset, useVirtualizer, useWindowVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from "react";
import { useMinWidth } from "@/shared/lib/useMinWidth";
import { useScrollRow } from "@/shared/lib/useScrollRow";
import type { Column, VirtualProps } from "./DataTable";
import { InlineNotice } from "./Feedback";
import { followRow, MobileRow, primaryColumn, RowChevron, RowTarget } from "./TableRow";
import s from "./DataTable.module.css";

const ROW_H = 48; // 44–52 px (US-PU-02 AC5)
const LOAD_AHEAD = 6; // còn ≤ 6 dòng tới đáy thì xin trang kế

/**
 * Bảng ảo hoá cho danh sách dài (1.000+ dòng): chỉ dựng dòng nhìn thấy (+ đệm), tiêu đề dính, bàn phím ↑ ↓ Home End,
 * Enter kích hoạt, Esc thoát; phân trang con trỏ qua `pagination` (mỗi con trỏ xin đúng một lần).
 * Nạp lười từ DataTable (react-virtual không vào gói của route không dùng bảng dài).
 */
export default function VirtualTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  canOpenRow,
  rowHref,
  rowLabel,
  chevron,
  dense,
  mobile,
  activeKey,
  caption,
  height,
  cellNav,
  rowAttrs,
  pagination,
}: VirtualProps<T>) {
  const parentRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLElement | null>(null);
  const setBody = useCallback((node: HTMLElement | null) => { bodyRef.current = node; }, []);
  const local = height != null;
  const wide = useMinWidth(720);
  const list = !local && mobile === "list" && !wide;
  const primary = primaryColumn(columns);
  useScrollRow(parentRef, list ? 0 : columns.length + rows.length);
  const [cursorIdx, setCursorIdx] = useState(-1);
  const [margin, setMargin] = useState(0);
  useLayoutEffect(() => {
    if (local || !bodyRef.current) return;
    const body = bodyRef.current;
    const measure = () => setMargin(body.getBoundingClientRect().top + window.scrollY);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    if (parentRef.current) observer.observe(parentRef.current);
    return () => observer.disconnect();
  }, [local, list]);
  const requested = useRef<string | null>(null);
  const footer = Boolean(pagination && (pagination.nextCursor !== null || pagination.error));
  const count = rows.length;
  const estimateSize = () => list ? 82 : dense ? 44 : ROW_H;
  const getItemKey = useCallback((index: number) => rowKey(rows[index]), [rowKey, rows]);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack trả hàm không tự memo được
  const localRows = useVirtualizer({ count, enabled: local, getScrollElement: () => parentRef.current, estimateSize, overscan: 8, getItemKey });
  const windowRows = useWindowVirtualizer({
    count, enabled: !local, estimateSize, overscan: 6, getItemKey, scrollMargin: margin,
    // Giữ phần lẻ của chiều cao mục để tổng đệm không lớn hơn danh sách thật.
    measureElement: list ? (el, entry) => entry?.borderBoxSize?.[0]?.blockSize ?? el.getBoundingClientRect().height : undefined,
    observeElementOffset(instance, onOffset) {
      // Có thể đã cuộn trong lúc bảng nạp lười. Đồng bộ offset khi gắn, trước khi TanStack ghi lại offset đã đọc lúc render.
      onOffset(window.scrollY, false);
      return observeWindowOffset(instance, onOffset);
    },
  });
  const v = local ? localRows : windowRows;
  const previousList = useRef(list);
  useLayoutEffect(() => {
    if (list === previousList.current) return;
    previousList.current = list;
    v.measure(); // Số đo của dòng bảng không dùng lại cho mục danh sách, và ngược lại.
  }, [list, v]);
  const origin = local ? 0 : margin;
  const items = v.getVirtualItems();
  const totalHeight = v.getTotalSize();
  const padTop = items.length ? items[0].start - origin : 0;
  const padBottom = items.length ? totalHeight - (items[items.length - 1].end - origin) : totalHeight;
  const scroll = v.scrollOffset ?? 0;
  const viewport = v.scrollRect?.height ?? 0;
  const nearEnd = items.some((item) =>
    item.index >= count - LOAD_AHEAD && item.start < scroll + viewport && item.end > scroll
  );

  // Xin trang kế đúng một lần cho mỗi con trỏ (cuộn nhanh không gọi trùng).
  const next = pagination?.nextCursor ?? null;
  useEffect(() => {
    if (!pagination || next === null || pagination.loading || pagination.error) return;
    if (nearEnd && requested.current !== next) {
      requested.current = next;
      pagination.onLoadMore(next);
    }
  }, [nearEnd, next, pagination]);

  // Di chuyển ô nhập (Enter / Tab): dòng đích có thể đang ngoài cửa sổ ảo → cuộn tới rồi lấy focus sau khi dựng.
  const pendingFocus = useRef<{ idx: number; col: string } | null>(null);
  const skipBlur = useRef(false); // Esc hoàn tác: rời ô sau đó không được lưu lại nháp vừa bỏ
  const [, bump] = useState(0);
  const [focused, setFocused] = useState<string | null>(null); // ô đang focus hiện giá trị gốc, ô khác hiện `display`
  useLayoutEffect(() => {
    if (focused) parentRef.current?.querySelector<HTMLInputElement>(`input[data-cell="${CSS.escape(focused)}"]`)?.select();
  }, [focused]);
  useEffect(() => {
    const p = pendingFocus.current;
    if (!p || !cellNav) return;
    const row = rows[p.idx];
    if (!row) { pendingFocus.current = null; return; }
    const el = parentRef.current?.querySelector<HTMLInputElement>(`input[data-cell="${CSS.escape(`${rowKey(row)}:${p.col}`)}"]`);
    if (el) { pendingFocus.current = null; el.focus(); el.select(); }
  });
  const editableCols = columns.filter((c) => c.cell);
  function focusCell(idx: number, col: string) {
    pendingFocus.current = { idx, col };
    v.scrollToIndex(idx, { align: "auto" });
    bump((n) => n + 1);
  }
  const wanted = cellNav?.focus;
  const doneFocus = useRef(0);
  useEffect(() => {
    if (!wanted || doneFocus.current === wanted.n) return;
    const idx = rows.findIndex((r) => rowKey(r) === wanted.rowKey);
    if (idx < 0) return; // dòng chưa nạp: chạy lại khi `rows` đổi
    doneFocus.current = wanted.n;
    pendingFocus.current = { idx, col: wanted.col };
    v.scrollToIndex(idx, { align: "center" });
    bump((n) => n + 1);
  }, [wanted, rows, rowKey, v]);
  function cellKey(e: KeyboardEvent<HTMLInputElement>, row: T, rowIdx: number, col: Column<T>) {
    if (!cellNav) return;
    const text = e.currentTarget.value;
    const next = (dir: 1 | -1) => {
      const at = editableCols.findIndex((c) => c.key === col.key);
      for (let i = at + dir; i >= 0 && i < editableCols.length; i += dir) {
        const c = editableCols[i];
        if (c.cell?.editable(row)) return c.key;
      }
      return null;
    };
    if (e.key === "Enter") {
      e.preventDefault();
      cellNav.onCommit(row, col.key, text, "down");
      if (rowIdx + 1 < count) focusCell(rowIdx + 1, col.key);
    } else if (e.key === "Tab" && !e.shiftKey) {
      const to = next(1);
      cellNav.onCommit(row, col.key, text, "right");
      if (to) { e.preventDefault(); focusCell(rowIdx, to); }
    } else if (e.key === "Tab" && e.shiftKey) {
      const to = next(-1);
      cellNav.onCommit(row, col.key, text, "stay");
      if (to) { e.preventDefault(); focusCell(rowIdx, to); }
    } else if (e.key === "Escape") {
      e.preventDefault();
      cellNav.onDraft(`${rowKey(row)}:${col.key}`, null);
      skipBlur.current = true;
      e.currentTarget.blur();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const to = rowIdx + (e.key === "ArrowDown" ? 1 : -1);
      if (to >= 0 && to < count) focusCell(to, col.key);
    }
  }

  const activeIdx = activeKey !== undefined ? rows.findIndex((r) => rowKey(r) === activeKey) : cursorIdx;
  // aria-activedescendant chỉ được trỏ tới dòng ĐANG có trong DOM: dòng ngoài cửa sổ ảo thì bỏ thuộc tính (scrollToIndex dựng dòng đó ngay sau phím).
  const activeRendered = activeIdx >= 0 && items.some((it) => it.index === activeIdx);

  // Back giữ vị trí của dòng có kích thước đã đo, không giữ pixel tuyệt đối của các dòng ước lượng.
  const findAnchorIndex = useEffectEvent((key: string) => rows.findIndex((row) => rowKey(row) === key));
  useLayoutEffect(() => {
    if (local) return;
    const history = window.history;
    const { eduTableAnchor: anchor, ...state } = (history.state ?? {}) as {
      eduTableAnchor?: { caption: string; url: string; key: string; top: number; documentStart: number };
    };
    if (anchor?.caption !== caption || anchor.url !== window.location.href) return;
    history.replaceState(state, ""); // tiêu thụ đúng một lần, kể cả khi dòng đã bị xoá
    if (anchor.documentStart !== performance.timeOrigin) return;
    const index = findAnchorIndex(anchor.key);
    if (index < 0) return;
    const { top } = anchor;
    const cancel = new AbortController();
    const options = { capture: true, passive: true, signal: cancel.signal };
    let remaining = 12;
    let stable = false;
    const selector = `[id="${CSS.escape(`vt-${anchor.key}`)}"]`;
    let frame = requestAnimationFrame(restore);
    function stop() {
      cancel.abort();
      cancelAnimationFrame(frame);
    }
    for (const event of ["wheel", "touchstart", "pointerdown"]) window.addEventListener(event, stop, options);
    window.addEventListener("keydown", (e) => {
      if ([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"].includes(e.key)) stop();
    }, options);
    function restore() {
      const current = bodyRef.current?.querySelector(selector)?.getBoundingClientRect().top;
      const offset = current === undefined ? v.getOffsetForIndex(index, "start")?.[0] : window.scrollY + current;
      const settled = current !== undefined && Math.abs(current - top) <= 1;
      if ((settled && stable) || --remaining === 0) { stop(); return; }
      stable = settled;
      if (!settled && offset !== undefined) window.scrollTo({ top: offset - top, behavior: "instant" });
      // Cửa sổ ảo đo lại các dòng mới sau cuộn; căn lại sau lần đo cuối.
      if (!cancel.signal.aborted) frame = requestAnimationFrame(restore);
    }
    return stop;
  }, [caption, local, v]);

  function rememberRow(key: string, index: number) {
    const el = bodyRef.current?.querySelector(`[data-index="${index}"]`);
    if (el) window.history.replaceState({ ...window.history.state, eduTableAnchor: {
      caption, url: window.location.href, key, top: el.getBoundingClientRect().top, documentStart: performance.timeOrigin,
    } }, "");
  }

  const pendingRowFocus = useRef<number | null>(null);
  function focusRow(index: number) {
    const opener = bodyRef.current?.querySelector<HTMLElement>(`[data-index="${index}"] [data-row-target]`);
    pendingRowFocus.current = opener ? null : index;
    opener?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (pendingRowFocus.current !== null) focusRow(pendingRowFocus.current);
  });
  function onFocus(e: FocusEvent<HTMLElement>) {
    const row = (e.target as HTMLElement).closest("[data-row-target]")?.closest<HTMLElement>("[data-index]");
    if (row) {
      pendingRowFocus.current = null;
      setCursorIdx(Number(row.dataset.index));
    }
  }
  function navigateLocal(e: KeyboardEvent<HTMLElement>) {
    if (e.target !== e.currentTarget) return;
    const move = (i: number) => {
      const n = Math.max(0, Math.min(count - 1, i));
      setCursorIdx(n);
      v.scrollToIndex(n, { align: "auto" });
      e.preventDefault();
    };
    if (e.key === "ArrowDown") move(activeIdx + 1);
    else if (e.key === "ArrowUp") move(activeIdx < 0 ? 0 : activeIdx - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(count - 1);
    else if (e.key === "Enter" && activeIdx >= 0 && canOpenRow?.(rows[activeIdx]) !== false) {
      const href = rowHref?.(rows[activeIdx]);
      if (href) {
        parentRef.current?.querySelector<HTMLElement>(`[id="${CSS.escape(`vt-${rowKey(rows[activeIdx])}`)}"] [data-row-target]`)?.click();
      } else {
        onRowClick?.(rows[activeIdx]);
      }
      e.preventDefault();
    } else if (e.key === "Escape") {
      setCursorIdx(-1);
      e.currentTarget.blur();
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (local) { navigateLocal(e); return; }
    const opener = (e.target as HTMLElement).closest<HTMLElement>("[data-row-target]");
    const onGrid = e.target === e.currentTarget;
    if ((!opener && !onGrid) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const index = onGrid ? activeIdx : Number(opener?.closest<HTMLElement>("[data-index]")?.dataset.index);
    const move = (i: number, step: 1 | -1) => {
      e.preventDefault();
      for (let n = i; n >= 0 && n < count; n += step) {
        const row = rows[n];
        if (canOpenRow?.(row) === false || (!onRowClick && !rowHref?.(row))) continue;
        const element = bodyRef.current?.querySelector<HTMLElement>(`[data-index="${n}"]`);
        const bounds = element?.getBoundingClientRect();
        if (!bounds || bounds.top < 0 || bounds.bottom > window.innerHeight) {
          // Căn giữa dòng, không dùng "end" của bộ cuộn vì cuối trang có thể nằm sau bảng.
          v.scrollToIndex(n, { align: "center" });
        }
        if (onGrid) setCursorIdx(n);
        else focusRow(n);
        return;
      }
    };
    if (e.key === "ArrowDown") move(index + 1, 1);
    else if (e.key === "ArrowUp") move(index < 0 ? 0 : index - 1, -1);
    else if (e.key === "Home") move(0, 1);
    else if (e.key === "End") move(count - 1, -1);
    else if (e.key === "Enter" && onGrid && index >= 0) {
      bodyRef.current?.querySelector<HTMLElement>(`[data-index="${index}"] [data-row-target]`)?.click();
      e.preventDefault();
    } else if (e.key === "Escape") {
      pendingRowFocus.current = null;
      setCursorIdx(-1);
      (opener ?? e.currentTarget).blur();
    }
  }

  const nextPage = pagination?.error ? (
    <InlineNotice tone="danger" compact action={
      <button type="button" className={s.retry} onClick={() => next !== null && pagination.onLoadMore(next)}>Thử lại</button>
    }>{pagination.error}</InlineNotice>
  ) : (
    <span className={pagination?.loading ? s.skBar : s.skIdle} aria-label={pagination?.loading ? "Đang tải thêm" : undefined} />
  );

  if (list) return (
    <div ref={parentRef} style={{ minHeight: totalHeight }} data-part="virtual-page">
      <ul ref={setBody} className={s.list} aria-label={caption} onKeyDown={onKeyDown} onFocus={onFocus}>
        {padTop > 0 && <li aria-hidden style={{ height: padTop }} />}
        {items.map((it) => {
          const row = rows[it.index];
          const key = rowKey(row);
          const allowed = canOpenRow?.(row) !== false;
          const href = allowed ? rowHref?.(row) : undefined;
          const run = allowed && onRowClick ? () => onRowClick(row) : undefined;
          return <li ref={windowRows.measureElement} id={`vt-${key}`} key={key} data-index={it.index} {...rowAttrs?.(row)} aria-current={it.index === activeIdx ? "true" : undefined}
            onClick={href || run ? followRow : undefined}
            className={[s.item, it.index === activeIdx ? s.itemActive : "", href || run ? s.clickable : ""].join(" ")}>
            <MobileRow row={row} columns={columns} href={href} run={run} beforeNavigate={href ? () => rememberRow(key, it.index) : undefined} chevron={chevron} label={rowLabel?.(row)} />
          </li>;
        })}
        {padBottom > 0 && <li aria-hidden style={{ height: padBottom }} />}
        {footer && <li data-part="load-more" className={s.footCell} aria-busy={pagination?.loading || undefined}>{nextPage}</li>}
      </ul>
    </div>
  );

  const span = columns.length;
  const spacer = (h: number, key: string) =>
    h > 0 ? (
      <tr key={key} aria-hidden style={{ height: h }}>
        <td colSpan={span} className={s.spacer} />
      </tr>
    ) : null;

  return (
    // Giữ chiều cao khi thay dòng đệm: WebKit có thể tính lại trần cuộn giữa hai lượt cập nhật bảng.
    <div ref={parentRef} className={local ? s.vscroll : s.scroll} style={local ? ({ "--vh": `${height}px` } as CSSProperties) : { minHeight: totalHeight }} data-part={local ? "virtual-scroll" : "virtual-page"}>
      <table
        className={[s.table, s.virtual, dense ? s.dense : ""].join(" ")}
        role="grid"
        tabIndex={local ? 0 : -1}
        aria-rowcount={count + 1 + (footer ? 1 : 0)}
        aria-activedescendant={activeRendered ? `vt-${rowKey(rows[activeIdx])}` : undefined}
        onKeyDown={onKeyDown}
        onFocus={local ? undefined : onFocus}
      >
        <caption className="ep-sr-only">{caption}</caption>
        <thead>
          <tr aria-rowindex={1}>
            {columns.map((c) => (
              <th key={c.key} scope="col" data-part={c.part} style={{ "--w": c.width, "--wm": c.mobileWidth ?? c.width, textAlign: c.align === "end" ? "right" : c.align === "center" ? "center" : "left" } as CSSProperties} className={[s.th, c.frozen ? s.frozen : ""].join(" ")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={setBody}>
          {spacer(padTop, "pt")}
          {items.map((it) => {
            const row = rows[it.index];
            const key = rowKey(row);
            const on = it.index === activeIdx;
            const allowed = canOpenRow?.(row) !== false;
            const href = allowed ? rowHref?.(row) : undefined;
            const run = allowed && onRowClick ? () => onRowClick(row) : undefined;
            const clickable = Boolean(href || run);
            return (
              <tr
                key={key}
                id={`vt-${key}`}
                data-index={it.index}
                aria-rowindex={it.index + 2}
                ref={local ? undefined : windowRows.measureElement}
                className={[clickable ? s.clickable : "", on ? s.active : ""].join(" ")}
                aria-current={on ? "true" : undefined}
                {...rowAttrs?.(row)}
                onClick={!clickable ? undefined : local ? () => { setCursorIdx(it.index); run?.(); } : followRow}
              >
                {columns.map((c) => {
                  const edit = cellNav && c.cell?.editable(row);
                  const ck = `${key}:${c.key}`;
                  return (
                    <td key={c.key} data-part={c.part} className={c.frozen ? s.frozen : undefined} style={{ textAlign: c.align === "end" ? "right" : c.align === "center" ? "center" : "left" }}>
                      {edit && c.cell ? (
                        <span className={s.cellBox}>
                          <input
                            className={[s.cellInput, cellNav.saved?.has(ck) ? "ep-saved ep-motion-safe" : ""].join(" ")}
                            data-cell={ck}
                            inputMode="decimal"
                            aria-label={c.cell.label(row)}
                            aria-invalid={c.cell.invalid?.(row) ? true : undefined}
                            value={cellNav.drafts.get(ck) ?? (focused === ck || !c.cell.display ? c.cell.value(row) : c.cell.display(row))}
                            onChange={(e) => cellNav.onDraft(ck, e.target.value)}
                            onFocus={() => setFocused(ck)}
                            onBlur={(e) => {
                              setFocused(null);
                              if (skipBlur.current) {
                                skipBlur.current = false;
                                return;
                              }
                              if (cellNav.drafts.has(ck)) cellNav.onCommit(row, c.key, e.currentTarget.value, "stay");
                            }}
                            onKeyDown={(e) => cellKey(e, row, it.index, c)}
                          />
                          {c.cell.status?.(row)}
                        </span>
                      ) : !local && c === primary ? (
                        <RowTarget href={href} run={run} beforeNavigate={href ? () => rememberRow(key, it.index) : undefined} label={rowLabel?.(row)}>{c.render(row)}</RowTarget>
                      ) : c.render(row)}
                      {!local && c === columns.at(-1) && clickable && chevron && <RowChevron />}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {spacer(padBottom, "pb")}
          {footer && (
            <tr data-part="load-more" aria-rowindex={count + 2} aria-busy={pagination?.loading || undefined}>
              <td colSpan={span} className={s.footCell}>{nextPage}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
