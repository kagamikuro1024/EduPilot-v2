"""Accept only an out-of-band approved GitHub Actions artifact tuple. Never extract app.tar."""

from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import stat
import sys
import tempfile
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
import zipfile

from r2_fe_app_ro import GIT_SHA, LAYER_SHA, digest, require, verify_pair

REPO = "kagamikuro1024/EduPilot-v2"
BUILD_WORKFLOW = ".github/workflows/r2-fe-app-ro-build.yml"
BUILD_TAG = "qc-fe-app-ro-11.5-build-r1"
JOB = "build-public-app-pair"
ZIP_FILES = {"pair.json"} | {f"{role}/{file}" for role in ("target", "rollback") for file in ("app.tar", "tree.json", "provenance.json")}
ZIP_DIRS = {"target/", "rollback/"}
DISK_FLOOR = 4 * 1024**3


def validate_pins(pins):
    sha_keys = {"overlay_sha", "target_sha", "rollback_sha"}
    digest_keys = {"zip_sha256", "pair_sha256"}
    ids = {"run_id", "run_attempt", "job_id", "artifact_id"}
    require(set(pins) == {"repository", "workflow", "tag"} | sha_keys | digest_keys | ids, "Incomplete or unexpected approval tuple")
    require((pins["repository"], pins["workflow"], pins["tag"]) == (REPO, BUILD_WORKFLOW, BUILD_TAG), "Unexpected producer repository, workflow or tag")
    require(all(isinstance(pins[k], str) and GIT_SHA.fullmatch(pins[k]) for k in sha_keys), "Approval must pin full Git SHAs")
    require(pins["target_sha"] != pins["rollback_sha"], "Approval must pin distinct sources")
    require(all(isinstance(pins[k], str) and LAYER_SHA.fullmatch(pins[k]) for k in digest_keys), "Approval must pin ZIP and pair SHA-256")
    require(all(type(pins[k]) is int and pins[k] > 0 for k in ids), "Invalid approval ID or run attempt")


def require_fields(actual, expected, label):
    for key, value in expected.items():
        require(actual.get(key) == value, f"{label}: {key} differs from approved producer")


def validate_tag(tag, api, pins):
    obj = tag["object"]
    if obj["type"] == "tag":
        require(GIT_SHA.fullmatch(obj["sha"]), "Invalid annotated tag SHA")
        obj = api(f"git/tags/{obj['sha']}")["object"]
    require_fields(obj, {"type": "commit", "sha": pins["overlay_sha"]}, "Tag")


def validate_origin(pins, run, job, artifact):
    require_fields(run, {"id": pins["run_id"], "run_attempt": pins["run_attempt"], "head_sha": pins["overlay_sha"],
                         "head_branch": BUILD_TAG, "event": "push", "status": "completed", "conclusion": "success"}, "Run")
    require(run["path"] in {BUILD_WORKFLOW, f"{BUILD_WORKFLOW}@refs/tags/{BUILD_TAG}"}, "Wrong workflow path")
    for key in ("repository", "head_repository"):
        require_fields(run[key], {"full_name": REPO, "private": False}, "Public producer")
    require_fields(job, {"id": pins["job_id"], "run_id": pins["run_id"], "run_attempt": pins["run_attempt"],
                         "head_sha": pins["overlay_sha"], "name": JOB, "status": "completed", "conclusion": "success"}, "Job")
    require(any(step["name"] == "Upload immutable app pair" and step["conclusion"] == "success" for step in job["steps"]),
            "Producer job did not complete its immutable upload")
    require_fields(artifact, {"id": pins["artifact_id"], "digest": pins["zip_sha256"], "expired": False,
                              "name": f'r2-fe-app-ro-{pins["run_id"]}-{pins["run_attempt"]}'}, "Artifact")
    require_fields(artifact["workflow_run"], {"id": pins["run_id"], "head_sha": pins["overlay_sha"],
                                             "head_branch": BUILD_TAG, "repository_id": run["repository"]["id"],
                                             "head_repository_id": run["head_repository"]["id"]}, "Artifact source")
    started, created, completed = map(datetime.fromisoformat, (job["started_at"], artifact["created_at"], job["completed_at"]))
    require(started <= created <= completed, "Artifact was not created within the approved job")
    size = artifact["size_in_bytes"]
    require(type(size) is int and 0 < size <= DISK_FLOOR, "Invalid or oversized artifact")
    return size


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def download(opener, url, dest, expected_size, zip_sha):
    parsed = urlsplit(url)
    require(parsed.scheme == "https" and parsed.hostname and not parsed.username and not parsed.password, "Invalid signed download URL")
    require(shutil.disk_usage(dest.parent).free >= expected_size + DISK_FLOOR, "Insufficient disk for ZIP")
    size = 0
    # No Authorization header is sent to storage; only the signed URL authorizes the GET.
    with opener.open(url, timeout=90) as data, dest.open("xb") as output:
        while chunk := data.read(1024 * 1024):
            size += len(chunk)
            require(size <= expected_size, "ZIP is larger than approved artifact")
            output.write(chunk)
    require(size == expected_size and digest(dest) == zip_sha, "ZIP digest or byte count mismatch")


