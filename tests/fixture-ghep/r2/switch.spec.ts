import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type BrowserContext, type Page, type Request, type Response, type Route } from '@playwright/test';
import { cell, courseId, dock, grid, gridFor, login, mailbox, openGrid, origin, pauseMarks, readState, row, sessionIdFor, shaFor, switchFE, userId, writeControl } from './fixture';

const rl1 = {
  stage: 'initial_switch', session: 0,
  get: 0, put: 0, requestFailed: 0, put200: 0, put409: 0, httpOther: 0,
  taPutStatus: 0, heldStatus: 0, loginStatus: 0, windowStatus: 0, policyGet: 0, windowGet: 0, pollGet: 0, sameKey: 0, extraPut: 0,
  heldPutFailed: 0, heldPutClockMs: 0, heldPutWallMs: 0,
  flightBefore: 'unseen', flightOnline: 'unseen', flightEdit: 'unseen', sent: 'unseen',
};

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
function flightShape(body: { complete?: boolean; records?: ReturnType<typeof putBody>[] } | null | undefined) {
  if (!body) return 'absent';
  if (body.complete !== false || !Array.isArray(body.records) || body.records.length !== 2 ||
      !body.records.some((r) => r?.student_id === userId(4) && r.status === 'LATE' && r.version === 1)) return 'other';
  const mark = body.records.find((r) => r?.student_id === userId(3) && r.version === 1);
  return mark?.status === 'ABSENT' ? 'original' : mark?.status === 'EXCUSED' ? 'edited' : 'other';
}
const flight = (page: Page, n: number) => page.evaluate((key) => {
  const value = JSON.parse(localStorage.getItem(key) ?? '{}').flight;
  return value ? { key: typeof value.key === 'string' ? value.key : undefined, body: value.body ?? {} } : null;
}, draftKey(n, 1)).catch(() => undefined);
const flightLabel = (value: Awaited<ReturnType<typeof flight>>) => value === undefined ? 'unavailable' : flightShape(value?.body);
async function offline(page: Page, value: boolean) {
  await page.context().setOffline(value);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!value);
}
async function putMark(api: APIRequestContext, token: string, n: number, records: object[]) {
  const r = await api.put(gridFor(n), { data: { complete: false, records }, maxRedirects: 0,
    headers: { Authorization: `Bearer ${token}`, Origin: origin, 'Idempotency-Key': randomUUID() } });
  if (cell.case === 'RL1') rl1.taPutStatus = r.status();
  expect(r.status()).toBe(200);
}
const course = `/api/v1/courses/${courseId}`;
const windowBase = (n: number) => `${course}/sessions/${sessionIdFor(n)}/checkin-windows`;
const rotateSeconds = 5;
async function windowAPI(api: APIRequestContext, token: string, method: string, path: string, expected: number, data?: object) {
  const r = await api.fetch(path, { method, data, maxRedirects: 0, maxRetries: 0,
    headers: { Authorization: `Bearer ${token}`, Origin: origin, 'Idempotency-Key': randomUUID() } });
  rl1.windowStatus = r.status();
  expect(r.status()).toBe(expected);
  return r;
}

async function windowOpen(page: Page, writer = true) {
  const open = page.locator('[data-part=window-line][data-state=open]');
  await expect(open).toBeVisible();
  await expect(open.locator('[data-part=window-count]')).toHaveText(/·\s*0\/2$/);
  if (writer) await expect(writeControl(page)).toBeEnabled();
  else await expect(writeControl(page)).toBeDisabled();
}
const ownerOf = (page: Page, n: number) => page.evaluate(async (key) =>
  (await navigator.locks.query()).held?.find((lock) => lock.name === key)?.clientId, draftKey(n, 1));

// A real close with zero check-ins triggers one grid GET via wasOpen → null.
// The caller arms its response/route waiter before invoking this function.
async function closeAndPoll(page: Page, api: APIRequestContext, token: string, n: number, wid: string) {
  await windowOpen(page);
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible');
  const owner = await ownerOf(page, n);
  expect(owner).toBeTruthy();
  const before = await readState(n);
  rl1.pollGet = 0;
  const onRequest = (r: Request) => {
    if (r.method() === 'GET' && new URL(r.url()).pathname === gridFor(n)) rl1.pollGet++;
  };
  page.on('request', onRequest);
  try {
    await windowAPI(api, token, 'POST', `${course}/checkin-windows/${wid}/close`, 200);
    expect(await readState(n)).toEqual(before);
    await page.clock.fastForward((rotateSeconds + 1) * 1000);
    await expect(page.locator('[data-part=window-line][data-state=closed]')).toBeVisible();
    await expect.poll(() => rl1.pollGet).toBe(1);
    expect(await ownerOf(page, n)).toBe(owner);
    await expect(writeControl(page)).toBeEnabled();
  } finally {
    page.off('request', onRequest);
  }
}

