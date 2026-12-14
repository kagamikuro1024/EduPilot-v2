"""Host-side bridge: browser never mounts switch state or the Docker socket."""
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


def serve(root: Path, cell: str, p: int, n: int, psql: list[str], counts: dict) -> None:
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
    if not sys.argv[2].endswith('-RL1'):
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
