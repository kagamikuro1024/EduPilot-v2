"""Build a reviewed public FE pair on an isolated runner; never load or publish images.

Outputs pair.json and target/{app.tar,tree.json,provenance.json}, likewise rollback.
Each tar contains one app/ root. The tree uses paths relative to that root ('.' = root).
`verify` reads the result without extracting it or reaching Docker/network.
"""

import argparse
from collections import deque
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import platform
import re
import struct
import subprocess
import sys
import tarfile
import tempfile
from uuid import uuid4

from r2_fe_manifest import build, sha

PUBLIC = "https://github.com/kagamikuro1024/EduPilot-v2"
BASE = "sha256:f20c179292581ef2924be1cd1ccbde34a37d485fe5fa4abeca0cb703c3b20b53"
# CI 49349847530, r2-fe-manifest-d60e1f72; report hash binds the ordered reference.
SAMPLE_SHA = "sha256:c617b6c02cc69467d0a03d24c450e869015084ac2e8fc5255af6c30eca45deea"
BASE_DIFF_IDS = (
    "sha256:f06a042ab2cdded37f93960b6115f8f9353d0fdb3648c09731744a180e847cd7",
    "sha256:d122419f47c315d3cc841f9ee7882a8e937ffe796d5549c3b9dc03a88136d840",
    "sha256:fd2d7c1efc3bd38b8174abaf256298a1b44bc67fd202454ca2d438a3e0edab05",
    "sha256:97b899d2ad14363cfee738e753159efbf226afe505cf528872927e56fb179b3b",
)
GIT_SHA = re.compile(r"[0-9a-f]{40}")
LAYER_SHA = re.compile(r"sha256:[0-9a-f]{64}")
BUILD_ID = "frontend/.next/BUILD_ID"
METADATA = {"atime", "ctime", "mtime", "path", "linkpath", "size", "uid", "gid", "uname", "gname"}
BLOCK = 4096


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as f:
        return "sha256:" + hashlib.file_digest(f, "sha256").hexdigest()


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, sort_keys=True, ensure_ascii=True) + "\n")


def base_diff_ids(report):
    layers = report["layers"]
    require(report["platform"] == "linux/amd64" and len(layers) == 8, "Unexpected FE runtime layer layout")
    ids = tuple(layer["diff_id"] for layer in layers)
    require(all(LAYER_SHA.fullmatch(d) for d in ids), "Invalid diffID")
    require(ids[:4] == BASE_DIFF_IDS, "Runtime base does not match all four approved diffIDs in order")
    return ids[:4]


def pinned_dockerfile(original):
    pattern = rb"(?m)^FROM node:24-alpine(?= AS build$|$)"
    stages = re.findall(rb"(?mi)^[ \t]*FROM[ \t]+[^\r\n]+", original)
    require(stages == [b"FROM node:24-alpine AS build", b"FROM node:24-alpine"], "Production Dockerfile changed FROM contract")
    new_ref = f"FROM docker.io/library/node@{BASE}".encode()
    result, count = re.subn(pattern, new_ref, original)
    require(count == 2 and result.replace(new_ref, b"FROM node:24-alpine") == original, "Only the two FROM refs may be changed")
    return result


def app_path(name):
    name = name.removeprefix("./").rstrip("/")
    parts = name.split("/")
    require(parts[0] == "app" and all(p not in {"", ".", ".."} for p in parts), "Path outside app/ or noncanonical")
    require(not any(p.startswith((".wh.", ".env")) or p in {".git", ".ssh", ".npmrc", ".netrc"} for p in parts[1:]), "Whiteout or private config in app tree")
    require(not any(ord(c) < 32 or c == "\\" for c in name), "Invalid character in path")
    return "/".join(parts[1:]) or "."


def describe(entry):
    require(set(entry.pax_headers) <= METADATA and not entry.sparse, "Unsupported archive metadata")
    require(0 <= entry.mode <= 0o777 and entry.uid >= 0 and entry.gid >= 0, "Unsupported mode or ownership")
    if entry.isdir():
        kind = "dir"
    elif entry.isfile():
        kind = "file"
    elif entry.issym():
        kind = "symlink"
    elif entry.islnk():
        raise ValueError("Hardlink not permitted in app artifact")
    else:
        raise ValueError("Unsupported app entry type")
    require(entry.size >= 0 and (kind == "file" or entry.size == 0), "Invalid entry size")
    row = {"path": app_path(entry.name), "kind": kind, "mode": entry.mode, "uid": entry.uid,
           "gid": entry.gid, "mtime": int(entry.mtime), "bytes": entry.size}
    if kind == "symlink":
        row["link"] = entry.linkname
    return row


