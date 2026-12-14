#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-r2-p345 ]] || exit 1
[[ ${GATEWAY_SHA:?} == 28d8b5d5aec708668002d114253e6cb75a09eb4a ]]
[[ ${WORKER_SHA:?} == 5da4f50ac997a00e9b71bfd609305b38ec200186 ]]
# Approved release inputs are pinned by the receiving workflow, never read from the artifact.
[[ ${FE_SHA:?} == 1316396521834e3ac8e1ec3de437eae7318d0557 && ${FE_TARGET_SHA:?} == 92b73b0c8f7cee6c173806ac93cc6ed0194e9156 ]]
[[ ${QC_FE_PAIR_SHA256:?} == sha256:622430f838ee2599e718b285ff1d341ffb02e5907d6171c4784bcac7b5e4d3bc ]]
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
      if [[ $from == target ]]; then
        : > "$QC_GENERATED/control/.target"
        mv -- "$QC_GENERATED/control/.target" "$QC_GENERATED/control/target"
      fi
      start_cell
      # 0700, shared by the controller and the browser running with the runner UID:GID.
      if [[ $p == 0 && $from == rollback && $case_no == 1 ]]; then
        printf 'host-to-browser' > "$QC_GENERATED/signals/probe"
        step signals_permissions compose run --rm --no-deps --pull never browser node -e '
          const assert = require("node:assert/strict");
          const fs = require("node:fs");
          const mailbox = "/fixture/signals/probe";
          assert.equal(process.getuid(), Number(process.argv[1]));
          assert.equal(process.getgid(), Number(process.argv[2]));
          const scratch = fs.statfsSync("/tmp");
          assert(scratch.blocks > 0 && scratch.blocks * scratch.bsize <= 256 * 1024 * 1024);
          assert(scratch.files > 0 && scratch.files <= 32768);
          assert.equal(fs.readFileSync(mailbox, "utf8"), "host-to-browser");
          fs.writeFileSync(mailbox, "browser-to-host");
          fs.writeFileSync("/tmp/qc-permission", "tmp", { flag: "wx" });
        ' "$QC_RUNNER_UID" "$QC_RUNNER_GID"
        [[ $(<"$QC_GENERATED/signals/probe") == browser-to-host ]] || fail signals_permissions
        rm -f -- "$QC_GENERATED/signals/probe"
      fi
      python3 "$QC_FIXTURE/r2/controller.py" "$QC_GENERATED" "$name" "$p" "$n" \
        docker compose --env-file "$QC_GENERATED/env" "${compose_files[@]}" exec -T postgres \
        psql -XAtq -w -v ON_ERROR_STOP=1 -U postgres -d qc >/dev/null 2>&1 &
      controller_pid=$!
      rc=0
      (ulimit -f 8192; compose run --rm --no-deps --pull never -e "QC_CELL=$name" browser) \
        > "$QC_GENERATED/browser.json" 2>/dev/null || rc=$?
      filter_rc=0
      node "$QC_FIXTURE/r2/report.mjs" "$QC_GENERATED/browser.json" "$name" >> "$out/browser.txt" 2>/dev/null || filter_rc=$?
      rm -f -- "$QC_GENERATED/browser.json"
      ((rc == 0 && filter_rc == 0)) || fail "cell_$name"
      kill "$controller_pid" 2>/dev/null || fail "controller_$name"
      wait "$controller_pid" 2>/dev/null || true
      controller_pid=
      step "teardown_$name" compose down --volumes --remove-orphans
      started=false
      rm -f -- "$QC_GENERATED/control/target" "$QC_GENERATED/control/pause-mark"
      disk "after_$name" 4
    done
  done
done
cat "$out/browser.txt"
