"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { apiClient } from "@/shared/data";
import { ActionList, ActionRow, Button, DefinitionList, EmptyState, Page, PageHeader, Panel, Section, Skeleton, TrendChart } from "@/shared/ui";
import { STATE_LABEL, dueLabel, useMyAssignments } from "@/features/assignments/assignmentApi";
import { formatFull, formatTime } from "@/shared/lib/datetime";
import { withCourse } from "@/shared/lib/courseHref";
import { useMinWidth } from "@/shared/lib/useMinWidth";
import { MeGrade, useMyGrades } from "./MeGrade";
import { EVENT_LABEL, STATUS_LABEL, attendanceSentence, dayMonthOf, signedPoints, type MyAttendance, type MyParticipation, type MyStudyTime } from "./meApi";
import s from "./Me.module.css";

const dayMonth = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

/** Số liệu đọc mới mỗi lần mở / quay lại tab (điểm danh không cache — luật 15); lỗi mạng giữ nội dung đã tải. */
function useMine<T>(courseId: string, leaf: string, query = "") {
  return useQuery({
    queryKey: ["me", courseId, leaf, query],
    staleTime: 0,
    refetchOnMount: "always",
    retry: false,
    queryFn: async ({ signal }) => (await apiClient.get<T>(`/courses/${courseId}/me/${leaf}${query}`, { signal })).data,
  });
}

/** Kết quả của tôi (DESIGN §14.9): điểm (P6), chuyên cần, điểm cộng phát biểu, nhịp học nhỏ ở cuối. Không xếp hạng, không so sánh. */
export function RealMe({ courseId }: { courseId: string }) {
  const att = useMine<MyAttendance>(courseId, "attendance", "?limit=100");
  const part = useMine<MyParticipation>(courseId, "participation", "?limit=10");
  const study = useMine<MyStudyTime>(courseId, "study-time", "?weeks=8");
  const grades = useMyGrades(courseId);
  const assigns = useMyAssignments(courseId);
  const retry = () => {
    void att.refetch();
    void part.refetch();
    void study.refetch();
  };
  // Chỉ dựng khi đủ dữ liệu của các khối trên (khối Điểm đổi chiều cao khi có dữ liệu: dựng sớm thì đẩy các khối dưới = CLS), rồi hiện từng lớp
  // khối ở các tác vụ riêng (một lần dựng cả trang là một tác vụ dài = TBT). Khối hiện sau luôn nằm DƯỚI khối hiện trước nên không đẩy gì.
  const [seen, setSeen] = useState(false); // chỉ chờ LẦN ĐẦU: "Thử lại" của khối Điểm đưa truy vấn về pending nhưng không được thay cả trang bằng khung xương
  if (!seen && att.data && part.data && !grades.isPending) setSeen(true);
  const stage = useStages(seen, 2);
  const failed = (!att.data && att.isError) || (!part.data && part.isError);
  return (
    <Page kind="read">
      <PageHeader title="Kết quả của tôi" />
      {failed ? (
        <ApiErrorNotice error={att.error ?? part.error} onRetry={retry} title="Không tải được kết quả của bạn. Dữ liệu của bạn không bị mất." />
      ) : !seen || !att.data || !part.data ? (
        <Panel><Skeleton lines={6} /></Panel>
      ) : (
        <>
          <MeGrade courseId={courseId} />
          <Attendance a={att.data.attendance} />
          {stage >= 1 && <Participation p={part.data.participation} />}
          {stage >= 1 && <Assignments courseId={courseId} list={assigns} />}
          {stage >= 2 && !assigns.isPending && study.data && <StudyTrend t={study.data} />}
        </>
      )}
    </Page>
  );
}

/** Số lớp khối đã được phép hiện (0…n): mỗi lớp thêm ở một tác vụ riêng sau khi lớp trước đã vẽ. */
function useStages(go: boolean, n: number) {
  const [k, setK] = useState(0);
  useEffect(() => {
    if (!go || k >= n) return;
    const id = window.setTimeout(() => setK((x) => x + 1), 0);
    return () => window.clearTimeout(id);
  }, [go, k, n]);
  return k;
}

/** Khối phụ: ở < 720 px gập sẵn (nút Mở / Gập ở hàng tiêu đề) để /me ≤ 1.600 px ở 375 (US-UX91-20 AC8); từ 720 px luôn mở. */
function Fold({ title, part, children }: { title: string; part?: string; children: ReactNode }) {
  const wide = useMinWidth(720);
  const [manual, setManual] = useState<boolean | null>(null);
  const open = wide || (manual ?? false);
  return (
    <Section
      title={title}
      part={part}
      action={!wide && <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setManual(!open)}>{open ? "Gập" : "Mở"}</Button>}
    >
      {open ? children : null}
    </Section>
  );
}

