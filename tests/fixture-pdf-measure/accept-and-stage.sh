#!/bin/bash
set +x
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_EVENT_NAME:-} == push &&
   ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 &&
   ${GITHUB_RUN_ATTEMPT:-} == 1 &&
   ${RUNNER_ENVIRONMENT:-} == github-hosted && ${ImageOS:-} == ubuntu24 &&
   ${RUNNER_ARCH:-} == X64 && ${QC_CAPACITY_APPROVAL:-} == pdf-derivatives-approved ]] || exit 64
case ${GITHUB_REF:-} in
  refs/tags/qc-pdf-derivatives-11.5-r1|refs/tags/qc-pdf-derivatives-su-11.5-r1) ;;
  *) exit 64 ;;
esac
exec /usr/bin/python3 -IB "${BASH_SOURCE[0]%/*}/accept-and-stage.py"
