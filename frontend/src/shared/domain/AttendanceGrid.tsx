"use client";

import { useState, type FocusEvent, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { DataTable, Kbd, StatusText, type Column } from "@/shared/ui";
import s from "./AttendanceGrid.module.css";

export type AttendanceStatus = "PRESENT" | "LATE" | "EXCUSED" | "ABSENT";
export const ATTENDANCE_OPTIONS: Array<{ value: AttendanceStatus; label: string; key: string }> = [
  { value: "PRESENT", label: "Có mặt", key: "1" },
  { value: "LATE", label: "Muộn", key: "2" },
  { value: "EXCUSED", label: "Vắng phép", key: "3" },
  { value: "ABSENT", label: "Vắng", key: "4" },
];
/** "+2 · +0,25×2" (số lần · điểm cộng mỗi lần × số lần); chưa biết điểm cộng thì chỉ "+2". */
const speakText = (n: number, bonus?: string) => (bonus ? `+${n} · +${bonus}×${n}` : `+${n}`);
const labelOf = (v: AttendanceStatus | null) => (v === null ? "Chưa điểm danh" : (ATTENDANCE_OPTIONS.find((o) => o.value === v)?.label ?? v));

function CheckinMeta({ c }: { c: CheckinInfo }) {
  const shown = c.chips.slice(0, 2);
  const more = c.chips.length - shown.length;
  if (!c.at && shown.length === 0 && !c.review) return null;
  return (
    <span className="ep-meta" data-part="checkin-meta">
      {c.at && <span>Điểm danh lúc {c.at}</span>}
      {shown.map((x) => (
        <StatusText key={x.label} tone={x.tone === "warn" ? "amber" : "neutral"}> · {x.label}</StatusText>
      ))}
      {more > 0 && <span> · +{more}</span>}
      {c.review && (
        <>
          {" · "}
          <button type="button" onClick={c.review}>Đã xem</button>
        </>
      )}
    </span>
  );
}

/** Điểm danh bằng mã (DESIGN §14.8): thời điểm quét sớm nhất, nhãn cờ (≤ 2 rồi `+n`) và nút `Đã xem`. */
export type CheckinInfo = { at: string | null; chips: Array<{ label: string; tone: "warn" | "neutral" }>; review?: () => void };

export type AttendanceGridRow = {
  id: string;
  name: string;
  code: string;
  /** `null` = ô trống, chưa điểm danh (buổi có cửa sổ điểm danh bằng mã; không mặc định `Có mặt`) */
  status: AttendanceStatus | null;
  checkin?: CheckinInfo;
  speaks: number;
  /** vừa lưu xong: nháy nền xanh nhạt tại ô tên (US-UX91-04 AC7) */
  saved?: boolean;
  /** có khi người khác vừa đổi dòng này (409): hiện lựa chọn giữ / lấy ngay trên dòng */
  conflict?: { by: string; theirs: AttendanceStatus } | null;
};

/**
 * Lưới điểm danh (DESIGN §14.8): máy tính = bảng radio, phím `1`–`4` đặt trạng thái cho hàng đang chọn rồi xuống hàng kế (`Shift+1…4` giữ hàng), `↑`/`↓` đổi hàng, `P` ghi phát biểu;
 * điện thoại = danh sách hàng chỉ có chữ trạng thái, bấm hàng mở bốn lựa chọn ≥ 44 px ngay dưới hàng (đổi một người ≤ 2 chạm).
 */
export function AttendanceGrid({
  rows,
  caption,
  readOnly,
  speakBonus,
  onSet,
  onSpeak,
  onResolve,
}: {
  rows: AttendanceGridRow[];
  caption: string;
  readOnly?: boolean;
  /** điểm cộng mỗi lần phát biểu đọc từ công thức lớp, vd. "0,25"; chưa có công thức thì bỏ trống */
  speakBonus?: string;
  onSet: (id: string, status: AttendanceStatus) => void;
  onSpeak: (id: string) => void;
  onResolve?: (id: string, choice: "mine" | "theirs") => void;
}) {
  const [cursor, setCursor] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  function indexOf(target: HTMLElement) {
    const id = target.closest<HTMLElement>("[data-student-id]")?.dataset.studentId;
    return id ? rows.findIndex((r) => r.id === id) : -1;
  }

  function focusRow(grid: HTMLElement, i: number) {
    const row = rows[Math.max(0, Math.min(rows.length - 1, i))];
    if (!row) return;
    const selector = `[data-student-id="${CSS.escape(row.id)}"]`;
    const mobile = grid.querySelector<HTMLElement>(`${selector} [data-att-focus]`);
    const desktop = grid.querySelector<HTMLElement>(`${selector} input:checked`) ?? grid.querySelector<HTMLElement>(`${selector} input`);
    (mobile?.getClientRects().length ? mobile : desktop)?.focus({ preventScroll: true });
  }

  function onFocus(e: FocusEvent<HTMLElement>) {
    const grid = e.currentTarget;
    const target = e.target;
    const index = indexOf(target);
    if (index < 0) return;
    setCursor(index);
    requestAnimationFrame(() => {
      if (document.activeElement !== target) return;
      const dock = grid.closest("main")?.querySelector("[data-part=att-save-bar]");
      const bar = dock?.getBoundingClientRect().top ?? innerHeight;
      const topbar = document.querySelector("[data-part=topbar]")?.getBoundingClientRect().bottom ?? 0;
      const heading = grid.querySelector("th")?.getBoundingClientRect();
      const top = heading?.height && heading.top <= topbar + 1 ? Math.max(topbar, heading.bottom) : topbar;
      const box = target.getBoundingClientRect();
      if (box.bottom > bar) window.scrollBy({ top: box.bottom - bar + 4, behavior: "instant" });
      else if (box.top < top) window.scrollBy({ top: box.top - top - 4, behavior: "instant" });
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const focused = indexOf(e.target as HTMLElement);
    const index = focused < 0 ? Math.min(cursor, rows.length - 1) : focused;
    const row = rows[index];
    if (!row || readOnly || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      focusRow(e.currentTarget, index + (e.key === "ArrowDown" ? 1 : -1));
      return;
    }
    const digit = /^Digit([1-4])$/.exec(e.code)?.[1] ?? (/^[1-4]$/.test(e.key) ? e.key : undefined);
    const opt = ATTENDANCE_OPTIONS.find((o) => o.key === digit);
    if (opt) {
      e.preventDefault();
      onSet(row.id, opt.value);
      if (!e.shiftKey) focusRow(e.currentTarget, index + 1);
      return;
    }
    if (e.key.toLowerCase() === "p") {
      e.preventDefault();
      onSpeak(row.id);
    }
  }

  const resolve = (r: AttendanceGridRow) =>
    r.conflict && onResolve ? (
      <span className={s.choose} role="group" aria-label={`Xung đột ${r.name}`}>
        <span>{r.conflict.by} đã đánh {labelOf(r.conflict.theirs)}</span>
        <button type="button" onClick={() => onResolve(r.id, "mine")}>Giữ của tôi</button>
        <button type="button" onClick={() => onResolve(r.id, "theirs")}>Lấy của {r.conflict.by}</button>
      </span>
    ) : null;

  const columns: Column<AttendanceGridRow>[] = [
    {
      key: "name",
      header: "Sinh viên",
      frozen: true,
      width: "30%",
      render: (r) => (
        <span className={[s.name, r.saved ? "ep-saved ep-motion-safe" : ""].join(" ")}>
          <span className="ep-item-title">{r.name}</span>
          <span className="ep-meta">
            {r.code}
            {r.status !== "PRESENT" && <span className={s.statusText} data-status={r.status ?? "NONE"}> · {labelOf(r.status)}</span>}
          </span>
          {r.checkin && <CheckinMeta c={r.checkin} />}
          {resolve(r)}
        </span>
      ),
    },
    ...ATTENDANCE_OPTIONS.map<Column<AttendanceGridRow>>((o) => ({
      key: o.value,
      header: (
        <>
          {o.label} <Kbd>{o.key}</Kbd>
        </>
      ),
      align: "center",
      width: "12%",
      render: (r) => (
        <label className={s.cell}>
          <span className="ep-sr-only">{`${o.label} — ${r.name}`}</span>
          <input
            type="radio"
            name={`mark-${r.id}`}
            className={s.radio}
            data-status={o.value}
            disabled={readOnly}
            checked={r.status === o.value}
            onChange={() => onSet(r.id, o.value)}
          />
        </label>
      ),
    })),
    {
      key: "speak",
      header: (
        <>
          Phát biểu <Kbd>P</Kbd>
        </>
      ),
      align: "end",
      render: (r) => (
        <span className={s.speakCell}>
          {r.speaks > 0 && <span className={s.count} data-part="speak-count">{speakText(r.speaks, speakBonus)}</span>}
          <button type="button" className={s.speak} disabled={readOnly} onClick={() => onSpeak(r.id)} aria-label={`Ghi phát biểu · ${r.name}`} title="Ghi phát biểu (P)">
            <Plus aria-hidden />
          </button>
        </span>
      ),
    },
  ];

  return (
    <div className={s.grid} tabIndex={readOnly ? undefined : 0} onKeyDown={onKeyDown} onFocus={onFocus} aria-label="Bảng điểm danh — phím mũi tên chọn hàng, phím 1 đến 4 đánh dấu, phím P ghi phát biểu" data-part="attendance-grid">
      <DataTable
        caption={caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        activeKey={rows[cursor]?.id}
        rowAttrs={(r) => ({ "data-part": "student-row", "data-student-id": r.id })}
        mobileRow={(r) => {
          const expanded = open === r.id;
          const tone = r.status === "ABSENT" ? s.mStatusAbsent : r.status === "PRESENT" || r.status === null ? "" : s.mStatusOther;
          return (
            <div className={s.mRow} data-part="att-row" data-student-id={r.id}>
              <div className={s.mTop}>
                <button type="button" className={s.mHead} data-att-focus aria-expanded={expanded} onClick={() => setOpen(expanded ? null : r.id)} disabled={readOnly}>
                  <span className={[s.name, r.saved ? "ep-saved ep-motion-safe" : ""].join(" ")}>
                    <span className="ep-item-title">{r.name}</span>
                    <span className="ep-meta">{r.code}{r.speaks > 0 ? ` · ${speakText(r.speaks, speakBonus)}` : ""}</span>
                  </span>
                  <span className={`${s.mStatus} ${tone}`} data-part="att-status">{labelOf(r.status)}</span>
                </button>
                <button type="button" className={s.mPlus} disabled={readOnly} onClick={() => onSpeak(r.id)} aria-label={`Ghi phát biểu · ${r.name}`}>
                  <Plus aria-hidden />
                </button>
              </div>
              {resolve(r)}
              {r.checkin && <CheckinMeta c={r.checkin} />}
              {expanded && !readOnly && (
                <div className={s.mPanel}>
                  <div className={s.mMarks} role="radiogroup" aria-label={`Điểm danh ${r.name}`}>
                    {ATTENDANCE_OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={r.status === o.value}
                        data-status={o.value}
                        className={s.mMark}
                        onClick={(e) => {
                          onSet(r.id, o.value);
                          e.currentTarget.closest("[data-student-id]")?.querySelector<HTMLElement>("[data-att-focus]")?.focus({ preventScroll: true });
                          setOpen(null);
                        }}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        }}
      />
    </div>
  );
}
