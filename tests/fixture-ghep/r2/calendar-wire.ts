import { strict as assert } from 'node:assert';
import type { BrowserContext, Request } from '@playwright/test';

type Side = 'rollback' | 'target';
type Phase = 'empty' | 'load' | 'switch' | 'click' | 'assets' | 'back' | 'seal';

// A journal hit is a server request, not a browser cache event. Keep APIRequest
// controls in disjoint intervals so they cannot supply evidence for a page load.
export function observeWire(context: BrowserContext, origin: string, keys: string[], from: Side,
  take: (phase: Phase) => Promise<Record<Side, number[]>>) {
  const to = from === 'target' ? 'rollback' : 'target';
  const ids = new Map(keys.filter(k => k.startsWith('chunks/') && k.endsWith('.js')).sort().map((k, i) => [k, i + 2]));
  const ordinal = (k: string) => { const id = ids.get(k); assert(id); return id; };
  const pending = new Map<Request, number>();
  const seen = new Map<number, number>();
  const initial = new Set<number>(), network = new Set<number>(), reused = new Set<number>();
  const receipt = { cuts: 0, controls: 0, initial: 0, network: 0, tail: 0, shared: 0 };
  let bad = false;
  context.on('request', q => {
    const u = new URL(q.url());
    if (!/^\/_next\/static\/chunks\/.*\.js$/.test(u.pathname)) return;
    const id = ids.get(u.pathname.slice('/_next/static/'.length));
    if (u.origin !== origin || !id || q.method() !== 'GET' || q.redirectedFrom()) { bad = true; return; }
    pending.set(q, id);
  });
  context.on('response', r => {
    const id = pending.get(r.request());
    if (!id) return;
    if (r.status() !== 200 || r.fromServiceWorker()) bad = true;
    seen.set(id, (seen.get(id) ?? 0) + 1);
  });
  context.on('requestfailed', q => { if (pending.delete(q)) bad = true; });
  context.on('requestfinished', q => { pending.delete(q); });
  return {
    receipt,
    async cut(phase: Phase, controls: string[] = []) {
      assert(!bad && pending.size === 0);
      const hits = await take(phase);
      const side = phase === 'load' || phase === 'switch' ? from : to;
      assert(!bad && pending.size === 0 && hits[side === from ? to : from].length === 0);
      const live = hits[side];
      if (phase === 'load' || phase === 'click') {
        assert.equal(seen.size, 0);
        const expected = controls.map(ordinal);
        if (phase === 'click') expected.push(1); // the only intentional 404
        assert.deepEqual(live, expected);
        receipt.controls += live.length;
      } else {
        if (phase === 'empty' || phase === 'back') assert(!live.length && !seen.size);
        if (phase === 'switch' || phase === 'assets') assert(live.length > 0);
        for (const id of live) {
          const count = seen.get(id) ?? 0;
          assert(count > 0 && !reused.has(id));
          // Only a unique prior GET can witness reuse. A to-side script may
          // load in the old document, then appear again in the new one.
          if (phase === 'switch') { assert.equal(count, 1); initial.add(id); }
          if (phase === 'assets') network.add(id);
          seen.set(id, count - 1);
        }
        if (phase === 'seal') receipt.tail = live.length;
        if (phase === 'switch') receipt.initial = live.length;
        if (phase === 'assets') receipt.network = live.length;
      }
      seen.clear();
      receipt.cuts++;
    },
    fetched(key: string) { return network.has(ordinal(key)); },
    shared(key: string) {
      const id = ordinal(key);
      if (!initial.has(id) || network.has(id) || reused.has(id)) return false;
      reused.add(id);
      receipt.shared++;
      return true;
    },
  };
}
