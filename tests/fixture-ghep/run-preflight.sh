#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REF:-} == refs/tags/qc-fixture-ghep-11.5-r1e ]] || exit 1
[[ ${FE_SHA:?} == d60e1f72a9df401f12bcb05c1cdc21bf641336e0 ]]
[[ ${GATEWAY_SHA:?} == 28d8b5d5aec708668002d114253e6cb75a09eb4a ]]
[[ ${WORKER_SHA:?} == 5da4f50ac997a00e9b71bfd609305b38ec200186 ]]
unset QC_R2
source "$(dirname -- "${BASH_SOURCE[0]}")/stack.sh"
start_cell

# Same browser service and namespace as r1d; only a static marker is opened.
rc=0
compose run --rm --no-deps --pull never browser node fixture/network-preflight.mjs \
  > "$QC_GENERATED/network.log" 2>/dev/null || rc=$?
LC_ALL=C grep -E '^(default_v4=(true|false|UNKNOWN) default_v6=(true|false|UNKNOWN)|(chromium-390|webkit-375) (BASE|OFF1|ON1|OFF2|ON2) navigator=(true|false) online=[0-9]+ offline=[0-9]+ fetch=([1-5][0-9]{2}|WRONG_MARKER|REJECTED) ms=[0-9]+|network_preflight=INFRA)$' \
  "$QC_GENERATED/network.log" > "$out/network.txt" || true
rm -f -- "$QC_GENERATED/network.log"
cat "$out/network.txt"
((rc == 0)) || fail "network_probe exit=$rc"
[[ $(wc -l < "$out/network.txt") -eq 11 ]] || fail network_probe_shape
for profile in chromium-390 webkit-375; do
  for stage in BASE OFF1 ON1 OFF2 ON2; do
    [[ $(grep -c "^$profile $stage " "$out/network.txt") == 1 ]] || fail network_probe_scope
  done
done
