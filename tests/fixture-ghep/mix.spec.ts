import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test';

const origin = 'https://localhost';
const v1 = '/api/v1';
const q1 = 'Cây nhị phân tìm kiếm hoạt động như thế nào?';
const q2 = 'Cho ví dụ đi?';
const index = () => ['chromium-1440', 'chromium-390', 'webkit-375'].indexOf(test.info().project.name);
const id = (n: number) => `10000000-0000-7000-8000-${String(index() * 1000 + n).padStart(12, '0')}`;
const course = (n = 10) => `/courses/${id(n)}`;
const access = (token: string) => ({ Authorization: `Bearer ${token}`, Origin: origin, 'Idempotency-Key': randomUUID() });
const defer = <T>() => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };

async function call(api: APIRequestContext, token: string, path: string, method = 'GET', data?: object, status = 200) {
  const r = await api.fetch(v1 + path, { method, headers: access(token), data, maxRedirects: 0 });
  expect(r.status(), `${method} ${path}`).toBe(status);
  return r.json();
}

async function login(api: APIRequestContext, role: 'gv' | 'ta' | 'a' | 'b' | 'ngoai') {
  const password = process.env.QC_LOGIN_PW;
  expect(Boolean(password) && index() >= 0, 'fixture và project được ghim').toBe(true);
  const r = await api.post(`${v1}/auth/login`, { headers: { Origin: origin }, data: { email: `p${index()}-${role}@fixture.invalid`, password }, maxRedirects: 0 });
  expect(r.status(), 'đăng nhập tài khoản tổng hợp').toBe(200);
  const dto = await r.json();
  expect(typeof dto.access_token, 'JWT fixture của gateway chỉ tồn tại trong bộ nhớ runner').toBe('string');
  return dto.access_token as string;
}

let egress: number;
const localOnly = (context: BrowserContext) => context.route(/https?:\/\//, (r) => {
  if (new URL(r.request().url()).origin === origin) return r.fallback();
  egress++;
  return r.abort();
});
async function newContext(browser: Browser) {
  const { viewport, hasTouch } = test.info().project.use;
  const ctx = await browser.newContext({ baseURL: origin, ignoreHTTPSErrors: true, serviceWorkers: 'block', viewport, hasTouch });
  await localOnly(ctx);
  return ctx;
}
async function secondaryPage(context: BrowserContext) {
  const page = await context.newPage();
  expect(page.viewportSize()).toEqual(test.info().project.use.viewport);
  return page;
}

async function selectCourse(page: Page, side: 'A' | 'B') {
  const code = `QC${index()}${side}`;
  const button = page.getByRole('button', { name: /^Chọn lớp/ });
  await expect(button).toBeVisible();
  if (!(await button.getAttribute('aria-label'))?.includes(code)) {
    await button.click();
    await page.getByRole('menuitem', { name: new RegExp(code) }).click();
  }
  await expect(button).toHaveAccessibleName(new RegExp(code));
}

test.beforeEach(async ({ context }) => {
  egress = 0;
  await localOnly(context);
});
test.afterEach(() => expect(egress, 'mọi request browser phải ở origin fixture').toBe(0));

