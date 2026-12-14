#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-pair-smoke-r3-lan \
  && ${GITHUB_EVENT_NAME:-} == push && ${GITHUB_RUN_ATTEMPT:-} == 1 ]] || exit 1
# A separate lock commit supplies the approved R3 tuple before the tag can run.
[[ ${FE_SHA:?} == 1316396521834e3ac8e1ec3de437eae7318d0557 && ${FE_TARGET_SHA:?} =~ ^[0-9a-f]{40}$ && $FE_TARGET_SHA != "$FE_SHA" && $FE_TARGET_SHA != 92b73b0c8f7cee6c173806ac93cc6ed0194e9156 ]]
[[ ${QC_FE_PAIR_SHA256:?} =~ ^sha256:[0-9a-f]{64}$ && $QC_FE_PAIR_SHA256 != sha256:622430f838ee2599e718b285ff1d341ffb02e5907d6171c4784bcac7b5e4d3bc ]]
[[ ${GATEWAY_SHA:?} == 28d8b5d5aec708668002d114253e6cb75a09eb4a ]]
[[ ${WORKER_SHA:?} == 5da4f50ac997a00e9b71bfd609305b38ec200186 ]]
QC_R2=1
export QC_PAIR_SMOKE=1
source "$(dirname -- "${BASH_SOURCE[0]}")/stack.sh"

for side in target rollback; do
  note "START $side"
  selected=$FE_SHA
  if [[ $side == target ]]; then
    selected=$FE_TARGET_SHA
    : > "$QC_GENERATED/control/.target"
    mv -- "$QC_GENERATED/control/.target" "$QC_GENERATED/control/target"
  fi
  export QC_EXPECTED_FE_SHA=$selected
  start_cell
  lan_marker "$side"
  lan_create_shared browser caddy
  browser_cid=$lan_container browser_parent=$lan_owner
  browser_rc=0
  (ulimit -f 8192; timeout 15m docker start -a "$browser_cid") > "$QC_GENERATED/browser.json" 2>/dev/null || browser_rc=$?
  if ((browser_rc != 0)); then step "stop_browser_$side" docker stop --time 1 "$browser_cid"; fi
  filter_rc=0
  printf 'fe_sha=%s\n' "$selected" > "$out/$side-browser.txt"
  node "$QC_SMOKE_SOURCE/report.mjs" "$QC_GENERATED/browser.json" >> "$out/$side-browser.txt" 2>/dev/null || filter_rc=$?
  rm -f -- "$QC_GENERATED/browser.json"
  lan_phase full-after
  lan_check_peer
  lan_get_exit browser "$browser_cid" "$browser_parent"
  [[ $lan_exit == "$browser_rc" ]] || fail "lan_browser_exit_$side"
  step "remove_browser_$side" docker rm -v "$browser_cid"
  cat "$out/$side-browser.txt"
  note "$side browser_exit=$browser_rc filter_exit=$filter_rc"

  # Finish audit writes before evidence; fixture DB remains alive until after counts.
  step "drain_$side" compose stop --timeout 30 gateway worker
  for service in gateway worker; do
    container=$(compose ps --all --quiet "$service" 2>/dev/null) || fail "drain_$service"
    state=$(docker inspect "$container" --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' 2>/dev/null) || fail "drain_$service"
    [[ $state == 'exited 0 false' ]] || fail "drain_$service"
  done
  lan_phase drained
  counts=$(compose exec --user postgres -T postgres psql -XAtq -w -v ON_ERROR_STOP=1 -U postgres -d qc 2>/dev/null <<'SQL'
WITH tested_chat AS (
  SELECT a.course_id
  FROM llm_audit a JOIN courses c ON c.id=a.course_id
  WHERE a.task='CHAT' AND a.lane='INTERACTIVE' AND a.status='ok'
    AND c.class_code IN ('QC0A','QC1A','QC2A')
  GROUP BY a.course_id HAVING count(*) >= 2
), tested_threads AS (
  SELECT t.ai_state, t.ai_skip_reason FROM forum_threads t JOIN courses c ON c.id=t.course_id
  WHERE c.class_code IN ('QC0B','QC1B','QC2B')
)
SELECT (SELECT count(*) FROM llm_audit WHERE upper(task) IN ('DECIDE','DECISION')),
       (SELECT count(*) FROM tested_chat),
       (SELECT count(*) FROM tested_threads WHERE ai_state='SKIPPED' AND ai_skip_reason='NO_CONTEXT'),
       (SELECT count(*) FROM tested_threads),
       (SELECT count(*) FROM decision_gates WHERE gate='CHAT_ROUTING' AND enabled) +
       (SELECT count(*) FROM course_decision_gates WHERE gate='CHAT_ROUTING' AND enabled);
SQL
  ) || fail audit_sql
  [[ $counts =~ ^[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+$ ]] || fail audit_shape
  read -r decisions chat_courses no_context threads enabled <<< "${counts//|/ }"
  printf 'fe_sha=%s\nroute_decisions=%s\nchat_courses_two_ok=%s\nthreads_skipped_no_context=%s\nthreads_total=%s\nrouting_enabled=%s\n' \
    "$selected" "$decisions" "$chat_courses" "$no_context" "$threads" "$enabled" > "$out/$side-audit.txt"
  [[ $decisions == 0 && $enabled == 0 ]] || fail audit_routing
  ((browser_rc == 0 && filter_rc == 0)) || fail "browser_$side"
  [[ $chat_courses == 3 ]] || fail audit_chat_incomplete
  [[ $no_context == 3 && $threads == 3 ]] || fail audit_threads_reason
  step "teardown_$side" compose down --volumes --remove-orphans
  started=false
  rm -f -- "$QC_GENERATED/control/target"
  lan_reset
  disk "after_$side" 4
done
for side in target rollback; do
  if [[ $side == target ]]; then selected=$FE_TARGET_SHA; else selected=$FE_SHA; fi
  for kind in browser audit; do
    evidence="$out/$side-$kind.txt"
    [[ -s $evidence && $(head -n 1 "$evidence") == "fe_sha=$selected" ]] || fail "evidence_${side}_${kind}"
    awk 'NR>1 && NF{n++} END{exit !n}' "$evidence" || fail "evidence_${side}_${kind}"
  done
done
