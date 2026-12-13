"use client";

import { lazy, Suspense, useRef, type CSSProperties, type ReactNode } from "react";
import { useScrollRow } from "@/shared/lib/useScrollRow";
import { Button } from "./Button";
import { followRow, MobileRow, primaryColumn, RowChevron, RowTarget } from "./TableRow";
import s from "./DataTable.module.css";

export type VirtualProps<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  canOpenRow?: (row: T) => boolean;
  rowHref?: (row: T) => string | undefined;
  rowLabel?: (row: T) => string;
  chevron: boolean;
  dense?: boolean;
  mobile: "list" | "scroll";
  activeKey?: string;
  caption: string;
  height?: number;
  cellNav?: CellNav<T>;
  rowAttrs?: (row: T) => Record<string, string>;
  pagination?: Pagination;
};
// Nạp lười (react-virtual không vào gói của route không dùng bảng dài). lazy làm mất tham số kiểu generic → ép lại chữ ký.
const VirtualTable = lazy(() => import("./DataTableVirtual")) as unknown as <T>(props: VirtualProps<T>) => ReactNode;

/** Ô số kèm đơn vị («436 ms», «Bật ở 1/2 lớp»): chuỗi / số ngắn có chữ số thì không xuống dòng (một chỗ cho mọi bảng). */
const isShortNumeric = (v: unknown) => (typeof v === "number" || (typeof v === "string" && v.length <= 24 && /\d/.test(v)));

/** Phân trang con trỏ: bảng ảo hoá tự nạp khi cuộn tới đáy (đúng MỘT lần mỗi con trỏ), bảng thường có nút «Tải thêm»; `nextCursor: null` = hết. */
export type Pagination = {
  nextCursor: string | null;
  onLoadMore: (cursor: string) => void;
  loading?: boolean;
  /** lỗi tải trang kế: hiện ở đáy kèm `Thử lại`, KHÔNG xoá các dòng đã có */
  error?: ReactNode;
};

export type Column<T> = {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  align?: "start" | "end" | "center";
  width?: string;
  /** cột cố định bên trái khi cuộn ngang (tên sinh viên…) */
  frozen?: boolean;
  /** bề rộng ở màn < 720px (chế độ bảng cuộn); mặc định = `width`. Không cột nào bị ẩn: cột thừa cuộn ngang hoặc thành dòng phụ. */
  /** không xuống dòng (ngày giờ, số): giữ hàng 48 | 44 */
  nowrap?: boolean;
  mobileWidth?: string;
  /** Mặc định lấy tiêu đề cột dạng chữ làm nhãn; "" bỏ nhãn khi giá trị tự rõ. */
  mobileLabel?: string;
  /** cột chính của chế độ danh sách (in đậm, dòng đầu); mặc định cột `frozen` hoặc cột đầu tiên */
  primary?: boolean;
  /** móc đo dev: `data-part` đặt lên ô tiêu đề của cột (vd. `col-qt`, `col-status`) */
  part?: string;
  /** ô sửa được kiểu bảng tính (chỉ bảng ảo hoá có `cellNav`): ô không sửa được dùng `render` */
  cell?: {
    editable: (row: T) => boolean;
    /** giá trị hiện có của máy chủ (chuỗi hiển thị) */
    value: (row: T) => string;
    /** chữ hiện khi ô không focus (vd. đệm 0 tới số chữ số của cột); focus thì hiện `value` */
    display?: (row: T) => string;
    /** nhãn trợ năng của ô nhập */
    label: (row: T) => string;
    /** nhãn ngắn cạnh ô: "Chưa lưu", "…" */
    status?: (row: T) => ReactNode;
    /** ô đang có lỗi: viền đỏ, `aria-invalid` */
    invalid?: (row: T) => boolean;
  };
};

/** Chế độ ô của bảng ảo hoá (sổ điểm): nháp đang gõ nằm NGOÀI DOM (`drafts`) nên dòng cuộn ra khỏi cửa sổ không mất chữ. */
export type CellNav<T> = {
  drafts: ReadonlyMap<string, string>;
  onDraft: (key: string, text: string | null) => void;
  /** `Enter` → "down", `Tab` → "right", rời ô → "stay". Hàm tự kiểm tra và lưu; bảng chỉ di chuyển ô nhập. */
  onCommit: (row: T, colKey: string, text: string, move: "down" | "right" | "stay") => void;
  /** yêu cầu đưa focus tới một ô (vd. từ danh sách sinh viên thiếu điểm); `n` tăng mỗi lần yêu cầu, dòng chưa nạp thì chờ tới khi có */
  focus?: { rowKey: string; col: string; n: number };
  /** ô vừa lưu xong (`rowKey:col`): nháy nền xanh nhạt 200 ms, không toast */
  saved?: ReadonlySet<string>;
};

