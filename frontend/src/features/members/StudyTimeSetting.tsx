"use client";

import { Section, Switch } from "@/shared/ui";
import { ClassSettingRow } from "./ClassSettingRow";
import type { CourseDetail, CoursePatch } from "./courseSettings";
import type { SettingsEditor } from "./settingsQueue";

const NAME = "allow_study_time_opt_out";
const LABEL = "Cho sinh viên tắt đo thời gian học";

/**
 * `Cho sinh viên tắt đo thời gian học` (Q25): TEACHER đổi được cho tới khi lớp có sinh viên ghi danh đầu tiên; từ đó khoá, lý do nằm ở dòng.
 * TA luôn chỉ đọc. `409 COURSE_HAS_STUDENTS` (đua với sinh viên đầu tiên) do hàng đợi báo tại dòng.
 */
export function StudyTimeSetting({ editor, canManage }: { editor: SettingsEditor<CourseDetail, CoursePatch>; canManage: boolean }) {
  const server = editor.server;
  if (!server) return null;
  const meta = editor.state(NAME);
  const hasStudents = meta?.locked || (server.counts?.students_active ?? 0) + (server.counts?.students_pending ?? 0) > 0;
  const value = editor.value(NAME, server.allow_study_time_opt_out ?? false);
  return (
    <Section title="Đo thời gian học">
      <ClassSettingRow label={LABEL} meta={meta} retry={() => editor.retry(NAME)} locked={canManage && hasStudents && !meta?.locked ? "Lớp đã có sinh viên" : undefined}>
        {(id, d) => <Switch id={id} aria-describedby={d} checked={value} disabled={!canManage || hasStudents} onChange={(v) => editor.edit(NAME, v, (p) => { p.allow_study_time_opt_out = v; })} />}
      </ClassSettingRow>
    </Section>
  );
}
