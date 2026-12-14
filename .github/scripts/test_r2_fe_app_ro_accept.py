import copy
import io
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import URLError
import zipfile

import r2_fe_app_ro_accept as gate
from r2_fe_manifest import sha


OLD_TAGS = ("qc-fe-app-ro-11.5-build-r1", "qc-fe-app-ro-11.5-build-r2")


class Accept(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.addCleanup(self.scratch.cleanup)
        self.root = Path(self.scratch.name)
        self.pins = {"repository": gate.REPO, "workflow": gate.BUILD_WORKFLOW, "tag": gate.BUILD_TAG,
                     "overlay_sha": "a" * 40, "target_sha": "b" * 40, "rollback_sha": "c" * 40,
                     "zip_sha256": "sha256:" + "d" * 64, "pair_sha256": "sha256:" + "e" * 64,
                     "run_id": 50, "run_attempt": 2, "job_id": 17, "artifact_id": 31}
        repo = {"id": 19, "full_name": gate.REPO, "private": False}
        self.run_data = {"id": 50, "run_attempt": 2, "head_sha": "a" * 40, "path": gate.BUILD_WORKFLOW,
                         "head_branch": gate.BUILD_TAG, "event": "push", "repository": repo, "head_repository": repo,
                         "status": "completed", "conclusion": "success"}
        self.job = {"id": 17, "run_id": 50, "run_attempt": 2, "head_sha": "a" * 40, "name": gate.JOB,
                    "status": "completed", "conclusion": "success", "started_at": "2026-12-15T01:00:00Z",
                    "completed_at": "2026-12-15T01:05:00Z", "steps": [
                        {"name": "Upload immutable app pair", "conclusion": "success"},
                    ]}
        self.art = {"id": 31, "digest": self.pins["zip_sha256"], "name": "r2-fe-app-ro-50-2", "expired": False,
                    "size_in_bytes": 88, "created_at": "2026-12-15T01:04:58Z", "workflow_run": {
                        "id": 50, "head_sha": "a" * 40, "head_branch": gate.BUILD_TAG,
                        "repository_id": 19, "head_repository_id": 19,
                    }}

    def test_checks_exact_tuple_and_separate_producer_attempt(self):
        gate.validate_pins(self.pins)
        self.assertEqual(gate.validate_origin(self.pins, self.run_data, self.job, self.art), 88)
        for who, key, wrong in [
            (0, "run_attempt", 1), (0, "path", ".github/workflows/something.yml"), (0, "head_branch", "main"),
            *((0, "head_branch", tag) for tag in OLD_TAGS),
            (1, "id", 16), (1, "run_attempt", 1), (1, "head_sha", "1" * 40), (1, "steps", []),
            (2, "id", 30), (2, "digest", "sha256:" + "0" * 64), (2, "expired", True),
            (2, "created_at", "2026-12-15T02:00:00Z"), (2, "name", "r2-fe-app-ro-50-1"),
        ]:
            data = copy.deepcopy([self.run_data, self.job, self.art])
            data[who][key] = wrong
            with self.subTest(who=who, key=key), self.assertRaises(ValueError):
                gate.validate_origin(self.pins, *data)
        for tag in OLD_TAGS:
            with self.subTest(tag=tag), self.assertRaisesRegex(ValueError, "Unexpected producer"):
                gate.validate_pins(self.pins | {"tag": tag})
        with self.assertRaisesRegex(ValueError, "ZIP and pair SHA-256"):
            gate.validate_pins(self.pins | {"pair_sha256": ""})
        with self.assertRaisesRegex(ValueError, "Tag"):
            gate.validate_tag({"object": {"type": "commit", "sha": "1" * 40}}, None, self.pins)

    def test_download_uses_signed_url_without_auth_and_checks_bytes(self):
        url = "https://storage.example/zip?signature=synthetic"
        payload = b"archive fixture"

        class Storage:
            def open(_, request, *, timeout):
                self.assertEqual(request, url)  # A URL string, not the authenticated GitHub Request.
                return io.BytesIO(payload)

        dest = self.root / "download.zip"
        gate.download(Storage(), url, dest, len(payload), sha(payload))
        self.assertEqual(dest.read_bytes(), payload)
        with self.assertRaisesRegex(ValueError, "digest or byte count"):
            gate.download(Storage(), url, self.root / "bad.zip", len(payload), sha(b"wrong bytes"))
        with self.assertRaisesRegex(ValueError, "signed download URL"):
            gate.download(Storage(), url.replace("https:", "http:"), self.root / "unsafe.zip", len(payload), sha(payload))

    def test_errors_do_not_report_signed_url(self):
        pins = self.root / "pins.json"
        pins.write_text(json.dumps(self.pins))
        signed = "https://storage.example/zip?signature=synthetic"
        for exc, code in [
            (URLError(signed), "R2_APP_RO_ACCEPT_NETWORK_ERROR"),
            (ValueError(signed), "R2_APP_RO_ACCEPT_INVALID"),
        ]:
            with patch.object(gate.sys, "argv", ["accept", str(pins), str(self.root)]), \
                 patch.dict(gate.os.environ, {"GH_TOKEN": "synthetic"}), \
                 patch.object(gate, "accept", side_effect=exc), self.assertRaises(SystemExit) as caught:
                gate.main()
            self.assertEqual(caught.exception.code, code)

    def test_zip_envelope_allows_only_seven_regular_files(self):
        def create(extra=None, as_link=False):
            path = self.root / "artifact.zip"
            with zipfile.ZipFile(path, "w") as out:
                for name in sorted(gate.ZIP_FILES):
                    entry = zipfile.ZipInfo(name)
                    if as_link and name == "target/app.tar":
                        entry.create_system = 3
                        entry.external_attr = (stat.S_IFLNK | 0o777) << 16
                    out.writestr(entry, name.encode())
                if extra:
                    out.writestr(extra, "not allowed")
            return path

        output = self.root / "valid"
        gate.unpack_zip(create(), output)
        self.assertEqual({p.relative_to(output).as_posix() for p in output.rglob("*") if p.is_file()}, gate.ZIP_FILES)
        self.assertEqual((output / "target/app.tar").read_bytes(), b"target/app.tar")
        with self.assertRaisesRegex(ValueError, "Unexpected or duplicate"):
            gate.unpack_zip(create("../foreign"), self.root / "escape")
        with self.assertRaisesRegex(ValueError, "ZIP links"):
            gate.unpack_zip(create(as_link=True), self.root / "link")


if __name__ == "__main__":
    unittest.main()
