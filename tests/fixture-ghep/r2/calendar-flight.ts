// Next 16.3.7: app-index.js and fetch-server-response.js use the root model's build ID.
function tree(value: unknown): value is [string | unknown[], Record<string, unknown>, ...unknown[]] {
  return Array.isArray(value) && value.length >= 2 && (typeof value[0] === 'string' ||
    (Array.isArray(value[0]) && value[0].length === 3 && value[0].every(x => typeof x === 'string'))) &&
    value[1] !== null && typeof value[1] === 'object' && !Array.isArray(value[1]);
}

export function attendanceRouter(header: string | undefined): boolean {
  if (!header || header.length > 16384) return false;
  try {
    let node: unknown = JSON.parse(decodeURIComponent(header));
    while (tree(node)) {
      const [segment, { children }] = node;
      if (segment === 'attendance') return tree(children) && typeof children[0] === 'string' &&
        /^__PAGE__(?:\?|$)/.test(children[0]);
      node = children;
    }
  } catch { /* An unparseable router tree is not evidence. */ }
  return false;
}
function rootFlight(bytes: Buffer): { b?: string; f: unknown[] } {
  if (!bytes.length || bytes.length > 2 ** 21) throw new Error('RL5_FLIGHT_SIZE');
  let off = 0;
  let root: { b?: string; f: unknown[] } | undefined;
  while (off < bytes.length) {
    const colon = bytes.indexOf(58, off);
    if (colon === off) {
      // React emitHint uses :H<code><JSON><LF>, with no model id.
      const end = bytes.indexOf(10, off + 3);
      const code = String.fromCharCode(bytes[off + 2]);
      if (end < 0 || bytes[off + 1] !== 72 || !'DCLmSXM'.includes(code)) throw new Error('RL5_FLIGHT_HINT');
      const model = JSON.parse(bytes.toString('utf8', off + 3, end));
      if (typeof model !== 'string' && !Array.isArray(model)) throw new Error('RL5_FLIGHT_HINT');
      off = end + 1;
      continue;
    }
    const id = bytes.toString('ascii', off, colon);
    if (colon < off || !/^[a-f0-9]{1,8}$/.test(id)) throw new Error('RL5_FLIGHT_ROW');
    const start = colon + 1;
    const tag = String.fromCharCode(bytes[start]);
    if ('TAOobUSsLlGgMmV'.includes(tag)) {
      const comma = bytes.indexOf(44, start + 1);
      const length = bytes.toString('ascii', start + 1, comma);
      if (comma <= start || !/^[a-f0-9]{1,8}$/.test(length)) throw new Error('RL5_FLIGHT_LENGTH');
      off = comma + 1 + parseInt(length, 16);
      if (off > bytes.length || id === '0') throw new Error('RL5_FLIGHT_FRAME');
      continue;
    }
    const end = bytes.indexOf(10, start);
    if (end < start || tag === 'E') throw new Error('RL5_FLIGHT_INCOMPLETE');
    if (id === '0') {
      if (root || tag !== '{') throw new Error('RL5_FLIGHT_ROOT');
      root = JSON.parse(bytes.toString('utf8', start, end));
    }
    off = end + 1;
  }
  if (!Array.isArray(root?.f) || !root.f.length || !root.f.every(part => Array.isArray(part) &&
      part.length >= 4 && tree(part.at(-4)) && typeof part.at(-1) === 'boolean')) throw new Error('RL5_FLIGHT_TREE');
  return root;
}

export function initialBuild(html: string): string | undefined {
  const buffers: Buffer[] = [];
  for (const [, script] of html.matchAll(/<script(?: [^>]*?)?>([\s\S]*?)<\/script>/g)) {
    const call = /^(?:\(self\.__next_f=self\.__next_f\|\|\[\]\),)?self\.__next_f\.push\((\[[\s\S]*\])\)$/.exec(script);
    if (!call) continue;
    const [type, data] = JSON.parse(call[1]);
    if (type === 1 || type === 3) buffers.push(Buffer.from(data, type === 3 ? 'base64' : 'utf8'));
  }
  return rootFlight(Buffer.concat(buffers)).b || /<html\b[^>]*\bdata-dpl-id="([^"<>]+)"/.exec(html)?.[1];
}

export function flightBuild(bytes: Buffer, header: string | undefined): string | undefined {
  const root = rootFlight(bytes);
  if (header !== undefined && root.b !== undefined && header !== root.b) throw new Error('RL5_FLIGHT_ID_CONFLICT');
  return header ?? root.b;
}
