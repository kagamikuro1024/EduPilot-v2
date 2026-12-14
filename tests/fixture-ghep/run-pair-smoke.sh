#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-pair-smoke-r1 ]] || exit 1
[[ ${FE_SHA:?} == 95c1124589eef125cbb7475de0bdafa823942fb6 ]]
[[ ${FE_TARGET_SHA:?} == eabe6026fd419a3163d2bb14f7e817ae07a74fe6 ]]
[[ ${QC_FE_PAIR_SHA256:?} =~ ^sha256:[0-9a-f]{64}$ ]]
[[ ${GATEWAY_SHA:?} == 28d8b5d5aec708668002d114253e6cb75a09eb4a ]]
[[ ${WORKER_SHA:?} == 5da4f50ac997a00e9b71bfd609305b38ec200186 ]]
QC_R2=1
QC_PAIR_SMOKE=1
source "$(dirname -- "${BASH_SOURCE[0]}")/stack.sh"

for side in target rollback; do
  note "START $side"
  selected=$FE_SHA
  if [[ $side == target ]]; then
    selected=$FE_TARGET_SHA
    : > "$QC_GENERATED/control/.target"
    mv -- "$QC_GENERATED/control/.target" "$QC_GENERATED/control/target"
  fi
  start_cell
  # No controller or marker changes during these six tests. Verify which FE is serving before any app action.
  step "upstream_$side" compose run --rm --no-deps --pull never browser node -e '
    const req = require("node:https").get("https://localhost/login", { rejectUnauthorized: false, timeout: 5000 }, res => {
      res.resume();
      if (res.statusCode !== 200 || res.headers["x-qc-fe-sha"] !== process.argv[1]) process.exitCode = 1;
    });
    req.on("timeout", () => req.destroy(new Error("fixture timeout")));
    req.on("error", () => { process.exitCode = 1; });
  ' "$selected"

  browser_rc=0
  compose run --rm --no-deps --pull never browser > "$QC_GENERATED/browser.json" 2>/dev/null || browser_rc=$?
  filter_rc=0
  node "$QC_SMOKE_SOURCE/report.mjs" "$QC_GENERATED/browser.json" > "$out/$side-browser.txt" 2>/dev/null || filter_rc=$?
  rm -f -- "$QC_GENERATED/browser.json"
  cat "$out/$side-browser.txt"
  note "$side browser_exit=$browser_rc filter_exit=$filter_rc"

  # Finish audit writes before evidence; fixture DB remains alive until after counts.
  step "drain_$side" compose stop --timeout 30 gateway worker
  for service in gateway worker; do
    container=$(compose ps --all --quiet "$service" 2>/dev/null) || fail "drain_$service"
    state=$(docker inspect "$container" --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' 2>/dev/null) || fail "drain_$service"
    [[ $state == 'exited 0 false' ]] || fail "drain_$service"
  done
  counts=$(compose exec -T postgres psql -XAtq -w -v ON_ERROR_STOP=1 -U postgres -d qc 2>/dev/null <<'SQL'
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
  printf 'route_decisions=%s\nchat_courses_two_ok=%s\nthreads_skipped_no_context=%s\nthreads_total=%s\nrouting_enabled=%s\n' \
    "$decisions" "$chat_courses" "$no_context" "$threads" "$enabled" > "$out/$side-audit.txt"
  [[ $decisions == 0 && $enabled == 0 ]] || fail audit_routing
  ((browser_rc == 0 && filter_rc == 0)) || fail "browser_$side"
  [[ $chat_courses == 3 ]] || fail audit_chat_incomplete
  [[ $no_context == 3 && $threads == 3 ]] || fail audit_threads_reason
  step "teardown_$side" compose down --volumes --remove-orphans
  started=false
  rm -f -- "$QC_GENERATED/control/target"
  disk "after_$side" 4
done
