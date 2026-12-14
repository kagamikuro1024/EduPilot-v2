"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiError, useUndoableAction } from "@/shared/data";
import { Section, Skeleton, Switch } from "@/shared/ui";
import { flagsKey, setGuidanceFlag, useGuidanceFlags, type GuidanceFeature, type GuidanceFlag } from "@/features/assignments/guidanceApi";
import { ClassSettingRow } from "./ClassSettingRow";
import s from "./PolicyRows.module.css";

// Nhãn và thứ tự theo US-GD-01 AC5.
const LABEL: Record<GuidanceFeature, string> = {
  GRADING_GUIDANCE: "Lưu ý chấm",
  REGRESSION_CAPTURE: "Ca kiểm thử",
  THREAD_SUGGEST: "Gợi ý câu hỏi tương tự",
  QUESTION_HINTS: "Gợi ý khi sinh câu hỏi",
};
const ORDER: GuidanceFeature[] = ["GRADING_GUIDANCE", "REGRESSION_CAPTURE", "THREAD_SUGGEST", "QUESTION_HINTS"];

function FlagRow({ courseId, flag }: { courseId: string; flag: GuidanceFlag }) {
  const qc = useQueryClient();
  const [on, setOn] = useState(flag.enabled); // lạc quan: hiện ngay, lùi nếu máy chủ từ chối
  const ver = useRef(flag.version);
  const fresh = useRef<boolean | null>(null); // giá trị máy chủ vừa trả sau 409: hàng lùi về ĐÚNG giá trị đó, không đoán «ngược lại»
  const undo = useUndoableAction<boolean>({
    apply: (next) => setOn(next),
    rollback: (next) => {
      setOn(fresh.current ?? !next);
      fresh.current = null;
    },
    commit: async (next) => {
      try {
        ver.current = (await setGuidanceFlag(courseId, flag.feature, next, ver.current)).version;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) { // người khác vừa sửa: tải lại hàng (giá trị + version), báo tại chỗ (US-GD-01 AC6)
          await qc.invalidateQueries({ queryKey: flagsKey(courseId) });
          const row = qc.getQueryData<GuidanceFlag[]>(flagsKey(courseId))?.find((f) => f.feature === flag.feature);
          if (row) { ver.current = row.version; fresh.current = row.enabled; }
        }
        throw e;
      }
    },
    compensate: async (next) => {
      ver.current = (await setGuidanceFlag(courseId, flag.feature, !next, ver.current)).version;
    },
    label: (next) => `${next ? "Đã bật" : "Đã tắt"} ${LABEL[flag.feature]}`,
  });
  return (
    <div className={s.flag} data-part="guidance-flag" data-feature={flag.feature}>
      <ClassSettingRow label={LABEL[flag.feature]} locked={!flag.can_edit ? "Chỉ quản trị viên bật" : undefined}>
        {(id, d) => (
          <Switch
            id={id}
            aria-describedby={d}
            checked={on}
            disabled={!flag.can_edit || undo.pending}
            onChange={(next) => void undo.run(next).then(() => qc.invalidateQueries({ queryKey: flagsKey(courseId) }))}
          />
        )}
      </ClassSettingRow>
      {undo.node}
    </div>
  );
}

/** Nhóm «Học từ lần sửa» ở /class/settings: bốn công tắc có hiệu lực ngay (lạc quan + «Hoàn tác»), không câu mô tả, không chữ «Bật / Tắt». Chỉ giảng viên / quản trị viên thấy. */
export function GuidanceFlagsSection({ courseId, canManage }: { courseId: string; canManage: boolean }) {
  const q = useGuidanceFlags(courseId, canManage);
  if (!canManage || q.isError) return null;
  if (q.isPending) return <Section title="Học từ lần sửa"><Skeleton lines={3} /></Section>;
  const by = new Map(q.data.map((f) => [f.feature, f]));
  return (
    <Section title="Học từ lần sửa">
      <div data-part="guidance-flags">
        {ORDER.filter((f) => by.has(f)).map((f) => (
          <FlagRow key={f} courseId={courseId} flag={by.get(f)!} />
        ))}
      </div>
    </Section>
  );
}
