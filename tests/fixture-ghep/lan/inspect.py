"""Test-only public LAN proof. Never print raw inspect, proc state, commands or resolver data."""
import io
import ipaddress as ip
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tarfile
from urllib.parse import urlsplit

FIXTURE = Path(__file__).parent
STATE = Path(os.environ['QC_GENERATED']) / 'lan-state'
PROJECT = os.environ['COMPOSE_PROJECT_NAME']
NETWORK = f'{PROJECT}_default'
LAN, RANGE, LL = map(ip.ip_network, ('172.29.250.0/27', '172.29.250.16/28', 'fe80::/64'))
STORES = {'postgres', 'redis', 'mailpit', 'minio', 'peer'}
OWNERS = STORES | {'gateway', 'worker', 'fe-target', 'fe-rollback', 'caddy'}
SIDEKICKS = {'gateway-migrate': 'postgres', 'route-init': 'caddy', 'browser': 'caddy', 'browser-marker': 'caddy'}
CAPS = {'postgres': {'CHOWN', 'FOWNER', 'SETGID', 'SETUID'}, 'redis': {'CHOWN', 'SETGID', 'SETUID'}, 'route-init': {'NET_ADMIN'}}
BOUNDS = {'postgres': 0xc9, 'redis': 0xc1, 'route-init': 0x1000}
SYSC = {'net.ipv4.ip_forward': '0', 'net.ipv4.conf.all.proxy_arp': '0', 'net.ipv4.conf.default.proxy_arp': '0',
        **{f'net.ipv6.conf.{i}.disable_ipv6': '1' for i in ('all', 'default', 'lo')}}
ENDPOINT = {'com.docker.network.endpoint.sysctls': 'net.ipv6.conf.IFNAME.disable_ipv6=1'}
CID = re.compile(r'[a-f0-9]{64}\Z')
IMAGE = re.compile(r'sha256:[a-f0-9]{64}\Z')


class Reject(Exception):
    pass


def require(ok, code):
    if not ok:
        raise Reject(code)


def cmd(*args, stdin=None):
    return sp.run(args, input=stdin, stdout=sp.PIPE, stderr=sp.DEVNULL, check=True, timeout=12).stdout


def record(*args):
    obj = json.loads(cmd(*args))
    require(isinstance(obj, list) and len(obj) == 1 and isinstance(obj[0], dict), 'inspect_shape')
    return obj[0]


def freeze_images():
    STATE.mkdir(exist_ok=True)
    images = json.load(sys.stdin)['services']
    refs = {}
    for role in sorted(OWNERS | SIDEKICKS.keys()):
        ref = images[role].get('image') or f'{PROJECT}-{role}'
        digest = cmd('docker', 'image', 'inspect', '--format', '{{.Id}}', ref).decode().strip()
        require(IMAGE.fullmatch(digest), 'image_id')
        refs[role] = digest
    require(refs['redis'] == 'sha256:bb8953020f6597e47d5d699a9910a25d77a69608dbd58e0f722940598ed85fc0', 'redis_image_config')
    require(refs['gateway-migrate'] == refs['gateway'] and refs['browser-marker'] == refs['browser']
            and refs['route-init'] == refs['peer'] == refs['caddy'], 'helper_image')
    (STATE / 'images').write_text(json.dumps(refs))


def require_caps(hc, role):
    require(hc['Privileged'] is False and hc['CapDrop'] == ['ALL']
            and hc['SecurityOpt'] == ['no-new-privileges:true'], 'container_caps')
    caps = hc['CapAdd']
    require(caps is None or isinstance(caps, list) and all(type(cap) is str for cap in caps), 'container_caps_shape')
    capset = CAPS.get(role, set())
    require(len(caps or []) == len(capset) and set(x.removeprefix('CAP_') for x in (caps or [])) == capset, 'container_caps_add')


