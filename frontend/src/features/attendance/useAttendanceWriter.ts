"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/shared/data";
import { authStore } from "@/shared/data/authSession";
import { tokenStore } from "@/shared/data/tokenStore";
import { DRAFT_MAX_AGE, DRAFTS_WIPING } from "@/shared/lib/unsavedWork";
import { newUuid } from "@/shared/lib/compat";
import { readSessionId } from "@/shared/session/jwt";
import { attendancePath, queueKey, type Grid, type GridSnapshot } from "./attendanceApi";

function currentSession(uid: string) {
  return authStore.get().user?.id === uid ? readSessionId(tokenStore.get()) : null;
}

function stale() {
  return new DOMException("Quyền ghi điểm danh đã đổi", "AbortError");
}

export class AttendanceWriter {
  private readonly abort = new AbortController();
  private busy = 0;
  private retained = false;
  private raw: string | null = null;
  private original: string | null = null;
  private readonly tag = newUuid();
  private prepared = false;

  constructor(readonly key: string, readonly id: number, private readonly onIdle: () => void) {}

  get signal() { return this.abort.signal; }
  stop() { this.abort.abort(); }

  prepare() {
    this.raw = this.original = localStorage.getItem(this.key);
    this.prepared = true;
    if (this.raw) {
      const { savedAt } = JSON.parse(this.raw) as { savedAt?: number };
      if (typeof savedAt !== "number") throw new Error("Nháp không hợp lệ");
      if (Date.now() - savedAt <= DRAFT_MAX_AGE) return;
    }
    // Giữ dấu hiện diện cả khi queue rỗng: wipe ở tab 5da không thể bị ACK muộn dựng lại.
    this.write({ savedAt: Date.now(), dirty: {} });
  }

  valid() {
    if (this.signal.aborted) return false;
    try {
      if (this.prepared && localStorage.getItem(this.key) === this.raw) return true;
    } catch {
      // Không xác minh được bản đang giữ thì không gửi hoặc ghi đè.
    }
    return false;
  }

  read() { return this.raw; }

  write(data: object) {
    if (!this.valid()) throw stale();
    const value = JSON.stringify({ ...data, writer: this.tag });
    localStorage.setItem(this.key, value);
    if (localStorage.getItem(this.key) !== value) throw new Error("Chưa lưu được nháp");
    this.raw = value;
  }

  /** 5da chỉ xóa key, không phát tín hiệu v2. Không đụng một bản được ghi bởi thế hệ khác. */
  wiped(oldValue: string | null) {
    try {
      const belongsToGrant = (raw: string | null) => raw !== null && JSON.parse(raw)?.writer === this.tag;
      if (oldValue !== null && oldValue !== this.original && !belongsToGrant(oldValue)) return false;
      // Bù đúng cửa sổ wipe chen giữa getItem và setItem ở hai document.
      if (this.valid() && belongsToGrant(this.raw)) localStorage.removeItem(this.key);
    } catch {
      // Không xác minh được thì dừng quyền ghi, không xóa gì thêm.
    }
    return true;
  }

  retain(retained: boolean) {
    this.retained = retained;
    this.onIdle();
  }

  get idle() { return this.busy === 0 && !this.retained; }

  async run<T>(fn: (signal: AbortSignal) => Promise<T>) {
    if (!this.valid()) throw stale();
    this.busy++;
    try {
      const value = await fn(this.signal);
      if (!this.valid()) throw stale();
      return value;
    } finally {
      this.busy--;
      this.onIdle();
    }
  }
}

type Ready = { writer: AttendanceWriter; grid: GridSnapshot };
type Listen = (ready: Ready | null, retry?: () => void) => void;
const entries = new Map<string, { subscribe: (listen: Listen) => () => void }>();
let generation = 0;

function createEntry(uid: string, course: string, session: string, key: string) {
  const listeners = new Set<Listen>();
  let ready: Ready | null = null;
  let failed = false;
  let request: AbortController | null = null;
  let releasing: (() => void) | undefined;
  let hidden = false;
  let revoked = false;
  let sid = currentSession(uid);

  function publish(next: Ready | null, retry = false) {
    ready = next;
    failed = retry;
    listeners.forEach((f) => f(next, retry ? acquire : undefined));
  }

  function release() {
    const next = ready;
    const unlock = releasing;
    request?.abort();
    request = null;
    releasing = undefined;
    publish(null);
    next?.writer.stop();
    unlock?.();
  }

  function idle() {
    if (entries.get(key) !== entry || listeners.size || (ready && !ready.writer.idle && !ready.writer.signal.aborted)) return;
    entries.delete(key);
    release();
    unwatch();
    window.removeEventListener("online", acquire);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("pageshow", show);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(DRAFTS_WIPING, onWipe);
  }

  function acquire() {
    if (!listeners.size || request || hidden || revoked || !navigator.locks || !sid || !navigator.onLine) return;
    const attempt = new AbortController();
    request = attempt;
    publish(null);
    // Chờ hàng native, không steal/lease. Trong lúc chờ, tab chỉ dựng lưới đọc.
    void navigator.locks.request(key, { signal: attempt.signal }, async () => {
      if (attempt.signal.aborted || !listeners.size || currentSession(uid) !== sid) return;
      const writer = new AttendanceWriter(key, ++generation, idle);
      try {
        const requestedAt = performance.now();
        const { data } = await apiClient.get<Grid>(attendancePath(course, session), { signal: attempt.signal });
        if (attempt.signal.aborted || currentSession(uid) !== sid) return;
        if (data.session.id !== session) throw new Error("Sai buổi điểm danh");
        writer.prepare();
        await new Promise<void>((resolve) => {
          releasing = resolve;
          publish({ writer, grid: { ...data, requestedAt } });
        });
      } finally {
        writer.stop();
      }
    }).catch(() => {
      if (!attempt.signal.aborted && request === attempt) publish(null, true);
    }).finally(() => {
      if (request === attempt) request = null;
    });
  }

  function hide() {
    hidden = true;
    release();
    idle();
  }
  function show() {
    hidden = false;
    acquire();
  }
  function revoke() {
    revoked = true;
    release();
    idle();
  }
  function onWipe(e: Event) {
    if (e instanceof CustomEvent && e.detail === `ep:draft:${uid}:attendance:`) revoke();
  }
  function onStorage(e: StorageEvent) {
    if (e.key !== null && (e.key !== key || e.newValue !== null)) return;
    if (!ready || ready.writer.wiped(e.oldValue)) revoke();
  }
  const unwatch = authStore.subscribe(() => {
    const next = currentSession(uid);
    if (next === sid) return; // xoay access token cùng SID không thay thế writer
    sid = next;
    release();
    if (next) {
      revoked = false;
      acquire();
    } else idle();
  });
  window.addEventListener("online", acquire);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", show);
  window.addEventListener("storage", onStorage);
  window.addEventListener(DRAFTS_WIPING, onWipe);

  const entry = {
    subscribe(listen: Listen) {
      listeners.add(listen);
      listen(ready, failed ? acquire : undefined);
      acquire();
      return () => {
        listeners.delete(listen);
        idle();
      };
    },
  };
  return entry;
}

export function useAttendanceWriter(uid: string, course: string, session: string) {
  const key = queueKey(uid, course, session);
  const [state, setState] = useState<{ key: string; ready: Ready | null; retry?: () => void }>();
  useEffect(() => {
    let entry = entries.get(key);
    if (!entry) entries.set(key, entry = createEntry(uid, course, session, key));
    return entry.subscribe((ready, retry) => setState({ key, ready, retry }));
  }, [key, uid, course, session]);
  return state?.key === key ? state : undefined;
}
