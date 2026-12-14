"""Approved disposable Actions runner only; receive and use the FE app in one scratch."""
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

BROWSER_FILES = ('rig.ts','no-pdf-cases.json','no-pdf-case.ts','no-pdf-f1.spec.ts','no-pdf-f14.spec.ts',
                 'no-pdf-chat-threads.spec.ts','no-pdf.config.ts','no-pdf-report.ts','no-pdf-db-mailbox.mjs')

TOOLS = {
    'r2_fe_app_ro_accept.py': '4dc6eb3d5a82b8f1836c6aeba491a9c8e60abb3c214c1d0d2ea145ddc70995bc',
    'r2_fe_app_ro.py': 'a8b1aab91d6b9e10c74ed53edb50b2fc2d2dc87afccfacfd41dc680548844d2c',
    'r2_fe_manifest.py': '53ad70cdc46966b2316e1789ce6b70064bfa1cecbc171a8f073181e87f82dd80',
}


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def verified_modes(member, dest):
    safe = tarfile.data_filter(member, dest)
    return safe.replace(mode=member.mode & 0o777) if member.isfile() or member.isdir() else safe


@contextmanager
def checkpoint(measure, slug):
    if measure:
        guard = os.environ['QC_DISK_GUARD']
        need(Path(guard).is_absolute() and os.access(guard, os.X_OK), 'measure_guard')
        action = lambda edge: [guard,edge,slug]
    else:
        script = Path(__file__).resolve().with_name('no-pdf-space.py')
        state = Path(os.environ['RUNNER_TEMP'])/'no-pdf-space.json'
        action = lambda edge: [sys.executable,'-IB',str(script),edge,str(state)]
    subprocess.run(action('before'),check=True)
    try:
        yield
    except BaseException:
        subprocess.run(action('after'),check=False)
        raise
    else:
        subprocess.run(action('after'),check=True)


@contextmanager
def scratch_dir(parent):
    path = Path(tempfile.mkdtemp(prefix='qc-no-pdf-',dir=parent))
    try:
        yield path
    finally:
        if not (path/'.bound').exists():
            failing = sys.exc_info()[0] is not None
            try:
                shutil.rmtree(path)
            except OSError:
                if not failing:
                    raise


def run_stages(path, stage, teardown):
    bound = path/'.bound'
    try:
        for name in ('bootstrap','app','browser','test'):
            stage(name)
    finally:
        if bound.exists():  # bootstrap only claims a fresh project before the first write.
            failing = sys.exc_info()[0] is not None
            try:
                teardown()
                bound.unlink()
            except Exception:
                print('QC_NO_PDF_TEARDOWN_FAILED_SCRATCH_RETAINED',file=sys.stderr)
                if not failing:
                    raise


