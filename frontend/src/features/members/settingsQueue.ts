"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError, fieldErrors } from "@/shared/data";

export type SettingMeta = { phase: "pending" | "saving" | "saved" | "invalid" | "error" | "reject" | "conflict" | "reload" | "blocked" | "notice"; message?: string; invalid?: boolean; locked?: boolean };
export type SettingsEditor<S, B> = {
  server: S | undefined;
  value<T>(name: string, fallback: T): T;
  state(name: string): SettingMeta | undefined;
  ack(name: string): S | undefined;
  edit<T>(name: string, value: T, apply: (patch: B, base: S) => void, delay?: number, observed?: S): void;
  invalid<T>(name: string, value: T, message: string, observed?: S): void;
  notice(name: string, message: string): void;
  flushField(name: string): void;
  retry(name: string, proof?: { field: string; ack: S }): void;
  discard(name: string): void;
};

type Change<S, B> = SettingMeta & {
  value?: unknown;
  base?: S;
  ack?: S;
  apply?: (patch: B, base: S) => void;
  ready?: boolean;
  waitFor?: string[];
};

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
  fields?(data: S): object;
  blocked?(field: string, data: S, base: S | undefined): string | undefined;
  dependsOn?(field: string): string | undefined;
};

function fieldValue(data: unknown, name: string): unknown {
  for (const key of name.split(".")) data = (data as Record<string, unknown> | null | undefined)?.[key];
  return data;
}

