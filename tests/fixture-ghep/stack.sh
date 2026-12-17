# Sourced only by tag-guarded runners.
export QC_ROOT
QC_ROOT=$(cd -P -- "${GITHUB_WORKSPACE:?}" && pwd)
export QC_FIXTURE="$QC_ROOT/overlay/tests/fixture-ghep"
export COMPOSE_PROJECT_NAME="qc-ghep${QC_R2:+-r2}-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
out="${RUNNER_TEMP:?}/fixture-ghep${QC_R2:+-r2}-evidence${QC_ASG1:+-asg1}"
umask 077
mkdir -p "$out"
: > "$out/preflight.txt"

note() { printf '%s\n' "$1" | tee -a "$out/preflight.txt"; }
fail() { note "FAIL $1"; exit 1; }
step() {
  local name=$1
  shift
  local rc=0
  "$@" >/dev/null 2>&1 || rc=$?
  if ((rc != 0)); then fail "$name exit=$rc"; fi
  note "OK $name"
}
check_ref() {
  local path="$QC_ROOT/$1" top actual
  top=$(git -C "$path" rev-parse --show-toplevel 2>/dev/null) || fail "checkout_$1"
  [[ $top == "$path" && ! -L $path ]] || fail "checkout_path_$1"
  if [[ $# == 2 ]]; then
    actual=$(git -C "$path" rev-parse HEAD 2>/dev/null) || fail "checkout_ref_$1"
    [[ $actual == "$2" && $actual =~ ^[0-9a-f]{40}$ ]] || fail "checkout_sha_$1"
    note "$1 sha=$actual"
  fi
}
check_ref overlay
[[ $(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd) == "$QC_FIXTURE" ]] || fail runner_path
check_ref fe "$FE_SHA"
check_ref gateway "$GATEWAY_SHA"
check_ref worker "$WORKER_SHA"
if [[ ${QC_R2:-} == 1 ]]; then
  check_ref fe-producer ad946c7fd3e44f2b08369b3133e9241bf16df6ee
  step fe_python_version python3 -IB -c 'import sys; raise SystemExit(sys.version_info < (3, 12))'
  fe_pair="$QC_ROOT/fe-artifact"
  [[ -d $fe_pair && ! -L $fe_pair ]] || fail artifact_envelope
  step fe_pair_verify python3 -B "$QC_ROOT/fe-producer/.github/scripts/r2_fe_app_ro.py" verify "$fe_pair" \
    --pair-sha256 "$QC_FE_PAIR_SHA256" --rollback "$FE_SHA" --target "$FE_TARGET_SHA"
  # Read only fields authenticated by the pinned producer's verifier.
  runtime=$(jq -er '.observed_base_digests[0]' "$fe_pair/rollback/provenance.json" 2>/dev/null) || fail fe_base_digest
  [[ $runtime =~ ^sha256:[0-9a-f]{64}$ ]] || fail fe_base_digest
  export QC_R2_BASE_IMAGE="docker.io/library/node@$runtime"
  expected_layers=$(jq -ec '.layers[0:4] | map(.diff_id)' "$fe_pair/rollback/provenance.json" 2>/dev/null) || fail fe_base_layers
  note "fe_pair=$QC_FE_PAIR_SHA256"
fi

export QC_GENERATED
QC_GENERATED=$(mktemp -d "$RUNNER_TEMP/fixture-ghep.XXXXXX")
unset COMPOSE_FILE COMPOSE_PROFILES DOCKER_HOST DOCKER_CONTEXT
export DOCKER_DEFAULT_PLATFORM=linux/amd64
compose_files=(-f "$QC_FIXTURE/compose.yml")
standard_fixture=$QC_FIXTURE
if [[ ${QC_R2:-} == 1 ]]; then
  compose_files+=(-f "$QC_FIXTURE/r2/compose.yml")
  mkdir -m 755 "$QC_GENERATED/control"
  mkdir -m 700 "$QC_GENERATED/signals"
  export QC_RUNNER_UID QC_RUNNER_GID
  QC_RUNNER_UID=$(id -u) QC_RUNNER_GID=$(id -g)
  [[ $QC_RUNNER_UID =~ ^[1-9][0-9]*$ && $QC_RUNNER_GID =~ ^[0-9]+$ ]] || fail fe_extractor_user
fi
if [[ ${QC_PAIR_SMOKE:-} == 1 ]]; then
  check_ref smoke-source ed81e1011bd61bff7f8c9e74aabb4ddbd567f52f
  export QC_SMOKE_SOURCE="$QC_ROOT/smoke-source/tests/fixture-ghep"
  standard_fixture=$QC_SMOKE_SOURCE
  compose_files+=(-f "$QC_FIXTURE/r2/smoke.compose.yml")
fi
compose_files+=(-f "$QC_FIXTURE/lan/compose.yml")
if [[ ${QC_ASG1:-} == 1 ]]; then
  compose_files+=(-f "$QC_FIXTURE/asg1/compose.asg1.yml")
  source "$QC_FIXTURE/asg1/seed.sh"
fi
compose() { docker compose --env-file "$QC_GENERATED/env" "${compose_files[@]}" "$@"; }
source "$QC_FIXTURE/lan/run.sh"
started=false
vector_file=
controller_pid=
cleanup() {
  local status=$?
  trap - EXIT
  if [[ -n $controller_pid ]]; then
    kill "$controller_pid" 2>/dev/null || true
    wait "$controller_pid" 2>/dev/null || true
  fi
  if $started; then
    if ! compose down --volumes --remove-orphans >/dev/null 2>&1; then note 'FAIL compose_cleanup'; exit 1; fi
  fi
  if [[ -n $vector_file ]]; then rm -f -- "$vector_file"; fi
  if ! python3 -B "$QC_FIXTURE/r2/app-owner.py" cleanup "$QC_GENERATED/fe-ro" >/dev/null 2>&1; then
    note 'FAIL fe_app_cleanup'; exit 1
  fi
  if ! rm -rf --one-file-system -- "$QC_GENERATED"; then note 'FAIL scratch_cleanup'; status=1; fi
  exit "$status"
}
trap cleanup EXIT

: > "$QC_GENERATED/env"
secret() {
  local key=$1 value
  unset "$key" # Compose lấy đúng env của lượt, không nhận biến cùng tên từ shell cha.
  value=$(openssl rand "$2" "$3" 2>/dev/null) || fail "secret_$key"
  [[ $value =~ ^[a-zA-Z0-9+/=]+$ ]] || fail "secret_$key"
  printf '::add-mask::%s\n' "$value"
  printf '%s=%s\n' "$key" "$value" >> "$QC_GENERATED/env"
}
for key in QC_DB_PASS QC_APP_PASS QC_LOGIN_PW QC_JWT_KEY QC_BLOB_ID QC_BLOB_KEY; do secret "$key" -hex 24; done
for key in QC_APP_KEY QC_ATT_KEY; do secret "$key" -base64 32; done

# Dự trữ trên filesystem của workspace và nơi engine lưu layer (kể cả containerd riêng nếu có).
docker_root=$(docker info --format '{{.DockerRootDir}}' 2>/dev/null) || fail docker_info
[[ $docker_root == /* ]] || fail docker_root
disk_paths=("$QC_ROOT" "$RUNNER_TEMP" "$docker_root")
if [[ -d /var/lib/containerd ]]; then disk_paths+=(/var/lib/containerd); fi
disk() {
  local name=$1 min_gib=$2 path kib i=0
  for path in "${disk_paths[@]}"; do
    ((i+=1))
    kib=$(df -Pk -- "$path" 2>/dev/null | awk 'NR == 2 {print $4}') || fail "disk_probe_$name fs=$i"
    [[ $kib =~ ^[0-9]+$ ]] || fail "disk_probe_$name fs=$i"
    note "disk $name fs=$i free_mib=$((kib / 1024)) min_gib=$min_gib"
    ((kib >= min_gib * 1024 * 1024)) || fail "disk_low_$name fs=$i"
  done
}

# Tải và build từng đích; khi chạy workload không pull/build và không publish cổng.
lan_config
disk pull_before 10
step pull compose pull --ignore-buildable
disk pull_after 4
targets=(fe gateway worker browser)
if [[ ${QC_R2:-} == 1 ]]; then targets=(gateway worker browser); fi
for target in "${targets[@]}"; do
  disk "${target}_before" 10
  step "build_$target" compose build --pull "$target"
  disk "${target}_after" 4
done
lan_prepare

if [[ ${QC_R2:-} == 1 ]]; then
  actual_layers=$(docker image inspect "$QC_R2_BASE_IMAGE" --format '{{json .RootFS.Layers}}' 2>/dev/null) || fail fe_base_inspect
  [[ $actual_layers == "$expected_layers" ]] || fail fe_base_layers
  platform=$(docker image inspect "$QC_R2_BASE_IMAGE" --format '{{.Os}} {{.Architecture}}' 2>/dev/null) || fail fe_base_inspect
  [[ $platform == 'linux amd64' ]] || fail fe_base_platform
  fe_base_id=$(docker image inspect "$QC_R2_BASE_IMAGE" --format '{{.Id}}' 2>/dev/null) || fail fe_base_inspect
  [[ $fe_base_id =~ ^sha256:[0-9a-f]{64}$ ]] || fail fe_base_id
  node_identity=$(docker run --rm --pull never --network none --read-only --cap-drop ALL \
    --security-opt no-new-privileges --user node --entrypoint node "$fe_base_id" -e '
      console.log(process.getuid(), process.getgid(), ...process.getgroups().sort((a,b)=>a-b));
    ' 2>/dev/null) || fail fe_node_identity
  [[ $node_identity =~ ^[1-9][0-9]*\ [0-9]+(\ [0-9]+)+$ ]] || fail fe_node_identity
  read -r -a node_ids <<< "$node_identity" # [uid, primary GID, supplementary groups ...]
  note "fe_access owner=runner:$QC_RUNNER_UID:$QC_RUNNER_GID source_owner=provenance node=${node_ids[0]}:${node_ids[1]}"
  mkdir -m 700 "$QC_GENERATED/fe-ro"
  for side in rollback target; do
    disk "app_${side}_before" 10
    extracted="$QC_GENERATED/fe-ro/$side"
    mkdir -m 700 "$extracted"
    step "app_extract_$side" tar --no-same-owner --same-permissions --delay-directory-restore --no-acls --no-xattrs --no-selinux \
      -xf "$fe_pair/$side/app.tar" -C "$extracted"
    step "app_parity_$side" python3 -B "$QC_FIXTURE/r2/app-owner.py" \
      "$extracted/app" "$fe_pair/$side/tree.json" "${node_ids[@]}"
    build_id=$(jq -er '.build_id' "$fe_pair/$side/provenance.json" 2>/dev/null) || fail "app_build_id_$side"
    [[ $build_id =~ ^[A-Za-z0-9_-]{1,127}$ ]] || fail "app_build_id_$side"
    case $side in
      rollback) expected=$FE_SHA; rollback_build=$build_id ;;
      target) expected=$FE_TARGET_SHA; target_build=$build_id ;;
    esac
    note "fe_app $side sha=$expected build_id=$build_id"
    disk "app_${side}_after" 4
  done
  disk static_before 4
  step static_merge python3 "$QC_FIXTURE/r2/static.py" "$QC_GENERATED" \
    "$FE_SHA" "$QC_GENERATED/fe-ro/rollback/app/frontend/.next/static" \
    "$FE_TARGET_SHA" "$QC_GENERATED/fe-ro/target/app/frontend/.next/static"
  step static_manifest install -m 600 "$QC_GENERATED/static.json" "$out/static.json"
  disk static_after 4
fi

q1='Cây nhị phân tìm kiếm hoạt động như thế nào?'
q2='Cho ví dụ đi?'
if [[ ${QC_R2:-} != 1 || ${QC_PAIR_SMOKE:-} == 1 ]]; then
check_ref gateway "$GATEWAY_SHA"
gateway_dir="$QC_ROOT/gateway/backend-go"
[[ -f $gateway_dir/go.mod && ! -L $gateway_dir && ! -L $gateway_dir/go.mod ]] || fail seed_module
[[ ! -e $gateway_dir/qcfixture_vector.go && ! -L $gateway_dir/qcfixture_vector.go ]] || fail seed_vector_path
vector_file="$gateway_dir/qcfixture_vector.go"
step seed_copy install -m 600 "$standard_fixture/seed.sql" "$QC_GENERATED/seed.sql"
step vector_copy cp -- "$standard_fixture/vector.go" "$vector_file"
if ! (cd -- "$gateway_dir" && GOWORK=off go run ./qcfixture_vector.go "$q1" "$q2") >> "$QC_GENERATED/seed.sql" 2>/dev/null; then
  fail seed_vector
fi
rm -f -- "$vector_file"
vector_file=
[[ $(tail -n 1 "$QC_GENERATED/seed.sql") == 'COMMIT;' ]] || fail seed_transaction
fi
if ! node --input-type=module - "$q1" "$q2" > "$QC_GENERATED/demo.json" 2>/dev/null <<'JS'
const [q1,q2] = process.argv.slice(2);
const body = 'Khóa nhỏ hơn đi về bên trái, khóa lớn hơn đi về bên phải. '.repeat(28);
console.log(JSON.stringify({ recordings: [
  { name: 'followup', match: [q1, q2], response: `Dấu mở ví dụ. ${body}Khóa 8 đặt 4 trái và 12 phải [1]. Dấu kết ví dụ.` },
  { name: 'first', match: [q1], response: `Dấu mở cây. ${body}Đây là quy tắc cây nhị phân [1]. Dấu kết cây.` },
] }));
JS
then fail fake_recordings; fi
chmod 644 "$QC_GENERATED/demo.json" # Tổng hợp; distroless nonroot cần đọc được.

probe_app() {
  local container=$1 side=$2 build=$3
  jq -cs '{app:.[0],static:.[1]}' "$fe_pair/$side/tree.json" "$QC_GENERATED/static.json" |
    docker exec -i "$container" node --input-type=module -e "$(<"$QC_FIXTURE/r2/read-app-ro.mjs")" "$node_identity" "$build"
}

start_cell() {
local side
started=true
store_services=(postgres redis mailpit minio peer)
lan_create_owners "${store_services[@]}"
if [[ ${QC_ASG1:-} == 1 ]]; then
  asg1_fresh_pg=$(lan_id postgres) || fail asg1_pg_created
  asg1_fresh_redis=$(lan_id redis) || fail asg1_redis_created
  for fresh in "$asg1_fresh_pg" "$asg1_fresh_redis"; do
    [[ $(docker inspect --format '{{.State.Status}} {{.RestartCount}}' "$fresh" 2>/dev/null) == 'created 0' ]] || fail asg1_new_store
  done
  asg1_pg_volume=$(asg1_mount_name "$asg1_fresh_pg" /var/lib/postgresql) || fail asg1_pg_volume_new
  asg1_redis_volume=$(asg1_mount_name "$asg1_fresh_redis" /data) || fail asg1_redis_volume_new
  [[ $asg1_pg_volume != "$asg1_redis_volume" ]] || fail asg1_same_store_volume
fi
lan_start_stores "${store_services[@]}"
lan_phase stores
# Chỉ migrate dùng vai chủ; chung netns đã kiểm của PG, không thêm endpoint.
lan_run_helper gateway-migrate postgres 90s
lan_phase stores
step app_role compose exec --user postgres -T postgres psql -Xq -w -v ON_ERROR_STOP=1 -U postgres -d qc <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='edupilot_app' AND rolcanlogin
                 AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)) THEN
    RAISE EXCEPTION 'fixture app login role invalid';
  END IF;
  IF NOT has_schema_privilege('edupilot_app', 'public', 'USAGE')
    OR has_schema_privilege('edupilot_app', 'public', 'CREATE')
    OR has_database_privilege('edupilot_app', current_database(), 'CREATE')
    OR has_table_privilege('edupilot_app', 'public.goose_db_version', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
    OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
               WHERE n.nspname='public' AND c.relowner='edupilot_app'::regrole)
  THEN
    RAISE EXCEPTION 'fixture app owns or can alter public schema';
  END IF;
END $$;
SQL
if [[ ${QC_ASG1:-} == 1 ]]; then
  asg1_seed
elif [[ ${QC_R2:-} == 1 && ${QC_PAIR_SMOKE:-} != 1 ]]; then
  step seed_r2 compose exec --user postgres -T postgres psql -Xq -w -v ON_ERROR_STOP=1 -v p="$p" -v n="$n" -U postgres -d qc < "$QC_FIXTURE/r2/seed.sql"
else
  step seed_psql compose exec --user postgres -T postgres psql -Xq -w -v ON_ERROR_STOP=1 -U postgres -d qc < "$QC_GENERATED/seed.sql"
fi
# Gateway tạo bucket trước; worker cũ cần blob mới gắn consumer ep:ingest.
web_services=(gateway fe-rollback fe-target caddy)
lan_create_owners "${web_services[@]}" worker
step start_web compose up --detach --no-recreate --no-deps --no-build --pull never --wait --wait-timeout 90 "${web_services[@]}"
step start_worker compose up --detach --no-recreate --no-deps --no-build --pull never --wait --wait-timeout 90 worker
lan_phase full-before
lan_check_peer
lan_run_helper route-init caddy 12s
lan_phase full-after
lan_check_peer
for service in postgres redis minio mailpit worker "${web_services[@]}"; do
  container=$(compose ps -q "$service" 2>/dev/null) || fail "inspect_$service"
  shape=$(docker inspect "$container" --format '{{len .NetworkSettings.Networks}} {{len .HostConfig.PortBindings}}' 2>/dev/null) || fail "inspect_$service"
  [[ $shape == '1 0' ]] || fail "unsafe_network_$service"
  if [[ $service == fe-rollback || $service == fe-target ]]; then
    side=${service#fe-}
    rootfs=$(docker inspect "$container" --format '{{.HostConfig.ReadonlyRootfs}} {{.Config.User}}' 2>/dev/null) || fail "rootfs_$service"
    [[ $rootfs == 'true node' ]] || fail "rootfs_$service"
    app_mount=$(docker inspect "$container" --format '{{range .Mounts}}{{if eq .Destination "/app"}}{{.Type}} {{.RW}} {{.Source}}{{end}}{{end}}' 2>/dev/null) || fail "app_mount_$service"
    [[ $app_mount == "bind false $(realpath -- "$QC_GENERATED/fe-ro/$side/app")" ]] || fail "app_mount_$service"
    mount=$(docker inspect "$container" --format '{{range .Mounts}}{{if eq .Destination "/app/frontend/.next/static"}}{{.Type}} {{.RW}} {{.Source}}{{end}}{{end}}' 2>/dev/null) || fail "static_mount_$service"
    [[ $mount == "bind false $(realpath -- "$QC_GENERATED/static")" ]] || fail "static_mount_$service"
    note "$service app_mount=ro static_mount=shared_ro"
  fi
  case $service in fe|fe-rollback) expected=$FE_SHA;; fe-target) expected=$FE_TARGET_SHA;; gateway) expected=$GATEWAY_SHA;; worker) expected=$WORKER_SHA;; *) continue;; esac
  label=$(docker inspect "$container" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' 2>/dev/null) || fail "inspect_$service"
  digest=$(docker inspect "$container" --format '{{.Image}}' 2>/dev/null) || fail "inspect_$service"
  [[ $label == "$expected" && $digest =~ ^sha256:[a-f0-9]{64}$ ]] || fail "runtime_ref_$service"
  case $service in
    fe-rollback) extracted_build=$rollback_build ;;
    fe-target) extracted_build=$target_build ;;
    *) note "$service image=$digest"; continue ;;
  esac
  [[ $digest == "$fe_base_id" ]] || fail "runtime_base_image_$service"
  step "runtime_app_read_$service" probe_app "$container" "$side" "$extracted_build"
  note "$service image=$digest build_id=$extracted_build"
done
note 'internal=true; published_ports=0; PG barrier is separate #146 evidence'
}

