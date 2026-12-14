import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile

SERVICE_TREES = {
    'gateway': '00bd91726c500626e7500e7995f1c92156b96101',
    'worker': '2d44f6a6bb8e6c4e735b803d04a3e139c313311b',
}
BROWSER_PATHS = ('package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'frontend/package.json')


def need(ok):
    if not ok:
        raise ValueError('QC_NO_PDF_CONTEXT_REJECTED')


def contents(archive):
    files, directories = {}, set()
    dockerfile = None
    for member in archive:
        name = member.name.removeprefix('./')
        parts = name.split('/')
        need(name and all(p and p not in ('.', '..') and not p.startswith('.env') for p in parts))
        need(name not in files and name not in directories)
        if member.isdir():
            directories.add(name)
        else:
            need(member.isfile() and not member.issparse())
            with archive.extractfile(member) as fd:
                if name == 'Dockerfile':
                    need(member.size <= 64 * 1024)
                    dockerfile = fd.read()
                    digest = hashlib.sha256(dockerfile).hexdigest()
                else:
                    digest = hashlib.file_digest(fd, 'sha256').hexdigest()
                files[name] = (digest, member.mode & 0o111)
    implied = {str(parent) for name in files for parent in Path(name).parents if str(parent) != '.'}
    need(directories <= implied)
    return files, dockerfile


def service_recipe(original, bases):
    # Match repository and approved digest per role; never move or renumber a stage.
    mapping = {}
    for source, repositories in (
        (b'golang:1.27', (b'golang', b'docker.io/library/golang', b'registry-1.docker.io/library/golang')),
        (b'gcr.io/distroless/static-debian12:nonroot', (b'gcr.io/distroless/static-debian12',)),
    ):
        candidates = [base.encode() for base in bases if base.encode().partition(b'@')[0] in repositories]
        need(len(candidates) == 1)
        mapping[source] = candidates[0]
    need(set(mapping.values()) == {b.encode() for b in bases})
    return re.sub(rb'(?m)^(FROM[ \t]+)(\S+)', lambda m: m[1]+mapping.get(m[2],m[2]),original)


def check_dockerfile(raw, bases, target):
    known, external = set(), set()
    stages = 0
    need(raw is not None)
    for line in re.sub(r'\\\r?\n', ' ', raw.decode('utf-8')).splitlines():
        text = line.strip()
        need(not re.match(r'(?:#\s*(syntax|escape)\s*=|ONBUILD\b)', text, re.I))
        if re.match(r'FROM\b', text, re.I):
            stages += 1
            m = re.fullmatch(r'FROM\s+(\S+)(?:\s+AS\s+([a-z][a-z0-9-]*))?', text, re.I)
            need(m is not None)
            base, alias = m.groups()
            if base not in known:
                need(base in bases)
                external.add(base)
            if alias:
                need(alias not in known)
                known.add(alias)
        need(not re.match(r'ADD\b', text, re.I))
        if re.match(r'(COPY|RUN)\b', text, re.I):
            for ref in re.findall(r'(?:--from(?:=|\s+)|(?<=[,\s])from=)([^\s,]+)', text, re.I):
                need(ref in known)
    need(external == set(bases))
    if target=='browser':
        need(stages==1 and not known and bases[0].split('@',1)[0]=='mcr.microsoft.com/playwright')
    else:
        need(target in known)


def verify(policy, context_root, repo):
    for name, pin in policy['derivatives'].items():
        rev = pin['revision']
        need(re.fullmatch('[a-f0-9]{40}', rev) and name in (*SERVICE_TREES, 'browser'))
        if name == 'browser':
            cmd = ['git','-C',repo,'archive','--format=tar',rev,*BROWSER_PATHS]
        else:
            tree = subprocess.check_output(['git','-C',repo,'rev-parse',f'{rev}:backend-go'],text=True).strip()
            need(tree == SERVICE_TREES[name])
            cmd = ['git','-C',repo,'archive','--format=tar',tree]
        context = context_root/f'{name}.tar'
        need(context.is_file() and not context.is_symlink())
        with context.open('rb') as fd:
            need(hashlib.file_digest(fd,'sha256').hexdigest() == pin['contextSha256'])
            fd.seek(0)
            with tarfile.open(fileobj=fd,mode='r|*') as archive:
                actual, dockerfile = contents(archive)
        need(actual.pop('Dockerfile',('',))[0] == pin['dockerfileSha256'])
        check_dockerfile(dockerfile,pin['bases'],name)
        with subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as proc:
            with tarfile.open(fileobj=proc.stdout,mode='r|') as archive:
                expected,original = contents(archive)
            while proc.stdout.read(64 * 1024):
                pass
            need(proc.wait() == 0)
        if name in SERVICE_TREES:
            expected.pop('Dockerfile')
            need(dockerfile == service_recipe(original,pin['bases']))
        else:
            recipe = context_root.parent/'recipes'/'browser.Dockerfile'
            need(recipe.is_file() and not recipe.is_symlink() and dockerfile == recipe.read_bytes())
            for path in BROWSER_PATHS:
                baseline = subprocess.check_output(['git','-C',repo,'show',f'a271cb78ffd4484d569ff85c28c12e124b2a9d81:{path}'])
                need(expected[path][0] == hashlib.sha256(baseline).hexdigest())
        need(actual == expected)


if __name__ == '__main__':
    try:
        policy,root = sys.argv[1:]
        verify(json.loads(Path(policy).read_text()),Path(root),os.environ['GITHUB_WORKSPACE'])
    except Exception:
        raise SystemExit('QC_NO_PDF_CONTEXT_REJECTED') from None
