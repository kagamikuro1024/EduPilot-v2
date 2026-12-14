#!/usr/bin/env bash
set +x
set -Eeuo pipefail
if [[ ${GITHUB_ACTIONS:-} != true || ${GITHUB_REF:-} != refs/tags/qc-fixture-ghep-11.5-r1 ]]; then
  exit 1
fi
unset QC_R2
source "$(dirname -- "${BASH_SOURCE[0]}")/stack.sh"
start_cell

browser_rc=0
compose run --rm --no-deps --pull never browser > "$QC_GENERATED/browser.json" 2>/dev/null || browser_rc=$?
filter_rc=0
node "$QC_FIXTURE/report.mjs" "$QC_GENERATED/browser.json" > "$out/browser.txt" 2>/dev/null || filter_rc=$?
rm -f -- "$QC_GENERATED/browser.json"
cat "$out/browser.txt" # Chỉ output của allowlist, không cat/tee report Playwright gốc.
note "browser_exit=$browser_rc filter_exit=$filter_rc"

# SIGTERM theo shutdown path của app: flush audit đệm khi DB còn sống, không đếm lúc writer còn chạy.
step drain_audit compose stop --timeout 30 gateway worker
for service in gateway worker; do
  container=$(compose ps --all --quiet "$service" 2>/dev/null) || fail "drain_$service"
  state=$(docker inspect "$container" --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' 2>/dev/null) || fail "drain_$service"
  [[ $state == 'exited 0 false' ]] || fail "drain_$service"
done

# Chỉ lấy số đếm. Kiểm DECIDE toàn DB, kể cả NULL course_id; CHAT phải có hai lượt thành công mỗi lớp A.
if ! counts=$(compose exec -T postgres psql -XAtq -w -v ON_ERROR_STOP=1 -U postgres -d qc 2>/dev/null <<'SQL'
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
); then fail audit_sql; fi
[[ $counts =~ ^[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+$ ]] || fail audit_shape
read -r decisions chat_courses no_context threads enabled <<< "${counts//|/ }"
printf 'route_decisions=%s\nchat_courses_two_ok=%s\nthreads_skipped_no_context=%s\nthreads_total=%s\nrouting_enabled=%s\n' \
  "$decisions" "$chat_courses" "$no_context" "$threads" "$enabled" > "$out/audit.txt"
[[ $decisions == 0 && $enabled == 0 ]] || fail audit_routing
((browser_rc == 0 && filter_rc == 0)) || fail browser
[[ $chat_courses == 3 ]] || fail audit_chat_incomplete
[[ $no_context == 3 && $threads == 3 ]] || fail audit_threads_reason
