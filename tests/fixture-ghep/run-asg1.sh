#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_ARCH:-} == X64 &&
   ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_EVENT_NAME:-} == push &&
   ${GITHUB_REF:-} == refs/tags/qc-asg1-11.5-r2 && ${GITHUB_RUN_ATTEMPT:-} == 1 &&
   ${QC_ASG1_PO_APPROVAL:-} == isolated-asg1-actions && ${GITHUB_RUN_ID:-} =~ ^[1-9][0-9]+$ &&
   ${QC_ASG1_OVERLAY_SHA:-} =~ ^[a-f0-9]{40}$ && ${GITHUB_SHA:-} == "$QC_ASG1_OVERLAY_SHA" &&
   ${QC_ASG1_LOCK:-} =~ ^[0-9a-f]{64}$ && ${QC_ASG_WIDTH:-} =~ ^(375|1440)$ &&
   -z ${GH_TOKEN+x} && -z ${GITHUB_TOKEN+x} && -z ${DOCKER_HOST+x} && -z ${DOCKER_CONTEXT+x} &&
   -z ${QC_PAIR_SMOKE+x} && -z ${QC_DOT2+x} && -n ${RUNNER_TEMP:-} ]] || exit 1
# Numeric Actions job ID resolved by the outer dispatcher, not GITHUB_JOB (matrix key).
job_var="QC_ASG_JOB_ID_${QC_ASG_WIDTH}"
job_id=${!job_var:-}
[[ $job_id =~ ^[1-9][0-9]+$ && $job_id != "$GITHUB_RUN_ID" ]] || exit 1
home=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo=${GITHUB_WORKSPACE:?}/overlay
[[ $home == "$repo/tests/fixture-ghep" && ${ASG1_PREP_SHA:-} =~ ^[a-f0-9]{40}$ &&
   $(git -C "$repo" rev-list --parents -n1 HEAD) == "$GITHUB_SHA $ASG1_PREP_SHA" &&
   $(git -C "$repo" rev-list --parents -n1 HEAD^) == "$ASG1_PREP_SHA 63e7c4c1dcff14f3ebbc3f47b083001d9f8845fa" ]] || exit 1
[[ $(sha256sum < "$repo/.github/r3-fe-app-ro-accept-pins.json") == '719e72403eb65dd18a5768d12eb43f3fd093be6242ea1dd06ba2ec3d38328147  -' &&
   $(sha256sum < "$home/asg1/SHA256SUMS") == "$QC_ASG1_LOCK  -" ]] || exit 1
(cd "$home" && sha256sum --strict --status -c asg1/SHA256SUMS)
[[ ${FE_SHA:-} == 1316396521834e3ac8e1ec3de437eae7318d0557 && ${FE_TARGET_SHA:-} == 21581de814ebfbd8bb9df28a80d0e6d862f46b6c &&
   ${QC_FE_PAIR_SHA256:-} == sha256:c95a2aaafb81670f0d0e2aa687026f39b94b3b5b9a4b0a098a506f1c6f096237 &&
   ${GATEWAY_SHA:-} == 28d8b5d5aec708668002d114253e6cb75a09eb4a && ${WORKER_SHA:-} == 5da4f50ac997a00e9b71bfd609305b38ec200186 ]] || exit 1