/** Bài tập đã công bố của lớp: tên · hạn · trạng thái bằng chữ, mở sang `/assignments/{id}` (US-P7-03 AC10). */
function Assignments({ courseId, list }: { courseId: string; list: ReturnType<typeof useMyAssignments> }) {
  if (list.isPending) return <Section title="Bài tập" part="me-assignments"><ActionList label="Bài tập" loading={2} /></Section>;
  if (list.isError) return null; // lỗi của khối phụ không che các khối đã tải
  return (
    <Fold title="Bài tập" part="me-assignments">
      {list.items.length === 0 ? (
        <EmptyState title="Lớp chưa có bài tập" />
      ) : (
        <ActionList label="Bài tập">
          {list.items.map((a) => (
            <ActionRow
              key={a.id}
              href={withCourse(`/assignments/${a.id}`, courseId)}
              title={a.title}
              meta={`Hạn ${formatFull(a.due_at)} · ${dueLabel(a.due_at)} · ${STATE_LABEL[a.my.state]}`}
              data={{ "data-part": "me-assignment-row" }}
            />
          ))}
        </ActionList>
      )}
    </Fold>
  );
}

function Attendance({ a }: { a: MyAttendance["attendance"] }) {
  const missed = a.sessions.filter((x) => x.status !== "PRESENT" || x.checked_in_at);
  return (
    <Section title="Chuyên cần">
      {a.recorded === 0 ? (
        <EmptyState title="Chưa có buổi nào được điểm danh" />
      ) : (
        <>
          <p className={s.headline}>{attendanceSentence(a)}</p>
          {missed.length > 0 && <div className={s.dense}><DefinitionList items={missed.map((x) => ({ term: `Buổi ${x.session_no} · ${dayMonthOf(x.starts_at)}`, value: `${STATUS_LABEL[x.status] ?? x.status}${x.checked_in_at ? ` · Điểm danh lúc ${formatTime(x.checked_in_at)}` : ""}` }))} /></div>}
        </>
      )}
    </Section>
  );
}

/** Cùng loại và cùng điểm gom một dòng: "Phát biểu +0,25 — 20/10, 19/10". Thứ tự lần đầu xuất hiện. */
function groupEvents(events: MyParticipation["participation"]["events"]) {
  const groups = new Map<string, { term: string; days: string[] }>();
  for (const e of events) {
    const term = `${EVENT_LABEL[e.type] ?? e.type} ${signedPoints(e.points)}`;
    const g = groups.get(term) ?? { term, days: [] };
    g.days.push(dayMonth(e.date));
    groups.set(term, g);
  }
  return [...groups.values()].map((g) => ({ term: g.term, value: g.days.join(", ") }));
}

function Participation({ p }: { p: MyParticipation["participation"] }) {
  return (
    <Section title="Điểm cộng đã ghi">
      {p.events.length === 0 && p.speak_count === 0 ? (
        <EmptyState title="Chưa có điểm cộng nào được ghi" />
      ) : (
        <>
          <p className={s.headline}>{`Phát biểu ${p.speak_count} lần · ${signedPoints(p.points_total)}`}</p>
          <div className={s.dense}><DefinitionList items={groupEvents(p.events)} /></div>
        </>
      )}
    </Section>
  );
}

/** Xu hướng 8 tuần chỉ để tham khảo: không "mục tiêu", không so sánh, không tô đỏ tuần thấp (US-P5-06 AC5). */
function StudyTrend({ t }: { t: MyStudyTime }) {
  if (!t.tracking.enabled) return <Section title="Thời gian học"><p className={s.sub}>Đang tắt</p></Section>;
  if (t.weeks.length === 0 && t.this_week_minutes === 0) return null;
  const varied = t.weeks.some((w) => w.minutes !== t.weeks[0].minutes);
  return (
    <Fold title="Thời gian học">
      {varied && (
        <div className={s.trend}>
          <TrendChart label="Phút học mỗi tuần" height={96} points={t.weeks.map((w) => ({ x: dayMonthOf(w.week_start), full: `Tuần từ ${dayMonthOf(w.week_start)}`, y: w.minutes }))} format={(v) => `${v} phút`} />
        </div>
      )}
      <p className={s.sub}>{`Tuần này: ${t.this_week_minutes} phút`}</p>
    </Fold>
  );
}
