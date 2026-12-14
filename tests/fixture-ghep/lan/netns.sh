#!/bin/sh
set -eu
role=$1 address=$2 with_default=$3
failure=proc
trap 'if [ "$?" -ne 0 ]; then printf "FAIL:%s\n" "$failure"; fi' EXIT
for cap in Inh Prm Eff Bnd Amb; do grep -Eq "^Cap$cap:[[:space:]]+0+$" /proc/self/status; done
grep -Eq '^NoNewPrivs:[[:space:]]+1$' /proc/self/status
failure=interfaces
[ "$(ls /sys/class/net)" = "$(printf 'eth0\nlo')" ]
lo=$(ip -4 addr show dev lo)
eth=$(ip -4 addr show dev eth0)
for kind in lo eth; do
  if [ "$kind" = lo ]; then lines=$lo expected=127.0.0.1/8; else lines=$eth expected=$address; fi
  printf '%s\n' "$lines" | awk -v expected="$expected" '$1=="inet" {n++; if ($2!=expected) bad=1} END {exit (bad || n!=1)}'
done
failure=ipv6
for iface in all default lo eth0; do
  value=$(cat "/proc/sys/net/ipv6/conf/$iface/disable_ipv6")
  [ "$value" = 1 ]
done
v6=$(cat /proc/net/if_inet6)
[ -z "$v6" ]
v6=$(ip -6 addr show)
printf '%s\n' "$v6" | awk '$1=="inet6" {bad=1} END {exit bad+0}'
v6=$(ip -6 route show table all)
[ -z "$v6" ]
failure=forwarding
v4=$(cat /proc/sys/net/ipv4/ip_forward)
[ "$v4" = 0 ]
for iface in all default lo eth0; do
  for flag in proxy_arp proxy_arp_pvlan; do
    value=$(cat "/proc/sys/net/ipv4/conf/$iface/$flag")
    [ "$value" = 0 ]
  done
done
awk 'FNR>1 && tolower($3) ~ /[89a-f]$/ {bad=1} END {exit bad+0}' /proc/net/arp
failure=sockets
awk 'FNR>1 && NF {bad=1} END {exit bad+0}' /proc/net/raw /proc/net/raw6 /proc/net/packet
awk 'FNR>1 && $2 ~ /:0035$/ && $2 !~ /^0B00007F:/ {bad=1} END {exit bad+0}' /proc/net/tcp /proc/net/udp
awk '
  function not_native(endpoint, a) {
    split(toupper(endpoint),a,":")
    return length(a[1])==32 && a[1] ~ /^[0-9A-F]+$/ && (a[1] ~ /^0+$/ || substr(a[1],1,24)=="0000000000000000FFFF0000")
  }
  FNR>1 && NF {if (!not_native($2) || !not_native($3) || $2 ~ /:0035$/) bad=1}
  END {exit bad+0}
' /proc/net/tcp6 /proc/net/udp6
if [ "$role" = caddy ]; then
  failure=caddy_tcp443
  awk 'FNR>1 && $2 ~ /:01BB$/ && $4=="0A" {n++; if ($2!="0100007F:01BB") bad=1} END {exit (bad || n!=1)}' /proc/net/tcp /proc/net/tcp6
  failure=caddy_udp443
  awk 'FNR>1 && $2 ~ /:01BB$/ {n++; if ($2!="0100007F:01BB") bad=1} END {exit (bad || n!=1)}' /proc/net/udp /proc/net/udp6
elif [ "$role" = peer ]; then
  failure=peer_tcp8080
  awk 'FNR>1 && $2 ~ /:1F90$/ && $4=="0A" {n++; if ($2!="03FA1DAC:1F90") bad=1} END {exit (bad || n!=1)}' /proc/net/tcp /proc/net/tcp6
fi
for family in 4 6; do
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
failure=routes_v4
routes=$(ip -4 route show table all)
printf '%s\n' "$routes" | awk -v need="$with_default" -v cidr="$address" '
  function tail_ok(start, table, scope, src, i, seen) {
    for (i=start; i<=NF; i+=2) {
      if (i==NF || (seen[$i]++)) return 0
      if ($i=="table" && table=="local" && ($(i+1)=="local" || $(i+1)=="255")) continue
      if ($i=="scope" && $(i+1)==scope) continue
      if ($i=="src" && $(i+1)==src) continue
      if ($i=="proto" && $(i+1)=="kernel") continue
      return 0
    }
    return table=="" || seen["table"]
  }
  BEGIN {split(cidr,a,"/"); addr=a[1]}
  ++seen_route[$1 SUBSEP $2 SUBSEP $3 SUBSEP $4]>1 {bad=1; next}
  $1=="172.29.250.0/27" && $2=="dev" && $3=="eth0" && tail_ok(4,"","link",addr) {connected++; next}
  NF==5 && $1=="default" && $2=="via" && $3=="172.29.250.3" && $4=="dev" && $5=="eth0" {d++; next}
  $1=="local" && $3=="dev" && $4=="eth0" && $2==addr && tail_ok(5,"local","host",addr) {next}
  $1=="local" && $3=="dev" && $4=="lo" && ($2=="127.0.0.0/8" || $2=="127.0.0.1") && tail_ok(5,"local","host","127.0.0.1") {next}
  $1=="broadcast" && $3=="dev" && $4=="eth0" && ($2=="172.29.250.0" || $2=="172.29.250.31") && tail_ok(5,"local","link",addr) {next}
  $1=="broadcast" && $3=="dev" && $4=="lo" && ($2=="127.0.0.0" || $2=="127.255.255.255") && tail_ok(5,"local","link","127.0.0.1") {next}
  {bad=1}
  END {exit (bad || connected!=1 || d+0!=need)}'
failure=iflink
idx=$(cat /sys/class/net/eth0/ifindex)
link=$(cat /sys/class/net/eth0/iflink)
mac=$(cat /sys/class/net/eth0/address)
printf 'OK:%s:%s:%s:%s:%s\n' "$role" "$with_default" "$idx" "$link" "$mac"
