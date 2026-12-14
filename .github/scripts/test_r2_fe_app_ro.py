"""Offline: no Docker, network, production archive or live filesystem required."""

import gzip
import io
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest

import r2_fe_app_ro as app
from r2_fe_manifest import observed_base_digests


def tar_bytes(entries):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as tar:
        for entry, payload in entries:
            tar.addfile(entry, io.BytesIO(payload) if payload is not None else None)
    return buf.getvalue()


def member(name, kind=tarfile.REGTYPE, *, payload=None, link="", mode=0o755):
    entry = tarfile.TarInfo(name)
    entry.type, entry.linkname, entry.mode = kind, link, mode
    entry.uid, entry.gid, entry.mtime = 1000, 1000, 17
    entry.size = len(payload or b"")
    return entry, payload


class AppRO(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def fake_oci(self, extra=()):
        meta = {"platform": "linux/amd64", "layers": [{"diff_id": d} for d in app.BASE_DIFF_IDS]}
        layers = [
            [member("app", tarfile.DIRTYPE)],
            [member("app", tarfile.DIRTYPE), member("app/frontend", tarfile.DIRTYPE), member("app/frontend/.next", tarfile.DIRTYPE),
             member("app/frontend/server.js", payload=b"console.log('test')", mode=0o640),
             member("app/frontend/.next/BUILD_ID", payload=b"sample-build"), *extra],
            [member("app/frontend/.next/static", tarfile.DIRTYPE), member("app/frontend/.next/static/x.js", payload=b"static")],
            [member("app/frontend/public", tarfile.DIRTYPE)],
        ]
        blobs = []
        for layer in layers:
            data = tar_bytes(layer)
            compressed = gzip.compress(data, mtime=0)
            digest = app.sha(compressed)
            blobs.append(member("blobs/sha256/" + digest[7:], payload=compressed))
            meta["layers"].append({"diff_id": app.sha(data), "compressed_digest": digest})
        source = self.root / "image.oci.tar"
        source.write_bytes(tar_bytes(blobs))
        return source, meta

    def bundle(self, role, revision):
        here = self.root / role
        here.mkdir()
        source, meta = self.fake_oci([
            member("app/frontend/bin", tarfile.DIRTYPE),
            member("app/frontend/bin/server", tarfile.SYMTYPE, link="../server.js"),
        ])
        archive, tree = here / "app.tar", here / "tree.json"
        rows, build = app.pack_oci(source, meta, archive, lambda: None)
        app.write_json(tree, [rows[k] for k in sorted(rows)])
        meta.update(source_sha=revision, build_id=build, app_tar_sha256=app.digest(archive),
                    app_tar_bytes=archive.stat().st_size, tree_sha256=app.digest(tree), footprint=app.footprint(rows),
                    observed_base_digests=[app.BASE], base_sample_sha256=app.SAMPLE_SHA)
        app.write_json(here / "provenance.json", meta)
        return rows, {"source_sha": revision, "provenance_sha256": app.digest(here / "provenance.json")}

    def test_pair_verifies_contents_and_rejects_tamper_or_role_swap(self):
        rows, target = self.bundle("target", "1" * 40)
        _, rollback = self.bundle("rollback", "2" * 40)
        envelope = self.root / "pair.json"
        app.write_json(envelope, {"format": "edupilot-r2-fe-app-ro-v1", "target": target, "rollback": rollback})
        pin = app.digest(envelope)
        app.verify_pair(self.root, "1" * 40, "2" * 40, pin)
        self.assertEqual(rows["frontend/server.js"]["mode"], 0o640)
        self.assertEqual(rows["frontend/server.js"]["sha256"], app.sha(b"console.log('test')"))
        self.assertEqual(rows["frontend/bin/server"]["link"], "../server.js")
        self.assertEqual(app.footprint(rows)["tree_inode_count"], len(rows))
        with self.assertRaisesRegex(ValueError, "target pin"):
            app.verify_pair(self.root, "2" * 40, "1" * 40, pin)
        with (self.root / "target/app.tar").open("ab") as archive:
            archive.write(b"tampered")
        with self.assertRaisesRegex(ValueError, "digest/size mismatch"):
            app.verify_pair(self.root, "1" * 40, "2" * 40, pin)

    def test_rejects_escape_replacements_and_nonportable_entries(self):
        for name, entry, error in [
            ("traversal", member("app/../outside"), "noncanonical"),
            ("outside", member("etc/runtime"), "outside app"),
            ("absolute link", member("app/bad", tarfile.SYMTYPE, link="/etc/shadow"), "Absolute symlink"),
            ("escape link", member("app/frontend/bad", tarfile.SYMTYPE, link="../../etc/shadow"), "escapes app"),
            ("link loop", member("app/cycle", tarfile.SYMTYPE, link="cycle"), "Symlink loop"),
            ("hardlink", member("app/bad", tarfile.LNKTYPE, link="app/frontend/server.js"), "Hardlink not permitted"),
            ("device", member("app/dev", tarfile.CHRTYPE), "entry type"),
            ("setuid", member("app/bin", payload=b"bad", mode=0o4755), "mode or ownership"),
            ("whiteout", member("app/frontend/.wh.server.js"), "Whiteout"),
            ("env", member("app/frontend/.env.local"), "private config"),
            ("duplicate", member("app/frontend/server.js", payload=b"different"), "layer replacement"),
        ]:
            with self.subTest(name=name):
                src, meta = self.fake_oci([entry])
                with self.assertRaisesRegex(ValueError, error):
                    app.pack_oci(src, meta, self.root / "app.tar", lambda: None)

    def test_rejects_layer_base_mismatch_before_packing(self):
        src, meta = self.fake_oci()
        meta["layers"][0], meta["layers"][1] = meta["layers"][1], meta["layers"][0]
        output = self.root / "never-created.tar"
        with self.assertRaisesRegex(ValueError, "four approved diffIDs in order"):
            app.pack_oci(src, meta, output, lambda: None)
        self.assertFalse(output.exists())

    def test_pin_changes_only_two_from_lines_and_rejects_log_spoofs(self):
        original = b"# node:24-alpine\nFROM node:24-alpine AS build\nRUN echo node:24-alpine\n\nFROM node:24-alpine\nUSER node\n"
        pin = f"FROM docker.io/library/node@{app.BASE}".encode()
        self.assertEqual(app.pinned_dockerfile(original), b"# node:24-alpine\n" + pin + b" AS build\nRUN echo node:24-alpine\n\n" + pin + b"\nUSER node\n")
        with self.assertRaisesRegex(ValueError, "FROM contract"):
            app.pinned_dockerfile(original + b"FROM other\n")
        with self.assertRaises(SystemExit):
            observed_base_digests(f"#1 0.1 [build] FROM docker.io/library/node@{app.BASE}\n", r"node(?::latest)?")
        for ref in ("node", "node:latest"):
            log = (f"#1 [build 1/8] FROM docker.io/library/{ref}@{app.BASE}\n"
                   f"#8 [stage-1 1/5] FROM docker.io/library/{ref}@{app.BASE}\n")
            self.assertEqual(observed_base_digests(log, r"node(?::latest)?"), [app.BASE])

    def test_accepts_both_exact_actions_origin_forms_but_no_other_url(self):
        def git(*args):
            subprocess.run(["git", "-C", str(self.root), *args], check=True, capture_output=True)

        git("init", "-q")
        git("remote", "add", "origin", "https://github.com/kagamikuro1024/EduPilot-v2")
        app.require_public_origin(self.root)
        git("remote", "set-url", "origin", "https://github.com/kagamikuro1024/EduPilot-v2.git")
        app.require_public_origin(self.root)
        for url in (
            "http://github.com/kagamikuro1024/EduPilot-v2",
            "https://mirror.example/kagamikuro1024/EduPilot-v2",
            "https://github.com@mirror.example/kagamikuro1024/EduPilot-v2",
            "https://github.com/fork-owner/EduPilot-v2.git",
            "git@github.com:kagamikuro1024/EduPilot-v2.git",
            "https://user@github.com/kagamikuro1024/EduPilot-v2.git",
            "https://github.com/kagamikuro1024/EduPilot-v2?x=1",
            "https://github.com/kagamikuro1024/another-repo.git",
            "https://github.com/kagamikuro1024/EduPilot-v2/",
        ):
            with self.subTest(url=url), self.assertRaisesRegex(ValueError, "Not a public EduPilot"):
                git("remote", "set-url", "origin", url)
                app.require_public_origin(self.root)

    def test_source_reachability_requires_a_literal_remote_ref(self):
        def git(*args):
            return subprocess.check_output(["git", "-C", str(self.root), "-c", "user.name=Fixture",
                                            "-c", "user.email=fixture@example.test", *args])
        git("init", "-q")
        git("commit", "-qm", "approved rollback", "--allow-empty")
        rollback = git("rev-parse", "HEAD").decode().strip()
        git("commit", "-qm", "approved tip", "--allow-empty")
        tip = git("rev-parse", "HEAD").decode().strip()
        ref = "refs/remotes/origin/main"
        git("update-ref", ref, tip)
        app.require_public_source(self.root, rollback, ref)
        app.require_public_source(self.root, tip, ref)
        for invalid in (ref + "^", ref + "~1", ref + "^{commit}", "refs/remotes/origin/absent"):
            with self.subTest(ref=invalid), self.assertRaisesRegex(ValueError, "Literal origin ref missing"):
                app.require_public_source(self.root, rollback, invalid)
        git("update-ref", ref, rollback)
        with self.assertRaisesRegex(ValueError, "not reachable"):
            app.require_public_source(self.root, tip, ref)
        with self.assertRaisesRegex(ValueError, "approved public origin"):
            app.require_public_source(self.root, tip, "refs/heads/main")

    def test_altered_tree_hash_is_not_a_valid_manifest(self):
        self.bundle("target", "1" * 40)
        here = self.root / "target"
        manifest = here / "tree.json"
        rows = json.loads(manifest.read_text())
        rows[0]["mode"] ^= 0o1
        app.write_json(manifest, rows)
        meta = json.loads((here / "provenance.json").read_text())
        meta["tree_sha256"] = app.digest(manifest)
        app.write_json(here / "provenance.json", meta)
        with self.assertRaisesRegex(ValueError, "does not match manifest"):
            app.verify_bundle(here)


if __name__ == "__main__":
    unittest.main()
