// Next 16.3.7: app-index.js and fetch-server-response.js use the root model's build ID.
function rootFlight(bytes: Buffer): { b?: string; f: unknown[] } {
  if (!bytes.length || bytes.length > 2 ** 21) throw new Error('RL5_FLIGHT_SIZE');
  let off = 0;
  let root: { b?: string; f: unknown[] } | undefined;
  while (off < bytes.length) {
    const colon = bytes.indexOf(58, off);
    const id = bytes.toString('ascii', off, colon);
    if (colon <= off || !/^[a-f0-9]{1,8}$/.test(id)) throw new Error('RL5_FLIGHT_ROW');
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
  if (!Array.isArray(root?.f) || !root.f.length || !root.f.every(Array.isArray)) throw new Error('RL5_FLIGHT_TREE');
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
