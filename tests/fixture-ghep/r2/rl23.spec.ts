import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page, type Route } from '@playwright/test';
import { cell, courseId, dock, gridFor, login, openGrid, origin, readState, row, sessionIdFor, shaFor, switchFE, userId } from './fixture';

const course = `/api/v1/courses/${courseId}`;
const participation = `${course}/participation`;

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:/, async route => {
    if (new URL(route.request().url()).origin === origin) return route.fallback();
    await route.abort();
    throw new Error('R2 browser egress');
  });
});

async function apiCall(api: APIRequestContext, jwt: string, path: string, method: string, status: number, data?: object) {
  const res = await api.fetch(origin + course + path, {
    method, data, maxRedirects: 0, maxRetries: 0,
    headers: { Authorization: `Bearer ${jwt}`, Origin: origin, 'Idempotency-Key': randomUUID() },
  });
  expect(res.status(), `${method} ${path}`).toBe(status);
  return res.json();
}

function dirty(page: Page, n: number) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').dirty ?? {},
    `ep:draft:${userId(1)}:attendance:v2:${courseId}:${sessionIdFor(n)}`);
}

// Hold the actual request. The test, not the handler, chooses when to forward and release its ACK.
async function hold(page: Page, path: string, method: 'PUT' | 'POST') {
  // Same Node compatibility as the r1 browser image.
  let take!: (route: Route) => void;
  const pending = new Promise<Route>(resolve => { take = resolve; });
  const match = origin + path;
  let picked = false;
  let extra = 0;
  const intercept = async (route: Route) => {
    if (route.request().method() !== method) return route.fallback();
    if (picked) {
      extra++;
      return route.abort();
    }
    picked = true;
    take(route);
  };
  await page.route(match, intercept);
  const done = async () => {
    await page.unroute(match, intercept);
    expect(extra, 'no second attempt while the first is controlled').toBe(0);
  };
  return { pending, done };
}

async function forward(route: Route, status: number) {
  const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 });
  expect(response.status()).toBe(status);
  return response;
}

async function offline(page: Page, value: boolean) {
  await page.context().setOffline(value);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!value);
}

// Freeze the old document's timers through the real main-document reload.
// Hydration resumes only after commit, so React and the new writer can progress.
async function reloadAcross(page: Page, path: string, method: 'POST' | 'PUT') {
  const replay = await hold(page, path, method);
  const current = page.url();
  let committed = false;
  let oldAttempts = 0;
  const navigation = (frame: ReturnType<Page['mainFrame']>) => {
    if (frame === page.mainFrame() && frame.url() === current) committed = true;
  };
  const writes = (req: ReturnType<Route['request']>) => {
    if (!committed && req.url() === origin + path && req.method() === method) oldAttempts++;
  };
  page.on('framenavigated', navigation);
  page.on('request', writes);
  try {
    const time = Date.now();
    await page.clock.install({ time });
    await page.clock.pauseAt(time + 1000);
    await offline(page, false);
    const doc = await page.reload({ waitUntil: 'commit' });
    expect(committed).toBe(true);
    expect(oldAttempts).toBe(0);
    expect(doc?.status()).toBe(200);
    expect(doc?.headers()['x-qc-fe-sha']).toBe(shaFor(cell.to));
  } finally {
    page.off('request', writes);
    page.off('framenavigated', navigation);
    await page.clock.resume();
  }
  return replay;
}

const count = (page: Page, n: number) => expect(row(page, 3)).toContainText(new RegExp(`\\+${n}(?!\\d)`));

