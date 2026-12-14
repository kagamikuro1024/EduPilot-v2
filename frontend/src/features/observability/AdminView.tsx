"use client";

import { useState } from "react";
import { cursorPagination, useCursorList } from "@/shared/data";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { formatCalendarDay, formatWhen } from "@/shared/lib/datetime";
import { type Column, DataTable, DefinitionList, EmptyState, PageState, PanelSection, Section, SegmentedControl, Select, Skeleton, StatusText, Toolbar } from "@/shared/ui";
import { DecisionTable } from "./DecisionTable";
import { FailedMail } from "./FailedMail";
import { RequestDrawer } from "./RequestDrawer";
import { type DayRow, type RequestRow, type TaskCost, money, pct, secs, STATUS_LABEL, TASK_LABEL, useAdminSummary } from "./api";
import s from "./observability.module.css";

type Filter = "all" | "problem" | "privacy";
type Range = "1h" | "24h" | "7d";
const RANGE_MS: Record<Range, number> = { "1h": 3_600_000, "24h": 86_400_000, "7d": 7 * 86_400_000 };
const fromIso = (r: Range) => new Date(Date.now() - RANGE_MS[r]).toISOString();

const DAY_COLUMNS: Column<DayRow>[] = [
  { key: "day", header: "Ngày", primary: true, render: (d) => formatCalendarDay(d.day) },
  { key: "requests", header: "Yêu cầu", align: "end", render: (d) => <span className="ep-num">{d.requests.toLocaleString("vi-VN")}</span> },
  { key: "p95", header: "Phản hồi (95 %)", align: "end", render: (d) => <span className="ep-num">{secs(d.p95_ms)}</span> },
  { key: "errors", header: "Lỗi", align: "end", render: (d) => <span className="ep-num">{d.errors}</span> },
  { key: "esc", header: "Chuyển giảng viên", align: "end", render: (d) => <span className="ep-num">{d.escalations}</span> },
  { key: "pii", header: "Che thông tin", align: "end", render: (d) => <span className="ep-num">{d.pii_masked}</span> },
  { key: "cost", header: "Chi phí", align: "end", render: (d) => <span className="ep-num">{money(d.cost)}</span> },
];
const TASK_COLUMNS: Column<TaskCost>[] = [
  { key: "task", header: "Tác vụ", primary: true, render: (t) => TASK_LABEL[t.task] ?? t.task },
  { key: "requests", header: "Yêu cầu", align: "end", render: (t) => <span className="ep-num">{t.requests.toLocaleString("vi-VN")}</span> },
  { key: "cost", header: "Chi phí", align: "end", render: (t) => <span className="ep-num">{money(t.cost)}</span> },
];

const tone = (r: RequestRow) => (r.status === "ok" ? "green" : r.status === "degraded" || r.fallback_index > 0 ? "amber" : "red");

