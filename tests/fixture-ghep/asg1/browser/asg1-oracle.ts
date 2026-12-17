import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';

export type Width = 375 | 1440;
export const id = (width: Width, n: number) => `20000000-0000-7000-8000-${String(width * 100 + n).padStart(12, '0')}`;
export type Assignment = { id: string; title: string; dueMs: number; submitted: boolean };
export type Class = { id: string; status: 'ACTIVE' | 'ARCHIVED'; rows: Assignment[] };
export type Receipt = { asOfMs: number; actor: string; courses: Record<'A' | 'B', Class> };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const time = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0 && x < 8.64e15 - 1;
const receiptCap = 32 * 1024;

export function readReceipt(path: string): Buffer {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.size < 1n || before.size > BigInt(receiptCap)) throw new Error('ASG1_ORACLE_FILE');
    const bytes = Buffer.allocUnsafe(Number(before.size) + 1);
    let used = 0;
    while (used < bytes.length) {
      const count = readSync(fd, bytes, used, bytes.length - used, used);
      if (count === 0) break;
      used += count;
    }
    const after = fstatSync(fd, { bigint: true });
    if (BigInt(used) !== before.size || after.size !== before.size || after.dev !== before.dev || after.ino !== before.ino ||
        after.mode !== before.mode || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs)
      throw new Error('ASG1_ORACLE_CHANGED');
    return bytes.subarray(0, used);
  } finally { closeSync(fd); }
}
function record(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value, k)))
    throw new Error('ASG1_ORACLE_SHAPE');
  return value as Record<string, unknown>;
}

export function parseReceipt(bytes: Buffer, sha: string, run: string, nonce: string, width: Width): Receipt {
  if (bytes.length > receiptCap || !/^[0-9a-f]{64}$/.test(sha) || !/^[0-9a-f]{12}$/.test(run) || !/^[0-9a-f]{32}$/.test(nonce) ||
      createHash('sha256').update(bytes).digest('hex') !== sha) throw new Error('ASG1_ORACLE_PIN');
  let input: unknown;
  try { input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new Error('ASG1_ORACLE_JSON'); }
  const v = record(input, ['schema','run','nonce','width','actor','asOfMs','courses']);
  if (v.schema !== 'asg1-db-v1' || v.run !== run || v.nonce !== nonce || v.width !== width || v.actor !== id(width,3) || !time(v.asOfMs))
    throw new Error('ASG1_ORACLE_SCOPE');
  const courses = record(v.courses, ['A','B']);
  const seen = new Set<string>();
  const side = (name: 'A'|'B', status: Class['status'], n: number, count: number): Class => {
    const c = record(courses[name], ['id','status','rows']);
    if (c.id !== id(width,n) || c.status !== status || !Array.isArray(c.rows) || c.rows.length !== count)
      throw new Error('ASG1_ORACLE_SEED');
    const rows = c.rows.map(raw => {
      const a = record(raw, ['id','title','dueMs','submitted']);
      if (typeof a.id !== 'string' || !uuid.test(a.id) || seen.has(a.id) || typeof a.title !== 'string' || !a.title.trim() ||
          [...a.title].length > 200 || !time(a.dueMs) || typeof a.submitted !== 'boolean') throw new Error('ASG1_ORACLE_ROW');
      seen.add(a.id);
      return { id:a.id, title:a.title, dueMs:a.dueMs, submitted:a.submitted };
    });
    return { id:c.id, status, rows };
  };
  const result = { asOfMs:v.asOfMs, actor:v.actor, courses:{ A:side('A','ACTIVE',10,52), B:side('B','ARCHIVED',11,1) } };
  const { A, B } = result.courses;
  if ([...A.rows,...B.rows].some(x => x.submitted) || nextAssignment(A, result.asOfMs)?.id !== id(width,69) ||
      nextAssignment({ ...A, rows:A.rows.slice(0,50) }, result.asOfMs)?.id !== id(width,71) ||
      B.rows[0].id !== id(width,72) || B.rows[0].dueMs < result.asOfMs) throw new Error('ASG1_DUE_PROFILE');
  return result;
}

// SQL preserves the gateway's pagination order; a tie keeps the first loaded row.
export function nextAssignment(course: Class, now: number): Assignment | undefined {
  if (course.status !== 'ACTIVE') return;
  let first: Assignment | undefined;
  for (const a of course.rows)
    if (!a.submitted && a.dueMs >= now && (!first || a.dueMs < first.dueMs)) first = a;
  return first;
}
