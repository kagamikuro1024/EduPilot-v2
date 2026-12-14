import type { Dirty, Store } from "@/shared/lib/saveQueue";
import type { Status } from "./attendanceApi";
import { DRAFT_MAX_AGE } from "@/shared/lib/unsavedWork";
import type { AttendanceWriter } from "./useAttendanceWriter";

export type Mark = { kind: "mark"; status: Status; version?: number | null; op?: string };
export type Item = Mark | { kind: "speak"; student_id: string } | { kind: "complete"; unresolved?: number; op?: string };
type RecordIn = { student_id: string; status: Status; version?: number };
export type PutFlight = { key: string; sent: Dirty<Item>; body: { records: RecordIn[]; complete: boolean } };
type QueueData = { dirty: Dirty<Item>; rev_local?: number; saved_at?: number | null; savedAt: number };
type Legacy = { id: string; item: Item; savedAt: number; reviewed?: boolean };
type Envelope = QueueData & { flight?: PutFlight; legacy?: Legacy[]; blocked?: string[] };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isStatus = (v: unknown): v is Status => v === "PRESENT" || v === "LATE" || v === "EXCUSED" || v === "ABSENT";

function itemOf(v: unknown): Item | null {
  if (!isObject(v)) return null;
  const op = typeof v.op === "string" ? { op: v.op } : {};
  if (v.kind === "mark" && isStatus(v.status)) {
    const version = v.version === null || (typeof v.version === "number" && Number.isSafeInteger(v.version) && v.version >= 0) ? { version: v.version } : {};
    return { kind: "mark", status: v.status, ...version, ...op };
  }
  if (v.kind === "speak" && typeof v.student_id === "string") return { kind: "speak", student_id: v.student_id };
  if (v.kind === "complete") return { kind: "complete", ...(typeof v.unresolved === "number" ? { unresolved: v.unresolved } : {}), ...op };
  return null;
}

function queueOf(raw: unknown): QueueData | null {
  if (!isObject(raw) || !isObject(raw.dirty) || typeof raw.savedAt !== "number") return null;
  const dirty: Dirty<Item> = Object.create(null);
  const ops = isObject(raw.ops) ? raw.ops : {};
  for (const [id, data] of Object.entries(raw.dirty)) {
    const item = itemOf(data);
    if (!item) continue;
    const op = ops[id];
    dirty[id] = item.kind !== "speak" && typeof op === "string" ? { ...item, op } : item;
  }
  return { dirty, savedAt: raw.savedAt, rev_local: typeof raw.rev_local === "number" ? raw.rev_local : 0,
    saved_at: typeof raw.saved_at === "number" ? raw.saved_at : null };
}

function putOf(raw: unknown): PutFlight | undefined {
  if (!isObject(raw) || typeof raw.key !== "string" || !isObject(raw.sent) || !isObject(raw.body) || !Array.isArray(raw.body.records) || typeof raw.body.complete !== "boolean") return;
  const sent = queueOf({ dirty: raw.sent, savedAt: 0 })!.dirty;
  const records: RecordIn[] = [];
  for (const r of raw.body.records) {
    if (!isObject(r) || typeof r.student_id !== "string" || !isStatus(r.status)) return;
    if (r.version !== undefined && (typeof r.version !== "number" || !Number.isSafeInteger(r.version) || r.version < 0)) return;
    records.push({ student_id: r.student_id, status: r.status, ...(typeof r.version === "number" ? { version: r.version } : {}) });
  }
  return { key: raw.key, sent, body: { records, complete: raw.body.complete } };
}

// Op mới có ID. Fixture v2 trước khi có journal mang version nhưng chưa có ID.
export function sameItem(a: Item | undefined, b: Item) {
  return a === b || (a !== undefined && JSON.stringify(a) === JSON.stringify(b));
}

function legacyId(id: string, item: Item) {
  // Legacy không có ID của ý định mark; cùng giá trị chỉ là một ứng viên đối soát, không phải một lệnh mới.
  return JSON.stringify([id, item.kind, item.kind === "mark" ? [item.status, item.version] : null]);
}