def checked_layout(rows):
    require(rows.get(".", {}).get("kind") == "dir", "Missing app root")
    for path, row in rows.items():
        if path != ".":
            require(rows.get(str(PurePosixPath(path).parent), {}).get("kind") == "dir", f"Non-directory or missing parent: {path}")
        if row["kind"] == "symlink":
            cwd = list(PurePosixPath(path).parent.parts)
            pending = deque([row["link"]])
            hops = 0
            while pending:
                part = pending.popleft()
                if part in {"", "."}:
                    continue
                if part == "..":
                    require(cwd, f"Symlink escapes app/: {path}")
                    cwd.pop()
                    continue
                if "/" in part:
                    require(not part.startswith("/"), f"Absolute symlink: {path}")
                    pending.extendleft(reversed(part.split("/")))
                    continue
                node = "/".join([*cwd, part])
                require(node in rows, f"Dangling symlink: {path}")
                target = rows[node]
                if target["kind"] == "symlink":
                    hops += 1
                    require(hops <= 40, f"Symlink loop: {path}")
                    pending.appendleft(target["link"])
                    continue
                require(not pending or target["kind"] == "dir", f"Link walks through a file: {path}")
                cwd.append(part)
            require(row["link"] and not any(ord(c) < 32 or c == "\\" for c in row["link"]), f"Invalid link: {path}")
    for path, kind in [(BUILD_ID, "file"), ("frontend/server.js", "file"), ("frontend/.next/static", "dir"), ("frontend/public", "dir")]:
        require(rows.get(path, {}).get("kind") == kind, f"Incomplete standalone runtime: {path}")


def elf_interpreter(header):
    """Read ELF64 interpreter, if present. Native dependency resolution is a runner smoke gate."""
    if not header.startswith(b"\x7fELF"):
        return None
    require(header[4:6] == b"\x02\x01" and len(header) >= 64, "Unsupported ELF class or endianness")
    require(struct.unpack_from("<H", header, 18)[0] == 62, "ELF is not x86-64")
    start = struct.unpack_from("<Q", header, 32)[0]
    size, count = struct.unpack_from("<HH", header, 54)
    require(count == 0 or (size >= 56 and start + size * count <= len(header)), "Unsupported ELF program header layout")
    for i in range(count):
        off = start + i * size
        if struct.unpack_from("<I", header, off)[0] == 3:  # PT_INTERP
            pos = struct.unpack_from("<Q", header, off + 8)[0]
            length = struct.unpack_from("<Q", header, off + 32)[0]
            interpreter = header[pos:pos + length]
            require(interpreter == b"/lib/ld-musl-x86_64.so.1\0", "ELF interpreter is not from the approved Alpine base")
            return interpreter[:-1].decode()
    return ""


class HashingReader:
    def __init__(self, source):
        self.source = source
        self.hash = hashlib.sha256()
        self.prefix = bytearray()

    def read(self, size):
        data = self.source.read(size)
        self.hash.update(data)
        if len(self.prefix) < 8192:
            self.prefix.extend(data[:8192 - len(self.prefix)])
        return data

    def finish(self, row):
        row["sha256"] = "sha256:" + self.hash.hexdigest()
        interpreter = elf_interpreter(self.prefix)
        if interpreter is not None:
            row["elf_interpreter"] = interpreter
        if row["path"] == BUILD_ID:
            value = self.prefix.decode().strip()
            require(row["bytes"] <= 128 and re.fullmatch(r"[A-Za-z0-9_-]{1,127}", value), "Invalid Next BUILD_ID")
            return value
        return None


def header_for(row):
    name = "app" if row["path"] == "." else "app/" + row["path"]
    entry = tarfile.TarInfo(name)
    entry.type = {"dir": tarfile.DIRTYPE, "file": tarfile.REGTYPE, "symlink": tarfile.SYMTYPE}[row["kind"]]
    if entry.issym():
        entry.linkname = row["link"]
    entry.mode, entry.uid, entry.gid, entry.mtime, entry.size = (row[k] for k in ("mode", "uid", "gid", "mtime", "bytes"))
    return entry


def footprint(rows):
    def blocks(n):
        return (n + BLOCK - 1) // BLOCK

    block_count = 0
    for row in rows.values():
        kind = row["kind"]
        # Reserve one block for each name in its parent in addition to base directory blocks.
        block_count += row["path"] != "."
        block_count += {"dir": 1, "file": blocks(row["bytes"]), "symlink": blocks(len(os.fsencode(row.get("link", ""))))}[kind]
    return {"tree_inode_count": len(rows), "block_bytes": BLOCK, "modeled_tree_blocks": block_count,
            "modeled_tree_bytes": block_count * BLOCK,
            "limits": "4 KiB model plus directory-entry reserve; does not certify ext4 metadata, temp archives, union or shared-host growth."}


