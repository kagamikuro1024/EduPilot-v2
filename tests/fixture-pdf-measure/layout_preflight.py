#!/usr/bin/env python3
"""Baseline-only diagnostics for PDF S→U. Never stage, pull, build or bootstrap."""
import hashlib
import json
import os
from pathlib import Path
import platform
import stat
import subprocess
from collections import Counter
import sys
from types import ModuleType

BASE = '863f7825b9484ee0ca81de3d4d79aff8ac243408'
PILOT = 'tests/fixture-pdf-measure/pilot_disk.py'
PILOT_HASH = '995d145002f0badd4501556b9f9d3d808dc698d5098b76142c18efb52ce62a2b'
PINS = 'qc-pdf-measure-pins/support-su.json'
PINS_HASH = '924b22a9298ca288e8effc8fb9c8407f4ac2727fa8fc7c688390f7866ddc90f6'
VIEWS = ('host', 'runner', 'dockerd', 'containerd', 'buildkitd')
BY_FS = {name: name for name in ('ext4', 'overlay', 'hugetlbfs', 'efivarfs', 'vfat', 'ramfs', 'pstore', 'xfs', 'btrfs')}
BY_FS.update({fs: 'network' for fs in ('nfs', 'nfs4', 'cifs', 'smb3', 'smbfs', 'ceph', '9p', 'afs', 'glusterfs')})
BY_FS.update(tmpfs='tmpfs', devtmpfs='tmpfs', fuse='fuse', fuseblk='fuse')
OBSERVE_REASONS = frozenset(('daemon_boot_id', 'daemon_pid_identity', 'daemon_missing', 'daemon_service',
    'docker_socket', 'docker_socket_peer', 'daemon_changed', 'mountinfo_permission', 'mountinfo_missing',
    'mountinfo_shape', 'mountinfo_path', 'mountinfo_root', 'mount_escape', 'proc_hidden',
    'mount_layout_changed', 'mount_overlay_not_cleaned'))
PLATFORM_REASONS = frozenset(('su_engine_buildx', 'su_builder', 'su_storage_platform', 'su_filesystem_pin', 'su_runner_version'))


def fail(reason, known, default):
    if isinstance(reason, PermissionError):
        return 'permission'
    if isinstance(reason, SystemExit) and isinstance(reason.code, str):
        label = reason.code.removeprefix('pilot: ')
        if label in known:
            return label
    return default


def load(repo):
    env = dict(os.environ, GIT_NO_REPLACE_OBJECTS='1', GIT_NO_LAZY_FETCH='1', GIT_TERMINAL_PROMPT='0')
    env.pop('GH_TOKEN', None)
    env.pop('GITHUB_TOKEN', None)
    def blob(path, digest):
        data = subprocess.check_output(['git', '-C', str(repo), 'show', f'{BASE}:{path}'],
                                       env=env, stderr=subprocess.DEVNULL, timeout=10)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('source pin')
        return data
    pilot = ModuleType('locked_layout_pilot')
    exec(compile(blob(PILOT, PILOT_HASH), PILOT, 'exec'), pilot.__dict__)
    return pilot, json.loads(blob(PINS, PINS_HASH))


def family(mount, pseudo):
    if mount.source.startswith('/dev/loop') or mount.dev.startswith('7:'):
        return 'loop'
    if mount.fs in pseudo:
        return 'pseudo'
    if mount.fs.startswith('fuse.') or mount.fs.startswith('fuseblk.'):
        return 'fuse'
    return BY_FS.get(mount.fs, 'other')


def inventory(tables, pilot, block_size):
    mounts, limits = Counter(), Counter()
    groups = {'ext4': set(), 'tmpfs': set()}
    project_quota = set()
    floor_bytes = max(58 * pilot.GIB, 36 * pilot.GIB + pilot.BACKGROUND[0])
    floor_nodes = 825_000 + pilot.BACKGROUND[1]
    bad = False
    for view in VIEWS:
        for m in tables.get(view, {}).values():
            k = family(m, pilot.PSEUDO)
            state = 'ro' if not m.writable else 'rw'
            if m.writable and k == 'ext4' and 'prjquota' in m.super.split(','):
                state = 'rw_project_quota'
                project_quota.add(m.dev)
                bad = True
            mounts[view, k, state] += 1
            if not m.writable:
                continue
            if k in groups:
                groups[k].add(m.dev)
            elif k not in ('pseudo', 'overlay'):
                bad = True  # Unknown RW and loop RW both remain unsupported.
    known = {}
    conflict = groups['ext4'] & groups['tmpfs']
    if not groups['ext4'] or conflict:
        bad = True
    for m in sorted(tables['runner'].values(), key=lambda m: (len(m.path), m.path)):
        k = family(m, pilot.PSEUDO)
        if k in groups and m.dev in groups[k]:
            known.setdefault((k, m.dev), []).append(m)
    usable = {'ext4': set(), 'tmpfs': set()}
    for k, devices in groups.items():
        for dev in sorted(devices):
            if dev in conflict or dev in project_quota:
                limits[k, 'device_conflict' if dev in conflict else 'quota_unverified'] += 1
                continue
            outcome = 'alias_missing'
            for m in known.get((k, dev), ()):
                try:
                    sample = pilot.counters(m, block_size if k == 'ext4' else None)
                except PermissionError:
                    outcome = 'alias_permission'
                    continue
                except (OSError, ValueError, SystemExit) as exc:
                    outcome = fail(exc, ('su_filesystem_block', 'mount_counter'), 'alias_error')
                    break
                if sample is not None:
                    usable[k].add(dev)
                    free, _ = sample
                    outcome = 'finite_measured' if k == 'tmpfs' else (
                        'floor_pass' if free[0] >= floor_bytes and free[1] >= floor_nodes else 'floor_fail')
                    break
            limits[k, outcome] += 1
            if outcome not in ('floor_pass', 'finite_measured'):
                bad = True
    return mounts, limits, usable, bad


