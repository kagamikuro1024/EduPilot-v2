#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_ARCH:-} == X64 &&
   ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_EVENT_NAME:-} == push &&
   ${GITHUB_REF:-} == refs/tags/qc-dot2-11.5-r1 && ${GITHUB_RUN_ATTEMPT:-} == 1 &&
   ${QC_DOT2_PO_APPROVAL:-} == isolated-dot2-actions && ${GITHUB_RUN_ID:-} =~ ^[1-9][0-9]+$ &&
   ${QC_DOT2_OVERLAY_SHA:-} =~ ^[a-f0-9]{40}$ && ${GITHUB_SHA:-} == "$QC_DOT2_OVERLAY_SHA" &&
   -z ${GH_TOKEN+x} && -z ${GITHUB_TOKEN+x} && -z ${DOCKER_HOST+x} && -z ${DOCKER_CONTEXT+x} ]] || exit 1
[[ -n ${GITHUB_WORKSPACE:-} && -n ${RUNNER_TEMP:-} && -z ${QC_PAIR_SMOKE+x} ]] || exit 1
[[ ${DOT2_PREP_SHA:-} =~ ^[a-f0-9]{40}$ &&
   $(git -C "$GITHUB_WORKSPACE/overlay" rev-list --parents -n1 HEAD) == "$QC_DOT2_OVERLAY_SHA $DOT2_PREP_SHA" &&
   $(git -C "$GITHUB_WORKSPACE/overlay" rev-list --parents -n1 HEAD^) == \
       "$DOT2_PREP_SHA 63e7c4c1dcff14f3ebbc3f47b083001d9f8845fa" ]] || exit 1
pins="$GITHUB_WORKSPACE/overlay/.github/r3-fe-app-ro-accept-pins.json"
[[ -f $pins && ! -L $pins &&
   $(sha256sum < "$pins") == '719e72403eb65dd18a5768d12eb43f3fd093be6242ea1dd06ba2ec3d38328147  -' ]] || exit 1
[[ ${FE_SHA:-} == 1316396521834e3ac8e1ec3de437eae7318d0557 && ${FE_TARGET_SHA:-} == 21581de814ebfbd8bb9df28a80d0e6d862f46b6c &&
   ${QC_FE_PAIR_SHA256:-} == sha256:c95a2aaafb81670f0d0e2aa687026f39b94b3b5b9a4b0a098a506f1c6f096237 &&
   ${GATEWAY_SHA:-} == 28d8b5d5aec708668002d114253e6cb75a09eb4a && ${WORKER_SHA:-} == 5da4f50ac997a00e9b71bfd609305b38ec200186 ]] || exit 1