test('RL2 · mất ACK và phát lại cùng sự kiện; Hoàn tác trước ACK riêng', async ({ page, request }) => {
  test.skip(cell.case !== 'RL2');
  await login(page.request, 'gv');
  const body = { student_id: userId(3), session_id: sessionIdFor(1), type: 'SPEAK' };
  const taEvent = randomUUID();
  const ta = await apiCall(request, await login(request, 'ta'), '/participation', 'POST', 201, { ...body, client_event_id: taEvent });
  const baseline = { id: ta.id, eventId: taEvent, studentId: userId(3), actorId: userId(2) };
  expect((await readState()).speaks).toEqual([baseline]);
  const doc = await openGrid(page);
  expect(doc.headers()['x-qc-fe-sha']).toBe(shaFor(cell.from));
  const speak = row(page, 3).getByRole('button', { name: /^Ghi phát biểu/ });
  await count(page, 1);
  await offline(page, true);
  await speak.click();
  await count(page, 2);
  const draft = await dirty(page, 1);
  const [key] = Object.keys(draft);
  expect(key).toMatch(/^speak:[0-9a-f-]{36}$/);
  const eventId = key.slice(6);
  expect(draft).toEqual({ [key]: { kind: 'speak', student_id: userId(3) } });
  const first = await hold(page, participation, 'POST');
  await offline(page, false);
  const post = await first.pending;
  const intent = { ...body, client_event_id: eventId };
  expect(post.request().postDataJSON()).toEqual(intent);
  expect(post.request().headers()['idempotency-key']).toBe(eventId);
  const { id } = await (await forward(post, 201)).json();
  const original = { id, eventId, studentId: userId(3), actorId: userId(1) };
  const checkSpeaks = async (...expected: typeof original[]) => {
    const { speaks } = await readState();
    expect(speaks).toHaveLength(expected.length);
    expect(speaks).toEqual(expect.arrayContaining(expected));
  };
  await checkSpeaks(baseline, original);
  await offline(page, true);
  await post.abort();
  await first.done();
  expect(await dirty(page, 1)).toEqual(draft);
  await switchFE(cell.to);
  const retryGate = await reloadAcross(page, participation, 'POST');
  const retry = await retryGate.pending;
  expect(retry.request().postDataJSON()).toEqual(intent);
  expect(retry.request().headers()['idempotency-key']).toBe(eventId);
  await count(page, 2);
  const replay = await forward(retry, 200);
  expect((await replay.json()).id).toBe(id);
  await retry.fulfill({ response: replay });
  await expect.poll(() => dirty(page, 1)).toEqual({});
  await retryGate.done();
  await count(page, 2);
  await checkSpeaks(baseline, original);
  await page.reload();
  await count(page, 2);

  // UndoLine belongs to this document. Never synthesize Undo for the lost document.
  const next = await hold(page, participation, 'POST');
  await speak.click();
  const write = await next.pending;
  const newEvent = write.request().postDataJSON().client_event_id;
  expect(newEvent).not.toBe(eventId);
  await count(page, 3);
  const ack = await forward(write, 201);
  const newId = (await ack.json()).id;
  await checkSpeaks(baseline, original, { ...original, id: newId, eventId: newEvent });
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await count(page, 2);
  const deleted = page.waitForResponse(r => r.request().method() === 'DELETE' && r.url() === `${origin}${participation}/${newId}`);
  await write.fulfill({ response: ack });
  expect((await deleted).status()).toBe(204);
  await next.done();
  await checkSpeaks(baseline, original);
  await page.reload();
  await count(page, 2);
  await checkSpeaks(baseline, original);
});

type Status = 'ABSENT' | 'LATE';

async function mark(page: Page, student: 3 | 4, status: Status, edit: boolean) {
  const line = row(page, student);
  await expect(line).toBeVisible();
  const radio = line.locator(`[data-status="${status}"][role="radio"], input[data-status="${status}"]`);
  const expand = line.locator('[data-att-focus]');
  if (await expand.isVisible()) {
    if (edit) {
      await expand.click();
      await radio.click();
    }
    await expect(line.locator('[data-part=att-status]')).toHaveText(status === 'ABSENT' ? 'Vắng' : 'Muộn');
  } else {
    if (edit) await radio.check();
    await expect(radio).toBeChecked();
  }
}

async function queueComplete(page: Page, n: number, a: Status, b: Status) {
  const doc = await openGrid(page, n);
  expect(doc.headers()['x-qc-fe-sha']).toBe(shaFor(cell.from));
  await offline(page, true);
  await mark(page, 3, a, n !== 3);
  await mark(page, 4, b, true);
  await dock(page).getByRole('button', { name: /^Lưu điểm danh/ }).click();
  const queued = await dirty(page, n);
  expect(queued).toEqual({
    complete: { kind: 'complete' },
    ...(n === 3 ? {} : { [userId(3)]: { kind: 'mark', status: a, version: null } }),
    [userId(4)]: { kind: 'mark', status: b, version: null },
  });
  expect(await readState(n)).toMatchObject({ doneAt: null, doneBy: null, completeCount: 0 });
  return queued;
}

function assertIntent(put: Route, a: Status, b: Status, selfVersion?: number) {
  const body = put.request().postDataJSON();
  expect(body).toEqual({ complete: true, records: expect.arrayContaining([
    { student_id: userId(3), status: a, ...(selfVersion === undefined ? {} : { version: selfVersion }) },
    { student_id: userId(4), status: b },
  ]) });
  expect(body.records).toHaveLength(2);
  return body;
}

async function committed(n: number, a: Status, b: Status) {
  const state = await readState(n);
  expect(state.doneAt).toBeTruthy();
  expect(state.doneBy).toBe(userId(1));
  expect(state.completeCount).toBe(1);
  expect(state.marks).toEqual([a, b].map((status, i) => ({
    studentId: userId(i + 3), status, version: 1, markedBy: userId(1),
  })));
  return state;
}

async function saved(page: Page, n: number, a: Status, b: Status) {
  await expect.poll(() => dirty(page, n)).toEqual({});
  await expect(dock(page).getByRole('button', { name: /^Đã lưu/ })).toBeDisabled();
  await mark(page, 3, a, false);
  await mark(page, 4, b, false);
  return committed(n, a, b);
}