async function intercept(page: Page, path: string, method: string, eligible: (r: Request) => boolean | Promise<boolean> = () => true,
  guardDuplicates = false) {
  let resolve!: (r: Route) => void;
  const pending = new Promise<Route>((r) => { resolve = r; });
  let picked = false;
  const handler = async (r: Route) => {
    if (r.request().method() !== method || !(await eligible(r.request()))) return r.fallback();
    if (picked) {
      if (!guardDuplicates) return r.fallback();
      rl1.extraPut++;
      return r.abort();
    }
    picked = true;
    resolve(r);
  };
  await page.route(origin + path, handler);
  return { pending, off: async () => {
    await page.unroute(origin + path, handler);
    if (guardDuplicates) expect(rl1.extraPut).toBe(0);
  } };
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
test.afterEach(async ({ context }, info) => {
  const egress = external.has(context);
  if (cell.case === 'RL1') {
    if (egress) rl1.stage = 'egress';
    await info.attach('r2-rl1', { body: JSON.stringify({ ...rl1, mailbox }), contentType: 'application/json' });
  }
  expect(egress, 'egress ngoài origin fixture').toBe(false);
});

test('RL1 · hai ô còn nháp qua đổi FE, 409 thật, giữ/lấy đúng phiên bản', async ({ page, request }) => {
  const grids = new Set([1, 2, 3].map(gridFor));
  const gridRequest = (r: Request) => grids.has(new URL(r.url()).pathname) ? r.method() : '';
  page.on('request', (r) => {
    const method = gridRequest(r);
    if (method === 'GET') rl1.get++;
    else if (method === 'PUT') rl1.put++;
  });
  let conflictPut: Request | undefined;
  page.on('requestfailed', (r) => {
    if (['GET', 'PUT'].includes(gridRequest(r))) rl1.requestFailed++;
    if (r === conflictPut) rl1.heldPutFailed++;
  });
  page.on('response', (r) => {
    const method = gridRequest(r.request());
    if (method === 'PUT' && r.status() === 200) rl1.put200++;
    else if (method === 'PUT' && r.status() === 409) rl1.put409++;
    else if ((method === 'GET' || method === 'PUT') && !r.ok()) rl1.httpOther++;
  });
  const observeLogin = (status: number) => { rl1.loginStatus = status; };
  rl1.stage = 'login_ta';
  const other = await login(request, 'ta', observeLogin);
  rl1.stage = 'login_gv';
  rl1.loginStatus = 0;
  const gv = await login(page.request, 'gv', observeLogin);
  rl1.stage = 'window_policy';
  const detail = await (await windowAPI(request, gv, 'GET', course, 200)).json();
  const configured = await windowAPI(request, gv, 'PUT', `${course}/settings`, 200, {
    version: detail.settings.version, attendance: { self_checkin: true, rotate_seconds: rotateSeconds, late_after_min: 15 },
  });
  expect((await configured.json()).attendance).toMatchObject({ self_checkin: true, rotate_seconds: rotateSeconds });
  rl1.stage = 'clock';
  await page.clock.install();
  for (const n of [1, 2]) {
    rl1.session = n;
    rl1.heldStatus = rl1.taPutStatus = rl1.windowStatus = rl1.pollGet = rl1.sameKey = rl1.extraPut = 0;
    rl1.policyGet = rl1.windowGet = 0;
    rl1.heldPutFailed = rl1.heldPutClockMs = rl1.heldPutWallMs = 0;
    conflictPut = undefined;
    rl1.flightBefore = rl1.flightOnline = rl1.flightEdit = rl1.sent = 'unseen';
    rl1.stage = 'switch_from';
    await switchFE(cell.from);
    rl1.stage = 'ta_initial_put';
    await putMark(request, other, n, [3, 4].map((i) => ({ student_id: userId(i), status: 'PRESENT' })));
    rl1.stage = 'initial_state';
    expect((await readState(n)).marks.map(({ version }) => version)).toEqual([1, 1]);
    rl1.stage = 'window_open';
    const { id: wid } = await (await windowAPI(request, gv, 'POST', windowBase(n), 201, { minutes: 10 })).json();
    rl1.stage = 'open_from';
    expect((await openGrid(page, n)).headers()['x-qc-fe-sha']).toBe(shaFor(cell.from));
    await windowOpen(page);
    const path = gridFor(n);
    const writes: { records: ReturnType<typeof putBody>[] }[] = [];
    const observeWrite = (r: Request) => {
      if (r.method() === 'PUT' && new URL(r.url()).pathname === path) writes.push(r.postDataJSON());
    };
    page.on('request', observeWrite);
    rl1.stage = 'offline';
    await offline(page, true);
    rl1.stage = 'edit_from';
    await mark(page, 3, 'ABSENT');
    await mark(page, 4, 'LATE');
    rl1.stage = 'draft_from';
    const before = await dirty(page, n);
    expect(before).toMatchObject({ [userId(3)]: { version: 1 }, [userId(4)]: { version: 1 } });
    rl1.flightBefore = flightLabel(await flight(page, n));
    // Eliminate the old writer before restoring network. With the normal clock,
    // hold the real acquire GET, not a PUT whose journal already exists.
    rl1.stage = 'cut_document';
    expect(rl1.flightBefore).toBe('absent');
    await page.goto('about:blank');
    rl1.stage = 'switch_to';
    await switchFE(cell.to);
    await offline(page, false);
    rl1.stage = 'hold_owner_get';
    let reads = 0;
    const acquire = await intercept(page, path, 'GET', async () => ++reads > 1 && !!(await ownerOf(page, n)));
    // Read both prerequisites from the destination document while it is still online.
    // Await their real responses before the held owner GET is allowed to render a writer.
    const prerequisites = Promise.all([
      page.waitForResponse(r => at(r, course, 'GET')).then(async r => {
        rl1.policyGet = r.status();
        expect(r.status()).toBe(200);
        expect((await r.json()).attendance).toMatchObject({ self_checkin: true, rotate_seconds: rotateSeconds });
      }),
      page.waitForResponse(r => at(r, windowBase(n), 'GET')).then(async r => {
        rl1.windowGet = r.status();
        expect(r.status()).toBe(200);
        expect((await r.json()).items).toContainEqual(expect.objectContaining({ id: wid, closed_at: null, checked_in: 0 }));
      }),
    ]);
    const opening = openGrid(page, n);
    const [ownership] = await Promise.all([
      Promise.race([
        acquire.pending,
        opening.then(() => {
          if (rl1.stage === 'hold_owner_get') rl1.stage = 'acquire_race_writer';
          throw new Error('writer ready without held acquire GET');
        }),
      ]),
      prerequisites,
    ]);
    rl1.stage = 'acquire_fetch';
    const ownerResponse = await ownership.fetch({ maxRedirects: 0, maxRetries: 0 });
    rl1.heldStatus = ownerResponse.status();
    expect(ownerResponse.status()).toBe(200);
    rl1.stage = 'online_read_only';
    await windowOpen(page, false);
    expect(await page.evaluate(() => navigator.onLine)).toBe(true);
    rl1.flightOnline = flightLabel(await flight(page, n));
    expect(rl1.flightOnline).toBe('absent');
    rl1.stage = 'acquire_set_offline';
    await page.context().setOffline(true);
    rl1.stage = 'acquire_confirm_offline';
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    // Removing the last route first implicitly resumes the held request.
    rl1.stage = 'acquire_fulfill';
    await ownership.fulfill({ response: ownerResponse });
    rl1.stage = 'acquire_unroute';
    await acquire.off();
    rl1.stage = 'open_to';
    expect((await opening).headers()['x-qc-fe-sha']).toBe(shaFor(cell.to));
    await windowOpen(page);
    rl1.stage = 'draft_to';
    await mark(page, 3, 'ABSENT', false);
    await mark(page, 4, 'LATE', false);
    expect(await dirty(page, n)).toEqual(before);
    const beforeEdit = await flight(page, n);
    rl1.flightEdit = flightLabel(beforeEdit);
    rl1.stage = 'edit_to';
    await mark(page, 3, 'EXCUSED');
    expect(await dirty(page, n)).toMatchObject({
      [userId(3)]: { status: 'EXCUSED', version: 1 }, [userId(4)]: { status: 'LATE', version: 1 },
    });
    expect(writes).toHaveLength(0);
    expect(flightLabel(await flight(page, n))).toBe('absent');
    rl1.stage = 'await_put';
    let putWallStart = 0;
    let putClockStart!: Promise<number>;
    const gate = await intercept(page, path, 'PUT', async r => {
      if (!conflictPut) {
        conflictPut = r;
        putWallStart = performance.now();
        putClockStart = page.evaluate(() => performance.now());
      }
      await putClockStart;
      return true;
    }, true);
    await offline(page, false);
    await page.clock.fastForward(2100);
    const pending = await gate.pending;
    expect(pending.request()).toBe(conflictPut);
    rl1.stage = 'put_payload';
    const payload = pending.request().postDataJSON();
    rl1.sent = flightShape(payload);
    const originalFlight = await flight(page, n);
    const sentKey = originalFlight?.key;
    if (sentKey) rl1.sameKey = Number(pending.request().headers()['idempotency-key'] === sentKey) + 1;
    expect(rl1.sameKey).toBe(2);
    expect(originalFlight?.body).toEqual(payload);
    expect(payload).toEqual({ complete: false, records: expect.arrayContaining([putBody(3, 'EXCUSED', 1), putBody(4, 'LATE', 1)]) });
    expect(payload.records).toHaveLength(2);
    rl1.stage = 'ta_update';
    await putMark(request, other, n, [putBody(3, 'LATE', 1)]);
    const choice = row(page, 3);
    const conflictButton = choice.getByRole('button', { name: /^Lấy của Trợ giảng Thử/ });
    const refresh = async () => {
      const read = page.waitForResponse((r) => at(r, path, 'GET'), { timeout: 8000 });
      const [res] = await Promise.all([read, closeAndPoll(page, request, gv, n, wid)]);
      rl1.heldStatus = res.status();
      expect(res.status()).toBe(200);
      expect(await res.finished()).toBeNull();
      const grid = await res.json();
      expect(grid.students.find((student: { id: string }) => student.id === userId(3)).record)
        .toMatchObject({ status: 'LATE', version: 2, marked_by: { full_name: 'Trợ giảng Thử' } });
      await page.clock.runFor(20);
    };
    rl1.stage = 'refresh_before';
    if (n === 1) await refresh();
    rl1.stage = 'upstream_conflict';
    const conflict = await pending.fetch({ maxRedirects: 0, maxRetries: 0 });
    rl1.heldStatus = conflict.status();
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).code).toBe('VERSION_CONFLICT');
    rl1.stage = 'deliver_conflict';
    expect(await flight(page, n)).toEqual(originalFlight);
    rl1.heldPutClockMs = Math.round(await page.evaluate(() => performance.now()) - await putClockStart);
    rl1.heldPutWallMs = Math.round(performance.now() - putWallStart);
    expect(rl1.heldPutFailed).toBe(0);
    const [delivered] = await Promise.all([
      page.waitForResponse(r => r.request() === conflictPut, { timeout: 8000 }),
      pending.fulfill({ response: conflict }),
    ]);
    expect(delivered.status()).toBe(409);
    expect(await delivered.finished()).toBeNull();
    expect(rl1.heldPutFailed).toBe(0);
    await gate.off();
    if (n === 2) {
      rl1.stage = 'conflict_before_refresh';
      await expect(conflictButton).toBeVisible();
      rl1.stage = 'refresh_after';
      await refresh();
    }
    rl1.stage = 'conflict_ui';
    await expect(conflictButton).toBeVisible();
    await mark(page, 3, 'EXCUSED', false);
    await mark(page, 4, 'LATE', false);
    const after409 = writes.length;
    rl1.stage = 'conflict_choice';
    if (n === 1) await choice.getByRole('button', { name: 'Giữ của tôi' }).click();
    else await choice.getByRole('button', { name: /^Lấy của Trợ giảng Thử/ }).click();
    rl1.stage = 'final_state';
    await page.clock.fastForward(2100);
    await expect.poll(async () => (await readState(n)).marks.map(({ status, version, markedBy }) => [status, version, markedBy]))
      .toEqual([[n === 1 ? 'EXCUSED' : 'LATE', n === 1 ? 3 : 2, userId(n === 1 ? 1 : 2)], ['LATE', 2, userId(1)]]);
    const rewrites = writes.slice(after409).flatMap((x) => x.records).filter((x) => x.student_id === userId(3));
    expect(rewrites).toEqual(n === 1 ? [putBody(3, 'EXCUSED', 2)] : []);
    expect((await readState(n)).completeCount).toBe(0);
    rl1.stage = 'draft_cleared';
    await expect.poll(() => dirty(page, n)).toEqual({});
    page.off('request', observeWrite);
  }

  // Real GET snapshot from v1 arrives after a real PUT v2. A canceled stale read is
  // also safe; either way the next edit has to use v2, not the captured snapshot.
  const n = 3;
  rl1.session = n;
  conflictPut = undefined;
  rl1.heldPutFailed = rl1.heldPutClockMs = rl1.heldPutWallMs = 0;
  rl1.heldStatus = rl1.taPutStatus = rl1.windowStatus = rl1.pollGet = 0;
  rl1.flightBefore = rl1.flightOnline = rl1.flightEdit = rl1.sent = 'unseen';
  rl1.sameKey = rl1.extraPut = 0;
  rl1.stage = 'ta_initial_put';
  const path = gridFor(n);
  await putMark(request, other, n, [{ student_id: userId(3), status: 'PRESENT' }]);
  rl1.stage = 'window_open';
  const { id: wid } = await (await windowAPI(request, gv, 'POST', windowBase(n), 201, { minutes: 10 })).json();
  rl1.stage = 'open_to';
  await openGrid(page, n);
  await windowOpen(page);
  rl1.stage = 'await_stale_get';
  const gate = await intercept(page, path, 'GET');
  const [obsolete] = await Promise.all([gate.pending, closeAndPoll(page, request, gv, n, wid)]);
  rl1.stage = 'stale_get_snapshot';
  const captured = await obsolete.fetch({ maxRedirects: 0 });
  rl1.heldStatus = captured.status();
  expect(captured.status()).toBe(200);
  expect((await captured.json()).students.find((s: { id: string }) => s.id === userId(3)).record).toMatchObject({ status: 'PRESENT', version: 1 });
  rl1.stage = 'fresh_put';
  await mark(page, 3, 'LATE');
  const first = page.waitForResponse((r) => r.ok() && at(r, path, 'PUT'));
  await page.clock.fastForward(2100);
  expect((await (await first).json()).records).toContainEqual(expect.objectContaining({ student_id: userId(3), status: 'LATE', version: 2 }));
  await expect.poll(() => dirty(page, n)).toEqual({});
  expect(flightLabel(await flight(page, n))).toBe('absent');
  rl1.stage = 'deliver_stale_get';
  await obsolete.fulfill({ response: captured });
  await gate.off();
  await mark(page, 3, 'LATE', false);
  rl1.stage = 'next_put';
  const next = page.waitForResponse((r) => at(r, path, 'PUT'));
  await mark(page, 3, 'EXCUSED');
  await page.clock.fastForward(2100);
  const r = await next;
  expect(r.status()).toBe(200);
  expect(r.request().postDataJSON().records).toEqual([putBody(3, 'EXCUSED', 2)]);
  rl1.stage = 'final_state';
  expect((await readState(n)).marks).toEqual([{ studentId: userId(3), status: 'EXCUSED', version: 3, markedBy: userId(1) }]);
  rl1.stage = 'done';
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
  const gate = await intercept(next, speak, 'POST', () => true, true);
  // Swap from the second view; the tab with A's in-flight user action remains mounted.
  await switchFE(cell.to);
  await offline(next, false);
  const pending = await gate.pending;
  let aborted = false;
  next.on('requestfailed', (r) => { if (r === pending.request()) aborted = true; });
  const ack = await pending.fetch({ maxRedirects: 0, maxRetries: 0 });
  expect(ack.status()).toBe(201);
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
  const afterLogout: Array<{ method: string; path: string; data: unknown }> = [];
  context.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && (path === grid || path.startsWith(speak))) {
      afterLogout.push({ method: r.method(), path, data: r.postDataJSON() });
    }
  });
  await confirm.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(old).toHaveURL(/\/login/);
  expect(oldWrites).toHaveLength(0);
  old.off('request', countOldWrites);
  const formerDrafts = () => old.evaluate(keys => keys.map(k => localStorage.getItem(k)), [draftKey(1, 1), legacyKey]);
  expect(await formerDrafts()).toEqual([null, null]);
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
  if (!aborted) await pending.fulfill({ response: ack });
  await gate.off();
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
    await expect.poll(() => dirty(page)).toEqual({});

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
    const response = await newRead.fetch({ maxRedirects: 0, maxRetries: 0 });
    expect(response.status()).toBe(200);
    await newRead.fulfill({ response });
    await readGate.off();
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