function createQueue<S, B>(options: Options<S, B>) {
  let server = options.initial;
  const rows = new Map<string, Change<S, B>>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const listeners = new Set<() => void>();
  let running: Promise<void> | undefined;
  let reloading: Promise<void> | undefined;
  let errorCount = 0;
  let revision = 0;

  function publish() {
    const shown = new Map(rows);
    snapshot = {
      server,
      state: (field) => shown.get(field),
      ack: (field) => shown.get(field)?.ack,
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
      if (options.blocked) {
        for (const [field, row] of rows) {
          if (row.phase === "saved" || row.phase === "notice" || row.phase === "blocked") continue;
          block(field, row, next);
        }
      }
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

  function block(field: string, row: Change<S, B>, current: S) {
    const message = options.blocked?.(field, current, row.base);
    if (!message) return false;
    cancelTimer(field);
    rows.set(field, { ...row, phase: "blocked", message });
    return true;
  }

  function invalid<T>(field: string, value: T, message: string, observed?: S) {
    const prior = rows.get(field);
    revision++;
    const phase = prior?.phase === "conflict" || prior?.phase === "reload" ? prior.phase : "invalid";
    const base = (prior?.phase === "blocked" ? undefined : prior?.base) ?? observed ?? server;
    set(field, { base, value, phase, invalid: true, message });
  }

  function edit<T>(field: string, value: T, apply: (patch: B, base: S) => void, delay = 0, observed?: S) {
    const prior = rows.get(field);
    if (prior?.locked) return;
    revision++;
    // Sửa tiếp không bỏ xung đột hoặc lỗi nạp bản mới.
    if (prior?.phase === "conflict" || prior?.phase === "reload") {
      set(field, { ...prior, value, apply, invalid: false, message: undefined });
      return;
    }
    const base = (prior?.phase === "blocked" ? undefined : prior?.base) ?? observed ?? server;
    set(field, { base, value, apply, phase: "pending", ready: delay === 0 });
    if (delay) timers.set(field, setTimeout(() => flushField(field), delay));
    else void pump();
  }

  function flushField(field: string) {
    const row = rows.get(field);
    if (!row || row.phase !== "pending") return;
    set(field, { ...row, ready: true });
    void pump();
  }

  function retry(field: string, proof?: { field: string; ack: S }) {
    const row = rows.get(field);
    if (row?.phase === "reload") {
      reloading ??= retryReload().finally(() => { reloading = undefined; });
      return;
    }
    if (!row?.apply || (row.phase !== "error" && row.phase !== "conflict" && row.phase !== "blocked")) return;
    if (row.phase === "blocked" && (
      row.invalid || !proof || rows.get(proof.field)?.ack !== proof.ack ||
      !server || options.blocked?.(field, server, proof.ack)
    )) return;
    revision++;
    set(field, { ...row, base: row.phase === "error" ? row.base : server, phase: "pending", ready: true });
    void pump();
  }

  function discard(field: string) {
    revision++;
    cancelTimer(field);
    rows.delete(field);
    publish();
    void pump();
  }

  const ready = (row: Change<S, B>): row is Change<S, B> & { base: S; apply: NonNullable<Change<S, B>["apply"]> } => row.phase === "pending" && row.ready === true && !!row.apply && row.base !== undefined && row.waitFor?.every((field) => {
    const blocker = rows.get(field);
    return !blocker || blocker.phase === "saved" || blocker.phase === "notice" || (blocker.phase === "pending" && blocker.ready);
  }) !== false;
  function waitingOn(field: string) {
    const dependency = options.dependsOn?.(field);
    const parent = dependency ? rows.get(dependency) : undefined;
    return parent?.phase === "pending" || parent?.phase === "saving";
  }
  const dirty = () => !!running || Array.from(rows.values()).some(({ phase }) => phase !== "saved" && phase !== "notice");

  function reconcileConflict(fresh: S, fields: ReadonlySet<string>) {
    sync(fresh);
    if (!server) return;
    const now = options.fields?.(server) ?? server;
    for (const [field, row] of rows) {
      if (fields.has(field) || row.phase !== "pending" || !row.base || block(field, row, server)) continue;
      const old = options.fields?.(row.base) ?? row.base;
      if (JSON.stringify(fieldValue(old, field)) === JSON.stringify(fieldValue(now, field))) rows.set(field, { ...row, base: server });
    }
  }

  function finishReload(field: string, row: Change<S, B>) {
    if (row.phase === "blocked") return;
    rows.set(field, row.invalid
      ? { ...row, phase: "invalid" }
      : { phase: "notice", message: "Vừa có người đổi. Đã nạp lại giá trị mới." });
  }

  async function retryReload() {
    const fresh = await options.reload();
    if (!fresh) return;
    const fields = new Set(Array.from(rows, ([field, row]) => row.phase === "reload" ? field : null).filter((field) => field !== null));
    reconcileConflict(fresh, fields);
    for (const field of fields) finishReload(field, rows.get(field)!);
    publish();
    void pump();
  }

  async function writeBatch() {
    const current = server;
    let base: S | undefined;
    for (const [field, row] of rows) {
      if (ready(row) && !waitingOn(field)) { base = row.base; break; }
    }
    if (!base || !current) return false;
    const from = options.version(base);
    const patch = options.body(base);
    const sent = new Map<string, Change<S, B>>();
    for (const [field, row] of rows) {
      if (!ready(row) || waitingOn(field) || options.version(row.base) !== from) continue;
      if (block(field, row, current) || block(field, row, base)) continue;
      row.apply(patch, base);
      sent.set(field, { ...row, phase: "saving", message: undefined });
    }
    for (const [field, row] of sent) rows.set(field, row);
    publish();
    if (!sent.size) return true; // Lô này chỉ có hàng bị chặn; vẫn xử lý các base còn lại.
    try {
      const saved = await options.save(patch, base);
      const to = options.version(saved);
      for (const [field, row] of sent) {
        if (rows.get(field) === row) rows.set(field, { phase: "saved", ack: saved });
      }
      sync(saved);
      if (to > from) {
        advance(from, to, saved);
        options.writes.advance(from, to);
      }
      options.onSaved(server ?? saved);
    } catch (error) {
      errorCount++;
      const err = error instanceof ApiError ? error : undefined;
      const conflict = err?.code === "VERSION_CONFLICT";
      const hasStudents = err?.code === "COURSE_HAS_STUDENTS" && sent.has("allow_study_time_opt_out");
      const fields = fieldErrors(error);
      const rejected = err?.status === 422 ? Array.from(sent.keys()).filter((field) => field in fields) : [];
      if (err?.status === 422 && rejected.length === 0) rejected.push(sent.keys().next().value!);
      const fresh = conflict || hasStudents
        ? (conflict ? options.conflict?.(err!) : undefined) ?? await options.reload()
        : undefined;
      // Chỉ lượt nạp sau 409 được ghép nháp chưa gửi, và chỉ khi chính trường đó không đổi.
      if (conflict && fresh) reconcileConflict(fresh, new Set(sent.keys()));
      else sync(fresh);
      for (const [field, row] of sent) {
        const latest = rows.get(field);
        if (!latest) continue;
        if (conflict) {
          if (latest.phase === "blocked") continue;
          cancelTimer(field);
          if (options.conflict) rows.set(field, { ...latest, phase: "conflict" });
          else if (fresh) finishReload(field, latest);
          else rows.set(field, { ...latest, phase: "reload" });
        } else if (hasStudents && field === "allow_study_time_opt_out") {
          cancelTimer(field);
          rows.set(field, { phase: "notice", locked: true, message: "Lớp đã có sinh viên" });
        } else if (latest !== row) {
          continue;
        } else if (rejected.includes(field)) {
          rows.set(field, { ...row, phase: "reject", message: fields[field] ?? Object.values(fields)[0] ?? err?.userMessage });
        } else if (rejected.length || hasStudents) {
          rows.set(field, { ...row, phase: "pending", waitFor: rejected });
        } else if (err?.status === 409) {
          rows.set(field, { phase: "notice", message: err.userMessage });
        } else {
          rows.set(field, { ...row, phase: "error" });
        }
      }
    }
    publish();
    return true;
  }

  function advance(from: number, to: number, own?: S) {
    const moved = server !== undefined && options.version(server) === from;
    if (moved) server = own ?? options.withVersion(server!, to);
    let changed = moved;
    for (const [field, row] of rows) {
      if (row.phase !== "blocked" && row.base && options.version(row.base) === from) {
        if (!own || !block(field, row, own)) rows.set(field, { ...row, base: own ?? options.withVersion(row.base, to) });
        changed = true;
      }
    }
    if (changed) publish();
  }

  function pump(): Promise<void> {
    if (running) return running;
    const canWrite = () => {
      let readyToWrite = false;
      for (const [field, row] of rows) {
        if (row.phase === "reload") return false;
        if (ready(row) && !waitingOn(field)) readyToWrite = true;
      }
      return readyToWrite;
    };
    if (!server || !canWrite()) return Promise.resolve();
    running = (async () => {
      while (canWrite() && await options.writes.run(writeBatch)) { /* lượt sau lấy bản mới trong khoá */ }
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
    sync, advance, flush, dirty, revision: () => revision,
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
