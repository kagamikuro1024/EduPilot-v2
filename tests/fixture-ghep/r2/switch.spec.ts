import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type BrowserContext, type Page, type Request, type Response, type Route } from '@playwright/test';
import { cell, courseId, dock, grid, gridFor, login, openGrid, origin, pauseMarks, readState, row, sessionIdFor, shaFor, switchFE, userId, writeControl } from './fixture';

type Mark = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
const names: Record<Mark, string> = { PRESENT: 'Có mặt', ABSENT: 'Vắng', LATE: 'Muộn', EXCUSED: 'Vắng phép' };
const input = (page: Page, n: 3 | 4, status: Mark) => row(page, n).locator(`[data-status=${status}][role=radio], input[data-status=${status}]`);
const nav = async (page: Page, name: string) => {
  const link = page.getByRole('link', { name, exact: true });
  if (!(await link.isVisible())) await page.getByRole('button', { name: 'Thêm', exact: true }).click();
  await link.click();
};
async function mark(page: Page, n: 3 | 4, status: Mark, edit = true) {
  const line = row(page, n);
  await expect(line).toBeVisible();
  if (await line.getAttribute('data-part') === 'att-row') {
    const expand = line.locator('[data-att-focus]');
    if (edit) {
      await expand.click();
      await input(page, n, status).click();
    }
    await expect(line.locator('[data-part=att-status]')).toHaveText(names[status]);
  } else {
    if (edit) await input(page, n, status).check();
    await expect(input(page, n, status)).toBeChecked();
  }
}
const dirty = (page: Page, n = 1, who = 1) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').dirty ?? {},
  draftKey(n, who));
const draftKey = (n: number, who: number, v2 = true) =>
  `ep:draft:${userId(who)}:attendance:${v2 ? 'v2:' : ''}${courseId}:${sessionIdFor(n)}`;
const at = (r: Response, path: string, method: string) => new URL(r.url()).pathname === path && r.request().method() === method;
const putBody = (student: 3 | 4, status: Mark, version: number) => ({ student_id: userId(student), status, version });
async function offline(page: Page, value: boolean) {
  await page.context().setOffline(value);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!value);
}
async function putMark(api: APIRequestContext, token: string, n: number, records: object[]) {
  const r = await api.put(gridFor(n), { data: { complete: false, records }, maxRedirects: 0,
    headers: { Authorization: `Bearer ${token}`, Origin: origin, 'Idempotency-Key': randomUUID() } });
  expect(r.status()).toBe(200);
}
async function intercept(page: Page, path: string, method: string, eligible: (r: Request) => boolean | Promise<boolean> = () => true) {
  let resolve!: (r: Route) => void;
  const pending = new Promise<Route>((r) => { resolve = r; });
  let picked = false;
  const handler = async (r: Route) => {
    if (r.request().method() !== method || !(await eligible(r.request()))) return r.fallback();
    if (picked) return r.fallback();
    picked = true;
    resolve(r);
  };
  await page.route(origin + path, handler);
  return { pending, off: () => page.unroute(origin + path, handler) };
}

// Check egress without routing: RL5 must retain the real browser HTTP cache.
const external = new WeakSet<BrowserContext>();
test.beforeEach(async ({ context }) => {
  context.on('request', (r) => {
    if (!/^https?:/.test(r.url()) || new URL(r.url()).origin === origin) return;
    external.add(context);
    void context.close();
  });
  await switchFE(cell.from);
});
test.afterEach(({ context }) => {
  expect(external.has(context), 'egress ngoài origin fixture').toBe(false);
});

