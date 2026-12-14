#!/usr/bin/env bash
set -Eeuo pipefail
[[ ${QC_CAPACITY_APPROVAL:-} == pdf-derivatives-approved && ${GITHUB_ACTIONS:-} == true && ${GITHUB_EVENT_NAME:-} == push ]] || exit 2
case ${GITHUB_REF:-} in
  refs/tags/qc-pdf-derivatives-11.5-r1|refs/tags/qc-pdf-derivatives-su-11.5-r1) ;;
  *) exit 2 ;;
esac
: "${QC_PILOT_CONFIG:?}" "${QC_DISK_GUARD:?}" "${QC_SCRATCH:?}" "${QC_INPUTS:?}" "${QC_OUT:?}"
: "${QC_LOCKED_BUILD_CONTEXTS:?}" "${QC_VERIFIED_FE_PAIR_DIR:?}"
[[ -d $QC_INPUTS && $QC_INPUTS == "$QC_SCRATCH/inputs" && $QC_OUT == "$QC_SCRATCH/out" ]]
locked=$(realpath -e -- "$QC_LOCKED_BUILD_CONTEXTS")
pair=$(realpath -e -- "$QC_VERIFIED_FE_PAIR_DIR")
[[ ${pair%/*/*} == "$QC_SCRATCH" && ${pair##*/} == bundle && -d $pair/target && -d $pair/rollback &&
   -z ${GH_TOKEN:-} && -z ${GITHUB_TOKEN:-} ]]
export QC_FE_PAIR_DIR="$pair"
root=$(dirname -- "$(realpath -e -- "${BASH_SOURCE[0]}")")
copy() {
  local src=$1 dst=$2
  [[ -f $src && ! -L $src && ! -e $dst ]]
  cp --reflink=never -- "$src" "$dst"
}
# The approved accept/verify handoff must leave the immutable pair on local disk.
# This stage never contacts Actions, web applications, or environment data stores.
for name in gateway worker browser docling; do
  "$QC_DISK_GUARD" before "stage-$name" cap
  copy "$locked/$name.tar" "$QC_INPUTS/$name.tar"
  "$QC_DISK_GUARD" after "stage-$name" 0
done
exec bash "$root/measure-derivatives.sh"
