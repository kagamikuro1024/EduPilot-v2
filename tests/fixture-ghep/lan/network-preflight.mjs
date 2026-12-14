import { readFileSync } from 'node:fs';

const url = 'https://localhost/__qc/preflight';
const route = (path, predicate) => {
  try { return readFileSync(path, 'utf8').trim().split('\n').some(line => predicate(line.trim().split(/\s+/))); }
  catch { return 'UNKNOWN'; }
};

async function sample(page, stage) {
  const data = await page.evaluate(async () => {
    const marker = new URL(location.pathname, location.origin);
    marker.searchParams.set('qc', crypto.randomUUID());
    const value = await fetch(marker, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000) })
      .then(r => r.headers.get('x-qc-network-probe') === 'v1' ? r.status : 'WRONG_MARKER', () => 'REJECTED');
    return { value, ...window.qcNetwork, navigator: navigator.onLine, ms: Math.round(performance.now()) };
  });
  return { stage, ...data };
}

async function probe(engine, width, height) {
  const name = engine.name();
  let browser;
  try { browser = await engine.launch(); }
  catch {
    console.error(`marker_launch=${name}_failed`);
    throw new Error('marker launch');
  }
  console.error(`marker_launch=${name}_ok`);
  try {
    const context = await browser.newContext({
      viewport: { width, height }, hasTouch: true, ignoreHTTPSErrors: true,
      locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const first = await page.goto(url, { waitUntil: 'load', timeout: 8000 });
    if (first?.status() !== 200 || first.headers()['x-qc-network-probe'] !== 'v1' || page.url() !== url) throw new Error();
    await page.evaluate(() => {
      const counts = { online: 0, offline: 0 };
      window.addEventListener('online', e => { if (e.isTrusted) counts.online++; }, { passive: true });
      window.addEventListener('offline', e => { if (e.isTrusted) counts.offline++; }, { passive: true });
      window.qcNetwork = counts;
    });
    const readings = [await sample(page, 'BASE')];
    for (const n of [1, 2]) {
      await context.setOffline(true);
      const off = await sample(page, `OFF${n}`);
      readings.push(off);
      await context.setOffline(false);
      // Observe the real event for the same 12 s as the dock oracle in r1d.
      await page.waitForFunction(previous => navigator.onLine && window.qcNetwork.online > previous,
        off.online, { timeout: 12_000 }).catch(error => {
        if (error.name !== 'TimeoutError') throw error;
      });
      readings.push(await sample(page, `ON${n}`));
    }
    for (const { stage, value, online, offline, navigator, ms } of readings) {
      console.log(`${engine.name()}-${width} ${stage} navigator=${navigator} online=${online} offline=${offline} fetch=${value} ms=${ms}`);
    }
  } finally {
    await browser.close();
  }
}

try {
  if (process.platform !== 'linux') throw new Error();
  const { chromium, webkit } = await import('@playwright/test').catch(error => {
    console.error(error.code === 'ERR_MODULE_NOT_FOUND' ? 'marker_import=missing' : 'marker_import=failed');
    throw error;
  });
  console.error('marker_import=ok');
  const v4 = route('/proc/net/route', ([dev, dst, , flags, , , , mask]) =>
    dev !== 'lo' && dst === '00000000' && mask === '00000000' && (parseInt(flags, 16) & 1) === 1);
  const v6 = route('/proc/net/ipv6_route', ([dst, prefix, , , , , , , flags, dev]) =>
    dev !== 'lo' && dst === '0'.repeat(32) && prefix === '00' && (parseInt(flags, 16) & 0x201) === 1);
  console.log(`default_v4=${v4} default_v6=${v6}`);
  await probe(chromium, 390, 844);
  await probe(webkit, 375, 812);
} catch {
  console.log('network_preflight=INFRA');
  process.exitCode = 1;
}