test('01 FE nhận đúng ACK và 409 thật sau writer ngoài', async ({ page, context, browser }) => {
  const outside = await newContext(browser);
  const writer = await test.step('01_LOGIN', async () => {
    await login(context.request, 'gv');
    return login(outside.request, 'gv');
  });
  const settings = `${course()}/settings`;
  const join = `${course()}/join-settings`;
  const slider = page.getByRole('slider', { name: 'Ngưỡng chuyển cho giảng viên' });
  const capacity = page.getByLabel('Giới hạn sĩ số');
  await test.step('01_SELECT_CLASS', async () => {
    await page.goto('/class/settings');
    await selectCourse(page, 'A');
  });
  await test.step('01_BASELINE_THRESHOLD', () => expect(slider).toHaveValue('0.6'));
  await test.step('01_BASELINE_CAPACITY', () => expect(capacity).toBeVisible());
  const ackReady = defer<{ version: number; escalation_threshold: number | string }>();
  const release = defer<void>();
  const sent: number[] = [];
  const http: Array<{ kind: 'SETTINGS' | 'JOIN'; status: number }> = [];
  page.on('response', (r) => {
    if (r.request().method() === 'PUT' && new URL(r.url()).pathname === v1 + join) http.push({ kind: 'JOIN', status: r.status() });
  });
  page.on('request', (r) => {
    if (r.method() === 'PUT' && new URL(r.url()).pathname === v1 + join) sent.push(r.postDataJSON().version);
  });
  await page.route(origin + v1 + settings, async (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    const response = await r.fetch({ maxRedirects: 0 });
    http.push({ kind: 'SETTINGS', status: response.status() });
    expect(response.status()).toBe(200);
    ackReady.resolve((await response.json()).settings);
    // Đây chỉ là giữ phản hồi FE; barrier sau COMMIT trước Get là chứng cứ PG #146 riêng.
    await release.promise;
    await r.fulfill({ response });
  });
  try {
    const own = await test.step('01_OWN_ACK', async () => {
      await slider.fill('0.65');
      const ack = await ackReady.promise;
      expect(ack.version).toBe(11);
      expect(Number(ack.escalation_threshold)).toBe(0.65);
      return ack;
    });
    await capacity.fill('40');
    await capacity.blur();
    await test.step('01_WRITER', async () => {
      const theirs = await call(outside.request, writer, join, 'PUT', { version: own.version, capacity: 77, allowed_email_domain: 'fixture.invalid' });
      expect(theirs.version).toBe(12);
      const otherAck = await call(outside.request, writer, settings, 'PUT', { version: theirs.version, escalation_threshold: '0.85' });
      expect(otherAck.settings.version).toBe(13);
      expect(sent).toEqual([]);
    });
    const conflict = page.waitForResponse((r) => r.request().method() === 'PUT' && new URL(r.url()).pathname === v1 + join);
    release.resolve();
    await test.step('01_CONFLICT', async () => {
      const r = await conflict;
      expect(r.status()).toBe(409);
      expect((await r.json()).code).toBe('VERSION_CONFLICT');
      await expect(page.getByRole('button', { name: 'Giữ thay đổi của tôi' })).toBeVisible();
      await expect(capacity).toHaveValue('40');
      expect(sent).toEqual([11]);
    });
    await test.step('01_PERSISTED', async () => {
      const saved = await call(outside.request, writer, `${course()}/join-code`);
      expect(saved).toMatchObject({ version: 13, capacity: 77, allowed_email_domain: 'fixture.invalid' });
      const settingsNow = await call(outside.request, writer, course());
      expect(Number(settingsNow.settings.escalation_threshold)).toBe(0.85);
    });
  } finally {
    release.resolve();
    await test.info().attach('r1-01-summary', { contentType: 'application/json', body: JSON.stringify({ http, writes: sent.length }) });
    await outside.close();
  }
});