def config(obj, role, cid, host_net):
    hc, c, ns = (obj[k] for k in ('HostConfig', 'Config', 'NetworkSettings'))
    refs = json.loads((STATE / 'images').read_text())
    labels = c['Labels']
    require(obj['Id'] == cid and obj['Image'] == refs[role] and labels['com.docker.compose.project'] == PROJECT
            and labels['com.docker.compose.service'] == role and obj['RestartCount'] == 0, 'container_identity')
    require(hc['NetworkMode'] == host_net and hc['Privileged'] is False and hc['PidMode'] == ''
            and hc.get('Init') in (None, False) and hc['RestartPolicy']['Name'] in ('', 'no')
            and hc['LogConfig']['Type'] == 'none', 'container_namespace')
    require_caps(hc, role)
    require(hc['PublishAllPorts'] is False and hc['PortBindings'] in (None, {}) and hc['ExtraHosts'] in (None, []), 'container_ports_hosts')
    require(not any(re.match(r'(?i)^(http_proxy|https_proxy|all_proxy|ftp_proxy)=.+$', v) for v in c['Env']), 'container_proxy_env')
    require(hc.get('DnsSearch') in (None, []) and hc.get('DnsOptions') in (None, []), 'container_dns_options')
    bind_targets = {
        'gateway': {'/fixture/demo.json'}, 'worker': {'/fixture/demo.json'},
        'caddy': {'/etc/caddy/Caddyfile', '/fixture/control'}, 'peer': {'/etc/caddy/Caddyfile'},
        'fe-target': {'/app', '/app/frontend/.next/static'}, 'fe-rollback': {'/app', '/app/frontend/.next/static'},
        'browser': {'/app/frontend/fixture', '/fixture/static.json',
                    '/app/frontend/smoke-source' if os.environ.get('QC_PAIR_SMOKE') == '1' else '/fixture/signals'},
        'browser-marker': {'/app/frontend/fixture'},
    }
    is_asg1 = role == 'browser' and os.environ.get('QC_ASG1') == '1'
    if is_asg1:
        bind_targets['browser'] = {'/app/frontend/fixture', '/fixture/asg1-oracle.json'}
    mounts = obj.get('Mounts')
    require(isinstance(mounts, list) and all(isinstance(m, dict) and {'Type', 'Destination', 'RW'} <= m.keys()
            and type(m['Destination']) is str and type(m['RW']) is bool for m in mounts), 'container_mounts_shape')
    binds = {m['Destination']: m for m in mounts if m['Type'] == 'bind'}
    if role in SIDEKICKS:
        require(len(binds) == len(mounts), 'shared_mount_type_or_duplicate')
    require(binds.keys() == bind_targets.get(role, set())
            and all(m['RW'] is (dest == '/fixture/signals') for dest, m in binds.items()), 'container_untrusted_mount')
    if is_asg1:
        require(Path(binds['/app/frontend/fixture']['Source']) == FIXTURE.parent / 'asg1' / 'browser', 'asg1_browser_source')
        env = dict(v.split('=', 1) for v in c['Env'])
        expected = {k: os.environ[k] for k in ('QC_RUN_ID', 'QC_NO_PDF_WIDTH', 'QC_ASG_NONCE', 'QC_ASG_ORACLE_SHA256')}
        require(Path(binds['/fixture/asg1-oracle.json']['Source']) == STATE.parent / 'asg1-oracle.json', 'asg1_oracle_source')
        require(len(env) == len(c['Env']) and not {'PGHOST','PGUSER','PGPASSWORD','PGPASSFILE','QC_DOT2'} & env.keys(), 'asg1_env')
        expected.update(QC_ASG_FE=os.environ['FE_TARGET_SHA'], QC_ASG_GATEWAY=os.environ['GATEWAY_SHA'], QC_ASG_APPROVAL='isolated-asg1-gateway', QC_BASE='https://localhost', QC_MAILPIT='http://mailpit:8025', QC_OUT='/out')
        require(all(env.get(k) == v for k, v in expected.items()) and not any(
                k.startswith(('QC_PG', 'QC_REDIS', 'QC_DB_', 'QC_APP_', 'QC_READ_')) or k in ('DATABASE_URL','REDIS_URL','QC_FAKE_HTTP','DOCLING_URL')
                for k in env), 'asg1_browser_env')
        require(c['Cmd'] == ['./node_modules/.bin/playwright','test','-c','fixture/asg1.config.ts','--workers=1','--retries=0'], 'asg1_browser_cmd')
    if role == 'caddy':
        root = STATE.parent
        require(Path(binds['/fixture/control']['Source']) == root / 'control'
                and Path(binds['/etc/caddy/Caddyfile']['Source']) == FIXTURE.parent / 'r2' / 'Caddyfile', 'caddy_sources')
    if role in ('caddy', 'browser', 'browser-marker', 'browser-signals'):
        for key in ('FE_SHA', 'FE_TARGET_SHA'):
            values = [v for v in c['Env'] if v.startswith(key + '=')]
            require(values == [f'{key}={os.environ[key]}'], 'fe_pins')
    if role in ('browser', 'browser-marker', 'browser-signals'):
        expected = os.environ['QC_EXPECTED_FE_SHA']
        require(expected in (os.environ['FE_SHA'], os.environ['FE_TARGET_SHA'])
                and [v for v in c['Env'] if v.startswith('QC_EXPECTED_FE_SHA=')] == [f'QC_EXPECTED_FE_SHA={expected}'], 'fe_expected')
    if '/fixture/signals' in binds:
        require(Path(binds['/fixture/signals']['Source']) == STATE.parent / 'signals', 'signals_source')
    if role in ('postgres', 'redis'):
        require(c['Entrypoint'] == ['docker-entrypoint.sh'] and c['Cmd'] == ['postgres' if role == 'postgres' else 'redis-server'], 'store_entrypoint')
    if role == 'redis':
        require(c['User'] == '', 'redis_bootstrap_user')
    if role == 'route-init':
        require(hc['ReadonlyRootfs'] is True and hc.get('Tmpfs') == {p: 'ro,nosuid,nodev,noexec' for p in ('/data', '/config')}, 'init_scratch')
    if role in ('browser', 'browser-marker'):
        require(c['User'] == f"{os.environ['QC_RUNNER_UID']}:{os.environ['QC_RUNNER_GID']}" and hc['ReadonlyRootfs'] is True
                and hc.get('Tmpfs') == {'/tmp': 'rw,nosuid,nodev,size=256m,nr_inodes=32768,mode=1777'}, 'browser_scratch')
    if role == 'gateway-migrate':
        require(hc.get('Tmpfs', {}) == {}, 'migrate_tmpfs')
    if role == 'gateway' and os.environ.get('QC_ASG1') == '1':
        expected_flag = 'ATTENDANCE_SELF_CHECKIN_ENABLED=' + os.environ['QC_ASG1_GATEWAY_ATT']
        require([v for v in c['Env'] if v.startswith('ATTENDANCE_SELF_CHECKIN_ENABLED=')] == [expected_flag], 'asg1_gateway_flag')
    if role in ('gateway', 'worker', 'gateway-migrate'):
        vars_ = dict(v.split('=', 1) for v in c['Env'])
        db = urlsplit(vars_['DATABASE_URL'])
        if os.environ.get('QC_ASG1') == '1':
            require(db.path == '/qc' and db.port == 5432 and db.query == 'sslmode=disable' and not db.fragment, 'asg1_local_database')
            if role != 'gateway-migrate':
                require(vars_['REDIS_URL'] == 'redis://redis:6379/0', 'asg1_local_redis')
        if role == 'gateway-migrate':
            require(vars_['APP_ENV'] == 'dev' and db.hostname == '127.0.0.1' and db.username == 'postgres', 'migrate_loopback')
        else:
            require(vars_['APP_ENV'] == 'test' and db.hostname == 'postgres' and db.username == 'edupilot_app'
                    and urlsplit(vars_['REDIS_URL']).hostname == 'redis' and vars_['LLM_PROVIDER'] == 'fake'
                    and vars_['LLM_DECISION_ALLOW_REAL'] == 'false' and vars_['SMTP_HOST'] == 'mailpit' and vars_['SMTP_PORT'] == '1025'
                    and vars_['BLOB_ENDPOINT'] == 'minio:9000', 'backend_internal_services')
        require(db.scheme == 'postgres' and db.port == 5432 and db.path == '/qc', 'backend_database')
    if role in OWNERS:
        require('Dns' in hc and hc['Dns'] == ['127.0.0.1'], 'owner_dns')
        require('Sysctls' in hc and hc['Sysctls'] == SYSC, 'owner_sysctls')
        require(isinstance(ns.get('Networks'), dict) and set(ns['Networks']) == {NETWORK}
                and ns['Networks'][NETWORK]['DriverOpts'] == ENDPOINT, 'owner_endpoint')
    else:
        require('Dns' in hc and hc['Dns'] in (None, []), 'shared_dns')
        # Moby v28 HostConfig.Sysctls is omitted when empty; other shapes are not equivalent.
        require(hc.get('Sysctls', {}) == {}, 'shared_sysctls')
        require(ns.get('Networks') == {}, 'shared_networks')


