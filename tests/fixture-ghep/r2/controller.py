"""Host-side bridge: browser never mounts switch state or the Docker socket."""
import json
import os
from pathlib import Path
import re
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


def serve(root: Path, cell: str, p: int, n: int, psql: list[str]) -> None:
    inbox = root / 'signals'
    marker = root / 'control' / 'target'
    sql = Path(__file__).with_name('state.sql').read_text()

    def qid(value: int) -> str:
        return f'20000000-0000-7000-8000-{1000*p + value:012}'

    while True:
        for path in inbox.glob('req-*'):
            nonce = path.name.removeprefix('req-')
            if not re.fullmatch(r'[0-9a-f-]{36}', nonce):
                raise ValueError('mailbox name')
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd) as stream:
                info = os.fstat(stream.fileno())
                # Shorter than the browser's 8 s wait: stale signals cannot change upstream.
                if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= 384 or abs(time.time() - info.st_mtime) > 7:
                    raise ValueError('mailbox payload')
                req = json.loads(stream.read(385))
            if req.get('case') != cell or req.get('nonce') != nonce:
                raise ValueError('mailbox scope')
            path.unlink()
            if any(inbox.iterdir()):
                raise ValueError('mailbox has an extra entry')
            ack = {'case': cell, 'nonce': nonce}
            if req.get('side') in ('rollback', 'target') and set(req) == {'case', 'nonce', 'side'}:
                toggle(marker, req['side'] == 'target')
                ack['side'] = req['side']
            elif cell.endswith('-RL5') and type(req.get('pause')) is bool and set(req) == {'case', 'nonce', 'pause'}:
                toggle(marker.with_name('pause-mark'), req['pause'])
                ack['pause'] = req['pause']
            elif req.get('session') in (1, 2, 3) and type(req['session']) is int and set(req) == {'case', 'nonce', 'session'}:
                sid = qid(100 * req['session'] + n)
                result = subprocess.run([*psql, '-v', f'course={qid(n)}', '-v', f'session={sid}'],
                                        input=sql, text=True, capture_output=True, timeout=5, check=True)
                ack['state'] = json.loads(result.stdout)
            else:
                raise ValueError('mailbox action')
            reply(inbox, 'ack-' + nonce, ack)
        time.sleep(0.05)


if __name__ == '__main__':
    serve(Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5:])
