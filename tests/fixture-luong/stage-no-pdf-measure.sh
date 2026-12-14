#!/usr/bin/env bash
set +x
set -Eeuo pipefail
reject() { printf 'no-pdf stage: %s\n' "$1" >&2; exit 64; }
[[ ${GITHUB_REF:-} == refs/tags/qc-no-pdf-measure-11.5-r2 &&
   ${QC_CAPACITY_APPROVAL:-} == no-pdf-measure-approved ]] || reject measure_gate
[[ ${QC_DISK_GUARD:-} == /* && -x $QC_DISK_GUARD ]] || reject measure_guard_path
[[ -n ${RUNNER_TEMP:-} && ${QC_SCRATCH:-} == "$RUNNER_TEMP"/qc-measure-* ]] || reject measure_scratch_path
[[ -n ${GH_TOKEN:-} ]] || reject measure_accept_token_missing
token=$GH_TOKEN
unset GH_TOKEN GITHUB_TOKEN
root=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
export QC_IMAGE_LOCK="$QC_SCRATCH/no-pdf-images.json"
bash "$root/stage-no-pdf-images.sh"
export QC_IMAGE_LOCK_SHA256="$(sha256sum "$QC_IMAGE_LOCK" | cut -d' ' -f1)"
GH_TOKEN="$token" exec /usr/bin/python3 -IB "$root/no-pdf-runner.py" measure
