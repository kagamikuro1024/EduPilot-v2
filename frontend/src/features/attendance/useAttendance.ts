"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiClient } from "@/shared/data";
import { authStore } from "@/shared/data/authSession";
import { SaveQueue, type QueueState, type Sender } from "@/shared/lib/saveQueue";
import { notifyUnsaved, registerUnsaved } from "@/shared/lib/unsavedWork";
import { sessionsKey } from "../calendar/sessionsApi";
import { queueKey, type Conflict, type Grid, type PutResult, type SpeakCreated, type Status } from "./attendanceApi";
import { newUuid } from "../../shared/lib/compat";

const COMPLETE = "complete";
type Item = { kind: "mark"; status: Status } | { kind: "speak"; student_id: string } | { kind: "complete"; unresolved?: number };
type Base = Record<string, { status: Status | null; version: number | null }>;
type DraftState = {
  base: Base;
  doneAt: string | null;
  changedSinceDone: boolean;
  conflicts: Conflict[];
  fatal: string | null;
  views: number;
};
type Draft = {
  queue: SaveQueue<Item>;
  read: () => DraftState;
  write: (change: (state: DraftState) => void) => void;
};
export type AttendanceDrafts = Map<string, Draft>;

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
export function useAttendance({ course, userId, grid, drafts, blank = false }: { course: string; userId: string; grid: Grid; drafts: AttendanceDrafts; blank?: boolean }) {
  /** Hàng chưa có dòng điểm danh: ô trống khi buổi có cửa sổ điểm danh bằng mã (10.8), nếu không là «Có mặt» như trước. */
  const fallback: Status | null = blank ? null : "PRESENT";
  const session = grid.session.id;
  const key = queueKey(userId, course, session);
  const qc = useQueryClient();
  const ownsQueue = useCallback(() => authStore.get().user?.id === userId, [userId]);
  const [draft] = useState<Draft>(() => {
    const active = drafts.get(key);
    if (active && active.queue.state.pending > 0 && active.queue.state.status !== "stopped") return active;
    const queue = new SaveQueue<Item>(
      browserStore(key, ownsQueue),
      async () => ({ ok: false as const }), // hàm gửi thật đặt ở effect bên dưới
      { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
      () => Date.now(),
    );
    const request = queue.pending()[COMPLETE];
    if (request?.kind === "complete" && request.unresolved !== undefined) queue.stop();
    const state: DraftState = {
      base: Object.fromEntries(grid.students.map((s) => [s.id, { status: s.record?.status ?? fallback, version: s.record?.version ?? null }])),
      doneAt: grid.session.attendance_done_at,
      changedSinceDone: false,
      conflicts: [],
      fatal: null,
      views: 0,
    };
    return { queue, read: () => state, write: (change) => change(state) };
  });
  const { queue } = draft;
  const { base, doneAt, changedSinceDone, conflicts, fatal } = draft.read();
  const [delta, setDelta] = useState<Record<string, number>>({});
  const speakIds = useRef(new Map<string, string>());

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
        if (answer.kind !== "speak") continue;
        const eventId = item_id.slice("speak:".length);
        try {
          const res = await apiClient.post<SpeakCreated>(`/courses/${course}/participation`, { student_id: answer.student_id, session_id: session, type: "SPEAK", client_event_id: eventId }, opts);
          speakIds.current.set(eventId, res.data.id);
        } catch (e) {
          if (e instanceof ApiError && (e.status === 422 || e.status === 404)) continue;
          return { ok: false, fatal: controller.signal.aborted };
        }
      }
      // Phát biểu có thể chờ mạng. Nếu có ô mới trong lúc chờ, để queue lấy snapshot mới trước khi chốt.
      const pending = queue.pending();
      if (items.some(({ item_id, answer }) => pending[item_id] !== answer) || Object.keys(pending).length !== items.length) return { ok: false };
      const marks = new Map(items.flatMap(({ item_id, answer }) => answer.kind === "mark" ? [[item_id, answer.status] as const] : []));
      const complete = pending[COMPLETE]?.kind === "complete";
      if (!complete && marks.size === 0) return { ok: true };
      const base = draft.read().base;
      const statusFor = (id: string) => marks.get(id) ?? base[id]?.status ?? fallback;
      const ids = complete ? grid.students.map((s) => s.id) : marks.keys();
      const records = [];
      for (const id of ids) {
        const status = statusFor(id);
        if (status === null) continue; // ô trống thuộc nhóm chưa điểm danh
        const version = base[id]?.version;
        records.push({ student_id: id, status, ...(version != null ? { version } : {}) });
      }
      const res = await apiClient.put<PutResult>(`/courses/${course}/sessions/${session}/attendance`, { records, complete }, opts);
      draft.write((state) => {
        for (const r of res.data.records) state.base[r.student_id] = { status: r.status, version: r.version };
        if (complete) {
          state.doneAt = res.data.done_at;
          state.changedSinceDone = Object.entries(queue.pending()).some(([id, item]) => item.kind === "mark" && marks.get(id) !== item.status);
        }
        state.fatal = null;
      });
      if (complete) void qc.invalidateQueries({ queryKey: sessionsKey(course) });
      return { ok: true };
    } catch (e) {
      if (controller.signal.aborted) return { ok: false, fatal: true };
      if (e instanceof ApiError && e.code === "VERSION_CONFLICT") {
        const list = conflictsOf(e);
        if (list.length) {
          draft.write((state) => { state.conflicts = list; });
          return { ok: false, fatal: true };
        }
      }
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
    let detached = false;
    drafts.set(key, draft);
    draft.write((state) => { state.views++; });
    const releaseCount = registerUnsaved(key, () => queue.state.pending);
    const on = () => queue.setOnline(true);
    const off = () => queue.setOnline(false);
    const vis = () => document.visibilityState === "visible" && navigator.onLine && queue.resume();
    const unsubscribe = queue.subscribe((s) => {
      if (!detached) setQState(s);
      notifyUnsaved();
      if (detached && (s.pending === 0 || s.status === "stopped")) dispose();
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
      if (draft.read().views === 0 && drafts.get(key) === draft) drafts.delete(key);
    }
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    document.addEventListener("visibilitychange", vis);
    queue.setOnline(navigator.onLine);
    return () => {
      detached = true;
      draft.write((state) => { state.views--; });
      const state = queue.state;
      // Đổi buổi không huỷ ý định chốt: giữ bộ đếm và lối trở mạng đến khi gửi xong hoặc bị từ chối.
      if (state.pending === 0 || state.status === "stopped") dispose();
      else if (navigator.onLine) queue.resume();
    };
  }, [queue, draft, drafts, key, ownsQueue]);

  const pending = queue.pending();
  const request = pending[COMPLETE];
  const unresolved = request?.kind === "complete" ? request.unresolved ?? null : null;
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
    () =>
      grid.students.map((s) => ({
        id: s.id,
        name: s.full_name,
        code: s.student_code ?? "",
        status: statusOf(s.id),
        speaks: Math.max(0, s.speak_count + (delta[s.id] ?? 0)),
        conflict: conflicts.find((c) => c.student_id === s.id) ?? null,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grid.students, base, delta, conflicts, qstate],
  );

  const setMark = useCallback(
    (id: string, status: Status) => {
      if (currentStatus(id) === status) return;
      const rejected = queue.pending()[COMPLETE];
      if (rejected?.kind === "complete" && rejected.unresolved !== undefined) {
        queue.discard(COMPLETE);
        queue.restart();
      }
      if (queue.state.status === "stopped") return;
      draft.write((state) => { state.changedSinceDone = true; });
      queue.set(id, { kind: "mark", status });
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
    (studentId: string): string => {
      const eventId = newUuid();
      queue.set(`speak:${eventId}`, { kind: "speak", student_id: studentId });
      setDelta((d) => ({ ...d, [studentId]: (d[studentId] ?? 0) + 1 }));
      queue.resume();
      return eventId;
    },
    [queue],
  );

  /** Hoàn tác phát biểu: chưa gửi thì bỏ khỏi hàng đợi, đã gửi thì `DELETE` (gửi lại cùng `client_event_id` trả đúng sự kiện cũ nếu chưa biết mã). */
  const undoSpeak = useCallback(
    async (studentId: string, eventId: string) => {
      setDelta((d) => ({ ...d, [studentId]: (d[studentId] ?? 0) - 1 }));
      const key = `speak:${eventId}`;
      if (key in queue.pending()) {
        queue.discard(key);
        return;
      }
      try {
        let id = speakIds.current.get(eventId);
        if (!id) id = (await apiClient.post<SpeakCreated>(`/courses/${course}/participation`, { student_id: studentId, session_id: session, type: "SPEAK", client_event_id: eventId })).data.id;
        await apiClient.delete(`/courses/${course}/participation/${id}`);
      } catch {
        setDelta((d) => ({ ...d, [studentId]: (d[studentId] ?? 0) + 1 })); // không hoàn tác được: đếm trả lại
      }
    },
    [queue, course, session],
  );

  /** Chọn một dòng xung đột: giữ của mình (gửi lại với phiên bản mới) hoặc lấy của người kia (bỏ thay đổi của mình ở dòng này). */
  const resolve = useCallback(
    (studentId: string, choice: "mine" | "theirs") => {
      const c = conflicts.find((x) => x.student_id === studentId);
      if (!c) return;
      const left = conflicts.filter((x) => x.student_id !== studentId);
      draft.write((state) => {
        state.base[studentId] = { status: c.current.status, version: c.current.version };
        state.conflicts = left;
      });
      if (choice === "theirs") queue.discard(studentId);
      if (left.length === 0) queue.restart();
      else setQState(queue.state);
    },
    [conflicts, queue, draft],
  );

  /** `Lưu điểm danh`: gửi ngay mọi thay đổi đang chờ cùng `complete:true`; offline thì xếp hàng, có mạng tự gửi (AC13). */
  const complete = useCallback(() => {
    if (queue.state.status === "stopped") return;
    if (!queue.pending()[COMPLETE]) queue.set(COMPLETE, { kind: "complete" });
    if (navigator.onLine) void queue.flush();
  }, [queue]);

  /** Sau khi đánh vắng số còn lại: mở lại hàng đợi đã dừng ở 422 để `Lưu điểm danh` chạy tiếp. */
  const clearUnresolved = useCallback(() => {
    queue.discard(COMPLETE);
    queue.restart();
  }, [queue]);

  return { unresolved, clearUnresolved, rows, qstate, conflicts, fatal, doneAt, changedSinceDone, completing: request?.kind === "complete" && unresolved === null, setMark, unmark, speak, undoSpeak, resolve, complete, retry: () => queue.resume() };
}
