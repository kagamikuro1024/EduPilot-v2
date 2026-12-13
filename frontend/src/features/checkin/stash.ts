// `#token` của liên kết QR không tới được máy chủ và sẽ MẤT khi AuthGate chuyển tới `/login?next=` (chỉ giữ đường dẫn + query).
// Layout của `/checkin` cất `{c, token, at}` vào sessionStorage (KHÔNG localStorage) rồi xoá fragment khỏi thanh địa chỉ; trang chỉ đọc từ đây và xoá khi dùng (US-AS-09 AC1, AC2).

const KEY = "ep.checkin";
/** `#token` mới vừa được cất (điều hướng chỉ đổi hash / trang phục hồi từ bfcache): màn `/checkin` đang dựng phải gửi token mới. */
export const STASH_EVENT = "ep:checkin-stash";
const MAX_AGE_MS = 60_000;
/** Dấu «vừa bỏ một token quá hạn» (DEF-MOB-07): token bị xoá theo yêu cầu 60 s, nhưng màn hình vẫn phải nói «Mã đã hết hạn» một lần — kể cả khi trang đăng nhập chen giữa làm màn `/checkin` dựng lại. */
const EXPIRED_KEY = "ep.checkin.expired";
/** Cú pháp token điểm danh (`attendance.ParseToken`, backend-go/internal/attendance/token.go): `uuid.bước.mac`. Fragment khác (vd skip link `#main`) KHÔNG phải token. */
const TOKEN_RE = /^[0-9a-f-]{36}\.[0-9]+\.[A-Za-z0-9]{16}$/;

export type Stash = { c: string; token: string; at: number };

export function stashFromLocation(): string | undefined {
  const token = location.hash.slice(1);
  if (!TOKEN_RE.test(token)) return; // không phải token: để nguyên URL (skip link `#main` phải còn tác dụng)
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ c: new URLSearchParams(location.search).get("c") ?? "", token, at: Date.now() } satisfies Stash));
  } catch {
    /* kho bị chặn: không có token, màn rơi về ô nhập mã */
  }
  const route = location.pathname + location.search;
  // Ghi ngay vào mục vừa mở, giữ state gốc (hash mới có thể không có state của router).
  History.prototype.replaceState.call(history, history.state, "", route);
  window.dispatchEvent(new Event(STASH_EVENT));
  return route;
}

export function readStash(): Stash | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Stash) : null;
  } catch {
    return null;
  }
}

export function clearStash(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* bỏ qua */
  }
}

export function markStashExpired(): void {
  try {
    sessionStorage.setItem(EXPIRED_KEY, "1");
  } catch {
    /* bỏ qua */
  }
}

/** Đọc RỒI XOÁ: câu «Mã đã hết hạn» chỉ hiện một lần. */
export function takeStashExpired(): boolean {
  try {
    const v = sessionStorage.getItem(EXPIRED_KEY);
    if (v === null) return false;
    sessionStorage.removeItem(EXPIRED_KEY);
    return true;
  } catch {
    return false;
  }
}

export const stashExpired = (s: Stash, now = Date.now()) => now - s.at > MAX_AGE_MS;
