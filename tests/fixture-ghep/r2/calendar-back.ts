type GridFetch = { url: string; method: string; at: number; owners?: string[] | null;
  headersAt?: number; status?: number; failed?: boolean };
type GridTiming = { url: string; start: number; response: number; end: number; status?: number };
type GridWire = { url: string; method: string; status: number };
declare global {
  interface Window { qcRl5GridFetches: GridFetch[]; qcRl5GridDocument: string }
}

// Observe the original promise and take the lease snapshot at native dispatch.
export function observeBackGrid({ key, path, urls }: { key: string; path: string; urls?: string[] }) {
  const reads: GridFetch[] = window.qcRl5GridFetches = [];
  window.qcRl5GridDocument = crypto.randomUUID();
  const native = window.fetch;
  window.fetch = function (this: Window, input, init) {
    const request = input instanceof Request ? input : undefined;
    const url = URL.parse(request?.url ?? String(input), location.href);
    if (!url || !(urls ? urls.includes(url.href) : url.href === location.origin + path)) return Reflect.apply(native, this, arguments);
    const read: GridFetch = { url: url.href, method: (init?.method ?? request?.method ?? 'GET').toUpperCase(),
      at: performance.timeOrigin + performance.now() };
    reads.push(read);
    try {
      void navigator.locks.query().then(({ held }) => {
        const relevant = held?.filter(lock => lock.name === key);
        read.owners = relevant && relevant.every(lock => lock.mode === 'exclusive' && !!lock.clientId) ? relevant.map(lock => lock.clientId!) : null;
      }, () => { read.owners = null; });
    } catch { read.owners = null; }
    const original = Reflect.apply(native, this, arguments);
    void original.then((r: Response) => {
      read.headersAt = performance.timeOrigin + performance.now();
      read.status = r.status;
      if (r.redirected || r.url !== url.href) read.failed = true;
    }, () => { read.failed = true; });
    return original;
  };
}

export function backGridTiming({ urls, since, until }: { urls: string[]; since: number; until: number }) {
  const origin = performance.timeOrigin;
  return (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter(r => {
      const start = origin + r.startTime;
      return urls.includes(r.name) && r.initiatorType === 'fetch' && since <= start && start <= until;
    })
    .map(r => ({ url: r.name, start: origin + r.startTime, response: origin + r.responseStart, end: origin + r.responseEnd,
      status: r.responseStatus || undefined }));
}

export function matchBackGrid(reads: GridFetch[], timing: GridTiming[], wire: GridWire[]) {
  if (reads.length < 1 || reads.length > 8 || reads.length !== wire.length || reads.length !== timing.length) {
    throw new Error('RL5_BACK_FETCH_COUNT');
  }
  // PW rows are ordered by request dispatch, not response completion. Don't compare
  // PW wall-clock timestamps to the independent DOM clock (notably on WebKit).
  const candidates = reads.map((r, i) => {
    const w = wire[i];
    if (r.failed || !r.owners || r.headersAt === undefined || r.url !== w.url ||
        r.method !== w.method || r.status !== w.status) throw new Error('RL5_BACK_FETCH_WIRE');
    return timing.filter(t => t.url === r.url && (t.status === undefined || t.status === r.status) &&
      r.at <= t.start && t.start <= t.response && t.response <= r.headersAt! && t.response <= t.end);
  });
  // Tiny bounded join: overlapping requests may leave several candidates for one
  // fetch, but the whole observation must admit exactly one bijection.
  const used = new Set<GridTiming>();
  let match: GridTiming[] | undefined;
  function assign(i: number) {
    if (i === candidates.length) {
      if (match) throw new Error('RL5_BACK_FETCH_AMBIGUOUS');
      match = [...used];
      return;
    }
    for (const item of candidates[i]) if (!used.has(item)) {
      used.add(item);
      assign(i + 1);
      used.delete(item);
    }
  }
  assign(0);
  if (!match) throw new Error('RL5_BACK_FETCH_TIMING');
  return match;
}

export function classifyBackReads(reads: GridFetch[], requests: { start: number; end: number }[], readyAt: number | undefined) {
  if (reads.length !== requests.length || reads.length < 1 || reads.length > 2 || readyAt === undefined) {
    throw new Error('RL5_BACK_GET_COUNT_OR_READY');
  }
  for (const [i, read] of reads.entries()) {
    const wire = requests[i];
    if (wire.start < read.at || wire.end < wire.start || wire.end > readyAt) throw new Error('RL5_BACK_GET_TIMING');
    if (!read.owners || read.owners.length !== Number(i === reads.length - 1)) throw new Error('RL5_BACK_GET_OWNER');
  }
  if (reads.length === 2 && requests[0].end > requests[1].start) throw new Error('RL5_BACK_GET_ORDER');
  return { owner: reads.at(-1)!.owners![0], cold: reads.length - 1 };
}
