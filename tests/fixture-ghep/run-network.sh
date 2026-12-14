#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-marker-r6 ]] || exit 1
[[ ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ && ${GITHUB_RUN_ATTEMPT:-} =~ ^[0-9]+$ ]] || exit 1
[[ ${GITHUB_SHA:-} =~ ^[a-f0-9]{40}$ ]] || exit 1
umask 077
out="${RUNNER_TEMP:?}/fixture-ghep-evidence"
mkdir -m 700 -- "$out"
note() { printf '%s\n' "$*" | tee -a "$out/preflight.txt"; }
fail() { note "FAIL $1"; exit 1; }
step() {
  local name=$1
  shift
  note "START $name"
  "$@" >/dev/null 2>&1 || fail "$name"
  note "OK $name"
}
root=$(cd -P -- "${GITHUB_WORKSPACE:?}" && pwd)
export QC_FIXTURE="$root/overlay/tests/fixture-ghep" QC_FE="$root/fe"
[[ $(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd) == "$QC_FIXTURE" ]] || fail fixture_path
[[ $(git -C "$root/overlay" rev-parse HEAD 2>/dev/null) == "$GITHUB_SHA" ]] || fail overlay_sha
[[ ! -L $QC_FE && $(git -C "$QC_FE" rev-parse HEAD 2>/dev/null) == d60e1f72a9df401f12bcb05c1cdc21bf641336e0 ]] || fail fe_sha
[[ -f $QC_FIXTURE/network-preflight.mjs && -f $QC_FIXTURE/Browser.Dockerfile ]] || fail fixture_files
scratch=$(mktemp -d "$RUNNER_TEMP/qc-marker.XXXXXX")
unset COMPOSE_FILE COMPOSE_PROFILES DOCKER_HOST DOCKER_CONTEXT
export DOCKER_DEFAULT_PLATFORM=linux/amd64
project="qc_markerr6_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"
compose() { docker compose -p "$project" --env-file /dev/null -f "$QC_FIXTURE/network.compose.yml" "$@"; }
started=false
cleanup() {
  local rc=$?
  trap - EXIT
  if $started && ! compose down --volumes --remove-orphans >/dev/null 2>&1; then note 'FAIL cleanup_compose'; rc=1; fi
  if ! rm -rf -- "$scratch"; then note 'FAIL cleanup_scratch'; rc=1; fi
  exit "$rc"
}
trap cleanup EXIT

