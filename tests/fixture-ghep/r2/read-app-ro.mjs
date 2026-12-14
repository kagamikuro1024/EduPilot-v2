import assert from 'node:assert/strict';
import { accessSync, closeSync, constants, lstatSync, openSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [identity, build] = process.argv.slice(1);
const uid = process.getuid(), gid = process.getgid();
const groups = process.getgroups().sort((a, b) => a - b);
assert.notEqual(uid, 0);
assert.equal([uid, gid, ...groups].join(' '), identity);
const status = readFileSync('/proc/self/status', 'utf8');
for (const [field, id] of [['Uid', uid], ['Gid', gid]]) {
  const values = status.match(new RegExp(`^${field}:[ \\t]+(.*)$`, 'm'))?.[1].trim().split(/\s+/).map(Number);
  assert.deepEqual(values, [id, id, id, id]);
}
for (const cap of ['CapEff', 'CapPrm', 'CapBnd']) assert(new RegExp(`^${cap}:[ \\t]+0+$`, 'm').test(status));
assert.equal(readFileSync('/app/frontend/.next/BUILD_ID', 'utf8').trim(), build);
const mounts = readFileSync('/proc/self/mountinfo', 'utf8').trim().split('\n').map(line => line.split(' '));
const staticRoot = '/app/frontend/.next/static';
const appMounts = mounts.filter(fields => fields[4] === '/app' || fields[4].startsWith('/app/'));
assert.deepEqual(appMounts.map(fields => fields[4]).sort(), ['/app', staticRoot]);
for (const fields of appMounts) {
  const options = fields[5].split(',');
  assert(options.includes('ro') && !options.includes('noexec'));
}

const { app, static: assetManifest } = JSON.parse(readFileSync(0, 'utf8'));
const appEntries = new Map(app.map(row => [join('/app', row.path), row]));
const visible = new Set([...appEntries.keys()].filter(path => path !== staticRoot && !path.startsWith(staticRoot + '/')));
const assets = new Map(Object.entries(assetManifest).map(([path, row]) => [join(staticRoot, path), row.size]));
function executable(path, isDirectory) {
  if (path === staticRoot || path.startsWith(staticRoot + '/')) return isDirectory;
  const row = appEntries.get(path);
  assert(row && row.kind !== 'symlink');
  const shift = row.uid === uid ? 6 : row.gid === gid || groups.includes(row.gid) ? 3 : 0;
  return Boolean((row.mode >> shift) & 1);
}
function access(path, exec) {
  accessSync(path, constants.R_OK | (exec ? constants.X_OK : 0));
  if (!exec) assert.throws(() => accessSync(path, constants.X_OK), { code: 'EACCES' });
}

const todo = ['/app'];
while (todo.length) {
  const path = todo.pop();
  const info = lstatSync(path);
  const inUnion = path === staticRoot || path.startsWith(staticRoot + '/');
  if (inUnion) {
    assert(!info.isSymbolicLink());
    assert.equal(info.mode & 0o7777, info.isDirectory() ? 0o755 : 0o644);
    if (!info.isDirectory()) {
      assert.equal(info.size, assets.get(path));
      assets.delete(path);
    }
  } else assert(visible.delete(path));

  if (info.isSymbolicLink()) {
    const target = realpathSync(path);
    assert(target === '/app' || target.startsWith('/app/'));
    access(path, executable(target, statSync(path).isDirectory()));
  } else {
    access(path, executable(path, info.isDirectory()));
    if (info.isDirectory()) {
      for (const name of readdirSync(path)) todo.push(join(path, name));
    } else {
      assert(info.isFile());
      closeSync(openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW));
    }
  }
}
assert.equal(visible.size + assets.size, 0);
