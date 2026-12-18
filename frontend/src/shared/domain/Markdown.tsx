"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { parseMarkdown, type Inline } from "@/shared/lib/markdown";
import s from "./Markdown.module.css";

function Formula({ raw }: { raw: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const displayMode = raw.startsWith("\\[") || raw.startsWith("$$");
  useEffect(() => {
    const host = ref.current!;
    host.textContent = raw;
    let active = true;
    const width = raw.startsWith("$") && !displayMode ? 1 : 2;
    import("./mathRenderer").then(({ render }) => {
      if (active) render(raw.slice(width, -width), host, {
        displayMode, trust: false, throwOnError: true, maxSize: 10, maxExpand: 1000, macros: {}, output: "htmlAndMathml",
      });
    }).catch(() => {
      if (active) host.textContent = raw;
    });
    return () => { active = false; };
  }, [raw, displayMode]);
  return <span ref={ref} className={displayMode ? s.displayMath : s.inlineMath} />;
}

/** Đề / giải thích Markdown tối thiểu, dựng thẳng React node (không chèn HTML thô). */
export function Markdown({ source, className, math = false, formatText }: {
  source: string; className?: string; math?: boolean; formatText?: (text: string) => string;
}) {
  const inline = (nodes: Inline[]): ReactNode[] => nodes.map((n, i) => {
    switch (n.t) {
      case "strong":
        return <strong key={i}>{inline(n.c)}</strong>;
      case "em":
        return <em key={i}>{inline(n.c)}</em>;
      case "math":
        return <Formula key={i} raw={n.v} />;
      case "code":
        return <code key={i}>{n.v}</code>;
      default:
        return formatText ? formatText(n.v) : n.v;
    }
  });

  return (
    <div className={[s.md, math ? s.math : "", className ?? ""].join(" ")} data-part="markdown">
      {parseMarkdown(source, math).map((b, i) => {
        switch (b.t) {
          case "h":
            return b.level <= 2 ? <h3 key={i}>{inline(b.c)}</h3> : <h4 key={i}>{inline(b.c)}</h4>; // h1 / h2 của trang là tiêu đề màn và tiêu đề vùng
          case "ul":
            return <ul key={i}>{b.items.map((it, k) => <li key={k}>{inline(it)}</li>)}</ul>;
          case "ol":
            return <ol key={i}>{b.items.map((it, k) => <li key={k}>{inline(it)}</li>)}</ol>;
          case "code":
            return <pre key={i} className={s.pre}><code>{b.v}</code></pre>;
          case "table":
            // div + vai ARIA (không dùng thẻ bảng thô — bảng dữ liệu của ứng dụng đi qua DataTable); lưới theo số cột của dòng tiêu đề
            return (
              <div key={i} className={s.tableWrap}>
                <div role="table" className={s.table} style={{ ["--cols" as string]: b.head.length }}>
                  <div role="row" className={s.tr}>{b.head.map((h, k) => <div role="columnheader" className={s.th} key={k}>{inline(h)}</div>)}</div>
                  {b.rows.map((r, k) => <div role="row" className={s.tr} key={k}>{r.map((c, j) => <div role="cell" className={s.td} key={j}>{inline(c)}</div>)}</div>)}
                </div>
              </div>
            );
          default:
            return <p key={i}>{inline(b.c)}</p>;
        }
      })}
    </div>
  );
}
