"""Merge only Next static assets from two verified standalone /app trees."""
import filecmp
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile

EXTENSIONS = {'.js', '.mjs', '.css', '.map', '.woff', '.woff2', '.ttf', '.otf',
              '.svg', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.ico', '.gif', '.wasm'}


def raise_walk_error(error: OSError) -> None:
    raise error


def calendar_path(source: Path, build: str) -> str:
    dist = source.parent
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,127}', build) or (dist / 'BUILD_ID').read_text().strip() != build:
        raise ValueError('calendar BUILD_ID mismatch')
    route = dist / 'server/app/(app)/calendar/page/react-loadable-manifest.json'
    matches = set()
    for entry in json.loads(route.read_text()).values():
        for path in entry['files']:
            if not re.fullmatch(r'static/chunks/[A-Za-z0-9_.-]+\.js', path) or '..' in path:
                continue
            # The route has two dynamic entries. Count the real calendar export, not the demo or the shell.
            if re.search(rb'\[\s*"RealCalendar"\s*,\s*0\s*,', (dist / path).read_bytes()):
                matches.add(path.removeprefix('static/'))
    if len(matches) != 1:
        raise ValueError('expected one RealCalendar script in verified route manifest')
    return matches.pop()


def merge(root: Path, sources: list[tuple[str, Path]], builds: list[str]) -> None:
    shas = [sha for sha, _ in sources]
    if len(shas) != 2 or len(set(shas)) != 2 or not all(re.fullmatch(r'[0-9a-f]{40}', s) for s in shas):
        raise ValueError('expected two distinct full FE SHAs')
    entries: dict[str, tuple[Path, list[str]]] = {}
    calendar: dict[str, dict[str, str]] = {}
    for (sha, source), build in zip(sources, builds, strict=True):
        if source.is_symlink() or not source.is_dir():
            raise ValueError('missing static tree or symlink')
        files = 0
        for directory, dirs, names in os.walk(source, onerror=raise_walk_error):
            for name in dirs + names:
                if (Path(directory) / name).is_symlink():
                    raise ValueError('symlink in static tree')
            for name in names:
                path = Path(directory) / name
                key = path.relative_to(source).as_posix()
                if not path.is_file() or path.suffix.lower() not in EXTENSIONS:
                    raise ValueError(f'not a static asset: {key}')
                if key in entries:
                    original, origins = entries[key]
                    if not filecmp.cmp(original, path, shallow=False):
                        raise ValueError(f'static collision: {key}')
                    origins.append(sha)
                else:
                    entries[key] = (path, [sha])
                files += 1
        if not files:
            raise ValueError('empty static tree')
        lazy = calendar_path(source, build)
        if sha not in entries[lazy][1]:
            raise ValueError('calendar asset belongs to another build')
        calendar.setdefault(lazy, {})[sha] = build

    # Stage before rename: a directory/file collision or I/O error never publishes a partial tree.
    with tempfile.TemporaryDirectory(dir=root) as staging:
        tree = Path(staging) / 'static'
        manifest = {}
        for key, (source, origins) in sorted(entries.items()):
            dest = tree / key
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, dest)
            dest.chmod(0o644)
            with dest.open('rb') as data:
                manifest[key] = {'sha256': hashlib.file_digest(data, 'sha256').hexdigest(),
                                 'size': dest.stat().st_size, 'fe': origins}
                if key in calendar:
                    manifest[key]['calendar'] = calendar[key]
        # Host scratch has umask 077. Runtime's non-root `node` must traverse and read the bind.
        for directory, _, _ in os.walk(tree, onerror=raise_walk_error):
            Path(directory).chmod(0o755)
        if (root / 'static').exists() or (root / 'static').is_symlink():
            raise ValueError('static output already exists')
        tree.rename(root / 'static')
        (root / 'static.json').write_text(json.dumps(manifest, indent=2) + '\n')


if __name__ == '__main__':
    root, a, a_dir, b, b_dir, a_build, b_build = sys.argv[1:]
    merge(Path(root), [(a, Path(a_dir)), (b, Path(b_dir))], [a_build, b_build])
