"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { ApiError, ApiErrorNotice, useCursorList, useIdempotentMutation } from "@/shared/data";
import { formatFull, formatWhen } from "@/shared/lib/datetime";
import { ActionList, ActionRow, Button, ButtonLink, DataTable, EmptyState, Field, Input, Page, PageHeader, PageState, Panel, Section, Skeleton, Tabs, type Column } from "@/shared/ui";
import { getOverview, MIN_COUNT, newTabId, pKey, pPath, startPractice, useStudentCourse, type Mode, type PAttempt, type PHistoryRow, type POverview } from "./practiceApi";
import { HEAD, HomeShell, IdleTabs } from "./PracticeShell";
import s from "./Practice.module.css";

const href = (id: string, course: string) => `/practice/${id}?course=${course}`;
type StartBody = { mode: Mode; topic?: string; count?: number; duration_minutes?: number };
const historyColumns: Column<PHistoryRow>[] = [
  { key: "topic", header: "Chủ đề", render: (r) => r.mode === "MOCK" ? "Thi thử" : r.topic },
  { key: "result", header: "Kết quả", mobileLabel: "", render: (r) => r.status === "IN_PROGRESS" ? "Đang làm" : `Đúng ${r.correct ?? 0}/${r.item_count}` },
  { key: "started", header: "Ngày", mobileLabel: "", render: (r) => formatWhen(r.started_at) },
];

/** Luyện đề: chọn cách luyện có ích nhất lúc này (DESIGN §14.18). */
export function PracticeHome() {
  const c = useStudentCourse();
  if (c.state === "loading") return <HomeShell />;
  if (c.state === "none") return <Page kind="read"><PageHeader title="Luyện đề" /><Panel><EmptyState title="Chưa có lớp" /></Panel></Page>;
  return <Home key={c.id} courseId={c.id} />;
}

function Home({ courseId }: { courseId: string }) {
  const router = useRouter();
  const want = useSearchParams().get("topic");
  const [mode, setMode] = useState<"topic" | "mock">("topic");
  const [count, setCount] = useState("20");
  const [minutes, setMinutes] = useState("30");
  const [tab] = useState(newTabId);
  const ov = useQuery({ queryKey: pKey(courseId, "overview"), queryFn: ({ signal }) => getOverview(courseId, signal) });
  const recent = useCursorList<PHistoryRow>(pKey(courseId, "history", "recent"), `${pPath(courseId)}/history`, { limit: 3 });
  const start = useIdempotentMutation<StartBody, PAttempt>((body, key) => startPractice(courseId, body, tab, key));
  const [active, setActive] = useState<string | null>(null);
  const lastPayload = useRef<string | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const busy = start.pending || start.result !== undefined;
  const go = (row: string, body: StartBody) => {
    if (pending.current) return;
    pending.current = true;
    const payload = JSON.stringify(body);
    // Home đã tách theo lớp. Hai nút gửi cùng payload là cùng ý định.
    const retry = start.error && lastPayload.current === payload;
    lastPayload.current = payload;
    setActive(row);
    const run = retry ? start.retry() : start.mutate(body);
    void run.then((result) => {
      if (result && mounted.current) router.push(href(result.data.id, courseId));
    }, () => { pending.current = false; });
  };
  const topics = ov.data?.topics ?? [];
  const total = topics.reduce((n, t) => n + t.available, 0);
  const ordered = [...topics].sort((a, b) => Number(b.available >= MIN_COUNT) - Number(a.available >= MIN_COUNT));
  const rec = ov.data && recommendation(ov.data, want);
  const open = ov.data?.in_progress ?? [];
  const noQuestions = topics.length === 0;
  const countN = Number(count);
  const minN = Number(minutes);
  const mockBad = !Number.isInteger(countN) || countN < MIN_COUNT || countN > 50 || !Number.isInteger(minN) || minN < 10 || minN > 180;

  // Tabs giữ khi tải / lỗi (X3): nhãn như khi có dữ liệu, không số đếm
  const noDataTabs = <IdleTabs mode={mode} onChange={setMode} />;
  const startMock = () => {
    if (!mockBad && total >= MIN_COUNT) go("mock", { mode: "MOCK", count: countN, duration_minutes: minN });
  };
  return (
    <Page kind="read">
      <PageHeader {...HEAD} />
      <PageState
        query={ov}
        header={noDataTabs}
        loading={<>{noDataTabs}<Panel><Skeleton lines={6} /></Panel></>}
      >
        {open.length > 0 && (
          <Section title="Lượt đang dở">
            <ActionList label="Lượt đang dở">
              {open.map((o, i) => {
                const url = href(o.id, courseId);
                const main = mode === "topic" && i === 0;
                return (
                  <ActionRow
                    key={o.id}
                    tone="amber"
                    title={o.mode === "MOCK" ? "Thi thử" : o.topic}
                    context={`Dừng ở câu ${Math.min(o.current_index + 1, o.item_count)}/${o.item_count}`}
                    meta={o.deadline_at ? `Hết giờ lúc ${formatFull(o.deadline_at)}` : undefined}
                    href={main ? undefined : url}
                    trailing={main ? undefined : "Tiếp tục"}
                    inlineAction
                    action={main ? <ButtonLink href={url} variant="primary">Tiếp tục</ButtonLink> : undefined}
                  />
                );
              })}
            </ActionList>
          </Section>
        )}

        {rec && (
          <Section title="Nên luyện ngay">
            <ActionList label="Khuyến nghị luyện tập">
              <TopicAction {...rec} recommended primary={open.length === 0 && mode === "topic"} busy={busy} active={active === `recommended:${rec.topic}`} error={start.error} onStart={go} />
            </ActionList>
          </Section>
        )}

        <Section title="Chọn cách luyện">
          <Tabs label="Cách luyện" value={mode} onChange={setMode} options={[{ value: "topic", label: "Theo chủ đề", count: ov.data?.topics.length ?? 0 }, { value: "mock", label: "Thi thử" }]} />
          {mode === "topic" ? (
            noQuestions ? <EmptyState title="Giảng viên chưa mở câu hỏi" /> :
              <ActionList label="Chủ đề luyện tập">
                {ordered.map((t) => <TopicAction key={t.topic} {...t} busy={busy} active={active === `topic:${t.topic}`} error={start.error} onStart={go} />)}
              </ActionList>
          ) : (
            <>
              <form className={s.mockForm} onSubmit={(e) => {
                e.preventDefault();
                startMock();
              }} noValidate aria-label="Thi thử">
                <Field label="Số câu">{(id, by) => <Input id={id} aria-describedby={by} type="number" inputMode="numeric" min={MIN_COUNT} max={50} value={count} placeholder="20" onChange={(e) => setCount(e.target.value)} />}</Field>
                <Field label="Số phút">{(id, by) => <Input id={id} aria-describedby={by} type="number" inputMode="numeric" min={10} max={180} value={minutes} placeholder="30" onChange={(e) => setMinutes(e.target.value)} />}</Field>
                <Button type="submit" variant="primary" disabled={mockBad || total < MIN_COUNT || busy} aria-busy={busy && active === "mock" || undefined} title={total < MIN_COUNT ? `Lớp chưa đủ ${MIN_COUNT} câu` : undefined}>{busy && active === "mock" ? "Đang mở…" : "Bắt đầu"}</Button>
              </form>
              {active === "mock" && start.error && <StartError error={start.error} retry={startMock} />}
            </>
          )}
        </Section>

        {(recent.items.length > 0) && (
          <Section title="Lượt gần đây">
            <DataTable caption="Lượt gần đây" columns={historyColumns} rows={recent.items} rowKey={(r) => r.id} rowHref={(r) => href(r.id, courseId)} />
          </Section>
        )}
      </PageState>
    </Page>
  );
}