test('02 offline điểm danh giữ đủ hai ô, chốt đúng một lượt', async ({ page, context }) => {
  const token = await test.step('02_LOGIN', () => login(context.request, 'gv'));
  const grid = `${course()}/sessions/${id(20)}/attendance`;
  const path = `/attendance?course=${id(10)}&session=${id(20)}`;
  const row = (n: number) => page.locator(`:is([data-part=student-row], [data-part=att-row])[data-student-id="${id(n)}"]:visible`);
  const mark = async (n: number, status: 'ABSENT' | 'LATE', edit = false) => {
    const line = row(n);
    const label = status === 'ABSENT' ? 'Vắng' : 'Muộn';
    await expect(line).toBeVisible();
    if (await line.getAttribute('data-part') === 'att-row') {
      const expand = line.locator('[data-att-focus]');
      const radio = line.getByRole('radio', { name: new RegExp(`^(?:✓\\s*)?${label}$`) }).and(line.locator(`[data-status=${status}]`));
      if (edit) {
        await expand.click();
        await radio.click();
        await expect(expand).toHaveAttribute('aria-expanded', 'false');
      }
      await expand.click();
      await expect(radio).toHaveAttribute('aria-checked', 'true');
      await expand.click();
    } else {
      const radio = line.getByRole('radio', { name: new RegExp(`^${label} — `) }).and(line.locator(`input[data-status=${status}]`));
      if (edit) await radio.check();
      await expect(radio).toBeChecked();
    }
  };
  const dock = page.locator('[data-part=att-save-bar]');
  await test.step('02_SELECT_GRID', async () => {
    await page.goto(path);
    await selectCourse(page, 'A');
    await expect(page.locator('[data-part=att-session-select]')).toHaveValue(id(20));
    await expect(row(3)).toBeVisible();
    await expect(row(4)).toBeVisible();
    const writer = page.locator('[data-att-writer]').filter({ has: row(3) });
    await expect(writer).toHaveAttribute('data-att-writer', 'ready');
    await expect(row(3).getByRole('button', { name: /^Ghi phát biểu/ })).toBeEnabled();
  });
  type Mark = { complete: boolean; records: Array<{ student_id: string; status: string }> };
  const requests = new Map<Request, Mark | null>();
  const responses: Array<{ status: number; data: Mark | null }> = [];
  const attendancePut = (r: Request) => new URL(r.url()).pathname === v1 + grid && r.method() === 'PUT';
  let failed = 0;
  page.on('request', (r) => {
    if (!attendancePut(r)) return;
    try {
      requests.set(r, r.postDataJSON() as Mark | null);
    } catch {
      requests.set(r, null);
    }
  });
  page.on('response', (r) => {
    if (attendancePut(r.request())) responses.push({ status: r.status(), data: requests.get(r.request()) ?? null });
  });
  page.on('requestfailed', (r) => { if (attendancePut(r)) failed++; });
  await page.evaluate(() => {
    const counts = { online: 0, offline: 0 };
    window.addEventListener('online', (event) => { if (event.isTrusted) counts.online++; });
    window.addEventListener('offline', (event) => { if (event.isTrusted) counts.offline++; });
    (window as Window & { qcNetwork?: typeof counts }).qcNetwork = counts;
  });
  await test.step('02_OFFLINE', async () => {
    await context.setOffline(true);
    try {
      await mark(3, 'ABSENT', true);
      await mark(4, 'LATE', true);
      await dock.getByRole('button', { name: /^Lưu điểm danh(?: ·|$)/ }).click();
      await expect(dock.getByRole('status')).toContainText('Chờ mạng');
      expect(responses).toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  });
  const want = [[id(3), 'ABSENT'], [id(4), 'LATE']];
  const marks = (data: Mark) => data.records.map((r) => [r.student_id, r.status]).sort();
  try {
    await test.step('02_ONLINE_DOCK', () => expect(dock.getByRole('status')).toContainText('Đã lưu'));
    await test.step('02_ONLINE_COUNT', () => {
      expect(responses).toHaveLength(1);
      expect(requests.size).toBe(1);
    });
    await test.step('02_ONLINE_HTTP', () => expect(responses[0].status).toBe(200));
    await test.step('02_ONLINE_COMPLETE', () => expect(responses[0].data?.complete).toBe(true));
    await test.step('02_ONLINE_MARKS', () => expect(marks(responses[0].data!)).toEqual(want));
  } finally {
    // Freeze network counters before awaiting browser diagnostics. Never export request payloads.
    const data = [...requests.values()].at(-1);
    const wire = { puts: requests.size, failed, status: responses.map((r) => r.status),
      body: data != null, complete: data?.complete === true,
      marks: Boolean(Array.isArray(data?.records) && JSON.stringify(marks(data!)) === JSON.stringify(want)) };
    const state = await page.evaluate(() => {
      const counts = (window as Window & { qcNetwork?: { online: number; offline: number } }).qcNetwork;
      const text = document.querySelector('[data-part=att-save-bar] [role=status]')?.textContent ?? '';
      const dock = /Đã lưu/.test(text) ? 'SAVED' : /Chờ mạng/.test(text) ? 'WAIT_NETWORK' : /Đang lưu/.test(text) ? 'SAVING' : text ? 'OTHER' : 'MISSING';
      return { online: counts?.online ?? null, offline: counts?.offline ?? null, onLine: navigator.onLine, dock };
    }).catch(() => ({ online: null, offline: null, onLine: null, dock: 'NO_PAGE' }));
    await test.info().attach('r1-02-summary', { contentType: 'application/json', body: JSON.stringify({ ...wire, ...state }) });
  }
  await test.step('02_RELOAD', async () => {
    await page.reload();
    await expect(page.locator('[data-part=att-session-select]')).toHaveValue(id(20));
    await mark(3, 'ABSENT');
    await mark(4, 'LATE');
    const saved = await call(context.request, token, grid);
    expect(Boolean(saved.session.attendance_done_at ?? saved.session.done_at)).toBe(true);
    expect(responses).toHaveLength(1);
  });
});

test('03 worker cũ sinh trạng thái Threads riêng cho người đăng', async ({ page, context, browser }) => {
  const a = await test.step('03_LOGIN', () => login(context.request, 'a'));
  const posts = `${course(11)}/threads`;
  const dto = await test.step('03_POST', async () => {
    const dto = await call(context.request, a, posts, 'POST', { title: 'Dữ kiện cây nhị phân chưa có trong lớp', body: 'Cây nhị phân tự cân bằng duy trì chiều cao như thế nào?', tags: [] }, 201);
    expect(dto.thread.id).toMatch(/^[0-9a-f-]{36}$/);
    return dto;
  });
  const tid = dto.thread.id as string;
  const detail = `${posts}/${tid}`;
  await test.step('03_WORKER', () => expect.poll(async () => (await call(context.request, a, detail)).thread.ai_unanswered, { timeout: 30_000 }).toBe(true));
  const path = `/threads/${tid}?course=${id(11)}`;
  const msg = 'Trợ lý AI chưa trả lời câu hỏi này.';
  await test.step('03_AUTHOR', async () => {
    await page.goto(path);
    await selectCourse(page, 'B');
    await expect(page.getByText(msg, { exact: true })).toHaveCount(1);
    await page.reload();
    await expect(page.getByText(msg, { exact: true })).toHaveCount(1);
  });
  for (const viewer of ['b', 'ta'] as const) {
    await test.step(viewer === 'ta' ? '03_TA' : '03_STUDENT', async () => {
      const ctx = await newContext(browser);
      try {
        const t = await login(ctx.request, viewer);
        const d = await call(ctx.request, t, detail);
        expect(d.thread.ai_unanswered).toBeUndefined();
        expect(d.posts).toEqual([]);
        if (viewer === 'ta') {
          expect(d.thread.ai_state).toBe('SKIPPED');
          expect(d.thread.ai_skip_reason).toBe('NO_CONTEXT');
        }
        const p = await secondaryPage(ctx);
        await p.goto(path);
        await selectCourse(p, 'B');
        await expect(p.getByText(dto.thread.title, { exact: true })).toBeVisible();
        await expect(p.getByText(msg, { exact: true })).toHaveCount(0);
      } finally {
        await ctx.close();
      }
    });
  }
});

test('04 chat tắt cổng: reload giữa SSE, resume có ID, giữ nội dung và nguồn', async ({ page, context }) => {
  const token = await test.step('04_LOGIN', () => login(context.request, 'a'));
  await test.step('04_OPEN', async () => {
    await page.goto('/chat');
    await selectCourse(page, 'A');
  });
  const composer = page.getByRole('textbox', { name: 'Câu hỏi của bạn' });
  const chat = page.locator('[data-part=chat-thread]');
  const session = await test.step('04_PARTIAL', async () => {
    await composer.fill(q1);
    await composer.press('Enter');
    await expect(chat.getByText(/Dấu mở cây/)).toHaveCount(1);
    await expect(chat.getByText(/Dấu kết cây/)).toHaveCount(0);
    const session = new URL(page.url()).searchParams.get('session');
    expect(session).toMatch(/^[0-9a-f-]{36}$/);
    return session;
  });
  await test.step('04_RELOAD', async () => {
    const streamGet = page.waitForResponse((r) => /\/api\/v1\/chat\/messages\/[^/]+\/stream$/.test(new URL(r.url()).pathname));
    await page.reload();
    expect((await streamGet).status()).toBe(200);
    await expect(chat.getByText(/Dấu kết cây/)).toHaveCount(1);
  });
  const doc = id(30);
  await test.step('04_FIRST_SOURCE', async () => {
    const first = await call(context.request, token, `/chat/sessions/${session}/messages?limit=100`);
    expect(first.items.filter((i: { role: string }) => i.role === 'ASSISTANT')).toHaveLength(1);
    expect(first.items.find((i: { role: string }) => i.role === 'ASSISTANT').citations).toEqual(expect.arrayContaining([expect.objectContaining({ document_id: doc })]));
  });

  // Lượt hai: ngắt reader HTTP thật sau token đã có ID rồi tự gửi Last-Event-ID.
  // Đây là đối chứng wire riêng; bước reload phía trên mới chấm hành vi FE.
  const resumed = await test.step('04_RESUME', () => page.evaluate(async ({ session, token, q2, key }) => {
    type Frame = { id: string; event: string; data: { message_id?: string; off?: number; t?: string; citations?: Array<{ document_id: string }> } };
    async function* frames(res: Response): AsyncGenerator<Frame> {
      if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/event-stream')) throw new Error(`SSE ${res.status}`);
      const r = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      try {
        for (;;) {
          const x = await r.read();
          if (x.done) break;
          buf += dec.decode(x.value, { stream: true });
          let split: number;
          while ((split = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, split);
            buf = buf.slice(split + 2);
            const field = (k: string) => block.split('\n').find((s) => s.startsWith(`${k}:`))?.slice(k.length + 1).trim() ?? '';
            if (field('data')) yield { id: field('id'), event: field('event'), data: JSON.parse(field('data')) };
          }
        }
      } finally {
        await r.cancel();
      }
    }
    const auth = { Authorization: `Bearer ${token}` };
    let message = '', last = '', text = '';
    let runes = 0;
    const append = (f: Frame) => {
      if (f.event !== 'token') return;
      if (f.data.off !== runes || typeof f.data.t !== 'string') throw new Error('Delta lệch offset');
      text += f.data.t;
      runes += [...f.data.t].length;
    };
    for await (const f of frames(await fetch(`/api/v1/chat/sessions/${session}/messages`, {
      method: 'POST', headers: { ...auth, 'Idempotency-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ content: q2 }),
    }))) {
      if (f.data.message_id) message = f.data.message_id;
      append(f);
      if (f.event === 'token' && f.id) { last = f.id; break; }
    }
    if (!message || !last) throw new Error('Không có khung thật để resume');
    const ids: string[] = [];
    for await (const f of frames(await fetch(`/api/v1/chat/messages/${message}/stream`, { headers: { ...auth, 'Last-Event-ID': last } }))) {
      if (f.id) ids.push(f.id);
      append(f);
      if (f.event === 'done') return { message, last, ids, text, docs: f.data.citations?.map((x) => x.document_id) ?? [] };
    }
    throw new Error('Resume không nhận done');
  }, { session: session!, token, q2, key: randomUUID() }));
  await test.step('04_HISTORY', async () => {
    expect(resumed.ids).not.toContain(resumed.last);
    expect(new Set(resumed.ids).size).toBe(resumed.ids.length);
    expect(resumed.docs).toContain(doc);
    await page.reload();
    await expect(chat.getByText(/Dấu kết cây/)).toHaveCount(1);
    await expect(chat.getByText(/Dấu kết ví dụ/)).toHaveCount(1);
    const final = await call(context.request, token, `/chat/sessions/${session}/messages?limit=100`);
    expect(final.items.filter((i: { role: string }) => i.role === 'ASSISTANT')).toHaveLength(2);
    expect(final.items.find((i: { id: string }) => i.id === resumed.message)?.content).toBe(resumed.text);
  });
  await test.step('04_SOURCE_LINK', async () => {
    await page.getByRole('button', { name: /Nguồn tham khảo|Tài liệu tổng hợp về cây nhị phân/ }).first().click();
    await expect(page.getByRole('link', { name: 'Xem tài liệu' })).toHaveAttribute('href', new RegExp(`/library/${doc}`));
  });
});

test('05 lịch theo cursor thật: đủ hàng cùng mốc, không mang trang qua lớp', async ({ page, context }) => {
  await test.step('05_LOGIN', () => login(context.request, 'a'));
  const pages: Array<{ url: URL; done: Promise<{ items: Array<{ id: string }>; next_cursor: string | null }> }> = [];
  page.on('response', (r) => {
    const url = new URL(r.url());
    if (url.pathname === v1 + course() + '/calendar' && r.status() === 200 && r.request().method() === 'GET') pages.push({ url, done: r.json() });
  });
  await test.step('05_OPEN', async () => {
    await page.goto('/calendar');
    await selectCourse(page, 'A');
    await page.getByRole('radio', { name: 'Danh sách', exact: true }).click();
  });
  const titles = page.locator('main').getByText(/^Mốc ghép \d{3}$/, { exact: true });
  await test.step('05_ROWS', async () => {
    await expect(titles).toHaveCount(105);
    expect(new Set(await titles.allTextContents()).size).toBe(105);
  });
  await test.step('05_CURSOR', async () => {
    const later = pages.findLast((p) => p.url.searchParams.has('cursor'));
    expect(later).toBeDefined();
    const equalRange = (url: URL) => ['from', 'to'].every((k) => url.searchParams.get(k) === later!.url.searchParams.get(k));
    const earlier = pages.findLast((p) => !p.url.searchParams.has('cursor') && equalRange(p.url));
    expect(earlier).toBeDefined();
    const [a, b] = await Promise.all([earlier!.done, later!.done]);
    expect(later!.url.searchParams.get('cursor')).toBe(a.next_cursor);
    expect(a.items).toHaveLength(100);
    expect(b.next_cursor).toBeNull();
    const ids = [...a.items, ...b.items].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  await test.step('05_SWITCH', async () => {
    await selectCourse(page, 'B');
    await expect(page.getByText('Mốc ở lớp đối chứng', { exact: true })).toBeVisible();
    await expect(titles).toHaveCount(0);
  });
});

test('06 công bố từ FE: điểm decimal đúng, không nháp và không lẫn người/vai', async ({ page, context, browser }) => {
  await test.step('06_LOGIN', () => login(context.request, 'gv'));
  const item = `${course()}/grade-items/${id(44)}/publish`;
  const made: BrowserContext[] = [];
  const mk = async (role: 'ta' | 'a' | 'b' | 'ngoai') => {
    const c = await newContext(browser);
    made.push(c);
    return { c, t: await login(c.request, role) };
  };
  try {
    const grades = `${course()}/me/grades`;
    const a = await test.step('06_STUDENT_DRAFT', async () => {
      const a = await mk('a');
      const before = await call(a.c.request, a.t, grades);
      expect(JSON.stringify(before)).not.toMatch(/7[.,]77|8[.,]25/);
      return a;
    });
    const ta = await test.step('06_TA_UI', async () => {
      const ta = await mk('ta');
      const gt = await secondaryPage(ta.c);
      await gt.goto('/gradebook');
      await selectCourse(gt, 'A');
      await expect(gt.getByText('Sinh viên A', { exact: true })).toBeVisible();
      await expect(gt.locator('input[data-cell]')).toHaveCount(0);
      await expect(gt.getByRole('button', { name: 'Chốt điểm', exact: true })).toHaveCount(0);
      return ta;
    });
    await test.step('06_TA_DENIED', async () => {
      const denied = await ta.c.request.post(v1 + item, { headers: access(ta.t), data: { published: true }, maxRedirects: 0 });
      expect(denied.status()).toBe(403);
    });
    await test.step('06_GV_MENU', async () => {
      await page.goto('/gradebook');
      await selectCourse(page, 'A');
      const menu = page.getByRole('button', { name: 'Cột Cột cuối kỳ thử', exact: true });
      await menu.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'end' }));
      await menu.click();
    });
    await test.step('06_PUBLISH', async () => {
      const post = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === v1 + item);
      await page.getByRole('menuitem', { name: 'Công bố cho sinh viên', exact: true }).click();
      expect((await post).status()).toBe(200);
    });
    for (const [role, mine, banned] of [['a', 8.25, /7[.,]77|4[.,]5(?:0)?(?!\d)/], ['b', 4.50, /6[.,]66|8[.,]25/]] as const) {
      const x = await test.step(role === 'a' ? '06_A_API' : '06_B_API', async () => {
        const x = role === 'a' ? a : await mk('b');
        const g = await call(x.c.request, x.t, grades);
        const final = g.components.find((p: { key: string }) => p.key === 'final');
        const weekly = g.components.find((p: { key: string }) => p.key === 'weekly');
        expect(final?.status).toBe('PUBLISHED');
        expect(Number(final?.score)).toBe(mine);
        expect(weekly?.status).toBe('PENDING');
        expect(weekly).not.toHaveProperty('score');
        expect(JSON.stringify(g)).not.toMatch(banned);
        return x;
      });
      await test.step(role === 'a' ? '06_A_UI' : '06_B_UI', async () => {
        const p = await secondaryPage(x.c);
        await p.goto('/me');
        await selectCourse(p, 'A');
        const score = mine === 8.25 ? /8[.,]25/ : /4[.,]5(?:0)?(?!\d)/;
        await expect(p.locator('main')).toContainText(score);
        await expect(p.locator('main')).not.toContainText(banned);
      });
    }
    await test.step('06_FOREIGN', async () => {
      const foreign = await mk('ngoai');
      const r = await foreign.c.request.get(v1 + grades, { headers: access(foreign.t), maxRedirects: 0 });
      expect([403,404]).toContain(r.status());
      expect(await r.text()).not.toMatch(/8[.,]25|4[.,]5(?:0)?(?!\d)|7[.,]77|6[.,]66/);
    });
  } finally {
    await Promise.all(made.map((c) => c.close()));
  }
});
