"""Host-side bridge: browser never mounts switch state or the Docker socket."""
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import time


def reply(root: Path, name: str, data: dict) -> None:
    payload = json.dumps(data).encode()
    if len(payload) > 16384 or any(root.iterdir()):
        raise ValueError('mailbox reply limit')
    temp = root / ('.' + name)
    with temp.open('xb') as stream:
        stream.write(payload)
    temp.replace(root / name)


def toggle(path: Path, enabled: bool) -> None:
    temp = path.with_name('.' + path.name)
    if enabled:
        with temp.open('x') as stream:
            # Caddy wraps OsFS as fs.FS, so the file matcher falls back to Open.
            os.fchmod(stream.fileno(), 0o644)
        temp.replace(path)
    elif path.exists():
        path.rename(temp)
        temp.unlink()


WIRE_PHASES = ('empty', 'load', 'switch', 'click', 'assets', 'back', 'seal', 'exit')


def delta(previous, sample, header, limit):
    inode, text = sample['inode'], sample['text']
    old_inode, prefix, ordinal = previous or (inode, header, 0)
    if (not re.fullmatch(r'\d+:\d+', inode) or inode != old_inode or len(text) > 96 * 1024
            or not text.startswith(prefix) or not text.endswith('\n')):
        raise ValueError('wire continuity')
    active, hits = {}, []
    for line in text[len(prefix):-1].split('\n') if text != prefix else ():
        start = re.fullmatch(r's ([1-9]\d*) ([1-9]\d*) 0', line)
        end = re.fullmatch(r'e ([1-9]\d*) (200|404)', line)
        if start and int(start[1]) == ordinal + 1 and int(start[2]) <= limit:
            ordinal += 1
            active[ordinal] = int(start[2])
        elif end and int(end[1]) in active:
            key = active.pop(int(end[1]))
            if (key == 1) != (end[2] == '404'):
                raise ValueError('wire status')
            hits.append(key)
        else:
            # Includes conditional GET, 304, close without finish, unknown asset and duplicate terminal.
            raise ValueError('wire event')
    if active or len(hits) > 512:
        raise ValueError('wire incomplete')
    return (inode, text, ordinal), hits


class Journal:
    def __init__(self, root, cell):
        self.cell = cell
        self.phases = iter(WIRE_PHASES)
        self.previous = {}
        manifest = (root / 'static.json').read_bytes()
        self.digest = hashlib.sha256(manifest).hexdigest()
        self.limit = 1 + sum(k.startswith('chunks/') and k.endswith('.js') for k in json.loads(manifest))
        self.tags = {side: json.loads((root / 'lan-state' / ('fe-' + side)).read_text())
                     for side in ('rollback', 'target')}

    def take(self, phase):
        if phase != next(self.phases, None):
            raise ValueError('wire order')
        result = {}
        for side, (cid, image, pid, started, stamp) in self.tags.items():
            if not re.fullmatch('[0-9a-f]{64}', cid):
                raise ValueError('wire cid')
            # The full ID is never reused. The LAN gates recheck this same process before and after the cell.
            raw = subprocess.run(['docker', 'exec', cid, 'node', '/fixture/rl5-wire.cjs'],
                                 capture_output=True, check=True, timeout=3)
            if raw.stderr or len(raw.stdout) > 128 * 1024:
                raise ValueError('wire output')
            header = f'v1 {self.cell} {side} {stamp} {self.digest}\n'
            self.previous[side], hits = delta(self.previous.get(side), json.loads(raw.stdout), header, self.limit)
            if phase in ('empty', 'back', 'exit') and hits:
                raise ValueError('wire late')
            result[side] = hits
        return result


