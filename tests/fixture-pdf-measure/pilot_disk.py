"""Disposable public runner pilot only. Sampled growth, not a storage quota."""
import json
import os
from pathlib import Path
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
MARKERS = [(edge, slug) for slug in STEPS for edge in ('before', 'after')]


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


def sample(config, phase, slug):
    free = read_free(config['paths'])
    growth = sum(max(0, initial[0] - free[int(dev)][0]) for dev, initial in config['initial'].items())
    low = min(size for size, _ in free.values())
    now = time.monotonic_ns()
    row = [now, phase, slug, growth, low, *free.values()]
    with open(config['samples'], 'a', encoding='ascii') as out:
        out.write(json.dumps(row) + '\n')
    check(growth < 42 * GIB and low >= 10 * GIB, 'stop threshold')
    return now


def guard(args):
    config = json.loads(Path(ENV['QC_PILOT_CONFIG']).read_text())
    progress = Path(config['progress'])
    index = int(progress.read_text())
    check(0 <= index < len(MARKERS) and tuple(args[:2]) == MARKERS[index]
          and args[2:] == (['cap'] if args[0] == 'before' else ['0']), 'missing or unordered checkpoint')
    sample(config, *args[:2])
    progress.write_text(str(index + 1))


def summarize(config):
    rows = [json.loads(line) for line in Path(config['samples']).read_text().splitlines()]
    ticks = [t for t, phase, *_ in rows if phase == 'tick']
    check(len(ticks) >= 2 and max(b - a for a, b in zip(ticks, ticks[1:])) <= 2_000_000_000,
          'sampler missing or delayed')
    check([(edge, slug) for _, edge, slug, *_ in rows if edge != 'tick'] == MARKERS, 'incomplete checkpoints')
    for _, _, _, growth, low, *values in rows:
        check(growth < 42 * GIB and low >= 10 * GIB and all(count > 0 for _, count in values),
              'sample outside pilot limits')
    print(f'pilot: sampled_only steps={len(STEPS)} ticks={len(ticks)} peak_growth_bytes={max(r[3] for r in rows)} min_free_bytes={min(r[4] for r in rows)}')
    for i, (base, inodes) in enumerate(config['initial'].values()):
        low = min(base, *(r[5+i][0] for r in rows))
        fewest = min(inodes, *(r[5+i][1] for r in rows))
        print(f'fs={i} initial_bytes={base} min_bytes={low} growth_bytes={base-low} initial_inodes={inodes} min_inodes={fewest}')
    start = None
    for i, (_, edge, slug, *_) in enumerate(rows):
        if edge == 'before':
            start = i
        elif edge == 'after':
            for fs, (base, count) in enumerate(rows[start][5:]):
                values = [r[5+fs] for r in rows[start:i+1]]
                print(f'phase={slug} fs={fs} growth_bytes={base-min(v[0] for v in values)} growth_inodes={count-min(v[1] for v in values)}')


def run(args):
    check(len(args) == 1 and Path(args[0]).is_absolute() and Path(args[0]).is_file(), 'expected one locked staging script')
    check(ENV.get('GITHUB_ACTIONS') == 'true' and ENV.get('GITHUB_EVENT_NAME') == 'push' and
          ENV.get('GITHUB_REPOSITORY') == 'kagamikuro1024/EduPilot-v2' and ENV.get('GITHUB_RUN_ATTEMPT') == '1' and
          ENV.get('GITHUB_REF') == 'refs/tags/qc-pdf-derivatives-11.5-r1' and
          ENV.get('RUNNER_ENVIRONMENT') == 'github-hosted' and ENV.get('ImageOS') == 'ubuntu24' and
          ENV.get('RUNNER_ARCH') == 'X64' and ENV.get('QC_CAPACITY_APPROVAL') == 'pdf-derivatives-approved', 'not approved')
    check(not any(ENV.get(k) for k in ('DOCKER_CONTEXT', 'DOCKER_HOST', 'DOCKER_CONFIG', 'BUILDX_BUILDER')),
          'unexpected Docker environment')
    docker_env = {k: v for k, v in ENV.items() if k not in ('GH_TOKEN', 'GITHUB_TOKEN')}
    def docker(*cmd):
        return subprocess.check_output(['docker', *cmd], env=docker_env, text=True,
                                       stderr=subprocess.DEVNULL, timeout=10).strip()
    check(docker('context', 'show') == 'default'
          and docker('context', 'inspect', 'default', '--format', '{{.Endpoints.docker.Host}}') == 'unix:///var/run/docker.sock'
          and not docker('ps', '-aq'), 'not a clean runner')
    root = docker('info', '--format', '{{.DockerRootDir}}')
    check(root == '/var/lib/docker', 'unexpected Docker root')
    paths = {}
    for path in (ENV['GITHUB_WORKSPACE'], ENV['RUNNER_TEMP'], '/tmp', root, '/var/lib/containerd'):
        check(os.path.isabs(path) and os.path.isdir(path), 'required filesystem unavailable')
        paths[path] = os.stat(path).st_dev
    initial = read_free(paths)
    check(min(size for size, _ in initial.values()) >= 58 * GIB, 'need 58 GiB on each distinct filesystem')
    with tempfile.TemporaryDirectory(prefix='qc-pilot-', dir=ENV['RUNNER_TEMP']) as child:
        measure(Path(args[0]), Path(child).resolve(), paths, initial)


def measure(stage, scratch, paths, initial):
    for name in ('inputs', 'out', 'tmp'):
        (scratch / name).mkdir()
    progress = scratch / 'progress'
    progress.write_text('0')
    config = dict(paths=paths, initial=initial, samples=str(scratch / 'out' / 'disk.jsonl'), progress=str(progress))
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
            check(now - last <= 2_000_000_000, 'sampling gap')
            last = now
            if status is not None:
                if status != 0:
                    index = int(progress.read_text())
                    check(0 <= index <= len(MARKERS), 'invalid progress')
                    print(f'pilot: child_exit={status} checkpoints={index}/{len(MARKERS)}', flush=True)
                    check(False, 'staging or measurement failed')
                break
    finally:
        if proc.poll() is None:
            try:
                os.killpg(proc.pid, signal.SIGTERM)
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()
    summarize(config)
    for name in ('runner.txt', 'derivatives.tsv'):
        print((scratch / 'out' / name).read_text(), end='')


if __name__ == '__main__':
    try:
        if 'QC_PILOT_CONFIG' in ENV:
            guard(sys.argv[1:])
        else:
            run(sys.argv[1:])
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        raise SystemExit('pilot: missing or invalid measurement') from None
