import { readFileSync } from 'node:fs';

const projects = ['chromium-1440', 'chromium-390', 'webkit-375'];
const statuses = new Map([
  ['passed', 'PASS'], ['failed', 'FAIL'], ['timedOut', 'TIMEOUT'],
  ['skipped', 'NOT_RUN'], ['interrupted', 'INTERRUPTED'],
]);
const results = new Map();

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
    }
  }
  console.log(`pass=${pass}/18 runner_errors=${runnerErrors}`);
  process.exitCode = pass === 18 && runnerErrors === 0 ? 0 : 1;
} catch {
  console.log('browser_report=invalid');
  process.exitCode = 1;
}
