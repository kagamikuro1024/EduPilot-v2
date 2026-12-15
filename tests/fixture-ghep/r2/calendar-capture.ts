import type { Page, Response as BrowserResponse } from '@playwright/test';
import { flightBuild } from './calendar-flight';

type Click = { token: string; origin: number; at: number; href: string };
type Signature = (string | number | boolean | null)[];
type Capture = { click: Click; at: number; request: Signature; response: Signature | null;
  status: 'ok' | 'body_read' | 'body_limit' | 'body_failed' | 'duplicate'; chunks: string[] };
const limit = 2 ** 21;
const block = 2 ** 14;
const requestKeys = ['rsc', 'next-router-state-tree', 'next-router-prefetch', 'next-router-segment-prefetch'];
const responseKeys = ['content-type', 'x-qc-fe-sha', 'x-nextjs-deployment-id'];
const equal = (a: Signature, b: Signature) => a.length === b.length && a.every((v, i) => v === b[i]);

export async function observeCalendarFlight(page: Page) {
  let capture: Capture | undefined;
  let duplicate = false;
  let signal!: () => void;
  const arrived = new Promise<void>(resolve => { signal = resolve; });
  await page.exposeBinding('qcRl5Flight', ({ frame }, value: Capture) => {
    if (frame !== page.mainFrame()) return;
    if (capture || value.status === 'duplicate') duplicate = true;
    if (!capture) capture = value;
    signal();
  });
  await page.addInitScript(({ limit, block, requestKeys, responseKeys }) => {
    const w: Window & { qcRl5?: { token: string; origin: number }; qcRl5Flight?: (x: Capture) => Promise<void> } = window;
    const fetch = w.fetch;
    let observed = false;
    w.fetch = function (this: Window, input, init) {
      const pending: Promise<Response> = Reflect.apply(fetch, this, arguments);
      try {
        const req = input instanceof Request ? input : undefined;
        const method = (init?.method ?? req?.method ?? 'GET').toUpperCase();
        const url = new URL(req?.url ?? String(input), location.href);
        if (method !== 'GET' || url.origin !== location.origin || url.pathname !== '/calendar') return pending;
        const headers = new Headers(init?.headers ?? req?.headers);
        const request = [url.href, method, ...requestKeys.map(key => headers.get(key))];
        if (request[2] !== '1' || !request[3] || request[4] !== null || request[5] !== null) return pending;
        const click: Click | null = JSON.parse(sessionStorage.getItem('qc-rl5-click') ?? 'null');
        if (!click || click.token !== w.qcRl5?.token || click.origin !== w.qcRl5.origin || click.href !== location.href) return pending;
        const at = performance.timeOrigin + performance.now();
        const send = (status: Capture['status'], response: Signature | null, chunks: string[] = []) =>
          w.qcRl5Flight?.({ status, click: { token: click.token, origin: click.origin, at: click.at, href: click.href }, at, request, response, chunks }).catch(() => {});
        if (observed) { void send('duplicate', null); return pending; }
        observed = true;
        // Attach the observer before Next can use the promise. Do not return a
        // chained promise, hold the original stream, or issue another request.
        void pending.then(async response => {
          const meta = [response.url, response.status, response.redirected, ...responseKeys.map(key => response.headers.get(key))];
          try {
            const reader = response.clone().body?.getReader();
            if (!reader) return send('body_read', meta);
            let data = new Uint8Array(0);
            let length = 0;
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              const end = length + value.byteLength;
              if (end > limit) {
                void reader.cancel().catch(() => {}); // Only the clone branch.
                return send('body_limit', meta);
              }
              if (end > data.length) {
                const grown = new Uint8Array(Math.min(limit, Math.max(end, block, 2 * data.length)));
                grown.set(data);
                data = grown;
              }
              data.set(value, length);
              length = end;
            }
            const chunks: string[] = [];
            for (let i = 0; i < length; i += block) chunks.push(btoa(String.fromCharCode(...data.subarray(i, Math.min(i + block, length)))));
            return send('ok', meta, chunks);
          } catch { return send('body_read', meta); }
        }, () => send('body_failed', null)).catch(() => {});
      } catch { /* Losing observer evidence never changes native fetch. */ }
      return pending;
    };
  }, { limit, block, requestKeys, responseKeys });

  return async (r: BrowserResponse, click: Click): Promise<{ code: string; id?: string }> => {
    const req = r.request();
    if (r.frame() !== page.mainFrame() || req.redirectedFrom() || req.redirectedTo()) return { code: 'wire_unmatched' };
    try { if (await r.finished()) return { code: 'wire_unfinished' }; }
    catch { return { code: 'wire_unfinished' }; }
    if (!capture) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try { await Promise.race([arrived, new Promise<void>(resolve => { timer = setTimeout(resolve, 2000); })]); }
      finally { clearTimeout(timer); }
    }
    const row = capture;
    if (duplicate) return { code: 'duplicate' };
    if (!row) return { code: 'capture_lost' };
    const request = [req.url(), req.method(), ...requestKeys.map(key => req.headers()[key] ?? null)];
    if (!equal(row.request, request) || !Number.isFinite(row.at) || row.at < click.at ||
        !equal([row.click.token, row.click.origin, row.click.at, row.click.href], [click.token, click.origin, click.at, click.href])) return { code: 'capture_unmatched' };
    if (row.status === 'body_failed') return { code: 'body_failed' };
    const response = [r.url(), r.status(), false, ...responseKeys.map(key => r.headers()[key] ?? null)];
    if (!row.response || !equal(row.response, response)) return { code: 'wire_unmatched' };
    if (row.status !== 'ok') return { code: row.status };
    if (row.chunks.length > limit / block || row.chunks.some(chunk => chunk.length > Math.ceil(block / 3) * 4)) return { code: 'body_limit' };
    const data = Buffer.concat(row.chunks.map(chunk => Buffer.from(chunk, 'base64')));
    if (data.length > limit) return { code: 'body_limit' };
    try {
      const id = flightBuild(data, r.headers()['x-nextjs-deployment-id']);
      return id === undefined ? { code: 'id_absent' } : { code: 'ok', id };
    } catch (error) {
      const kind = error instanceof Error ? /^RL5_FLIGHT_(SIZE|HINT|ROW|LENGTH|FRAME|INCOMPLETE|ROOT|TREE|ID_CONFLICT)$/.exec(error.message)?.[1] : null;
      return { code: kind === 'ID_CONFLICT' ? 'id_conflict' : `parse_${kind?.toLowerCase() ?? 'json'}` };
    }
  };
}
