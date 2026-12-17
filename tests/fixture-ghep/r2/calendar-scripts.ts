import { createHash } from 'node:crypto';
import type { Page, Request, Response } from '@playwright/test';

const limit = 4 * 2 ** 20;
const maxRequests = 256;
const fields = ['x-qc-fe-sha', 'content-type', 'cache-control'] as const;
export const scriptPath = (url: string) => /^\/_next\/static\/chunks\/.*\.js$/.test(new URL(url).pathname);
const header = (headers: Record<string, unknown>, key: string) => Object.entries(headers).find(([k]) => k.toLowerCase() === key)?.[1];
const digest = (b: Buffer) => b.length > limit ? { code: 'limit' as const } : {
  code: 'ok' as const, length: b.length, sha: createHash('sha256').update(b).digest('hex'),
};
function readFailure(e: unknown) {
  const msg = e instanceof Error ? e.message : '';
  return { code: /evicted/i.test(msg) ? 'evicted' as const : /no (resource|data) found/i.test(msg) ? 'resource' as const : 'read' as const };
}
type Body = ReturnType<typeof digest> | ReturnType<typeof readFailure> | { code: 'unfinished' | 'failed' | 'wire' };
type Cache = 'http' | 'network' | 'prefetch' | 'worker' | 'unknown';
type Wire = { url: string; method: string; loader: string; type: string | undefined; start: number;
  redirect: boolean; status?: number; headers?: Record<string, unknown>; cache: Cache;
  extra: number[]; terminal?: 'finished' | 'failed';
  body: Promise<Body>; finish: (body: Body | Promise<Body>) => void };

