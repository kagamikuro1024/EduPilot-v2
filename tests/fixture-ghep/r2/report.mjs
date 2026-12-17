import { readFileSync } from 'node:fs';

const input = process.argv[3];
const cell = /^(chromium-1440|chromium-390|webkit-375)-(rollback|target)-RL[1-5]$/.test(input) ? input : 'UNKNOWN_CELL';
const count = (value, max = 65535) => {
  if (!Number.isInteger(value) || value < 0 || value > max) throw new Error();
  return value;
};
const oneOf = (value, options) => {
  if (!options.includes(value)) throw new Error();
  return value;
};
const fields = (obj, keys) => keys.map((key) => `${key}=${count(obj[key])}`).join(' ');
const stages = ['initial_switch', 'egress', 'login_ta', 'login_gv', 'window_policy', 'clock', 'switch_from', 'ta_initial_put', 'initial_state',
  'window_open', 'open_from', 'offline', 'edit_from', 'draft_from', 'cut_document', 'switch_to', 'hold_owner_get',
  'acquire_race_writer', 'acquire_fetch', 'online_read_only', 'acquire_set_offline', 'acquire_confirm_offline', 'acquire_fulfill', 'acquire_unroute',
  'open_to', 'draft_to', 'edit_to',
  'await_put', 'put_payload', 'ta_update', 'refresh_before', 'upstream_conflict', 'deliver_conflict', 'conflict_before_refresh', 'refresh_after',
  'conflict_ui', 'conflict_choice', 'final_state', 'draft_cleared', 'await_stale_get', 'stale_get_snapshot', 'fresh_put',
  'deliver_stale_get', 'next_put', 'done'];