def main():
    env = os.environ
    need(sys.version_info >= (3, 12) and platform.system() == 'Linux' and platform.machine() == 'x86_64', 'platform')
    measure = sys.argv[1:] == ['measure']
    flags = {'GITHUB_ACTIONS':'true', 'GITHUB_EVENT_NAME':'push', 'GITHUB_REPOSITORY':'kagamikuro1024/EduPilot-v2',
             'RUNNER_ENVIRONMENT':'github-hosted', 'ImageOS':'ubuntu24'}
    if measure:
        flags.update(GITHUB_REF='refs/tags/qc-no-pdf-measure-11.5-r2', QC_CAPACITY_APPROVAL='no-pdf-measure-approved')
    else:
        flags.update(GITHUB_REF='refs/tags/qc-flows-no-pdf-11.5-r1', QC_NO_PDF_APPROVED='isolated-no-pdf-runner')
    need(all(env.get(k)==v for k,v in flags.items()), 'approval')
    if not measure:
        width, lane = sys.argv[1:]
        need(width in ('1440','375') and lane in ('main','expiry'), 'matrix')
        need('QC_F1_EXPIRY' not in env, 'unexpected inherited expiry flag')
        env['QC_F1_EXPIRY'] = '1' if lane == 'expiry' else '0'
    token = env.pop('GH_TOKEN')
    env.pop('GITHUB_TOKEN', None)
    need(token, 'token')
    tools = Path(env['QC_R2_TOOLS']).resolve(strict=True)
    head = subprocess.check_output(['git','-C',str(tools),'rev-parse','HEAD'],stderr=subprocess.DEVNULL,text=True).strip()
    need(head=='a635fe56df745d564bb559f4ef2ea7d53d84f9ba','verifier_head')
    for name, sha in TOOLS.items():
        path = tools / name
        need(not path.is_symlink() and hashlib.sha256(path.read_bytes()).hexdigest()==sha, 'accept_tool')
    root = Path(__file__).resolve().parent
    pins_path = Path(env['QC_FE_ACCEPT_PINS']).absolute()
    need(not pins_path.is_symlink() and not pins_path.resolve().is_relative_to(root), 'pins_path')
    raw = pins_path.read_bytes()
    need(hashlib.sha256(raw).hexdigest()==env['QC_FE_ACCEPT_PINS_SHA256'], 'pins_sha256')
    pins = json.loads(raw)
    need(pins['tag']=='qc-fe-app-ro-11.5-build-r2' and pins['overlay_sha']!=head,'producer_pin')
    lock_path = Path(env['QC_IMAGE_LOCK']).resolve(strict=True)
    lock_raw = lock_path.read_bytes()
    need(hashlib.sha256(lock_raw).hexdigest()==env['QC_IMAGE_LOCK_SHA256'],'image_lock_sha256')
    lock = json.loads(lock_raw)
    source_path = Path(env['QC_SOURCE_LOCK']).resolve(strict=True)
    need(lock['sourceStampSha256']=='sha256:'+hashlib.sha256(source_path.read_bytes()).hexdigest(), 'source_stamp')
    need(lock['feApp']['revision']==pins['target_sha'] and lock['feApp']['pairSha256']==pins['pair_sha256'],'pair_lock')
    tmp = Path(env['RUNNER_TEMP']).resolve(strict=True)
    need(not source_path.is_relative_to(root), 'source_path')
    if measure:
        parent = Path(env['QC_SCRATCH']).resolve(strict=True)
        need(parent.parent==tmp and parent.name.startswith('qc-measure-') and lock_path.parent==parent, 'measurement_scratch')
    else:
        parent = tmp
        out = Path(env['QC_EVIDENCE']).absolute()
        need(out.parent.resolve(strict=True)==tmp and re.fullmatch(r'[A-Za-z0-9_-]+',out.name), 'evidence_path')
        need((tmp/'no-pdf-space.json').is_file(), 'disk_baseline')
    sys.dont_write_bytecode = True
    sys.path.insert(0,str(tools))
    from r2_fe_app_ro_accept import accept
    from r2_fe_app_ro import digest
    env['QC_FE_ACCEPT_PINS'] = str(pins_path)
    if not measure:
        out.mkdir(mode=0o700)
    with scratch_dir(parent) as scratch:
        with checkpoint(measure,'accept-pair'):
            accept(pins,scratch,token)
        del token
        target = scratch/'bundle'/'target'
        app = scratch/'working'
        app.mkdir()
        # accept checked tar structure and tree within this private scratch. Keep native symlinks; the runner rechecks tree/build ID before mounting RO.
        with checkpoint(measure,'untar-target'):
            with tarfile.open(target/'app.tar','r:') as archive:
                archive.extractall(app,filter=verified_modes)
            meta = json.loads((target/'provenance.json').read_text())
            need(lock['feApp']==dict(revision=pins['target_sha'],pairSha256=pins['pair_sha256'],
                appSha256=digest(target/'app.tar'),treeSha256=digest(target/'tree.json'),buildId=meta['build_id']), 'fe_lock')
        if measure:
            return
        env['QC_FE_APP_DIR'] = str(app/'app')
        env['QC_FE_TREE'] = str(target/'tree.json')
        env['QC_NO_PDF_SCRATCH'] = str(scratch)
        env['TMPDIR'] = str(scratch)
        browser_fixture = scratch/'browser-fixture'
        browser_fixture.mkdir()
        browser_fixture.chmod(0o755)  # mkdir(mode) follows runner umask 077.
        # Không mount checkout, pins, .env, tar hay SQL vào browser. Không sao chép symlink.
        for filename in BROWSER_FILES:
            src = root/filename
            need(src.is_file() and not src.is_symlink(), 'browser_fixture')
            dst = browser_fixture/filename
            shutil.copyfile(src,dst)
            dst.chmod(0o444)
        env['QC_BROWSER_FIXTURE_DIR'] = str(browser_fixture)
        def runner(name):
            subprocess.run(['/bin/bash',str(root/'run-luong.sh'),'no-pdf',name,width],check=True)
        def stage(name):
            with checkpoint(False,name):
                runner(name)
        # Fresh services on a one-use runner only. The job never exports /app.
        fixture_files = ('seed.sql','rig.ts','no-pdf-case.ts','no-pdf-f1.spec.ts','no-pdf-f14.spec.ts',
                         'no-pdf-f1-expiry.sql','no-pdf-chat-threads.spec.ts','no-pdf.config.ts','no-pdf-report.ts','compose.luong.yml',
                         'run-luong.sh','Caddyfile.pdf','no-pdf-runner.py','guard-pdf.mjs','archive-evidence.mjs',
                         'chat-replay.json','no-pdf-cases.json','no-pdf-images.mjs','no-pdf-context.py','no-pdf-space.py',
                         'no-pdf-db-controller.py','no-pdf-db-mailbox.mjs','stage-no-pdf-images.sh')
        fixture_sources = ''.join(f'{name}:{digest(root/name)}\n' for name in fixture_files).encode()
        manifest=dict(profile='no-pdf',width=int(width),target=pins['target_sha'],rollback=pins['rollback_sha'],
                      pair=pins['pair_sha256'],imageLock=env['QC_IMAGE_LOCK_SHA256'],overlay=env['GITHUB_SHA'],
                      sourceStamp=lock['sourceStampSha256'],imageIds={name:image['imageId'] for name,image in lock['images'].items()},
                      fixture=hashlib.sha256(fixture_sources).hexdigest(),
                      run=int(env['GITHUB_RUN_ID']),attempt=int(env['GITHUB_RUN_ATTEMPT']))
        with (out/'run.json').open('x') as file:
            json.dump(manifest,file,sort_keys=True)
            file.write('\n')
        run_stages(scratch,stage,lambda: runner('teardown'))


if __name__ == '__main__':
    try:
        main()
    except subprocess.CalledProcessError as error:
        print('QC_NO_PDF_NOT_COMPLETE',file=sys.stderr)
        raise SystemExit(error.returncode if error.returncode > 0 else 128-error.returncode) from None
    except Exception:
        # Network errors can contain signed storage URLs; never print exception text.
        raise SystemExit('QC_NO_PDF_NOT_COMPLETE') from None
