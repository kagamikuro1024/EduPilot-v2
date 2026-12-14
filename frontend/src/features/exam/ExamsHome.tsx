"use client";

import { useQueries } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiErrorNotice, apiClient, fieldErrors, useCursorList, useIdempotentMutation } from "@/shared/data";
import { useClassCourse } from "@/features/members/classApi";
import { useSession } from "@/shared/session/session";
import { ActionList, ActionRow, Button, ButtonLink, EmptyState, Field, Input, Page, PageHeader, PageState, Panel, Section, Skeleton, type Tone } from "@/shared/ui";
import { formatFull } from "@/shared/lib/datetime";
import { useDeadlineClock } from "@/shared/lib/useDeadlineClock";
import { eKey, ePath, STATUS_LABEL, windowLine, type ExamDetail, type ExamRow, type ExamStatus, type StudentExam } from "./examApi";
import { examAction, examWindow, primaryExam, type ExamWindow } from "./studentExamAction";
import s from "./Exam.module.css";

const TONE: Record<ExamStatus, Tone> = { DRAFT: "neutral", SCHEDULED: "blue", OPEN: "green", CLOSED: "amber", PUBLISHED: "neutral" };

/** `/exams`: Staff thấy bảng việc theo trạng thái (US-PE-04 AC12); sinh viên thấy bài của lớp mình (AC13). */
export function ExamsHome() {
  const { role } = useSession();
  return role === "student" ? <StudentExams /> : <StaffExams />;
}

// ---- Giảng viên / TA ---------------------------------------------------------------------------------------------------------

function StaffExams() {
  const cc = useClassCourse();
  if (cc.state === "loading") return <Page kind="work"><PageHeader title="Bài thi" /><Panel><Skeleton lines={6} /></Panel></Page>;
  if (cc.state === "none")
    return (
      <Page kind="work">
        <PageHeader title="Bài thi" />
        <Panel>
          <EmptyState title="Chưa chọn lớp" />
        </Panel>
      </Page>
    );
  return <Board courseId={cc.course.id} />;
}

const GROUPS: Array<{ title: string; of: (e: ExamRow) => boolean; order: (a: ExamRow, b: ExamRow) => number }> = [
  { title: "Đang mở", of: (e) => e.effective_status === "OPEN", order: (a, b) => (a.closes_at ?? "").localeCompare(b.closes_at ?? "") },
  { title: "Sắp tới", of: (e) => e.effective_status === "SCHEDULED", order: (a, b) => (a.opens_at ?? "").localeCompare(b.opens_at ?? "") },
  { title: "Đã đóng", of: (e) => e.effective_status === "CLOSED" || e.effective_status === "PUBLISHED", order: (a, b) => (b.closes_at ?? "").localeCompare(a.closes_at ?? "") },
  { title: "Nháp", of: (e) => e.effective_status === "DRAFT", order: (a, b) => b.created_at.localeCompare(a.created_at) },
];

function Board({ courseId }: { courseId: string }) {
  const [creating, setCreating] = useState(false);
  const list = useCursorList<ExamRow>(eKey(courseId, "list"), ePath(courseId), { limit: 100 });
  return (
    <Page kind="work">
      <PageHeader title="Bài thi" primary={{ label: "Tạo bài thi", icon: <Plus aria-hidden />, onClick: () => setCreating(true), expanded: creating }} />
      {creating && <NewExam courseId={courseId} onCancel={() => setCreating(false)} />}
      <PageState
        query={list}
        isEmpty={() => list.items.length === 0}
        loading={<Panel><ActionList loading={5} label="Đang tải bài thi" /></Panel>}
        empty={
          <Panel>
            <EmptyState title="Chưa có bài thi nào" />
          </Panel>
        }
        showTechnical
      >
        {GROUPS.map((g) => {
          const rows = list.items.filter(g.of).sort(g.order);
          if (rows.length === 0) return null;
          return (
            <Section key={g.title} title={g.title}>
              <ActionList label={g.title}>
                {rows.map((e) => (
                  <ActionRow
                    key={e.id}
                    tone={TONE[e.effective_status]}
                    title={e.title}
                    context={windowLine(e)}
                    meta={e.attempts.started > 0 ? `${e.attempts.started} sinh viên đã bắt đầu` : e.effective_status === "DRAFT" ? "Chưa lên lịch" : undefined}
                    href={e.effective_status === "CLOSED" || e.effective_status === "PUBLISHED" ? `/exams/${e.id}/results?course=${courseId}` : `/exams/${e.id}`}
                  />
                ))}
              </ActionList>
            </Section>
          );
        })}
        {list.hasNextPage && <div className={s.more}><Button onClick={() => void list.fetchNextPage()} loading={list.isFetchingNextPage}>Xem thêm</Button></div>}
      </PageState>
    </Page>
  );
}

/** Tạo bài nháp chỉ cần tiêu đề; giờ, câu hỏi và cài đặt điền ở trang soạn (`/exams/[id]`). */
function NewExam({ courseId, onCancel }: { courseId: string; onCancel: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const create = useIdempotentMutation<string, ExamDetail>((t, key) => apiClient.post<ExamDetail>(ePath(courseId), { title: t }, { idempotencyKey: key }));
  const fe = fieldErrors(create.error);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await create.mutate(title.trim());
      router.push(`/exams/${r.data.id}`);
    } catch {
      /* lỗi hiện ngay dưới ô; chữ đã gõ giữ nguyên */
    }
  }
  return (
    <form className={s.newExam} onSubmit={submit} noValidate aria-label="Bài thi mới">
      <Field label="Tiêu đề" required error={fe.title} className={s.grow}>
        {(id, by) => <Input id={id} aria-describedby={by} invalid={Boolean(fe.title)} value={title} maxLength={120} autoFocus placeholder="Kiểm tra tuần 9" onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <Button type="submit" loading={create.pending} disabled={title.trim() === ""}>Tạo bản nháp</Button>
      <Button variant="text" onClick={onCancel}>Bỏ qua</Button>
      {create.error && !Object.keys(fe).length && <ApiErrorNotice error={create.error} showTechnical />}
    </form>
  );
}