def proc_status(pid):
    proc = Path('/proc') / str(pid)
    started = lambda: (proc / 'stat').read_text().rsplit(')', 1)[1].split()[19]
    stamp = started()
    status = dict(line.split(':', 1) for line in (proc / 'status').read_text().splitlines() if ':' in line)
    require(started() == stamp and status['NSpid'].split()[-1] == '1', 'process_pid')
    return status, stamp


def store_status(role, cid):
    obj = record('docker', 'inspect', cid)
    refs = json.loads((STATE / 'images').read_text())
    labels = obj['Config']['Labels']
    require(obj['Id'] == cid and obj['Image'] == refs[role] and labels['com.docker.compose.project'] == PROJECT
            and labels['com.docker.compose.service'] == role, 'store_identity')
    st = obj['State']
    state, running, exit_code, oom = (st[k] for k in ('Status', 'Running', 'ExitCode', 'OOMKilled'))
    require(state in ('created', 'running', 'paused', 'restarting', 'exited', 'dead', 'removing')
            and type(running) is bool and type(oom) is bool and type(exit_code) is int and 0 <= exit_code <= 255,
            'store_state_shape')
    health, streak, hc_exit, hint = 'none', 'na', 'na', 'none'
    if (hc := st.get('Health')) is not None:
        health, streak, logs = hc['Status'], hc['FailingStreak'], hc.get('Log')
        require(health in ('none', 'starting', 'healthy', 'unhealthy') and type(streak) is int
                and 0 <= streak <= 99999 and (logs is None or isinstance(logs, list) and len(logs) <= 5),
                'store_health_shape')
        if logs:
            hc_exit = logs[-1]['ExitCode']
            require(type(hc_exit) is int and -1 <= hc_exit <= 255, 'store_health_exit')
            if hc_exit != 0:
                output = logs[-1]['Output'].casefold()
                hint = ('missing' if any(s in output for s in ('not found', 'no such file'))
                        else 'permission' if any(s in output for s in ('permission denied', 'operation not permitted'))
                        else 'refused' if 'connection refused' in output else 'other')
    cap_config, cap_pid = 'ok', 'na'
    try:
        require_caps(obj['HostConfig'], role)
    except Reject:
        cap_config = 'mismatch'
    if running and type(st['Pid']) is int and st['Pid'] > 0:
        cap_pid = 'unavailable'
        try:
            status, _ = proc_status(st['Pid'])
            masks = [int(status[k], 16) for k in ('CapEff', 'CapPrm', 'CapInh', 'CapAmb')]
            bound = BOUNDS.get(role, 0)
            if (int(status['CapBnd'], 16) != bound or status['NoNewPrivs'].strip() != '1'
                    or any(mask & ~bound for mask in masks)):
                cap_pid = 'mismatch'
            else:
                cap_pid = 'within_bound' if any(masks) else 'zero'
        except (Reject, OSError, KeyError, ValueError, IndexError):
            pass
    print(f'STORE {role} state={state} running={int(running)} health={health} streak={streak} exit={exit_code}'
          f' oom={int(oom)} health_exit={hc_exit} hint={hint} cap_config={cap_config} cap_pid={cap_pid}')


