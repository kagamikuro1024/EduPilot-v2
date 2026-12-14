"use client";

import { Range, Section } from "@/shared/ui";
import { ClassSettingRow } from "./ClassSettingRow";
import type { CourseDetail, CoursePatch } from "./courseSettings";
import s from "./PolicyRows.module.css";
import type { SettingsEditor } from "./settingsQueue";

const MIN = 0.5;
const MAX = 0.95;
const NAME = "escalation_threshold";
const TITLE = "Ngưỡng chuyển cho giảng viên";
const pct = (n: number) => `${Math.round(n * 100)} %`;

/** `Ngưỡng chuyển cho giảng viên` (0,50–0,95, bước 0,05): lưu 400 ms sau lần kéo cuối. TA chỉ xem. Hai đầu thanh là "Ít chuyển" / "Chuyển nhiều". */
export function ThresholdSection({ editor, canManage }: { editor: SettingsEditor<CourseDetail, CoursePatch>; canManage: boolean }) {
  const raw = editor.server?.settings?.escalation_threshold;
  if (raw === undefined) return null;
  const value = editor.value(NAME, Number(raw));
  const change = (v: string) => {
    const next = Math.min(MAX, Math.max(MIN, Math.round(Number(v) * 20) / 20));
    editor.edit(NAME, next, (p) => { p.escalation_threshold = next.toFixed(2); }, 400);
  };
  return (
    <Section title={TITLE}>
      <ClassSettingRow label={TITLE} meta={editor.state(NAME)} retry={() => editor.retry(NAME)} value={<output data-part="threshold-value">{pct(value)}</output>}>
        {(id, d) => (
          <div className={s.ends}>
            <Range id={id} aria-describedby={d} aria-valuetext={pct(value)} min={MIN} max={MAX} step={0.05} value={value} disabled={!canManage} onChange={(e) => change(e.target.value)} />
            <span>Ít chuyển</span>
            <span>Chuyển nhiều</span>
          </div>
        )}
      </ClassSettingRow>
    </Section>
  );
}
