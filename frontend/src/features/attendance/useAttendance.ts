"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { authStore } from "@/shared/data/authSession";
import { SaveQueue, type Dirty, type QueueState, type Sender } from "@/shared/lib/saveQueue";
import { notifyUnsaved, registerUnsaved } from "@/shared/lib/unsavedWork";
import { sessionsKey } from "../calendar/sessionsApi";
import { queueKey, type Conflict, type Grid, type GridSnapshot, type PutResult, type SpeakCreated, type Status } from "./attendanceApi";
import { newUuid } from "../../shared/lib/compat";

const COMPLETE = "complete";
type Mark = { kind: "mark"; status: Status; version?: number | null };
type Item = Mark | { kind: "speak"; student_id: string } | { kind: "complete"; unresolved?: number };
type Base = Record<string, { status: Status | null; version: number | null; record?: Conflict["current"] }>;
type SpeakCount = { count: number; pending: number; settledAt: number };
type DraftState = {
  base: Base;
  doneAt: string | null;
  changedSinceDone: boolean;
  conflicts: Conflict[];
  fatal: string | null;
  views: number;
  grid: GridSnapshot;
  fallback: Status | null;
  speakCounts: Map<string, SpeakCount>;
  speakWrites: Map<string, Promise<SpeakCreated>>;
  localSpeaks: Set<string>;
  dispose: (() => void) | null;
};
type Draft = {
  queue: SaveQueue<Item>;
  read: () => DraftState;
  write: (change: (state: DraftState) => void) => void;
};
// Một registry cho vòng đời QueryClient của tab, không nhân bản queue khi Next đổi màn.
const registries = new WeakMap<QueryClient, Map<string, Draft>>();

function registryFor(client: QueryClient) {
  let registry = registries.get(client);
  if (!registry) registries.set(client, registry = new Map());
  return registry;
}

function baseFrom(grid: Grid, fallback: Status | null, previous?: Base): Base {
  const base: Base = {};
  for (const { id, record } of grid.students) {
    const old = previous?.[id];
    if (old?.version != null && old.version > (record?.version ?? 0)) {
      base[id] = old;
    } else {
      base[id] = { status: record?.status ?? fallback, version: record?.version ?? null, record: record ?? undefined };
    }
  }
  return base;
}

function restoredConflicts(grid: Grid, pending: Dirty<Item>): Conflict[] {
  return grid.students.flatMap(({ id, record }) => {
    const mark = pending[id];
    if (!record || mark?.kind !== "mark" || mark.status === record.status || mark.version === record.version) return [];
    // Kho trước đây không có version vẫn hỏi nếu trạng thái khác. Trùng trạng thái: máy chủ bỏ qua ghi lại.
    return [{ student_id: id, mine: { status: mark.status }, current: record }];
  });
}

function browserStore(key: string, ownsQueue: () => boolean) {
  return {
    read: () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write: (v: string) => {
      try {
        if (ownsQueue()) localStorage.setItem(key, v);
      } catch {
        /* kho đầy: giữ trong bộ nhớ */
      }
    },
    remove: () => {
      try {
        localStorage.removeItem(key);
      } catch {
        /* bỏ qua */
      }
    },
  };
}

/** `details.conflicts` của 409 VERSION_CONFLICT (hợp đồng: openapi `AttendanceConflict`). */
function conflictsOf(e: ApiError): Conflict[] {
  const d = e.details;
  if (d && typeof d === "object" && "conflicts" in d && Array.isArray(d.conflicts)) return d.conflicts as Conflict[];
  return [];
}

export type Row = { id: string; name: string; code: string; status: Status | null; speaks: number; conflict: Conflict | null };

/**
 * Trạng thái điểm danh của một buổi (FEAT-crm-360 AC8, AC13): lựa chọn ghi NGAY vào kho ở máy (`SaveQueue`, khoá có người dùng), gửi `PUT` một lần cho cả lô sau 2 s yên lặng
 * và khi có mạng lại; phát biểu gửi ngay (mất mạng thì chờ trong cùng hàng đợi, `client_event_id` khử trùng). Xung đột 409 dừng hàng đợi, giữ chữ, chờ người dùng chọn từng dòng.
 */