def process(obj, role):
    st = obj['State']
    pid = st['Pid']
    require(type(pid) is int and pid > 0 and st['Running'] is True and st['Restarting'] is False, 'process_state')
    status, stamp = proc_status(pid)
    require(all(int(status[k], 16) == 0 for k in ('CapEff', 'CapPrm', 'CapInh', 'CapAmb'))
            and int(status['CapBnd'], 16) == BOUNDS.get(role, 0) and status['NoNewPrivs'].strip() == '1', 'process_caps')
    if role in ('postgres', 'redis'):
        expected = 'postgres' if role == 'postgres' else 'redis-server'
        uid, gid = (status[k].split() for k in ('Uid', 'Gid'))
        user_id, group_id = (cmd('docker', 'exec', '--user', role, obj['Id'], 'id', opt).decode().strip() for opt in ('-u', '-g'))
        require(status['Name'].strip() == expected and obj['State']['Health']['Status'] == 'healthy'
                and uid == [user_id] * 4 and gid == [group_id] * 4 and int(user_id) > 0, 'store_daemon')
    tag = [obj['Id'], obj['Image'], pid, st['StartedAt'], stamp]
    path = STATE / role
    require(not path.exists() or json.loads(path.read_text()) == tag, 'process_restarted')
    path.write_text(json.dumps(tag))