def unpack_zip(path, root):
    with zipfile.ZipFile(path) as zip:
        entries = zip.infolist()
        names = {entry.filename for entry in entries}
        require(len(names) == len(entries) and names - ZIP_DIRS == ZIP_FILES, "Unexpected or duplicate ZIP entries")
        total = 0
        for entry in entries:
            mode = stat.S_IFMT(entry.external_attr >> 16)
            allowed = (0, stat.S_IFDIR) if entry.filename in ZIP_DIRS else (0, stat.S_IFREG)
            require(mode in allowed and not (entry.flag_bits & 1) and entry.orig_filename == entry.filename,
                    "ZIP links, devices, altered names or encryption are not allowed")
            total += entry.file_size
        require(total <= DISK_FLOOR and shutil.disk_usage(root.parent).free >= total + DISK_FLOOR, "Insufficient disk for artifact contents")
        root.mkdir()
        for role in ("target", "rollback"):
            (root / role).mkdir()
        for name in sorted(ZIP_FILES):
            with zip.open(name) as source, (root / name).open("xb") as dest:
                shutil.copyfileobj(source, dest, 1024 * 1024)


def accept(pins, scratch, token):
    validate_pins(pins)
    opener = build_opener(NoRedirect())

    def request(path):
        return Request(f"https://api.github.com/repos/{REPO}/{path}", headers={
            "Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
        })

    def api(path):
        with opener.open(request(path), timeout=30) as response:
            return json.load(response)

    validate_tag(api(f"git/ref/tags/{BUILD_TAG}"), api, pins)
    run = api(f"actions/runs/{pins['run_id']}/attempts/{pins['run_attempt']}")
    job = api(f"actions/jobs/{pins['job_id']}")
    artifact = api(f"actions/artifacts/{pins['artifact_id']}")
    size = validate_origin(pins, run, job, artifact)
    try:
        opener.open(request(f"actions/artifacts/{pins['artifact_id']}/zip"), timeout=30).close()
    except HTTPError as e:
        with e:
            if e.code != 302:
                raise
            signed_url = e.headers["Location"]
    else:
        raise ValueError("Artifact endpoint did not provide a signed storage redirect")

    archive, unpacked = scratch / "artifact.zip", scratch / "bundle"
    download(opener, signed_url, archive, size, pins["zip_sha256"])
    unpack_zip(archive, unpacked)
    verify_pair(unpacked, pins["target_sha"], pins["rollback_sha"], pins["pair_sha256"])


def main():
    require(sys.version_info >= (3, 12), "Python >= 3.12 required")
    path, temp = map(Path, sys.argv[1:])
    try:
        pins = json.loads(path.read_text())
        token = os.environ.pop("GH_TOKEN")
        require(token, "Missing read-only workflow token")
        with tempfile.TemporaryDirectory(prefix="r2-app-accept-", dir=temp) as scratch:
            accept(pins, Path(scratch), token)
    except HTTPError as e:
        raise SystemExit(f"Artifact verification failed (HTTP {e.code}); nothing accepted") from None
    except URLError:
        raise SystemExit("Artifact verification failed (network error); nothing accepted") from None
    except (ValueError, TypeError, KeyError, OSError, zipfile.BadZipFile) as e:
        raise SystemExit(f"Artifact verification failed ({e}); nothing accepted") from None
    print(json.dumps({"accepted": pins}, sort_keys=True))


if __name__ == "__main__":
    main()
