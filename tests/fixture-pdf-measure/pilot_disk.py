"""Disposable public runner pilot only. Sampled growth, not a storage quota."""
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
import time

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
# Entry reserve for writes outside the observed baseline windows, not a bound.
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


def limits(config, free, growth, baseline):
    low = min(size for size, _ in free.values())
    inodes = min(count for _, count in free.values())
    check(growth < 42 * GIB and low >= 10 * GIB, 'stop_threshold')
    if config.get('support'):
        check(inodes >= FLOOR_INODES, 'inode_floor')
    if baseline is not None:
        _, u_bytes, u_inodes = baseline
        check(u_bytes - low < 6 * GIB and u_inodes - inodes < 225_000
              and low > 12 * GIB and inodes > 225_000, 'u_stop_threshold')


def sample(config, phase, slug, enforce=True):
    free = read_free(config['paths'])
    now = time.monotonic_ns()
    u_file = Path(config['u_baseline'])
    if (phase, slug) == ('before', U_STEPS[0]):
        size, count = next(iter(free.values()))
        check(size >= 18 * GIB + BACKGROUND[0] and count >= 450_000 + BACKGROUND[1], 'u_entry_floor')
        pending = u_file.with_suffix('.tmp')
        pending.write_text(json.dumps([now, size, count]))
        pending.replace(u_file)
    baseline = json.loads(u_file.read_text()) if u_file.is_file() else None
    # Ignore a baseline published after this sample's read.
    if baseline and now < baseline[0]:
        baseline = None
    growth = sum(max(0, initial[0] - free[int(dev)][0]) for dev, initial in config['initial'].items())
    low = min(size for size, _ in free.values())
    row = [now, phase, slug, growth, low, *free.values()]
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
    u_start = None
    for t, edge, slug, growth, _, *values in rows:
        if (edge, slug) == ('before', U_STEPS[0]):
            u_start, u_base, u_count = t, *values[0]
        limits(config, dict(enumerate(values)), growth, (u_start, u_base, u_count) if u_start is not None else None)
    s_end = next(t for t, edge, slug, *_ in rows if (edge, slug) == ('after', 'untar-target'))
    s_rows = [row for row in rows if not su or row[0] <= s_end]
    result = [f'pilot: sampled_only steps={len(STEPS)} ticks={len(ticks)} peak_growth_bytes={max(r[3] for r in s_rows)} min_free_bytes={min(r[4] for r in s_rows)}']
    for i, (base, inodes) in enumerate(config['initial'].values()):
        low = min(base, *(r[5+i][0] for r in s_rows))
        fewest = min(inodes, *(r[5+i][1] for r in s_rows))
        result.append(f'fs={i} initial_bytes={base} min_bytes={low} growth_bytes={base-low} initial_inodes={inodes} min_inodes={fewest}')
    if su:
        u_rows = [row[5] for row in rows if row[0] >= u_start]
        low, fewest = min(v[0] for v in u_rows), min(v[1] for v in u_rows)
        result.append(f'U sampled_only pulls=5 initial_bytes={u_base} min_bytes={low} growth_bytes={u_base-low} '
                      f'initial_inodes={u_count} min_inodes={fewest} growth_inodes={u_count-fewest} cleanup=verified')
    start = None
    for i, (_, edge, slug, *_) in enumerate(rows):
        if edge == 'before':
            start = i
        elif edge == 'after':
            for fs, (base, count) in enumerate(rows[start][5:]):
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


def runner_layout(pins, paths):
    version = docker('version', '--format', '{{.Server.Version}}')
    buildx = re.fullmatch(r'github\.com/docker/buildx\s+v?([0-9]+\.[0-9]+\.[0-9]+)(?:\s+[0-9a-f]{7,40}(?:-dirty)?)?',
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
    mounts = set()
    roles = ('workspace', 'runnerTemp', 'tmp', 'docker', 'containerd', 'dockerSpool')
    for path in paths:
        fs = os.statvfs(path)
        mount = subprocess.check_output(['findmnt', '--target', path, '--noheadings', '--output', 'FSTYPE,MAJ:MIN'],
                                        text=True, stderr=subprocess.DEVNULL, timeout=10).split()
        check(len(mount) == 2 and mount[0] == pins['filesystem'] and re.fullmatch(r'\d+:\d+', mount[1])
              and fs.f_bsize == fs.f_frsize == pins['block_bytes'], 'su_filesystem_block')
        mounts.add(mount[1])
    check(len(paths) == len(roles) and len(set(paths.values())) == len(mounts) == 1, 'su_fs_layout')
    check(re.fullmatch(r'[0-9.]+', ENV.get('ImageVersion', '')) is not None, 'su_runner_version')
    return (f'S+U runner={ENV["ImageVersion"]} engine={version} buildx={buildx[1]} builder={pins["builder"]} '
            f'platform={pins["platform"]} storage={driver} fs={pins["filesystem"]} block={pins["block_bytes"]} '
            f'fs_id=0 roles={",".join(roles)}\n')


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
        paths[path] = os.stat(path).st_dev
    if su:
        spool = Path(root) / 'tmp'
        check(spool.is_dir() and spool.resolve(strict=True) == spool, 'su_docker_spool')
        paths[str(spool)] = spool.stat().st_dev
    initial = read_free(paths)
    check(min(size for size, _ in initial.values()) >= 58 * GIB, 'need 58 GiB on each distinct filesystem')
    if su:
        print(runner_layout(support_pins(), paths), end='', flush=True)
        initial = read_free(paths)
        check(min(size for size, _ in initial.values()) >= max(58 * GIB, 36 * GIB + BACKGROUND[0]) and
              min(count for _, count in initial.values()) >= 825_000 + BACKGROUND[1], 'su_entry_floor')
    with tempfile.TemporaryDirectory(prefix='qc-pilot-', dir=ENV['RUNNER_TEMP']) as child:
        report, last, config, baseline = measure(Path(args[0]), Path(child).resolve(), paths, initial, su)
    final = read_free(paths)
    if su:
        check(time.monotonic_ns() - last <= MAX_GAP_NS, 'su_cleanup_sample_gap')
        growth = sum(max(0, b - final[dev][0]) for dev, (b, _) in initial.items())
        limits(config, final, growth, baseline)
        free_bytes, free_inodes = next(iter(final.values()))
        print(f'cleanup fs=0 free_bytes={free_bytes} free_inodes={free_inodes}')
    print(report, end='')


def measure(stage, scratch, paths, initial, su):
    for name in ('inputs', 'out', 'tmp'):
        (scratch / name).mkdir()
    progress = scratch / 'progress'
    progress.write_text('0')
    config = dict(paths=paths, initial=initial, samples=str(scratch / 'out' / 'disk.jsonl'), progress=str(progress),
                  support=su, u_baseline=str(scratch / 'u-baseline.json'))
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
                    low = min(row[5][0] for row in rows if row[2] == 'stopping')
                    inodes = min(row[5][1] for row in rows if row[2] == 'stopping')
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
    return report + ''.join((scratch / 'out' / name).read_text() for name in logs), last, config, baseline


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
