import { accessSync, constants, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';

let failed = false;
function reject(code) {
  console.error(`marker_runtime=${code}`);
  failed = true;
}
function read(code, get) {
  try { return get(); }
  catch { reject(code); }
}
const cap = read('proc', () => readFileSync('/proc/self/status', 'utf8'));
if (cap !== undefined) {
  if (!['Inh', 'Prm', 'Eff', 'Bnd', 'Amb'].every(key => new RegExp(`^Cap${key}:\\s+0+$`, 'm').test(cap))) reject('caps');
  if (!/^NoNewPrivs:\s+1$/m.test(cap)) reject('nnp');
}
if (!(process.getuid() > 0 && process.getuid() === Number(process.env.QC_RUNNER_UID))) reject('uid');
if (process.getgid() !== Number(process.env.QC_RUNNER_GID)) reject('gid');
if (process.cwd() !== '/app/frontend') reject('cwd');
read('fixture_read', () => accessSync(new URL('./network-preflight.mjs', import.meta.url), constants.R_OK));
const scratch = read('tmp_stat', () => statfsSync('/tmp'));
if (scratch !== undefined) {
  if (!(scratch.blocks > 0 && scratch.blocks * scratch.bsize <= 256 * 1024 * 1024)) reject('tmp_bytes');
  if (!(scratch.files > 0 && scratch.files <= 32768)) reject('tmp_inodes');
}
const resolvers = read('resolver_read', () => readFileSync('/etc/resolv.conf', 'utf8').split('\n')
  .map(line => line.split('#')[0].trim().split(/\s+/)).filter(([key]) => key === 'nameserver'));
if (resolvers !== undefined && (resolvers.length !== 1 || resolvers[0].join(' ') !== 'nameserver 127.0.0.11')) reject('resolver');
const { QC_EXPECTED_FE_SHA: expected, FE_SHA: rollback, FE_TARGET_SHA: target } = process.env;
if (![rollback, target].every(sha => /^[a-f0-9]{40}$/.test(sha)) || rollback === target ||
    (expected !== target && expected !== rollback)) reject('expected_sha');
const opposite = expected === target ? rollback : target;

function responseSHA(rawHeaders, expected, opposite) {
  const values = [];
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if (rawHeaders[i].toLowerCase() === 'x-qc-fe-sha') values.push(rawHeaders[i + 1]);
  }
  if (!values.length) return 'http_sha_missing';
  if (values.length !== 1) return 'http_sha_multiple';
  const [sha] = values;
  if (!/^[a-f0-9]{40}$/.test(sha)) return 'http_sha_malformed';
  if (sha === expected) return 'OK';
  return sha === opposite ? 'http_sha_opposite' : 'http_sha_other';
}

if (!failed) read('tmp_write', () => writeFileSync('/tmp/qc-permission', 'tmp', { flag: 'wx' }));
if (!failed && process.env.QC_SIGNALS_PROBE === '1') {
  const mailbox = '/fixture/signals/probe';
  const value = read('signals_read', () => readFileSync(mailbox, 'utf8'));
  if (value !== undefined && value !== 'host-to-browser') reject('signals_value');
  if (!failed) read('signals_write', () => writeFileSync(mailbox, 'browser-to-host'));
}
if (!failed) {
  const result = await new Promise(resolve => {
    const req = request('https://localhost/login', { rejectUnauthorized: false, timeout: 5000 }, (res) => {
      res.resume();
      const klass = Math.floor(res.statusCode / 100);
      if (res.statusCode !== 200) return resolve(klass >= 2 && klass <= 5 ? `http_${klass}xx` : 'http_status');
      console.error('marker_http=200');
      const verdict = responseSHA(res.rawHeaders, expected, opposite);
      if (verdict !== 'OK') return resolve(verdict);
      res.once('end', () => resolve('OK'));
      res.once('error', () => resolve('http_body'));
      res.once('aborted', () => resolve('http_body'));
    });
    req.on('timeout', () => { resolve('http_timeout'); req.destroy(); });
    req.on('error', error => resolve(/^(ERR_SSL_|ERR_TLS_|CERT_|DEPTH_ZERO_)/.test(error.code ?? '') ? 'http_tls' : 'http_connect'));
    req.end();
  });
  if (result !== 'OK') reject(result);
}
if (failed) process.exitCode = 1;
else console.error('marker_runtime=OK');
