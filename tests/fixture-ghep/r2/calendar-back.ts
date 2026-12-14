type GridFetch = { at: number; owners?: string[] | null };
declare global {
  interface Window { qcRl5GridFetches: GridFetch[] }
}

// Issue the lock snapshot at the native fetch boundary. A Playwright request event
// can arrive after the first GET has already mounted the writer on a fast loopback.
export function observeBackGrid({ key, path }: { key: string; path: string }) {
  const reads: GridFetch[] = window.qcRl5GridFetches = [];
  const native = window.fetch;
  window.fetch = function (this: Window, input, init) {
    const request = input instanceof Request ? input : undefined;
    const url = URL.parse(request?.url ?? String(input), location.href);
    if ((init?.method ?? request?.method ?? 'GET').toUpperCase() === 'GET' && url?.origin === location.origin && url.pathname === path) {
      const read: GridFetch = { at: performance.timeOrigin + performance.now() };
      reads.push(read);
      try {
        void navigator.locks.query().then(({ held }) => {
          const relevant = held?.filter(lock => lock.name === key);
          read.owners = relevant && relevant.every(lock => lock.mode === 'exclusive' && !!lock.clientId) ? relevant.map(lock => lock.clientId!) : null;
        }, () => { read.owners = null; });
      } catch { read.owners = null; }
    }
    // No await, added header, cache change, interception or replacement response.
    return Reflect.apply(native, this, arguments);
  };
}

export function backGridTiming({ url, since }: { url: string; since: number }) {
  const originTime = performance.timeOrigin;
  // PW clocks can differ from DOM timestamps, especially in WebKit. Order only
  // timings recorded in the returning document; PW independently verifies the wire responses.
  return (performance.getEntriesByName(url, 'resource') as PerformanceResourceTiming[])
    .filter(r => r.initiatorType === 'fetch' && originTime + r.startTime >= since)
    .map(r => ({ start: originTime + r.startTime, end: originTime + r.responseEnd }));
}

export function classifyBackReads(reads: GridFetch[], requests: { start: number; end: number }[], readyAt: number | undefined) {
  if (reads.length !== requests.length || reads.length < 1 || reads.length > 2 || readyAt === undefined) {
    throw new Error('RL5_BACK_GET_COUNT_OR_READY');
  }
  for (const [i, read] of reads.entries()) {
    const wire = requests[i];
    if (wire.start < read.at || wire.end < wire.start || wire.end > readyAt) {
      throw new Error('RL5_BACK_GET_TIMING');
    }
    if (!read.owners || read.owners.length !== Number(i === reads.length - 1)) {
      throw new Error('RL5_BACK_GET_OWNER');
    }
  }
  if (reads.length === 2 && requests[0].end > requests[1].start) throw new Error('RL5_BACK_GET_ORDER');
  return { index: reads.length - 1, owner: reads.at(-1)!.owners![0], cold: reads.length - 1 };
}