def pack_oci(oci_path, report, output, sample):
    base_diff_ids(report)
    rows = {}
    build_id = None
    with tarfile.open(oci_path, "r") as oci, tarfile.open(output, "w", format=tarfile.PAX_FORMAT) as app:
        for layer in report["layers"][4:]:
            blob = layer["compressed_digest"]
            require(LAYER_SHA.fullmatch(blob), "Invalid compressed layer digest")
            with tarfile.open(fileobj=oci.extractfile("blobs/sha256/" + blob[7:]), mode="r|gz") as data:
                for entry in data:
                    if entry.isdir() and entry.name in {".", "./"}:
                        continue
                    row = describe(entry)
                    path, kind = row["path"], row["kind"]
                    require(path not in rows or rows[path]["kind"] == kind == "dir", f"Unsupported layer replacement: {path}")
                    rows[path] = row
                    if kind == "file":
                        with data.extractfile(entry) as source:
                            reader = HashingReader(source)
                            app.addfile(header_for(row), reader)
                            build_id = reader.finish(row) or build_id
                    if len(rows) % 128 == 0:
                        sample()
        checked_layout(rows)
        for path in sorted(rows):
            if rows[path]["kind"] != "file":
                app.addfile(header_for(rows[path]))
    require(build_id, "Missing Next BUILD_ID content")
    sample()
    return rows, build_id


def inspect_app(path):
    rows = {}
    build_id = None
    with tarfile.open(path, "r|") as app:
        for entry in app:
            row = describe(entry)
            require(row["path"] not in rows, "Duplicate path in app tar")
            rows[row["path"]] = row
            if row["kind"] == "file":
                with app.extractfile(entry) as source:
                    reader = HashingReader(source)
                    while reader.read(1024 * 1024):
                        pass
                    build_id = reader.finish(row) or build_id
    checked_layout(rows)
    require(build_id, "Missing Next BUILD_ID content")
    return rows, build_id


def verify_bundle(path):
    meta = json.loads((path / "provenance.json").read_text())
    app, tree = path / "app.tar", path / "tree.json"
    base_diff_ids(meta)
    require(meta["observed_base_digests"] == [BASE] and meta["base_sample_sha256"] == SAMPLE_SHA, "Unexpected runtime provenance")
    require(digest(app) == meta["app_tar_sha256"] and app.stat().st_size == meta["app_tar_bytes"], "App tar digest/size mismatch")
    require(digest(tree) == meta["tree_sha256"], "Tree manifest digest mismatch")
    rows, build_id = inspect_app(app)
    require(json.loads(tree.read_text()) == [rows[key] for key in sorted(rows)], "Tar tree does not match manifest")
    require(build_id == meta["build_id"] and footprint(rows) == meta["footprint"], "BUILD_ID or footprint mismatch")
    return meta


def verify_pair(path, target, rollback, pair_digest):
    manifest = path / "pair.json"
    require(not manifest.is_symlink() and digest(manifest) == pair_digest, "Pair manifest digest mismatch")
    pair = json.loads(manifest.read_text())
    require(pair["format"] == "edupilot-r2-fe-app-ro-v1", "Unexpected pair format")
    for role, expected in [("target", target), ("rollback", rollback)]:
        here = path / role
        require(not here.is_symlink() and not any((here / f).is_symlink() for f in ("app.tar", "tree.json", "provenance.json")),
                "Unexpected symlink in artifact envelope")
        require(pair[role] == {"source_sha": expected, "provenance_sha256": digest(here / "provenance.json")}, f"Incorrect {role} pin")
        require(verify_bundle(here)["source_sha"] == expected, f"Unexpected {role} revision")
    return pair


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], stderr=subprocess.DEVNULL)


def require_public_origin(repo):
    origin = git(repo, "remote", "get-url", "origin").decode().removesuffix("\n")
    require(origin in (PUBLIC, PUBLIC + ".git"), "Not a public EduPilot source checkout")


def require_public_source(repo, revision, ref):
    require(ref.startswith("refs/remotes/origin/"), "Use an approved public origin ref")
    require(GIT_SHA.fullmatch(revision), "Source must pin a full Git SHA")
    try:
        tip = git(repo, "show-ref", "--verify", "--hash", ref).decode().strip()
        require(GIT_SHA.fullmatch(tip), "Origin ref must resolve to a full Git SHA")
        require(git(repo, "cat-file", "-t", revision) == b"commit\n", "Source SHA must name a commit")
        git(repo, "merge-base", "--is-ancestor", revision, tip)
    except subprocess.CalledProcessError:
        raise ValueError("Literal origin ref missing or source commit is not reachable from it") from None


