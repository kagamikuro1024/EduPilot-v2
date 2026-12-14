"""Runner-local production OCI build; the only exported artifact is JSON evidence."""

import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
from time import monotonic


def sha(data):
    return "sha256:" + hashlib.sha256(data).hexdigest()


def inspect_oci(path):
    def blob(tar, desc):
        name = desc["digest"].replace(":", "/", 1)
        entry = tar.getmember("blobs/" + name)
        if not entry.isfile() or entry.size != desc["size"]:
            raise ValueError(f"bad OCI blob: {name}")
        return tar.extractfile(entry)

    def descriptor_json(tar, desc):
        with blob(tar, desc) as data:
            raw = data.read()
        if sha(raw) != desc["digest"]:
            raise ValueError("OCI descriptor digest mismatch")
        return json.loads(raw)

    with tarfile.open(path, "r:") as tar:
        (image,) = json.load(tar.extractfile("index.json"))["manifests"]
        manifest = descriptor_json(tar, image)
        config = descriptor_json(tar, manifest["config"])
        platform = f'{config["os"]}/{config["architecture"]}'
        if platform != "linux/amd64":
            raise ValueError(f"wrong platform: {platform}")
        layers = []
        for layer, diff_id in zip(manifest["layers"], config["rootfs"]["diff_ids"], strict=True):
            with blob(tar, layer) as raw:
                if "sha256:" + hashlib.file_digest(raw, "sha256").hexdigest() != layer["digest"]:
                    raise ValueError("compressed layer digest mismatch")
            digest = hashlib.sha256()
            size = 0
            with blob(tar, layer) as raw, gzip.GzipFile(fileobj=raw) as unpacked:
                for chunk in iter(lambda: unpacked.read(1024 * 1024), b""):
                    digest.update(chunk)
                    size += len(chunk)
            if "sha256:" + digest.hexdigest() != diff_id:
                raise ValueError("uncompressed layer digest mismatch")
            layers.append({"media_type": layer["mediaType"], "compressed_digest": layer["digest"],
                           "compressed_bytes": layer["size"], "diff_id": diff_id, "uncompressed_tar_bytes": size})
    return {"platform": platform, "manifest_digest": image["digest"],
            "image_config_digest": manifest["config"]["digest"], "oci_tar_bytes": path.stat().st_size,
            "layers": layers}


def filesystems_for(locations):
    filesystems = {}
    for label, path in locations.items():
        if not path.is_dir():
            raise SystemExit(f"Required filesystem unavailable: {label}")
        device = path.stat().st_dev
        if device not in filesystems:
            filesystems[device] = (path, {"locations": []})
        filesystems[device][1]["locations"].append(label)
    return filesystems


def sample(filesystems, floor_gib):
    for path, stats in filesystems.values():
        fs = os.statvfs(path)
        free = fs.f_bavail * fs.f_frsize
        stats.setdefault("before_available_bytes", free)
        stats["min_available_bytes"] = min(free, stats.get("min_available_bytes", free))
        stats["after_available_bytes"] = free
        if free < floor_gib * 1024**3:
            raise SystemExit(f"{','.join(stats['locations'])}: {free} bytes free, below {floor_gib} GiB")


def observed_base_digests(log, base_ref="node:24-alpine"):
    digests = sorted(set(re.findall(
        rf"(?m)^#\d+ \[[^\]\n]+\] FROM docker\.io/library/{base_ref}@(sha256:[0-9a-f]{{64}})(?=[ \t\r]|$)",
        log,
    )))
    if len(digests) != 1:
        raise SystemExit(f"Expected exactly one build base digest, observed {len(digests)}")
    return digests


