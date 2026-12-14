"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ApiError, ApiErrorNotice, useIdempotentMutation, useSSE, type ApiResult } from "@/shared/data";
import { Markdown } from "@/shared/domain";
import { makeExamClock } from "@/shared/lib/examClock";
import { useSession } from "@/shared/session/session";
import { Button, EmptyState, InlineNotice, Page, PageHeader, Panel, Skeleton } from "@/shared/ui";
import { formatFull, formatTime } from "@/shared/lib/datetime";
import { StudentResultView } from "../results/StudentResult";
import { IntegrityNotice } from "./IntegrityNotice";
import { TakeRunning } from "./TakeRunning";
import { getMine, isNone, isRunning, newTabId, sleep, startAttempt, type Mine, type NoAttempt, type Running, type Submitted } from "./takeApi";
import { readStoredTab } from "./useWriter";
import s from "./Take.module.css";

type Ready = { kind: "ready"; course: string; mine: Mine; prevWriter: boolean; startedHere: boolean };
type Load = { kind: "error"; error: unknown; course: string | null } | Ready;
const hhmmss = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(11, 19);

/**
 * `/exams/[id]/take` (sinh viên): theo trạng thái — chưa bắt đầu → màn giới thiệu; đang làm → màn làm bài; đã nộp → tóm tắt (không đề, không đúng / sai).
 * Lớp của bài không có trong đường dẫn: thử lớp gợi ý (`?course=`), lớp đang chọn rồi các lớp sinh viên còn lại, lấy lớp đầu tiên trả về bài.
 */
export function ExamTake({ id }: { id: string }) {
  const hint = useSearchParams().get("course");
  const { realCourses, realCourseId, identity } = useSession();
  const [clock] = useState(makeExamClock);
  const [tab] = useState(newTabId); // mã tab: sinh mỗi lần tải trang, chỉ ở bộ nhớ của trang
  const subject = identity?.sub;
  const courses = (realCourses ?? []).filter((c) => c.role_in_course === "STUDENT").map((c) => c.id);
  // Session chuyển `?course=` thành lớp đã chọn rồi xóa tham số; cùng thứ tự có quyền thì vẫn là một lượt đọc.
  const orderKey = realCourses ? [hint, realCourseId, ...courses].filter((c, i, a): c is string => !!c && courses.includes(c) && a.indexOf(c) === i).join(",") : null;
  const scope = useMemo(() => orderKey === null ? null : { id, order: orderKey ? orderKey.split(",") : [], subject }, [id, orderKey, subject]);
  const [retry, setRetry] = useState<{ scope: typeof scope; course: string } | null>(null);
  const [result, setResult] = useState<{ scope: typeof scope; retry: typeof retry; value: Load } | null>(null);
  const load = result?.scope === scope && result.retry === retry ? result.value : null;

  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    const { signal } = controller;
    const manual = retry?.scope === scope ? retry.course : null;
    const stored = readStoredTab(scope.id);
    (async () => {
      let last: unknown = null;
      let course: string | null = null;
      for (let i = manual ? scope.order.indexOf(manual) : 0; i < scope.order.length; i++) {
        if (signal.aborted) return;
        const c = scope.order[i];
        course = c;
        try {
          // `writer.is_you` nhận ra người ghi của chính trang vừa tải lại (SRS 4.3.5).
          const mine = await getMine(clock, c, scope.id, stored ?? undefined, signal, c === manual ? false : undefined);
          if (!signal.aborted) setResult({ scope, retry, value: { kind: "ready", course: c, mine, prevWriter: isRunning(mine) && mine.attempt.writer.is_you, startedHere: false } });
          return;
        } catch (e) {
          last = e;
          if (!(e instanceof ApiError && (e.status === 404 || e.status === 403))) break;
        }
      }
      if (!signal.aborted) setResult({ scope, retry, value: { kind: "error", error: last ?? new ApiError({ status: 404, code: "NOT_FOUND" }), course } });
    })();
    return () => controller.abort();
  }, [scope, retry, clock]);

  function setReady(value: Ready) {
    setResult((current) => current?.scope === scope && current.retry === retry ? { ...current, value } : current);
  }

  /** Hỏi lại máy chủ (sau khi nộp / hết giờ): lặp tới khi `until` đúng. */
  async function refresh(course: string, until: (m: Mine) => boolean) {
    for (let n = 0; n < 15; n++) {
      try {
        const mine = await getMine(clock, course, id, tab);
        if (until(mine)) {
          setReady({ kind: "ready", course, mine, prevWriter: false, startedHere: false });
          return;
        }
      } catch {
        /* mạng chập chờn: thử lại */
      }
      await sleep(2000);
    }
  }

  // Công bố (hoặc điểm đổi sau công bố): đọc lại trạng thái để màn đã nộp chuyển sang kết quả (SRS 4.8.2).
  useSSE("exam.published", () => {
    if (load?.kind === "ready") void refresh(load.course, (m) => !isRunning(m));
  });

  if (!load) return <Page kind="read"><PageHeader title="Bài thi" back={{ href: "/exams", label: "Bài thi" }} /><Panel><Skeleton lines={5} /></Panel></Page>;
  if (load.kind === "error") {
    const gone = load.error instanceof ApiError && (load.error.status === 404 || load.error.status === 403);
    return (
      <Page kind="read">
        <PageHeader title="Bài thi" back={{ href: "/exams", label: "Bài thi" }} />
        {gone ? <Panel><EmptyState title="Không tìm thấy bài thi" /></Panel> : <ApiErrorNotice error={load.error} onRetry={() => {
          const course = load.course;
          if (course) setRetry((current) => current === retry ? { scope, course } : current);
        }} />}
      </Page>
    );
  }
  const { course, mine } = load;
  if (isNone(mine)) {
    return <Intro mine={mine} onStarted={(r) => setReady({ kind: "ready", course, mine: r, prevWriter: false, startedHere: true })} start={(key) => startAttempt(clock, course, id, tab, key)} />;
  }
  if (isRunning(mine)) {
    return (
      <TakeRunning
        key={mine.attempt.id}
        courseId={course}
        examId={id}
        initial={mine}
        tab={tab}
        clock={clock}
        userId={identity?.sub ?? "anon"}
        prevWriter={load.prevWriter}
        startedHere={load.startedHere}
        onFinished={() => void refresh(course, (m) => !isRunning(m))}
        onExpired={() => void refresh(course, (m) => !isRunning(m))}
      />
    );
  }
  return <Done course={course} id={id} mine={mine as Submitted} />;
}