/**
 * Bảng so sánh: header dính, hàng 44–52px, không kẻ dọc (DESIGN.md §10.4).
 * `rowHref` đặt liên kết ở cột chính; `onRowClick` đặt nút mở ngăn kéo hoặc phần tại chỗ.
 *
 * Dưới 720px (`mobile`):
 *  - "list" (mặc định): mỗi hàng thành mục danh sách — cột chính đậm, siêu dữ liệu cách nhau bằng « · ».
 *    `mobileRow` thay hẳn nội dung mục (dùng khi hàng có điều khiển riêng như điểm danh).
 *  - "scroll": giữ bảng, cuộn ngang trong vùng `data-scroll-x`, cột `frozen` dính trái (sổ điểm — cần so cột).
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowHref,
  onRowClick,
  canOpenRow,
  rowLabel,
  activeKey,
  caption,
  empty,
  filtered,
  chevron = true,
  selection,
  dense,
  mobile = "list",
  mobileRow,
  scrollHint = "Vuốt ngang để xem thêm",
  rowAttrs,
  virtual,
  stickyHeight,
  cellNav,
  pagination,
  loading,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowHref?: (row: T) => string | undefined;
  onRowClick?: (row: T) => void;
  /** Trả false cho hàng không có đích (vd. chưa có bài làm để mở). */
  canOpenRow?: (row: T) => boolean;
  rowLabel?: (row: T) => string;
  chevron?: boolean;
  activeKey?: string;
  caption: string;
  empty?: ReactNode;
  filtered?: boolean;
  selection?: { selected: Set<string>; onChange: (next: Set<string>) => void };
  dense?: boolean;
  mobile?: "list" | "scroll";
  mobileRow?: (row: T) => ReactNode;
  /** dòng gợi ý cuộn ngang, chỉ hiện dưới 720px ở chế độ `scroll` (03-AC7) */
  scrollHint?: ReactNode;
  /** móc đo dev trên `<tr>` (vd. `{ "data-part": "student-row", "data-student-id": id }`) — chỉ ở hàng bảng để không đếm đôi với chế độ danh sách */
  rowAttrs?: (row: T) => Record<string, string>;
  /** Danh sách dài cuộn theo trang. `{ height }` dành cho khung cuộn riêng của Sổ điểm và kết quả thi trước PR-10a. */
  virtual?: true | { height: number };
  /** bảng thường (không ảo hoá) cao tối đa `stickyHeight` (vd. `calc(100dvh - 14rem)`): một vùng cuộn, tiêu đề cột và cột cố định dính trong vùng đó (chỉ bảng; danh sách ở điện thoại không đổi) */
  stickyHeight?: string;
  /** chỉ với `virtual`: ô sửa được (Tab sang ô kế, Enter xuống ô dưới, Esc hoàn tác) — TLR-12 */
  cellNav?: CellNav<T>;
  pagination?: Pagination;
  /** đang tải: giữ tiêu đề cột thật + từng ấy dòng khung xương cao đúng bằng dòng thật (CLS ≈ 0), aria-busy */
  loading?: number;
}) {
  const primary = primaryColumn(columns);
  const scrollRef = useRef<HTMLDivElement>(null);
  // bảng rộng hơn khung (ví dụ 720 px có thanh bên) cuộn ngang được và nói rõ: data-scroll-x + mép mờ
  useScrollRow(scrollRef, columns.length + rows.length);
  const allSelected = selection && rows.length > 0 && rows.every((r) => selection.selected.has(rowKey(r)));

  function toggle(key: string) {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    selection.onChange(next);
  }

  if (rows.length === 0 && empty && !loading && !filtered) return <div className={s.empty}>{empty}</div>;

  if (virtual) {
    const height = typeof virtual === "object" ? virtual.height : undefined;
    const fallback = height != null
      ? <div aria-busy="true" className={s.vscroll} style={{ "--vh": `${height}px` } as CSSProperties} />
      : <div aria-busy="true" className={[s.vfallback, dense ? s.dense : "", mobile === "list" ? s.listFallback : ""].join(" ")} style={{ "--rows": rows.length } as CSSProperties} />;
    return (
      <div className={s.root}>
        <Suspense fallback={fallback}>
          <VirtualTable columns={columns} rows={rows} rowKey={rowKey} rowHref={rowHref} onRowClick={onRowClick} canOpenRow={canOpenRow} rowLabel={rowLabel} chevron={chevron} dense={dense} mobile={mobile} activeKey={activeKey} caption={caption} height={height} cellNav={cellNav} rowAttrs={rowAttrs} pagination={pagination} />
        </Suspense>
        {rows.length === 0 && empty && <div className={s.empty}>{empty}</div>}
      </div>
    );
  }

  return (
    <div className={s.root}>
      {mobile === "scroll" && scrollHint && <p className={s.scrollHint}>{scrollHint}</p>}
      <div className={[s.scroll, mobile === "list" ? s.tableOnly : ""].join(" ")} ref={scrollRef} aria-busy={loading ? true : undefined} data-sticky={stickyHeight ? "" : undefined} style={stickyHeight ? ({ "--sh": stickyHeight } as CSSProperties) : undefined}>
      <table className={[s.table, dense ? s.dense : ""].join(" ")}>
        <caption className="ep-sr-only">{caption}</caption>
        <thead>
          <tr>
            {selection && (
              <th className={s.checkCol} scope="col">
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả"
                  checked={Boolean(allSelected)}
                  onChange={() => selection.onChange(allSelected ? new Set() : new Set(rows.map(rowKey)))}
                />
              </th>
            )}
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                style={{ "--w": c.width, "--wm": c.mobileWidth ?? c.width, ...(c.primary ? { minWidth: 160 } : {}), textAlign: c.align === "end" ? "right" : c.align === "center" ? "center" : "left" } as CSSProperties}
                className={[s.th, c.frozen ? s.frozen : ""].join(" ")}
                data-part={c.part}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            Array.from({ length: loading }, (_, i) => (
              <tr key={`sk-${i}`} aria-hidden>
                {selection && <td className={s.checkCol} />}
                {columns.map((c) => (
                  <td key={c.key}>
                    <span className={s.skCell} />
                  </td>
                ))}
              </tr>
            ))
          ) : rows.map((row) => {
            const key = rowKey(row);
            const allowed = canOpenRow?.(row) !== false;
            const href = allowed ? rowHref?.(row) : undefined;
            const run = allowed && onRowClick ? () => onRowClick(row) : undefined;
            const clickable = Boolean(href || run);
            return (
              <tr
                key={key}
                className={[clickable ? s.clickable : "", key === activeKey || selection?.selected.has(key) ? s.active : ""].join(" ")}
                aria-current={key === activeKey ? "true" : undefined}
                onClick={clickable ? followRow : undefined}
                {...rowAttrs?.(row)}
              >
                {selection && (
                  <td className={s.checkCol}>
                    <label className={s.checkTarget}>
                      <input type="checkbox" aria-label="Chọn hàng" checked={selection.selected.has(key)} onChange={() => toggle(key)} />
                    </label>
                  </td>
                )}
                {columns.map((c) => {
                  const v = c.render(row);
                  return (
                    <td
                      key={c.key}
                      style={{ textAlign: c.align === "end" ? "right" : c.align === "center" ? "center" : "left" }}
                      className={[c.frozen ? s.frozen : "", c.nowrap || isShortNumeric(v) ? s.nowrap : ""].filter(Boolean).join(" ") || undefined}
                      data-part={c.part}
                    >
                      {c === primary ? <RowTarget href={href} run={run} label={rowLabel?.(row)}>{v}</RowTarget> : v}
                      {c === columns.at(-1) && clickable && chevron && <RowChevron />}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      {mobile === "list" && !loading && (
        <ul className={s.list} aria-label={caption}>
          {rows.map((row) => {
            const key = rowKey(row);
            const allowed = canOpenRow?.(row) !== false;
            const href = allowed ? rowHref?.(row) : undefined;
            const run = allowed && onRowClick ? () => onRowClick(row) : undefined;
            return (
              <li key={key} aria-current={key === activeKey ? "true" : undefined} className={[s.item, selection ? s.itemSelectable : "", key === activeKey ? s.itemActive : "", href || run ? s.clickable : ""].join(" ")}>
                {selection && (
                  <label className={s.itemCheck}>
                    <input type="checkbox" aria-label="Chọn hàng" checked={selection.selected.has(key)} onChange={() => toggle(key)} />
                  </label>
                )}
                <MobileRow row={row} columns={columns} href={href} run={run} chevron={chevron} extra={mobileRow?.(row)} label={rowLabel?.(row)} />
              </li>
            );
          })}
        </ul>
      )}
      {rows.length === 0 && empty && <div className={s.empty}>{empty}</div>}
      {!loading && pagination && pagination.nextCursor !== null && (
        <div className={s.more} data-part="load-more">
          {pagination.error && <span role="alert">{pagination.error}</span>}
          <Button onClick={() => pagination.nextCursor !== null && pagination.onLoadMore(pagination.nextCursor)} loading={pagination.loading ?? false}>{pagination.error ? "Thử lại" : "Tải thêm"}</Button>
        </div>
      )}
    </div>
  );
}
