"use client";

import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import field from "./Field.module.css";
import s from "./SettingRow.module.css";

type SaveState = { status?: "saving" | "saved"; onRetry?: never } | { status: "error"; onRetry: () => void };

function Saved() {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShown(false), 2000);
    return () => clearTimeout(timer);
  }, []);
  return shown ? <span role="status">Đã lưu</span> : null;
}

/** Nơi gọi giữ giá trị đã lưu, xử lý lỗi ghi và truyền lại giá trị đó khi lỗi. */
export function SettingRow({ label, children, value, status, onRetry, locked, message, details }: {
  label: string;
  children: (id: string, describedBy?: string) => ReactNode;
  value?: ReactNode;
  locked?: string;
  message?: string;
  details?: ReactNode;
} & SaveState) {
  const id = useId();
  const reason = locked ? `${id}-reason` : undefined;
  const description = message ? `${id}-message` : undefined;
  const [hideReason, setHideReason] = useState(false);
  return (
    <div className={s.row} aria-busy={status === "saving" || undefined} data-locked={reason ? "" : undefined} data-hide-reason={hideReason ? "" : undefined}
      onMouseLeave={reason ? () => setHideReason(false) : undefined}
      onBlur={reason ? (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHideReason(false); } : undefined}
      onKeyDown={reason ? (e) => { if (e.key === "Escape") { e.preventDefault(); setHideReason(true); } } : undefined}
    >
      <label className={s.label} htmlFor={id}>{label}</label>
      {status && <div className={s.status}>
        {status === "saving" && <span role="status">Đang lưu</span>}
        {status === "saved" && <Saved />}
        {status === "error" && <><span className={s.error} role="alert">Chưa lưu được</span><Button size="sm" variant="text" onClick={onRetry}>Thử lại</Button></>}
      </div>}
      <div className={s.control}>
        {children(id, reason && description ? `${reason} ${description}` : reason ?? description)}
        {value != null && <span className={s.value}>{value}</span>}
        {locked && <span id={reason} className={field.tip} role="tooltip">{locked}</span>}
      </div>
      {(message || details) && <div className={s.details}>
        {message && <span id={description} role="alert" className={s.error}>{message}</span>}
        {details}
      </div>}
    </div>
  );
}
