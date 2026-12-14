#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-r3-lan \
  && ${GITHUB_EVENT_NAME:-} == push && ${GITHUB_RUN_ATTEMPT:-} == 1 ]] || exit 1
[[ ${GATEWAY_SHA:?} == 28d8b5d5aec708668002d114253e6cb75a09eb4a ]]
[[ ${WORKER_SHA:?} == 5da4f50ac997a00e9b71bfd609305b38ec200186 ]]
# A separate lock commit supplies the approved R3 tuple before the tag can run.
[[ ${FE_SHA:?} == 1316396521834e3ac8e1ec3de437eae7318d0557 && ${FE_TARGET_SHA:?} =~ ^[0-9a-f]{40}$ && $FE_TARGET_SHA != "$FE_SHA" && $FE_TARGET_SHA != 92b73b0c8f7cee6c173806ac93cc6ed0194e9156 ]]
[[ ${QC_FE_PAIR_SHA256:?} =~ ^sha256:[0-9a-f]{64}$ && $QC_FE_PAIR_SHA256 != sha256:622430f838ee2599e718b285ff1d341ffb02e5907d6171c4784bcac7b5e4d3bc ]]
QC_R2=1
source "$(dirname -- "${BASH_SOURCE[0]}")/stack.sh"

for p in 0 1 2; do
  projects=(chromium-1440 chromium-390 webkit-375)
  project=${projects[p]}
  for from in rollback target; do
    for case_no in 1 2 3 4 5; do
      n=$case_no
      [[ $from != target ]] || n=$((case_no + 5))
      name="$project-$from-RL$case_no"
      note "START $name"
      export QC_CELL=$name QC_EXPECTED_FE_SHA=$FE_SHA
      if [[ $from == target ]]; then
        export QC_EXPECTED_FE_SHA=$FE_TARGET_SHA
        : > "$QC_GENERATED/control/.target"
        mv -- "$QC_GENERATED/control/.target" "$QC_GENERATED/control/target"
      fi
      start_cell
      lan_marker "$name"
      if [[ $p == 0 && $from == rollback && $case_no == 1 ]]; then
        printf 'host-to-browser' > "$QC_GENERATED/signals/probe"
        lan_run_helper browser-signals caddy 12s
        [[ $(<"$QC_GENERATED/signals/probe") == browser-to-host ]] || fail signals_permissions
        rm -f -- "$QC_GENERATED/signals/probe"
      fi
      lan_create_shared browser caddy
      browser_cid=$lan_container browser_parent=$lan_owner
      python3 "$QC_FIXTURE/r2/controller.py" "$QC_GENERATED" "$name" "$p" "$n" \
        docker compose --env-file "$QC_GENERATED/env" "${compose_files[@]}" exec --user postgres -T postgres \
        psql -XAtq -w -v ON_ERROR_STOP=1 -U postgres -d qc >/dev/null 2>&1 &
      controller_pid=$!
      rc=0
      (ulimit -f 8192; timeout 6m docker start -a "$browser_cid") > "$QC_GENERATED/browser.json" 2>/dev/null || rc=$?
      if ((rc != 0)); then step "stop_browser_$name" docker stop --time 1 "$browser_cid"; fi
      filter_rc=0
      node "$QC_FIXTURE/r2/report.mjs" "$QC_GENERATED/browser.json" "$name" >> "$out/browser.txt" 2>/dev/null || filter_rc=$?
      rm -f -- "$QC_GENERATED/browser.json"
      lan_phase full-after
      lan_check_peer
      lan_get_exit browser "$browser_cid" "$browser_parent"
      [[ $lan_exit == "$rc" ]] || fail "lan_browser_exit_$name"
      step "remove_browser_$name" docker rm -v "$browser_cid"
      ((rc == 0 && filter_rc == 0)) || fail "cell_$name"
      kill "$controller_pid" 2>/dev/null || fail "controller_$name"
      wait "$controller_pid" 2>/dev/null || true
      controller_pid=
      step "teardown_$name" compose down --volumes --remove-orphans
      started=false
      rm -f -- "$QC_GENERATED/control/target" "$QC_GENERATED/control/pause-mark"
      lan_reset
      disk "after_$name" 4
    done
  done
done
cat "$out/browser.txt"
