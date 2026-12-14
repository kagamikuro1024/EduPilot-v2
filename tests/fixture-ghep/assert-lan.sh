#!/bin/sh
# Read-only check executed in the designated runtime container, not on the host netns.
set -eu
role=$1
phase=$2
case "$role" in
  caddy) address=172.29.250.2 ;;
  peer) address=172.29.250.3 ;;
  *) exit 1 ;;
esac
case "$phase" in before|after) ;; *) exit 1 ;; esac

grep -Eq '^CapEff:[[:space:]]+0+$' /proc/1/status
grep -Eq '^CapBnd:[[:space:]]+0+$' /proc/1/status
[ "$(cat /proc/sys/net/ipv4/ip_forward)" = 0 ]
[ "$(cat /proc/sys/net/ipv6/conf/all/disable_ipv6)" = 1 ]
[ -z "$(ip -6 addr show)" ]
[ -z "$(ip -6 route show)" ]
set -- /sys/class/net/*
[ "$*" = '/sys/class/net/eth0 /sys/class/net/lo' ]
ip -4 addr show dev eth0 | grep -Fq "inet $address/28 "
[ "$(awk '$1=="nameserver" {print $2}' /etc/resolv.conf)" = 127.0.0.11 ]
# No DNS listener at the configured upstream, loopback port 53; embedded DNS uses Docker's own socket.
awk '$2 ~ /^0100007F:0035$|^00000000:0035$/ {bad=1} END {exit bad+0}' /proc/net/tcp /proc/net/udp

routes=$(ip -4 route show)
connected='172.29.250.0/28 dev eth0'
if [ "$role" = caddy ] && [ "$phase" = after ]; then
  [ "$(ip -4 route show default)" = 'default via 172.29.250.3 dev eth0' ]
  [ "$(printf '%s\n' "$routes" | awk -v c="$connected" 'index($0,c)==1 {n++} /^default via 172\.29\.250\.3 dev eth0$/ {n++} END {if (NR!=2 || n!=2) exit 1; print n}')" = 2 ]
else
  [ "$(printf '%s\n' "$routes" | awk -v c="$connected" 'index($0,c)==1 {n++} END {if (NR!=1 || n!=1) exit 1; print n}')" = 1 ]
fi
if [ "$role" = caddy ]; then
  [ "$(wget -q -T 3 -O - http://172.29.250.3:8080/marker)" = QC_LAN_PEER ]
fi
