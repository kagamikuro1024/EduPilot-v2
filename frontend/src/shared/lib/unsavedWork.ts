// Việc chưa lên máy chủ của màn đang mở (điểm danh…): để "Đăng xuất" hỏi trước khi bỏ, và dọn kho nháp của người đó trên máy dùng chung (FEAT-crm-360 AC13).
const sources = new Map<string, { count: () => number; items: () => string[] }>();
export const DRAFT_MAX_AGE = 30 * 24 * 3600 * 1000;
const listeners = new Set<() => void>();

/** Nguồn báo số đếm đã đổi (OfflineBanner nghe để nêu "N thay đổi chờ lưu"). */
export function notifyUnsaved() {
  listeners.forEach((f) => f());
}
export function subscribeUnsaved(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

/** Đăng ký nguồn đếm thay đổi chờ lưu; trả hàm huỷ đăng ký. */
export function registerUnsaved(id: string, count: () => number, items: () => string[]): () => void {
  const source = { count, items };
  sources.set(id, source);
  notifyUnsaved();
  return () => {
    if (sources.get(id) === source) sources.delete(id);
    notifyUnsaved();
  };
}

export function unsavedCount(): number {
  let n = 0;
  for (const { count } of sources.values()) n += count();
  return n;
}

/** Đếm cả nháp ở document khác, chỉ khi người này chọn đăng xuất. Không khởi tạo queue. */
export function attendanceLogoutCount(uid: string): number {
  const prefix = `ep:draft:${uid}:attendance:`;
  const bySession = new Map<string, Set<string>>();
  function items(key: string) {
    const session = key.slice(prefix.length).replace(/^v2:/, "");
    let ids = bySession.get(session);
    if (!ids) bySession.set(session, ids = new Set());
    return ids;
  }

  let count = 0;
  for (const [key, source] of sources) {
    if (!key.startsWith(prefix)) continue;
    const ids = source.items();
    for (const id of ids) items(key).add(id);
    count += Math.max(0, source.count() - ids.length);
  }
  try {
    const now = Date.now();
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      try {
        const value = JSON.parse(localStorage.getItem(key) ?? "null");
        if (!value) continue;
        if (typeof value.savedAt === "number" && now - value.savedAt <= DRAFT_MAX_AGE && value.dirty) {
          for (const [id, item] of Object.entries(value.dirty)) {
            const kind = (item as { kind?: string } | null)?.kind;
            if (kind === "mark" || kind === "speak" || kind === "complete") items(key).add(id);
          }
        }
        if (key.startsWith(`${prefix}v2:`) && Array.isArray(value.legacy)) {
          for (const entry of value.legacy) {
            if (typeof entry?.id === "string" && entry.reviewed !== true && typeof entry.savedAt === "number" && now - entry.savedAt <= DRAFT_MAX_AGE) {
              items(key).add(entry.id);
            }
          }
        }
      } catch {
        // Một kho nháp hỏng không được che mất những kho còn lại.
      }
    }
  } catch {
    // Vẫn tính các nháp RAM trong document này nếu trình duyệt chặn localStorage.
  }
  for (const ids of bySession.values()) count += ids.size;
  return count;
}

export const DRAFTS_WIPING = "ep:drafts-wiping";

/** Xoá mọi khoá nháp `ep:draft:<userId>:<area>:…` của người này (đăng xuất ở máy dùng chung). */
export function wipeDrafts(userId: string, area: string) {
  const prefix = `ep:draft:${userId}:${area}:`;
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(DRAFTS_WIPING, { detail: prefix }));
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix)) localStorage.removeItem(k);
    }
  } catch {
    /* kho không truy cập được */
  }
}
