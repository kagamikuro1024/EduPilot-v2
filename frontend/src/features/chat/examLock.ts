import type { QueryClient } from "@tanstack/react-query";

export const LOCK_KEY = ["me", "exam-lock"] as const;
const locked = (qc: QueryClient) => qc.getQueryData<{ locked: boolean }>(LOCK_KEY)?.locked;

export async function postWithKey<T>(
  qc: QueryClient,
  key: { current: { sig: string; key: string } | null },
  sig: string,
  newKey: () => string,
  send: (idempotencyKey: string) => Promise<T>,
) {
  // Chưa gửi thì không đụng key của lần mất phản hồi. 409 thật đã được máy chủ lưu.
  if (locked(qc)) return;
  if (key.current?.sig !== sig) key.current = { sig, key: newKey() };
  const idempotencyKey = key.current.key;
  const result = await sendAndRecordLock(qc, () => send(idempotencyKey));
  key.current = null;
  return result;
}

/** 409 là trạng thái chung của các ô soạn, không phải lỗi có thể Đăng lại. */
export async function threadWrite<T>(qc: QueryClient, send: () => Promise<T>) {
  if (locked(qc)) return;
  return sendAndRecordLock(qc, send);
}

async function sendAndRecordLock<T>(qc: QueryClient, send: () => Promise<T>) {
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
