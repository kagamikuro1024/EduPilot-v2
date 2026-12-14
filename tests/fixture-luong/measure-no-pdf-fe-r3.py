#!/usr/bin/python3 -B
"""Staging-only R3 job. No server, database, browser, or runtime entrypoint."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import selectors
import signal
import subprocess
import sys
import tarfile
import tempfile
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import no_pdf_r3_gate as gate
import r3_fe_consumer as fe

TAG = 'refs/tags/qc-no-pdf-measure-fe-11.5-r3'
APPROVAL = 'no-pdf-fe-r3-measure-approved'
EVENT = {'GITHUB_ACTIONS':'true','GITHUB_EVENT_NAME':'push','GITHUB_REPOSITORY':'kagamikuro1024/EduPilot-v2',
         'GITHUB_REF':TAG,'GITHUB_RUN_ATTEMPT':'1','RUNNER_ENVIRONMENT':'github-hosted','ImageOS':'ubuntu24',
         'RUNNER_ARCH':'X64','QC_R3_MEASURE_APPROVAL':APPROVAL}
STATE = 'QC_R3_DISK_STATE'


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def release(raw):
    match = re.fullmatch(r'(?:github\.com/docker/buildx[ \t]+)?v?(\d+\.\d+\.\d+)(?:[ \t]+[0-9a-f]{7,40})?',raw)
    need(match is not None,'buildx_release')
    return match[1]


def output(argv):
    # Small, bounded local metadata. Never propagate a mismatched value or stderr.
    with subprocess.Popen(argv,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as proc:
        try:
            until = time.monotonic()+5
            buf = bytearray()
            with selectors.DefaultSelector() as sel:
                sel.register(proc.stdout,selectors.EVENT_READ)
                while time.monotonic()<until and sel.select(max(0,until-time.monotonic())):
                    data = os.read(proc.stdout.fileno(),1025-len(buf))
                    if not data:
                        need(proc.wait(timeout=max(0,until-time.monotonic()))==0,'metadata_command')
                        return buf.decode('ascii').strip()
                    buf.extend(data)
                    need(len(buf)<=1024,'metadata_size')
            raise ValueError('metadata_timeout')
        finally:
            if proc.poll() is None:
                proc.kill()


def engine(pin):
    def docker(*cmd):
        return output(['docker',*cmd])
    need(docker('context','show')=='default' and docker('context','inspect','default','--format',
         '{{.Endpoints.docker.Host}}')=='unix:///var/run/docker.sock' and not docker('ps','-aq'), 'runner_docker')
    server = docker('version','--format','{{.Server.Version}}')
    buildx = release(docker('buildx','version'))
    storage = docker('info','--format','{{.Driver}}')
    need(server==pin['version'] and buildx==pin['buildx'] and storage==pin['storage'], 'engine_mismatch')
    root = docker('info','--format','{{.DockerRootDir}}')
    need(root=='/var/lib/docker','docker_root')
    # The pinned stage script verifies the builder (default, docker, running local node)
    # before its first checkpoint. No receipt if it fails.
    return dict(version=server,buildx=buildx,storage=storage,builder='docker'),root


def layout(roots, pin):
    found={}
    for role, path in roots.items():
        st = os.stat(path)
        fs = os.statvfs(path)
        typ = output(['findmnt','-n','-o','FSTYPE','-T',path])
        need(os.path.isdir(path) and typ==pin['filesystem'] and fs.f_frsize==pin['block'], 'filesystem_mismatch')
        found[role]=(st.st_dev,fs.f_frsize,typ)
    need(set(found)==set(gate.SOURCES) and len({v[0] for v in found.values()})==1, 'filesystem_devices')
    return found


def free(state):
    values=[]
    for role,path in state['roots'].items():
        fs=os.statvfs(path)
        need(os.stat(path).st_dev==state['paths'][role][0] and fs.f_frsize==4096 and fs.f_files>0, 'filesystem_changed')
        values.append((fs.f_bavail*fs.f_frsize,fs.f_favail))
    return (min(b for b,_ in values),min(i for _,i in values))


def sample(state, edge, slug):
    now=time.monotonic_ns()
    values=free(state)
    base=state['initial']; limits=state['limits']
    need(values[0]>=10*gate.GIB and values[1]>=150_000, 'floor_reached')
    need(all(a-b<c for a,b,c in zip(base,values,limits,strict=True)), 'staging_threshold')
    raw=(json.dumps([now,edge,slug,[values]],separators=(',',':'))+'\n').encode('ascii')
    with (Path(state['scratch'])/'ticks.jsonl').open('ab',buffering=0) as fp:
        need(fp.write(raw)==len(raw),'checkpoint_write')
    return now


def checkpoint(state, args):
    path=Path(state['scratch'])/'progress'
    index=int(path.read_text())
    need(0<=index<2*len(gate.STEPS) and args==[['before','after'][index%2],gate.STEPS[index//2]], 'checkpoint_order')
    sample(state,*args)
    path.write_text(str(index+1))


@contextmanager
def phase(state, slug):
    checkpoint(state,['before',slug])
    try:
        yield
    except BaseException:
        try:
            checkpoint(state,['after',slug])
        except Exception:
            pass  # Preserve the original failure; parent verdict still requires rc=0.
        raise
    else:
        checkpoint(state,['after',slug])


def pinned():
    workspace=Path(os.environ['GITHUB_WORKSPACE']).resolve(strict=True)
    pin_root=workspace/'qc-no-pdf-r3-pins'
    read=lambda name,key:json.loads(fe.read_pinned(pin_root/name,os.environ[key]))
    policy=read('measurement.json','QC_R3_MEASUREMENT_SHA256')
    stamp=read('sources.json','QC_R3_SOURCES_SHA256')
    return workspace,pin_root,policy,stamp


def received(scratch, policy):
    root=scratch/'bundle'
    need((scratch/'artifact.zip').is_file() and (scratch/'artifact.zip').stat().st_size==policy['zipBytes']
         and set(policy['bundleFileBytes'])=={'pair.json',*(f'{role}/{file}' for role in ('target','rollback') for file in ('app.tar','tree.json','provenance.json'))}
         and all((root/name).is_file() and (root/name).stat().st_size==size for name,size in policy['bundleFileBytes'].items()), 'bundle_bytes')
    return root/'target'


def accept_unpack(state):
    token=os.environ.pop('GH_TOKEN','')
    need(token and 'GITHUB_TOKEN' not in os.environ,'accept_token')
    workspace,pins,policy,stamp=pinned()
    accept,verify=fe.verifier(workspace/'r3-verifier/.github/scripts')
    req=fe.approval(pins/'accept-r3.json',os.environ['QC_R3_ACCEPT_SHA256'],fe.TARGET,stamp['feApp'],accept.validate_pins)
    scratch=Path(state['scratch'])
    lock=json.loads((scratch/'no-pdf-images.json').read_bytes())
    need(lock['sourceStampSha256']=='sha256:'+os.environ['QC_R3_SOURCES_SHA256'] and lock['feApp']==stamp['feApp'], 'fe_source_lock')
    with phase(state,'accept-pair'):
        accept.accept(req,scratch,token)
        del token
        target=received(scratch,policy)
        meta=json.loads((target/'provenance.json').read_bytes())
        need((verify.digest(target/'app.tar'),verify.digest(target/'tree.json'),meta['build_id'])==
             tuple(stamp['feApp'][k] for k in ('appSha256','treeSha256','buildId')), 'fe_app_identity')
    with phase(state,'untar-target'):
        working=scratch/'extracted'
        working.mkdir()
        def preserve(member,dest):
            safe=tarfile.data_filter(member,dest)
            return safe.replace(mode=member.mode & 0o777) if member.isfile() or member.isdir() else safe
        with tarfile.open(target/'app.tar','r:') as archive:
            archive.extractall(working,filter=preserve)
        app=working/'app'
        need(list(working.iterdir())==[app] and app.is_dir() and not app.is_symlink()
             and sum(1 for _ in working.rglob('*'))==policy['targetInodes']
             and (app/'frontend/.next/BUILD_ID').read_text().strip()==stamp['feApp']['buildId'], 'target_shape')


def drive(argv, env, state, last, deadline, code):
    now=time.monotonic_ns
    with subprocess.Popen(argv,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True) as proc:
        try:
            while True:
                need(now()<deadline,'stage_ttl')
                try:
                    rc=proc.wait(timeout=max(0,min(last+1_000_000_000,deadline)-now())/1e9)
                except subprocess.TimeoutExpired:
                    rc=None
                current=sample(state,'tick','-')
                need(current-last<=2_000_000_000,'sampling_gap')
                last=current
                if rc is not None:
                    need(rc==0,code)
                    return last
        finally:
            if proc.poll() is None:
                try:
                    os.killpg(proc.pid,signal.SIGTERM)
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid,signal.SIGKILL)
                    proc.wait(timeout=2)


def run():
    env=os.environ
    need(all(env.get(k)==v for k,v in EVENT.items()) and sys.platform=='linux' and os.uname().machine=='x86_64'
         and not any(env.get(k) for k in ('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_CONFIG','BUILDX_BUILDER','BUILDKIT_HOST',
                                         'QC_NO_PDF_APPROVED','QC_CAPACITY_APPROVAL','QC_CALIBRATION_APPROVAL')), 'not_approved')
    token=env.pop('GH_TOKEN','')
    env.pop('GITHUB_TOKEN',None)
    need(token,'accept_token')
    workspace,pins,policy,stamp=pinned()
    upstream=workspace/'qc-no-pdf-pins'
    have,docker_root=engine(policy['engine'])
    base=json.loads(fe.read_pinned(upstream/'no-pdf-sources.json',os.environ['QC_R2_SOURCE_SHA256']))
    gate.public_diff(workspace,base,stamp,fe.TARGET,policy['patchSha256'],upstream)
    root=Path(env['RUNNER_TEMP']).resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix='qc-measure-r3-',dir=root) as tmp:
        scratch=Path(tmp); temp=scratch/'tmp'; temp.mkdir()
        roots=dict(runnerTemp=str(root),workspace=str(workspace),tmp=str(temp),docker=docker_root,containerd='/var/lib/containerd')
        paths=layout(roots,policy)
        state=dict(roots=roots, paths=paths, scratch=tmp, limits=(policy['stagingBytes'],policy['stagingInodes']))
        baseline_at=time.monotonic_ns()
        state['initial']=free(state)
        gate.before(state['initial'],state['limits'])
        need(state['initial'][0]>=policy['initialBytes'] and state['initial'][1]>=policy['initialInodes'],'admission_floor')
        (scratch/'progress').write_text('0')
        settings=scratch/'disk.json'; settings.write_text(json.dumps(state))
        child=dict(env, TMPDIR=str(temp), QC_SCRATCH=tmp, QC_DISK_GUARD=str(Path(__file__).resolve()),
                   QC_LOCKED_BUILD_CONTEXTS=str(upstream/'contexts'), QC_SOURCE_LOCK=str(pins/'sources.json'),
                   QC_FE_ACCEPT_PINS=str(pins/'accept-r3.json'), QC_IMAGE_LOCK=str(scratch/'no-pdf-images.json'),
                   **{STATE:str(settings)})
        for sig in (signal.SIGINT,signal.SIGTERM,signal.SIGHUP):
            signal.signal(sig,cancel)
        last=sample(state,'tick','-')
        deadline=last+55*60*1_000_000_000
        try:
            last=drive(['/bin/bash',str(HERE/'stage-no-pdf-images.sh')],child,state,last,deadline,'stage_child')
            last=drive([sys.executable,'-IB',__file__,'accept-untar'],dict(child,GH_TOKEN=token),state,last,deadline,'accept_untar_child')
            del token
            received(scratch,policy)
            need((scratch/'extracted/app').is_dir(),'target_not_retained')
            final_paths=layout(roots,policy)
            need(final_paths==paths,'filesystem_changed')
            fresh=free(state)
            now=time.monotonic_ns()
            rows=sorted(json.loads(line) for line in (scratch/'ticks.jsonl').read_text().splitlines())
            need(int((scratch/'progress').read_text())==2*len(gate.STEPS),'checkpoint_count')
            print(json.dumps(gate.stage_receipt(state['initial'],rows,fresh,state['limits'],final_paths,
                                                policy['engine'],have,0,policy['filesystem'],baseline_at,now),sort_keys=True))
        except BaseException:
            progress=(scratch/'progress').read_text().strip()
            if progress.isdecimal() and 0<=int(progress)<=2*len(gate.STEPS):
                print(f'no-pdf measurement checkpoints={int(progress)}/{2*len(gate.STEPS)}',file=sys.stderr)
            raise


def cancel(*_):
    raise ValueError('cancelled')


if __name__=='__main__':
    try:
        args=sys.argv[1:]
        if STATE in os.environ:
            # Recheck approval in every entrypoint, including the exec inherited by the stage child.
            need(all(os.environ.get(k)==v for k,v in EVENT.items()),'not_approved')
            state=json.loads(Path(os.environ[STATE]).read_text())
            if args==['accept-untar']:
                accept_unpack(state)
            else:
                need('GH_TOKEN' not in os.environ and 'GITHUB_TOKEN' not in os.environ,'stage_token')
                checkpoint(state,args)
        else:
            need(not args,'unexpected_args')
            run()
    except Exception as exc:
        errors={'not_approved','engine_mismatch','buildx_release','metadata_command','metadata_size','metadata_timeout',
                'runner_docker','docker_root','filesystem_mismatch','filesystem_devices','filesystem_changed',
                'floor_reached','staging_threshold','admission_floor','stage_child','accept_untar_child','stage_ttl',
                'sampling_gap','checkpoint_count','cancelled','QC_NO_PDF_R3_STAGE_NOT_PROVEN'}
        diagnostic=exc.args[0] if type(exc) is ValueError and exc.args and isinstance(exc.args[0],str) else ''
        raise SystemExit('no-pdf R3 measure: '+(diagnostic if diagnostic in errors else 'evidence_rejected')) from None