def resolve(cid):
    # Stream only this one runtime-generated resolver file; do not unpack on disk.
    blob = cmd('docker', 'cp', f'{cid}:/etc/resolv.conf', '-')
    require(len(blob) <= 16_384, 'resolver_size')
    with tarfile.open(fileobj=io.BytesIO(blob), mode='r:') as archive:
        members = archive.getmembers()
        require(len(members) == 1 and members[0].name == 'resolv.conf' and members[0].isfile()
                and 0 < members[0].size <= 4096, 'resolver_shape')
        lines = [line.split('#', 1)[0].split() for line in archive.extractfile(members[0]).read().decode().splitlines()]
    require([a for a in lines if a and a[0] == 'nameserver'] == [['nameserver', '127.0.0.11']], 'resolver_nameserver')


def namespace_probe(cid, role, address, default):
    caddy = json.loads((STATE / 'images').read_text())['caddy']
    side = cmd('docker', 'create', '-i', '--pull', 'never', '--read-only', '--log-driver', 'none',
               '--network', f'container:{cid}', '--ipc', 'private', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
               '--tmpfs', '/data:ro,nosuid,nodev,noexec', '--tmpfs', '/config:ro,nosuid,nodev,noexec',
               '--entrypoint', '/bin/sh', caddy, '-s', '--', role, str(address), '1' if default else '0').decode().strip()
    require(CID.fullmatch(side), 'probe_id')
    try:
        info = record('docker', 'inspect', side)
        hc = info['HostConfig']
        require(info['Image'] == caddy and hc['NetworkMode'] == f'container:{cid}' and hc['ReadonlyRootfs'] is True
                and hc['CapDrop'] == ['ALL'] and hc['CapAdd'] in (None, []) and hc['Privileged'] is False
                and hc['SecurityOpt'] == ['no-new-privileges:true'] and hc['PidMode'] == '' and hc['IpcMode'] == 'private'
                and hc['PortBindings'] in (None, {}) and hc['PublishAllPorts'] is False
                and hc['Tmpfs'] == {p: 'ro,nosuid,nodev,noexec' for p in ('/data', '/config')}
                and all(m['Type'] == 'tmpfs' and m['Destination'] in ('/data', '/config') for m in info['Mounts']), 'probe_config')
        try:
            ans = cmd('docker', 'start', '-ai', side, stdin=(FIXTURE / 'netns.sh').read_bytes()).decode()
        except sp.CalledProcessError as exc:
            value = exc.stdout.decode().strip()
            if value in {'FAIL:' + key for key in ('proc', 'interfaces', 'ipv6', 'forwarding', 'sockets', 'caddy_tcp443',
                         'caddy_udp443', 'peer_tcp8080', 'rules_v4', 'rules_v6', 'routes_v4', 'iflink')}:
                raise Reject('probe_' + role.replace('-', '_') + '_' + value[5:]) from None
            raise Reject('probe_exec') from None
        match = re.fullmatch(rf'OK:{role}:{int(default)}:([1-9][0-9]*):([1-9][0-9]*):([0-9a-f:]{{17}})\n', ans)
        require(match, 'probe_sentinel')
        return int(match[1]), int(match[2]), match[3]
    finally:
        try:
            cmd('docker', 'stop', '--time', '1', side)
        finally:
            cmd('docker', 'rm', '-v', side)