def build(context, revision, tag, report, *, dockerfile=None, pinned_base=None, collect=None):
    def text(*args):
        return subprocess.check_output(args, text=True).strip()

    driver, root = text("docker", "info", "--format", "{{.Driver}}\n{{.DockerRootDir}}").splitlines()
    with tempfile.TemporaryDirectory(dir=report.parent) as scratch:
        scratch = Path(scratch)
        archive = scratch / "fe.oci.tar"
        log = scratch / "build.log"
        locations = {"workspace": context, "export": scratch, "docker_root": Path(root),
                     "containerd_default_root": Path("/var/lib/containerd")}
        filesystems = filesystems_for(locations)

        # One isolated builder, a local tag and OCI export only; no Docker load or registry push.
        builder = f"r2-{tag.split(':', 1)[1]}"
        sample(filesystems, 10)
        start = monotonic()
        subprocess.run(["docker", "buildx", "create", "--driver", "docker-container", "--name", builder],
                       check=True, stdout=subprocess.DEVNULL)
        try:
            sample(filesystems, 10)
            with log.open("wb") as out, subprocess.Popen([
                "docker", "buildx", "build", "--builder", builder, "--platform", "linux/amd64",
                "--file", str(dockerfile or context / "frontend/Dockerfile"), "--tag", tag, "--progress", "plain",
                "--provenance=false", "--sbom=false",
                "--output", f"type=oci,dest={archive},compression=gzip,force-compression=true", str(context),
            ], stdout=out, stderr=subprocess.STDOUT) as process:
                try:
                    while True:
                        sample(filesystems, 4)
                        try:
                            status = process.wait(timeout=0.5)
                            break
                        except subprocess.TimeoutExpired:
                            pass
                except BaseException:
                    process.terminate()
                    try:
                        process.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        process.kill()
                    raise
            sample(filesystems, 4)
            elapsed = monotonic() - start
            if status:
                raise SystemExit(f"Production OCI build failed (exit {status}); no image or log exported")
            base_digests = observed_base_digests(log.read_text(errors="replace"), r"node(?::latest)?" if pinned_base else "node:24-alpine")
            if pinned_base and base_digests != [pinned_base]:
                raise SystemExit("BuildKit FROM digest did not match the approved pin")
            result = inspect_oci(archive)
            result.update({
                "source_sha": revision, "oci_tag": tag, "python_version": sys.version.split()[0],
                "dockerfile_sha256": sha((context / "frontend/Dockerfile").read_bytes()),
                "lockfile_sha256": sha((context / "pnpm-lock.yaml").read_bytes()),
                "observed_base_digests": base_digests,
                "disk_sample": {
                    "build_and_oci_export_seconds": round(elapsed, 2), "interval_seconds": 0.5,
                    "preflight_floor_gib": 10, "abort_floor_gib": 4,
                    "filesystems": [stats | {"sampled_peak_growth_bytes":
                        stats["before_available_bytes"] - stats["min_available_bytes"]}
                        for _, stats in filesystems.values()],
                    "limits": "Sampled filesystem change, including runner background I/O; not a measured upper bound.",
                },
                "load_estimate": {
                    "runner_docker_driver": driver, "target_driver": None, "verified_load_peak_bytes": None,
                    "archive_plus_all_unpacked_tar_bytes": result["oci_tar_bytes"] + sum(
                        row["uncompressed_tar_bytes"] for row in result["layers"]),
                    "missing": ["target driver, importer and staging", "physical layer allocation and reuse on target",
                                "other retained images, union, volumes and background growth"],
                    "limits": "Logical no-dedup sizing only; not physical usage or an upper bound for load.",
                },
            })
            if collect:
                collect(archive, result, lambda: sample(filesystems, 4))
                sample(filesystems, 4)
                result["disk_sample"]["filesystems"] = [
                    stats | {"sampled_peak_growth_bytes": stats["before_available_bytes"] - stats["min_available_bytes"]}
                    for _, stats in filesystems.values()
                ]
        finally:
            subprocess.run(["docker", "buildx", "rm", "--force", builder], check=True, stdout=subprocess.DEVNULL)
    report.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    context, revision, tag, report = sys.argv[1:]
    build(Path(context), revision, tag, Path(report))
