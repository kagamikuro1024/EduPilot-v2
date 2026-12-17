'use strict';

const { channel } = require('node:diagnostics_channel');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const journal = '/dev/shm/qc-rl5-wire';
const maxBytes = 96 * 1024;
const prefix = '/_next/static/';
const missing = 'chunks/qc-r2-does-not-exist.js';

function ordinals(keys) {
  const ids = new Map([[missing, 1]]);
  for (const key of keys.sort()) if (key.startsWith('chunks/') && key.endsWith('.js')) {
    assert(!ids.has(key) && ids.size < 1024 && !key.includes('?') && !key.includes('#') && !key.includes('%'));
    ids.set(key, ids.size + 1);
  }
  assert(ids.size > 1);
  return ids;
}

function monitor(ids, port, write, stop) {
  let ordinal = 0, owner;
  const ch = channel('http.server.request.start');
  const receive = ({ request, response, socket, server }) => {
    try {
      if (request.method !== 'GET') return;
      const raw = request.url.split('?', 1)[0];
      if (!raw.startsWith(prefix + 'chunks/') || !raw.endsWith('.js')) return;
      let path;
      try { path = decodeURIComponent(raw); } catch { path = ''; } // unknown ordinal → reject at drain
      assert(socket.localPort === port && (!owner || owner === server));
      owner = server;
      const n = ++ordinal, id = ids.get(path.slice(prefix.length)) ?? 0;
      const conditional = Number(Object.hasOwn(request.headers, 'if-none-match') || Object.hasOwn(request.headers, 'if-modified-since'));
      write(`s ${n} ${id} ${conditional}\n`);
      let done = false;
      const terminal = status => {
        if (done) return;
        done = true;
        try { write(`e ${n} ${status}\n`); } catch { stop(); }
      };
      response.once('finish', () => terminal(response.statusCode));
      response.once('close', () => terminal(0));
    } catch { stop(); }
  };
  ch.subscribe(receive);
  return () => ch.unsubscribe(receive);
}

function stamp() {
  const proc = fs.readFileSync('/proc/1/stat', 'utf8');
  const start = proc.slice(proc.lastIndexOf(')') + 2).split(' ')[19];
  assert(/^\d+$/.test(start));
  return start;
}

function identity() {
  assert(process.versions.node.startsWith('24.') && process.getuid() > 0 && !process.env.NODE_OPTIONS);
  const mem = fs.statfsSync('/dev/shm');
  assert(mem.type === 0x01021994 && mem.blocks * mem.bsize <= 64 * 2 ** 20 && mem.bavail * mem.bsize >= maxBytes);
  assert(/^(rollback|target)$/.test(process.env.QC_WIRE_SIDE) && /^(chromium-1440|chromium-390|webkit-375)-(rollback|target)-RL5$/.test(process.env.QC_CELL));
  const data = fs.readFileSync('/fixture/static.json');
  assert(data.length <= 1024 * 1024);
  const sha = createHash('sha256').update(data).digest('hex');
  return { header: `v1 ${process.env.QC_CELL} ${process.env.QC_WIRE_SIDE} ${stamp()} ${sha}\n`, ids: ordinals(Object.keys(JSON.parse(data))) };
}

function preload() {
  const { header, ids } = identity();
  assert(process.pid === 1 && process.execArgv.join(' ') === '--require /fixture/rl5-wire.cjs');
  const out = fs.openSync(journal, 'ax', 0o600);
  let bytes = 0;
  const write = line => {
    const data = Buffer.from(line);
    assert((bytes += data.length) <= maxBytes);
    assert.equal(fs.writeSync(out, data), data.length);
  };
  write(header);
  monitor(ids, 3000, write, () => process.exit(72));
}

function snapshot() {
  const { header } = identity();
  // A second listener (or a child owning the socket) invalidates this witness.
  const listen = ['tcp', 'tcp6'].flatMap(name => fs.readFileSync('/proc/1/net/' + name, 'utf8').split('\n').slice(1).flatMap(line => {
    const col = line.trim().split(/\s+/);
    return col[1]?.endsWith(':0BB8') && col[3] === '0A' ? [col[9]] : [];
  }));
  const owners = fs.readdirSync('/proc').filter(k => /^\d+$/.test(k) && Number(k) !== process.pid);
  assert.deepEqual(owners, ['1']);
  const open = fs.readdirSync('/proc/1/fd').map(name => {
    try { return fs.readlinkSync('/proc/1/fd/' + name); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  });
  assert(listen.length === 1 && open.includes(`socket:[${listen[0]}]`) && open.includes(journal));
  const fd = fs.openSync(journal, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const a = fs.fstatSync(fd, { bigint: true });
    assert(a.isFile() && a.nlink === 1n && Number(a.uid) === process.getuid() && (a.mode & 0o777n) === 0o600n && a.size <= BigInt(maxBytes));
    const data = Buffer.alloc(Number(a.size));
    assert.equal(fs.readSync(fd, data, 0, data.length, 0), data.length);
    const b = fs.fstatSync(fd, { bigint: true });
    assert(a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs);
    const text = data.toString('latin1');
    assert(text.startsWith(header) && text.endsWith('\n'));
    process.stdout.write(JSON.stringify({ inode: `${a.dev}:${a.ino}`, text }));
  } finally { fs.closeSync(fd); }
}

if (require.main === module || process.env.QC_WIRE_SIDE) {
  try { (require.main === module ? snapshot : preload)(); } catch { process.exit(72); }
}
module.exports = { monitor, ordinals };
