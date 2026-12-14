"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { cleanCode, JOIN_CODE_EXAMPLE, JOIN_CODE_HINT } from "@/features/join/JoinScreen";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { useSession } from "@/shared/session/session";
import { withCourse } from "@/shared/lib/courseHref";
import { ActionList, EmptyState, ActionRow, Button, ButtonLink, Field, InlineNotice, Input, Page, PageHeader, Section, Skeleton, StatusText } from "@/shared/ui";
import s from "./Today.module.css";
import { formatTime, formatWhen } from "@/shared/lib/datetime";
import { longDate } from "./format";
import { useToday, type StudentToday as Data, type TodayItem, type TodaySession } from "./todayApi";

const CTA: Record<string, string> = { VERIFY_EMAIL: "Xác minh email", ASSIGNMENT_GRADED: "Xem điểm", ASSIGNMENT_DUE: "Mở bài tập", ASSIGNMENT_APPEAL_REPLY: "Xem phản hồi", NEW_DOCUMENT: "Mở thư viện", EXAM_RESULT: "Xem kết quả", EXAM_APPEAL_REPLY: "Xem phản hồi", EXAM_IN_PROGRESS: "Làm tiếp", EXAM_OPEN: "Vào làm bài", EXAM_UPCOMING: "Xem bài thi", PRACTICE_WEAK_TOPIC: "Luyện tập", STAFF_ANSWER_UNREAD: "Xem trả lời" };
const STATE: Record<TodaySession["state"], { label: string; tone: "green" | "amber" | "neutral" }> = {
  NOW: { label: "Đang diễn ra", tone: "green" },
  NEXT: { label: "Sắp tới", tone: "amber" },
  DONE: { label: "Đã xong", tone: "neutral" } };

/** "Hôm nay" của sinh viên: MỘT việc nên làm, dòng thời gian hôm nay, chỗ học dở. Không thẻ số liệu, không biểu đồ. */
export function StudentToday() {
  const { user } = useSession();
  const q = useToday<Data>();
  const first = user.name.split(" ").slice(-1)[0];
  const d = q.data;
  return (
    <Page kind="read">
      <PageHeader title={`Chào ${first}`} meta={[longDate(new Date()), d?.no_course ? "bạn chưa vào lớp nào" : undefined]} />
      {!d ? (
        q.isError ? <ApiErrorNotice error={q.error} onRetry={() => void q.refetch()} title="Chưa tải được việc hôm nay. Dữ liệu của bạn không bị ảnh hưởng." /> : <Skeleton lines={4} />
      ) : (
        <Body d={d} retry={q.isError ? () => void q.refetch() : undefined} />
      )}
    </Page>
  );
}

function Body({ d, retry }: { d: Data; retry?: () => void }) {
  const { realCourseId } = useSession();
  const rec = d.recommended;
  const rowRec = rec && rec.kind !== "JOIN_CODE" ? rec : null; // chưa vào lớp: ô nhập mã thay cho khuyến nghị
  const calm = !rec && !d.no_course;
  const recent = latestPerThread(d.continue);
  return (
    <>
      {retry && (
        <InlineNotice tone="warning" compact action={<Button size="sm" onClick={retry}>Thử lại</Button>}>
          Chưa làm mới được. Đang hiện dữ liệu lần trước.
        </InlineNotice>
      )}
      {rowRec && (
        <Section title="Việc nên làm tiếp">
          <ActionList label="Việc nên làm">
            <Recommended item={rowRec} courseId={realCourseId} />
          </ActionList>
        </Section>
      )}
      {d.no_course && (
        <Section title={rowRec ? "Vào lớp bằng mã" : "Nhập mã tham gia lớp"}>
          <JoinCodeBox primary={!rowRec?.href} />
        </Section>
      )}
      {calm && (
        <Section title="Việc nên làm tiếp">
          <EmptyState title="Hôm nay bạn không có việc gấp" />
        </Section>
      )}
      {d.timeline.length > 0 && (
        <Section title="Hôm nay">
          <ActionList label="Lịch hôm nay">
            {d.timeline.map((t) => (
              <ActionRow
                key={`${t.course.id}-${t.at}`}
                tone={t.state === "NOW" ? "green" : "neutral"}
                title={t.title}
                context={`${formatWhen(t.at)}–${formatTime(t.ends_at)}${t.place ? ` · ${t.place}` : ""}`}
                meta={<StatusText tone={STATE[t.state].tone}>{STATE[t.state].label}</StatusText>}
                href="/calendar"
                action={t.checkin_link ? <ButtonLink href={`/checkin?course=${t.course.id}`} variant="secondary" size="sm">Điểm danh</ButtonLink> : undefined}
              />
            ))}
          </ActionList>
        </Section>
      )}
      {recent.length > 0 && (
        <Section title="Tiếp tục học">
          <ActionList label="Tiếp tục học">
            {recent.map((c) => (
              <ActionRow key={c.id} title={c.title} context={`Lớp ${c.course.class_code} · ${formatWhen(c.at)}`} href={c.href} />
            ))}
          </ActionList>
        </Section>
      )}
    </>
  );
}

/** Một phiên gần nhất cho mỗi cặp (tiêu đề, lớp), tối đa 3 hàng (US-UX91-11 AC2). */
function latestPerThread(items: Data["continue"]) {
  const best = new Map<string, Data["continue"][number]>();
  for (const c of items) {
    const k = `${c.course.id}|${c.title.trim().toLowerCase()}`;
    const cur = best.get(k);
    if (!cur || new Date(c.at).getTime() > new Date(cur.at).getTime()) best.set(k, c);
  }
  return [...best.values()].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 3);
}

function Recommended({ item, courseId }: { item: TodayItem; courseId: string | null }) {
  const href = item.href ? withCourse(item.href, courseId) : undefined;
  return (
    <ActionRow
      tone={item.urgency === "overdue" ? "red" : item.urgency === "high" ? "amber" : "neutral"}
      href={href}
      redThread={Boolean(href)}
      title={item.title}
      context={item.reason}
      meta={item.estimate_minutes ? `Khoảng ${item.estimate_minutes} phút` : undefined}
      action={
        href ? (
          <ButtonLink href={href} variant="primary" data-part="primary-action">
            {CTA[item.kind] ?? "Mở"}
          </ButtonLink>
        ) : undefined
      }
    />
  );
}

/** Ô nhập mã ngay trên trang: 7 ký tự, nhập xong chuyển `/join/<mã>` (xem trước rồi vào lớp). */
function JoinCodeBox({ primary }: { primary: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const hint = useId();
  return (
    <form
      className={s.codeBox}
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 7) router.push(`/join/${code}`);
      }}
    >
      <div className={s.codeRow}>
        <Field label="Mã tham gia lớp">
          {(id) => <Input id={id} aria-describedby={hint} className={s.codeInput} value={code} onChange={(e) => setCode(cleanCode(e.target.value))} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder={JOIN_CODE_EXAMPLE} />}
        </Field>
        <Button type="submit" variant={primary ? "primary" : "secondary"} data-part={primary ? "primary-action" : undefined} disabled={code.length !== 7}>Tiếp tục</Button>
      </div>
      <p id={hint} className={s.note}>{JOIN_CODE_HINT}</p>
    </form>
  );
}
