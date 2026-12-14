#!/usr/bin/python3 -I
"""No-PDF staging only. Sampled high-water marks, never a quota or runtime approval."""
import hashlib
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


def check(ok, reason):
    if not ok:
        raise SystemExit('no-pdf disk: ' + reason)


def read_free(paths):
    free = {}
    for path, device in paths.items():
        check(os.stat(path).st_dev == device, 'filesystem changed')
        fs = os.statvfs(path)
        check(fs.f_files > 0 and fs.f_favail > 0, 'inode count unavailable or exhausted')
        free[device] = [fs.f_bavail * fs.f_frsize, fs.f_favail]
    return list(free.values())


def setup(plan, roots):
    steps, budgets = plan['steps'], plan['budgetGiB']
    tail = ['inspect-upstream', 'build-gateway', 'build-worker', 'build-browser',
            'runtime-lock', 'accept-pair', 'untar-target']
    pulls = len(steps) - len(tail) - 1
    check(6 <= pulls <= 99 and steps == ['verify-contexts'] + [
        f'pull-{i:02d}' for i in range(1, pulls+1)] + tail, 'invalid stages')
    check(set(budgets) == {'runnerTemp', 'docker', 'containerd'} and
          all(type(v) is int and 0 < v <= 120 for v in budgets.values()), 'invalid budgets')
    paths, limits = {}, {}
    for role, path in roots.items():
        check(os.path.isabs(path) and os.path.isdir(path), 'missing filesystem')
        dev = paths[path] = os.stat(path).st_dev
        limits[dev] = limits.get(dev, 0) + budgets.get(role, 0) * GIB
    initial = read_free(paths)
    for (size, _), limit in zip(initial, limits.values(), strict=True):
        check(size >= 10 * GIB + limit, 'insufficient starting space')
    roles = [[role for role, path in roots.items() if paths[path] == dev] for dev in limits]
    return dict(paths=paths, roles=roles, limits=list(limits.values()), initial=initial, steps=steps)


def within(config, values):
    for (size, count), (base, _), limit in zip(values, config['initial'], config['limits'], strict=True):
        check(size >= 10 * GIB and count > 0 and (not limit or base - size < limit), 'stop threshold')


def sample(config, phase, slug):
    values = read_free(config['paths'])
    now = time.monotonic_ns()
    with open(config['samples'], 'a', encoding='ascii') as out:
        out.write(json.dumps([now, phase, slug, values]) + '\n')
    within(config, values)
    return now