function Intro({ mine, start, onStarted }: { mine: NoAttempt; start: (key: string) => Promise<ApiResult<Running>>; onStarted: (r: Running) => void }) {
  const e = mine.exam;
  const run = useIdempotentMutation<void, Running>((_v, key) => start(key));
  const [nowMs] = useState(() => Date.now()); // một lần khi mở màn giới thiệu
  const [seen, setSeen] = useState(false); // đã thấy câu minh bạch (AC6): nút Bắt đầu chỉ bấm được sau đó
  const minutesLeft = e.closes_at ? Math.max(0, Math.floor((Date.parse(e.closes_at) - nowMs) / 60_000)) : null;
  const short = e.status === "OPEN" && e.duration_minutes && minutesLeft !== null && minutesLeft < e.duration_minutes;
  return (
    <Page kind="read">
      <PageHeader title={e.title} back={{ href: "/exams", label: "Bài thi" }} />
      <Panel>
      <div className={s.intro}>
        {e.instructions && <Markdown source={e.instructions} />}
        {e.status === "OPEN" && (
          <>
            <p className={s.introNote}>Bạn có {e.duration_minutes} phút. Đồng hồ chạy ngay khi bạn bấm Bắt đầu và không dừng lại nếu bạn thoát.</p>
            {e.kind !== "MCQ" && <p className={s.introNote}>Bài này có phần lập trình, cần màn hình ≥ 1024 px.</p>}
            {short && e.closes_at && <p className={s.introNote}>Bài thi đóng lúc {formatTime(e.closes_at)}, bạn chỉ còn {minutesLeft} phút.</p>}
            <IntegrityNotice onSeen={() => setSeen(true)} />
            {run.error && <ApiErrorNotice error={run.error} onRetry={() => void run.retry().then((r) => r && onStarted(r.data), () => undefined)} />}
            <div>
              <Button variant="primary" loading={run.pending} disabled={!seen} onClick={() => void run.mutate().then((r) => onStarted(r.data), () => undefined)}>Bắt đầu làm bài</Button>
            </div>
          </>
        )}
        {e.status === "SCHEDULED" && <InlineNotice>Bài thi mở lúc {e.opens_at ? formatFull(e.opens_at) : "—"}. Bạn có {e.duration_minutes} phút để làm.</InlineNotice>}
        {(e.status === "CLOSED" || e.status === "PUBLISHED") && <InlineNotice>Bạn không làm bài này.</InlineNotice>}
      </div>
      </Panel>
    </Page>
  );
}

function Done({ course, id, mine }: { course: string; id: string; mine: Submitted }) {
  const a = mine.attempt;
  const published = mine.exam.status === "PUBLISHED";
  const when = hhmmss(a.submitted_at);
  return (
    <Page kind="read">
      <PageHeader title={mine.exam.title} back={{ href: "/exams", label: "Bài thi" }} />
      <div className={s.done} data-part="submitted">
        <Panel>
        {published ? (
          <StudentResultView course={course} exam={id} attempt={a.id} />
        ) : (
          <InlineNotice tone="success" title={a.submit_reason === "MANUAL" ? `Đã nộp lúc ${when}.` : `Hết giờ — bài của bạn đã được nộp lúc ${when}.`}>
            {mine.exam.status === "CLOSED" ? "Điểm đang được chấm." : `Điểm sẽ hiện khi bài thi đóng với cả lớp${mine.exam.closes_at ? ` (${formatFull(mine.exam.closes_at)})` : ""}.`}
          </InlineNotice>
        )}
        </Panel>
      </div>
    </Page>
  );
}
