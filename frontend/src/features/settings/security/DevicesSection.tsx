"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "@/shared/data";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { Button, ConfirmIrreversible, OverflowMenu, PageState, Section, UndoLine } from "@/shared/ui";
import { SESSIONS_KEY, useRevokeOthers, useRevokeSession, useSessions, type DeviceSession } from "./api";
import s from "./security.module.css";
import { formatWhen } from "@/shared/lib/datetime";

/** "Lần cuối: Hôm nay, 09:20". */
export function lastSeen(iso: string, now = new Date()): string {
  return `Lần cuối: ${formatWhen(iso, now)}`;
}

export function DevicesSection() {
  const qc = useQueryClient();
  const q = useSessions();
  const revoke = useRevokeSession();
  const others = useRevokeOthers();
  const [gone, setGone] = useState<string[]>([]); // hàng vừa đăng xuất: hiện dòng tĩnh thay cho hàng
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  const items = q.data ?? [];
  const sorted = [...items].sort((a, b) => Number(b.current) - Number(a.current) || Date.parse(b.last_used_at) - Date.parse(a.last_used_at));
  const otherList = items.filter((d) => !d.current && !gone.includes(d.id));
  const visible = expanded ? sorted : sorted.slice(0, sorted.some(d => d.current) ? 4 : 3);
  const total = items.filter((d) => !gone.includes(d.id)).length;

  function signOut(d: DeviceSession) {
    setFailed(null);
    setGone((g) => [...g, d.id]);
    revoke.mutate(d.id, {
      onError: (err) => {
        setGone((g) => g.filter((x) => x !== d.id));
        setFailed(err);
      },
    });
  }

  return (
    <Section title="Thiết bị đang đăng nhập" fault={q.isError ? <ApiErrorNotice error={q.error} onRetry={() => void q.refetch()} /> : null}>
      <PageState query={q}>
        {failed != null && <ApiErrorNotice error={failed} />}
        <ul className={s.list}>
          {visible.map((d) =>
            gone.includes(d.id) ? (
              <li key={d.id} className={s.row}>
                <UndoLine message="Đã đăng xuất thiết bị này" onDone={() => {
                    setGone((g) => g.filter((x) => x !== d.id));
                    void qc.invalidateQueries({ queryKey: SESSIONS_KEY });
                  }}
                />
              </li>
            ) : (
              <li key={d.id} className={s.row}>
                <div className={s.who}>
                  <span className={s.name}>
                    {d.device_label || "Thiết bị không rõ"}
                    {d.current && <span className={s.here}> · Thiết bị này</span>}
                  </span>
                  <span className={s.meta}>
                    {d.ip_masked || "IP không rõ"} · {lastSeen(d.last_used_at)}
                  </span>
                </div>
                {!d.current && <OverflowMenu label={`Thao tác cho ${d.device_label || "thiết bị"}`} items={[{ label: "Đăng xuất thiết bị này", onSelect: () => signOut(d) }]} />}
              </li>
            ),
          )}
        </ul>
        {visible.length < sorted.length && (
          <Button variant="ghost" onClick={() => setExpanded(true)}>{`Xem tất cả (${total})`}</Button>
        )}
        {otherList.length === 0 ? (
          <p className={s.empty}>Không có thiết bị nào khác.</p>
        ) : (
          <Button variant="text" danger onClick={() => setConfirm(true)}>
            Đăng xuất mọi thiết bị khác
          </Button>
        )}
        <ConfirmIrreversible
          open={confirm}
          onClose={() => !others.isPending && setConfirm(false)}
          onConfirm={() => others.mutate(undefined, { onSuccess: () => setConfirm(false) })}
          title="Đăng xuất mọi thiết bị khác?"
          consequence={`Đăng xuất ${otherList.length} thiết bị khác. Họ sẽ phải đăng nhập lại.`}
          confirmLabel="Đăng xuất"
          loading={others.isPending}
          error={others.isError ? (others.error instanceof ApiError ? others.error.userMessage : "Chưa đăng xuất được. Hãy thử lại.") : undefined}
        />
      </PageState>
    </Section>
  );
}
