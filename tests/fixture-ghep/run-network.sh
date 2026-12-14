#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-marker-r2 ]] || exit 1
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
project="qc_markerr2_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"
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
step marker_health compose up --detach --no-build --pull never --wait --wait-timeout 45 caddy peer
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

check_lan() {
  local bridge
  bridge=$(docker network inspect "$net" 2>/dev/null | jq -er --arg c "$caddy" --arg p "$peer" '
    .[0] | select(.Driver == "bridge" and .Internal and (.EnableIPv6 | not)
      and .Options["com.docker.network.bridge.gateway_mode_ipv4"] == "isolated"
      and .Options["com.docker.network.bridge.name"] == null
      and .IPAM.Config == [{"Subnet":"172.29.250.0/28","Gateway":"172.29.250.1"}]
      and ((.Containers | keys | sort) == ([$c,$p] | sort))
      and .Containers[$c].IPv4Address == "172.29.250.2/28"
      and .Containers[$p].IPv4Address == "172.29.250.3/28"
      and .Containers[$c].IPv6Address == "" and .Containers[$p].IPv6Address == "")
    | .Id | select(test("^[0-9a-f]{64}$")) | "br-" + .[0:12]
  ') || return 1
  local addresses
  addresses=$(ip -o address show dev "$bridge") || return 1 # Host read-only observation; never print addresses.
  [[ -z $addresses ]]
}

check_container() {
  local id=$1 mode=$2 cap=$3 dns=$4 source=$5 dest=$6
  docker inspect "$id" 2>/dev/null | jq -e --arg mode "$mode" --arg cap "$cap" --arg dns "$dns" --arg src "$source" --arg dst "$dest" '
    .[0] | .HostConfig as $h | .Config as $c
    | $h.NetworkMode == $mode
      and ($h.Privileged | not) and $h.CapDrop == ["ALL"]
      and ($h.CapAdd // []) == (if $cap == "" then [] else [$cap] end)
      and ($h.Dns // []) == (if $dns == "" then [] else [$dns] end)
      and ($h.SecurityOpt // [] | any(. == "no-new-privileges:true"))
      and ($h.PublishAllPorts | not) and ($h.PortBindings // {} | length) == 0
      and ($h.ExtraHosts // [] | length) == 0
      and ([$c.Env[]? | select(test("^(http_proxy|https_proxy|all_proxy|ftp_proxy)=.+$";"i"))] | length) == 0
      and ([.Mounts[]? | select(.Type == "bind") | {Source, Destination, RW}]
        == (if $src == "" then [] else [{"Source":$src,"Destination":$dst,"RW":false}] end))
  ' >/dev/null
}

lan_inside() { docker exec -i "$1" /bin/sh -s -- "$2" "$3" < "$QC_FIXTURE/assert-lan.sh"; }
step lan_topology check_lan
step caddy_image same_marker_image "$caddy"
step peer_image same_marker_image "$peer"
step caddy_runtime check_container "$caddy" "$net" "" 127.0.0.1 "$QC_FIXTURE/Caddyfile.network" /etc/caddy/Caddyfile
step peer_runtime check_container "$peer" "$net" "" 127.0.0.1 "$QC_FIXTURE/Caddyfile.peer" /etc/caddy/Caddyfile
step peer_lan_before lan_inside "$peer" peer before
step caddy_lan_before lan_inside "$caddy" caddy before

step route_init_create compose create --no-recreate --no-build --pull never route-init
init=$(instance route-init) || fail route_init_inspect
step route_init_image same_marker_image "$init"
step route_init_caps check_container "$init" "container:$caddy" NET_ADMIN "" "" ""
step route_init_start docker start "$init"
init_rc=$(timeout 12s docker wait "$init" 2>/dev/null) || fail route_init_wait
[[ $init_rc == 0 ]] || fail route_init_exit
step route_init_remove docker rm "$init"
step isolated_route check_lan
step peer_lan_after_init lan_inside "$peer" peer after
step caddy_lan_after_init lan_inside "$caddy" caddy after

step browser_create compose create --no-recreate --no-build --pull never browser
browser=$(instance browser) || fail browser_inspect
step browser_runtime check_container "$browser" "container:$caddy" "" "" "$QC_FIXTURE" /app/frontend/fixture
note 'internal=true; host_bridge_ip=none; ipv6=false; peer_forward=false; shared_netns=true; published_ports=0'
for service in caddy peer browser; do
  image=$(docker inspect "${!service}" --format '{{.Image}}' 2>/dev/null) || fail image_inspect
  [[ $image =~ ^sha256:[a-f0-9]{64}$ ]] || fail image_id
  note "$service image=$image"
done

step probe_start docker start "$browser"
rc=$(timeout 130s docker wait "$browser" 2>/dev/null) || fail network_probe_wait
step lan_after_probe check_lan
step peer_lan_after_probe lan_inside "$peer" peer after
step caddy_lan_after_probe lan_inside "$caddy" caddy after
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
