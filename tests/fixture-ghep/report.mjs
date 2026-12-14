import { readFileSync } from 'node:fs';

const projects = ['chromium-1440', 'chromium-390', 'webkit-375'];
const statuses = new Map([
  ['passed', 'PASS'], ['failed', 'FAIL'], ['timedOut', 'TIMEOUT'],
  ['skipped', 'NOT_RUN'], ['interrupted', 'INTERRUPTED'],
]);
const results = new Map();
const checkpoints = new Map();
const metrics = new Map();
const allowedSteps = [
  '01_LOGIN 01_SELECT_CLASS 01_BASELINE_THRESHOLD 01_BASELINE_CAPACITY 01_OWN_ACK 01_WRITER 01_CONFLICT 01_PERSISTED',
  '02_LOGIN 02_SELECT_GRID 02_OFFLINE 02_ONLINE_DOCK 02_ONLINE_COUNT 02_ONLINE_HTTP 02_ONLINE_COMPLETE 02_ONLINE_MARKS 02_RELOAD',
  '03_LOGIN 03_POST 03_WORKER 03_AUTHOR 03_STUDENT 03_TA',
  '04_LOGIN 04_OPEN 04_PARTIAL 04_RELOAD 04_FIRST_SOURCE 04_RESUME 04_HISTORY 04_SOURCE_LINK',
  '05_LOGIN 05_OPEN 05_ROWS 05_CURSOR 05_SWITCH',
  '06_LOGIN 06_STUDENT_DRAFT 06_TA_UI 06_TA_DENIED 06_GV_MENU 06_PUBLISH 06_A_API 06_A_UI 06_B_API 06_B_UI 06_FOREIGN',
].map((steps) => new Set(steps.split(' ')));

const count = (n) => Number.isInteger(n) && n >= 0 && n <= 99;
const httpStatus = (n) => Number.isInteger(n) && n >= 100 && n <= 599;

function attendanceSummary(attachment) {
  const { puts, failed, status, body, complete, marks, online, offline, onLine, dock } =
    JSON.parse(Buffer.from(attachment.body, 'base64').toString('utf8'));
  if (![puts, failed].every(count) || ![online, offline].every((n) => n === null || count(n)) ||
      !Array.isArray(status) || status.length > 16 || !status.every(httpStatus) ||
      ![body, complete, marks].every((v) => typeof v === 'boolean') ||
      (onLine !== null && typeof onLine !== 'boolean') ||
      !['SAVED', 'WAIT_NETWORK', 'SAVING', 'OTHER', 'MISSING', 'NO_PAGE'].includes(dock)) throw new Error();
  return `online=${online ?? 'NONE'} offline=${offline ?? 'NONE'} navigator=${onLine ?? 'NONE'} dock=${dock} puts=${puts} failed=${failed} responses=${status.length} http=${status.join(',') || 'NONE'} body=${body} complete=${complete} marks=${marks}`;
}

function collect(suite) {
  for (const spec of suite.specs ?? []) {
    const match = /^0([1-6]) /.exec(spec.title);
    if (!match) throw new Error();
    for (const test of spec.tests) {
      const p = projects.indexOf(test.projectName);
      const id = p * 6 + Number(match[1]);
      if (p === -1 || results.has(id) || test.results.length > 1) throw new Error();
      const result = test.results[0];
      const status = statuses.get(result?.status ?? 'skipped');
      if (!status) throw new Error();
      results.set(id, status);
      if (match[1] === '2') {
        const attachment = result?.attachments?.find((a) => a.name === 'r1-02-summary');
        if (attachment) metrics.set(id, attendanceSummary(attachment));
      }
      if (status !== 'PASS') {
        const steps = (result?.steps ?? []).filter((s) => allowedSteps[Number(match[1]) - 1].has(s.title));
        const failed = steps.find((s) => s.error);
        checkpoints.set(id, failed ? `failed:${failed.title}` : steps.length ? `last:${steps.at(-1).title}` : 'NONE');
        const attachment = match[1] === '1' && result?.attachments?.find((a) => a.name === 'r1-01-summary');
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
      if (status !== 'NOT_RUN') {
        if (checkpoint) console.log(`${project} 0${n} checkpoint=${checkpoint}`);
        const measure = metrics.get(p * 6 + n);
        if (measure) console.log(`${project} 0${n} ${measure}`);
      }
    }
  }
  console.log(`pass=${pass}/18 runner_errors=${runnerErrors}`);
  process.exitCode = pass === 18 && runnerErrors === 0 ? 0 : 1;
} catch {
  console.log('browser_report=invalid');
  process.exitCode = 1;
}
