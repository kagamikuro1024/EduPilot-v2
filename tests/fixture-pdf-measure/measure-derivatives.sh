#!/usr/bin/env bash
# Run only in an individually approved GitHub-hosted runner job, never on a workstation.
set +x
set -Eeuo pipefail
reject() { printf 'capacity: %s\n' "$1" >&2; exit 64; }
[[ ${QC_CAPACITY_APPROVAL:-} == pdf-derivatives-approved && ${GITHUB_ACTIONS:-} == true && ${GITHUB_EVENT_NAME:-} == push && ${GITHUB_REF:-} == refs/tags/qc-pdf-derivatives-11.5-r1 && ${RUNNER_OS:-} == Linux && ${RUNNER_ARCH:-} == X64 ]] || { echo 'capacity: not approved or not the isolated tagged job' >&2; exit 2; }
: "${QC_CAPACITY_LOCK:?}" "${QC_CAPACITY_LOCK_SHA256:?}" "${QC_INPUTS:?}" "${QC_OUT:?}" "${QC_FE_PAIR_DIR:?}"
: "${QC_SCRATCH:?}" "${QC_CONTAINERD_ROOT:?}" "${QC_DISK_GUARD:?}"
[[ -z ${GH_TOKEN:-} && -z ${GITHUB_TOKEN:-} ]] || reject buildx_token_present
[[ -z ${DOCKER_HOST:-} && -z ${DOCKER_CONTEXT:-} && -z ${BUILDX_BUILDER:-} && -z ${DOCKER_CONFIG:-} ]]
scratch=$(realpath -e -- "$QC_SCRATCH")
[[ $scratch != / && -x $QC_DISK_GUARD && $QC_DISK_GUARD == /* ]]
within() {
  local absolute
  absolute=$(realpath -e -- "$1")
  [[ $absolute == "$scratch/"* ]]
}
for p in "$QC_INPUTS" "$QC_OUT" "$QC_FE_PAIR_DIR" "${TMPDIR:?}"; do
  within "$p"
done
[[ $QC_CONTAINERD_ROOT == /var/lib/containerd && -d $QC_CONTAINERD_ROOT ]]
[[ $QC_CAPACITY_LOCK_SHA256 =~ ^[a-f0-9]{64}$ && $(sha256sum "$QC_CAPACITY_LOCK" | cut -d' ' -f1) == "$QC_CAPACITY_LOCK_SHA256" ]]
jq -e '
  [.images[].name] == ["gateway","worker","fe","browser","docling"]
  and .images[0].revision=="28d8b5d5aec708668002d114253e6cb75a09eb4a"
  and .images[1].revision=="5da4f50ac997a00e9b71bfd609305b38ec200186"
  and .images[4].revision==.images[0].revision
  and (.images | all(.revision|test("^[a-f0-9]{40}$")))
  and (.images | all(.context_sha256|test("^[a-f0-9]{64}$")))
  and (.images | all(.[] | select(.name!="fe"); .dockerfile_sha256|test("^[a-f0-9]{64}$")))
  and (.images[2].build_id|test("^[A-Za-z0-9_-]{1,128}$"))
  and (.images[2].build_id_member=="app/frontend/.next/BUILD_ID")
  and [.bases[].name]==["browser","docling","go","node","static"]
  and ([.bases[].ref]|unique|length)==5
  and (.bases | all(.ref|test("^[a-z0-9./_-]+@sha256:[a-f0-9]{64}$")))
  and (.bases | all(.id|test("^sha256:[a-f0-9]{64}$")))
  and ([.bases[]|select(.ref=="node@sha256:f20c179292581ef2924be1cd1ccbde34a37d485fe5fa4abeca0cb703c3b20b53"
    and .id=="sha256:6d148c640b1e614c0f92fe98d9177a790d0caeaa0536de03b86873249fe1eb55")]|length==1)
' "$QC_CAPACITY_LOCK" >/dev/null
context=$(docker context show 2>/dev/null) || reject docker_context_cmd
[[ $context == default ]] || reject docker_context_value
engine=$(docker info --format '{{.Architecture}} {{.Driver}}' 2>/dev/null) || reject docker_info_cmd
[[ $engine == 'x86_64 overlay2' ]] || reject docker_info_value
endpoint=$(docker context inspect default --format '{{.Endpoints.docker.Host}}' 2>/dev/null) || reject docker_endpoint_cmd
[[ $endpoint == unix:///var/run/docker.sock ]] || reject docker_endpoint_value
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
unset builder
root=$(docker info --format '{{.DockerRootDir}}' 2>/dev/null) || reject docker_root_cmd
[[ $root == /var/lib/docker && -d $root ]] || reject docker_root_value
containers=$(docker ps -aq 2>/dev/null) || reject docker_ps_cmd
[[ -z $containers ]] || reject docker_not_empty
# Wrapper must be sampling from before staging. This is monitoring, not a hard cap.
"$QC_DISK_GUARD" before verify-fe-pair cap
: "${QC_R2_VERIFY_CLI:?}" "${QC_FE_ACCEPT_PINS:?}" "${QC_FE_ACCEPT_PINS_SHA256:?}"
verifier=ad946c7fd3e44f2b08369b3133e9241bf16df6ee
tools=$(dirname -- "$QC_R2_VERIFY_CLI")
[[ $(git -C "$tools" rev-parse HEAD) == "$verifier" ]]
[[ $(sha256sum "$tools/r2_fe_app_ro_accept.py" | cut -d' ' -f1) == fd6c8819288a7917fa72a631c4a5964278d20d11f5b20f4cb55ed596f1994d9c ]]
[[ $(sha256sum "$QC_R2_VERIFY_CLI" | cut -d' ' -f1) == a8b1aab91d6b9e10c74ed53edb50b2fc2d2dc87afccfacfd41dc680548844d2c ]]
[[ $(sha256sum "$tools/r2_fe_manifest.py" | cut -d' ' -f1) == 53ad70cdc46966b2316e1789ce6b70064bfa1cecbc171a8f073181e87f82dd80 ]]
[[ $(sha256sum "$QC_FE_ACCEPT_PINS" | cut -d' ' -f1) == "$QC_FE_ACCEPT_PINS_SHA256" ]]
jq -e --arg verifier "$verifier" '.repository=="kagamikuro1024/EduPilot-v2" and .tag=="qc-fe-app-ro-11.5-build-r3" and .overlay_sha!=$verifier' "$QC_FE_ACCEPT_PINS" >/dev/null
fe_rev=$(jq -er '.images[2].revision' "$QC_CAPACITY_LOCK")
[[ $(jq -er '.target_sha' "$QC_FE_ACCEPT_PINS") == "$fe_rev" ]]
pair_sha=$(jq -er '.pair_sha256' "$QC_FE_ACCEPT_PINS")
rollback=$(jq -er '.rollback_sha' "$QC_FE_ACCEPT_PINS")
python3 -B -E -s "$QC_R2_VERIFY_CLI" verify "$QC_FE_PAIR_DIR" --pair-sha256 "$pair_sha" --target "$fe_rev" --rollback "$rollback" >/dev/null
"$QC_DISK_GUARD" after verify-fe-pair 0
base_rows=$(jq -er '.bases[]|[.name,.ref,.id]|@tsv' "$QC_CAPACITY_LOCK")
image_rows=$(jq -er '.images[]|[.name,.revision,.context_sha256,(.dockerfile_sha256//"-")]|@tsv' "$QC_CAPACITY_LOCK")
mapfile -t base_rows <<< "$base_rows"
mapfile -t image_rows <<< "$image_rows"
[[ ${#base_rows[@]} -eq 5 && ${#image_rows[@]} -eq 5 ]]
# Reject any mismatched context/recipe before pulling any base. Inputs are uncompressed
# GNU tar files made from an allowlisted context, with Dockerfile at archive root.
while IFS=$'\t' read -r name rev context_sha file_sha; do
  if [[ $name == fe ]]; then
    [[ $(sha256sum "$QC_FE_PAIR_DIR/target/app.tar" | cut -d' ' -f1) == "$context_sha" ]]
    [[ $(jq -er '.build_id' "$QC_FE_PAIR_DIR/target/provenance.json") == "$(jq -er '.images[2].build_id' "$QC_CAPACITY_LOCK")" ]]
    continue
  fi
  [[ $(sha256sum "$QC_INPUTS/$name.tar" | cut -d' ' -f1) == "$context_sha" ]]
  [[ $(tar -xOf "$QC_INPUTS/$name.tar" Dockerfile | sha256sum | cut -d' ' -f1) == "$file_sha" ]]
  tag="qc-pdf-measure/$name:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  images=$(docker image ls --filter "reference=$tag" --format '{{.Repository}}:{{.Tag}}' 2>/dev/null) || reject docker_tag_list_cmd
  [[ -z $images ]] || reject docker_tag_exists
done < <(printf '%s\n' "${image_rows[@]}")
for line in "${base_rows[@]}"; do
  IFS=$'\t' read -r name ref id <<< "$line"
  "$QC_DISK_GUARD" before "pull-$name" cap
  if ! docker pull --platform linux/amd64 "$ref" > "$TMPDIR/qc-pull.log" 2>&1; then
    printf 'capacity: %s base staging failed\n' "$name" >&2; exit 1
  fi
  actual=$(docker image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}}' "$ref" 2>/dev/null) || reject docker_base_inspect_cmd
  [[ $actual == "linux/amd64 $id" ]] || reject docker_base_inspect_value
  "$QC_DISK_GUARD" after "pull-$name" 0
done
docker_version=$(docker version --format '{{.Server.Version}}' 2>/dev/null) || reject docker_version_cmd
[[ $docker_version =~ ^[0-9]+(\.[0-9]+){2}([+~.-][A-Za-z0-9.+~_-]+)?$ && ${ImageVersion:-} =~ ^[0-9.]+$ ]] || reject docker_version_value
printf 'runner=%s platform=linux/amd64 storage=overlay2 docker=%s lock=%s\n' "$ImageVersion" "$docker_version" "$QC_CAPACITY_LOCK_SHA256" > "$QC_OUT/runner.txt"
: > "$QC_OUT/derivatives.tsv"
while IFS=$'\t' read -r name rev context_sha file_sha; do
  "$QC_DISK_GUARD" before "$name" cap
  tag="qc-pdf-measure/$name:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  if [[ $name == fe ]]; then
    # Existing production /app package, unchanged. No Dockerfile, rebuild or re-pack.
    # The bytes here are archive bytes, not .Size or unpacked bytes.
    printf 'fe-app-ro\t%s\t%s\t%s\t%s\t0\n' "$rev" "$context_sha" \
      'sha256:6d148c640b1e614c0f92fe98d9177a790d0caeaa0536de03b86873249fe1eb55' \
      "$(stat -c %s "$QC_FE_PAIR_DIR/target/app.tar")" >> "$QC_OUT/derivatives.tsv"
    "$QC_DISK_GUARD" after "$name" 0
    continue
  fi
  target=(); case $name in gateway|worker) target=(--target "$name");; esac
  started=$(date +%s)
  # Build from public locked inputs; no --push, --output archive, secret, or remote cache.
  if ! docker buildx build --builder default --pull=false --platform linux/amd64 --load \
    --label "org.opencontainers.image.revision=$rev" --label "org.edupilot.capacity.inputs=$context_sha" \
    --tag "$tag" "${target[@]}" - < "$QC_INPUTS/$name.tar" > "$TMPDIR/qc-build.log" 2>&1; then
    echo "capacity: $name build failed; do not publish raw build log" >&2; exit 1
  fi
  "$QC_DISK_GUARD" after "$name" 0
  duration=$(($(date +%s)-started))
  actual=$(docker image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}} {{.Size}} {{index .Config.Labels "org.opencontainers.image.revision"}} {{index .Config.Labels "org.edupilot.capacity.inputs"}}' "$tag" 2>/dev/null) || reject docker_image_inspect_cmd
  read -r platform image_id image_size id_rev id_inputs <<< "$actual"
  [[ $platform == linux/amd64 && $image_id =~ ^sha256:[a-f0-9]{64}$ && $image_size =~ ^[0-9]+$ && $id_rev == "$rev" && $id_inputs == "$context_sha" ]]
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$name" "$rev" "$context_sha" "$image_id" "$image_size" "$duration" >> "$QC_OUT/derivatives.tsv"
done < <(printf '%s\n' "${image_rows[@]}")
[[ $(wc -l < "$QC_OUT/derivatives.tsv") -eq 5 ]]
