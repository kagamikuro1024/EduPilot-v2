"use client";

import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ApiError, ApiErrorNotice, apiClient, useUndoableAction } from "@/shared/data";
import { Button, InlineNotice, StatusText, Switch } from "@/shared/ui";
import { DECISION_KEY, GATES, PROVIDER_STATUS, useDecision, type DecisionGate, type DecisionOverview, type DecisionProvider } from "./decisionApi";
import { type Provider } from "./api";
import { ProviderSection } from "./ProviderSection";
import s from "./llm.module.css";

// «Cài đặt nâng cao» và «Theo lớp» chỉ mở sau khi bấm ⇒ phân mảnh riêng, không nằm trong JS lượt tải đầu (ngân sách script /settings/llm).
const Advanced = dynamic(() => import("./DecisionExtras").then((m) => m.Advanced), { loading: () => null });
const CourseTable = dynamic(() => import("./DecisionExtras").then((m) => m.CourseTable), { loading: () => null });

/** Khối «Quyết định nhanh» (US-DM-06): danh sách mô hình quyết định rồi ba hàng cổng; Hoàn tác tại chỗ, không hộp xác nhận, không toast. */
export function DecisionSection({ providers, canEdit }: { providers: Provider[]; canEdit: boolean }) {
  const q = useDecision();
  if (q.isPending) return <p className={s.sub}>Đang tải…</p>;
  if (q.isError) return <ApiErrorNotice error={q.error} title="Chưa tải được phần này." onRetry={() => void q.refetch()} />;
  return (
    <div className={s.rows} data-part="decision-section">
      <ProviderSection providers={providers.filter((p) => p.type === "decision")} canEdit={canEdit} envFallback={{ active: false, providers: [] }} decision={{ activeId: q.data.provider?.id, status: PROVIDER_STATUS[q.data.provider?.status ?? "none"] }} />
      <ul className={s.list}>
        {[...q.data.gates].sort((a, b) => GATES.findIndex((x) => x.gate === a.gate) - GATES.findIndex((x) => x.gate === b.gate)).map((g) => (
          <GateRow key={g.gate} gate={g} provider={q.data.provider} canEdit={canEdit} />
        ))}
      </ul>
    </div>
  );
}

function GateRow({ gate, provider, canEdit }: { gate: DecisionGate; provider: DecisionProvider | null; canEdit: boolean }) {
  const qc = useQueryClient();
  const meta = GATES.find((x) => x.gate === gate.gate)!;
  const [note, setNote] = useState<string | null>(null);
  const [adv, setAdv] = useState(false);
  const [courses, setCourses] = useState(false);

  const patch = (fn: (g: DecisionGate) => DecisionGate) =>
    qc.setQueryData<DecisionOverview>(DECISION_KEY, (o) => (o ? { ...o, gates: o.gates.map((g) => (g.gate === gate.gate ? fn(g) : g)) } : o));
  const latest = () => qc.getQueryData<DecisionOverview>(DECISION_KEY)?.gates.find((g) => g.gate === gate.gate) ?? gate;
  const put = async (body: Record<string, unknown>) => {
    const r = await apiClient.put<DecisionGate>(`/admin/llm/decision/gates/${gate.gate}`, { ...body, version: latest().version });
    patch((g) => ({ ...g, ...r.data }));
    return r.data;
  };
  const conflict = (e: unknown) => {
    if (e instanceof ApiError && e.code === "VERSION_CONFLICT") {
      setNote("Cài đặt vừa được người khác đổi. Đã tải lại.");
      void qc.invalidateQueries({ queryKey: DECISION_KEY });
      return true;
    }
    return false;
  };

  const toggle = useUndoableAction<boolean>({
    apply: (next) => patch((g) => ({ ...g, enabled: next })),
    rollback: (next) => patch((g) => ({ ...g, enabled: !next })),
    commit: (next) => put({ enabled: next }),
    compensate: (next) => put({ enabled: !next }),
    label: (next) => `Đã ${next ? "bật" : "tắt"} ${meta.label}`,
    handled: conflict,
  });

  const lockedTip = provider && !provider.fake ? "Gửi nội dung đã che tới nhà cung cấp" : undefined;
  const state = gate.enabled ? `Bật ở ${gate.courses_enabled} lớp` : "Tắt";

  return (
    <li className={s.item} data-part="decision-gate" data-gate={gate.gate}>
      <div className={s.providerGrid}>
        <div className={s.info}>
          <Switch label={meta.label} checked={gate.enabled} disabled={!canEdit || toggle.pending} title={gate.enabled ? undefined : lockedTip} onChange={(v) => { setNote(null); void toggle.run(v); }} />
        </div>
        <div className={s.status} data-part="decision-gate-state">
          <StatusText tone={gate.enabled ? (gate.courses_enabled > 0 ? "green" : "amber") : "neutral"}>{state}</StatusText>
        </div>
        <div className={s.action}>
          <Button size="sm" variant="ghost" aria-expanded={adv} onClick={() => setAdv((v) => !v)}>
            Cài đặt nâng cao
          </Button>
          <Button size="sm" variant="ghost" aria-expanded={courses} onClick={() => setCourses((v) => !v)}>
            Theo lớp
          </Button>
        </div>
      </div>
      {toggle.node}
      {note && <InlineNotice tone="warning" compact>{note}</InlineNotice>}
      {adv && <Advanced gate={gate} meta={meta} canEdit={canEdit} put={put} conflict={conflict} />}
      {courses && <CourseTable gate={gate} canEdit={canEdit} />}
    </li>
  );
}
