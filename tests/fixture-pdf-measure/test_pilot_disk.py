import hashlib
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import pilot_disk as pilot

PINS = Path(__file__).resolve().parents[2] / 'qc-pdf-measure-pins/support-su.json'


class PilotTest(unittest.TestCase):
    def test_exact_floors_and_growth_cutoffs(self):
        base = (0, 19 * pilot.GIB, 500_000)
        cases = ((13, 499_999, 'u_stop_threshold'), (16, 275_000, 'u_stop_threshold'),
                 (12, 400_000, 'u_stop_threshold'), (19, 225_000, 'u_stop_threshold'),
                 (19, 149_999, 'inode_floor'))
        for size, count, reason in cases:
            with self.subTest(size=size, count=count), self.assertRaisesRegex(SystemExit, reason):
                pilot.limits({'support': True}, {0: (size * pilot.GIB, count)}, 0, base)
        pilot.limits({'support': True}, {0: (13 * pilot.GIB + 1, 275_001)}, 0, base)
        with self.assertRaisesRegex(SystemExit, 'stop_threshold'):
            pilot.limits({'support': True}, {0: (20 * pilot.GIB, 500_000)}, 42 * pilot.GIB, None)

    def test_first_support_marker_is_its_own_baseline(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            cfg = dict(paths={}, initial={'0': (58 * pilot.GIB, 825_000)}, support=True,
                       samples=str(root / 'samples'), u_baseline=str(root / 'u-base'))
            with patch.object(pilot, 'read_free', return_value={0: (19 * pilot.GIB - 1, 475_000)}):
                with self.assertRaisesRegex(SystemExit, 'u_entry_floor'):
                    pilot.sample(cfg, 'before', 'u-mailpit')
            with patch.object(pilot, 'read_free', return_value={0: (19 * pilot.GIB, 475_000)}):
                pilot.sample(cfg, 'before', 'u-mailpit')
            self.assertEqual(json.loads((root / 'u-base').read_text())[1:], [19 * pilot.GIB, 475_000])

    def test_summary_separates_staging_and_support_rejecting_missing_tail(self):
        cfg = {'support': True, 'initial': {'3': (58 * pilot.GIB, 825_000)}}
        rows = []
        position = 0
        for edge, name in pilot.markers(cfg):
            position += 1_000_000_000
            growth = (34 if name.startswith('u-') and name != 'u-mailpit' else 31) * pilot.GIB
            free = 58 * pilot.GIB - growth, 600_000
            rows.extend(([position, 'tick', '-', growth, free[0], free],
                         [position + 1, edge, name, growth, free[0], free]))
        report = pilot.summarize(cfg, rows)
        self.assertIn(f'steps=17 ticks=46 peak_growth_bytes={31 * pilot.GIB}', report)
        self.assertIn(f'U sampled_only pulls=5 initial_bytes={27 * pilot.GIB} min_bytes={24 * pilot.GIB} growth_bytes={3 * pilot.GIB}', report)
        with self.assertRaisesRegex(SystemExit, 'incomplete_checkpoints'):
            pilot.summarize(cfg, rows[:-1])
        with self.assertRaisesRegex(SystemExit, 'sampling_gap'):
            pilot.summarize(cfg, rows[:2] + [r for r in rows[2:] if r[1] != 'tick'] + [rows[-2]])

    def test_runner_exact_release_filesystem_and_builder(self):
        pins = json.loads(PINS.read_text())
        checks = {
            ('version', '--format', '{{.Server.Version}}'): '28.0.4',
            ('buildx', 'version'): 'github.com/docker/buildx v0.39.1 9a12bac',
            ('buildx', 'inspect', 'default'): 'Name: default\nDriver: docker',
            ('info', '--format', '{{.Driver}} {{.Architecture}}'): 'overlay2 x86_64',
        }
        paths = dict.fromkeys(map(str, range(6)), 7)
        with (patch.object(pilot, 'docker', side_effect=lambda *cmd: checks[cmd]),
              patch.object(pilot.subprocess, 'check_output', return_value='ext4 8:1'),
              patch.object(pilot.os, 'statvfs', return_value=SimpleNamespace(f_bsize=4096, f_frsize=4096)),
              patch.dict(pilot.ENV, {'ImageVersion': '20261129.29.1', 'ImageOS': 'ubuntu24'})):
            self.assertIn('dockerSpool', pilot.runner_layout(pins, paths))
            with self.assertRaisesRegex(SystemExit, 'su_fs_layout'):
                pilot.runner_layout(pins, {**paths, '5': 8})
            with patch.object(pilot.os, 'statvfs', return_value=SimpleNamespace(f_bsize=1024, f_frsize=1024)):
                with self.assertRaisesRegex(SystemExit, 'su_filesystem_block'):
                    pilot.runner_layout(pins, paths)
            checks['buildx', 'inspect', 'default'] += '\n Error: unsupported'
            with self.assertRaisesRegex(SystemExit, 'su_builder'):
                pilot.runner_layout(pins, paths)
            checks['buildx', 'version'] = 'github.com/docker/buildx v0.39.10 9a12bac'
            with self.assertRaisesRegex(SystemExit, 'su_engine_buildx'):
                pilot.runner_layout(pins, paths)

    def test_support_only_approved_order_and_no_cleanup_on_failed_pull(self):
        pins = json.loads(PINS.read_text())
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            cfg = root / 'guard.json'
            progress = root / 'progress'
            cfg.write_text(json.dumps({'support': True, 'progress': str(progress)}))
            progress.write_text('34')
            calls = []
            images = {ref: image for _, ref, image in pins['support']}

            def docker(*cmd, **_):
                calls.append(cmd)
                if cmd[:2] == ('image', 'inspect'):
                    return 'linux/amd64 ' + images[cmd[-1]]
                return ''

            settings = {'GITHUB_REF': pilot.SU_TAG, 'QC_PILOT_CONFIG': str(cfg), 'QC_OUT': str(root),
                        'GITHUB_WORKSPACE': str(PINS.parents[1]),
                        'QC_PDF_SU_PINS_SHA256': hashlib.sha256(PINS.read_bytes()).hexdigest(),
                        'GH_TOKEN': '', 'GITHUB_TOKEN': ''}
            with (patch.dict(pilot.ENV, settings), patch.object(pilot, 'guard') as guard,
                  patch.object(pilot, 'docker', side_effect=docker)):
                pilot.support()
                self.assertEqual([c[-1] for c in calls if c[0] == 'pull'], list(images))
                self.assertEqual([c[-1] for c in calls if c[:2] == ('image','rm')], list(reversed(images)))
                self.assertEqual(guard.call_args.args[0], ['after', 'u-cleanup', '0'])
                self.assertEqual(len((root / 'support.tsv').read_text().splitlines()), 5)
                calls.clear()

                def failed_pull(*cmd, **kw):
                    if cmd[0] == 'pull':
                        raise TimeoutError()
                    return docker(*cmd, **kw)

                with patch.object(pilot, 'docker', side_effect=failed_pull):
                    with self.assertRaises(TimeoutError):
                        pilot.support()
                self.assertFalse(any(c[:2] == ('image', 'rm') for c in calls))
                self.assertEqual(guard.call_args.args[0], ['before', 'u-mailpit', 'cap'])


if __name__ == '__main__':
    unittest.main()
