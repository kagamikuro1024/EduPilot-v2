import { randomUUID } from 'node:crypto';
import { lstat, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const origin = 'https://localhost';
export const projects = ['chromium-1440', 'chromium-390', 'webkit-375'];
type Side = 'rollback' | 'target';
export type Case = 'RL1' | 'RL2' | 'RL3' | 'RL4' | 'RL5';
export function parseCell(name: string) {
  const m = /^(chromium-1440|chromium-390|webkit-375)-(rollback|target)-(RL[1-5])$/.exec(name);
  if (!m) throw new Error('invalid R2 cell');
  const from = m[2] as Side;
  return { name, project: m[1], from, to: (from === 'rollback' ? 'target' : 'rollback') as Side,
    case: m[3] as Case, p: projects.indexOf(m[1]), n: Number(m[3].slice(2)) + (from === 'target' ? 5 : 0) };
}
export const cell = parseCell(process.env.QC_CELL ?? '');
const id = (prefix: number, n: number) => `${prefix}0000000-0000-7000-8000-${String(cell.p * 1000 + n).padStart(12, '0')}`;
export const userId = (n: number) => id(1, n);
export const courseId = id(2, cell.n);
export const sessionIdFor = (n: number) => id(2, 100 * n + cell.n);
export const sessionId = sessionIdFor(1);
export const gridFor = (n: number) => `/api/v1/courses/${courseId}/sessions/${sessionIdFor(n)}/attendance`;
export const grid = gridFor(1);
export const shaFor = (side: Side) => {
  const sha = side === 'target' ? process.env.FE_TARGET_SHA : process.env.FE_SHA;
  if (!sha || !/^[0-9a-f]{40}$/.test(sha)) throw new Error('FE SHA missing');
  return sha;
};
export const row = (page: Page, n: 3 | 4) =>
  page.locator(`:is([data-part=student-row], [data-part=att-row])[data-student-id="${userId(n)}"]:visible`);
export const dock = (page: Page) => page.locator('[data-part=att-save-bar]');

export const writeControl = (page: Page) => row(page, 3).getByRole('button', { name: /^Ghi phát biểu/ });
export async function openGrid(page: Page, n = 1, owner = true) {
  const response = await page.goto(`/attendance?course=${courseId}&session=${sessionIdFor(n)}`);
  await expect(page.locator('[data-part=att-session-select]')).toHaveValue(sessionIdFor(n));
  await expect(row(page, 3)).toBeVisible();
  await expect(row(page, 4)).toBeVisible();
  // The grid may be readable before acquiring the lock and refreshing the data for writes.
  const writer = page.locator('[data-att-writer]').filter({ has: row(page, 3) });
  await expect(writer).toHaveAttribute('data-att-writer', owner ? 'ready' : 'read-only');
  if (owner) await expect(writeControl(page)).toBeEnabled();
  else await expect(writeControl(page)).toBeDisabled();
  if (!response) throw new Error('missing attendance document response');
  return response;
}

export async function login(api: APIRequestContext, role: 'gv' | 'ta' | 'a' | 'b', observeStatus?: (status: number) => void) {
  const password = process.env.QC_LOGIN_PW;
  if (!password) throw new Error('fixture password missing');
  const r = await api.post('/api/v1/auth/login', {
    headers: { Origin: origin }, data: { email: `p${cell.p}-${role}@fixture.invalid`, password }, maxRedirects: 0,
  });
  observeStatus?.(r.status());
  expect(r.status()).toBe(200);
  const { access_token } = await r.json();
  if (typeof access_token !== 'string') throw new Error('fixture JWT missing');
  return access_token as string;
}

let asking = false;
export const mailbox = { stage: 'idle', request: 0, published: 0, ack: 0 };
export async function wireHits(wire: string) {
  const reply = await ask<{ wire: string; hits: Record<Side, number[]> }>({ wire });
  expect(reply.wire).toBe(wire);
  return reply.hits;
}
async function ask<T extends object>(req: { side: Side } | { session: number } | { pause: boolean } | { wire: string }): Promise<T> {
  mailbox.request++;
  mailbox.stage = 'busy';
  if (asking) throw new Error('R2 mailbox already in use');
  asking = true;
  try {
    const nonce = randomUUID();
    const dir = '/fixture/signals';
    const temp = `${dir}/.out-${nonce}`;
    const ack = `${dir}/ack-${nonce}`;
    const message = JSON.stringify({ case: cell.name, nonce, ...req });
    mailbox.stage = 'inbox';
    if ((await readdir(dir)).length !== 0 || Buffer.byteLength(message) > 384) throw new Error('R2 mailbox limit');
    mailbox.stage = 'publish';
    await writeFile(temp, message, { flag: 'wx' });
    await rename(temp, `${dir}/req-${nonce}`);
    mailbox.published++;
    mailbox.stage = 'wait_ack';
    const until = Date.now() + 8000;
    while (Date.now() < until) {
      const stat = await lstat(ack).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (stat) {
        mailbox.stage = 'ack_meta';
        if (!stat.isFile() || stat.size === 0 || stat.size > 16384) throw new Error('R2 receipt limit');
        mailbox.stage = 'ack_read';
        const response = JSON.parse(await readFile(ack, 'utf8'));
        await unlink(ack);
        mailbox.stage = 'ack_scope';
        if (response.case !== cell.name || response.nonce !== nonce) throw new Error('wrong R2 receipt');
        mailbox.ack++;
        mailbox.stage = 'idle';
        return response as T;
      }
      await delay(50);
    }
    throw new Error('R2 controller did not acknowledge');
  } finally {
    asking = false;
  }
}
export async function switchFE(side: Side) {
  expect((await ask<{ side: Side }>({ side })).side).toBe(side);
}
export async function pauseMarks(pause: boolean) {
  expect((await ask<{ pause: boolean }>({ pause })).pause).toBe(pause);
}

type Persisted = {
  doneAt: string | null; doneBy: string | null; completeCount: number;
  marks: { studentId: string; status: string; version: number; markedBy: string }[];
  speaks: { id: string; eventId: string; studentId: string; actorId: string }[];
};
export async function readState(session = 1) {
  return (await ask<{ state: Persisted }>({ session })).state;
}