export function attendanceDraft(writer: AttendanceWriter, legacyKey: string, changed: () => void) {
  const parsed: unknown = JSON.parse(writer.read() ?? "null");
  let data: Envelope = queueOf(parsed) ?? { dirty: {}, savedAt: Date.now() };
  if (isObject(parsed)) {
    data.flight = putOf(parsed.flight);
    if (Array.isArray(parsed.blocked)) data.blocked = parsed.blocked.filter((v): v is string => typeof v === "string" && data.dirty[v]?.kind === "mark");
    if (Array.isArray(parsed.legacy)) {
      data.legacy = [];
      for (const raw of parsed.legacy) {
        if (!isObject(raw) || typeof raw.id !== "string" || typeof raw.savedAt !== "number" || Date.now() - raw.savedAt > DRAFT_MAX_AGE) continue;
        const item = itemOf(raw.item);
        if (item) data.legacy.push({ id: raw.id, item, savedAt: raw.savedAt, reviewed: raw.reviewed === true });
      }
    }
  }
  let failed = false;
  let clearFlight = false;

  function commit() {
    const wasFailed = failed;
    const now = Date.now();
    if (data.legacy?.some((entry) => now - entry.savedAt > DRAFT_MAX_AGE)) {
      data.legacy = data.legacy.filter((entry) => now - entry.savedAt <= DRAFT_MAX_AGE);
    }
    try {
      const dirty: Dirty<Item> = Object.create(null);
      const ops: Record<string, string> = Object.create(null);
      for (const [id, item] of Object.entries(data.dirty)) {
        if (item.kind === "speak" || !item.op) {
          dirty[id] = item;
        } else {
          const { op, ...rest } = item;
          dirty[id] = rest;
          ops[id] = op;
        }
      }
      writer.write({ ...data, dirty, ops });
      failed = false;
    } catch {
      failed = true;
    }
    if (wasFailed !== failed) changed();
    return !failed;
  }

  const store: Store = {
    read: () => JSON.stringify(data),
    // Kho báo lỗi thật kể cả quá ngưỡng 64 KiB mặc định của queue: giữ RAM, không báo đã lưu/gửi.
    maxBytes: Infinity,
    write: (raw) => {
      const queue = queueOf(JSON.parse(raw));
      if (!queue || !writer.valid()) return;
      data = { ...data, ...queue, flight: clearFlight ? undefined : data.flight };
      clearFlight = false;
      commit();
    },
    remove: () => {
      if (!writer.valid()) return;
      clearFlight = false;
      data = { ...data, dirty: {}, flight: undefined, blocked: undefined, savedAt: Date.now() };
      commit();
    },
  };

  return {
    store,
    failed: () => failed,
    commit,
    blocked: () => data.blocked ?? [],
    block: (marks: Record<string, Mark>) => {
      // Dấu nhận 409 và giá trị gốc đi cùng một write, kể cả dòng chưa chạm trong lượt chốt.
      data.blocked = Object.keys(marks);
      data.dirty = { ...data.dirty, ...marks };
      data.flight = undefined;
      return commit();
    },
    unblock: (id: string) => {
      data.blocked = data.blocked?.filter((x) => x !== id);
    },
    flight: () => data.flight,
    clearFlightOnNextQueueWrite: () => { clearFlight = true; },
    setFlight: (flight: PutFlight | undefined) => {
      data.flight = flight;
      return commit();
    },
    legacy: () => (data.legacy ?? []).filter((entry) => !entry.reviewed && Date.now() - entry.savedAt <= DRAFT_MAX_AGE),
    observeLegacy: () => {
      if (!writer.valid()) return;
      let snapshot: QueueData | null;
      try {
        snapshot = queueOf(JSON.parse(localStorage.getItem(legacyKey) ?? "null"));
      } catch {
        return;
      }
      if (!snapshot || Date.now() - snapshot.savedAt > DRAFT_MAX_AGE) return;
      const known = new Set((data.legacy ?? []).map(({ id, item }) => legacyId(id, item)));
      const fresh = Object.entries(snapshot.dirty).filter(([id, item]) => !known.has(legacyId(id, item)));
      if (!fresh.length) return;
      data.legacy = [...(data.legacy ?? []), ...fresh.map(([id, item]) => ({ id, item, savedAt: snapshot.savedAt }))];
      commit(); // Chỉ lưu ứng viên. Không ghi khóa gốc hay đưa vào dirty.
      changed();
    },
    reviewLegacy: () => {
      if (!writer.valid() || !data.legacy?.length) return;
      const previous = data.legacy;
      data.legacy = previous.map((entry) => ({ ...entry, reviewed: true }));
      if (!commit()) data.legacy = previous;
      changed();
    },
  };
}
