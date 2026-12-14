"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button, Input, Section, SegmentedControl, StatusText, Switch, Textarea } from "@/shared/ui";
import { ClassSettingRow } from "./ClassSettingRow";
import type { CourseDetail, CoursePatch, Geofence, Policy } from "./courseSettings";
import type { SettingsEditor } from "./settingsQueue";

type Editor = SettingsEditor<CourseDetail, CoursePatch>;

const vi4 = (n: number) => n.toFixed(4).replace(".", ",");
const GEO_DENIED = "Chưa lấy được vị trí. Hãy cho phép trình duyệt dùng vị trí.";
export const GEO_FIELD = "attendance.geofence";
export const RADIUS_FIELD = `${GEO_FIELD}.radius_m`;

export function samePosition(a: Geofence | null | undefined, b: Geofence | null | undefined) {
  return !!a && !!b && a.lat === b.lat && a.lng === b.lng;
}

// Hợp đồng thật: backend-go/api/openapi.yaml (`PUT /courses/{id}/settings {attendance}` thay TOÀN BỘ chính sách), nên mỗi dòng ghép trường của mình vào chính sách trong thân PUT.
function put(p: CoursePatch, base: CourseDetail, change: Partial<Policy>) {
  const m = { ...(p.attendance ?? base.attendance!), ...change };
  p.attendance = { self_checkin: m.self_checkin, rotate_seconds: m.rotate_seconds, late_after_min: m.late_after_min, require: m.require, ...(m.geofence ? { geofence: m.geofence } : {}), campus_cidrs: m.campus_cidrs ?? [] };
}

/** Cấp module để kiểu phần tử không đổi giữa các lần vẽ: nếu không, ô đang gõ bị dựng lại và mất focus. */
function Row({ editor, name, label, locked, details, hideMessage, children }: { editor: Editor; name: string; label: string; locked?: string; details?: ReactNode; hideMessage?: boolean; children: (id: string, describedBy?: string) => ReactNode }) {
  const meta = editor.state(name);
  return <ClassSettingRow label={label} meta={hideMessage && meta ? { ...meta, message: undefined } : meta} retry={() => editor.retry(name)} locked={locked} details={details}>{children}</ClassSettingRow>;
}

/**
 * `Điểm danh bằng mã` (DESIGN §14.8): công tắc; bật thì thêm Chu kỳ mã, Tính muộn sau, Yêu cầu; «Vị trí» và «Mạng trường» mở dần.
 * Ô số, ô chữ lưu 800 ms sau phím cuối hoặc khi rời ô, giá trị sai không gửi; lỗi 422 hiện tại dòng. TA chỉ xem.
 */
