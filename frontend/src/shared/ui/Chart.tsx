"use client";

import { useState, type ReactNode } from "react";
import s from "./Chart.module.css";

/**
 * Biểu đồ xu hướng gọn bằng SVG (DESIGN.md §14.25, 04-AC12): trục giá trị 3 mốc có số, mỗi điểm có
 * nhãn đọc được khi rê chuột và khi focus bàn phím, điểm cuối luôn ghi số, dưới biểu đồ là cao nhất / thấp nhất.
 */
export function TrendChart({
  points,
  label,
  format = (v) => String(v),
  height = 150,
  tone = "ink",
  goal,
  compact = false,
}: {
  points: Array<{ x: string; full?: string; y: number }>;
  label: string;
  format?: (v: number) => string;
  height?: number;
  tone?: "ink" | "red" | "green";
  goal?: { y: number; label: string };
  compact?: boolean;
}) {
  // Rời con trỏ sau khi chạm không được xoá lựa chọn hoặc focus bàn phím.
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const active = hovered ?? selected;
  const point = active === null ? undefined : points[active];
  // Nhãn mép căn vào trong: chừa nửa trục cho một nhãn giữa nếu chia đều được.
  const tickGap = Math.ceil((points.length - 1) / 2);
  const w = 560;
  const pad = { t: 18, r: 12, b: 24, l: 48 };
  const ys = points.map((p) => p.y).concat(goal ? [goal.y] : []);
  // trục giá trị bắt đầu từ 0 để ba mốc 0 · nửa max · max đọc được ngay
  const max = Math.max(1, ...ys);
  const x = (i: number) => pad.l + (i * (w - pad.l - pad.r)) / Math.max(1, points.length - 1);
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const hi = Math.max(...points.map((p) => p.y));
  const lo = Math.min(...points.map((p) => p.y));

  return (
    <figure className={s.figure}>
      <svg
        viewBox={`0 0 ${w} ${height}`}
        className={[s.svg, s[tone]].join(" ")}
        role="img"
        aria-label={label}
        onClick={compact ? (event) => {
          // Tính theo px màn hình: vùng chạm 44 px có thể chứa nhiều điểm.
          const rect = event.currentTarget.getBoundingClientRect();
          const scale = rect.width / w;
          let nearest = null;
          let best = 22 ** 2;
          points.forEach((p, i) => {
            const dx = event.clientX - rect.left - x(i) * scale;
            const dy = event.clientY - rect.top - y(p.y) * scale;
            const distance = dx * dx + dy * dy;
            if (distance <= best) {
              best = distance;
              nearest = i;
            }
          });
          setSelected(nearest);
        } : undefined}
      >
        <line x1={pad.l} x2={w - pad.r} y1={height - pad.b} y2={height - pad.b} className={s.axis} />
        {[0, Math.round(max / 2), max].map((v) => (
          <text key={v} x={0} y={y(v) + 4} className={s.tick} data-part="chart-axis-label">
            {compact ? format(v) : v}
          </text>
        ))}
        {goal && (
          <>
            <line x1={pad.l} x2={w - pad.r} y1={y(goal.y)} y2={y(goal.y)} className={s.goal} />
            <text x={w - pad.r} y={y(goal.y) - 4} textAnchor="end" className={s.goalText}>
              {goal.label}
            </text>
          </>
        )}
        <path d={d} className={s.line} vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => (
          <circle
            key={p.x}
            data-part="chart-point"
            className={s.point}
            cx={x(i)}
            cy={y(p.y)}
            r={4}
            tabIndex={0}
            role="img"
            aria-label={`${p.full ?? p.x}: ${format(p.y)}`}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(i); }}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => { setHovered(null); setSelected(i); }}
            onBlur={() => setSelected(null)}
          />
        ))}
        {last && (
          <text x={w - pad.r} y={y(last.y) - 10} textAnchor="end" className={s.lastValue}>
            {format(last.y)}
          </text>
        )}
        {!compact && active !== null && point && (
          <text x={x(active)} y={y(point.y) - 12} textAnchor={active === 0 ? "start" : active === points.length - 1 ? "end" : "middle"} className={s.pointLabel}>
            {`${point.full ?? point.x}: ${format(point.y)}`}
          </text>
        )}
        {points.map((p, i) => {
          const end = i === points.length - 1;
          if (compact && !end && (i % tickGap !== 0 || i + tickGap > points.length - 1)) return null;
          return <text key={`x-${p.x}`} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : end ? "end" : "middle"} className={s.tick} data-part="chart-x-label">
            {compact && p.x.length > 11 ? `${p.x.slice(0, 10).trimEnd()}…` : p.x}
          </text>;
        })}
      </svg>
      <figcaption className={s.caption}>{compact && point ? `${point.full ?? point.x}: ${format(point.y)}` : `Cao nhất: ${format(hi)} · Thấp nhất: ${format(lo)}`}</figcaption>
      {/* bảng cho trình đọc màn hình, dựng bằng vai ARIA (luật ep/no-raw-table: bảng thật chỉ nằm ở DataTable) */}
      <div role="table" aria-label={label} className="ep-sr-only">
        <div role="rowgroup">
          {points.map((p) => (
            <div role="row" key={p.x}>
              <span role="rowheader">{p.full ?? p.x}</span>
              <span role="cell">{format(p.y)}</span>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}

/** Cột ngang để so sánh vài mục có nhãn; giá trị in rõ bên phải. */
export function BarList({ items, format = (v) => String(v), max }: { items: Array<{ label: ReactNode; value: number; tone?: "ink" | "red" | "amber" | "green" }>; format?: (v: number) => string; max?: number }) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className={s.bars}>
      {items.map((it, i) => (
        <li key={i} className={s.barRow}>
          <span className={s.barLabel}>{it.label}</span>
          <span className={s.barTrack} aria-hidden>
            <span className={[s.barFill, s[`b_${it.tone ?? "ink"}`]].join(" ")} style={{ width: `${(it.value / top) * 100}%` }} />
          </span>
          <span className={s.barValue}>{format(it.value)}</span>
        </li>
      ))}
    </ul>
  );
}