export async function observeScripts(page: Page, chromium: boolean, origin: string) {
  const requests = new Map<Request, { ordinal: number; main: boolean; during: boolean; document: number; failure?: 'cancel' | 'other';
    response?: Response; body?: Promise<Body>; finished?: boolean }>();
  let notify: (() => void) | undefined;
  const wire = new Map<string, Wire>();
  const documents = new Map<string, { url: string; loader: string; start: number; status?: number; sha?: unknown; redirect: boolean }>();
  let phase: 'prior' | 'active' | 'frozen' | 'off' = 'prior';
  let overflow = false, documentOrdinal = 0, late = 0;
  if (chromium) {
    const cdp = await page.context().newCDPSession(page);
    const frame = (await cdp.send('Page.getFrameTree')).frameTree.frame.id;
    cdp.on('Network.requestWillBeSent', e => {
      if (phase === 'off' || e.frameId !== frame) return;
      if (e.type === 'Document') documents.set(e.requestId, { url: e.request.url, loader: e.loaderId,
        start: e.wallTime * 1000, redirect: !!e.redirectResponse || documents.has(e.requestId) });
      const previous = wire.get(e.requestId);
      if (previous) { previous.redirect = true; return; }
      if (!scriptPath(e.request.url)) return;
      if (phase === 'frozen') late++;
      if (wire.size >= maxRequests) { overflow = true; return; }
      let finish!: Wire['finish'];
      const body = new Promise<Body>(resolve => { finish = resolve; });
      wire.set(e.requestId, { url: e.request.url, method: e.request.method, loader: e.loaderId, type: e.type,
        start: e.wallTime * 1000, redirect: !!e.redirectResponse, cache: 'unknown', extra: [], body, finish });
    });
    cdp.on('Network.requestServedFromCache', e => { const row = wire.get(e.requestId); if (row) row.cache = 'http'; });
    cdp.on('Network.responseReceivedExtraInfo', e => { wire.get(e.requestId)?.extra.push(e.statusCode); });
    cdp.on('Network.responseReceived', e => {
      const document = documents.get(e.requestId);
      if (document) {
        document.status = e.response.status;
        document.sha = header(e.response.headers, fields[0]);
        document.redirect ||= document.loader !== e.loaderId || document.url !== e.response.url || (e.frameId !== undefined && e.frameId !== frame);
      }
      const row = wire.get(e.requestId);
      if (!row) return;
      if (e.loaderId !== row.loader || e.response.url !== row.url || (e.frameId !== undefined && e.frameId !== frame)) row.redirect = true;
      row.status = e.response.status;
      row.headers = e.response.headers;
      row.cache = e.response.fromServiceWorker ? 'worker' : e.response.fromPrefetchCache ? 'prefetch' :
        e.response.fromDiskCache || row.cache === 'http' ? 'http' : 'network';
    });
    cdp.on('Network.loadingFailed', e => {
      const row = wire.get(e.requestId);
      if (!row) return;
      row.terminal = 'failed';
      row.finish({ code: 'failed' });
      notify?.();
    });
    cdp.on('Network.loadingFinished', e => {
      const row = wire.get(e.requestId);
      if (!row) return;
      row.terminal = 'finished';
      notify?.();
      if (phase === 'off' || row.redirect || row.status === undefined) return row.finish({ code: 'unfinished' });
      row.finish(cdp.send('Network.getResponseBody', { requestId: e.requestId }).then(
        ({ body, base64Encoded }) => digest(Buffer.from(body, base64Encoded ? 'base64' : 'utf8')), readFailure));
    });
    await cdp.send('Network.enable', { enableDurableMessages: true, maxTotalBufferSize: 64 * 2 ** 20, maxResourceBufferSize: limit });
  }
  page.on('request', q => {
    if (phase === 'off') return;
    if (q.isNavigationRequest() && q.resourceType() === 'document' && q.frame() === page.mainFrame()) documentOrdinal++;
    if (!scriptPath(q.url())) return;
    if (phase === 'frozen') late++;
    if (requests.size >= maxRequests) { overflow = true; return; }
    requests.set(q, { ordinal: requests.size + 1, during: phase !== 'prior', document: documentOrdinal,
      main: !q.serviceWorker() && q.frame() === page.mainFrame() });
  });
  page.on('requestfailed', q => {
    const row = requests.get(q);
    if (row) row.failure = /abort|cancel/i.test(q.failure()?.errorText ?? '') ? 'cancel' : 'other';
    notify?.();
  });
  page.on('requestfinished', q => {
    const row = requests.get(q);
    if (row) row.finished = true;
    notify?.();
  });
  page.on('response', r => {
    const row = requests.get(r.request());
    if (!row) return;
    row.response = r;
    if (phase !== 'off' && !chromium) row.body = r.body().then(digest, readFailure);
  });
  return {
    start() { phase = 'active'; },
    stop() { phase = 'off'; return late; },
    async collect(selected: Response[], clickAt: number, from: Response, to: Response | undefined) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<Body>(resolve => { timer = setTimeout(() => resolve({ code: 'unfinished' }), 3000); });
      // Freeze both observers in one turn. Wait only for already dispatched objects;
      // anything arriving while the sample is checked is a late request, not an omission.
      phase = 'frozen';
      const entries = [...requests];
      const network = [...wire.values()];
      const doc = documentOrdinal;
      // A response header is not a terminal event. Track each PW object and
      // each durable CDP requestId independently, including duplicate URLs.
      const complete = () => entries.every(([, r]) => (r.finished && r.response) || r.failure) && network.every(r => r.terminal);
      if (!complete()) {
        await Promise.race([new Promise<void>(resolve => {
          notify = () => { if (complete()) resolve(); };
        }), deadline]);
        notify = undefined;
      }
      const documentAt = to?.request().timing().startTime;
      const loader = (r: Response, before: boolean) => {
        const found = [...documents.values()].filter(d => !d.redirect && d.url === r.url() &&
          (d.start < clickAt) === before && d.status === r.status() && d.sha === r.headers()[fields[0]]);
        return found.length === 1 ? found[0].loader : undefined;
      };
      const old = chromium ? loader(from, true) : undefined;
      const next = chromium && to ? loader(to, false) : undefined;
      const main = entries.filter(([, row]) => row.main);
      // Compare complete sequences, not just the same-path matches after a navigation. CDP ids never cross sessions.
      const paired = !chromium || network.length === main.length && main.every(([q], i) =>
        q.url() === network[i].url && q.method() === network[i].method);
      const picked = new Set(selected);
      const candidates = entries.filter(([, row]) => row.during || (row.response && picked.has(row.response)));
      const stalled = main.flatMap(([q, row], i) => {
        const w = paired ? network[i] : undefined;
        if (((row.finished && row.response) || row.failure) && (!chromium || w?.terminal)) return [];
        return [{ request: q, ordinal: row.ordinal, wireOrdinal: w ? i + 1 : 0,
          loader: !w ? 'unknown' : w.loader === old ? 'old' : w.loader === next ? 'new' : 'unknown',
          pw: row.failure ?? (row.finished ? 'finished' : row.response ? 'headers' : 'pending'),
          cdp: w?.terminal ?? (w ? w.status ? 'headers' : 'pending' : 'unknown'),
          beforeDocument: documentAt !== undefined && (w?.start ?? q.timing().startTime) < documentAt }];
      });
      const pending = Math.max(entries.filter(([, r]) => !(r.finished && r.response) && !r.failure).length,
        network.filter(r => !r.terminal).length);
      const failures = candidates.filter(([, row]) => !row.response && row.failure);
      // Preserve the old response-window samples, including requests started before the boundary;
      // also check each separately requested copy rather than deduplicating by path across documents.
      const responses = [...new Set([...candidates.flatMap(([, row]) => row.response ? [row.response] : []), ...selected])];
      const timing = chromium ? [] : await page.evaluate(() => performance.getEntriesByType('resource').map(e => {
        const r = e as PerformanceResourceTiming & { deliveryType?: string };
        return { url: r.name, at: performance.timeOrigin + r.startTime, bytes: r.transferSize, status: r.responseStatus,
          decoded: r.decodedBodySize, delivery: r.deliveryType, script: r.initiatorType === 'script' || r.initiatorType === 'link' };
      }));
      const rows = await Promise.all(responses.map(async r => {
        const q = r.request();
        const row = requests.get(q);
        const match = paired && chromium ? network[main.findIndex(([p]) => p === q)] : undefined;
        const start = q.timing().startTime;
        const sameResource = timing.filter(t => t.url === q.url() && t.script && (t.at >= clickAt) === (start >= clickAt));
        const inDocument = row?.document === doc;
        const webkitResource = inDocument && sameResource.length === 1 && candidates.filter(([p, row]) =>
          row.document === doc && p.url() === q.url() && (p.timing().startTime >= clickAt) === (start >= clickAt)).length === 1 ?
          sameResource[0] : undefined;
        const newDocument = to && (chromium ? !!next && match?.loader === next :
          documentAt !== undefined && start >= documentAt && inDocument && !!webkitResource);
        const lane = (start < clickAt ? 'before' : newDocument ? 'document' : 'spa') as 'before' | 'document' | 'spa';
        const unavailable = !row?.main || !paired || new URL(r.url()).origin !== origin || q.method() !== 'GET';
        const redirect = !!q.redirectedFrom() || !!q.redirectedTo() || !!match?.redirect;
        const correct = !chromium || match && old && (!to || next && next !== old) &&
          (match.loader === old || to && match.loader === next) && match.status === r.status() &&
          match.url === r.url() && match.type?.toLowerCase() === q.resourceType() &&
          (match.start >= clickAt) === (start >= clickAt) &&
          fields.every(k => header(match.headers ?? {}, k) === r.headers()[k]);
        const finished = await Promise.race([r.finished().then(e => e === null, () => false), deadline.then(() => false)]);
        const body: Body = unavailable || !correct || redirect ? { code: 'wire' } : !finished ? { code: 'unfinished' } :
          await Promise.race<Body>([(chromium ? match?.body : row?.body) ?? { code: 'unfinished' }, deadline]);
        const cache: Cache = match?.cache ?? (r.fromServiceWorker() ? 'worker' :
          webkitResource?.bytes ? 'network' : webkitResource?.decoded ? 'http' : 'unknown');
        // Only candidate evidence. WebKit may omit deliveryType, decoded size and status.
        // The FE journals must independently exclude network access, including 304.
        // hasExtraInfo also occurs on memory hits. Reject any actual network extra event.
        const cacheCandidate = chromium ? cache === 'http' && match?.extra.length === 0 :
          !!webkitResource && !r.fromServiceWorker() && !webkitResource.bytes &&
          (!webkitResource.status || webkitResource.status === 200);
        const priors = main.filter(([p, e]) => !e.during && e.response && e.document === (to ? doc - 1 : doc) &&
          !e.failure && p.url() === q.url() && p.method() === 'GET' && p.timing().responseEnd > 0 &&
          p.timing().startTime + p.timing().responseEnd < clickAt &&
          !p.redirectedFrom() && !p.redirectedTo() && !e.response.fromServiceWorker());
        const prior = cacheCandidate && priors.length === 1 ? priors[0][1].response : undefined;
        const oldWire = prior && chromium ? network[main.findIndex(([p]) => p === prior.request())] : undefined;
        const priorBody = prior && (chromium ? oldWire?.loader === old && oldWire?.status === 200 ? oldWire.body : undefined :
          priors[0][1].body);
        const proof = prior && priorBody && await Promise.race([priorBody, deadline]);
        const priorHeaders = prior && prior.status() === 200 && prior.headers()[fields[0]] === from.headers()[fields[0]] &&
          /javascript/i.test(prior.headers()['content-type'] ?? '') &&
          /(?:^|,\s*)immutable(?:,|$)/i.test(prior.headers()['cache-control'] ?? '');
        const provenance = !cacheCandidate ? 'validation_unknown' : priors.length !== 1 ? 'prior_count' :
          !priorHeaders ? 'prior_headers' : proof?.code !== 'ok' ? 'prior_body' : 'ok';
        return { response: r, body, ordinal: row?.ordinal ?? 0, lane, redirect, cache, selected: picked.has(r), provenance,
          prior: provenance === 'ok' && proof && proof.code === 'ok' ? proof : undefined };
      })).finally(() => clearTimeout(timer));
      const cancel = failures.filter(([, row]) => row.failure === 'cancel');
      return { rows, overflow, paired, pending, stalled, failed: failures.length, cancelled: cancel.length,
        cancel_before_document: to ? cancel.filter(([, row]) => row.document < doc).length : 0,
        cancel_with_same_url: cancel.filter(([q]) => rows.some(r => r.response.url() === q.url() && r.body.code === 'ok')).length };
    },
  };
}