def host(bridge, peers):
    links = json.loads(cmd('ip', '-j', '-d', 'link', 'show'))
    addrs = json.loads(cmd('ip', '-j', 'address', 'show'))
    names = {r['ifindex']: r['ifname'] for r in links}
    by_index = {r['ifindex']: r for r in addrs}
    require(len(names) == len(links) == len(set(names.values())) == len(addrs) == len(by_index)
            and names == {i: r['ifname'] for i, r in by_index.items()}, 'host_addr_shape')
    br = next((r for r in links if r['ifname'] == bridge), None)
    require(br and br['linkinfo']['info_kind'] == 'bridge' and br.get('master') is None, 'host_bridge')
    members = [r for r in links if r.get('master') in (bridge, br['ifindex'])]
    require(len(members) == len(peers) and {r['ifindex'] for r in members} == peers.keys()
            and all(r['linkinfo']['info_kind'] == 'veth' and r['link_index'] == peers[r['ifindex']] for r in members), 'host_members')
    for idx, row in by_index.items():
        entries = row['addr_info']
        if idx == br['ifindex'] or idx in peers:
            require(len(entries) <= 1 and all(x['family'] == 'inet6' and x['scope'] == 'link' and x['prefixlen'] == 64
                    and ip.ip_address(x['local']) in LL for x in entries), 'host_l3_address')
        for x in entries:
            require(x['family'] in ('inet', 'inet6'), 'host_l3_family')
            if x['family'] == 'inet':
                require(not ip.ip_interface(f"{x['local']}/{x['prefixlen']}").network.overlaps(LAN), 'host_subnet_overlap')
    interfaces = {bridge, *(names[i] for i in peers)}
    routes = json.loads(cmd('ip', '-j', '-4', 'route', 'show', 'table', 'all'))
    require(not any(r.get('dev') in interfaces or any(hop.get('dev') in interfaces for hop in r.get('nexthops', []))
                    for r in routes), 'host_ipv4_route')
    conf = Path('/proc/sys/net/ipv4/conf')
    require(all((conf / iface / flag).read_text().strip() == '0' for iface in {*names.values(), 'all', 'default'}
                for flag in ('proxy_arp', 'proxy_arp_pvlan')) and json.loads(cmd('ip', '-j', '-4', 'neigh', 'show', 'proxy')) == [], 'host_proxy_arp')