test('RL1 · hai ô còn nháp qua đổi FE, 409 thật, giữ/lấy đúng phiên bản', async ({ page, request }) => {
  const other = await login(request, 'ta');
  await login(page.request, 'gv');
  await page.clock.install();
  for (const n of [1, 2]) {
    await switchFE(cell.from);
    await putMark(request, other, n, [3, 4].map((i) => ({ student_id: userId(i), status: 'PRESENT' })));
    expect((await readState(n)).marks.map(({ version }) => version)).toEqual([1, 1]);
    expect((await openGrid(page, n)).headers()['x-qc-fe-sha']).toBe(shaFor(cell.from));
    await offline(page, true);
    await mark(page, 3, 'ABSENT');
    await mark(page, 4, 'LATE');
    const before = await dirty(page, n);
    expect(before).toMatchObject({ [userId(3)]: { version: 1 }, [userId(4)]: { version: 1 } });
    const path = gridFor(n);
    const writes: { records: ReturnType<typeof putBody>[] }[] = [];
    const observeWrite = (r: Request) => {
      if (r.method() === 'PUT' && new URL(r.url()).pathname === path) writes.push(r.postDataJSON());
    };
    page.on('request', observeWrite);
    // Block old document's online resume before changing navigator state. After reload keep blocking
    // until the new user edit has reached the same persisted queue, then let the real PUT go.
    const blocked = (r: Route) => r.request().method() === 'PUT' ? r.abort() : r.fallback();
    await page.route(origin + path, blocked);
    await switchFE(cell.to);
    await offline(page, false);
    expect((await openGrid(page, n)).headers()['x-qc-fe-sha']).toBe(shaFor(cell.to));
    await mark(page, 3, 'ABSENT', false);
    await mark(page, 4, 'LATE', false);
    expect(await dirty(page, n)).toEqual(before);
    await mark(page, 3, 'EXCUSED');
    const gate = await intercept(page, path, 'PUT');
    await page.unroute(origin + path, blocked);
    await offline(page, true);
    await offline(page, false);
    await page.clock.fastForward(2100);
    const pending = await gate.pending;
    const payload = pending.request().postDataJSON();
    expect(payload).toEqual({ complete: false, records: expect.arrayContaining([putBody(3, 'EXCUSED', 1), putBody(4, 'LATE', 1)]) });
    expect(payload.records).toHaveLength(2);
    await putMark(request, other, n, [putBody(3, 'LATE', 1)]);
    const refresh = async () => {
      await page.clock.fastForward(31_000);
      const read = page.waitForResponse((r) => r.ok() && at(r, path, 'GET'));
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
      await read;
    };
    if (n === 1) await refresh();
    const conflict = await pending.fetch({ maxRedirects: 0, maxRetries: 0 });
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).code).toBe('VERSION_CONFLICT');
    await gate.off();
    await pending.fulfill({ response: conflict });
    if (n === 2) await refresh();
    const choice = row(page, 3);
    await expect(choice.getByRole('button', { name: /^Lấy của Trợ giảng Thử/ })).toBeVisible();
    await mark(page, 3, 'EXCUSED', false);
    await mark(page, 4, 'LATE', false);
    const after409 = writes.length;
    if (n === 1) await choice.getByRole('button', { name: 'Giữ của tôi' }).click();
    else await choice.getByRole('button', { name: /^Lấy của Trợ giảng Thử/ }).click();
    await page.clock.fastForward(2100);
    await expect.poll(async () => (await readState(n)).marks.map(({ status, version, markedBy }) => [status, version, markedBy]))
      .toEqual([[n === 1 ? 'EXCUSED' : 'LATE', n === 1 ? 3 : 2, userId(n === 1 ? 1 : 2)], ['LATE', 2, userId(1)]]);
    const rewrites = writes.slice(after409).flatMap((x) => x.records).filter((x) => x.student_id === userId(3));
    expect(rewrites).toEqual(n === 1 ? [putBody(3, 'EXCUSED', 2)] : []);
    expect((await readState(n)).completeCount).toBe(0);
    await expect.poll(() => dirty(page, n)).toEqual({});
    page.off('request', observeWrite);
  }

  // Real GET snapshot from v1 arrives after a real PUT v2. A canceled stale read is
  // also safe; either way the next edit has to use v2, not the captured snapshot.
  const n = 3;
  const path = gridFor(n);
  await putMark(request, other, n, [{ student_id: userId(3), status: 'PRESENT' }]);
  await openGrid(page, n);
  const gate = await intercept(page, path, 'GET');
  await page.clock.fastForward(31_000);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  const obsolete = await gate.pending;
  const captured = await obsolete.fetch({ maxRedirects: 0 });
  expect(captured.status()).toBe(200);
  expect((await captured.json()).students.find((s: { id: string }) => s.id === userId(3)).record).toMatchObject({ status: 'PRESENT', version: 1 });
  await mark(page, 3, 'LATE');
  const first = page.waitForResponse((r) => r.ok() && at(r, path, 'PUT'));
  await page.clock.fastForward(2100);
  expect((await (await first).json()).records).toContainEqual(expect.objectContaining({ student_id: userId(3), status: 'LATE', version: 2 }));
  await gate.off();
  await obsolete.fulfill({ response: captured });
  await mark(page, 3, 'LATE', false);
  const next = page.waitForResponse((r) => at(r, path, 'PUT'));
  await mark(page, 3, 'EXCUSED');
  await page.clock.fastForward(2100);
  const r = await next;
  expect(r.status()).toBe(200);
  expect(r.request().postDataJSON().records).toEqual([putBody(3, 'EXCUSED', 2)]);
  expect((await readState(n)).marks).toEqual([{ studentId: userId(3), status: 'EXCUSED', version: 3, markedBy: userId(1) }]);
});

