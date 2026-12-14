#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && ${GITHUB_EVENT_NAME:-} == push &&
   ${RUNNER_ENVIRONMENT:-} == github-hosted && ${ImageOS:-} == ubuntu24 && ${RUNNER_ARCH:-} == X64 &&
   -z ${GH_TOKEN:-} && -z ${GITHUB_TOKEN:-} ]] || exit 64
measure=0
case ${GITHUB_REF:-} in
  refs/tags/qc-flows-no-pdf-11.5-r1) [[ ${QC_NO_PDF_APPROVED:-} == isolated-no-pdf-runner ]] || exit 64 ;;
  refs/tags/qc-no-pdf-measure-11.5-r1)
    [[ ${QC_CAPACITY_APPROVAL:-} == no-pdf-measure-approved && ${QC_DISK_GUARD:-} == /* && -x $QC_DISK_GUARD ]] || exit 64
    measure=1 ;;
  *) exit 64 ;;
esac
[[ -z ${DOCKER_CONTEXT:-} && -z ${DOCKER_HOST:-} && -z ${DOCKER_CONFIG:-} && -z ${BUILDX_BUILDER:-} ]] || exit 64
root=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${QC_SOURCE_LOCK:?}" "${QC_FE_ACCEPT_PINS:?}" "${QC_LOCKED_BUILD_CONTEXTS:?}" "${QC_IMAGE_LOCK:?}" "${RUNNER_TEMP:?}"
storage=$RUNNER_TEMP
if ((measure)); then storage=${QC_SCRATCH:?}; fi
[[ $QC_IMAGE_LOCK == "$storage/no-pdf-images.json" && ! -e $QC_IMAGE_LOCK && ! -L $QC_IMAGE_LOCK ]]
policy=$(node "$root/no-pdf-images.mjs" source "$QC_SOURCE_LOCK" "$QC_FE_ACCEPT_PINS")
staged=$(mktemp -d "$storage/qc-no-pdf-stage.XXXXXXXX")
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
printf '%s\n' "$policy" > "$staged/source.json"

[[ $(docker context show) == default && $(docker context inspect default --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]]
[[ -z $(docker ps -aq) && $(docker buildx inspect default --format '{{.Driver}}') == docker ]]
docker_root=$(docker info --format '{{.DockerRootDir}}')
[[ $docker_root == /var/lib/docker && -d $docker_root && -d /var/lib/containerd ]]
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
