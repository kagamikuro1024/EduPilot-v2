"""No-PDF R3 staged handoff checks; no Docker, Actions, or workload entrypoint."""
import hashlib
import re
import subprocess

GIB = 1 << 30
R2 = '92b73b0c8f7cee6c173806ac93cc6ed0194e9156'
STEPS = ['verify-contexts', *(f'pull-{i:02d}' for i in range(1, 10)),
         'inspect-upstream', 'build-gateway', 'build-worker', 'build-browser',
         'runtime-lock', 'accept-pair', 'untar-target']
CONTEXTS = ('gateway', 'worker', 'browser')
WORKSPACE = ('package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'frontend/package.json')
SOURCES = ('runnerTemp','workspace','tmp','docker','containerd')


def need(ok):
    if not ok:
        raise ValueError('QC_NO_PDF_R3_STAGE_NOT_PROVEN')


def check_stamps(base, expected, target):
    need(base['feApp']['revision'] == R2 and expected['feApp']['revision'] == target != R2)
    for key in ('upstream','baseImages','goose'):
        need(base[key] == expected[key])
    need(set(base['derivatives']) == set(expected['derivatives']) == set(CONTEXTS))
    for role in CONTEXTS:
        old = base['derivatives'][role]
        need(expected['derivatives'][role] == (dict(old, revision=target) if role == 'browser' else old))


def public_diff(repo, base, expected, target, approved_diff, root):
    """Caller must have verified the independently pinned R2 baseline and R3 source stamp first."""
    check_stamps(base, expected, target)
    need(re.fullmatch(r'[0-9a-f]{40}', target) and re.fullmatch(r'[0-9a-f]{64}', approved_diff))
    def git(*args):
        return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.DEVNULL,timeout=10)
    patch = git('diff','--no-ext-diff','--no-color','--no-renames','--full-index','--binary', R2,target,'--','frontend',*WORKSPACE)
    need(patch and hashlib.sha256(patch).hexdigest() == approved_diff)
    for path in WORKSPACE:
        need(git('show',f'{R2}:{path}') == git('show',f'{target}:{path}'))
    for role in CONTEXTS:
        path = root/'contexts'/f'{role}.tar'
        need(path.resolve(strict=True) == path and path.is_file())
        with path.open('rb') as fd:
            need(hashlib.file_digest(fd,'sha256').hexdigest() == base['derivatives'][role]['contextSha256'])
    recipe = root/'recipes'/'browser.Dockerfile'
    need(recipe.resolve(strict=True) == recipe and recipe.is_file()
         and hashlib.sha256(recipe.read_bytes()).hexdigest() == base['derivatives']['browser']['dockerfileSha256'])


def budget(base, new):
    # zip+seven and expanded target can coexist. Do not offset growth in one group with shrinkage in the other.
    keys = {'bundleBytes','bundleInodes','treeBytes','treeInodes'}
    need(set(base) == set(new) == keys and all(type(v) is int and v>0 for obj in (base,new) for v in obj.values()))
    extra_b = sum(max(0,new[k]-base[k]) for k in ('bundleBytes','treeBytes'))
    extra_i = sum(max(0,new[k]-base[k]) for k in ('bundleInodes','treeInodes'))
    return (12*GIB+extra_b, 250_000+extra_i)


def before(initial, limits):
    staging_bytes, staging_inodes = limits
    need(initial[0] >= staging_bytes + 10*GIB and initial[1] >= staging_inodes + 150_000)


def measured(initial, samples, fresh, limits, device_ids, staging_exit, engine_pin, engine):
    """Input is the sampler's internal rows, not a count supplied by the browser.

    Caller attaches the same scratch and captures the local engine observation.
    This checks staging only. It does not authorize bootstrap.
    """
    before(initial,limits)
    need(len(device_ids)==5 and all(type(dev) is int and dev>0 for dev in device_ids)
         and len(set(device_ids))==1 and staging_exit==0)
    need(set(engine_pin)=={'version','buildx','storage','builder'} and engine==engine_pin
         and engine['builder']=='docker' and all(isinstance(v,str) and v for v in engine.values()))
    need(samples and tuple(samples[0][1:3])==('tick','-') and tuple(samples[-1][1:3])==('tick','-'))
    ticks, marks = [], []
    last = -1
    for t, phase, step, fs in samples:
        need(type(t) is int and t>last and len(fs)==1)
        last = t
        (free, inodes), = fs
        need(type(free) is type(inodes) is int and free>=10*GIB and inodes>=150_000
             and initial[0]-free<limits[0] and initial[1]-inodes<limits[1])
        if phase=='tick':
            need(step=='-')
            ticks.append(t)
        else:
            marks.append((phase,step))
    need(marks==[(edge,step) for step in STEPS for edge in ('before','after')]
         and len(ticks)>=2 and max(t2-t1 for t1,t2 in zip(ticks,ticks[1:]))<=2_000_000_000)
    need(fresh[0]>=max(10*GIB,4*GIB+4*GIB) and fresh[1]>=150_000
         and initial[0]-fresh[0]<limits[0] and initial[1]-fresh[1]<limits[1])


def stage_receipt(initial, samples, fresh, limits, paths, engine_pin, engine, staging_exit, fs_pin, baseline_at, fresh_at):
    """Filtered new measurement receipt. Called only by the staging parent, never by the browser."""
    need(set(paths)==set(SOURCES) and fs_pin=='ext4' and samples
         and 0<=samples[0][0]-baseline_at<=2_000_000_000
         and 0<=fresh_at-samples[-1][0]<=2_000_000_000)
    for dev,block,fstype in paths.values():
        need(type(dev) is int and dev>0 and block==4096 and fstype==fs_pin)
    need(engine.get('storage')=='overlay2' and engine.get('builder')=='docker'
         and all(re.fullmatch(r'v?[0-9]+\.[0-9]+\.[0-9]+',engine.get(key,'')) for key in ('version','buildx')))
    measured(initial,samples,fresh,limits,[paths[key][0] for key in SOURCES],staging_exit,engine_pin,engine)
    low_b,low_i=(min(a,b) for a,b in zip(initial,fresh,strict=True))
    ticks=0
    for _,edge,_,[(free,inodes)] in samples:
        ticks+=edge=='tick'
        low_b,low_i=min(low_b,free),min(low_i,inodes)
    return {'status':'sampled_only','stage':'untar-target','phases':len(STEPS),'ticks':ticks,
            'engine':engine['version'],'buildx':engine['buildx'],'storage':'overlay2','builder':'docker',
            'fs':fs_pin,'devices':1,'block':4096,'minBytes':low_b,'minInodes':low_i,
            'growthBytes':initial[0]-low_b,'growthInodes':initial[1]-low_i}
