"use client";

import { Range, Section } from "@/shared/ui";
import { ClassSettingRow } from "./ClassSettingRow";
import type { CourseDetail, CoursePatch, Risk } from "./courseSettings";
import type { SettingsEditor } from "./settingsQueue";

type Field = keyof Risk;

const pct = (n: number) => `${Math.round(n * 100)} %`;

// Năm dòng: nhãn + thanh + giá trị (US-P5-04 AC6). Khoảng và bước theo SRS crm-360 4.7.3. `text` là chữ đọc được kèm đơn vị cho aria-valuetext.
const ROWS: Array<{ field: Field; label: string; min: number; max: number; step: number; show: (n: number) => string; text: (n: number) => string }> = [
  { field: "attendance_ok_min", label: "Tỷ lệ có mặt tối thiểu", min: 0.5, max: 1, step: 0.05, show: pct, text: pct },
  { field: "activity_min_per_week", label: "Hoạt động tối thiểu mỗi tuần", min: 0, max: 20, step: 1, show: String, text: (n) => `${n} hoạt động` },
  { field: "study_min_minutes", label: "Phút học tối thiểu mỗi tuần", min: 0, max: 600, step: 5, show: String, text: (n) => `${n} phút` },
  { field: "signals_required", label: "Số tín hiệu thấp để tính", min: 1, max: 3, step: 1, show: String, text: (n) => `${n} tín hiệu` },
  { field: "absent_alert", label: "Vắng nhiều từ", min: 1, max: 20, step: 1, show: (n) => `${n} buổi`, text: (n) => `${n} buổi` },
];

/** `Ngưỡng cần chú ý`: kéo là đổi ngay, lưu 400 ms sau lần kéo cuối; mỗi dòng chỉ đổi đúng trường của nó. TA chỉ xem. */
export function RiskSection({ editor, canManage }: { editor: SettingsEditor<CourseDetail, CoursePatch>; canManage: boolean }) {
  const risk = editor.server?.settings?.risk;
  if (!risk) return null; // chưa tải (hoặc phản hồi không mang ngưỡng): không dựng khối rỗng
  return (
    <Section title="Ngưỡng cần chú ý">
      {ROWS.map((r) => {
        const name = `risk.${r.field}`;
        const value = editor.value(name, Number(risk[r.field]));
        const change = (raw: string) => {
          const next = Math.round(Number(raw) / r.step) * r.step;
          editor.edit(name, next, (p) => { p.risk = { ...p.risk, [r.field]: r.field === "attendance_ok_min" ? next.toFixed(2) : next }; }, 400);
        };
        return (
          <ClassSettingRow key={r.field} label={r.label} meta={editor.state(name)} retry={() => editor.retry(name)} value={<output data-part={`risk-${r.field}`}>{r.show(value)}</output>}>
            {(id, d) => <Range id={id} aria-describedby={d} aria-valuetext={r.text(value)} min={r.min} max={r.max} step={r.step} value={value} disabled={!canManage} onChange={(e) => change(e.target.value)} />}
          </ClassSettingRow>
        );
      })}
    </Section>
  );
}