def serve(root: Path, cell: str, p: int, n: int, psql: list[str], counts: dict, journal=None) -> None:
    inbox = root / 'signals'
    marker = root / 'control' / 'target'
    sql = Path(__file__).with_name('state.sql').read_text()

    def qid(value: int) -> str:
        return f'20000000-0000-7000-8000-{1000*p + value:012}'

    while True:
        for path in inbox.glob('req-*'):
            counts['seen'] += 1
            counts['stage'] = 'name'
            nonce = path.name.removeprefix('req-')
            if not re.fullmatch(r'[0-9a-f-]{36}', nonce):
                raise ValueError('mailbox name')
            counts['stage'] = 'open'
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd) as stream:
                counts['stage'] = 'meta'
                info = os.fstat(stream.fileno())
                # Shorter than the browser's 8 s wait: stale signals cannot change upstream.
                if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= 384 or abs(time.time() - info.st_mtime) > 7:
                    raise ValueError('mailbox payload')
                counts['stage'] = 'decode'
                req = json.loads(stream.read(385))
            counts['stage'] = 'scope'
            if req.get('case') != cell or req.get('nonce') != nonce:
                raise ValueError('mailbox scope')
            counts['stage'] = 'claim'
            path.unlink()
            counts['claimed'] += 1
            counts['stage'] = 'extra'
            if any(inbox.iterdir()):
                raise ValueError('mailbox has an extra entry')
            counts['stage'] = 'action'
            ack = {'case': cell, 'nonce': nonce}
            if req.get('side') in ('rollback', 'target') and set(req) == {'case', 'nonce', 'side'}:
                counts['stage'] = 'switch'
                toggle(marker, req['side'] == 'target')
                counts['switch'] += 1
                ack['side'] = req['side']
            elif journal and set(req) == {'case', 'nonce', 'wire'} and req['wire'] in WIRE_PHASES[:-1]:
                ack['wire'] = req['wire']
                ack['hits'] = journal.take(req['wire'])
            elif cell.endswith('-RL5') and type(req.get('pause')) is bool and set(req) == {'case', 'nonce', 'pause'}:
                counts['stage'] = 'pause'
                toggle(marker.with_name('pause-mark'), req['pause'])
                ack['pause'] = req['pause']
            elif req.get('session') in (1, 2, 3) and type(req['session']) is int and set(req) == {'case', 'nonce', 'session'}:
                counts['stage'] = 'select'
                counts['select'] += 1
                sid = qid(100 * req['session'] + n)
                result = subprocess.run([*psql, '-v', f'course={qid(n)}', '-v', f'session={sid}'],
                                        input=sql, text=True, capture_output=True, timeout=5, check=True)
                counts['stage'] = 'select_decode'
                ack['state'] = json.loads(result.stdout)
            else:
                raise ValueError('mailbox action')
            counts['stage'] = 'reply'
            reply(inbox, 'ack-' + nonce, ack)
            counts['ack'] += 1
            counts['stage'] = 'idle'
        time.sleep(0.05)


def stop(_number, _frame):
    raise SystemExit(0)


if __name__ == '__main__':
    counts = dict(stage='start', seen=0, claimed=0, switch=0, select=0, ack=0)
    args = (Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5:], counts)
    if sys.argv[2].endswith('-RL5'):
        wire = Journal(*args[:2])
        signal.signal(signal.SIGTERM, stop)
        try:
            serve(*args, journal=wire)
        except SystemExit:
            wire.take('exit')
            print('wire_sealed', flush=True)
    elif not sys.argv[2].endswith('-RL1'):
        serve(*args)
    else:
        signal.signal(signal.SIGTERM, stop)
        error = 'stopped'
        try:
            serve(*args)
        except subprocess.TimeoutExpired:
            error = 'sql_timeout'
            sys.exit(1)
        except subprocess.CalledProcessError:
            error = 'sql_exit'
            sys.exit(1)
        except (ValueError, AttributeError):
            error = 'invalid'
            sys.exit(1)
        except OSError:
            error = 'io'
            sys.exit(1)
        except Exception:
            error = 'other'
            sys.exit(1)
        finally:
            print(json.dumps(dict(counts, error=error), separators=(',', ':')), flush=True)