def guard(args):
    config = json.loads(Path(ENV['QC_PILOT_CONFIG']).read_text())
    progress = Path(config['progress'])
    index = int(progress.read_text())
    check(index < 2 * len(config['steps']) and args == [['before', 'after'][index % 2], config['steps'][index // 2]],
          'missing or unordered checkpoint')
    sample(config, *args)
    progress.write_text(str(index + 1))


def report(config, success):
    rows = [json.loads(line) for line in Path(config['samples']).read_text().splitlines()]
    ticks = [t for t, phase, *_ in rows if phase == 'tick']
    for i, (initial, inodes) in enumerate(config['initial']):
        low = min(initial, *(r[3][i][0] for r in rows))
        fewest = min(inodes, *(r[3][i][1] for r in rows))
        roles = ','.join(config['roles'][i])
        print(f'fs={i} roles={roles} limit_bytes={config["limits"][i]} initial_bytes={initial} min_bytes={low} growth_bytes={initial-low} initial_inodes={inodes} min_inodes={fewest}')
    start = None
    for idx, (_, phase, slug, _) in enumerate(rows):
        if phase == 'before' and slug in config['steps']:
            start = idx
        elif phase == 'after' and start is not None and rows[start][2] == slug:
            for i, (base, count) in enumerate(rows[start][3]):
                values = [r[3][i] for r in rows[start:idx+1]]
                print(f'phase={config["steps"].index(slug)+1} fs={i} growth_bytes={base-min(v[0] for v in values)} growth_inodes={count-min(v[1] for v in values)}')
            start = None
    check(success, 'incomplete measurement')
    check(len(ticks) >= 2 and max(b-a for a,b in zip(ticks,ticks[1:])) <= 2_000_000_000, 'sampling gap')
    expected = [(phase, slug) for slug in config['steps'] for phase in ('before','after')]
    check([(phase, slug) for _,phase,slug,_ in rows if phase != 'tick'] == expected, 'incomplete checkpoints')
    for _, _, _, values in rows:
        within(config, values)
    print(f'no-pdf sampled_only steps={len(config["steps"])} ticks={len(ticks)}')


def run(args):
    expected = dict(GITHUB_ACTIONS='true', GITHUB_EVENT_NAME='push', GITHUB_REPOSITORY='kagamikuro1024/EduPilot-v2',
                    GITHUB_REF='refs/tags/qc-no-pdf-measure-11.5-r2', RUNNER_ENVIRONMENT='github-hosted',
                    ImageOS='ubuntu24', RUNNER_ARCH='X64', QC_CAPACITY_APPROVAL='no-pdf-measure-approved')
    check(all(ENV.get(k) == v for k,v in expected.items()), 'not approved')
    check(len(args) == 1 and Path(args[0]).is_absolute() and Path(args[0]).is_file(), 'locked stage script required')
    check(not any(ENV.get(k) for k in ('DOCKER_CONTEXT','DOCKER_HOST','DOCKER_CONFIG','BUILDX_BUILDER','QC_NO_PDF_APPROVED')), 'incompatible environment')
    raw = Path(ENV['QC_MEASURE_PLAN']).read_bytes()
    check(hashlib.sha256(raw).hexdigest() == ENV['QC_MEASURE_PLAN_SHA256'], 'unapproved plan')
    clean = {k:v for k,v in ENV.items() if k not in ('GH_TOKEN','GITHUB_TOKEN')}
    def docker(*cmd):
        return subprocess.check_output(['docker', *cmd], text=True, env=clean, stderr=subprocess.DEVNULL, timeout=10).strip()
    check(docker('context','show') == 'default' and docker('context','inspect','default','--format','{{.Endpoints.docker.Host}}') == 'unix:///var/run/docker.sock'
          and not docker('ps','-aq'), 'not a clean runner')
    config = setup(json.loads(raw), dict(runnerTemp=ENV['RUNNER_TEMP'], docker=docker('info','--format','{{.DockerRootDir}}'),
                                         containerd='/var/lib/containerd', workspace=ENV['GITHUB_WORKSPACE'], tmp='/tmp'))
    scratch = Path(tempfile.mkdtemp(prefix='qc-measure-', dir=ENV['RUNNER_TEMP'])).resolve()
    (scratch/'tmp').mkdir()
    (scratch/'progress').write_text('0')
    config.update(samples=str(scratch/'disk.jsonl'), progress=str(scratch/'progress'))
    settings = scratch/'guard.json'
    settings.write_text(json.dumps(config))
    child = dict(ENV, QC_SCRATCH=str(scratch), TMPDIR=str(scratch/'tmp'), QC_PILOT_CONFIG=str(settings),
                 QC_DISK_GUARD=str(Path(__file__).resolve()))
    def cancel(*_):
        raise SystemExit('no-pdf disk: cancelled')
    for sig in (signal.SIGTERM,signal.SIGINT,signal.SIGHUP):
        signal.signal(sig,cancel)
    last = sample(config,'tick','-')
    proc = subprocess.Popen(['/bin/bash',args[0]], env=child, start_new_session=True)
    ok = False
    try:
        while True:
            try:
                status = proc.wait(timeout=max(0,1-(time.monotonic_ns()-last)/1e9))
            except subprocess.TimeoutExpired:
                status = None
            now = sample(config,'tick','-')
            check(now-last <= 2_000_000_000, 'sampling gap')
            last = now
            if status is not None:
                ok = status == 0
                break
    finally:
        if proc.poll() is None:
            try:
                os.killpg(proc.pid,signal.SIGTERM)
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid,signal.SIGKILL)
                proc.wait()
        if not ok:
            try:
                index = int(Path(config['progress']).read_text())
            except (OSError, ValueError):
                index = -1
            if 0 <= index <= 2 * len(config['steps']):
                print(f'no-pdf child_exit={proc.returncode} checkpoints={index}/{2 * len(config["steps"])}', flush=True)
            else:
                print(f'no-pdf child_exit={proc.returncode} checkpoints=unavailable', flush=True)
        report(config,ok)


if __name__ == '__main__':
    try:
        (guard if 'QC_PILOT_CONFIG' in ENV else run)(sys.argv[1:])
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        raise SystemExit('no-pdf disk: missing or invalid evidence') from None
