"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { SaveQueue, type Dirty, type QueueState, type Sender } from "@/shared/lib/saveQueue";
import { notifyUnsaved, registerUnsaved } from "@/shared/lib/unsavedWork";
import { sessionsKey } from "../calendar/sessionsApi";
import { attendancePath, legacyQueueKey, type Conflict, type Grid, type GridSnapshot, type PutResult, type SpeakCreated, type Status } from "./attendanceApi";
import { attendanceDraft, sameItem, type Item, type Mark, type PutFlight } from "./attendanceDraft";
import type { AttendanceWriter } from "./useAttendanceWriter";
import { newUuid } from "../../shared/lib/compat";

const COMPLETE = "complete";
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
  storage: ReturnType<typeof attendanceDraft>;
  subscribers: Set<() => void>;
  read: () => DraftState;
  write: (change: (state: DraftState) => void) => void;
};
// Một registry cho vòng đời QueryClient của tab, không nhân bản queue khi Next đổi màn.
const registries = new WeakMap<QueryClient, Map<AttendanceWriter, Draft>>();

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

function restoredConflicts(grid: Grid, pending: Dirty<Item>, blocked: readonly string[]): Conflict[] {
  return grid.students.flatMap(({ id, record }) => {
    const mark = pending[id];
    if (!record || mark?.kind !== "mark") return [];
    if (!blocked.includes(id) && (mark.status === record.status || mark.version === record.version)) return [];
    // Kho trước đây không có version vẫn hỏi nếu trạng thái khác. Trùng trạng thái: máy chủ bỏ qua ghi lại.
    return [{ student_id: id, mine: { status: mark.status }, current: record }];
  });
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
export function useAttendance({ course, userId, grid, writer, blank = false }: { course: string; userId: string; grid: GridSnapshot; writer: AttendanceWriter; blank?: boolean }) {
  /** Hàng chưa có dòng điểm danh: ô trống khi buổi có cửa sổ điểm danh bằng mã (10.8), nếu không là «Có mặt» như trước. */
  const fallback: Status | null = blank ? null : "PRESENT";
  const session = grid.session.id;
  const key = writer.key;
  const legacyKey = legacyQueueKey(userId, course, session);
  const qc = useQueryClient();
  const drafts = registryFor(qc);
  const [, bumpRevision] = useState(0);
  const [draft] = useState<Draft>(() => {
    const active = drafts.get(writer);
    if (active) return active;
    const subscribers = new Set<() => void>();
    const storage = attendanceDraft(writer, legacyKey, () => subscribers.forEach((f) => f()));
    const queue = new SaveQueue<Item>(
      storage.store,
      async () => ({ ok: false as const }), // hàm gửi thật đặt ở effect bên dưới
      { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
      () => Date.now(),
    );
    const pending = queue.pending();
    const request = pending[COMPLETE];
    const conflicts = restoredConflicts(grid, pending, storage.blocked());
    if (conflicts.length || storage.blocked().length || (request?.kind === "complete" && request.unresolved !== undefined)) queue.stop();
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
    return { queue, storage, subscribers, read: () => state, write: (change) => change(state) };
  });
  const { queue, storage, subscribers } = draft;
  useEffect(() => {
    const changed = () => bumpRevision((n) => n + 1);
    subscribers.add(changed);
    return () => { subscribers.delete(changed); };
  }, [subscribers]);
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
    if (!writer.valid() || storage.blocked().length) return { ok: false, fatal: true };
    if (!navigator.onLine || !storage.commit()) return { ok: false };
    try {
      // Gửi phát biểu trước, để lỗi ở lối này không khiến một PUT hoàn tất đã thành công bị gửi lại.
      for (const { item_id, answer } of items) {
        if (answer.kind !== "speak" || queue.pending()[item_id] !== answer) continue;
        const eventId = item_id.slice("speak:".length);
        if (speakWrites.has(eventId)) continue;
        if (!storage.commit()) return { ok: false };
        const write = writer.run((signal) => apiClient.post<SpeakCreated>(
          `/courses/${course}/participation`,
          { student_id: answer.student_id, session_id: session, type: "SPEAK", client_event_id: eventId },
          { signal, idempotencyKey: eventId },
        )).then((r) => r.data);
        speakWrites.set(eventId, write);
        try {
          await write;
          if (!writer.valid()) return { ok: false, fatal: true };
          if (queue.pending()[item_id] === answer) queue.discard(item_id); // ACK riêng, không chờ PUT của cùng lô
          if (localSpeaks.delete(eventId)) adjustSpeaks(answer.student_id, 0, -1);
        } catch (e) {
          speakWrites.delete(eventId);
          if (!writer.valid()) return { ok: false, fatal: true };
          const discarded = !(item_id in queue.pending());
          if (e instanceof ApiError && (e.status === 422 || e.status === 404)) {
            if (localSpeaks.delete(eventId)) adjustSpeaks(answer.student_id, discarded ? 0 : -1, -1);
            queue.discard(item_id);
            continue;
          }
          if (discarded && localSpeaks.delete(eventId)) adjustSpeaks(answer.student_id, 0, -1);
          return { ok: false };
        }
      }
      // Phát biểu có thể chờ mạng. Nếu có ô mới trong lúc chờ, để queue lấy snapshot mới trước khi chốt.
      const pending = queue.pending();
      const inputs = items.filter(({ answer }) => answer.kind !== "speak");
      let flight = storage.flight();
      // Việc gõ B không đổi request A đã bay. Chỉ ACK, bỏ rõ ràng hoặc lỗi dứt điểm mới bỏ journal A.
      const retrying = !!flight;
      if (!flight) {
        if (inputs.some(({ item_id, answer }) => pending[item_id] !== answer) || Object.keys(pending).length !== inputs.length) return { ok: false };
        if (!inputs.length) return { ok: true, acknowledged: [] };
        const sent = Object.fromEntries(inputs.map(({ item_id, answer }) => [item_id, answer]));
        const complete = sent[COMPLETE]?.kind === "complete";
        const { base, grid: latestGrid } = draft.read();
        const ids = complete ? latestGrid.students.map((s) => s.id) : Object.keys(sent);
        const records: PutFlight["body"]["records"] = [];
        for (const id of ids) {
          const mark = sent[id];
          const status = mark?.kind === "mark" ? mark.status : (base[id]?.status ?? fallback);
          if (status === null) continue; // ô trống thuộc nhóm chưa điểm danh
          const version = mark?.kind === "mark" ? mark.version : base[id]?.version;
          records.push({ student_id: id, status, ...(version != null ? { version } : {}) });
        }
        flight = { key: newUuid(), sent, body: { records, complete } };
        if (!storage.setFlight(flight)) return { ok: false };
      }
      const { key: requestKey, sent, body } = flight;
      const { records, complete } = body;
      let res;
      try {
        // Giữ nhịp thử lại của SaveQueue cho PUT; header cố định theo yêu cầu đã lưu.
        res = await writer.run((signal) => apiClient.put<PutResult>(attendancePath(course, session), body, { signal, headers: { "Idempotency-Key": requestKey } }));
      } catch (e) {
        if (e instanceof ApiError && e.code === "VERSION_CONFLICT" && writer.valid()) {
          const list = conflictsOf(e);
          if (list.length) {
            // Chốt có cả ô không sửa. Nếu ô đó xung đột, giữ phiên bản đã gửi để reload vẫn phải hỏi.
            const waiting = queue.pending();
            const { base: latest } = draft.read();
            const conflicts: Conflict[] = [];
            const blocked: Record<string, Mark> = Object.create(null);
            for (const conflict of list) {
              const { student_id: id, mine } = conflict;
              const record = latest[id]?.record;
              const current = record && record.version > conflict.current.version ? record : conflict.current;
              latest[id] = { status: current.status, version: current.version, record: current };
              const mark = waiting[id];
              blocked[id] = mark?.kind === "mark" ? mark : { kind: "mark", status: mine.status, version: records.find((r) => r.student_id === id)?.version ?? null, op: newUuid() };
              conflicts.push({ ...conflict, current });
            }
            storage.block(blocked);
            for (const [id, mark] of Object.entries(blocked)) {
              if (waiting[id] !== mark) queue.set(id, mark);
            }
            draft.write((state) => { state.conflicts = conflicts; });
            return { ok: false, fatal: true };
          }
        }
        throw e;
      }
      if (!writer.valid()) return { ok: false, fatal: true };
      const newer = queue.pending();
      draft.write((state) => {
        for (const { student_id: id, status, version } of res.data.records) {
          if ((state.base[id]?.version ?? 0) < version) state.base[id] = { status, version };
        }
        if (complete) {
          state.doneAt = res.data.done_at ?? state.doneAt;
          state.changedSinceDone = Object.entries(newer).some(([id, item]) => item.kind === "mark" && (!sent[id] || !sameItem(item, sent[id])));
        }
        state.fatal = null;
      });
      for (const { student_id: id, version } of res.data.records) {
        const next = newer[id];
        if (!retrying && next?.kind === "mark" && (!sent[id] || !sameItem(next, sent[id])) && (next.version ?? 0) < version) {
          queue.replacePending(id, { ...next, version });
        }
      }
      if (complete) void qc.invalidateQueries({ queryKey: sessionsKey(course) });
      storage.clearFlightOnNextQueueWrite();
      return { ok: true, acknowledged: inputs.filter(({ item_id, answer }) => sent[item_id] && sameItem(answer, sent[item_id])).map(({ item_id }) => item_id) };
    } catch (e) {
      if (!writer.valid()) return { ok: false, fatal: true };
      if (e instanceof ApiError && e.code === "CHECKIN_UNRESOLVED") {
        // Ghi cả lỗi vào mục chốt: quay lại buổi sau khi PUT trả 422 vẫn thấy cảnh báo và còn nguyên ô đã sửa.
        const n = (e.details as { count?: number } | null | undefined)?.count;
        storage.setFlight(undefined);
        queue.set(COMPLETE, { kind: "complete", unresolved: typeof n === "number" ? n : 0, op: newUuid() });
        return { ok: false, fatal: true };
      }
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429 && e.status !== 401) {
        storage.setFlight(undefined);
        queue.discard(COMPLETE);
        draft.write((state) => { state.fatal = e.userMessage; });
        return { ok: false, fatal: true };
      }
      return { ok: false };
    }
  };
  useEffect(() => queue.setSender(sender)); // lấy dữ liệu mới nhất, nhưng queue còn có thể gửi sau khi rời buổi
  const [qstate, setQState] = useState<QueueState>(queue.state);
  useEffect(() => {
    if (!writer.valid()) return;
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
          if (conflicts.has(id) || storage.blocked().includes(id) || (record.status !== mark.status && mark.version !== record.version)) {
            conflicts.set(id, { student_id: id, mine: { status: mark.status }, current: record });
          }
        }
        state.conflicts = [...conflicts.values()];
        if (hadConflicts && conflicts.size === 0 && !storage.blocked().length && !(pending[COMPLETE]?.kind === "complete" && pending[COMPLETE].unresolved !== undefined)) queue.restart();
      }
      // Phiên bản gốc nằm trong mark, không phải base. Base giữ bản máy chủ mới nhất kể cả khi hàng còn đang gửi.
      state.base = baseFrom(grid, fallback, state.base);
      state.doneAt = grid.session.attendance_done_at ?? state.doneAt; // máy chủ đặt một lần; GET cũ có thể chưa thấy
      state.grid = grid;
      state.fallback = fallback;
    });
    const unsubscribeView = queue.subscribe(setQState);
    if (!draft.read().dispose) {
      drafts.set(writer, draft);
      const releaseCount = registerUnsaved(key, () => Math.max(queue.state.pending, Number(storage.failed())), () => Object.keys(queue.pending()));
      const on = () => { if (writer.valid() && storage.commit()) queue.setOnline(true); };
      const off = () => queue.setOnline(false);
      const observed = (e: StorageEvent) => { if (e.key === legacyKey) storage.observeLegacy(); };
      const vis = () => {
        if (document.visibilityState !== "visible" || !writer.valid()) return;
        storage.observeLegacy();
        if (navigator.onLine && storage.commit()) queue.resume();
      };
      const retain = () => {
        writer.retain(queue.state.pending > 0 || storage.failed());
        notifyUnsaved();
      };
      const unsubscribe = queue.subscribe(retain);
      subscribers.add(retain);
      function onAbort() {
        queue.stop();
        dispose();
      }
      function dispose() {
        unsubscribe();
        releaseCount();
        subscribers.delete(retain);
        writer.signal.removeEventListener("abort", onAbort);
        window.removeEventListener("online", on);
        window.removeEventListener("offline", off);
        window.removeEventListener("storage", observed);
        document.removeEventListener("visibilitychange", vis);
        if (drafts.get(writer) === draft) drafts.delete(writer);
        draft.write((state) => { state.dispose = null; });
      }
      draft.write((state) => { state.dispose = dispose; });
      writer.signal.addEventListener("abort", onAbort);
      window.addEventListener("online", on);
      window.addEventListener("offline", off);
      window.addEventListener("storage", observed);
      document.addEventListener("visibilitychange", vis);
      storage.observeLegacy();
      retain();
    }
    const { fatal, conflicts } = draft.read();
    if (fatal && conflicts.length === 0 && !storage.blocked().length) {
      draft.write((state) => { state.fatal = null; });
      queue.restart(); // Lỗi 4xx khác đã bỏ mục chốt; chỉ thử lại những ô còn dở khi quay lại.
    }
    queue.setOnline(navigator.onLine);
    return () => {
      unsubscribeView();
      draft.write((state) => { state.views--; });
      if (writer.valid() && queue.state.status !== "stopped" && navigator.onLine && queue.state.pending > 0) queue.resume();
    };
  }, [queue, draft, drafts, key, writer, grid, fallback, legacyKey, storage, subscribers]);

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
      if (!writer.valid() || currentStatus(id) === status) return;
      const rejected = queue.pending()[COMPLETE];
      if (rejected?.kind === "complete" && rejected.unresolved !== undefined && draft.read().conflicts.length === 0) {
        queue.discard(COMPLETE);
        queue.restart();
      }
      if (queue.state.status === "stopped") return;
      draft.write((state) => { state.changedSinceDone = true; });
      const mark = queue.pending()[id];
      queue.set(id, { kind: "mark", status, version: mark?.kind === "mark" ? mark.version : draft.read().base[id]?.version ?? null, op: newUuid() });
    },
    [queue, draft, currentStatus, writer],
  );

  /** Hoàn tác về ô trống (hàng chưa có dòng điểm danh): bỏ lựa chọn đang chờ, ô trở về bản máy chủ. */
  const unmark = useCallback(
    (id: string) => {
      if (!writer.valid() || !queue.pending()[id]) return;
      if (storage.flight()?.sent[id]) storage.clearFlightOnNextQueueWrite();
      queue.discard(id);
    },
    [queue, storage, writer],
  );

  /** Ghi một lần phát biểu: đếm tăng ngay, gửi ngay (không chờ 2 s). Trả mã sự kiện để hoàn tác. */
  const speak = useCallback(
    (studentId: string): string | undefined => {
      if (!writer.valid() || queue.state.status === "stopped") return;
      const eventId = newUuid();
      localSpeaks.add(eventId);
      adjustSpeaks(studentId, 1, 1);
      queue.set(`speak:${eventId}`, { kind: "speak", student_id: studentId });
      queue.resume();
      return eventId;
    },
    [queue, adjustSpeaks, localSpeaks, writer],
  );

  /** Chưa gửi thì bỏ khỏi hàng đợi; đang gửi hoặc đã gửi thì đợi mã sự kiện rồi DELETE. */
  const undoSpeak = useCallback(
    async (studentId: string, eventId: string) => {
      if (!writer.valid()) return;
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
        await writer.run(async (signal) => {
          const event = await write.catch((error: unknown) => {
            if (error instanceof ApiError && (error.status === 422 || error.status === 404)) return null;
            throw error;
          });
          if (event && writer.valid() && storage.commit()) await apiClient.delete(`/courses/${course}/participation/${event.id}`, { signal });
        });
        if (writer.valid()) adjustSpeaks(studentId, storage.failed() ? 1 : 0, -1);
      } catch {
        if (writer.valid()) adjustSpeaks(studentId, 1, -1); // không hoàn tác được: đếm trả lại
      } finally {
        speakWrites.delete(eventId);
      }
    },
    [queue, course, writer, storage, speakWrites, adjustSpeaks, localSpeaks],
  );

  /** Chọn một dòng xung đột: giữ của mình (gửi lại với phiên bản mới) hoặc lấy của người kia (bỏ thay đổi của mình ở dòng này). */
  const resolve = useCallback(
    (studentId: string, choice: "mine" | "theirs") => {
      if (!writer.valid()) return;
      const c = conflicts.find((x) => x.student_id === studentId);
      if (!c) return;
      const left = conflicts.filter((x) => x.student_id !== studentId);
      draft.write((state) => {
        state.base[studentId] = { status: c.current.status, version: c.current.version, record: c.current };
        state.conflicts = left;
      });
      if (storage.flight()?.sent[studentId]) storage.clearFlightOnNextQueueWrite();
      storage.unblock(studentId);
      if (choice === "theirs") queue.discard(studentId);
      else {
        const mark = queue.pending()[studentId];
        if (mark?.kind === "mark") queue.replacePending(studentId, { ...mark, version: c.current.version, op: newUuid() });
      }
      if (left.length === 0 && !storage.blocked().length && !rejectedCompletion) queue.restart();
    },
    [conflicts, queue, draft, rejectedCompletion, storage, writer],
  );

  /** `Lưu điểm danh`: gửi ngay mọi thay đổi đang chờ cùng `complete:true`; offline thì xếp hàng, có mạng tự gửi (AC13). */
  const complete = useCallback(() => {
    if (!writer.valid()) return;
    if (canRetryCompletion) {
      queue.discard(COMPLETE);
      queue.restart();
    }
    if (queue.state.status === "stopped") return;
    if (!queue.pending()[COMPLETE]) queue.set(COMPLETE, { kind: "complete", op: newUuid() });
    if (navigator.onLine) void queue.flush();
  }, [queue, canRetryCompletion, writer]);

  /** Sau khi đánh vắng số còn lại: mở lại hàng đợi đã dừng ở 422 để `Lưu điểm danh` chạy tiếp. */
  const clearUnresolved = useCallback(() => {
    if (!writer.valid()) return;
    if (queue.pending()[COMPLETE]) {
      if (storage.flight()?.sent[COMPLETE]) storage.clearFlightOnNextQueueWrite();
      queue.discard(COMPLETE);
    }
    if (draft.read().conflicts.length === 0 && !storage.blocked().length) queue.restart();
  }, [queue, draft, storage, writer]);

  const legacy = storage.legacy();
  return {
    unresolved, canRetryCompletion, clearUnresolved, rows, qstate, conflicts, fatal, doneAt, changedSinceDone,
    completing: request?.kind === "complete" && !rejectedCompletion, setMark, unmark, speak, undoSpeak, resolve, complete,
    legacy, reviewLegacy: storage.reviewLegacy, storageFailed: storage.failed(),
    retry: () => { if (writer.valid() && storage.commit()) queue.resume(); },
  };
}