test('RL3 · chưa gửi qua Hôm nay/Back, mất ACK, và lượt tự ghi ở ba buổi', async ({ page, request }) => {
  test.skip(cell.case !== 'RL3');
  const gv = await login(page.request, 'gv');
  const student = await login(request, 'a');
  const detail = await apiCall(page.request, gv, '', 'GET', 200);
  await apiCall(page.request, gv, '/settings', 'PUT', 200, {
    version: detail.settings.version, attendance: { self_checkin: true, rotate_seconds: 60, late_after_min: 15 },
  });

  // Only closing a real window materializes the student's attendance record.
  const windows = `/sessions/${sessionIdFor(3)}/checkin-windows`;
  const { id } = await apiCall(page.request, gv, windows, 'POST', 201, { minutes: 10 });
  const display = await apiCall(page.request, gv, `${windows}/${id}/display`, 'GET', 200);
  await apiCall(request, student, '/checkins', 'POST', 201, { code: display.short_code });
  await apiCall(page.request, gv, `/checkin-windows/${id}/close`, 'POST', 200);
  const before3 = await readState(3);
  expect(before3.marks).toHaveLength(1);
  const self = before3.marks[0];
  expect(self).toMatchObject({ studentId: userId(3), status: 'LATE', version: 1 });
  const draft3 = await queueComplete(page, 3, 'LATE', 'ABSENT');
  // Unload only this document while still offline. No background retries into the next session.
  await page.goto('about:blank');
  await page.context().setOffline(false);

  const draft2 = await queueComplete(page, 2, 'LATE', 'ABSENT');
  const first = await hold(page, gridFor(2), 'PUT');
  await offline(page, false);
  const put = await first.pending;
  const sentBeforeLostACK = assertIntent(put, 'LATE', 'ABSENT');
  const originalKey = put.request().headers()['idempotency-key'];
  expect(originalKey).toMatch(/^[0-9a-f-]{36}$/);
  const result = await forward(put, 200);
  const before2 = await committed(2, 'LATE', 'ABSENT');
  expect(Date.parse((await result.json()).done_at)).toBe(Date.parse(before2.doneAt!));
  await offline(page, true);
  await put.abort();
  await first.done();
  expect(await dirty(page, 2)).toEqual(draft2);
  await page.goto('about:blank');
  await page.context().setOffline(false);

  const draft1 = await queueComplete(page, 1, 'ABSENT', 'LATE');
  expect((await readState(1)).marks).toEqual([]);
  expect(await dirty(page, 2)).toEqual(draft2);
  expect(await dirty(page, 3)).toEqual(draft3);
  await switchFE(cell.to);
  const replayAcross = await reloadAcross(page, gridFor(1), 'PUT');
  const pending = await replayAcross.pending;
  assertIntent(pending, 'ABSENT', 'LATE');
  const url = page.url();
  await page.getByRole('link', { name: 'EduPilot — Hôm nay', exact: true }).click();
  await expect(page).toHaveURL(u => u.origin === origin && u.pathname === '/');
  await page.goBack();
  await expect(page).toHaveURL(url);
  await mark(page, 3, 'ABSENT', false);
  await mark(page, 4, 'LATE', false);
  expect(await dirty(page, 1)).toEqual(draft1);
  expect(await readState(1)).toMatchObject({ marks: [], completeCount: 0, doneAt: null });
  expect(await readState(2)).toEqual(before2);
  expect(await readState(3)).toEqual(before3);
  await pending.fulfill({ response: await forward(pending, 200) });
  const after1 = await saved(page, 1, 'ABSENT', 'LATE');
  await replayAcross.done();
  await page.reload();
  expect(await saved(page, 1, 'ABSENT', 'LATE')).toEqual(after1);

  const retry = await hold(page, gridFor(2), 'PUT');
  await openGrid(page, 2);
  const replay = await retry.pending;
  expect(assertIntent(replay, 'LATE', 'ABSENT')).toEqual(sentBeforeLostACK);
  expect(replay.request().headers()['idempotency-key']).toBe(originalKey);
  await replay.fulfill({ response: await forward(replay, 200) });
  expect(await saved(page, 2, 'LATE', 'ABSENT')).toEqual(before2);
  await retry.done();
  await page.reload();
  expect(await saved(page, 2, 'LATE', 'ABSENT')).toEqual(before2);

  const close = await hold(page, gridFor(3), 'PUT');
  await openGrid(page, 3);
  const last = await close.pending;
  assertIntent(last, 'LATE', 'ABSENT', self.version);
  await last.fulfill({ response: await forward(last, 200) });
  const after3 = await saved(page, 3, 'LATE', 'ABSENT');
  await close.done();
  expect(after3.marks[0]).toEqual(self);
  await page.reload();
  expect(await saved(page, 3, 'LATE', 'ABSENT')).toEqual(after3);
  expect(await readState(1)).toEqual(after1);
  expect(await readState(2)).toEqual(before2);
});
