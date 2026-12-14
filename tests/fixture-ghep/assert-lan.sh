#!/bin/sh
# Read-only check executed in the designated runtime container, not on the host netns.
set -eu
failure=shell_start
trap 'rc=$?; if [ "$rc" != 0 ]; then printf "%s\n" "$failure"; fi' EXIT
role=${1:-}
phase=${2:-}
case "$role" in
  caddy) address=172.29.250.2 ;;
  peer) address=172.29.250.3 ;;
  *) exit 1 ;;
esac
case "$phase" in before|after) ;; *) exit 1 ;; esac
scope=${3:-all}
case "$scope" in
  all|security|ipv6|ipv4|dns|sockets|rules_v4|rules_v6|routes) ;;
  tcp443|udp443|reachability) [ "$role" = caddy ] ;;
  *) exit 1 ;;
esac
check() { [ "$scope" = all ] || [ "$scope" = "$1" ]; }

if check security; then
failure=runtime_caps
grep -Eq '^CapEff:[[:space:]]+0+$' /proc/1/status
grep -Eq '^CapPrm:[[:space:]]+0+$' /proc/1/status
grep -Eq '^CapBnd:[[:space:]]+0+$' /proc/1/status
grep -Eq '^NoNewPrivs:[[:space:]]+1$' /proc/1/status
failure=forwarding
[ "$(cat /proc/sys/net/ipv4/ip_forward)" = 0 ]
failure=proxy_arp
for iface in all default lo eth0; do
  for flag in proxy_arp proxy_arp_pvlan; do
    value=$(cat "/proc/sys/net/ipv4/conf/$iface/$flag")
    [ "$value" = 0 ]
  done
done
awk 'FNR>1 && tolower($3) ~ /[89a-f]$/ {bad=1} END {exit bad+0}' /proc/net/arp
fi
if check ipv6; then
failure=ipv6_sysctls
for iface in all default lo eth0; do
  value=$(cat "/proc/sys/net/ipv6/conf/$iface/disable_ipv6")
  [ "$value" = 1 ]