docker_root=$(docker info --format '{{.DockerRootDir}}' 2>/dev/null) || fail docker_info
[[ $docker_root == /* ]] || fail docker_info
disk_paths=("$root" "$RUNNER_TEMP" "$docker_root")
if [[ -d /var/lib/containerd ]]; then disk_paths+=(/var/lib/containerd); fi
disk() {
  local phase=$1 gib=$2 path kib i=0
  for path in "${disk_paths[@]}"; do
    ((i+=1))
    kib=$(df -Pk -- "$path" 2>/dev/null | awk 'NR == 2 {print $4}') || fail "disk_$phase"
    [[ $kib =~ ^[0-9]+$ ]] || fail "disk_$phase"
    note "disk $phase fs=$i free_mib=$((kib / 1024)) min_gib=$gib"
    ((kib >= gib * 1024 * 1024)) || fail "disk_$phase"
  done
}
step compose_config compose config --quiet
disk before_caddy 10
step pull_caddy compose pull caddy
caddy_image=$(docker image inspect caddy:2.11-alpine --format '{{.Id}}' 2>/dev/null) || fail marker_image
[[ $caddy_image =~ ^sha256:[0-9a-f]{64}$ ]] || fail marker_image
disk after_caddy 4
disk before_browser 10
note 'START build_browser deadline_s=660'
build_rc=0
timeout --kill-after=10s 11m docker compose -p "$project" --env-file /dev/null -f "$QC_FIXTURE/network.compose.yml" build --pull browser >/dev/null 2>&1 || build_rc=$?
case $build_rc in
  0) note 'OK build_browser' ;;
  124|137) fail build_browser_timeout ;;
  *) fail build_browser ;;
esac
disk after_browser 4

started=true
step marker_create compose create --no-build --pull never caddy peer
instance() {
  local container
  container=$(compose ps --all --quiet "$1" 2>/dev/null) || return 1
  [[ $container =~ ^[0-9a-f]{64}$ ]] || return 1
  printf '%s' "$container"
}
caddy=$(instance caddy) || fail caddy_inspect
peer=$(instance peer) || fail peer_inspect
net="${project}_default"

same_marker_image() {
  local actual
  actual=$(docker inspect "$1" --format '{{.Image}}' 2>/dev/null) || return 1
  [[ $actual == "$caddy_image" ]]
}

gate_codes=(
  unclassified unexpected_output inspect inspect_schema inspect_parse driver internal ipv6_network mode
  bridge_name network_name ipam_schema ipam_subnet ipam_gateway ipam_extra members member_caddy_v4 member_peer_v4
  member_v6_absent member_v6_set network_id host_ip_exec host_has_v4 host_has_v6_other
  host_addr_schema host_bridge_shape host_bridge_members host_bridge_multi_addr host_sandbox_iflink
  host_member_has_v4 host_member_has_v6_other host_member_addr_unknown host_member_multi_addr
  host_v4_overlap host_proxy_arp host_proxy_arp_read
  netns privileged_schema privileged_enabled cap_drop_schema cap_drop_value cap_add_schema cap_add_value
  security_opt_schema security_opt_value dns_config published extra_hosts proxy binds sysctls_config endpoint_sysctls
  shell_start runtime_caps forwarding proxy_arp host_l3_sentinel lan_sentinel lan_exec
  ipv6_sysctls ipv6_if_inet6 ipv6_address ipv6_route interfaces ipv4_address ipv4_loopback dns_runtime dns_listener
  raw_packet_socket ipv6_socket caddy_tcp443 caddy_udp443
  rules_v4 rules_v6 routes_v4 peer_unreachable
)
gate_exit() {
  local result i
  if result=$("$@" 2>/dev/null); then
    if [[ $1 == check_container && ${4:-} == NET_ADMIN ]]; then
      case "$result" in
        matched_bare|matched_prefixed) printf '%s' "$result"; return 0 ;;
      esac
    elif [[ -z $result ]]; then
      return 0
    fi
    return 41 # Unexpected output is a failure; the output remains private.
  fi
  for i in "${!gate_codes[@]}"; do
    if [[ $result == "${gate_codes[i]}" ]]; then return "$((40+i))"; fi
  done
  return 40
}
observe_gate() {
  local stage=$1 rc=0 result
  shift
  note "START $stage" || return 1
  result=$(gate_exit "$@" 2>/dev/null) || rc=$?
  if ((rc)); then
    note "FAIL ${stage}_${gate_codes[rc-40]:-unclassified}"
    return 1
  fi
  note "OK $stage${result:+ $result}"
}
gate() { observe_gate "$@" || exit 1; }

check_lan() {
  local info result bridge caddy_veth peer_veth
  info=$(docker network inspect "$net" 2>/dev/null) || { echo inspect; return 1; }
  result=$(jq -er --arg c "$caddy" --arg p "$peer" --arg net "$net" '
    if type != "array" or length != 1 or (.[0] | type) != "object" then "inspect_schema" else
    .[0] | if .Driver != "bridge" then "driver"
    elif .Internal != true then "internal"
    elif .EnableIPv6 != false then "ipv6_network"
    elif .Options["com.docker.network.bridge.gateway_mode_ipv4"] != "isolated" then "mode"
    elif .Options["com.docker.network.bridge.name"] != null then "bridge_name"
    elif .Name != $net then "network_name"
    elif (.IPAM.Config | type) != "array" or (.IPAM.Config | length) != 1 then "ipam_schema"
    elif .IPAM.Config[0].Subnet != "172.29.250.0/28" then "ipam_subnet"
    elif .IPAM.Config[0].Gateway != "172.29.250.1" then "ipam_gateway"
    elif .IPAM.Config != [{"Subnet":"172.29.250.0/28","Gateway":"172.29.250.1"}] then "ipam_extra"
    elif ((.Containers | keys | sort) != ([$c,$p] | sort)) then "members"
    elif .Containers[$c].IPv4Address != "172.29.250.2/28" then "member_caddy_v4"
    elif .Containers[$p].IPv4Address != "172.29.250.3/28" then "member_peer_v4"
    elif .Containers[$c].IPv6Address == null or .Containers[$p].IPv6Address == null then "member_v6_absent"
    elif .Containers[$c].IPv6Address != "" or .Containers[$p].IPv6Address != "" then "member_v6_set"
    elif (.Id | type) != "string" or (.Id | test("^[0-9a-f]{64}$") | not) then "network_id"
    else "br-" + .Id[0:12] end end
  ' <<< "$info" 2>/dev/null) || { echo inspect_parse; return 1; }
  [[ $result =~ ^br-[0-9a-f]{12}$ ]] || { printf '%s\n' "$result"; return 1; }
  bridge=$result
  caddy_veth=$(docker exec "$caddy" cat /sys/class/net/eth0/iflink) || { echo host_sandbox_iflink; return 1; }
  peer_veth=$(docker exec "$peer" cat /sys/class/net/eth0/iflink) || { echo host_sandbox_iflink; return 1; }
  [[ $caddy_veth =~ ^[1-9][0-9]*$ && $peer_veth =~ ^[1-9][0-9]*$ && $caddy_veth != "$peer_veth" ]] \
    || { echo host_sandbox_iflink; return 1; }
  result=$(python3 -B "$QC_FIXTURE/assert-host-l3.py" "$bridge" "$caddy_veth" "$peer_veth" || exit $?; printf '.') \
    || { printf '%s\n' "$result"; return 1; }
  [[ $result == $'OK:host_l3\n.' ]] || { echo host_l3_sentinel; return 1; }
}

check_container() {
  local id=$1 mode=$2 cap=$3 dns=$4 source=$5 dest=$6 info result
  info=$(docker inspect "$id" 2>/dev/null) || { echo inspect; return 1; }
  result=$(jq -er --arg mode "$mode" --arg cap "$cap" --arg dns "$dns" --arg src "$source" --arg dst "$dest" '
    if type != "array" or length != 1 or (.[0] | type) != "object" then "inspect_schema" else
    .[0] | .HostConfig as $h | .Config as $c | .NetworkSettings as $n
    | if $h.NetworkMode != $mode then "netns"
      elif ($h.Privileged | type) != "boolean" then "privileged_schema"
      elif $h.Privileged then "privileged_enabled"
      elif ($h.CapDrop | type) != "array" then "cap_drop_schema"
      elif $h.CapDrop != ["ALL"] then "cap_drop_value"
      elif ($h.CapAdd != null and ($h.CapAdd | type) != "array") then "cap_add_schema"
      elif (if $cap == "" then ($h.CapAdd != null and $h.CapAdd != [])
            else ($h.CapAdd != ["NET_ADMIN"] and $h.CapAdd != ["CAP_NET_ADMIN"]) end) then "cap_add_value"
      elif ($h.SecurityOpt | type) != "array" then "security_opt_schema"
      elif $h.SecurityOpt != ["no-new-privileges:true"] then "security_opt_value"
      elif ($h.Dns // []) != (if $dns == "" then [] else [$dns] end) then "dns_config"
      elif ($h.Sysctls // {}) != (if $dns == "" then {} else {
          "net.ipv4.ip_forward":"0", "net.ipv4.conf.all.proxy_arp":"0", "net.ipv4.conf.default.proxy_arp":"0",
          "net.ipv6.conf.all.disable_ipv6":"1", "net.ipv6.conf.default.disable_ipv6":"1",
          "net.ipv6.conf.lo.disable_ipv6":"1"
        } end) then "sysctls_config"
      elif $dns != "" and $n.Networks[$mode].DriverOpts != {
          "com.docker.network.endpoint.sysctls":"net.ipv6.conf.IFNAME.disable_ipv6=1"
        } then "endpoint_sysctls"
      elif $h.PublishAllPorts or ($h.PortBindings // {} | length) != 0 then "published"
      elif ($h.ExtraHosts // [] | length) != 0 then "extra_hosts"
      elif ([$c.Env[]? | select(test("^(http_proxy|https_proxy|all_proxy|ftp_proxy)=.+$";"i"))] | length) != 0 then "proxy"
      elif ([.Mounts[]? | select(.Type == "bind") | {Source, Destination, RW}]
        != (if $src == "" then [] else [{"Source":$src,"Destination":$dst,"RW":false}] end)) then "binds"
      elif $cap == "" then "ok"
      elif $h.CapAdd == ["NET_ADMIN"] then "matched_bare"
      else "matched_prefixed" end end
  ' <<< "$info" 2>/dev/null) || { echo inspect_parse; return 1; }
  case "$result" in
    ok) return 0 ;;
    matched_bare|matched_prefixed) printf '%s\n' "$result"; return 0 ;;
    *) printf '%s\n' "$result"; return 1 ;;
  esac
}

lan_inside() {
  local container=$1 result
  shift
  result=$(docker exec -i "$container" /bin/sh -s -- "$@" < "$QC_FIXTURE/assert-lan.sh" || exit $?; printf '.') \
    || { printf '%s\n' "${result:-lan_exec}"; return 1; }
  [[ $result == "OK:$1:$2:${3:-all}"$'\n.' ]] || { echo lan_sentinel; return 1; }
}
step caddy_image same_marker_image "$caddy"
step peer_image same_marker_image "$peer"
gate caddy_runtime check_container "$caddy" "$net" "" 127.0.0.1 "$QC_FIXTURE/Caddyfile.network" /etc/caddy/Caddyfile
gate peer_runtime check_container "$peer" "$net" "" 127.0.0.1 "$QC_FIXTURE/Caddyfile.peer" /etc/caddy/Caddyfile
step marker_health compose up --detach --no-recreate --no-build --pull never --wait --wait-timeout 45 caddy peer
preflight_ok=true
observe_gate lan_topology check_lan || preflight_ok=false
for role in peer caddy; do
  for scope in security ipv6 ipv4 dns sockets rules_v4 rules_v6 routes; do
    observe_gate "${role}_before_${scope}" lan_inside "${!role}" "$role" before "$scope" || preflight_ok=false
  done
done
for scope in tcp443 udp443; do
  observe_gate "caddy_before_${scope}" lan_inside "$caddy" caddy before "$scope" || preflight_ok=false
done
# No peer HTTP or capabilities until the topology and every read-only check pass.
$preflight_ok || fail lan_preinit
gate caddy_peer_before lan_inside "$caddy" caddy before reachability

step route_init_create compose create --no-recreate --no-build --pull never route-init
init=$(instance route-init) || fail route_init_inspect
step route_init_image same_marker_image "$init"
gate route_init_caps check_container "$init" "container:$caddy" NET_ADMIN "" "" ""
step route_init_start docker start "$init"
init_rc=$(timeout 12s docker wait "$init" 2>/dev/null) || fail route_init_wait
case $init_rc in
  0) ;;
  10) fail route_init_cap_eff ;;
  11) fail route_init_cap_prm ;;
  12) fail route_init_cap_bnd ;;
  13) fail route_init_no_new_privs ;;
  14) fail route_init_default_read ;;
  15) fail route_init_default_exists ;;
  16) fail route_init_default_add ;;
  *) fail route_init_exit ;;
esac
step route_init_remove docker rm "$init"
gate isolated_route check_lan
gate peer_lan_after_init lan_inside "$peer" peer after
gate caddy_lan_after_init lan_inside "$caddy" caddy after

step browser_create compose create --no-recreate --no-build --pull never browser
browser=$(instance browser) || fail browser_inspect
gate browser_runtime check_container "$browser" "container:$caddy" "" "" "$QC_FIXTURE" /app/frontend/fixture
note 'internal=true; isolation=L3; host_bridge_veth_each=empty_or_one_link_local; sandbox_ipv6=false; peer_forward=false; shared_netns=true; published_ports=0'
for service in caddy peer browser; do
  image=$(docker inspect "${!service}" --format '{{.Image}}' 2>/dev/null) || fail image_inspect
  [[ $image =~ ^sha256:[a-f0-9]{64}$ ]] || fail image_id
  note "$service image=$image"
done

step probe_start docker start "$browser"
rc=$(timeout 130s docker wait "$browser" 2>/dev/null) || fail network_probe_wait
gate lan_after_probe check_lan
gate peer_lan_after_probe lan_inside "$peer" peer after
gate caddy_lan_after_probe lan_inside "$caddy" caddy after
if ! docker logs "$browser" > "$scratch/probe.log" 2>/dev/null; then fail network_probe_logs; fi
# Copy only numeric allowlisted telemetry, and reject missing, duplicate or out-of-order rows.
if ! node "$QC_FIXTURE/report-network.mjs" "$scratch/probe.log" > "$out/network.txt" 2>/dev/null; then
  cat "$out/network.txt"
  fail network_probe_shape
fi
cat "$out/network.txt"
[[ $rc == 0 ]] || fail network_probe_exit
[[ $(head -n 1 "$out/network.txt") == 'default_v4=true default_v6=false' ]] || fail network_probe_route
note 'OK network_probe_measurement'
