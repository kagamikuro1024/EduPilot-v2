"""Consumer seam for reviewed R3 jobs. No CLI, workflow, token, or pins bundled."""

from contextlib import contextmanager
import hashlib
import importlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

VERIFIER = 'ad946c7fd3e44f2b08369b3133e9241bf16df6ee'
ROLLBACK = '1316396521834e3ac8e1ec3de437eae7318d0557'
TARGET = '21581de814ebfbd8bb9df28a80d0e6d862f46b6c'
PAIR = 'sha256:c95a2aaafb81670f0d0e2aa687026f39b94b3b5b9a4b0a098a506f1c6f096237'
TOOLS = {
    'r2_fe_app_ro_accept': 'fd6c8819288a7917fa72a631c4a5964278d20d11f5b20f4cb55ed596f1994d9c',
    'r2_fe_app_ro': 'a8b1aab91d6b9e10c74ed53edb50b2fc2d2dc87afccfacfd41dc680548844d2c',
    'r2_fe_manifest': '53ad70cdc46966b2316e1789ce6b70064bfa1cecbc171a8f073181e87f82dd80',
}


def need(ok):
    if not ok:
        raise ValueError('QC_FE_R3_INPUT_REJECTED')


def read_pinned(path, sha):
    need(path.is_absolute() and path.resolve(strict=True) == path and path.is_file())
    need(re.fullmatch(r'[0-9a-f]{64}', sha))
    raw = path.read_bytes()
    need(hashlib.sha256(raw).hexdigest() == sha)
    return raw


def approval(path, sha, target, stamp, validate):
    """The independently approved P348 SHA and source stamp are required separately."""
    pins = json.loads(read_pinned(path, sha))
    validate(pins)
    need(pins['tag'] == 'qc-fe-app-ro-11.5-build-r3' and pins['overlay_sha'] != VERIFIER)
    need(target == TARGET)
    need(pins['target_sha'] == target and pins['rollback_sha'] == ROLLBACK and pins['pair_sha256'] == PAIR)
    need(set(stamp) == {'revision','pairSha256','appSha256','treeSha256','buildId'}
         and stamp['revision'] == target and stamp['pairSha256'] == pins['pair_sha256'])
    need(all(re.fullmatch(r'sha256:[0-9a-f]{64}', stamp[k]) for k in ('appSha256','treeSha256'))
         and re.fullmatch(r'[A-Za-z0-9_-]{1,127}', stamp['buildId']))
    return pins


def verifier(root):
    need(root.is_absolute() and root.resolve(strict=True) == root and not (root/'__pycache__').exists())
    clean = {k:v for k,v in os.environ.items() if k not in ('GH_TOKEN','GITHUB_TOKEN')}
    head = subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'], text=True,
                                   env=clean, stderr=subprocess.DEVNULL, timeout=5).strip()
    need(head == VERIFIER and not (TOOLS.keys() & sys.modules.keys()))
    for name, sha in TOOLS.items():
        read_pinned(root/(name+'.py'), sha)
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(root))
    try:
        return importlib.import_module('r2_fe_app_ro_accept'), importlib.import_module('r2_fe_app_ro')
    finally:
        sys.path.pop(0)


@contextmanager
def receive(root, scratch_parent, pins_path, pins_sha, target, stamp, token):
    """Verified input only; never bind the temporary bundle as a live container mount."""
    need(sys.version_info >= (3, 12) and os.environ.get('GITHUB_REPOSITORY') == 'kagamikuro1024/EduPilot-v2'
         and os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted'
         and os.environ.get('GITHUB_EVENT_NAME') == 'push' and os.environ.get('GITHUB_RUN_ATTEMPT') == '1'
         and not os.environ.get('GH_TOKEN') and not os.environ.get('GITHUB_TOKEN') and token)
    runner_temp = Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
    need(scratch_parent.resolve(strict=True) == scratch_parent and scratch_parent.is_relative_to(runner_temp))
    accept, verify = verifier(root)
    pins = approval(pins_path, pins_sha, target, stamp, accept.validate_pins)
    with tempfile.TemporaryDirectory(prefix='fe-r3-', dir=scratch_parent) as folder:
        work = Path(folder)
        try:
            accept.accept(pins, work, token)
            bundle = work/'bundle'
            app = bundle/'target'
            meta = json.loads((app/'provenance.json').read_bytes())
            need(verify.digest(app/'app.tar') == stamp['appSha256']
                 and verify.digest(app/'tree.json') == stamp['treeSha256']
                 and meta['build_id'] == stamp['buildId'])
        except Exception:
            raise ValueError('QC_FE_R3_ACCEPT_REJECTED') from None
        del token
        yield bundle
