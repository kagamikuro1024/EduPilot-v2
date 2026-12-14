"""Disposable public runner pilot only. Sampled growth, not a storage quota."""
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import socket
import stat
import struct
import subprocess
import sys
import tempfile
import time
from typing import NamedTuple

GIB = 1 << 30
ENV = os.environ
STEPS = (
    'accept-fe-pair', 'stage-gateway', 'stage-worker', 'stage-browser', 'stage-docling',
    'verify-fe-pair', 'pull-browser', 'pull-docling', 'pull-go', 'pull-node', 'pull-static',
    'gateway', 'worker', 'fe', 'browser', 'docling', 'untar-target',
)
SU_TAG = 'refs/tags/qc-pdf-derivatives-su-11.5-r1'
SUPPORT = ('mailpit', 'caddy', 'redis', 'minio', 'postgres')
U_STEPS = tuple(f'u-{name}' for name in SUPPORT)
FLOOR_INODES = 150_000
# Untouched headroom for writes outside the observed budgets, not a bound.
BACKGROUND = (GIB, 25_000)
MAX_GAP_NS = 2_000_000_000


def markers(config):
    steps = STEPS + (U_STEPS + ('u-cleanup',) if config.get('support') else ())
    return [(edge, slug) for slug in steps for edge in ('before', 'after')]


def check(ok, reason):
    if not ok:
        raise SystemExit('pilot: ' + reason)


def read_free(paths):
    free = {}
    for path, device in paths.items():
        check(os.stat(path).st_dev == device, 'filesystem changed')
        fs = os.statvfs(path)
        check(fs.f_files > 0 and fs.f_favail > 0, 'inode count unavailable or exhausted')
        free[device] = (fs.f_bavail * fs.f_frsize, fs.f_favail)
    return free


class Mount(NamedTuple):
    id: str
    parent: str
    dev: str
    root: str
    path: str
    options: str
    propagation: tuple
    fs: str
    source: str
    super: str

    @property
    def writable(self):
        return 'rw' in self.options.split(',') and 'rw' in self.super.split(',')


PSEUDO = frozenset(('proc', 'sysfs', 'cgroup', 'cgroup2', 'devpts', 'mqueue', 'securityfs',
                    'debugfs', 'tracefs', 'bpf', 'configfs', 'fusectl', 'autofs', 'binfmt_misc'))
MOUNTS_ESCAPE = {'040': ' ', '011': '\t', '012': '\n', '134': '\\'}
DAEMONS = ('dockerd', 'containerd', 'buildkitd')
DOCKER_SOCKET = '/run/docker.sock'


def unescape(value):
    def literal(match):
        code = match[1]
        check(code in MOUNTS_ESCAPE, 'mount_escape')
        return MOUNTS_ESCAPE[code]
    return re.sub(r'\\([0-7]{3})', literal, value)


def mounts(text):
    result = {}
    for line in text.split('\n'):
        if not line:
            continue
        head, sep, tail = line.partition(' - ')
        fields, rest = head.split(), tail.split()
        check(sep and len(fields) >= 6 and len(rest) == 3 and
              all(v.isdecimal() for v in fields[:2]) and re.fullmatch(r'\d+:\d+', fields[2]),
              'mountinfo_shape')
        m = Mount(*fields[:3], unescape(fields[3]), unescape(fields[4]), fields[5], tuple(fields[6:]),
                  rest[0], unescape(rest[1]), rest[2])
        check(m.root.startswith('/') and m.path.startswith('/') and m.id not in result, 'mountinfo_path')
        result[m.id] = m
    check(any(m.path == '/' for m in result.values()), 'mountinfo_root')
    return result


def covering(table, path):
    candidates = [m for m in table.values() if path == m.path or path.startswith(m.path.rstrip('/') + '/')]
    check(candidates, 'mount_unresolved')
    longest = max(len(m.path) for m in candidates)
    winner = [m for m in candidates if len(m.path) == longest]
    # Do not guess visibility through stacked mounts or a hidden shorter prefix.
    check(len(winner) == 1 and len({m.path for m in candidates}) == len(candidates), 'mount_stacked')
    return winner[0]


