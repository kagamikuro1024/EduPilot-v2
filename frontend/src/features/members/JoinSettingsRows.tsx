"use client";

import type { ReactNode } from "react";
import { dateInputValue } from "@/shared/lib/datetime";
import { Button, Input, Switch } from "@/shared/ui";
import type { JoinInfo } from "./classApi";
import { ClassSettingRow } from "./ClassSettingRow";
import s from "./ClassSettings.module.css";
import type { JoinPatch } from "./courseSettings";
import type { SettingsEditor } from "./settingsQueue";

type Editor = SettingsEditor<JoinInfo, JoinPatch>;
type Name = keyof JoinPatch;

const CONFLICT = "Cài đặt này vừa được người khác đổi. Giữ thay đổi của bạn hay dùng bản mới?";
const CAPACITY_MSG = "Sĩ số là số nguyên từ 1 đến 1.000.";
const DOMAIN_MSG = "Tên miền không hợp lệ, ví dụ truong.edu.vn.";
const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/; // khớp domainRE ở backend-go/internal/course/joinsettings.go; backend tự hạ chữ thường và cắt khoảng trắng

/** Cấp module để kiểu phần tử không đổi giữa các lần vẽ: nếu không, ô đang gõ bị dựng lại và mất focus. */
function Row({ editor, name, label, children }: { editor: Editor; name: Name; label: string; children: (id: string, describedBy?: string) => ReactNode }) {
  const meta = editor.state(name);
  return (
    <ClassSettingRow
      label={label}
      meta={meta}
      retry={() => editor.retry(name)}
      details={meta?.phase === "conflict" ? (
        <>
          {!meta.message && <span>{CONFLICT}</span>}
          <Button size="sm" disabled={meta.invalid} onClick={() => editor.retry(name)}>Giữ thay đổi của tôi</Button>
          <Button size="sm" variant="ghost" onClick={() => editor.discard(name)}>Dùng bản mới</Button>
        </>
      ) : undefined}
    >
      {children}
    </ClassSettingRow>
  );
}

/** Năm cài đặt tham gia, mỗi cài đặt một dòng tự lưu; mỗi dòng chỉ đổi đúng trường của nó trong thân PUT. */
export function JoinSettingsRows({ editor, canManage }: { editor: Editor; canManage: boolean }) {
  const server = editor.server;
  const bad = (name: Name) => { const meta = editor.state(name); return meta?.invalid || meta?.phase === "reject"; };

  const enabled = editor.value("enabled", server?.enabled ?? false);
  const approval = editor.value("require_approval", server?.require_approval ?? false);
  const expires = editor.value("expires_at", server?.expires_at ? dateInputValue(server.expires_at) : "");
  const capacity = editor.value("capacity", server?.capacity == null ? "" : String(server.capacity));
  const domain = editor.value("allowed_email_domain", server?.allowed_email_domain ?? "");

  function setExpires(v: string) {
    const end = v ? `${v}T23:59:59+07:00` : null;
    if (end) {
      const remaining = Date.parse(end) - Date.now();
      if (!(remaining > 0 && remaining <= 366 * 86_400_000)) return editor.invalid("expires_at", v, "Hạn phải ở tương lai và không quá 366 ngày.");
    }
    editor.edit("expires_at", v, (p) => { p.expires_at = end; });
  }

  function setCapacity(v: string) {
    const t = v.trim();
    if (t === "") return editor.edit("capacity", v, (p) => { p.capacity = null; }, 800);
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    if (!(n >= 1 && n <= 1000)) return editor.invalid("capacity", v, CAPACITY_MSG);
    editor.edit("capacity", v, (p) => { p.capacity = n; }, 800);
  }

  function setDomain(v: string) {
    const t = v.trim();
    if (t !== "" && !DOMAIN_RE.test(t.toLowerCase())) return editor.invalid("allowed_email_domain", v, DOMAIN_MSG);
    editor.edit("allowed_email_domain", v, (p) => { p.allowed_email_domain = t === "" ? null : t; }, 800);
  }

  return (
    <>
      {!canManage && <p className={s.readonly}>Chỉ giảng viên được thay đổi.</p>}
      <Row editor={editor} name="enabled" label="Cho phép tham gia bằng mã">
        {(id, d) => <Switch id={id} aria-describedby={d} checked={enabled} disabled={!canManage} onChange={(v) => editor.edit("enabled", v, (p) => { p.enabled = v; })} />}
      </Row>
      <Row editor={editor} name="require_approval" label="Cần giảng viên duyệt">
        {(id, d) => <Switch id={id} aria-describedby={d} title="Sinh viên vào bằng mã sẽ chờ bạn duyệt." checked={approval} disabled={!canManage} onChange={(v) => editor.edit("require_approval", v, (p) => { p.require_approval = v; })} />}
      </Row>
      <Row editor={editor} name="expires_at" label="Hết hạn">
        {(id, d) => (
          <>
            {expires && <Button className={s.clearDate} size="sm" variant="text" disabled={!canManage} onClick={() => setExpires("")}>Bỏ hạn</Button>}
            <Input className={s.date} id={id} aria-describedby={d} invalid={bad("expires_at")} type="date" value={expires} disabled={!canManage} onChange={(e) => setExpires(e.target.value)} />
          </>
        )}
      </Row>
      <Row editor={editor} name="capacity" label="Giới hạn sĩ số">
        {(id, d) => <Input id={id} aria-describedby={d} invalid={bad("capacity")} inputMode="numeric" placeholder="Không giới hạn" value={capacity} disabled={!canManage} onChange={(e) => setCapacity(e.target.value)} onBlur={() => editor.flushField("capacity")} />}
      </Row>
      <Row editor={editor} name="allowed_email_domain" label="Giới hạn tên miền email">
        {(id, d) => <Input id={id} aria-describedby={d} invalid={bad("allowed_email_domain")} autoCapitalize="none" spellCheck={false} placeholder="truong.edu.vn" value={domain} disabled={!canManage} onChange={(e) => setDomain(e.target.value)} onBlur={() => editor.flushField("allowed_email_domain")} />}
      </Row>
    </>
  );
}
