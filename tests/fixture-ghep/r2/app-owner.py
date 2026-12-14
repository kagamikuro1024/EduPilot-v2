"""Verify one app tree extracted by the GitHub Actions runner after pair verification."""

import hashlib
import json
import os
from pathlib import Path
import stat
import sys


def bits(mode, owner, group, uid, groups):
    return (mode >> (6 if owner == uid else 3 if group in groups else 0)) & 0o5


def verify(root, manifest, uid, groups):
    rows = {row['path']: row for row in json.loads(manifest.read_text())}
    runner = (os.getuid(), os.getgid())
    if runner[0] == 0 or uid == 0:
        raise ValueError('root is not an approved extractor or reader')
    if not stat.S_ISDIR(root.lstat().st_mode):
        raise ValueError('app root must be a real directory')
    root = root.resolve(strict=True)
    todo = [root]
    while todo:
        path = todo.pop()
        row = rows.pop(str(path.relative_to(root)))
        info = path.lstat()
        mode = stat.S_IMODE(info.st_mode)
        kind = row['kind']
        match = {'dir': stat.S_ISDIR, 'file': stat.S_ISREG, 'symlink': stat.S_ISLNK}[kind]
        if (not match(info.st_mode) or (info.st_uid, info.st_gid) != runner or mode != row['mode']
                or os.listxattr(path, follow_symlinks=False)):
            raise ValueError('extracted type, ownership, mode or xattrs do not match')
        if kind != 'dir' and info.st_nlink != 1:
            raise ValueError('linked inode in app tree')
        if kind == 'symlink':
            if (os.readlink(path) != row['link'] or info.st_size != len(os.fsencode(row['link']))
                    or not path.resolve(strict=True).is_relative_to(root)):
                raise ValueError('unsafe extracted link')
            # The symlink target and each traversed directory are checked as separate manifest rows.
            continue
        before = bits(row['mode'], row['uid'], row['gid'], uid, groups)
        after = bits(mode, *runner, uid, groups)
        required = 5 if kind == 'dir' else 4
        if before != after or after & required != required:
            raise ValueError('node access changed or runtime entry unreadable')
        if kind == 'dir':
            todo.extend(path.iterdir())
            continue
        with path.open('rb') as f:
            if info.st_size != row['bytes'] or 'sha256:' + hashlib.file_digest(f, 'sha256').hexdigest() != row['sha256']:
                raise ValueError('extracted file bytes differ')
    if rows:
        raise ValueError('missing extracted entries')


def prepare_cleanup(root):
    """Called only after Compose down. Make runner-owned directories removable, never follow links."""
    if not root.exists():
        return
    uid, dev = os.getuid(), root.lstat().st_dev
    todo = [root]
    while todo:
        path = todo.pop()
        info = path.lstat()
        if not stat.S_ISDIR(info.st_mode):
            continue
        if uid == 0 or info.st_uid != uid or info.st_dev != dev:
            raise ValueError('foreign directory in app cleanup')
        if not info.st_mode & stat.S_IWUSR:
            path.chmod(stat.S_IMODE(info.st_mode) | stat.S_IWUSR)
        todo.extend(path.iterdir())


if __name__ == '__main__':
    if sys.argv[1] == 'cleanup':
        prepare_cleanup(Path(sys.argv[2]))
    else:
        verify(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]), {int(g) for g in sys.argv[4:]})
