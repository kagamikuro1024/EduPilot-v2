"""Integration checkpoints; the separate capacity job uses TL's sampler instead."""
import json
from os import statvfs
from pathlib import Path
import sys

GIB = 1024 ** 3


def inspect(path):
    st = path.stat()
    fs = statvfs(path)
    return str(st.st_dev), fs.f_bavail * fs.f_frsize, fs.f_favail


def capacity(free, inodes, initial, budget, phase):
    used = max(0, initial - free)
    return inodes > 0 and used <= budget and free >= (
        max(10 * GIB, budget - used + 4 * GIB) if phase == 'before' else 4 * GIB)


def run(action, state, *args):
    if action == 'start':
        policy_path, temp, docker, containerd, workspace = args
        disk = json.loads(Path(policy_path).read_text())['disk']
        entries = {}
        for key, path in zip(('runnerTemp','docker','containerd','workspace','tmp'), (temp,docker,containerd,workspace,'/tmp')):
            path = Path(path).resolve(strict=True)
            dev, free, inodes = inspect(path)
            data = entries.setdefault(dev, dict(paths=[], initial=free, budget=0))
            data['paths'].append(str(path))
            data['budget'] += disk.get(key+'PeakGiB',0) * GIB
        if any(fs['budget'] == 0 for fs in entries.values()):
            raise ValueError('unbudgeted integration device')
        with state.open('x', encoding='ascii') as fd:
            json.dump(entries, fd)
        action = 'before'
    else:
        entries = json.loads(state.read_text())
    if action not in ('before','after') or not entries:
        raise ValueError('space checkpoint')
    for expected, fs in entries.items():
        for path in fs['paths']:
            dev, free, inodes = inspect(Path(path))
            if dev != expected or not capacity(free,inodes,fs['initial'],fs['budget'],action):
                raise ValueError('space checkpoint')


if __name__ == '__main__':
    try:
        command, pin, *extra = sys.argv[1:]
        run(command, Path(pin), *extra)
    except (OSError, ValueError, KeyError, TypeError):
        raise SystemExit('QC_NO_PDF_DISK_GATE_REJECTED') from None
