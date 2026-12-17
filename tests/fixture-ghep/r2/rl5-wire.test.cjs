'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { spawnSync } = require('node:child_process');
const { monitor, ordinals } = require('./rl5-wire.cjs');

test('Node HTTP: controller rejects validators, 304, incomplete cuts and journal replacement', async t => {
  const server = createServer((req, res) => {
    res.writeHead(req.headers['if-none-match'] ? 304 : req.url.endsWith('exist.js') ? 404 : 200).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  let text = 'header\n';
  const off = monitor(ordinals(['chunks/sample.js']), port, line => { text += line; }, () => assert.fail());
  t.after(() => { off(); server.close(); });
  const base = `http://127.0.0.1:${port}/`;
  const js = base + '_next/static/chunks/sample.js?ignored';
  assert.equal((await fetch(base + '%zz')).status, 200);
  assert.equal((await fetch(js)).status, 200);
  assert.equal((await fetch(base + '_next/static/chunks/qc-r2-does-not-exist.js')).status, 404);
  const first = text;
  assert.equal((await fetch(js, { headers: { 'If-None-Match': '"v1"' } })).status, 304);
  assert.equal((await fetch(js, { headers: { 'If-Modified-Since': new Date(0).toUTCString() } })).status, 200);
  assert.equal(text, 'header\ns 1 2 0\ne 1 200\ns 2 1 0\ne 2 404\ns 3 2 1\ne 3 304\ns 4 2 1\ne 4 200\n');
  const result = spawnSync('python3', ['-B', '-c', String.raw`
import json, sys
from controller import delta
first, full = json.load(sys.stdin)
def cut(old, text, inode='1:2'):
    return delta(old, dict(inode=inode, text=text), 'header\n', 2)
prev, hits = cut(None, first)
assert hits == [2, 1] and cut(prev, first)[1] == []
for sample, inode in [(full, '1:2'), (first, '1:3'), (first[:-1], '1:2')] + [
        (first + tail, '1:2') for tail in ('s 3 2 0\n', 's 3 0 0\ne 3 200\n', 's 3 2 0\ne 3 304\n',
        's 3 2 1\ne 3 200\n', 'e 2 404\n', 's 3 2 0\ne 3 0\n')]:
    try: cut(prev, sample, inode)
    except ValueError: continue
    raise AssertionError('invalid journal accepted')
`], { cwd: __dirname, input: JSON.stringify([first, text]) });
  assert.equal(result.status, 0);
});

test('same URL: second GET cannot finish the first; a late hit invalidates cache evidence', async () => {
  const { EventEmitter } = require('node:events');
  const { observeWire } = require('./calendar-wire.ts');
  const context = new EventEmitter();
  const keys = ['chunks/a.js', 'chunks/b.js'];
  const request = i => {
    const q = { url: () => `https://localhost/_next/static/${keys[i]}`, method: () => 'GET', redirectedFrom: () => null };
    context.emit('request', q);
    context.emit('response', { request: () => q, status: () => 200, fromServiceWorker: () => false });
    return q;
  };
  let snapshots = 0;
  const journal = observeWire(context, 'https://localhost', keys, 'target', async phase => {
    snapshots++;
    return phase === 'switch' ? { target: [2], rollback: [] } :
      { target: [], rollback: phase === 'assets' ? [3] : [2] };
  });
  context.emit('requestfinished', request(0));
  await journal.cut('switch');
  const first = request(1);
  context.emit('requestfinished', request(1));
  await assert.rejects(journal.cut('assets'));
  assert.equal(snapshots, 1);
  context.emit('requestfinished', first);
  context.emit('requestfinished', request(0));
  await journal.cut('assets');
  assert.equal(journal.fetched(keys[1]), true);
  assert.equal(journal.shared(keys[1]), false);
  assert.equal(journal.shared(keys[0]), true);
  context.emit('requestfinished', request(0));
  await assert.rejects(journal.cut('seal'));
});
