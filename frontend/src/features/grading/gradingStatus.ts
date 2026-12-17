import { DEFERRED_LABEL } from "../documents/docStatus";
import type { QueueRow } from "./gradingApi";

type Result = Pick<NonNullable<QueueRow["result"]>, "run_state" | "status" | "deferred"> | null | undefined;

/** Việc chấm đang chạy thật: bài bị hoãn do trần AI hằng ngày (`deferred`, chỉ Staff) chờ đến mai nên không tính. */
export const isGradingWaiting = (r: Result): boolean => !!r && (r.run_state === "QUEUED" || r.run_state === "RUNNING") && r.deferred !== true;

/** Trạng thái duyệt bằng chữ (AC1). */
export function reviewStateText(r: Result): string {
  if (!r) return "Chưa chấm";
  if (r.run_state === "QUEUED" || r.run_state === "RUNNING") return r.deferred === true ? DEFERRED_LABEL : "Đang chấm";
  if (r.run_state === "FAILED") return "Chấm lỗi";
  return r.status === "PUBLISHED" ? "Đã công bố" : r.status === "REVIEWED" ? "Đã duyệt" : "Chưa duyệt";
}

export const reviewTone = (text: string) => text === "Đã duyệt" ? "blue" : text === "Chấm lỗi" ? "red" : text === "Đang chấm" || text === DEFERRED_LABEL ? "neutral" : "amber";