export function AttendanceSection({ editor, canManage }: { editor: Editor; canManage: boolean }) {
  const [locating, setLocating] = useState(false);
  const [chosen, setChosen] = useState<Geofence | null>(null);
  const locateRequest = useRef(0);
  useEffect(() => () => { locateRequest.current++; }, []);
  const server = editor.server?.attendance;
  if (!server || typeof server.self_checkin !== "boolean") return null; // máy chủ chưa trả chính sách: không dựng công tắc không có trạng thái

  const on = editor.value("attendance.self_checkin", server.self_checkin);
  const geo = editor.value<Geofence | null>(GEO_FIELD, server.geofence ?? null);
  const geoPhase = editor.state(GEO_FIELD)?.phase;
  const geoChanging = locating || geoPhase === "pending" || geoPhase === "saving";
  const geoUnresolved = locating || (geoPhase !== undefined && geoPhase !== "saved" && geoPhase !== "notice");
  const geoAck = editor.ack(GEO_FIELD);
  const chosenConfirmed = samePosition(chosen, geoAck?.attendance?.geofence) && samePosition(chosen, server.geofence);
  const rotate = editor.value("attendance.rotate_seconds", String(server.rotate_seconds));
  const late = editor.value("attendance.late_after_min", String(server.late_after_min));
  const radius = editor.value(RADIUS_FIELD, String(geo?.radius_m ?? ""));
  const radiusState = editor.state(RADIUS_FIELD);
  const radiusBlocked = radiusState?.phase === "blocked";
  const radiusLocked = geoUnresolved || !samePosition(geo, server.geofence) || (radiusBlocked && !chosenConfirmed);
  const cidrs = editor.value("attendance.campus_cidrs", (server.campus_cidrs ?? []).join("\n"));
  const bad = (name: string) => { const phase = editor.state(name)?.phase; return phase === "invalid" || phase === "reject"; };
  const unsaved = (name: string) => {
    const phase = editor.state(`attendance.${name}`)?.phase;
    return phase !== undefined && phase !== "saved" && phase !== "notice";
  };
  const radiusPending = unsaved("geofence.radius_m");
  const policyPending = radiusPending || ["rotate_seconds", "late_after_min", "require", "geofence", "campus_cidrs"].some(unsaved);
  const pendingReason = "Còn thay đổi chưa lưu.";

  function setNum(name: string, key: "rotate_seconds" | "late_after_min" | "radius_m", v: string, lo: number, hi: number, msg: string) {
    const t = v.trim();
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    if (!(n >= lo && n <= hi)) return editor.invalid(name, v, msg, key === "radius_m" ? editor.server : undefined);
    if (key === "radius_m") editor.edit(name, v, (p, b) => {
      const g = p.attendance?.geofence ?? b.attendance!.geofence!;
      put(p, b, { geofence: { ...g, radius_m: n } });
    }, 800, editor.server);
    else editor.edit(name, v, (p, b) => put(p, b, { [key]: n }), 800);
  }

  function locate() {
    if (!navigator.geolocation || (radiusPending && !radiusBlocked)) return;
    const request = ++locateRequest.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request !== locateRequest.current) return;
        setLocating(false);
        const g = { lat: coords.latitude, lng: coords.longitude, radius_m: geo?.radius_m ?? 150 };
        setChosen(g);
        editor.edit(GEO_FIELD, g, (p, b) => {
          const radius = (p.attendance ?? b.attendance)?.geofence?.radius_m;
          put(p, b, { geofence: radius == null ? g : { ...g, radius_m: radius } });
        });
      },
      () => {
        if (request !== locateRequest.current) return;
        setLocating(false);
        editor.notice(GEO_FIELD, GEO_DENIED);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <Section title="Điểm danh bằng mã">
      <div data-part="attendance-settings">
        <Row editor={editor} name="attendance.self_checkin" label="Điểm danh bằng mã" locked={canManage && on && policyPending ? pendingReason : undefined}>
          {(id, d) => <Switch id={id} aria-describedby={d} checked={on} disabled={!canManage || (on && policyPending)} onChange={(v) => editor.edit("attendance.self_checkin", v, (p, b) => put(p, b, { self_checkin: v }))} />}
        </Row>
        {(on || policyPending) && (
          <>
            <Row editor={editor} name="attendance.rotate_seconds" label="Chu kỳ mã (giây)">
              {(id, d) => <Input id={id} aria-describedby={d} invalid={bad("attendance.rotate_seconds")} inputMode="numeric" value={rotate} disabled={!canManage} onChange={(e) => setNum("attendance.rotate_seconds", "rotate_seconds", e.target.value, 5, 60, "Chu kỳ mã là số nguyên từ 5 đến 60 giây.")} onBlur={() => editor.flushField("attendance.rotate_seconds")} />}
            </Row>
            <Row editor={editor} name="attendance.late_after_min" label="Tính muộn sau (phút)">
              {(id, d) => <Input id={id} aria-describedby={d} invalid={bad("attendance.late_after_min")} inputMode="numeric" value={late} disabled={!canManage} onChange={(e) => setNum("attendance.late_after_min", "late_after_min", e.target.value, 0, 120, "Thời gian tính muộn là số nguyên từ 0 đến 120 phút.")} onBlur={() => editor.flushField("attendance.late_after_min")} />}
            </Row>
            <Row editor={editor} name="attendance.require" label="Yêu cầu">
              {(id, d) => (
                <SegmentedControl
                  id={id}
                  aria-describedby={d}
                  label="Yêu cầu"
                  value={editor.value("attendance.require", server.require)}
                  onChange={(v) => editor.edit("attendance.require", v, (p, b) => put(p, b, { require: v }))}
                  options={[{ value: "WEB", label: "Web hoặc app", disabled: !canManage }, { value: "APP", label: "Chỉ app", disabled: !canManage }]}
                />
              )}
            </Row>
            <Row
              editor={editor}
              name={GEO_FIELD}
              label="Vị trí"
              locked={canManage && geo && radiusPending ? pendingReason : undefined}
              details={geo && (
                <>
                  <span data-part="geo-notice">Lớp này kiểm tra vị trí khi điểm danh.</span>
                  <StatusText tone="neutral">{vi4(geo.lat)} · {vi4(geo.lng)}</StatusText>
                  <Button size="sm" disabled={!canManage || geoChanging || (radiusPending && !radiusBlocked)} onClick={locate}>Dùng vị trí hiện tại</Button>
                </>
              )}
            >
              {(id, d) => <Switch id={id} aria-describedby={d} checked={Boolean(geo)} disabled={!canManage || geoChanging || (Boolean(geo) && radiusPending)} onChange={(v) => { if (v) locate(); else { setChosen(null); editor.edit(GEO_FIELD, null, (p, b) => put(p, b, { geofence: null })); } }} />}
            </Row>
            {(geo || radiusPending) && (
              <Row
                editor={editor} name={RADIUS_FIELD} label="Bán kính (m)"
                locked={canManage && geoChanging ? "Đang lưu vị trí." : undefined}
                hideMessage={radiusBlocked && (geoChanging || chosenConfirmed)}
                details={canManage && radiusBlocked && (
                  <>
                    {!radiusLocked && !radiusState.invalid && geoAck && <Button size="sm" onClick={() => editor.retry(RADIUS_FIELD, { field: GEO_FIELD, ack: geoAck })}>Giữ bán kính</Button>}
                    <Button size="sm" onClick={() => editor.discard(RADIUS_FIELD)}>Bỏ thay đổi</Button>
                  </>
                )}
              >
                {(id, d) => <Input id={id} aria-describedby={d} invalid={bad(RADIUS_FIELD) || radiusState?.invalid} inputMode="numeric" value={radius} disabled={!canManage || radiusLocked} onChange={(e) => setNum(RADIUS_FIELD, "radius_m", e.target.value, 20, 5000, "Bán kính là số nguyên từ 20 đến 5.000 mét.")} onBlur={() => editor.flushField(RADIUS_FIELD)} />}
              </Row>
            )}
            <Row editor={editor} name="attendance.campus_cidrs" label="Mạng trường">
              {(id, d) => <Textarea id={id} aria-describedby={d} invalid={bad("attendance.campus_cidrs")} rows={2} placeholder="10.0.0.0/8" value={cidrs} disabled={!canManage} onChange={(e) => { const v = e.target.value; editor.edit("attendance.campus_cidrs", v, (p, b) => put(p, b, { campus_cidrs: v.split("\n").map((x) => x.trim()).filter(Boolean) }), 800); }} onBlur={() => editor.flushField("attendance.campus_cidrs")} />}
            </Row>
          </>
        )}
      </div>
    </Section>
  );
}
