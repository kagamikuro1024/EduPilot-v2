#!/usr/bin/env bash
set +x
set -Eeuo pipefail
[[ ${GITHUB_REF:-} == refs/tags/qc-no-pdf-measure-11.5-r1 &&
   ${QC_CAPACITY_APPROVAL:-} == no-pdf-measure-approved &&
   ${QC_DISK_GUARD:-} == /* && -x $QC_DISK_GUARD && ${QC_SCRATCH:-} == "$RUNNER_TEMP"/qc-measure-* ]]
token=${GH_TOKEN:?}
unset GH_TOKEN GITHUB_TOKEN
root=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
export QC_IMAGE_LOCK="$QC_SCRATCH/no-pdf-images.json"
bash "$root/stage-no-pdf-images.sh"
export QC_IMAGE_LOCK_SHA256="$(sha256sum "$QC_IMAGE_LOCK" | cut -d' ' -f1)"
GH_TOKEN="$token" exec /usr/bin/python3 -IB "$root/no-pdf-runner.py" measure
