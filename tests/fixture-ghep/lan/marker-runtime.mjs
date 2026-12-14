import assert from 'node:assert/strict';
import { readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';

const cap = readFileSync('/proc/self/status', 'utf8');
for (const key of ['Inh', 'Prm', 'Eff', 'Bnd', 'Amb']) assert.match(cap, new RegExp(`^Cap${key}:\\s+0+$`, 'm'));
assert.match(cap, /^NoNewPrivs:\s+1$/m);
assert.equal(process.getuid(), Number(process.env.QC_RUNNER_UID));
assert.equal(process.getgid(), Number(process.env.QC_RUNNER_GID));
assert(process.getuid() > 0);
const scratch = statfsSync('/tmp');
assert(scratch.blocks > 0 && scratch.blocks * scratch.bsize <= 256 * 1024 * 1024);
assert(scratch.files > 0 && scratch.files <= 32768);
writeFileSync('/tmp/qc-permission', 'tmp', { flag: 'wx' });
assert.deepEqual(readFileSync('/etc/resolv.conf', 'utf8').split('\n')
  .map(line => line.split('#')[0].trim().split(/\s+/)).filter(([key]) => key === 'nameserver'), [['nameserver', '127.0.0.11']]);
if (process.env.QC_SIGNALS_PROBE === '1') {
  const mailbox = '/fixture/signals/probe';
  assert.equal(readFileSync(mailbox, 'utf8'), 'host-to-browser');
  writeFileSync(mailbox, 'browser-to-host');
}
const expected = process.env.QC_EXPECTED_FE_SHA;
assert.match(expected, /^[a-f0-9]{40}$/);
await new Promise((resolve, reject) => {
  const req = request('https://localhost/login', { rejectUnauthorized: false, timeout: 5000 }, (res) => {
    res.resume();
    if (res.statusCode !== 200 || res.headers['x-qc-fe-sha'] !== expected) reject(new Error('fixture upstream'));
    else res.once('end', resolve);
  });
  req.on('timeout', () => req.destroy(new Error('fixture timeout')));
  req.on('error', reject);
  req.end();
});