function messages(error) {
  return [error?.message, error?.value, error?.stack].filter((s) => typeof s === 'string')
    .map((s) => s.slice(0, 8192).replace(/\x1b\[[\d;]*m/g, ''));
}
function errorKind(result) {
  const text = [result?.error, ...(result?.errors ?? [])].flatMap(messages);
  if (text.some((s) => /\bRoute is already handled\b/i.test(s))) return 'route_handled';
  if (text.some((s) => /\b(?:invalid interception(?: ?id)?|invalid requestId)\b/i.test(s))) return 'interception_id';
  if (text.some((s) => /\bProtocol error\b/i.test(s))) return 'protocol';
  if (text.some((s) => /\bwriter ready without held acquire GET\b/.test(s))) return 'acquire_race';
  if (result?.status === 'timedOut' || text.some((s) => /Timeout \d+ms exceeded|Test timeout/.test(s))) return 'timeout';
  if (text.some((s) => /^(?:Error: )?expect\(/.test(s))) return 'expect';
  return result?.status === 'failed' ? 'other' : 'none';
}
function globalKind(errors) {
  const stops = errors.filter((e) => messages(e).some((s) => s.trim() === 'Testing stopped early after 1 maximum allowed failures.')).length;
  return errors.length === 0 ? 'none' : stops === errors.length ? 'max_failures' : stops ? 'mixed' : 'other';
}
function rl1Line(row) {
  const stage = oneOf(row.stage, stages);
  const session = count(row.session, 3);
  const httpStatus = (name) => {
    const status = count(row[name], 599);
    if (status > 0 && status < 100) throw new Error();
    return status;
  };
  const flight = ['unseen', 'absent', 'original', 'edited', 'other', 'unavailable'];
  const flightFields = ['flightBefore', 'flightOnline', 'flightEdit', 'sent'].map((name) => `${name}=${oneOf(row[name], flight)}`).join(' ');
  const mail = oneOf(row.mailbox.stage, ['idle', 'busy', 'inbox', 'publish', 'wait_ack', 'ack_meta', 'ack_read', 'ack_scope']);
  return `${cell} RL1 stage=${stage} session=${session} ` +
    `${fields(row, ['get', 'put', 'requestFailed', 'put200', 'put409', 'httpOther', 'pollGet', 'extraPut'])} ` +
    `ta_status=${httpStatus('taPutStatus')} held_status=${httpStatus('heldStatus')} login_status=${httpStatus('loginStatus')} window_status=${httpStatus('windowStatus')} ` +
    `policy_get=${httpStatus('policyGet')} window_get=${httpStatus('windowGet')} ` +
    `held_put_failed=${count(row.heldPutFailed)} held_put_clock_ms=${count(row.heldPutClockMs, 180000)} held_put_wall_ms=${count(row.heldPutWallMs, 180000)} ` +
    `${flightFields} sameKey=${count(row.sameKey, 2)} mail=${mail} ${fields(row.mailbox, ['request', 'published', 'ack'])}`;
}
try {
  if (cell === 'UNKNOWN_CELL') throw new Error();
  const source = readFileSync(process.argv[2], 'utf8');
  if (process.argv[4] === '--controller') {
    if (!cell.endsWith('-RL1') || Buffer.byteLength(source) > 1024) throw new Error();
    const ctl = JSON.parse(source);
    const stage = oneOf(ctl.stage, ['start', 'idle', 'name', 'open', 'meta', 'decode', 'scope', 'claim', 'extra', 'action',
      'switch', 'select', 'select_decode', 'reply']);
    const error = oneOf(ctl.error, ['stopped', 'sql_timeout', 'sql_exit', 'invalid', 'io', 'other']);
    console.log(`${cell} CTRL stage=${stage} end=${error} ${fields(ctl, ['seen', 'claimed', 'switch', 'select', 'ack'])}`);
    process.exit(error === 'stopped' ? 0 : 1);
  }
  const report = JSON.parse(source);
  const scenario = cell.slice(-3);
  const results = [];
  const collect = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        if (!cell.startsWith(`${test.projectName}-`) || !spec.title.startsWith(`${scenario} `)) throw new Error();
        results.push(...test.results);
      }
    }
    for (const child of suite.suites ?? []) collect(child);
  };
  report.suites.forEach(collect);
  const ok = results.length === 1 && results[0].status === 'passed' && report.errors.length === 0;
  const lines = [`${cell} ${ok ? 'PASS' : 'FAIL'}`];
  const attachments = results.flatMap((r) => r.attachments ?? []);
  if (!ok || scenario === 'RL1') {
    const result = results.length === 1 ? results[0] : undefined;
    const status = result ? oneOf(result.status, ['passed', 'failed', 'timedOut', 'skipped', 'interrupted']) : 'no_single_result';
    const location = result?.errorLocation;
    const file = typeof location?.file === 'string'
      ? /(?:^|[\\/])(?:(switch|rl23)\.spec|(fixture))\.ts$/.exec(location.file)?.slice(1).find(Boolean) ?? 'other'
      : 'other';
    const line = file !== 'other' && Number.isInteger(location?.line) && location.line > 0 && location.line <= 9999 ? location.line : 0;
    const site = ok ? `rl1_line=${file === 'switch' ? line : 0}` : `file=${file} line=${line}`;
    lines.push(`${cell} ${scenario} result=${status} result_count=${count(results.length)} global_errors=${count(report.errors.length)} global_kind=${globalKind(report.errors)} kind=${errorKind(result)} ${site}`);
  }
  if (scenario === 'RL1') {
    const traces = attachments.filter((a) => a.name === 'r2-rl1');
    if (traces.length === 1 && typeof traces[0].body === 'string' && traces[0].body.length <= 2048) {
      try { lines.push(rl1Line(JSON.parse(Buffer.from(traces[0].body, 'base64').toString('utf8')))); }
      catch { lines.push(`${cell} RL1 diagnostic=invalid`); }
    } else lines.push(`${cell} RL1 diagnostic=${traces.length === 0 ? 'missing' : 'invalid'}`);
    if (ok && !lines.some((line) => line.startsWith(`${cell} RL1 stage=done `))) throw new Error();
  }
  if (scenario === 'RL5') {
    const chunk = path => typeof path === 'string' && path.length <= 192 &&
      /^\/_next\/static\/chunks\/[A-Za-z0-9_.~/-]+\.js$/.test(path) && !path.includes('..');
    const samples = attachments.filter(a => a.name === 'r2-static');
    const receipts = attachments.filter(a => a.name === 'r2-calendar');
    if (samples.length > 1 || receipts.length > 1 || (ok && (samples.length !== 1 || receipts.length !== 1))) throw new Error();
    const decode = a => {
      if (typeof a.body !== 'string' || a.body.length > 2048) throw new Error();
      return JSON.parse(Buffer.from(a.body, 'base64').toString('utf8'));
    };
    if (samples.length) {
      const rows = decode(samples[0]);
      if (!Array.isArray(rows) || rows.length > 5) throw new Error();
      for (const row of rows) {
        if (!chunk(row.path) || !Number.isInteger(row.status) || row.status < 100 || row.status > 599 ||
            !['rollback', 'target'].includes(row.side)) throw new Error();
        lines.push(`${cell} ${row.side} ${row.status} ${row.path}`);
      }
      if (ok) {
        const to = cell.endsWith('-rollback-RL5') ? 'target' : 'rollback';
        const miss = rows.filter(r => r.status === 404 && r.side === to && r.path === '/_next/static/chunks/qc-r2-does-not-exist.js');
        const hits = rows.filter(r => r.status === 200 && r.path !== '/_next/static/chunks/qc-r2-does-not-exist.js');
        const paths = new Set(hits.map(r => r.path));
        if (rows.length !== 5 || miss.length !== 1 || hits.length !== 4 || paths.size !== 2 ||
            new Set(hits.map(r => `${r.side}:${r.path}`)).size !== 4) throw new Error();
      }
    }
    const stalled = attachments.filter(a => a.name === 'r2-pending');
    if (stalled.length > 1 || (ok && stalled.length)) throw new Error();
    if (stalled.length) {
      const p = decode(stalled[0]);
      const pw = oneOf(p.pw, ['pending', 'headers', 'finished', 'cancel', 'other']);
      const cdp = oneOf(p.cdp, ['pending', 'headers', 'finished', 'failed', 'unknown']);
      const loader = oneOf(p.loader, ['unknown', 'old', 'new']);
      lines.push(`${cell} RL5 pending ordinal=${count(p.ordinal, 256)} wire=${count(p.wire, 256)} loader=${loader} pw=${pw} cdp=${cdp} before=${count(p.before, 1)}`);
    }
    if (receipts.length) {
      const r = decode(receipts[0]);
      const stage = oneOf(r.stage, ['setup', 'navigate', 'asset', 'back', 'ack', 'handoff', 'done']);
      const mode = oneOf(r.mode, ['unseen', 'spa', 'mpa']);
      const id = oneOf(r.id, ['unseen', 'missing', 'same', 'different', 'other']);
      const capture = oneOf(r.capture, ['unseen', 'ok', 'request_count', 'request_tree', 'wire_missing', 'wire_unmatched',
        'wire_unfinished', 'duplicate', 'capture_lost', 'capture_unmatched', 'body_read', 'body_failed', 'body_limit',
        'parse_size', 'parse_hint', 'parse_row', 'parse_length', 'parse_frame', 'parse_incomplete', 'parse_root', 'parse_tree',
        'parse_json', 'id_conflict', 'id_absent', 'id_wrong']);
      const back = oneOf(r.back, ['unseen', 'spa', 'bfcache', 'history']);
      const lazy = oneOf(r.lazy, [true, false]);
      if (lazy ? !chunk(r.lazy_path) : r.lazy_path !== null) throw new Error();
      count(r.back_read, 1);
      count(r.back_put, 7);
      count(r.cached_from, r.hashes);
      lines.push(`${cell} RL5 journal ${fields(r.journal, ['cuts', 'controls', 'initial', 'network', 'tail', 'shared'])}`);
      if (ok && (r.journal.cuts !== 7 || r.journal.controls !== 5 || !r.journal.initial ||
          !r.journal.network || r.journal.shared !== r.cached_from)) throw new Error();
      const issueKeys = ['overflow', 'late', 'pending', 'wire', 'failed', 'unfinished', 'evicted', 'resource', 'read', 'limit',
        'redirect', 'origin', 'status', 'sha', 'mime', 'cache', 'member', 'size', 'hash'];
      const kindKeys = ['before', 'spa', 'document', 'http', 'network', 'prefetch', 'worker', 'unknown', 'script', 'other'];
      const sum = (o, keys) => keys.reduce((n, k) => n + count(o[k], 256), 0);
      if (sum(r.kinds, kindKeys.slice(0, 3)) !== r.assets || sum(r.kinds, kindKeys.slice(3, 8)) !== r.assets ||
          sum(r.kinds, kindKeys.slice(8)) !== r.assets || (ok && sum(r.issues, issueKeys) !== 0)) throw new Error();
      const cancelled = count(r.cancelled.total, r.issues.failed);
      const cancelBeforeDocument = count(r.cancelled.before_document, cancelled);
      const cancelSameUrl = count(r.cancelled.same_url, cancelled);
      lines.push(`${cell} RL5 scripts ${fields(r.kinds, kindKeys)} ${fields(r.issues, issueKeys)} ` +
        `cancelled=${cancelled} cancel_before_document=${cancelBeforeDocument} cancel_same_url=${cancelSameUrl}`);
      if (ok && (stage !== 'done' || !lazy || r.ack !== 1 || r.back_get !== 1 || r.rsc < 1 ||
          r.assets < 1 || r.assets !== r.hashes || r.asset_errors !== 0 || r.failed_requests !== 0 || r.runtime_errors !== 0 ||
          r.put_failed !== 0 || r.put_pending !== 0 || r.put_attempts !== r.blocked + r.ack ||
          !(mode === 'spa' && back === 'spa' && r.doc === 0 ||
            mode === 'mpa' && capture === 'ok' && id === 'different' && back !== 'unseen' && back !== 'spa' && r.doc === 1 && r.nav > 0))) throw new Error();
      lines.push(`${cell} RL5 stage=${stage} mode=${mode} id=${id} capture=${capture} back=${back} ${fields(r, ['doc', 'nav', 'rsc',
        'assets', 'hashes', 'asset_errors', 'cached_from', 'failed_requests', 'runtime_errors', 'back_read', 'back_get', 'back_put',
        'put_attempts', 'put_failed', 'put_pending', 'blocked', 'ack'])} lazy=${lazy ? r.lazy_path : 'none'}`);
    }
  }
  console.log(lines.join('\n'));
  process.exitCode = ok ? 0 : 1;
} catch {
  console.log(`${cell} ${process.argv[4] === '--controller' ? 'INVALID_CONTROLLER_REPORT' : 'INVALID_REPORT'}`);
  process.exitCode = 1;
}