function TopicAction({ topic, available, recommended, primary, busy, active, error, onStart }: {
  topic: string;
  available: number;
  recommended?: boolean;
  primary?: boolean;
  busy: boolean;
  active: boolean;
  error?: ApiError;
  onStart: (key: string, body: StartBody) => void;
}) {
  const title = recommended ? `Luyện ${topic}` : topic;
  if (available < MIN_COUNT) return <ActionRow title={title} meta="Chưa đủ câu" />;
  const count = Math.min(10, available);
  const activate = () => onStart(`${recommended ? "recommended" : "topic"}:${topic}`, { mode: "TOPIC", topic, count });
  const opening = busy && active;
  const label = opening ? "Đang mở…" : `Luyện ${count} câu`;
  const buttonProps = { disabled: busy, "aria-label": `Luyện ${topic}, ${count} câu`, "aria-busy": opening || undefined };
  return (
    <ActionRow
      title={title}
      context={`Có ${available} câu`}
      inlineAction
      action={primary ? <Button variant="primary" onClick={activate} {...buttonProps}>{label}</Button> : undefined}
      onSelect={primary ? undefined : activate}
      buttonProps={primary ? undefined : buttonProps}
      trailing={primary ? undefined : label}
      expanded={active && error ? <StartError error={error} retry={activate} /> : undefined}
    />
  );
}

function StartError({ error, retry }: { error: ApiError; retry: () => void }) {
  if (error.code === "NOT_ENOUGH_QUESTIONS") return <p className={s.hint} role="alert">Chủ đề này chưa đủ câu để luyện.</p>;
  return <ApiErrorNotice error={error} onRetry={retry} />;
}

/** Chủ đề khuyến nghị: `?topic=` (từ Hôm nay) nếu có câu đủ để luyện, nếu không thì khuyến nghị của máy chủ. */
function recommendation(ov: POverview, want: string | null) {
  const enough = (topic: string | null | undefined) => ov.topics.find((t) => t.topic === topic && t.available >= MIN_COUNT);
  return enough(want) ?? (ov.recommended && ov.recommended.count >= MIN_COUNT ? enough(ov.recommended.topic) : undefined);
}
