import { readFileSync } from 'node:fs';

const cell = process.argv[3];
try {
  if (!/^(chromium-1440|chromium-390|webkit-375)-(rollback|target)-RL[1-5]$/.test(cell)) throw new Error();
  const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const results = [];
  const collect = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        if (!cell.startsWith(`${test.projectName}-`) || !spec.title.startsWith(`${cell.slice(-3)} `)) throw new Error();
        results.push(...test.results);
      }
    }
    for (const child of suite.suites ?? []) collect(child);
  };
  report.suites.forEach(collect);
  const ok = results.length === 1 && results[0].status === 'passed' && report.errors.length === 0;
  const lines = [`${cell} ${ok ? 'PASS' : 'FAIL'}`];
  const attachments = results.flatMap((r) => r.attachments ?? []);
  for (const a of attachments.filter((a) => a.name === 'r2-static')) {
    const rows = JSON.parse(Buffer.from(a.body, 'base64').toString('utf8'));
    if (!Array.isArray(rows) || rows.length > 28) throw new Error();
    for (const row of rows) {
      if (!/^\/_next\/static\/chunks\/[A-Za-z0-9_.~/-]+\.js$/.test(row.path) || row.path.includes('..') ||
          !Number.isInteger(row.status) || row.status < 100 || row.status > 599 || !['rollback', 'target'].includes(row.side)) throw new Error();
      lines.push(`${cell} ${row.side} ${row.status} ${row.path}`);
    }
  }
  for (const a of attachments.filter((a) => a.name === 'r2-calendar')) {
    if (!cell.endsWith('-RL5')) throw new Error();
    const rows = JSON.parse(Buffer.from(a.body, 'base64').toString('utf8'));
    if (!Array.isArray(rows) || rows.length > 28) throw new Error();
    for (const { kind, status } of rows) {
      if (!['prefetch', 'navigation'].includes(kind) || !Number.isInteger(status) || status < 100 || status > 599) throw new Error();
      lines.push(`${cell} calendar_rsc=${kind} status=${status}`);
    }
  }
  console.log(lines.join('\n'));
  process.exitCode = ok ? 0 : 1;
} catch {
  console.log(`${cell} INVALID_REPORT`);
  process.exitCode = 1;
}
