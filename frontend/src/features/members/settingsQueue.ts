"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError, fieldErrors } from "@/shared/data";

export type SettingMeta = { phase: "pending" | "saving" | "saved" | "invalid" | "error" | "reject" | "conflict" | "notice"; message?: string };
export type SettingsEditor<S, B> = {
  server: S | undefined;
  value<T>(name: string, fallback: T): T;
  state(name: string): SettingMeta | undefined;
  edit<T>(name: string, value: T, apply: (patch: B, base: S) => void, delay?: number): void;
  invalid<T>(name: string, value: T, message: string): void;
  notice(name: string, message: string): void;
  flushField(name: string): void;
  retry(name: string): void;
  discard(name: string): void;
};

type Change<S, B> = SettingMeta & { value?: unknown; apply?: (patch: B, base: S) => void; ready?: boolean };

/** Hai địa chỉ dùng chung courses.version. Nháp riêng, chỉ tuần tự đoạn ghi theo lớp. */
export function createSettingsWrites() {
  let tail = Promise.resolve();
  const listeners = new Set<(from: number, to: number) => void>();
  return {
    run<T>(write: () => Promise<T>) {
      const next = tail.then(write);
      tail = next.then(() => {}, () => {});
      return next;
    },
    advance(from: number, to: number) { for (const fn of listeners) fn(from, to); },
    subscribe(fn: (from: number, to: number) => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
}

type Options<S, B> = {
  initial?: S;
  version(data: S): number;
  withVersion(data: S, version: number): S;
  writes: ReturnType<typeof createSettingsWrites>;
  body(data: S): B;
  save(body: B, base: S): Promise<S>;
  reload(): Promise<S | undefined>;
  onSaved(data: S): void;
  conflict?(error: ApiError): S | undefined;
};

function createQueue<S, B>(options: Options<S, B>) {
  let server = options.initial;
  const rows = new Map<string, Change<S, B>>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const listeners = new Set<() => void>();
  let running: Promise<void> | undefined;
  let errorCount = 0;

  function publish() {
    const shown = new Map(rows);
    snapshot = {
      server,
      state: (field) => shown.get(field),
      value: <T,>(field: string, fallback: T) => {
        const row = shown.get(field);
        return row && row.phase !== "saved" && row.phase !== "error" && row.phase !== "notice" ? row.value as T : fallback;
      },
      edit, invalid, notice: (field, message) => set(field, { phase: "notice", message }), flushField, retry, discard,
    };
    for (const listener of listeners) listener();
  }

  let snapshot: SettingsEditor<S, B>;
  publish();

  function sync(next: S | undefined) {
    if (next && next !== server && (!server || options.version(next) >= options.version(server))) {
      server = next;
      publish();
    }
  }

  function set(field: string, row: Change<S, B>) {
    cancelTimer(field);
    rows.set(field, row);
    publish();
  }

  function cancelTimer(field: string) {
    clearTimeout(timers.get(field));
    timers.delete(field);
  }

  function invalid<T>(field: string, value: T, message: string) {
    set(field, { value, phase: "invalid", message });
  }

  function edit<T>(field: string, value: T, apply: (patch: B, base: S) => void, delay = 0) {
    const prior = rows.get(field);
    // Xung đột chỉ tiếp tục bằng lựa chọn rõ ràng, kể cả khi người dùng sửa tiếp ở chính dòng đó.
    if (prior?.phase === "conflict") {
      set(field, { ...prior, value, apply });
      return;
    }
    set(field, { value, apply, phase: "pending", ready: delay === 0 });
    if (delay) timers.set(field, setTimeout(() => flushField(field), delay));
    else void pump();
  }

  function flushField(field: string) {
    const row = rows.get(field);
    if (!row || row.phase !== "pending") return;
    set(field, { ...row, ready: true });
    void pump();
  }

  function retry(field: string) {
    const row = rows.get(field);
    if (!row?.apply || !["error", "reject", "conflict"].includes(row.phase)) return;
    set(field, { ...row, phase: "pending", ready: true });
    void pump();
  }

  function discard(field: string) {
    cancelTimer(field);
    rows.delete(field);
    publish();
  }

  const ready = (row: Change<S, B>) => row.phase === "pending" && row.ready;
  const dirty = () => !!running || Array.from(rows.values()).some(({ phase }) => phase !== "saved" && phase !== "notice");

  async function writeBatch() {
    const base = server;
    if (!base) return false;
    const patch = options.body(base);
    const sent = new Map<string, Change<S, B>>();
    for (const [field, row] of rows) {
      if (!ready(row) || !row.apply) continue;
      row.apply(patch, base);
      const inFlight: Change<S, B> = { ...row, phase: "saving", message: undefined };
      rows.set(field, inFlight);
      sent.set(field, inFlight);
    }
    if (!sent.size) return false;
    publish();
    try {
      const from = options.version(base);
      const saved = await options.save(patch, base);
      const to = options.version(saved);
      sync(saved);
      if (to > from) options.writes.advance(from, to);
      options.onSaved(server ?? saved);
      for (const [field, row] of sent) {
        if (rows.get(field) === row) rows.set(field, { phase: "saved" });
      }
    } catch (error) {
      errorCount++;
      const err = error instanceof ApiError ? error : undefined;
      const conflict = err?.code === "VERSION_CONFLICT";
      const keepConflict = conflict && !!options.conflict;
      const ownMessage = err?.code === "COURSE_HAS_STUDENTS" ? "Lớp đã có sinh viên" : err?.userMessage;
      const fields = fieldErrors(error);
      if (conflict || err?.code === "COURSE_HAS_STUDENTS") {
        const current = err && options.conflict?.(err);
        sync(current ?? await options.reload());
      }
      for (const [field, row] of sent) {
        const latest = rows.get(field);
        if (latest !== row && (!keepConflict || latest?.phase !== "pending")) continue;
        cancelTimer(field);
        if (keepConflict) rows.set(field, { ...latest, phase: "conflict" });
        else if (conflict) rows.set(field, { phase: "notice", message: "Vừa có người đổi. Đã nạp lại giá trị mới." });
        else if (err?.status === 422) rows.set(field, { ...row, phase: "reject", message: fields[field] ?? ownMessage });
        else if (err?.status === 409) rows.set(field, { phase: "notice", message: ownMessage });
        else rows.set(field, { ...row, phase: "error" });
      }
    }
    publish();
    return true;
  }

  function advance(from: number, to: number) {
    if (server && options.version(server) === from) sync(options.withVersion(server, to));
  }

  function pump(): Promise<void> {
    if (running) return running;
    if (!server || !Array.from(rows.values()).some(ready)) return Promise.resolve();
    running = (async () => {
      while (Array.from(rows.values()).some(ready) && await options.writes.run(writeBatch)) { /* lượt sau lấy bản mới trong khoá */ }
    })().finally(() => { running = undefined; });
    return running;
  }

  async function flush() {
    const before = errorCount;
    for (const [field, row] of rows) {
      if (row.phase !== "pending") continue;
      cancelTimer(field);
      rows.set(field, { ...row, ready: true });
    }
    await pump();
    return errorCount === before && !dirty();
  }

  return {
    get: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    sync, advance, flush, dirty,
    dispose() { for (const field of timers.keys()) cancelTimer(field); },
  };
}

export function useSettingsQueue<S, B>(options: Options<S, B>) {
  const [queue] = useState(() => createQueue(options));
  useEffect(() => { queue.sync(options.initial); }, [queue, options.initial]);
  useEffect(() => options.writes.subscribe(queue.advance), [queue, options.writes]);
  useEffect(() => () => queue.dispose(), [queue]);
  const editor = useSyncExternalStore(queue.subscribe, queue.get, queue.get);
  return [editor, queue] as const;
}