async function logoutMenu(page: Page) {
  await page.getByRole('button', { name: /Tài khoản|Giảng viên Thử/i }).first().click();
  await page.getByRole('menuitem', { name: 'Đăng xuất', exact: true }).click();
  return page.getByRole('dialog');
}

test('RL4 · hai tab cùng phiên, giữ rồi bỏ nháp chủ cũ, nhả ACK sau TA', async ({ page, context }) => {
  await login(page.request, 'gv');
  const old = page;
  const next = await context.newPage();
  const speak = `/api/v1/courses/${courseId}/participation`;
  const oldWrites: Request[] = [];
  const countOldWrites = (r: Request) => {
    const path = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && (path === grid || path.startsWith(speak))) oldWrites.push(r);
  };
  old.on('request', countOldWrites);
  await openGrid(next);
  await openGrid(old, 1, false);
  await next.bringToFront();
  await offline(next, true);
  await mark(next, 3, 'ABSENT');
  await row(next, 3).getByRole('button', { name: /^Ghi phát biểu/ }).click();
  await dock(next).getByRole('button', { name: /^Lưu điểm danh/ }).click();
  const draft = await dirty(next);
  expect(draft).toMatchObject({ complete: { kind: 'complete' }, [userId(3)]: { kind: 'mark', status: 'ABSENT' } });
  const dialog = await logoutMenu(next);
  await dialog.getByRole('button', { name: 'Ở lại' }).click();
  expect(await dirty(next)).toEqual(draft);
  expect((await readState()).marks).toEqual([]);
  const legacyKey = draftKey(1, 1, false);
  await old.evaluate(({ key, draft }) => localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), dirty: draft })), {
    key: legacyKey, draft,
  });
  const gate = await intercept(next, speak, 'POST');
  // Swap from the second view; the tab with A's in-flight user action remains mounted.
  await switchFE(cell.to);
  await offline(next, false);
  const pending = await gate.pending;
  const ack = await pending.fetch({ maxRedirects: 0, maxRetries: 0 });
  expect(ack.status()).toBe(201);
  await gate.off();
  let aborted = false;
  next.on('requestfailed', (r) => { if (r === pending.request()) aborted = true; });
  const previouslyWritten = await readState();
  expect(previouslyWritten.speaks).toEqual([expect.objectContaining({ actorId: userId(1), studentId: userId(3) })]);
  expect(previouslyWritten.marks).toEqual([]);
  // Reload the idle tab under A so it can see this user's persisted queue before logout.
  const block = (r: Route) => r.request().method() === 'GET' ? r.fallback() : r.abort();
  await old.route(origin + grid, block);
  await old.route(origin + speak, block);
  expect((await openGrid(old, 1, false)).headers()['x-qc-fe-sha']).toBe(shaFor(cell.to));
  expect(oldWrites).toHaveLength(0);
  const confirm = await logoutMenu(old);
  await expect(confirm.getByText('Còn điểm danh chưa lưu')).toBeVisible();
  await confirm.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(old).toHaveURL(/\/login/);
  expect(oldWrites).toHaveLength(0);
  old.off('request', countOldWrites);
  const formerDrafts = () => old.evaluate(keys => keys.map(k => localStorage.getItem(k)), [draftKey(1, 1), legacyKey]);
  expect(await formerDrafts()).toEqual([null, null]);
  const afterLogout: Array<{ method: string; path: string; data: unknown }> = [];
  context.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && (path === grid || path.startsWith(speak))) {
      afterLogout.push({ method: r.method(), path, data: r.postDataJSON() });
    }
  });
  await old.unroute(origin + grid, block);
  await old.unroute(origin + speak, block);
  await old.getByRole('textbox', { name: 'Email' }).fill(`p${cell.p}-ta@fixture.invalid`);
  await old.getByLabel('Mật khẩu', { exact: true }).fill(process.env.QC_LOGIN_PW!);
  await old.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect.poll(() => new URL(old.url()).pathname).not.toBe('/login');
  await openGrid(old);
  await mark(old, 3, 'PRESENT', false);
  await offline(old, true);
  await mark(old, 4, 'LATE');
  const newDraft = await dirty(old, 1, 2);
  expect(newDraft).toMatchObject({ [userId(4)]: { kind: 'mark', status: 'LATE' } });
  await pending.fulfill({ response: ack }).catch((e: unknown) => { if (!aborted) throw e; });
  expect(await formerDrafts()).toEqual([null, null]);
  expect(await dirty(old, 1, 2)).toEqual(newDraft);
  await offline(old, false);
  await expect.poll(async () => (await readState()).marks).toEqual([{ studentId: userId(4), markedBy: userId(2), status: 'LATE', version: 1 }]);
  const last = await readState();
  expect(last.speaks).toEqual(previouslyWritten.speaks);
  expect(last).toMatchObject({ completeCount: 0, doneAt: null });
  await expect.poll(() => dirty(old, 1, 2)).toEqual({});
  expect(afterLogout).toEqual([{ method: 'PUT', path: grid, data: {
    complete: false, records: [{ student_id: userId(4), status: 'LATE' }],
  } }]);
});