export function useAttendance({ course, userId, grid, blank = false }: { course: string; userId: string; grid: GridSnapshot; blank?: boolean }) {
  /** Hàng chưa có dòng điểm danh: ô trống khi buổi có cửa sổ điểm danh bằng mã (10.8), nếu không là «Có mặt» như trước. */
  const fallback: Status | null = blank ? null : "PRESENT";
  const session = grid.session.id;
  const key = queueKey(userId, course, session);
  const qc = useQueryClient();
  const drafts = registryFor(qc);
  const ownsQueue = useCallback(() => authStore.get().user?.id === userId, [userId]);
  const [draft] = useState<Draft>(() => {
    const active = drafts.get(key);
    if (active && active.queue.state.pending > 0) return active;
    const queue = new SaveQueue<Item>(
      browserStore(key, ownsQueue),
      async () => ({ ok: false as const }), // hàm gửi thật đặt ở effect bên dưới
      { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
      () => Date.now(),
    );
    const pending = queue.pending();
    const request = pending[COMPLETE];
    const conflicts = restoredConflicts(grid, pending);
    if (conflicts.length || (request?.kind === "complete" && request.unresolved !== undefined)) queue.stop();
    const state: DraftState = {
      base: baseFrom(grid, fallback),
      doneAt: grid.session.attendance_done_at,
      changedSinceDone: false,
      conflicts,
      fatal: null,
      views: 0,
      grid,
      fallback,
      speakCounts: new Map(),
      speakWrites: new Map(),
      localSpeaks: new Set(),
      dispose: null,
    };
    return { queue, read: () => state, write: (change) => change(state) };
  });
  const { queue } = draft;
  const { base, doneAt, changedSinceDone, conflicts, fatal, speakCounts, speakWrites, localSpeaks } = draft.read();
  const [speakRevision, bumpSpeakRevision] = useState(0);
  const adjustSpeaks = useCallback((id: string, amount: number, pending: 1 | -1) => {
    const { grid, speakCounts } = draft.read();
    let current = speakCounts.get(id);
    if (!current || (current.pending === 0 && grid.requestedAt >= current.settledAt)) {
      if (pending < 0) return; // sự kiện khôi phục từ kho không có lớp đếm lạc quan
      current = { count: grid.students.find((s) => s.id === id)?.speak_count ?? 0, pending: 0, settledAt: 0 };
    }
    speakCounts.set(id, { count: current.count + amount, pending: current.pending + pending, settledAt: performance.now() });
    bumpSpeakRevision((n) => n + 1);
  }, [draft]);

  const sender: Sender<Item> = async (items) => {
    if (!ownsQueue()) return { ok: false, fatal: true };
    if (!navigator.onLine) return { ok: false };
    const controller = new AbortController();
    const unwatch = authStore.subscribe(() => {
      if (!ownsQueue()) controller.abort();
    });
    const opts = { signal: controller.signal };
    try {
      // Gửi phát biểu trước, để lỗi ở lối này không khiến một PUT hoàn tất đã thành công bị gửi lại.
      for (const { item_id, answer } of items) {
        if (answer.kind !== "speak" || queue.pending()[item_id] !== answer) continue;
        const eventId = item_id.slice("speak:".length);
        if (speakWrites.has(eventId)) continue;
        const write = apiClient.post<SpeakCreated>(`/courses/${course}/participation`, { student_id: answer.student_id, session_id: session, type: "SPEAK", client_event_id: eventId }, opts).then((r) => r.data);
        speakWrites.set(eventId, write);
        try {
          await write;
          if (localSpeaks.delete(eventId)) adjustSpeaks(answer.student_id, 0, -1);
        } catch (e) {
          speakWrites.delete(eventId);
          const discarded = !(item_id in queue.pending());
          if (e instanceof ApiError && (e.status === 422 || e.status === 404)) {
            if (localSpeaks.delete(eventId)) adjustSpeaks(answer.student_id, discarded ? 0 : -1, -1);
            queue.discard(item_id);
            continue;
          }
          if (discarded && localSpeaks.delete(eventId)) adjustSpeaks(answer.student_id, 0, -1);
          return { ok: false, fatal: controller.signal.aborted };
        }
      }
      // Phát biểu có thể chờ mạng. Nếu có ô mới trong lúc chờ, để queue lấy snapshot mới trước khi chốt.
      const pending = queue.pending();
      if (items.some(({ item_id, answer }) => pending[item_id] !== answer) || Object.keys(pending).length !== items.length) return { ok: false };
      const marks = new Map(items.flatMap(({ item_id, answer }) => answer.kind === "mark" ? [[item_id, answer] as const] : []));
      const complete = pending[COMPLETE]?.kind === "complete";
      if (!complete && marks.size === 0) return { ok: true };
      const base = draft.read().base;
      const ids = complete ? grid.students.map((s) => s.id) : marks.keys();
      const records = [];
      for (const id of ids) {
        const mark = marks.get(id);
        const status = mark?.status ?? base[id]?.status ?? fallback;
        if (status === null) continue; // ô trống thuộc nhóm chưa điểm danh
        const version = mark ? mark.version : base[id]?.version;
        records.push({ student_id: id, status, ...(version != null ? { version } : {}) });
      }
      let res;
      try {
        res = await apiClient.put<PutResult>(`/courses/${course}/sessions/${session}/attendance`, { records, complete }, opts);
      } catch (e) {
        if (e instanceof ApiError && e.code === "VERSION_CONFLICT" && !controller.signal.aborted) {
          const list = conflictsOf(e);
          if (list.length) {
            // Chốt có cả ô không sửa. Nếu ô đó xung đột, giữ phiên bản đã gửi để reload vẫn phải hỏi.
            const waiting = queue.pending();
            const { base: latest } = draft.read();
            const conflicts: Conflict[] = [];
            for (const conflict of list) {
              const { student_id: id, mine } = conflict;
              const record = latest[id]?.record;
              const current = record && record.version > conflict.current.version ? record : conflict.current;
              latest[id] = { status: current.status, version: current.version, record: current };
              const mark = waiting[id];
              if (current.status === (mark?.kind === "mark" ? mark.status : mine.status)) {
                queue.discard(id);
                continue;
              }
              if (mark?.kind !== "mark") queue.set(id, { kind: "mark", status: mine.status, version: records.find((r) => r.student_id === id)?.version ?? null });
              conflicts.push({ ...conflict, current });
            }
            draft.write((state) => { state.conflicts = conflicts; });
            if (conflicts.length) return { ok: false, fatal: true };
            return { ok: queue.state.pending === 0 };
          }
        }
        throw e;
      }
      const newer = queue.pending();
      draft.write((state) => {
        for (const { student_id: id, status, version } of res.data.records) {
          if ((state.base[id]?.version ?? 0) < version) state.base[id] = { status, version };
        }
        if (complete) {
          state.doneAt = res.data.done_at ?? state.doneAt;
          state.changedSinceDone = Object.entries(newer).some(([id, item]) => item.kind === "mark" && marks.get(id) !== item);
        }
        state.fatal = null;
      });
      for (const { student_id: id, version } of res.data.records) {
        const next = newer[id];
        if (next?.kind === "mark" && next !== marks.get(id) && (next.version ?? 0) < version) {
          queue.replacePending(id, { ...next, version });
        }
      }
      if (complete) void qc.invalidateQueries({ queryKey: sessionsKey(course) });
      return { ok: true };
    } catch (e) {
      if (controller.signal.aborted) return { ok: false, fatal: true };
      if (e instanceof ApiError && e.code === "CHECKIN_UNRESOLVED") {
        // Ghi cả lỗi vào mục chốt: quay lại buổi sau khi PUT trả 422 vẫn thấy cảnh báo và còn nguyên ô đã sửa.
        const n = (e.details as { count?: number } | null | undefined)?.count;
        queue.set(COMPLETE, { kind: "complete", unresolved: typeof n === "number" ? n : 0 });
        return { ok: false, fatal: true };
      }
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429 && e.status !== 401) {
        queue.discard(COMPLETE);
        draft.write((state) => { state.fatal = e.userMessage; });
        return { ok: false, fatal: true };
      }
      return { ok: false };
    } finally {
      unwatch();
    }
  };
  useEffect(() => queue.setSender(sender)); // lấy dữ liệu mới nhất, nhưng queue còn có thể gửi sau khi rời buổi
  const [qstate, setQState] = useState<QueueState>(queue.state);
  useEffect(() => {
    draft.write((state) => {
      state.views++;
      if (state.grid === grid && state.fallback === fallback) return;
      const pending = queue.pending();
      if (queue.state.status === "stopped") {
        const hadConflicts = state.conflicts.length > 0;
        const conflicts = new Map(state.conflicts.map((c) => [c.student_id, c]));
        for (const { id, record } of grid.students) {
          const mark = pending[id];
          if (!record || mark?.kind !== "mark" || record.version < (conflicts.get(id)?.current.version ?? state.base[id]?.version ?? 0)) continue;
          if (record.status === mark.status) {
            if (conflicts.delete(id)) queue.discard(id);
          } else if (mark.version !== record.version) {
            conflicts.set(id, { student_id: id, mine: { status: mark.status }, current: record });
          }
        }
        state.conflicts = [...conflicts.values()];
        if (hadConflicts && conflicts.size === 0 && !(pending[COMPLETE]?.kind === "complete" && pending[COMPLETE].unresolved !== undefined)) queue.restart();
      }
      // Phiên bản gốc nằm trong mark, không phải base. Base giữ bản máy chủ mới nhất kể cả khi hàng còn đang gửi.
      state.base = baseFrom(grid, fallback, state.base);
      state.doneAt = grid.session.attendance_done_at ?? state.doneAt; // máy chủ đặt một lần; GET cũ có thể chưa thấy
      state.grid = grid;
      state.fallback = fallback;
    });
    const unsubscribeView = queue.subscribe(setQState);
    if (!draft.read().dispose) {
      drafts.set(key, draft);
      const releaseCount = registerUnsaved(key, () => queue.state.pending);
      const on = () => queue.setOnline(true);
      const off = () => queue.setOnline(false);
      const vis = () => document.visibilityState === "visible" && navigator.onLine && queue.resume();
      const unsubscribe = queue.subscribe((s) => {
        notifyUnsaved();
        if (draft.read().views === 0 && s.pending === 0) dispose();
      });
      const unwatch = authStore.subscribe(() => {
        if (ownsQueue()) return;
        queue.stop();
        dispose();
      });
      function dispose() {
        unsubscribe();
        releaseCount();
        unwatch();
        window.removeEventListener("online", on);
        window.removeEventListener("offline", off);
        document.removeEventListener("visibilitychange", vis);
        if (drafts.get(key) === draft) drafts.delete(key);
        draft.write((state) => { state.dispose = null; });
      }
      draft.write((state) => { state.dispose = dispose; });
      window.addEventListener("online", on);
      window.addEventListener("offline", off);
      document.addEventListener("visibilitychange", vis);
    }
    const { fatal, conflicts } = draft.read();
    if (fatal && conflicts.length === 0) {
      draft.write((state) => { state.fatal = null; });
      queue.restart(); // Lỗi 4xx khác đã bỏ mục chốt; chỉ thử lại những ô còn dở khi quay lại.
    }
    queue.setOnline(navigator.onLine);
    return () => {
      unsubscribeView();
      draft.write((state) => { state.views--; });
      if (queue.state.pending === 0 && draft.read().views === 0) draft.read().dispose?.();
      else if (queue.state.status !== "stopped" && navigator.onLine) queue.resume();
    };
  }, [queue, draft, drafts, key, ownsQueue, grid, fallback]);

  const pending = queue.pending();
  const request = pending[COMPLETE];
  const rejectedCompletion = request?.kind === "complete" && request.unresolved !== undefined;
  const statusOf = (id: string): Status | null => {
    const p = pending[id];
    return p?.kind === "mark" ? p.status : (base[id]?.status ?? fallback);
  };
  /** Trạng thái hiện hành đọc thẳng từ hàng đợi + bản máy chủ (dùng trong sự kiện, không phụ thuộc lần dựng gần nhất). */
  const currentStatus = useCallback(
    (id: string): Status | null => {
      const p = queue.pending()[id];
      return p?.kind === "mark" ? p.status : (draft.read().base[id]?.status ?? fallback);
    },
    [queue, draft, fallback],
  );

  const rows: Row[] = useMemo(
    () => grid.students.map((s) => {
      const local = speakCounts.get(s.id);
      // GET bắt đầu trước khi POST/DELETE xong có thể đã đếm sự kiện, hoặc chưa.
      const speaks = local && (local.pending > 0 || grid.requestedAt < local.settledAt) ? local.count : s.speak_count;
      return {
        id: s.id,
        name: s.full_name,
        code: s.student_code ?? "",
        status: statusOf(s.id),
        speaks,
        conflict: conflicts.find((c) => c.student_id === s.id) ?? null,
      };
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grid, base, speakRevision, conflicts, qstate],
  );
  const missing = rejectedCompletion ? rows.reduce((n, r) => n + Number(r.status === null), 0) : 0;
  const unresolved = missing > 0 ? missing : null;
  const canRetryCompletion = rejectedCompletion && missing === 0 && conflicts.length === 0;

  const setMark = useCallback(
    (id: string, status: Status) => {
      if (currentStatus(id) === status) return;
      const rejected = queue.pending()[COMPLETE];
      if (rejected?.kind === "complete" && rejected.unresolved !== undefined && draft.read().conflicts.length === 0) {
        queue.discard(COMPLETE);
        queue.restart();
      }
      if (queue.state.status === "stopped") return;
      draft.write((state) => { state.changedSinceDone = true; });
      const mark = queue.pending()[id];
      queue.set(id, { kind: "mark", status, version: mark?.kind === "mark" ? mark.version : draft.read().base[id]?.version ?? null });
    },
    [queue, draft, currentStatus],
  );

  /** Hoàn tác về ô trống (hàng chưa có dòng điểm danh): bỏ lựa chọn đang chờ, ô trở về bản máy chủ. */
  const unmark = useCallback(
    (id: string) => {
      queue.discard(id);
    },
    [queue],
  );

  /** Ghi một lần phát biểu: đếm tăng ngay, gửi ngay (không chờ 2 s). Trả mã sự kiện để hoàn tác. */
  const speak = useCallback(
    (studentId: string): string | undefined => {
      if (queue.state.status === "stopped") return;
      const eventId = newUuid();
      localSpeaks.add(eventId);
      adjustSpeaks(studentId, 1, 1);
      queue.set(`speak:${eventId}`, { kind: "speak", student_id: studentId });
      queue.resume();
      return eventId;
    },
    [queue, adjustSpeaks, localSpeaks],
  );

  /** Chưa gửi thì bỏ khỏi hàng đợi; đang gửi hoặc đã gửi thì đợi mã sự kiện rồi DELETE. */
  const undoSpeak = useCallback(
    async (studentId: string, eventId: string) => {
      const key = `speak:${eventId}`;
      const write = speakWrites.get(eventId);
      if (!write) {
        if (!(key in queue.pending())) return;
        queue.discard(key);
        if (localSpeaks.delete(eventId)) adjustSpeaks(studentId, -1, -1);
        return;
      }
      adjustSpeaks(studentId, -1, 1);
      queue.discard(key);
      try {
        const event = await write.catch((error: unknown) => {
          if (error instanceof ApiError && (error.status === 422 || error.status === 404)) return null;
          throw error;
        });
        if (event && ownsQueue()) await apiClient.delete(`/courses/${course}/participation/${event.id}`);
        adjustSpeaks(studentId, 0, -1);
      } catch {
        adjustSpeaks(studentId, 1, -1); // không hoàn tác được: đếm trả lại
      } finally {
        speakWrites.delete(eventId);
      }
    },
    [queue, course, ownsQueue, speakWrites, adjustSpeaks, localSpeaks],
  );

  /** Chọn một dòng xung đột: giữ của mình (gửi lại với phiên bản mới) hoặc lấy của người kia (bỏ thay đổi của mình ở dòng này). */
  const resolve = useCallback(
    (studentId: string, choice: "mine" | "theirs") => {
      const c = conflicts.find((x) => x.student_id === studentId);
      if (!c) return;
      const left = conflicts.filter((x) => x.student_id !== studentId);
      draft.write((state) => {
        state.base[studentId] = { status: c.current.status, version: c.current.version, record: c.current };
        state.conflicts = left;
      });
      if (choice === "theirs") queue.discard(studentId);
      else {
        const mark = queue.pending()[studentId];
        if (mark?.kind === "mark") queue.replacePending(studentId, { ...mark, version: c.current.version });
      }
      if (left.length === 0 && !rejectedCompletion) queue.restart();
    },
    [conflicts, queue, draft, rejectedCompletion],
  );

  /** `Lưu điểm danh`: gửi ngay mọi thay đổi đang chờ cùng `complete:true`; offline thì xếp hàng, có mạng tự gửi (AC13). */
  const complete = useCallback(() => {
    if (canRetryCompletion) {
      queue.discard(COMPLETE);
      queue.restart();
    }
    if (queue.state.status === "stopped") return;
    if (!queue.pending()[COMPLETE]) queue.set(COMPLETE, { kind: "complete" });
    if (navigator.onLine) void queue.flush();
  }, [queue, canRetryCompletion]);

  /** Sau khi đánh vắng số còn lại: mở lại hàng đợi đã dừng ở 422 để `Lưu điểm danh` chạy tiếp. */
  const clearUnresolved = useCallback(() => {
    queue.discard(COMPLETE);
    if (draft.read().conflicts.length === 0) queue.restart();
  }, [queue, draft]);

  return { unresolved, canRetryCompletion, clearUnresolved, rows, qstate, conflicts, fatal, doneAt, changedSinceDone, completing: request?.kind === "complete" && !rejectedCompletion, setMark, unmark, speak, undoSpeak, resolve, complete, retry: () => queue.resume() };
}
