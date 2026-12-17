import type { QueryClient } from "@tanstack/react-query";

export const LOCK_KEY = ["me", "exam-lock"] as const;

/** 409 là trạng thái chung của các ô soạn, không phải lỗi có thể Đăng lại. */
export async function threadWrite<T>(qc: QueryClient, send: () => Promise<T>) {
  if (qc.getQueryData<{ locked: boolean }>(LOCK_KEY)?.locked) return;
  try {
    return await send();
  } catch (e) {
    const err = e as { status?: number; code?: string; details?: { until?: string } };
    if (err?.status !== 409 || err.code !== "EXAM_IN_PROGRESS") throw e;
    // GET khởi động trước 409 không được mở khoá từ dữ liệu cũ.
    void qc.cancelQueries({ queryKey: LOCK_KEY, exact: true });
    qc.setQueryData(LOCK_KEY, { locked: true, until: err.details?.until });
  }
}
