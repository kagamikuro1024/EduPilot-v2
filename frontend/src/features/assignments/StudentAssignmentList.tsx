"use client";

import { useMemo } from "react";
import { withCourse } from "@/shared/lib/courseHref";
import { CourseGate } from "@/shared/session/CourseGate";
import { useSession } from "@/shared/session/session";
import { ActionList, ActionRow, Button, ButtonLink, EmptyState, Page, PageHeader, PageState, Section } from "@/shared/ui";
import { formatFull, formatWhen } from "@/shared/lib/datetime";
import { useDeadlineClock } from "@/shared/lib/useDeadlineClock";
import s from "./StudentAssignment.module.css";
import { dueLabel, useMyAssignments, type StudentListItem } from "./assignmentApi";

/** Một dòng chữ trạng thái (US-P7-03 AC1): không điểm nháp, không cờ, không tiến độ chấm. */
function statusLine(a: StudentListItem): string {
  const m = a.my;
  switch (m.state) {
    case "NOT_SUBMITTED":
      return "Chưa nộp";
    case "GRADING":
      return "Đang chấm";
    case "GRADED":
      return "Đã có điểm";
    default:
      return `Đã nộp${m.submitted_at ? ` ${formatWhen(m.submitted_at)}` : ""}${m.late_days > 0 ? ` · Nộp muộn ${m.late_days} ngày` : ""}`;
  }
}

const GROUPS: Array<{ title: string; part: string; of: (a: StudentListItem) => boolean }> = [
  { title: "Cần nộp", part: "todo", of: (a) => a.my.state === "NOT_SUBMITTED" },
  { title: "Đã nộp, chờ điểm", part: "waiting", of: (a) => a.my.state === "SUBMITTED" || a.my.state === "GRADING" },
  { title: "Đã có điểm", part: "graded", of: (a) => a.my.state === "GRADED" },
];

/** `/assignments` của sinh viên (P-11-14, US-P7-03 AC11): ba nhóm, mỗi nhóm một Panel; dữ liệu của `GET …/assignments` (đã công bố, không rubric / đáp án). */
export function StudentAssignmentList() {
  const { realCourses } = useSession();
  return (
    <CourseGate title="Bài tập" kind="work" demo={null}>
      {(courseId) => <List courseId={courseId} active={realCourses?.find((c) => c.id === courseId)?.status === "ACTIVE"} />}
    </CourseGate>
  );
}

function List({ courseId, active }: { courseId: string; active: boolean }) {
  const q = useMyAssignments(courseId, false);
  const groups = useMemo(() => GROUPS.map((g) => ({
    ...g, rows: q.items.filter(g.of).map((a) => ({ a, due: Date.parse(a.due_at) })).sort((x, y) => x.due - y.due),
  })), [q.items]);
  const todo = groups[0].rows;
  const deadlines = useMemo(() => todo.map((x) => x.due), [todo]);
  const now = useDeadlineClock(deadlines);
  const today = new Date(now);
  const next = active ? todo.find((x) => x.due >= now)?.a.id : undefined;
  return (
    <Page kind="work">
      <PageHeader title="Bài tập" />
      <PageState
        query={q}
        loading={<Section title="Cần nộp" part="assignments-loading"><ActionList label="Bài tập" loading={3} /></Section>}
        isEmpty={() => q.items.length === 0}
        empty={<EmptyState title="Chưa có bài tập" />}
      >
        {groups.map((g) => {
          if (g.rows.length === 0) return null;
          return (
            <Section key={g.part} title={g.title} part={`assignments-${g.part}`}>
              <ActionList label={g.title}>
                {g.rows.map(({ a, due }) => {
                  const href = withCourse(`/assignments/${a.id}`, courseId);
                  const late = due < now;
                  const primary = a.id === next;
                  return (
                    <ActionRow
                      key={a.id}
                      href={href}
                      title={a.title}
                      context={statusLine(a)}
                      meta={<>Hạn {formatFull(a.due_at, today)} · {late ? <span className={s.overdue}>{dueLabel(a.due_at, now).replace("đã quá hạn", "Quá hạn")}</span> : dueLabel(a.due_at, now)}</>}
                      trailing={primary && <span aria-hidden className={s.chevron}>›</span>}
                      action={primary ? <ButtonLink href={href} variant="primary" size="sm">Nộp bài</ButtonLink> : undefined}
                      data={{ "data-part": "assignment-row" }}
                    />
                  );
                })}
              </ActionList>
            </Section>
          );
        })}
        {q.hasNextPage && (
          <div className={s.more} data-part="load-more">
            {q.isFetchNextPageError && <span role="alert">Chưa tải được</span>}
            <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage({ cancelRefetch: false })}>
              {q.isFetchNextPageError ? "Thử lại" : "Tải thêm"}
            </Button>
          </div>
        )}
      </PageState>
    </Page>
  );
}
