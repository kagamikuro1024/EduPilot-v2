#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-marker-r1 ]] || exit 1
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
project="qc_marker_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"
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
step marker_health compose up --detach --no-build --pull never --wait --wait-timeout 45 caddy
internal=$(docker network inspect "${project}_default" --format '{{.Internal}}' 2>/dev/null) || fail network_inspect
[[ $internal == true ]] || fail network_not_internal
step browser_create compose create --no-build --pull never browser
caddy=$(compose ps --all --quiet caddy 2>/dev/null) || fail caddy_inspect
browser=$(compose ps --all --quiet browser 2>/dev/null) || fail browser_inspect
[[ $caddy =~ ^[0-9a-f]{64}$ && $browser =~ ^[0-9a-f]{64}$ ]] || fail container_ids
caddy_shape=$(docker inspect "$caddy" --format '{{len .NetworkSettings.Networks}} {{len .HostConfig.PortBindings}}' 2>/dev/null) || fail caddy_inspect
browser_shape=$(docker inspect "$browser" --format '{{.HostConfig.NetworkMode}} {{len .HostConfig.PortBindings}}' 2>/dev/null) || fail browser_inspect
[[ $caddy_shape == '1 0' && $browser_shape == "container:$caddy 0" ]] || fail netns_shape
note 'internal=true; shared_netns=true; published_ports=0'
for service in caddy browser; do
  image=$(docker inspect "${!service}" --format '{{.Image}}' 2>/dev/null) || fail image_inspect
  [[ $image =~ ^sha256:[a-f0-9]{64}$ ]] || fail image_id
  note "$service image=$image"
done

step probe_start docker start "$browser"
rc=$(timeout 85s docker wait "$browser" 2>/dev/null) || fail network_probe_wait
if ! docker logs "$browser" > "$scratch/probe.log" 2>/dev/null; then fail network_probe_logs; fi
# Copy only numeric allowlisted telemetry, and reject missing, duplicate or out-of-order rows.
if ! node "$QC_FIXTURE/report-network.mjs" "$scratch/probe.log" > "$out/network.txt" 2>/dev/null; then
  cat "$out/network.txt"
  fail network_probe_shape
fi
cat "$out/network.txt"
[[ $rc == 0 ]] || fail network_probe_exit
note 'OK network_probe_measurement'