export QC_R2=1 QC_ASG1=1 QC_ASG1_CELL=DUE QC_ASG1_GATEWAY_ATT=false QC_EXPECTED_FE_SHA=$FE_TARGET_SHA
export QC_NO_PDF_WIDTH=$QC_ASG_WIDTH QC_RUN_ID QC_ASG_NONCE QC_ASG_ORACLE_SHA256=''
QC_RUN_ID=$(openssl rand -hex 6)
QC_ASG_NONCE=$(openssl rand -hex 16)
[[ $QC_RUN_ID =~ ^[0-9a-f]{12}$ && $QC_ASG_NONCE =~ ^[0-9a-f]{32}$ ]] || exit 1
project="qc-ghep-r2-${GITHUB_RUN_ID}-1"
evidence="$RUNNER_TEMP/fixture-ghep-r2-evidence-asg1"
mkdir -m 700 "$evidence"
receipt() { python3 -ISB "$home/asg1/receipt.py" "$@"; }
engine() { timeout 12s docker "$@" 2>/dev/null; }
empty_project() {
  local containers networks volumes
  containers=$(engine ps -aq --no-trunc)
  networks=$(engine network ls --filter "label=com.docker.compose.project=$project" -q)
  volumes=$(engine volume ls --filter "label=com.docker.compose.project=$project" -q)
  [[ -z $containers && -z $networks && -z $volumes ]]
}
volume_ids() { engine volume ls --format '{{.Name}}' | LC_ALL=C sort; }
stores() {
  local service cid volume dest identity
  for service in postgres redis; do
    cid=$asg1_fresh_pg volume=$asg1_pg_volume dest=/var/lib/postgresql
    if [[ $service == redis ]]; then cid=$asg1_fresh_redis volume=$asg1_redis_volume dest=/data; fi
    [[ $(lan_id "$service") == "$cid" && $(asg1_mount_name "$cid" "$dest") == "$volume" ]] || fail asg1_store
    identity=$(engine inspect --format '{{.State.StartedAt}} {{.State.Running}} {{.RestartCount}}' "$cid") || fail asg1_identity
    [[ $identity == *' true 0' ]] || fail asg1_restart
    printf '%s %s %s\n' "$cid" "$volume" "$identity"
  done
}
query() {
  timeout 12s docker exec --user postgres -i -e "QC_RUN_ID=$QC_RUN_ID" -e "QC_ASG_WIDTH=$QC_ASG_WIDTH" -e "QC_ASG_NONCE=$QC_ASG_NONCE" \
    "$asg1_fresh_pg" psql -XAtq -w -h /var/run/postgresql -U postgres -d qc -v ON_ERROR_STOP=1 < "$home/asg1/$1" 2>/dev/null
}
[[ $(engine context show) == default && $(engine context inspect default --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]] || exit 1
empty_project
initial=$(volume_ids)
# Standalone subshell: EXIT cleanup must finish successfully before the outer seal can exist.
(
  source "$home/stack.sh"
  [[ $out == "$evidence" && $COMPOSE_PROJECT_NAME == "$project" ]] || fail asg1_scope
  asg1_existing_volumes=$(volume_ids)
  [[ $asg1_existing_volumes == "$initial" && ${#asg1_existing_volumes} -le 65536 ]] || fail asg1_inventory
  lan_select_fe target
  start_cell
  lan_check_control target
  lan_marker target
  baseline=$(stores)
  before=$(query audit.sql)
  [[ $before =~ ^[0-9a-f]{64}\|0\|0$ ]] || fail asg1_audit
  oracle="$QC_GENERATED/asg1-oracle.json"
  (set -C; ulimit -f 32; query asg1-oracle.sql > "$oracle")
  chmod 0400 "$oracle"
  [[ $(stat -c '%u:%g:%a:%h' -- "$oracle") == "$QC_RUNNER_UID:$QC_RUNNER_GID:400:1" && -r $oracle ]] || fail asg1_oracle_mode
  scope=("$oracle" "$QC_RUN_ID" "$QC_ASG_NONCE" "$QC_ASG_WIDTH")
  QC_ASG_ORACLE_SHA256=$(receipt oracle "${scope[@]}")
  owner_snapshot=$(stores)
  [[ $owner_snapshot == "$baseline" ]] || fail asg1_oracle_owner
  lan_create_shared browser caddy
  cid=$lan_container owner=$lan_owner
  [[ $(engine inspect --format '{{.Config.User}}' "$cid") == "$QC_RUNNER_UID:$QC_RUNNER_GID" ]] || fail asg1_browser_user
  printf '%s\n' "$QC_RUN_ID" "$QC_ASG_NONCE" "$QC_ASG_WIDTH" "$GITHUB_RUN_ID" "$job_id" "$asg1_fresh_pg" "$asg1_fresh_redis" "$cid" "$QC_ASG_ORACLE_SHA256" > "$out/pre-bind.txt"
  raw="$QC_GENERATED/browser.raw"
  rc=0
  (ulimit -f 8; timeout 135s docker start -a "$cid") > "$raw" 2>&1 || rc=$?
  printf 'ASG1_START_RC=%d\n' "$rc"
  if ((rc != 0)); then
    if state=$(engine inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$cid") && [[ $state =~ ^exited\ ([0-9]{1,3})$ ]]; then
      printf 'ASG1_BROWSER_RC=%s\n' "${BASH_REMATCH[1]}"
    else
      printf 'ASG1_BROWSER_RC=UNKNOWN\n'
    fi
    receipt diagnostic "$raw" "$QC_ASG_WIDTH" 2>/dev/null || printf 'ASG1_DIAG phase=UNKNOWN kind=UNKNOWN at=UNKNOWN:0\n'
    fail asg1_browser
  fi
  lan_phase full-after
  lan_check_peer
  lan_check_control target
  lan_get_exit browser "$cid" "$owner"
  [[ $lan_exit =~ ^[0-9]{1,3}$ ]] || fail asg1_exit
  printf 'ASG1_BROWSER_RC=%s\n' "$lan_exit"
  [[ $lan_exit == 0 ]] || fail asg1_exit
  receipt browser "$raw" "$QC_ASG_WIDTH"
  retake=$(receipt oracle "${scope[@]}")
  pre_audit=$(stores)
  after=$(query audit.sql)
  post_audit=$(stores)
  [[ $retake == "$QC_ASG_ORACLE_SHA256" && $pre_audit == "$baseline" &&
     $after == "$before" && $post_audit == "$baseline" ]] || fail asg1_retake
  step asg1_remove_browser docker rm -v "$cid"
  step asg1_teardown compose down --volumes --remove-orphans
  started=false
  disk asg1_after 4
  empty_project
  remaining=$(volume_ids)
  [[ $remaining == "$initial" ]] || fail asg1_volume_leak
  install -m 600 "$raw" "$out/browser.json"
  printf '{"run":"%s","nonce":"%s","width":%s,"pg":"%s","redis":"%s","browser":"%s","oracle":"%s","audit":"UNCHANGED","lan":"MARKER_AND_RETAKE","cleanup":"EMPTY","browser_rc":0}\n' \
    "$QC_RUN_ID" "$QC_ASG_NONCE" "$QC_ASG_WIDTH" "$asg1_fresh_pg" "$asg1_fresh_redis" "$cid" "$QC_ASG_ORACLE_SHA256" > "$out/checks.json"
)
empty_project
remaining=$(volume_ids)
[[ $remaining == "$initial" ]] || exit 1
receipt seal "$evidence" "$QC_ASG_WIDTH" "$QC_RUN_ID" "$QC_ASG_NONCE" "$GITHUB_RUN_ID" "$job_id" "$GITHUB_SHA" "$QC_ASG1_LOCK"