def topology(phase, owners):
    expected = {'stores': STORES, 'full-before': OWNERS, 'full-after': OWNERS, 'drained': OWNERS - {'gateway', 'worker'}}[phase]
    require(owners.keys() == expected and len(set(owners.values())) == len(owners), 'owner_set')
    net = record('docker', 'network', 'inspect', NETWORK)
    require(net['Name'] == NETWORK and CID.fullmatch(net['Id']) and net['Driver'] == 'bridge' and net['Internal'] is True
            and net['EnableIPv6'] is False and net['Options'] == {'com.docker.network.bridge.gateway_mode_ipv4': 'isolated'}
            and net['IPAM']['Config'] == [{'Subnet': str(LAN), 'IPRange': str(RANGE), 'Gateway': '172.29.250.1'}]
            and set(net['Containers']) == set(owners.values()), 'network_inspect')
    peers, addresses = {}, set()
    for role, cid in sorted(owners.items()):
        obj = record('docker', 'inspect', cid)
        config(obj, role, cid, NETWORK)
        process(obj, role)
        end = obj['NetworkSettings']['Networks'][NETWORK]
        member = net['Containers'][cid]
        addr = ip.ip_interface(member['IPv4Address'])
        fixed = {'caddy': '172.29.250.2', 'peer': '172.29.250.3'}.get(role)
        require(addr.network == LAN and addr.ip not in addresses
                and (str(addr.ip) == fixed if fixed else addr.ip in RANGE)
                and member['IPv6Address'] == end['GlobalIPv6Address'] == ''
                and member['EndpointID'] == end['EndpointID'] and end['NetworkID'] == net['Id']
                and str(addr.ip) == end['IPAddress'], 'network_endpoint_identity')
        addresses.add(addr.ip)
        resolve(cid)
        interface, peer, mac = namespace_probe(cid, role, addr, role == 'caddy' and phase in ('full-after', 'drained'))
        require(peer not in peers and mac == member['MacAddress'] == end['MacAddress'], 'network_iflink')
        peers[peer] = interface
        # The same PID and namespace owner must still be active after reading the helper.
        process(record('docker', 'inspect', cid), role)
    host('br-' + net['Id'][:12], peers)


def main(argv):
    action, *args = argv
    if action == 'freeze' and not args:
        freeze_images()
    elif action == 'phase':
        phase, *ids = args
        pairs = [v.split('=', 1) for v in ids]
        owners = dict(pairs)
        require(len(owners) == len(pairs) and all(CID.fullmatch(cid) for cid in owners.values()), 'owner_ids')
        topology(phase, owners)
    elif action == 'store_status':
        role, cid = args
        require(role in STORES and CID.fullmatch(cid), 'store_identity')
        store_status(role, cid)
        return
    elif action in ('owner', 'shared', 'exited'):
        role, cid, *parent = args
        require(CID.fullmatch(cid), 'container_id')
        if action == 'owner':
            require(role in OWNERS and not parent, 'owner_role')
            config(record('docker', 'inspect', cid), role, cid, NETWORK)
        else:
            require(role in SIDEKICKS and len(parent) == 1 and CID.fullmatch(parent[0]), 'shared_role')
            obj = record('docker', 'inspect', cid)
            config(obj, role, cid, f'container:{parent[0]}')
            st = obj['State']
            parent_obj = record('docker', 'inspect', parent[0])
            process(parent_obj, SIDEKICKS[role])
            if action == 'shared':
                require(st['Status'] == 'created' and st['Pid'] == 0, 'shared_started_early')
            else:
                require(st['Status'] == 'exited' and not st['OOMKilled'] and st['Pid'] == 0, 'shared_exit_state')
                resolver = obj.get('ResolvConfPath')
                require(isinstance(resolver, str) and resolver.startswith('/') and resolver == parent_obj.get('ResolvConfPath'),
                        'shared_dns_path')
                code = st.get('ExitCode')
                require(type(code) is int and 0 <= code <= 255, 'shared_exit_code')
                print(f"EXIT:{code}")
                return
    else:
        raise Reject('input')
    print('OK:lan_stack')


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except Reject as error:
        print(f'FAIL:{error.args[0]}')
        sys.exit(1)
    except (OSError, sp.SubprocessError, ValueError, TypeError, KeyError, IndexError, tarfile.TarError, AttributeError):
        print('FAIL:lan_tool_or_schema')
        sys.exit(1)
