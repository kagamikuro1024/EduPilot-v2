#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077
reject() { printf 'no-pdf stage: %s\n' "$1" >&2; exit 64; }
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_EVENT_NAME:-} == push &&
   ${RUNNER_ENVIRONMENT:-} == github-hosted && ${ImageOS:-} == ubuntu24 && ${RUNNER_ARCH:-} == X64 ]] || reject images_event
[[ -z ${GH_TOKEN:-} && -z ${GITHUB_TOKEN:-} ]] || reject images_token_present
measure=0
case ${GITHUB_REF:-} in
  refs/tags/qc-flows-no-pdf-11.5-r1) [[ ${QC_NO_PDF_APPROVED:-} == isolated-no-pdf-runner ]] || exit 64 ;;
  refs/tags/qc-no-pdf-measure-11.5-r2)
    [[ ${QC_CAPACITY_APPROVAL:-} == no-pdf-measure-approved && ${QC_DISK_GUARD:-} == /* && -x $QC_DISK_GUARD ]] || reject images_measure_gate
    measure=1 ;;
  refs/tags/qc-no-pdf-measure-fe-11.5-r3)
    [[ ${QC_R3_MEASURE_APPROVAL:-} == no-pdf-fe-r3-measure-approved && ${QC_DISK_GUARD:-} == /* && -x $QC_DISK_GUARD ]] || reject images_measure_gate
    measure=1 ;;
  *) exit 64 ;;
esac
[[ -z ${DOCKER_CONTEXT:-} && -z ${DOCKER_HOST:-} && -z ${DOCKER_CONFIG:-} && -z ${BUILDX_BUILDER:-} ]] || reject images_docker_env
root=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ -n ${QC_SOURCE_LOCK:-} && -n ${QC_FE_ACCEPT_PINS:-} && -n ${QC_LOCKED_BUILD_CONTEXTS:-} &&
   -n ${QC_IMAGE_LOCK:-} && -n ${RUNNER_TEMP:-} ]] || reject images_inputs_missing
storage=$RUNNER_TEMP
if ((measure)); then storage=${QC_SCRATCH:-}; fi
[[ -n $storage && $QC_IMAGE_LOCK == "$storage/no-pdf-images.json" && ! -e $QC_IMAGE_LOCK && ! -L $QC_IMAGE_LOCK ]] || reject images_lock_path
policy=$(node "$root/no-pdf-images.mjs" source "$QC_SOURCE_LOCK" "$QC_FE_ACCEPT_PINS" 2>/dev/null) || reject images_source_lock
staged=$(mktemp -d "$storage/qc-no-pdf-stage.XXXXXXXX" 2>/dev/null) || reject images_scratch_create
if ((!measure)); then export TMPDIR="$staged"; fi
phase=
finish() {
  local rc=$?
  trap - EXIT
  if [[ $phase ]]; then
    check_disk after "$phase" || { if ((rc==0)); then rc=65; fi; }
  fi
  rm -rf -- "$staged"
  exit "$rc"
}
trap finish EXIT
check_disk() {
  if ((measure)); then "$QC_DISK_GUARD" "$1" "$2"
  else /usr/bin/python3 -IB "$root/no-pdf-space.py" "$1" "$RUNNER_TEMP/no-pdf-space.json"
  fi
}
begin() { check_disk before "$1"; phase=$1; }
end() { local done=$phase; phase=; check_disk after "$done"; }
(printf '%s\n' "$policy" > "$staged/source.json") 2>/dev/null || reject images_source_write

context=$(docker context show 2>/dev/null) || reject docker_context_cmd
[[ $context == default ]] || reject docker_context_value
endpoint=$(docker context inspect default --format '{{.Endpoints.docker.Host}}' 2>/dev/null) || reject docker_endpoint_cmd
[[ $endpoint == unix:///var/run/docker.sock ]] || reject docker_endpoint_value
containers=$(docker ps -aq 2>/dev/null) || reject docker_ps_cmd
[[ -z $containers ]] || reject docker_not_empty
builder=$(LC_ALL=C docker buildx inspect default 2>/dev/null) || reject buildx_inspect_cmd
LC_ALL=C awk '
  NF && !first++ && $0 !~ /^Name:[[:space:]]+default[[:space:]]*$/ { bad=1 }
  /^[[:space:]]*Error:/ { bad=1 }
  /^Driver:/ { drivers++; if (NF!=2 || $2!="docker") bad=1 }
  /^Nodes:[[:space:]]*$/ { nodes++ }
  nodes && /^Name:/ { names++; if (NF!=2 || $2!="default") bad=1 }
  nodes && /^Endpoint:/ { endpoints++; if (NF!=2 || ($2!="default" && $2!="unix:///var/run/docker.sock")) bad=1 }
  nodes && /^Status:/ { statuses++; if (NF!=2 || $2!="running") bad=1 }
  END { exit !(first && !bad && drivers==1 && nodes==1 && names==1 && endpoints==1 && statuses==1) }
' <<< "$builder" || reject buildx_inspect_shape
docker_root=$(docker info --format '{{.DockerRootDir}}' 2>/dev/null) || reject docker_root_cmd
[[ $docker_root == /var/lib/docker && -d $docker_root && -d /var/lib/containerd ]] || reject docker_root_value
if ((!measure)); then
  /usr/bin/python3 -IB "$root/no-pdf-space.py" start "$RUNNER_TEMP/no-pdf-space.json" "$staged/source.json" \
    "$RUNNER_TEMP" "$docker_root" /var/lib/containerd "$GITHUB_WORKSPACE"
fi
begin verify-contexts
/usr/bin/python3 -IB "$root/no-pdf-context.py" "$staged/source.json" "$QC_LOCKED_BUILD_CONTEXTS"
end
bases=$(jq -er '[.upstream[].ref,.derivatives[].bases[]] | unique | .[]' "$staged/source.json")
n=0
while IFS= read -r ref; do
  printf -v slug 'pull-%02d' "$((++n))"
  begin "$slug"
  docker pull --platform linux/amd64 "$ref" >/dev/null 2>&1
  end
done <<< "$bases"
begin inspect-upstream
for name in postgres redis mailpit minio fe caddy; do
  ref=$(jq -er --arg n "$name" '.upstream[$n].ref' "$staged/source.json")
  docker image inspect "$ref" > "$staged/$name.json"
done
base_refs=$(jq -er '.baseImages | keys[]' "$staged/source.json")
i=0
while IFS= read -r ref; do
  docker image inspect "$ref" > "$staged/base-$i.json"
  i=$((i+1))
done <<< "$base_refs"
node "$root/no-pdf-images.mjs" upstream "$QC_SOURCE_LOCK" "$QC_FE_ACCEPT_PINS" "$staged"
end
for name in gateway worker browser; do
  begin "build-$name"
  revision=$(jq -er --arg n "$name" '.derivatives[$n].revision' "$staged/source.json")
  inputs=$(jq -er --arg n "$name" '.sourceInputs[$n]' "$staged/source.json")
  target=(); [[ $name == browser ]] || target=(--target "$name")
  tag="qc-no-pdf-local/$name:${staged##*.}"
  docker buildx build --builder default --platform linux/amd64 --pull=false --load --tag "$tag" \
    --label "org.opencontainers.image.revision=$revision" --label "org.opencontainers.image.source-inputs=$inputs" \
    "${target[@]}" - < "$QC_LOCKED_BUILD_CONTEXTS/$name.tar" >/dev/null 2>&1
  docker image inspect "$tag" > "$staged/$name.json"
  end
done
begin runtime-lock
node "$root/no-pdf-images.mjs" runtime "$QC_SOURCE_LOCK" "$QC_FE_ACCEPT_PINS" "$staged" > "$staged/runtime.json"
mv -- "$staged/runtime.json" "$QC_IMAGE_LOCK"
end