def collect_revision(repo, revision, out, scratch):
    out.mkdir()
    context = scratch / "context"
    context.mkdir()
    with tempfile.TemporaryFile() as archive:
        subprocess.run(["git", "-C", str(repo), "archive", revision, ".dockerignore", "package.json",
                        "pnpm-workspace.yaml", "pnpm-lock.yaml", "frontend"], check=True, stdout=archive)
        archive.seek(0)
        with tarfile.open(fileobj=archive, mode="r:") as tar:
            for entry in tar:
                require(not any(p.startswith(".env") or p in {".npmrc", ".netrc", ".ssh"} for p in PurePosixPath(entry.name).parts),
                        "Private or ambient build input in tracked source")
            tar.extractall(context, filter="data")
    dockerfile = scratch / "Dockerfile"
    dockerfile.write_bytes(pinned_dockerfile((context / "frontend/Dockerfile").read_bytes()))

    def collect(archive, report, sample):
        app, tree = out / "app.tar", out / "tree.json"
        rows, build_id = pack_oci(archive, report, app, sample)
        write_json(tree, [rows[k] for k in sorted(rows)])
        report.pop("load_estimate")  # No load/import on the receiver.
        report.update({"base_sample_run": 49349847530, "base_sample_sha256": SAMPLE_SHA,
                       "build_dockerfile_sha256": digest(dockerfile),
                       "build_id": build_id, "app_tar_sha256": digest(app), "app_tar_bytes": app.stat().st_size,
                       "tree_sha256": digest(tree), "footprint": footprint(rows),
                       "public_config": "production, default same-origin API/blob, dev tools off"})

    build(context, revision, f"ep-r2-app:{uuid4().hex}", out / "provenance.json",
          dockerfile=dockerfile, pinned_base=BASE, collect=collect)


def build_pair(args):
    require(platform.system() == "Linux" and platform.machine() == "x86_64", "Use the approved isolated Linux/amd64 runner")
    out = args.output.resolve()
    require(out.parent.is_dir() and not out.exists(), "Output parent must exist; output directory must be new")
    with tempfile.TemporaryDirectory(dir=out.parent, prefix=".r2-fe-") as tmp:
        tmp = Path(tmp)
        config = tmp / "docker-config"
        config.mkdir()
        home = tmp / "home"
        home.mkdir()
        os.environ.clear()  # No host/user Git/Docker config, secrets, proxies or NEXT_PUBLIC_*.
        os.environ.update(PATH="/usr/local/bin:/usr/bin:/bin", HOME=str(home), DOCKER_CONFIG=str(config), TMPDIR=str(tmp),
                          GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null", GIT_NO_REPLACE_OBJECTS="1")
        require_public_origin(args.repo)
        publish = tmp / "pair"
        publish.mkdir()
        pair = {"format": "edupilot-r2-fe-app-ro-v1"}
        sources = [("target", args.target, args.target_ref), ("rollback", args.rollback, args.rollback_ref)]
        for _, revision, ref in sources:
            require_public_source(args.repo, revision, ref)
        for role, revision, _ in sources:
            with tempfile.TemporaryDirectory(dir=tmp, prefix="source-") as scratch:
                collect_revision(args.repo, revision, publish / role, Path(scratch))
            pair[role] = {"source_sha": revision, "provenance_sha256": digest(publish / role / "provenance.json")}
        write_json(publish / "pair.json", pair)
        pair_digest = digest(publish / "pair.json")
        verify_pair(publish, args.target, args.rollback, pair_digest)
        publish.rename(out)
    return pair | {"pair_sha256": pair_digest}


def main():
    require(sys.version_info >= (3, 12), "Python >= 3.12 required")
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("build-approved-pair")
    for arg in ("repo", "output"):
        run.add_argument("--" + arg, required=True, type=Path)
    for arg in ("target-ref", "rollback-ref"):
        run.add_argument("--" + arg, required=True)
    verify = sub.add_parser("verify")
    verify.add_argument("path", type=Path)
    verify.add_argument("--pair-sha256", required=True)
    for command in (run, verify):
        for arg in ("target", "rollback"):
            command.add_argument("--" + arg, required=True)
    args = parser.parse_args()
    if not (GIT_SHA.fullmatch(args.target) and GIT_SHA.fullmatch(args.rollback) and args.target != args.rollback):
        parser.error("two distinct, full lowercase Git SHAs are required")
    try:
        pair = build_pair(args) if args.command == "build-approved-pair" else verify_pair(
            args.path, args.target, args.rollback, args.pair_sha256)
    except (ValueError, KeyError, OSError, tarfile.TarError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"{exc}\n")
    print(json.dumps(pair, sort_keys=True))


if __name__ == "__main__":
    main()