def overlay_path_device(proc, path):
    # mountinfo prints the supplied upper/work option, not a canonical kernel path.
    # Check each component in the owning PID's own root or fail on EPERM/symlinks.
    base = os.O_PATH | os.O_DIRECTORY
    fd = os.open(f'/proc/{proc}/root', base)
    try:
        for component in Path(path).parts[1:]:
            next_fd = os.open(component, base | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = next_fd
        return device(os.fstat(fd))
    finally:
        os.close(fd)


def device(s):
    return f'{os.major(s.st_dev)}:{os.minor(s.st_dev)}'


def layout_devices(tables, procs):
    disk, memory = set(), set()
    for role, table in tables.items():
        for m in table.values():
            check(not m.source.startswith('/dev/loop') and not m.dev.startswith('7:'), 'mount_loop')
            if not m.writable or m.fs in PSEUDO:
                continue
            if m.fs in ('tmpfs', 'devtmpfs'):
                memory.add(m.dev)
            elif m.fs == 'ext4':
                check('prjquota' not in m.super.split(','), 'mount_project_quota')
                disk.add(m.dev)
            elif m.fs == 'overlay':
                opts = {k: v for opt in m.super.split(',') if '=' in opt for k, v in [opt.split('=', 1)]}
                upper, work = (unescape(opts.get(key, '')) for key in ('upperdir', 'workdir'))
                check(all(os.path.isabs(p) and os.path.normpath(p) == p and '\\' not in p for p in (upper, work)),
                      'overlay_paths')
                u, w = covering(table, upper), covering(table, work)
                check(u.fs == w.fs == 'ext4' and u.dev == w.dev and u.writable and w.writable, 'overlay_backing')
                check(overlay_path_device(procs[role], upper) == overlay_path_device(procs[role], work) == u.dev,
                      'overlay_scope')
            else:
                check(False, 'mount_writable_unsupported')
    check(disk and not disk.intersection(memory), 'mount_device_conflict')
    return sorted(disk), sorted(memory)


def processes():
    result = {}
    for task in Path('/proc').iterdir():
        if not task.name.isdecimal():
            continue
        try:
            name = (task / 'comm').read_text().strip()
            if name not in DAEMONS:
                continue
            fields = (task / 'stat').read_text().rpartition(') ')[2].split()
        except (ProcessLookupError, FileNotFoundError):
            continue
        check(len(fields) > 19 and fields[19].isdecimal() and name not in result, 'daemon_pid_identity')
        result[name] = [int(task.name), int(fields[19])]
    check('dockerd' in result and 'containerd' in result, 'daemon_missing')
    return result


def unit_value(unit, property_name):
    return subprocess.check_output(['systemctl', 'show', '--value', f'--property={property_name}', unit],
                                   text=True, stderr=subprocess.DEVNULL, timeout=5).strip()


def socket_identity():
    sock = os.stat(DOCKER_SOCKET, follow_symlinks=False)
    context_sock = os.stat('/var/run/docker.sock')
    check(stat.S_ISSOCK(sock.st_mode) and sock.st_uid == 0 and
          (sock.st_dev, sock.st_ino) == (context_sock.st_dev, context_sock.st_ino), 'docker_socket')
    return sock.st_dev, sock.st_ino


def observe_mounts(expected=None, settled=False):
    boot = Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    check(re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', boot), 'daemon_boot_id')
    tasks = processes()
    sock = socket_identity()
    identity = {'boot': boot, 'tasks': tasks, 'socket': list(sock)}
    check(unit_value('docker.service', 'MainPID') == str(tasks['dockerd'][0]), 'daemon_service')
    if expected is None:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as peer:
            peer.settimeout(2)
            peer.connect(DOCKER_SOCKET)
            pid, uid, _ = struct.unpack('3i', peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
        check(uid == 0 and (pid == tasks['dockerd'][0] or
              (pid == 1 and unit_value('docker.socket', 'Triggers') == 'docker.service' and
               unit_value('docker.socket', 'Listen') == f'{DOCKER_SOCKET} (Stream)')), 'docker_socket_peer')
    else:
        check(identity == expected['identity'], 'daemon_changed')
    tables = {}
    procs = {'host': 1, 'runner': 'self', **{name: v[0] for name, v in sorted(tasks.items())}}
    for role, proc in procs.items():
        tables[role] = mounts(Path(f'/proc/{proc}/mountinfo').read_text(errors='surrogateescape'))
    for table in tables.values():
        for m in table.values():
            if m.fs == 'proc':
                check(not any(opt.startswith('hidepid=') and opt not in ('hidepid=off', 'hidepid=0')
                              for opt in m.super.split(',')), 'proc_hidden')
    check(processes() == tasks and sock == socket_identity(), 'daemon_changed')
    # Overlay mount lifetimes may differ across samples; only their resolved backing is allowed to vary.
    steady = {role: sorted((m for m in table.values() if m.fs != 'overlay'), key=lambda m: m.id)
              for role, table in tables.items()}
    fingerprint = hashlib.sha256(json.dumps(steady, sort_keys=True).encode('ascii')).hexdigest()
    overlays = {role: sorted(m for m in table.values() if m.fs == 'overlay') for role, table in tables.items()}
    lifetimes = hashlib.sha256(json.dumps(overlays, sort_keys=True).encode('ascii')).hexdigest()
    if expected is not None:
        check(fingerprint == expected['steady'], 'mount_layout_changed')
        if settled:
            check(lifetimes == expected['overlays'], 'mount_overlay_not_cleaned')
        lifetimes = expected['overlays']
    return tables, procs, {'identity': identity, 'steady': fingerprint, 'overlays': lifetimes}


def counters(mount, block_size=None):
    try:
        fd = os.open(mount.path, os.O_PATH | os.O_NOFOLLOW)
    except (PermissionError, FileNotFoundError):
        return None
    try:
        s = os.fstat(fd)
        fs = os.fstatvfs(fd)
    finally:
        os.close(fd)
    if device(s) != mount.dev or stat.S_ISLNK(s.st_mode):
        return None
    check(fs.f_blocks > 0 and fs.f_files > 0 and fs.f_frsize > 0 and
          0 <= fs.f_bavail <= fs.f_bfree <= fs.f_blocks and 0 <= fs.f_favail <= fs.f_ffree <= fs.f_files,
          'mount_counter')
    if block_size is not None:
        check(fs.f_bsize == fs.f_frsize == block_size, 'su_filesystem_block')
    return ((fs.f_bavail * fs.f_frsize, fs.f_favail),
            (fs.f_blocks * fs.f_frsize, fs.f_files, (fs.f_blocks - fs.f_bfree) * fs.f_frsize,
             fs.f_files - fs.f_ffree))


def system_memory():
    values = {}
    for line in Path('/proc/meminfo').read_text().splitlines():
        name, _, value = line.partition(':')
        if name in ('MemAvailable', 'SwapTotal', 'SwapFree'):
            n, unit = value.split()
            check(n.isdecimal() and unit == 'kB', 'memory_counter')
            values[name] = int(n) * 1024
    keys = ('MemAvailable', 'SwapTotal', 'SwapFree')
    check(set(values) == set(keys) and values['SwapFree'] <= values['SwapTotal'], 'memory_counter')
    return [values[k] for k in keys]


def read_layout(block_size, expected=None, settled=False):
    tables, procs, evidence = observe_mounts(expected, settled)
    disk, tmpfs = layout_devices(tables, procs)
    free, memory = {}, {}
    for devices, data, block in ((disk, free, block_size), (tmpfs, memory, None)):
        for dev in devices:
            for m in sorted(tables['runner'].values(), key=lambda m: (len(m.path), m.path)):
                if m.dev == dev and m.fs in ('ext4', 'devtmpfs', 'tmpfs'):
                    value = counters(m, block)
                    if value is not None:
                        data[dev] = value[0] if block else value[1]
                        break
            else:
                check(False, 'mount_no_accessible_alias')
    evidence['disk'] = disk
    evidence['tmp_limits'] = {dev: list(v[:2]) for dev, v in memory.items()}
    check(expected is None or evidence == expected, 'mount_counter_layout_changed')
    return free, {'tmpfs': memory, 'memory': system_memory()}, evidence


def growth_from(initial, free):
    check(initial.keys() == free.keys(), 'mount_device_changed')
    return tuple(sum(max(0, v[i] - free[dev][i]) for dev, v in initial.items()) for i in range(2))


def minima(free):
    return min(v[0] for v in free.values()), min(v[1] for v in free.values())


def limits(config, free, growth, baseline):
    low, inodes = minima(free)
    check(growth < 42 * GIB and low >= 10 * GIB, 'stop_threshold')
    if not config.get('support'):
        return
    check(inodes >= FLOOR_INODES, 'inode_floor')
    loss, nodes = growth_from(config['initial'] if baseline is None else baseline[1], free)
    if baseline is None:
        check(loss < 18 * GIB and nodes < 375_000, 's_stop_threshold')
    else:
        check(loss < 6 * GIB and nodes < 225_000 and low > 12 * GIB + BACKGROUND[0] and
              inodes > 225_000 + BACKGROUND[1], 'u_stop_threshold')


def read_observation(config, settled=False):
    if not config.get('support'):
        return {str(dev): v for dev, v in read_free(config['paths']).items()}, None
    for path, dev in config['paths'].items():
        check(device(os.stat(path)) == dev, 'su_anchor_device')
    free, ram, _ = read_layout(config['block_size'], config['layout'], settled)
    check(ram['memory'][1] == config['swap_total'], 'swap_layout_changed')
    return free, ram


def sample(config, phase, slug, enforce=True):
    now = time.monotonic_ns()
    u_entry = (phase, slug) == ('before', U_STEPS[0])
    free, memory = read_observation(config, u_entry or (phase, slug) == ('after', 'u-cleanup'))
    growth, _ = growth_from(config['initial'], free)
    u_file = Path(config['u_baseline'])
    if u_entry:
        size, count = minima(free)
        check(size >= 18 * GIB + BACKGROUND[0] and count >= 450_000 + BACKGROUND[1], 'u_entry_floor')
        limits(config, free, growth, None)
        pending = u_file.with_suffix('.tmp')
        pending.write_text(json.dumps([now, free]))
        pending.replace(u_file)
    baseline = json.loads(u_file.read_text()) if u_file.is_file() else None
    # A tick that started before the U marker must still honor the S budget.
    if baseline and now < baseline[0]:
        baseline = None
    row = [now, phase, slug, growth, minima(free)[0], *(free[dev] for dev in config['initial'])]
    if memory is not None:
        row.append(memory)
    with open(config['samples'], 'a', encoding='ascii') as out:
        out.write(json.dumps(row) + '\n')
    if enforce:
        limits(config, free, growth, baseline)
    return now


def guard(args):
    config = json.loads(Path(ENV['QC_PILOT_CONFIG']).read_text())
    progress = Path(config['progress'])
    index = int(progress.read_text())
    expected = markers(config)
    check(0 <= index < len(expected) and tuple(args[:2]) == expected[index]
          and args[2:] == (['cap'] if args[0] == 'before' else ['0']), 'missing or unordered checkpoint')
    sample(config, *args[:2])
    progress.write_text(str(index + 1))


def summarize(config, rows):
    rows = sorted(rows, key=lambda r: r[0])
    ticks = [t for t, phase, *_ in rows if phase == 'tick']
    check(len(ticks) >= 2 and max(b - a for a, b in zip(ticks, ticks[1:])) <= MAX_GAP_NS,
          'sampling_gap')
    check([(edge, slug) for _, edge, slug, *_ in rows if edge != 'tick'] == markers(config), 'incomplete_checkpoints')
    su = bool(config.get('support'))
    u_base = None
    nfs = len(config['initial'])
    for t, edge, slug, growth, _, *values in rows:
        free = dict(zip(config['initial'], values[:nfs], strict=True))
        limits(config, free, growth, u_base)
        if (edge, slug) == ('before', U_STEPS[0]):
            u_base = (t, free)
    s_end = next(t for t, edge, slug, *_ in rows if (edge, slug) == ('after', 'untar-target'))
    s_rows = [row for row in rows if not su or row[0] <= s_end]
    result = [f'pilot: sampled_only steps={len(STEPS)} ticks={len(ticks)} peak_growth_bytes={max(r[3] for r in s_rows)} min_free_bytes={min(r[4] for r in s_rows)}']
    for i, (base, inodes) in enumerate(config['initial'].values()):
        low = min(base, *(r[5+i][0] for r in s_rows))
        fewest = min(inodes, *(r[5+i][1] for r in s_rows))
        result.append(f'fs={i} initial_bytes={base} min_bytes={low} growth_bytes={base-low} initial_inodes={inodes} min_inodes={fewest}')
    if su:
        u_rows = [row[5:5+nfs] for row in rows if row[0] >= u_base[0]]
        u_growth = [growth_from(u_base[1], dict(zip(config['initial'], values, strict=True))) for values in u_rows]
        result.append(f'U sampled_only pulls=5 peak_positive_bytes={max(v[0] for v in u_growth)} '
                      f'peak_positive_inodes={max(v[1] for v in u_growth)} cleanup=verified')
        for i, (dev, (base, count)) in enumerate(u_base[1].items()):
            low, fewest = min(v[i][0] for v in u_rows), min(v[i][1] for v in u_rows)
            result.append(f'U fs={i} dev={dev} initial_bytes={base} min_bytes={low} initial_inodes={count} min_inodes={fewest}')
        ram = [row[-1] for row in rows]
        for i, (dev, (cap, inodes)) in enumerate(config['layout']['tmp_limits'].items()):
            result.append(f'tmpfs={i} dev={dev} capacity_bytes={cap} capacity_inodes={inodes} '
                          f'max_used_bytes={max(m["tmpfs"][dev][2] for m in ram)} '
                          f'max_used_inodes={max(m["tmpfs"][dev][3] for m in ram)}')
        result.append(f'ram min_available_bytes={min(m["memory"][0] for m in ram)} '
                      f'swap capacity_bytes={ram[0]["memory"][1]} '
                      f'max_used_bytes={max(m["memory"][1] - m["memory"][2] for m in ram)}')
    start = None
    for i, (_, edge, slug, *_) in enumerate(rows):
        if edge == 'before':
            start = i
        elif edge == 'after':
            for fs, (base, count) in enumerate(rows[start][5:5+nfs]):
                values = [r[5+fs] for r in rows[start:i+1]]
                result.append(f'phase={slug} fs={fs} growth_bytes={base-min(v[0] for v in values)} growth_inodes={count-min(v[1] for v in values)}')
    return '\n'.join(result) + '\n'


def docker(*cmd, timeout=10):
    env = {k: v for k, v in ENV.items() if k not in ('GH_TOKEN', 'GITHUB_TOKEN')}
    return subprocess.check_output(['docker', *cmd], env=env, text=True,
                                   stderr=subprocess.DEVNULL, timeout=timeout).strip()


def support_pins():
    path = Path(ENV['GITHUB_WORKSPACE']) / 'qc-pdf-measure-pins/support-su.json'
    raw = path.read_bytes()
    check(not path.is_symlink() and hashlib.sha256(raw).hexdigest() == ENV.get('QC_PDF_SU_PINS_SHA256'), 'su_pins')
    pins = json.loads(raw)
    check(tuple(row[0] for row in pins['support']) == SUPPORT
          and all(len(row) == 3 and re.fullmatch(r'registry-1\.docker\.io/[a-z0-9/_-]+@sha256:[0-9a-f]{64}', row[1])
                  and re.fullmatch(r'sha256:[0-9a-f]{64}', row[2]) for row in pins['support'])
          and len({row[1] for row in pins['support']}) == len({row[2] for row in pins['support']}) == 5,
          'su_support_shape')
    return pins


def runner_layout(pins):
    version = docker('version', '--format', '{{.Server.Version}}')
    buildx = re.fullmatch(r'github\.com/docker/buildx[ \t]+v?([0-9]+\.[0-9]+\.[0-9]+)(?:[ \t]+[0-9a-f]{7,40})?',
                         docker('buildx', 'version'))
    builder = docker('buildx', 'inspect', 'default')
    lines = [line.strip() for line in builder.splitlines() if line.strip()]
    check(version == pins['engine'] and buildx and buildx[1] == pins['buildx'], 'su_engine_buildx')
    check(lines and re.fullmatch(r'Name:\s+default', lines[0]) and not any(line.startswith('Error:') for line in lines)
          and [line.split() for line in lines if line.startswith('Driver:')] == [['Driver:', pins['builder']]],
          'su_builder')
    driver, arch = docker('info', '--format', '{{.Driver}} {{.Architecture}}').split()
    check(driver == pins['storage'] and arch == 'x86_64' and ENV.get('ImageOS') == pins['runner_os']
          and pins['platform'] == 'linux/amd64', 'su_storage_platform')
    check(pins['filesystem'] == 'ext4' and pins['block_bytes'] == 4096, 'su_filesystem_pin')
    check(re.fullmatch(r'[0-9.]+', ENV.get('ImageVersion', '')) is not None, 'su_runner_version')
    return (f'S+U runner={ENV["ImageVersion"]} engine={version} buildx={buildx[1]} builder={pins["builder"]} '
            f'platform={pins["platform"]} storage={driver} fs={pins["filesystem"]} block={pins["block_bytes"]} '
            'layout=observed_mountinfo spool_path=unverified\n')


def support():
    check(ENV.get('GITHUB_REF') == SU_TAG and not any(ENV.get(k) for k in ('GH_TOKEN', 'GITHUB_TOKEN')), 'su_scope')
    config = json.loads(Path(ENV['QC_PILOT_CONFIG']).read_text())
    check(config.get('support') and int(Path(config['progress']).read_text()) == 2 * len(STEPS), 'su_before_s_complete')
    pins = support_pins()
    check(not docker('ps', '-aq'), 'su_containers_present')
    before = set(docker('image', 'ls', '--quiet', '--all', '--no-trunc').splitlines())
    check(not before.intersection(row[2] for row in pins['support']), 'su_support_preexisting')
    deadline = time.monotonic() + 15 * 60

    def command(*cmd, timeout=10):
        remaining = deadline - time.monotonic()
        check(remaining > 0, 'su_deadline')
        return docker(*cmd, timeout=min(timeout, remaining))

    for name, ref, expected in pins['support']:
        guard(['before', f'u-{name}', 'cap'])
        command('pull', '--platform', 'linux/amd64', ref, timeout=120)
        observed = command('image', 'inspect', '--format', '{{.Os}}/{{.Architecture}} {{.Id}}', ref)
        check(observed == f'linux/amd64 {expected}', 'su_image_identity')
        guard(['after', f'u-{name}', '0'])
    # Each pull above reached a successful Docker response, not just a killed CLI.
    # Remove only these new digest references; a failed/aborted pull never reaches here.
    guard(['before', 'u-cleanup', 'cap'])
    for _, ref, _ in reversed(pins['support']):
        command('image', 'rm', '--no-prune', ref)
    after = set(command('image', 'ls', '--quiet', '--all', '--no-trunc').splitlines())
    check(after == before and not command('ps', '-aq'), 'su_cleanup')
    guard(['after', 'u-cleanup', '0'])
    (Path(ENV['QC_OUT']) / 'support.tsv').write_text(
        ''.join(f'support={name} child={ref.split("@", 1)[1]} config={image}\n' for name, ref, image in pins['support'])
    )


def run(args):
    check(len(args) == 1 and Path(args[0]).is_absolute() and Path(args[0]).is_file(), 'expected one locked staging script')
    check(ENV.get('GITHUB_ACTIONS') == 'true' and ENV.get('GITHUB_EVENT_NAME') == 'push' and
          ENV.get('GITHUB_REPOSITORY') == 'kagamikuro1024/EduPilot-v2' and ENV.get('GITHUB_RUN_ATTEMPT') == '1' and
          ENV.get('GITHUB_REF') in ('refs/tags/qc-pdf-derivatives-11.5-r1', SU_TAG) and
          ENV.get('RUNNER_ENVIRONMENT') == 'github-hosted' and ENV.get('ImageOS') == 'ubuntu24' and
          ENV.get('RUNNER_ARCH') == 'X64' and ENV.get('QC_CAPACITY_APPROVAL') == 'pdf-derivatives-approved', 'not approved')
    check(not any(ENV.get(k) for k in ('DOCKER_CONTEXT', 'DOCKER_HOST', 'DOCKER_CONFIG', 'BUILDX_BUILDER')),
          'unexpected Docker environment')
    su = ENV.get('GITHUB_REF') == SU_TAG
    check(docker('context', 'show') == 'default'
          and docker('context', 'inspect', 'default', '--format', '{{.Endpoints.docker.Host}}') == 'unix:///var/run/docker.sock'
          and not docker('ps', '-aq'), 'not a clean runner')
    root = docker('info', '--format', '{{.DockerRootDir}}')
    check(root == '/var/lib/docker', 'unexpected Docker root')
    paths = {}
    for path in (ENV['GITHUB_WORKSPACE'], ENV['RUNNER_TEMP'], '/tmp', root, '/var/lib/containerd'):
        check(os.path.isabs(path) and os.path.isdir(path), 'required filesystem unavailable')
        s = os.stat(path)
        paths[path] = device(s) if su else s.st_dev
    config = dict(paths=paths, support=su)
    if su:
        pins = support_pins()
        print(runner_layout(pins), end='', flush=True)
        initial, ram, layout = read_layout(pins['block_bytes'])
        check(all(dev in initial or (p == '/tmp' and dev in layout['tmp_limits'])
                  for p, dev in paths.items()), 'su_anchor_device')
        config.update(block_size=pins['block_bytes'], layout=layout, swap_total=ram['memory'][1])
        low, inodes = minima(initial)
        check(low >= max(58 * GIB, 36 * GIB + BACKGROUND[0]) and
              inodes >= 825_000 + BACKGROUND[1], 'su_entry_floor')
        print(f'layout ext4_devices={len(initial)} tmpfs_devices={len(layout["tmp_limits"])} '
              f'mountinfo_views={2 + len(layout["identity"]["tasks"])}', flush=True)
    else:
        initial = {str(dev): v for dev, v in read_free(paths).items()}
        check(min(size for size, _ in initial.values()) >= 58 * GIB, 'need 58 GiB on each distinct filesystem')
    config.update(initial=initial)
    with tempfile.TemporaryDirectory(prefix='qc-pilot-', dir=ENV['RUNNER_TEMP']) as child:
        report, last, baseline = measure(Path(args[0]), Path(child).resolve(), config)
    final, memory = read_observation(config, settled=True)
    if su:
        check(time.monotonic_ns() - last <= MAX_GAP_NS, 'su_cleanup_sample_gap')
        limits(config, final, growth_from(initial, final)[0], baseline)
        for i, (dev, (free_bytes, free_inodes)) in enumerate(final.items()):
            print(f'cleanup fs={i} dev={dev} free_bytes={free_bytes} free_inodes={free_inodes}')
        for i, (dev, (_, _, used, inodes)) in enumerate(memory['tmpfs'].items()):
            print(f'cleanup tmpfs={i} dev={dev} used_bytes={used} used_inodes={inodes}')
        available, capacity, remaining = memory['memory']
        print(f'cleanup ram_available_bytes={available} swap_used_bytes={capacity - remaining}')
    print(report, end='')


def measure(stage, scratch, config):
    su = config['support']
    for name in ('inputs', 'out', 'tmp'):
        (scratch / name).mkdir()
    progress = scratch / 'progress'
    progress.write_text('0')
    config.update(samples=str(scratch / 'out' / 'disk.jsonl'), progress=str(progress),
                  u_baseline=str(scratch / 'u-baseline.json'))
    settings = scratch / 'guard.json'
    settings.write_text(json.dumps(config))
    child = dict(ENV, QC_SCRATCH=str(scratch), QC_INPUTS=str(scratch / 'inputs'), QC_OUT=str(scratch / 'out'),
                 TMPDIR=str(scratch / 'tmp'), QC_CONTAINERD_ROOT='/var/lib/containerd', QC_PILOT_CONFIG=str(settings),
                 QC_DISK_GUARD=str(Path(__file__).with_name('pilot-scratch.sh')))
    def cancel(*_):
        raise SystemExit('pilot: cancelled')
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, cancel)
    last = sample(config, 'tick', '-')
    proc = subprocess.Popen(['/bin/bash', str(stage)], env=child, start_new_session=True)
    try:
        while True:
            try:
                status = proc.wait(timeout=max(0, 1 - (time.monotonic_ns() - last) / 1e9))
            except subprocess.TimeoutExpired:
                status = None
            now = sample(config, 'tick', '-')
            check(now - last <= MAX_GAP_NS, 'sampling_gap')
            last = now
            if status is not None:
                if status != 0:
                    index = int(progress.read_text())
                    count = len(markers(config))
                    check(0 <= index <= count, 'invalid_progress')
                    print(f'pilot: child_exit={status} checkpoints={index}/{count}', flush=True)
                    check(False, 'staging or measurement failed')
                break
    except BaseException:
        # Observe the finite cancellation tail, but never treat CLI death as daemon quiescence.
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            if su:
                tail = time.monotonic() + 2
                while time.monotonic() < tail:
                    try:
                        sample(config, 'tick', 'stopping', enforce=False)
                    except (OSError, ValueError, SystemExit):
                        break
                    time.sleep(min(1, max(0, tail - time.monotonic())))
                try:
                    sample(config, 'tick', 'stopping', enforce=False)
                    rows = [json.loads(line) for line in Path(config['samples']).read_text().splitlines()]
                    tail = [v for row in rows if row[2] == 'stopping' for v in row[5:5+len(config['initial'])]]
                    low, inodes = min(v[0] for v in tail), min(v[1] for v in tail)
                    print(f'cancellation_tail sampled_only min_free_bytes={low} min_free_inodes={inodes} daemon_stop=unconfirmed')
                except (OSError, ValueError, SystemExit):
                    print('cancellation_tail unavailable')
            else:
                try:
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    pass
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait(timeout=2)
        raise
    rows = [json.loads(line) for line in Path(config['samples']).read_text().splitlines()]
    report = summarize(config, rows)
    baseline = json.loads(Path(config['u_baseline']).read_text()) if su else None
    logs = ('runner.txt', 'derivatives.tsv', 'support.tsv') if su else ('runner.txt', 'derivatives.tsv')
    return report + ''.join((scratch / 'out' / name).read_text() for name in logs), last, baseline


if __name__ == '__main__':
    try:
        if 'QC_PILOT_CONFIG' not in ENV:
            run(sys.argv[1:])
        elif sys.argv[1:] == ['support']:
            support()
        else:
            guard(sys.argv[1:])
    except SystemExit:
        if ENV.get('GITHUB_REF') == SU_TAG and 'QC_PILOT_CONFIG' not in ENV:
            print('pilot: INCOMPLETE', flush=True)
        raise
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        if ENV.get('GITHUB_REF') == SU_TAG and 'QC_PILOT_CONFIG' not in ENV:
            print('pilot: INCOMPLETE', flush=True)
        raise SystemExit('pilot: missing_or_invalid_measurement') from None