// ---- Sinh viên ---------------------------------------------------------------------------------------------------------------

function StudentExams() {
  const { realCourses, realCourseId } = useSession();
  const mine = realCourses?.filter((c) => c.role_in_course === "STUDENT" && (realCourseId === "all" || realCourseId === c.id || !realCourseId)) ?? [];
  const lists = useQueries({ queries: mine.map((c) => ({
    queryKey: eKey(c.id, "mine"),
    queryFn: async ({ signal }: { signal: AbortSignal }) => (await apiClient.get<{ items: StudentExam[] }>(ePath(c.id), { signal, query: { limit: 100 } })).data,
  })) });
  const windows: ExamWindow[] = [];
  const boards = lists.map((list, i) => STUDENT_GROUPS.map((g) => ({
    title: g.title,
    rows: (list.data?.items ?? []).filter(g.of).sort(g.order).map((e) => {
      const window = examWindow(e, mine[i].status === "ACTIVE");
      if (window) windows.push(window);
      return e;
    }),
  })));
  const now = useDeadlineClock(windows.map((w) => w.last));
  const primary = primaryExam(windows, now);
  if (!realCourses) return <Page kind="read"><PageHeader title="Bài thi" /><Panel><Skeleton lines={5} /></Panel></Page>;
  if (mine.length === 0)
    return (
      <Page kind="read">
        <PageHeader title="Bài thi" />
        <Panel>
          <EmptyState title="Chưa có bài thi" />
        </Panel>
      </Page>
    );
  return (
    <Page kind="read">
      <PageHeader title="Bài thi" />
      {mine.map((c, i) => (
        <CourseExams key={c.id} list={lists[i]} groups={boards[i]} primary={primary} code={mine.length > 1 ? c.class_code : undefined} />
      ))}
    </Page>
  );
}

const STUDENT_GROUPS: Array<{ title: string; of: (e: StudentExam) => boolean; order: (a: StudentExam, b: StudentExam) => number }> = [
  { title: "Đang mở", of: (e) => e.status === "OPEN", order: (a, b) => (a.closes_at ?? "").localeCompare(b.closes_at ?? "") },
  { title: "Sắp tới", of: (e) => e.status === "SCHEDULED", order: (a, b) => (a.opens_at ?? "").localeCompare(b.opens_at ?? "") },
  { title: "Đã có điểm", of: (e) => e.status === "PUBLISHED", order: (a, b) => (b.closes_at ?? "").localeCompare(a.closes_at ?? "") },
  { title: "Đã đóng", of: (e) => e.status === "CLOSED", order: (a, b) => (b.closes_at ?? "").localeCompare(a.closes_at ?? "") },
];

function scoreLabel(value: string) {
  return value.replace(/(?:\.0+|(\.\d*?[1-9])0+)$/, "$1").replace(".", ",");
}

function contextFor(e: StudentExam): string | undefined {
  const dur = e.duration_minutes ? ` · ${e.duration_minutes} phút` : "";
  if (e.status === "OPEN") return `Mở đến ${e.closes_at ? formatFull(e.closes_at) : "—"}${dur}`;
  if (e.status === "SCHEDULED") return `Mở lúc ${e.opens_at ? formatFull(e.opens_at) : "—"}${dur}`;
  if (e.status === "PUBLISHED") return e.my_score != null ? undefined : e.my_attempt ? "Chưa có điểm" : "Không làm bài";
  return e.my_attempt ? "Đã nộp — điểm hiện khi giảng viên công bố" : "Đã đóng";
}

function CourseExams({ list, groups, primary, code }: {
  list: { data: { items: StudentExam[] } | undefined; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  groups: { title: string; rows: StudentExam[] }[];
  primary?: StudentExam;
  code?: string;
}) {
  return (
    <PageState
      query={list}
      isEmpty={() => !list.data?.items.length}
      loading={<Panel><ActionList loading={3} label="Đang tải bài thi" /></Panel>}
      empty={<Panel><EmptyState title={code ? `Lớp ${code}` : "Chưa có bài thi"} /></Panel>}
    >
      {groups.map((g) => {
        if (g.rows.length === 0) return null;
        return (
          <Section key={g.title} title={code ? `${g.title} · lớp ${code}` : g.title}>
            <ActionList label={g.title}>
              {g.rows.map((e) => {
                const act = examAction(e);
                const href = act ? `/exams/${e.id}/take` : undefined;
                const score = e.status === "PUBLISHED" && e.my_score != null
                  ? <span className={s.studentScore}>{scoreLabel(e.my_score)} / {scoreLabel(e.max_score)}</span>
                  : undefined;
                return (
                  <ActionRow
                    key={e.id}
                    tone={TONE[e.status]}
                    title={e.title}
                    context={contextFor(e)}
                    meta={e.status === "PUBLISHED" ? undefined : STATUS_LABEL[e.status]}
                    href={href}
                    trailing={score}
                    action={href && e === primary ? <ButtonLink href={href} variant="primary" title={act === "Bắt đầu làm bài" ? "Đồng hồ chạy ngay khi bấm." : undefined}>{act}</ButtonLink> : undefined}
                  />
                );
              })}
            </ActionList>
          </Section>
        );
      })}
    </PageState>
  );
}