test('RL5 · cache thật: tab cũ sang lazy Lịch, Back còn nháp rồi mới mở document khác', async ({ page, context, request }, info) => {
  const manifest: Record<string, { sha256: string; size: number; fe: string[] }> = JSON.parse(await readFile('/fixture/static.json', 'utf8'));
  const assets = (['rollback', 'target'] as const).map((side) => {
    const candidate = Object.keys(manifest).find((key) => /^chunks\/[A-Za-z0-9_.~/-]+\.js$/.test(key) && manifest[key].fe.length === 1 && manifest[key].fe[0] === shaFor(side));
    if (!candidate) throw new Error('missing per-build JS chunk');
    return candidate;
  });
  type Sample = { path: string; side: typeof cell.from; status: number };
  const samples: Sample[] = [];
  const asset = async (key: string, side: typeof cell.from, response?: Response) => {
    const path = '/_next/static/' + key;
    const r = response ?? await request.get(path, { maxRedirects: 0 });
    samples.push({ path, side, status: r.status() });
    expect(r.status()).toBe(200);
    const headers = r.headers();
    expect(headers['content-type']).toMatch(/javascript/);
    expect(headers['cache-control']).toMatch(/immutable/);
    expect(headers['x-qc-fe-sha']).toBe(shaFor(side));
    const data = await r.body();
    expect(data.length).toBe(manifest[key].size);
    expect(createHash('sha256').update(data).digest('hex')).toBe(manifest[key].sha256);
  };
  const loaded = new Set<string>();
  const lazy: Response[] = [];
  const calendar: Response[] = [];
  let listen = false;
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (listen && path === '/calendar' && r.request().headers()['rsc'] === '1') calendar.push(r);
    if (!/^\/_next\/static\/chunks\/.*\.js$/.test(path)) return;
    if (listen && !loaded.has(path)) lazy.push(r);
    loaded.add(path);
  });
  await login(page.request, 'gv');
  try {
    for (const key of assets) await asset(key, cell.from);
    expect((await openGrid(page)).headers()['x-qc-fe-sha']).toBe(shaFor(cell.from));
    const oldUrl = page.url();
    const oldDocument = await page.evaluate(() => performance.timeOrigin);
    await offline(page, true);
    await mark(page, 3, 'ABSENT');
    const before = await dirty(page);
    expect(before).toMatchObject({ [userId(3)]: { status: 'ABSENT' } });
    await pauseMarks(true); // Only the isolated Caddy holds attendance PUT; browser routes/cache untouched.
    await switchFE(cell.to);
    await offline(page, false);
    expect(page.url()).toBe(oldUrl);
    for (const key of assets) await asset(key, cell.to);
    const missing = '/_next/static/chunks/qc-r2-does-not-exist.js';
    const wrong = await request.get(missing, { maxRedirects: 0, headers: { Accept: '*/*', 'Sec-Fetch-Dest': 'script' } });
    samples.push({ path: missing, side: cell.to, status: wrong.status() });
    expect(wrong.headers()['x-qc-fe-sha']).toBe(shaFor(cell.to));
    expect(wrong.headers()['location']).toBeUndefined();
    expect(wrong.status()).toBe(404);
    listen = true;
    await nav(page, 'Lịch');
    await expect(page.getByRole('heading', { name: 'Lịch', level: 1 })).toBeVisible();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(oldDocument);
    // Hover/focus may prefetch. The click can reuse it; no second request is required.
    await expect.poll(() => calendar.length).toBeGreaterThan(0);
    await expect.poll(() => lazy.length).toBeGreaterThan(0);
    listen = false;
    for (const rsc of calendar) {
      expect(rsc.status()).toBe(200);
      expect(rsc.headers()['x-qc-fe-sha']).toBe(shaFor(cell.to));
      expect(rsc.headers()['content-type']).toContain('text/x-component');
    }
    for (const r of lazy) {
      const key = new URL(r.url()).pathname.slice('/_next/static/'.length);
      expect(manifest).toHaveProperty([key]);
      await asset(key, cell.to, r);
    }
    await page.goBack();
    await expect(page).toHaveURL(oldUrl);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(oldDocument);
    await mark(page, 3, 'ABSENT', false);
    expect(await dirty(page)).toEqual(before);
    expect(await readState()).toMatchObject({ marks: [], completeCount: 0 });
    // New document in the same browser context: cookies and HTTP cache are intentionally warm.
    const freshDocument = await context.newPage();
    const freshWrites: Request[] = [];
    freshDocument.on('request', r => { if (r.method() !== 'GET' && new URL(r.url()).pathname === grid) freshWrites.push(r); });
    expect((await openGrid(freshDocument, 1, false)).headers()['x-qc-fe-sha']).toBe(shaFor(cell.to));
    await mark(freshDocument, 3, 'PRESENT', false);
    expect((await readState()).marks).toEqual([]);
    expect(freshWrites).toHaveLength(0);
    expect(await dirty(page)).toEqual(before);
    await freshDocument.close();
    await pauseMarks(false);
    await offline(page, true);
    await offline(page, false);
    await expect.poll(async () => (await readState()).marks).toEqual([{ studentId: userId(3), status: 'ABSENT', markedBy: userId(1), version: 1 }]);
    expect((await readState()).completeCount).toBe(0);

    // A separate session isolates reacquisition with an unsent draft from the Back/flush proof.
    await openGrid(page, 2);
    await pauseMarks(true);
    await offline(page, true);
    await mark(page, 3, 'LATE');
    const handedOff = await dirty(page, 2);
    expect(handedOff).toMatchObject({ [userId(3)]: { status: 'LATE' } });
    await offline(page, false);
    const successor = await context.newPage();
    const path = gridFor(2);
    const lease = () => successor.evaluate(async name =>
      (await navigator.locks.query()).held?.find(lock => lock.name === name)?.clientId, draftKey(2, 1));
    const writes: Request[] = [];
    const requestedAfterRelease = new WeakSet<Request>();
    let releaseStarted = false;
    successor.on('request', r => {
      if (new URL(r.url()).pathname !== path) return;
      if (releaseStarted) requestedAfterRelease.add(r);
      if (r.method() !== 'GET') writes.push(r);
    });
    await openGrid(successor, 2, false);
    const initialOwner = await lease();
    expect(initialOwner).toBeTruthy();
    // Routing only on this separate document after the cache/Back proof.
    const readGate = await intercept(successor, path, 'GET', async r => {
      if (!requestedAfterRelease.has(r)) return false;
      const ownerAtRequest = await lease();
      return !!ownerAtRequest && ownerAtRequest !== initialOwner;
    });
    releaseStarted = true;
    await page.close();
    const newRead = await readGate.pending;
    await expect(writeControl(successor)).toBeDisabled();
    expect(writes).toHaveLength(0);
    expect(await dirty(successor, 2)).toEqual(handedOff);
    await readGate.off();
    const response = await newRead.fetch({ maxRedirects: 0, maxRetries: 0 });
    expect(response.status()).toBe(200);
    await newRead.fulfill({ response });
    await expect(writeControl(successor)).toBeEnabled();
    await mark(successor, 3, 'LATE', false);
    expect(await dirty(successor, 2)).toEqual(handedOff);
    expect((await readState(2)).marks).toEqual([]);
    const ack = successor.waitForResponse(r => at(r, path, 'PUT') && r.status() === 200);
    await pauseMarks(false);
    expect((await ack).request().postDataJSON()).toEqual({
      complete: false, records: [{ student_id: userId(3), status: 'LATE' }],
    });
    await expect.poll(async () => (await readState(2)).marks).toEqual([
      { studentId: userId(3), markedBy: userId(1), status: 'LATE', version: 1 },
    ]);
    expect(await readState(2)).toMatchObject({ completeCount: 0, doneAt: null, doneBy: null });
    await expect.poll(() => dirty(successor, 2)).toEqual({});
  } finally {
    await info.attach('r2-static', { body: JSON.stringify(samples), contentType: 'application/json' });
    const rsc = calendar.map((r) => {
      const h = r.request().headers();
      return { kind: h['next-router-prefetch'] || h['next-router-segment-prefetch'] ? 'prefetch' : 'navigation', status: r.status() };
    });
    await info.attach('r2-calendar', { body: JSON.stringify(rsc), contentType: 'application/json' });
  }
});
