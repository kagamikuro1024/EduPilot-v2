"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import s from "./Field.module.css";

/** Nhãn ở trên, gợi ý / lỗi ở dưới (DESIGN.md §10.9). Truyền render-prop để nhận id. */
export function Field({
  label,
  helper,
  error,
  required,
  children,
  className,
}: {
  label: ReactNode;
  helper?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: (id: string, describedBy?: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const noteId = helper || error ? `${id}-note` : undefined;
  return (
    <div className={[s.field, className ?? ""].join(" ")}>
      <label htmlFor={id} className={s.label}>
        {label}
        {required && <span className={s.req}> · bắt buộc</span>}
      </label>
      {children(id, noteId)}
      {(error || helper) && (
        <p id={noteId} className={error ? s.error : s.helper}>
          {error ?? helper}
        </p>
      )}
    </div>
  );
}

export function Input({ className, invalid, ...rest }: ComponentProps<"input"> & { invalid?: boolean }) {
  return <input className={[s.control, className ?? ""].join(" ")} aria-invalid={invalid || undefined} {...rest} />;
}

/** Ô mật khẩu có nút hiện / ẩn (vùng chạm 44 px). Mặc định ẩn. */
export function PasswordInput({ className, invalid, ...rest }: Omit<ComponentProps<"input">, "type"> & { invalid?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <span className={s.pw}>
      <input className={[s.control, className ?? ""].join(" ")} aria-invalid={invalid || undefined} {...rest} type={shown ? "text" : "password"} />
      <button type="button" className={s.pwToggle} onClick={() => setShown((v) => !v)} aria-pressed={shown} aria-label={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>
        {shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      </button>
    </span>
  );
}

export function Textarea({ className, invalid, ...rest }: ComponentProps<"textarea"> & { invalid?: boolean }) {
  return <textarea className={[s.control, s.textarea, className ?? ""].join(" ")} aria-invalid={invalid || undefined} {...rest} />;
}

export function Select({ className, children, invalid, ...rest }: ComponentProps<"select"> & { invalid?: boolean }) {
  return (
    <select className={[s.control, s.select, className ?? ""].join(" ")} aria-invalid={invalid || undefined} {...rest}>
      {children}
    </select>
  );
}

export function Checkbox({ label, className, ...rest }: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label className={[s.check, className ?? ""].join(" ")}>
      <input type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
}

/** Thanh trượt gốc; `aria-valuetext` luôn kèm đơn vị của giá trị. */
export function Range({ className, ...rest }: Omit<ComponentProps<"input">, "type"> & { "aria-valuetext": string }) {
  return <input className={[s.range, className ?? ""].join(" ")} {...rest} type="range" />;
}

/** Công tắc bật/tắt cho cài đặt có hiệu lực ngay. */
export function Switch({
  checked,
  onChange,
  label,
  id: givenId,
  disabled,
  title,
  "aria-describedby": describedBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Lý do công tắc bị khoá khi không nằm trong SettingRow. */
  title?: string;
  "aria-describedby"?: string;
} & ({ label: ReactNode; id?: string } | { label?: never; id: string })) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const tipId = useId();
  const [tipOpen, setTipOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false); // Esc: đóng lý do dù còn focus / rê chuột (WCAG 1.4.13)
  // Khoá có lý do: dùng aria-disabled (không `disabled`) để công tắc vẫn nhận focus bàn phím và chạm → mở được lý do; bấm không đổi giá trị
  const locked = Boolean(disabled && (title || describedBy));
  return (
    <div className={s.switchRow} data-tip-open={tipOpen ? "" : undefined} data-tip-dismissed={dismissed ? "" : undefined} onMouseLeave={() => setDismissed(false)}>
      {label && <label htmlFor={id} className={s.label}>{label}</label>}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={title ? tipId : describedBy}
        disabled={disabled && !locked}
        aria-disabled={locked || undefined}
        className={s.switch}
        onClick={() => {
          if (!locked) onChange(!checked);
          else if (title) setTipOpen((v) => !v);
        }}
        onBlur={() => { setTipOpen(false); setDismissed(false); }}
        onKeyDown={(e) => { if (e.key === "Escape" && title) { setTipOpen(false); setDismissed(true); } }}
      >
        <span className={s.knob} />
      </button>
      {title && <span id={tipId} role="tooltip" className={s.tip}>{title}</span>}
    </div>
  );
}
