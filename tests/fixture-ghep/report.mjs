import { readFileSync } from 'node:fs';

const projects = ['chromium-1440', 'chromium-390', 'webkit-375'];
const statuses = new Map([
  ['passed', 'PASS'], ['failed', 'FAIL'], ['timedOut', 'TIMEOUT'],
  ['skipped', 'NOT_RUN'], ['interrupted', 'INTERRUPTED'],
]);
const results = new Map();
const checkpoints = new Map();
const metrics = new Map();
const case01 = new Set(['01_LOGIN', '01_SELECT_CLASS', '01_BASELINE_THRESHOLD', '01_BASELINE_CAPACITY', '01_OWN_ACK', '01_WRITER', '01_CONFLICT', '01_PERSISTED']);

function collect(suite) {
  for (const spec of suite.specs ?? []) {
    const match = /^0([1-6]) /.exec(spec.title);
    if (!match) throw new Error();
    for (const test of spec.tests) {
      const p = projects.indexOf(test.projectName);
      const id = p * 6 + Number(match[1]);
      if (p === -1 || results.has(id) || test.results.length > 1) throw new Error();
      const status = statuses.get(test.results[0]?.status ?? 'skipped');
      if (!status) throw new Error();
      results.set(id, status);
      if (match[1] === '1' && status !== 'PASS') {
        const steps = (test.results[0]?.steps ?? []).filter((s) => case01.has(s.title));
        checkpoints.set(id, steps.find((s) => s.error)?.title ?? 'NONE');
        const attachment = test.results[0]?.attachments?.find((a) => a.name === 'r1-01-summary');
        if (attachment) {
          const { http, writes } = JSON.parse(Buffer.from(attachment.body, 'base64').toString('utf8'));
          if (!Number.isInteger(writes) || writes < 0 || writes > 99 || !Array.isArray(http) || http.length > 16 ||
              http.some(({ kind, status }) => !['SETTINGS', 'JOIN'].includes(kind) || !Number.isInteger(status) || status < 100 || status > 599)) throw new Error();
          metrics.set(id, `writes=${writes} http=${http.map(({ kind, status }) => `${kind}:${status}`).join(',') || 'NONE'}`);
        }
      }
    }
  }
  for (const child of suite.suites ?? []) collect(child);
}

try {
  const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  for (const suite of report.suites) collect(suite);
  const runnerErrors = report.errors.length;
  let pass = 0;
  for (const [p, project] of projects.entries()) {
    for (let n = 1; n <= 6; n++) {
      const status = results.get(p * 6 + n) ?? 'NOT_RUN';
      if (status === 'PASS') pass++;
      console.log(`${project} 0${n} ${status}`);
      const checkpoint = checkpoints.get(p * 6 + n);
      if (checkpoint && status !== 'NOT_RUN') {
        console.log(`${project} 01 checkpoint=${checkpoint}`);
        const measure = metrics.get(p * 6 + n);
        if (measure) console.log(`${project} 01 ${measure}`);
      }
    }
  }
  console.log(`pass=${pass}/18 runner_errors=${runnerErrors}`);
  process.exitCode = pass === 18 && runnerErrors === 0 ? 0 : 1;
} catch {
  console.log('browser_report=invalid');
  process.exitCode = 1;
}
