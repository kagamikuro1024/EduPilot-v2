"""Read-only gate for the public marker. It proves no L3 uplink, not L2 isolation."""

import ipaddress
import json
from pathlib import Path
import subprocess
import sys


LAN = ipaddress.IPv4Network('172.29.250.0/28')
LINK_LOCAL = ipaddress.IPv6Network('fe80::/64')


def check(bridge, sandbox_peers, links, addresses, proxy_arp_is_off):
    found = [link for link in links if link['ifname'] == bridge]
    if len(found) != 1 or found[0].get('linkinfo', {}).get('info_kind') != 'bridge' or found[0].get('master') is not None:
        return 'host_bridge_shape'
    members = [link for link in links if link.get('master') in (bridge, found[0]['ifindex'])]
    if (len(members) != 2 or sorted(link['ifindex'] for link in members) != sorted(sandbox_peers)
            or any(link.get('linkinfo', {}).get('info_kind') != 'veth' for link in members)):
        return 'host_bridge_members'
    names = {link['ifindex']: link['ifname'] for link in links}
    by_index = {}
    for row in addresses:
        idx = row['ifindex']
        if idx in by_index or names.get(idx) != row['ifname'] or not isinstance(row['addr_info'], list):
            return 'host_addr_schema'
        by_index[idx] = row['addr_info']
    if by_index.keys() != names.keys():
        return 'host_addr_schema'
    if any(by_index[link['ifindex']] for link in members):
        return 'host_member_address'
    for iface in addresses:
        for addr in iface['addr_info']:
            if addr['family'] == 'inet':
                if iface['ifname'] == bridge:
                    return 'host_has_v4'
                network = ipaddress.IPv4Interface(f"{addr['local']}/{addr['prefixlen']}").network
                if network.overlaps(LAN):
                    return 'host_v4_overlap'
            elif addr['family'] != 'inet6':
                return 'host_addr_schema'
    bridge_addrs = by_index[found[0]['ifindex']]
    if len(bridge_addrs) > 1:
        return 'host_bridge_multi_addr'
    for addr in bridge_addrs:
        if (addr['scope'] != 'link' or addr['prefixlen'] != 64
                or ipaddress.IPv6Address(addr['local']) not in LINK_LOCAL):
            return 'host_has_v6_other'
    if not proxy_arp_is_off():
        return 'host_proxy_arp'
    return None


def query(*args):
    return json.loads(subprocess.check_output(['ip', '-j', *args], stderr=subprocess.DEVNULL, timeout=4))


def proxy_arp_is_off():
    conf = Path('/proc/sys/net/ipv4/conf')
    known = {path.name for path in conf.iterdir()}
    if not {'all', 'default', 'lo'} <= known:
        raise ValueError('missing conf')
    return all((conf / iface / key).read_text().strip() == '0'
               for iface in known for key in ('proxy_arp', 'proxy_arp_pvlan')) and query('-4', 'neigh', 'show', 'proxy') == []


if __name__ == '__main__':
    try:
        links = query('-d', 'link', 'show')
        addresses = query('address', 'show')
    except (OSError, subprocess.SubprocessError):
        print('host_ip_exec'); sys.exit(1)
    except (ValueError, TypeError):
        print('host_addr_schema'); sys.exit(1)
    try:
        result = check(sys.argv[1], [int(i) for i in sys.argv[2:]], links, addresses, proxy_arp_is_off)
    except (KeyError, TypeError, ValueError):
        result = 'host_addr_schema'
    except (OSError, subprocess.SubprocessError):
        result = 'host_proxy_arp_read'
    if result:
        print(result)
        sys.exit(1)