export function AdminView() {
  const summary = useAdminSummary();
  const [filter, setFilter] = useState<Filter>("all");
  const [range, setRange] = useState<Range>("24h");
  const [from, setFrom] = useState(() => fromIso("24h"));
  const pickRange = (r: Range) => { setRange(r); setFrom(fromIso(r)); }; // mốc `from` đặt lúc đổi khoảng (không đọc đồng hồ khi render)
  const [task, setTask] = useState("");
  const [open, setOpen] = useState<RequestRow | null>(null);
  const list = useCursorList<RequestRow>(["observability", "requests", filter, range, task], "/admin/observability/requests", { limit: 50, query: { filter, task: task || undefined, from } });

  const columns: Column<RequestRow>[] = [
    { key: "at", header: "Lúc", width: "88px", render: (r) => <span className="ep-num">{formatWhen(r.at)}</span> },
    { key: "task", header: "Tác vụ", frozen: true, render: (r) => <span className={s.requestTitle}><span className={s.task}>{TASK_LABEL[r.task] ?? r.task}</span><span className={s.sub}>{r.course_code ? `Lớp ${r.course_code}` : "Ngoài lớp"}</span></span> },
    { key: "model", header: "Mô hình", render: (r) => <span className={s.mono}>{r.model ?? "—"}</span> },
    { key: "latency", header: "Độ trễ", align: "end", render: (r) => <span className="ep-num">{secs(r.latency_ms)}</span> },
    { key: "pii", header: "Che thông tin", align: "end", render: (r) => <span className="ep-num">{r.pii_masked_count || "—"}</span> },
    { key: "status", header: "Kết quả", mobileLabel: "", render: (r) => <StatusText tone={tone(r)}>{STATUS_LABEL[r.status] ?? r.status}</StatusText> },
  ];

  const t = summary.data?.totals;
  const g = summary.data?.grading;
  const days = summary.data?.days ?? [];
  const tasks = summary.data?.tasks ?? [];
  const hasToday = Boolean(t?.requests || (g && (
    g.queue_depth || g.dead_total || g.duration_p50_s || g.duration_p95_s || Object.values(g.jobs_total).some(n => n > 0)
  )));

  return (
    <>
      <FailedMail />
      <Section title="24 giờ qua" fault={summary.isError ? <ApiErrorNotice error={summary.error} onRetry={() => void summary.refetch()} /> : null}>
        <PageState query={summary} isEmpty={() => !hasToday} empty={<EmptyState title="Chưa có hoạt động trong 24 giờ qua" />}>
          {t && (
            <div data-part="obs-today">
              <DefinitionList columns={2} items={[
                { term: "Yêu cầu", value: t.requests.toLocaleString("vi-VN") },
                { term: "Phản hồi (95 %)", value: secs(t.p95_ms) },
                { term: "Lỗi", value: pct(t.error_rate) },
                { term: "Dự phòng", value: pct(t.fallback_rate) },
                { term: "Chi phí", value: money(t.cost) },
              ]} />
            </div>
          )}
          {g && (
            <div data-part="obs-grading">
              <DefinitionList columns={2} items={[
                { term: "Chấm bài đang chờ", value: g.queue_depth.toLocaleString("vi-VN") },
                { term: "Chấm bài đang chạy", value: g.jobs_total.RUNNING.toLocaleString("vi-VN") },
                { term: "Lỗi hết lượt thử", value: g.dead_total.toLocaleString("vi-VN") },
                { term: "Chấm một bài (95 %)", value: secs(g.duration_p95_s * 1000) },
              ]} />
            </div>
          )}
        </PageState>
      </Section>
      {!summary.isError && (
        <Section title="7 ngày qua">
          {summary.isPending ? <Skeleton lines={4} /> : days.length || tasks.length ? (
            <>
              <PanelSection>
                <DataTable caption="Số liệu theo ngày" columns={DAY_COLUMNS} rows={days} rowKey={(d) => d.day} dense empty={<EmptyState title="Chưa có yêu cầu theo ngày" />} />
              </PanelSection>
              <PanelSection title="Chi phí theo tác vụ">
                <DataTable caption="Chi phí 7 ngày theo tác vụ" columns={TASK_COLUMNS} rows={tasks} rowKey={(x) => x.task} dense empty={<EmptyState title="Chưa có chi phí theo tác vụ" />} />
              </PanelSection>
            </>
          ) : <EmptyState title="Chưa có số liệu trong 7 ngày qua" />}
        </Section>
      )}
      <DecisionTable />
      <Section
        title="Yêu cầu"
        fault={list.isError && list.items.length === 0 ? <ApiErrorNotice error={list.error} onRetry={() => void list.refetch()} /> : null}
      >
        <div className={s.requestFilters}>
          <Toolbar>
            <SegmentedControl
              label="Lọc yêu cầu"
              value={filter}
              onChange={setFilter}
              options={[{ value: "all", label: "Tất cả" }, { value: "problem", label: "Có vấn đề" }, { value: "privacy", label: "Thông tin cá nhân" }]}
            />
            <SegmentedControl label="Khoảng thời gian" value={range} onChange={pickRange} options={[{ value: "1h", label: "1 giờ" }, { value: "24h", label: "24 giờ" }, { value: "7d", label: "7 ngày" }]} />
            <Select className={s.taskFilter} aria-label="Tác vụ" value={task} onChange={(e) => setTask(e.target.value)}>
              <option value="">Mọi tác vụ</option>
              {Object.entries(TASK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Toolbar>
        </div>
        <PageState query={list} isEmpty={() => list.items.length === 0} loading={<Skeleton lines={6} />} empty={<EmptyState title="Không có yêu cầu nào khớp" />}>
          <DataTable caption="Yêu cầu gửi tới model, mới nhất trước" columns={columns} rows={list.items} rowKey={(r) => r.id} dense onRowClick={(r) => setOpen(r)} activeKey={open?.id} pagination={cursorPagination(list)} />
        </PageState>
      </Section>
      {open && <RequestDrawer row={open} onClose={() => setOpen(null)} />}
    </>
  );
}