[[ ${QC_DOT2_ROW:-} =~ ^[1-8]$ && ${QC_NO_PDF_WIDTH:-} =~ ^(375|1440)$ ]] || exit 1
export QC_DOT2_ROW QC_NO_PDF_WIDTH
home=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
readarray -t matrix < "$home/dot2/matrix.tsv"
[[ ${#matrix[@]} == 8 ]] || exit 1
IFS=$'\t' read -r QC_DOT2_CELL report_key boundary QC_DOT2_CASE <<< "${matrix[QC_DOT2_ROW-1]}"
[[ $QC_DOT2_CELL =~ ^(ATT|SET|DUE)$ && $report_key =~ ^[A-Za-z0-9-]+$ && -n $boundary && -n $QC_DOT2_CASE ]] || exit 1
export QC_DOT2_CELL QC_DOT2_CASE
export QC_RUN_ID
QC_RUN_ID=$(openssl rand -hex 6)
[[ $QC_RUN_ID =~ ^[0-9a-f]{12}$ ]] || exit 1
export QC_EXPECTED_FE_SHA=$FE_TARGET_SHA
# Set independently of psql evidence. Only browser window cell requests the flag.
export QC_DOT2_GATEWAY_ATT=false
[[ $report_key != ATT-window ]] || QC_DOT2_GATEWAY_ATT=true
export QC_DOT2_ATT_EFFECTIVE=false QC_DOT2=1
project="qc-ghep-r2-${GITHUB_RUN_ID}-1"
[[ $(docker context show 2>/dev/null) == default &&
   $(docker context inspect default --format '{{.Endpoints.docker.Host}}' 2>/dev/null) == unix:///var/run/docker.sock ]] || exit 1
# A phase starts with a clean repository-owned project and an otherwise idle disposable engine.
containers=$(docker ps -aq --no-trunc 2>/dev/null) || exit 1
networks=$(docker network ls --filter "label=com.docker.compose.project=$project" -q 2>/dev/null) || exit 1
volumes=$(docker volume ls --filter "label=com.docker.compose.project=$project" -q 2>/dev/null) || exit 1
[[ -z $containers && -z $networks && -z $volumes ]] || exit 1
QC_R2=1
source "$home/stack.sh"

# Inventory immediately before create (after staging), including anonymous and unlabelled volumes.
dot2_existing_volumes=$(timeout 10s docker volume ls --format '{{.Name}}' 2>/dev/null) || fail dot2_volume_inventory
(( ${#dot2_existing_volumes} <= 65536 )) || fail dot2_volume_inventory
lan_select_fe target
start_cell
if [[ $report_key == ATT-window ]]; then
  gateway_cid=$(lan_id gateway) || fail dot2_gateway_id
  flag=$(docker inspect --format '{{range .Config.Env}}{{if eq . "ATTENDANCE_SELF_CHECKIN_ENABLED=true"}}{{println "ON"}}{{end}}{{end}}' "$gateway_cid" 2>/dev/null) || fail dot2_gateway_flag
  [[ $flag == ON ]] || fail dot2_infra_att_window_flag
  QC_DOT2_ATT_EFFECTIVE=true
fi
lan_check_control target
lan_marker target
lan_create_shared browser caddy
browser_cid=$lan_container browser_parent=$lan_owner
browser_rc=0
(ulimit -f 64; timeout 135s docker start -a "$browser_cid") > "$QC_GENERATED/dot2.raw" 2>/dev/null || browser_rc=$?
if ((browser_rc != 0)); then
  state=$(docker inspect --format '{{.State.Running}}' "$browser_cid" 2>/dev/null) || fail dot2_browser_state
  if [[ $state == true ]]; then step dot2_browser_stop docker stop --time 1 "$browser_cid"; else [[ $state == false ]] || fail dot2_browser_state; fi
fi
filter_rc=0
python3 -IB "$home/dot2/evidence.py" "$QC_GENERATED/dot2.raw" "$report_key" "$boundary" "$QC_NO_PDF_WIDTH" "$browser_rc" > "$out/dot2.json" 2>/dev/null || filter_rc=$?
rm -f -- "$QC_GENERATED/dot2.raw"
lan_phase full-after
lan_check_peer
lan_get_exit browser "$browser_cid" "$browser_parent"
[[ $lan_exit == "$browser_rc" ]] || fail dot2_browser_exit
step dot2_remove_browser docker rm -v "$browser_cid"
case_status=
if ((filter_rc == 0)); then
  case_status=$(jq -er '.status' "$out/dot2.json") || fail dot2_report_status
fi
if [[ $QC_DOT2_CELL == ATT && $browser_rc == 0 && $case_status == PASS ]]; then
  pg_cid=$(lan_id postgres) || fail dot2_audit_pg
  [[ $pg_cid == "$dot2_fresh_pg" ]] || fail dot2_audit_pg
  audit=$(timeout 10s docker exec --user postgres -i "$pg_cid" \
    psql -XAtq -w -h /var/run/postgresql -U postgres -d qc -v ON_ERROR_STOP=1 \
    -v "width=$QC_NO_PDF_WIDTH" -v "case=$report_key" < "$home/dot2/att-audit.sql" 2>/dev/null) || fail dot2_audit_sql
  [[ $audit == t ]] || fail dot2_audit_counts
  note "OK dot2_attendance_pg"
fi
step dot2_teardown compose down --volumes --remove-orphans
started=false
disk dot2_after 4
((filter_rc == 0 && browser_rc == 0)) || fail dot2_test_or_report
case "$case_status" in
  NOT_RUN) fail dot2_not_run ;;
  UI_ONLY)
    [[ $(jq -er '.visibility' "$out/dot2.json") == OBSERVED ]] || fail dot2_resume_not_run
    note 'DOT2_UI_ONLY'
    ;;
  PASS) note 'DOT2_PASS' ;;
  *) fail dot2_report_status ;;
esac
