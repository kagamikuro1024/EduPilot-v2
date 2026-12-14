import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile

VERIFIER = 'ad946c7fd3e44f2b08369b3133e9241bf16df6ee'
ROLLBACK = '1316396521834e3ac8e1ec3de437eae7318d0557'
TOOLS = {
    'r2_fe_app_ro_accept.py': 'fd6c8819288a7917fa72a631c4a5964278d20d11f5b20f4cb55ed596f1994d9c',
    'r2_fe_app_ro.py': 'a8b1aab91d6b9e10c74ed53edb50b2fc2d2dc87afccfacfd41dc680548844d2c',
    'r2_fe_manifest.py': '53ad70cdc46966b2316e1789ce6b70064bfa1cecbc171a8f073181e87f82dd80',
}


def checked(path, pin):
    if not path.is_absolute() or path.is_symlink() or not path.is_file() or not re.fullmatch('[0-9a-f]{64}', pin):
        raise ValueError('input not locked')
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != pin:
        raise ValueError('hash mismatch')
    return raw


def verified_modes(member, dest):
    safe = tarfile.data_filter(member, dest)
    return safe.replace(mode=member.mode & 0o777) if member.isfile() or member.isdir() else safe


def handoff(accept, pins, scratch, token, build_id):
    guard = os.environ['QC_DISK_GUARD']
    stage = Path(__file__).resolve().with_name('stage-measure.sh')
    with tempfile.TemporaryDirectory(prefix='r2-app-accept-', dir=scratch) as child:
        child = Path(child)
        subprocess.run([guard, 'before', 'accept-fe-pair', 'cap'], check=True)
        accept(pins, child, token)
        subprocess.run([guard, 'after', 'accept-fe-pair', '0'], check=True)
        bundle = child / 'bundle'
        env = dict(os.environ, QC_VERIFIED_FE_PAIR_DIR=str(bundle))
        subprocess.run(['/bin/bash', str(stage)], env=env, check=True)
        # accept verified native modes, symlink targets, hashes, and both tar trees.
        # Measure the target while the bundle and all four built images still exist.
        working = child / 'working'
        working.mkdir(mode=0o700)
        subprocess.run([guard, 'before', 'untar-target', 'cap'], check=True)
        with tarfile.open(bundle / 'target' / 'app.tar', 'r:') as archive:
            archive.extractall(working, filter=verified_modes)
        captured = (working / 'app/frontend/.next/BUILD_ID').read_bytes().strip()
        if not re.fullmatch(rb'[A-Za-z0-9_-]{1,128}', captured) or captured.decode('ascii') != build_id:
            raise ValueError('unexpected BUILD_ID after extraction')
        subprocess.run([guard, 'after', 'untar-target', '0'], check=True)
        if os.environ.get('GITHUB_REF') == 'refs/tags/qc-pdf-derivatives-su-11.5-r1':
            subprocess.run([sys.executable, '-IB', str(stage.with_name('pilot_disk.py')), 'support'], check=True)


def main():
    token = os.environ.pop('GH_TOKEN')
    os.environ.pop('GITHUB_TOKEN', None)
    if not token or sys.version_info < (3, 12):
        raise ValueError('runner not ready')
    scratch = Path(os.environ['QC_SCRATCH'])
    config = Path(os.environ['QC_PILOT_CONFIG'])
    if (not scratch.is_absolute() or scratch.resolve(strict=True) != scratch or not scratch.is_dir()
            or scratch.parent != Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
            or not scratch.name.startswith('qc-pilot-') or config != scratch / 'guard.json' or not config.is_file()):
        raise ValueError('expected active pilot scratch')
    cli = Path(os.environ['QC_R2_VERIFY_CLI'])
    tools = cli.parent
    if cli.name != 'r2_fe_app_ro.py' or tools.resolve(strict=True) != tools:
        raise ValueError('expected verifier checkout')
    head = subprocess.check_output(['git', '-C', str(tools), 'rev-parse', 'HEAD'],
                                   stderr=subprocess.DEVNULL, text=True).strip()
    if head != VERIFIER:
        raise ValueError('verifier checkout mismatch')
    for name, digest in TOOLS.items():
        checked(tools / name, digest)
    pins = json.loads(checked(Path(os.environ['QC_FE_ACCEPT_PINS']), os.environ['QC_FE_ACCEPT_PINS_SHA256']))
    capacity = json.loads(checked(Path(os.environ['QC_CAPACITY_LOCK']), os.environ['QC_CAPACITY_LOCK_SHA256']))
    fe = capacity['images'][2]
    if (pins['tag'] != 'qc-fe-app-ro-11.5-build-r3' or pins['overlay_sha'] == VERIFIER
            or pins['target_sha'] != fe['revision'] or pins['rollback_sha'] != ROLLBACK):
        raise ValueError('wrong producer or target')
    sys.path.insert(0, str(tools))
    from r2_fe_app_ro_accept import accept, validate_pins
    validate_pins(pins)
    handoff(accept, pins, scratch, token, fe['build_id'])


if __name__ == '__main__':
    try:
        main()
    except Exception:
        # Never render an exception which could contain a signed artifact redirect.
        raise SystemExit('QC_PILOT_ACCEPT_OR_STAGE_FAILED') from None