done
failure=ipv6_if_inet6
v6_interfaces=$(cat /proc/net/if_inet6)
[ -z "$v6_interfaces" ]
failure=ipv6_address
v6_addresses=$(ip -6 addr show)
printf '%s\n' "$v6_addresses" | awk '$1=="inet6" {found=1} END {exit found+0}'
failure=ipv6_route
v6_routes=$(ip -6 route show table all)
[ -z "$v6_routes" ]
fi
if check ipv4; then
failure=interfaces
set -- /sys/class/net/*
[ "$*" = '/sys/class/net/eth0 /sys/class/net/lo' ]
failure=ipv4_loopback
lo_addresses=$(ip -4 addr show dev lo)
printf '%s\n' "$lo_addresses" | awk '
  $1=="inet" {n++; if ($2!="127.0.0.1/8") bad=1}
  END {exit (bad || n!=1)}
'
failure=ipv4_address
addresses=$(ip -4 addr show dev eth0)
printf '%s\n' "$addresses" | awk -v ip="$address/28" '
  $1=="inet" {n++; if ($2!=ip) bad=1}
  END {exit (bad || n!=1)}
'
fi
if check dns; then
failure=dns_runtime
[ "$(awk '$1=="nameserver" {print $2}' /etc/resolv.conf)" = 127.0.0.11 ]
# No DNS listener at the configured upstream, loopback port 53; embedded DNS uses Docker's own socket.
failure=dns_listener
awk '$2 ~ /^0100007F:0035$|^00000000:0035$/ {bad=1} END {exit bad+0}' /proc/net/tcp /proc/net/udp
fi
if check sockets; then
failure=raw_packet_socket
awk 'FNR>1 && NF {bad=1} END {exit bad+0}' /proc/net/raw /proc/net/raw6 /proc/net/packet
failure=ipv6_socket
# An inactive wildcard is not a route, and an IPv4-mapped endpoint is IPv4.
# Anything connected/listening on a native nonzero IPv6 address is a failure.
awk '
  function no_native(local,    a) {
    split(toupper(local),a,":")
    return length(a[1])==32 && a[1] ~ /^[0-9A-F]+$/ &&
      (a[1] ~ /^0+$/ || substr(a[1],1,24)=="0000000000000000FFFF0000")
  }
  FNR>1 && NF {if (!no_native($2) || !no_native($3)) bad=1}
  END {exit bad+0}
' /proc/net/tcp6 /proc/net/udp6
fi
if [ "$role" = caddy ] && check tcp443; then
  failure=caddy_tcp443
  awk '
    FNR>1 && $2 ~ /:01BB$/ && $4=="0A" {
      if (FILENAME!="/proc/net/tcp" || $2!="0100007F:01BB") bad=1
      n++
    }
    END {exit (bad || n!=1)}
  ' /proc/net/tcp /proc/net/tcp6
fi
if [ "$role" = caddy ] && check udp443; then
  failure=caddy_udp443
  awk '
    FNR>1 && $2 ~ /:01BB$/ {
      if (FILENAME!="/proc/net/udp" || $2!="0100007F:01BB") bad=1
      n++
    }
    END {exit (bad || n!=1)}
  ' /proc/net/udp /proc/net/udp6
fi

need_default=0
if [ "$role" = caddy ] && [ "$phase" = after ]; then need_default=1; fi
for family in 4 6; do
  check "rules_v$family" || continue
  failure=rules_v$family
  rules=$(ip "-$family" rule show)
  printf '%s\n' "$rules" | awk -v family="$family" '
    !NF && family==6 {next}
    NF!=5 || $2!="from" || $3!="all" || $4!="lookup" {bad=1; next}
    $1=="0:" && ($5=="local" || $5=="255") && !m && !d {l++; next}
    $1=="32766:" && ($5=="main" || $5=="254") && !d {m++; next}
    $1=="32767:" && ($5=="default" || $5=="253") {d++; next}
    {bad=1}
    END {
      if (family==4) exit (bad || l!=1 || m!=1 || d!=1)
      exit (bad || (l+m+d>0 && (l!=1 || m!=1 || d>1)))
    }
  '
done
if check routes; then
failure=routes_v4
routes=$(ip -4 route show table all)
printf '%s\n' "$routes" | awk -v need="$need_default" -v ip="$address" '
  function tail_ok(start, table, scope, src,  i,seen) {
    for (i=start; i<=NF; i+=2) {
      if (i==NF || (seen[$i]++)) return 0
      if ($i=="table" && table!="" && ($(i+1)==table || (table=="local" && $(i+1)=="255"))) continue
      if ($i=="scope" && $(i+1)==scope) continue
      if ($i=="src" && $(i+1)==src) continue
      if ($i=="proto" && $(i+1)=="kernel") continue
      return 0
    }
    return table=="" || seen["table"]
  }
  ++routes_seen[$1 SUBSEP $2 SUBSEP $3 SUBSEP $4]>1 {bad=1; next}
  $1=="172.29.250.0/28" && $2=="dev" && $3=="eth0" && tail_ok(4,"","link",ip) {connected++; next}
  NF==5 && $1=="default" && $2=="via" && $3=="172.29.250.3" && $4=="dev" && $5=="eth0" {d++; next}
  $1=="local" && $3=="dev" && $4=="eth0" && $2==ip && tail_ok(5,"local","host",ip) {next}
  $1=="local" && $3=="dev" && $4=="lo" && ($2=="127.0.0.0/8" || $2=="127.0.0.1") && tail_ok(5,"local","host","127.0.0.1") {next}
  $1=="broadcast" && $3=="dev" && $4=="eth0" && ($2=="172.29.250.0" || $2=="172.29.250.15") && tail_ok(5,"local","link",ip) {next}
  $1=="broadcast" && $3=="dev" && $4=="lo" && ($2=="127.0.0.0" || $2=="127.255.255.255") && tail_ok(5,"local","link","127.0.0.1") {next}
  {bad=1}
  END {exit (bad || connected!=1 || d+0!=need)}
'
fi
if [ "$role" = caddy ] && check reachability; then
  failure=peer_unreachable
  [ "$(wget -q -T 3 -O - http://172.29.250.3:8080/marker)" = QC_LAN_PEER ]
fi
printf 'OK:%s:%s:%s\n' "$role" "$phase" "$scope"
