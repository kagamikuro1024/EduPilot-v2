"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { apiClient } from "@/shared/data";
import { markRedThread } from "@/shared/motion/redThread";
import { ActionList, ActionRow, Button, ButtonLink } from "@/shared/ui";
import s from "./Today.module.css";
import { classLabel, withoutClass } from "./format";
import { TODAY_KEY, type TodayItem } from "./todayApi";

const CTA: Record<string, string> = {
  JOIN_REQUEST: "Xem yêu cầu",
  EMAIL_MISMATCH: "Xem và xác nhận",
  LLM_PROVIDER_ERROR: "Mở cấu hình AI",
  LLM_BUDGET_EXHAUSTED: "Mở cấu hình AI",
  LLM_BUDGET_WARN: "Mở cấu hình AI",
  COURSE_NO_TEACHER: "Gán giảng viên",
  INVITE_EXPIRED: "Gửi lại lời mời",
  PUBLISH_PENDING: "Công bố",
  GRADING_REVIEW: "Xem bài",
  GRADING_ERROR: "Mở hàng chờ",
  UNMATCHED_SUBMISSION: "Xem bài chưa khớp",
  APPEAL: "Xem yêu cầu",
  SESSION_UNMARKED: "Điểm danh",
  CHECKIN_REVIEW: "Xem lượt cần xem",
  AI_CONFIRM: "Xem câu trả lời",
  POST_REPORTED: "Xem bài bị báo cáo",
  QUESTION_REVIEW: "Duyệt câu hỏi",
  EXAM_APPEAL: "Xem phúc khảo",
  EXAM_SIMILARITY: "Xem bài trùng",
  EXAM_GRADE_ERROR: "Xem bài lỗi",
  EXAM_PUBLISH_HOLD: "Xem bài thi",
  GRADE_SCHEME_UNCONFIRMED: "Xem công thức",
  GUIDANCE_PENDING: "Xem gợi ý chấm",
  GUIDANCE_STALE: "Xem gợi ý chấm",
  STUDENT_ATTENTION: "Xem sinh viên",
  DEAD_LETTER: "Xem việc lỗi",
  COURSE_TICKETS_STALLED: "Mở hộp thư",
};

type Group = "urgent" | "today" | "later";
const GROUPS: Array<{ key: Group; label: string }> = [
  { key: "urgent", label: "Gấp" },
  { key: "today", label: "Hôm nay" },
  { key: "later", label: "Khi rảnh" },
];
const QUIET_KINDS = new Set(["EXAM_SIMILARITY", "UNMATCHED_SUBMISSION"]);
/** Nhóm tính ở frontend từ `urgency` và `kind` (US-UX91-10 AC1); thứ tự máy chủ giữ nguyên trong nhóm. */
export const groupOf = (a: Pick<TodayItem, "urgency" | "kind">): Group => (a.urgency !== "normal" ? "urgent" : QUIET_KINDS.has(a.kind) ? "later" : "today");

/** Các việc đã xếp đúng thứ tự máy chủ trả, chia nhóm có nhãn chữ. `showClass`: chế độ "Tất cả lớp của tôi" ghi rõ lớp nào. */
export function TodayActions({ actions, showClass, canDismiss }: { actions: TodayItem[]; showClass: boolean; canDismiss: boolean }) {
  const qc = useQueryClient();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<string | null>(null);

  async function dismiss(a: TodayItem) {
    if (!a.course) return;
    setFailed(null);
    try {
      await apiClient.post(`/courses/${a.course.id}/setup/dismiss`);
      setGone((g) => new Set(g).add(a.id)); // ẩn khi máy chủ đã nhận: không có hoàn tác nên không cần lạc quan; hàng không biến mất khi lời gọi chưa đi
      await qc.invalidateQueries({ queryKey: TODAY_KEY });
    } catch {
      setFailed("Chưa bỏ qua được. Hãy thử lại.");
    }
  }
  const visible = actions.filter((a) => !gone.has(a.id));
  const groups = GROUPS.map((g) => ({ ...g, items: visible.filter((a) => groupOf(a) === g.key) })).filter((g) => g.items.length > 0);
  let primary: TodayItem | undefined;
  for (const g of groups) {
    primary = g.items.find((a) => a.href && a.kind !== "COURSE_SETUP" && !a.steps);
    if (primary) break;
  }
  const toggle = (id: string) => setOpen((o) => (o.has(id) ? new Set([...o].filter((x) => x !== id)) : new Set(o).add(id)));

  return (
    <>
      {failed && <p className={s.note} role="status">{failed}</p>}
      {groups.map((g) => (
        <section key={g.key} className={s.group} data-group={g.key} aria-labelledby={`today-g-${g.key}`}>
          <h3 id={`today-g-${g.key}`} className={s.groupTitle} aria-label={`${g.label}, ${g.items.length} việc`}>
            {g.label} · {g.items.length}
          </h3>
          <ActionList label={g.label}>
            {g.items.map((a) => (
              <ActionRow
                key={a.id}
                tone={g.key !== "urgent" ? "neutral" : a.urgency === "overdue" ? "red" : a.urgency === "high" ? "amber" : "neutral"}
                href={a === primary ? undefined : a.href || undefined}
                redThread={!a.steps}
                data={{ "data-kind": a.kind }}
                title={showClass ? a.title : withoutClass(a.title, a.course)}
                context={
                  !a.reason && !a.steps ? undefined : ( // không có ngữ cảnh ⇒ không dựng dòng rỗng (M20)
                  <>
                    {a.reason}
                    {a.steps && (
                      <>
                        {" "}
                        <Button size="sm" variant="text" aria-expanded={open.has(a.id)} onClick={() => toggle(a.id)}>
                          {open.has(a.id) ? "Ẩn các bước" : `Xem ${a.steps.length} bước`}
                        </Button>
                      </>
                    )}
                  </>
                  )
                }
                expanded={a.steps && open.has(a.id) && (
                  <ol className={s.steps}>
                    {a.steps.map((st) => (
                      <li key={st.key} className={st.done ? s.done : undefined}>
                        {st.done ? <Check aria-label="Đã xong" /> : <span className={s.pending} aria-hidden />}
                        <a href={st.href}>{st.label}</a>
                      </li>
                    ))}
                  </ol>
                )}
                meta={showClass ? classLabel(a.course) : undefined}
                action={a === primary && a.href ? (
                  <ButtonLink href={a.href} size="sm" variant="primary" onClick={(e) => markRedThread(e.currentTarget)}>
                    {CTA[a.kind] ?? "Xem"}
                  </ButtonLink>
                ) : a.steps && canDismiss ? (
                  <Button size="sm" variant="ghost" onClick={() => void dismiss(a)}>Bỏ qua</Button>
                ) : undefined}
              />
            ))}
          </ActionList>
        </section>
      ))}
    </>
  );
}
