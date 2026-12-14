import hashlib
import json
from pathlib import Path
import struct
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import pilot_disk as pilot

PINS = Path(__file__).resolve().parents[2] / 'qc-pdf-measure-pins/support-su.json'
ROOT = '20 1 8:1 / / rw,relatime - ext4 /dev/sda1 rw\n'
MNT = '30 20 8:2 / /mnt rw - ext4 /dev/sda2 rw\n'
BIND = r'31 20 8:2 /child /bind\040dir rw - ext4 /dev/sda2 rw' + '\n'
TMP = '40 20 0:99 / /run rw - tmpfs tmpfs rw,size=4096k,nr_inodes=1000\n'
OVERLAY = '50 20 0:51 / /merged rw - overlay overlay rw,upperdir=/mnt/upper,workdir=/mnt/work\n'


class PilotTest(unittest.TestCase):
    def test_exact_floors_and_growth_cutoffs(self):
        cfg = {'support': True, 'initial': {'0': (58 * pilot.GIB, 850_000)}}
        base = (0, {'0': (20 * pilot.GIB, 475_000)})
        cases = ((14, 474_999, 'u_stop_threshold'), (16, 250_000, 'u_stop_threshold'),
                 (19, 149_999, 'inode_floor'))
        for size, count, reason in cases:
            with self.subTest(size=size, count=count), self.assertRaisesRegex(SystemExit, reason):
                pilot.limits(cfg, {'0': (size * pilot.GIB, count)}, 0, base)
        pilot.limits(cfg, {'0': (14 * pilot.GIB + 1, 250_001)}, 0, base)
        # Isolate the free-space stop from growth by sampling around a different baseline.
        smaller = (0, {'0': (18 * pilot.GIB, 460_000)})
        for free in ((13 * pilot.GIB, 250_001), (13 * pilot.GIB + 1, 250_000)):
            with self.assertRaisesRegex(SystemExit, 'u_stop_threshold'):
                pilot.limits(cfg, {'0': free}, 0, smaller)
        pilot.limits(cfg, {'0': (13 * pilot.GIB + 1, 250_001)}, 0, smaller)
        with self.assertRaisesRegex(SystemExit, 'stop_threshold'):
            pilot.limits(cfg, {'0': (20 * pilot.GIB, 500_000)}, 42 * pilot.GIB, base)

    def test_staging_exact_growth_cutoffs(self):
        cfg = {'support': True, 'initial': {'0': (58 * pilot.GIB, 850_000)}}
        for loss, inodes in ((18 * pilot.GIB, 475_001), (18 * pilot.GIB - 1, 475_000)):
            with self.assertRaisesRegex(SystemExit, 's_stop_threshold'):
                pilot.limits(cfg, {'0': (58 * pilot.GIB - loss, inodes)}, loss, None)
        pilot.limits(cfg, {'0': (40 * pilot.GIB + 1, 475_001)}, 18 * pilot.GIB - 1, None)

    def test_first_support_marker_is_its_own_baseline(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            cfg = dict(paths={}, initial={'0': (36 * pilot.GIB, 850_000)}, support=True,
                       samples=str(root / 'samples'), u_baseline=str(root / 'u-base'))
            with patch.object(pilot, 'read_observation', return_value=({'0': (19 * pilot.GIB - 1, 475_000)}, None)):
                with self.assertRaisesRegex(SystemExit, 'u_entry_floor'):
                    pilot.sample(cfg, 'before', 'u-mailpit')
            with patch.object(pilot, 'read_observation', return_value=({'0': (20 * pilot.GIB, 475_000)}, None)):
                with self.assertRaisesRegex(SystemExit, 's_stop_threshold'):
                    pilot.sample(cfg, 'before', 'u-mailpit')
                self.assertFalse((root / 'u-base').exists())
            with patch.object(pilot, 'read_observation', return_value=({'0': (19 * pilot.GIB, 475_001)}, None)):
                pilot.sample(cfg, 'before', 'u-mailpit')
            self.assertEqual(json.loads((root / 'u-base').read_text())[1], {'0': [19 * pilot.GIB, 475_001]})

    def test_summary_separates_staging_and_support_rejecting_missing_tail(self):
        cfg = {'support': True, 'initial': {'3': (58 * pilot.GIB, 825_000)}, 'layout': {'tmp_limits': {'0:99': [4096, 8]}}}
        rows = []
        position = 0
        for edge, name in pilot.markers(cfg):
            position += 1_000_000_000
            growth = (20 if name.startswith('u-') and name != 'u-mailpit' else 17) * pilot.GIB
            free = 58 * pilot.GIB - growth, 600_000
            memory = {'tmpfs': {'0:99': [4096, 8, 1024, 2]}, 'memory': (2048, 1024, 512),
                      'rw_overlay_mounts': int(name == 'gateway'), 'ro_loop_devices': 1}
            rows.extend(([position, 'tick', '-', growth, free[0], free, memory],
                         [position + 1, edge, name, growth, free[0], free, memory]))
        report = pilot.summarize(cfg, rows)
        self.assertIn(f'steps=17 ticks=46 peak_growth_bytes={17 * pilot.GIB}', report)
        self.assertIn(f'U sampled_only pulls=5 peak_positive_bytes={3 * pilot.GIB}', report)
        self.assertIn(f'U fs=0 dev=3 initial_bytes={41 * pilot.GIB} min_bytes={38 * pilot.GIB}', report)
        self.assertIn('tmpfs=0 dev=0:99 capacity_bytes=4096 capacity_inodes=8 max_used_bytes=1024 max_used_inodes=2', report)
        self.assertIn('ram min_available_bytes=2048 swap capacity_bytes=1024 max_used_bytes=512', report)
        self.assertIn('overlays snapshots_with_rw=4 max_mounts_per_snapshot=1 backing=unproven', report)
        self.assertIn('loops ro_devices_max=1 not_counted_as_disk=true', report)
        with self.assertRaisesRegex(SystemExit, 'incomplete_checkpoints'):
            pilot.summarize(cfg, rows[:-1])
        with self.assertRaisesRegex(SystemExit, 'sampling_gap'):
            pilot.summarize(cfg, rows[:2] + [r for r in rows[2:] if r[1] != 'tick'] + [rows[-2]])

    def test_runner_exact_release_filesystem_and_builder(self):
        pins = json.loads(PINS.read_text())
        checks = {
            ('version', '--format', '{{.Server.Version}}'): '28.0.4',
            ('buildx', 'version'): 'github.com/docker/buildx v0.39.1 334b63fe2bb0f0e89a8fd067704a0d113f57ec25',
            ('buildx', 'inspect', 'default'): 'Name: default\nDriver: docker',
            ('info', '--format', '{{.Driver}} {{.Architecture}}'): 'overlay2 x86_64',
        }
        with (patch.object(pilot, 'docker', side_effect=lambda *cmd: checks[cmd]),
              patch.dict(pilot.ENV, {'ImageVersion': '20261129.29.1', 'ImageOS': 'ubuntu24'})):
            self.assertIn('spool_path=unverified', pilot.runner_layout(pins))
            checks['buildx', 'inspect', 'default'] += '\n Error: unsupported'
            with self.assertRaisesRegex(SystemExit, 'su_builder'):
                pilot.runner_layout(pins)
            for output in ('v0.39.10 334b63f', 'v0.39.1-rc1 334b63f', 'v0.39.1+unknown',
                           'v0.39.1.m 334b63f.m', 'v0.39.1 334b63f-dirty', 'v0.39.1 334b63f.m'):
                with self.subTest(output=output), self.assertRaisesRegex(SystemExit, 'su_engine_buildx'):
                    checks['buildx', 'version'] = 'github.com/docker/buildx ' + output
                    pilot.runner_layout(pins)

    def test_multi_device_growth_does_not_offset_freed_blocks_or_inodes(self):
        cap = 60 * pilot.GIB, 900_000
        initial = {'8:1': cap, '8:2': cap}
        cfg = {'support': True, 'initial': initial}
        used = {'8:1': (50 * pilot.GIB, 700_000), '8:2': (62 * pilot.GIB, 950_000)}
        self.assertEqual(pilot.growth_from(initial, used), (10 * pilot.GIB, 200_000))
        with self.assertRaisesRegex(SystemExit, 'u_stop_threshold'):
            pilot.limits(cfg, used, 10 * pilot.GIB, (0, initial))
        with self.assertRaisesRegex(SystemExit, 'u_stop_threshold'):
            pilot.limits(cfg, {'8:1': (13 * pilot.GIB, 300_000), '8:2': cap}, 0,
                         (0, {'8:1': (14 * pilot.GIB, 300_000), '8:2': cap}))

    def test_devices_count_bind_once_and_decode_alias(self):
        tables = {'runner': pilot.mounts(ROOT + MNT + TMP + BIND)}
        expected = ((70 * pilot.GIB, 850_000), (8192, 9, 4096, 3))
        seen = []

        def counter(mount, _):
            seen.append(mount.path)
            return None if mount.path == '/mnt' else expected

        with (patch.object(pilot, 'observe_mounts', side_effect=lambda *_: (tables, {})),
              patch.object(pilot, 'counters', side_effect=counter) as counters,
              patch.object(pilot, 'system_memory', return_value=[10, 0, 0])):
            free, ram, layout = pilot.read_layout(4096)
            self.assertEqual(seen, ['/', '/mnt', '/bind dir', '/run'])
            self.assertEqual(free, {'8:1': expected[0], '8:2': expected[0]})
            self.assertEqual(ram['tmpfs'], {'0:99': expected[1]})
            self.assertEqual(layout['tmp_limits'], {'0:99': [8192, 9]})
            self.assertEqual(layout['aliases']['8:2'], '/bind dir')

            def inaccessible(mount, block):
                if mount.path == '/bind dir':
                    raise PermissionError()
                return counter(mount, block)

            counters.side_effect = inaccessible
            with self.assertRaisesRegex(SystemExit, 'mount_alias_permission'):
                pilot.read_layout(4096, layout)

    def test_different_daemon_device_requires_readable_alias(self):
        tables = {'runner': pilot.mounts(ROOT), 'dockerd': pilot.mounts(ROOT + MNT)}
        observed = tables, {}
        good = ((70 * pilot.GIB, 900_000), (0, 0, 0, 0))
        with (patch.object(pilot, 'observe_mounts', return_value=observed),
              patch.object(pilot, 'counters', return_value=good),
              self.assertRaisesRegex(SystemExit, 'mount_no_accessible_alias')):
            pilot.read_layout(4096)

    def test_overlay_and_readonly_loop_are_reported_but_not_used_for_disk(self):
        loop = '30 20 7:0 / /snap ro - squashfs /dev/loop0 ro\n'
        overlay = OVERLAY.replace('/mnt/upper', '/inaccessible/or/namespace/private')
        tables = {role: pilot.mounts(ROOT + loop + overlay) for role in ('host', 'dockerd')}
        self.assertEqual(pilot.layout_devices(tables),
                         (['8:1'], [], {'rw_overlay_mounts': 1, 'ro_loop_devices': 1}))
        tables['dockerd'] = pilot.mounts(ROOT + loop.replace(' ro', ' rw'))
        with self.assertRaisesRegex(SystemExit, 'mount_loop_writable'):
            pilot.layout_devices(tables)
        tables['dockerd'] = pilot.mounts(ROOT + '30 20 8:2 / /mnt rw - vfat /dev/sda2 rw\n')
        with self.assertRaisesRegex(SystemExit, 'mount_writable_unsupported'):
            pilot.layout_devices(tables)

    def test_systemd_socket_peer_and_pid_ticks_survive_no_substitution(self):
        tasks = {'dockerd': [22, 100], 'containerd': [23, 200], 'buildkitd': [24, 300]}

        mount_text = ROOT
        fault = None

        def proc_read(path, **_):
            if path.name == 'boot_id':
                return '12345678-aaaa-4321-ba11-1234567890ab\n'
            self.assertEqual(path.name, 'mountinfo')
            if fault and path.parent.name == '22':
                raise fault
            return mount_text

        units = {('docker.service', 'MainPID'): '22', ('docker.socket', 'Triggers'): 'docker.service',
                 ('docker.socket', 'Listen'): '/run/docker.sock (Stream)'}
        with (patch.object(Path, 'read_text', autospec=True, side_effect=proc_read),
              patch.object(pilot, 'processes', return_value=tasks) as proc,
              patch.object(pilot, 'socket_identity', return_value=(3, 9)),
              patch.object(pilot, 'unit_value', side_effect=lambda *args: units[args]),
              patch.object(pilot.socket, 'socket') as sock,
              patch.object(pilot.socket, 'SO_PEERCRED', 17, create=True)):
            peer = sock.return_value.__enter__.return_value
            peer.getsockopt.return_value = struct.pack('3i', 1, 0, 0)
            tables, expected = pilot.observe_mounts()
            self.assertEqual(set(tables), {'host', 'runner', 'dockerd', 'containerd', 'buildkitd'})
            pilot.observe_mounts(expected)
            proc.return_value = {**tasks, 'dockerd': [22, 101]}
            with self.assertRaisesRegex(SystemExit, 'daemon_changed'):
                pilot.observe_mounts(expected)
            proc.return_value = tasks
            for fault, reason in [(PermissionError(), 'mountinfo_permission'),
                                  (FileNotFoundError(), 'mountinfo_missing')]:
                with self.assertRaisesRegex(SystemExit, reason):
                    pilot.observe_mounts(expected)
            fault = None
            mount_text = ROOT + MNT
            with self.assertRaisesRegex(SystemExit, 'mount_layout_changed'):
                pilot.observe_mounts(expected)
            mount_text = ROOT + OVERLAY
            pilot.observe_mounts(expected)
            with self.assertRaisesRegex(SystemExit, 'mount_overlay_not_cleaned'):
                pilot.observe_mounts(expected, settled=True)
            mount_text = ROOT
            peer.getsockopt.return_value = struct.pack('3i', 1, 1000, 0)
            with self.assertRaisesRegex(SystemExit, 'docker_socket_peer'):
                pilot.observe_mounts()
            units['docker.service', 'MainPID'] = '25'
            with self.assertRaisesRegex(SystemExit, 'daemon_service'):
                pilot.observe_mounts()

    def test_statvfs_requires_exact_device_capacity_and_disk_block(self):
        m = pilot.mounts(ROOT)['20']
        fs = SimpleNamespace(f_blocks=10, f_bavail=7, f_bfree=8, f_files=12, f_ffree=10, f_favail=9,
                             f_bsize=4096, f_frsize=4096)
        s = SimpleNamespace(st_dev=pilot.os.makedev(8, 1), st_mode=0o40755)
        with (patch.object(pilot.os, 'O_PATH', 0, create=True),
              patch.object(pilot.os, 'open', return_value=40), patch.object(pilot.os, 'close'),
              patch.object(pilot.os, 'fstat', return_value=s),
              patch.object(pilot.os, 'fstatvfs', return_value=fs)):
            self.assertEqual(pilot.counters(m, 4096), ((28672, 9), (40960, 12, 8192, 2)))
            with self.assertRaisesRegex(SystemExit, 'su_filesystem_block'):
                pilot.counters(m, 1024)
            s.st_dev = pilot.os.makedev(8, 2)
            self.assertIsNone(pilot.counters(m, 4096))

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