def metadata_ok(pilot, pins):
    if (pilot.docker('context', 'show') != 'default' or
            pilot.docker('context', 'inspect', 'default', '--format', '{{.Endpoints.docker.Host}}') != 'unix:///var/run/docker.sock'):
        return False  # Never ask a different context for server metadata.
    pilot.runner_layout(pins)  # read-only Docker info/version; no bootstrap
    return not pilot.docker('ps', '-aq') and pilot.docker('info', '--format', '{{.DockerRootDir}}') == '/var/lib/docker'


def device_anchors(pilot, paths):
    devices = []
    for path in paths:
        try:
            entry = path.stat()
            devices.append(pilot.device(entry) if stat.S_ISDIR(entry.st_mode) else None)
        except OSError:
            devices.append(None)
    return devices


def preflight(pilot, pins, paths):
    bad = False
    try:
        if not metadata_ok(pilot, pins):
            print('stage=preflight gate=metadata result=fail')
            bad = True
    except (OSError, subprocess.SubprocessError, ValueError, SystemExit) as exc:
        print(f'stage=preflight gate={fail(exc, PLATFORM_REASONS, "metadata_unavailable")} result=fail')
        bad = True
    try:
        tables, baseline = pilot.observe_mounts()
    except (OSError, subprocess.SubprocessError, ValueError, SystemExit) as exc:
        print(f'stage=preflight gate={fail(exc, OBSERVE_REASONS, "observation_unavailable")} result=fail')
        return False
    anchors = device_anchors(pilot, paths)
    counts, limits, usable, layout_bad = inventory(tables, pilot, pins['block_bytes'])
    for (view, k, state), n in sorted(counts.items()):
        print(f'stage=preflight view={view} family={k} state={state} count={n}')
    for (k, state), n in sorted(limits.items()):
        print(f'stage=preflight devices={k} state={state} count={n}')
    for kind, devices in usable.items():
        print(f'stage=preflight devices={kind} state=alias_usable count={len(devices)}')
    # Keep the pilot's anchor rule: only /tmp may be on a measured tmpfs.
    missing = sum(d not in usable['ext4'] and (p != Path('/tmp') or d not in usable['tmpfs'])
                  for p, d in zip(paths, anchors, strict=True))
    if missing:
        print(f'stage=preflight gate=anchors result=fail count={missing}')
        bad = True
    try:
        pilot.system_memory()  # verify readable RAM/swap counters, not a RAM-capacity claim
    except (OSError, ValueError, SystemExit) as exc:
        print(f'stage=preflight gate={fail(exc, ("memory_counter",), "memory_unavailable")} result=fail')
        bad = True
    try:
        pilot.observe_mounts(baseline, settled=True)
        if device_anchors(pilot, paths) != anchors:
            print('stage=preflight gate=anchors_changed result=fail')
            bad = True
    except (OSError, subprocess.SubprocessError, ValueError, SystemExit) as exc:
        print(f'stage=preflight gate={fail(exc, OBSERVE_REASONS, "recheck_unavailable")} result=fail')
        bad = True
    return not (bad or layout_bad)


def main(args):
    if (len(args) != 3 or any(not Path(arg).is_absolute() for arg in args) or sys.version_info < (3, 12) or
            sys.platform != 'linux' or platform.machine() != 'x86_64' or os.geteuid() == 0 or
            any(os.environ.get(k) for k in ('GH_TOKEN', 'GITHUB_TOKEN', 'DOCKER_CONTEXT', 'DOCKER_HOST', 'DOCKER_CONFIG', 'BUILDX_BUILDER'))):
        print('stage=preflight gate=local_scope result=fail')
        return False
    release = platform.freedesktop_os_release()
    if release.get('ID') != 'ubuntu' or release.get('VERSION_ID') != '24.04':
        print('stage=preflight gate=local_scope result=fail')
        return False
    repo, workspace, runner_tmp = map(Path, args)
    pilot, pins = load(repo)
    return preflight(pilot, pins, (workspace, runner_tmp, Path('/tmp'), Path('/var/lib/docker'), Path('/var/lib/containerd')))


if __name__ == '__main__':
    try:
        result = main(sys.argv[1:])
    except (OSError, KeyError, subprocess.SubprocessError, ValueError, SystemExit):
        print('stage=preflight gate=probe_unavailable result=fail')
        result = False
    print(f'preflight: {"LAYOUT_ONLY" if result else "INCOMPLETE"} backing=unproven bootstrap_bound=false')
    sys.exit(0 if result else 1)
