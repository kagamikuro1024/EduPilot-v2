#!/usr/bin/env bash
set +x
set -Eeuo pipefail
if [[ ${GITHUB_ACTIONS:-} != true || ${GITHUB_REF:-} != refs/tags/qc-fixture-ghep-11.5-r1b ]]; then
  exit 1
fi
export QC_ROOT
QC_ROOT=$(cd -P -- "${GITHUB_WORKSPACE:?}" && pwd)
export QC_FIXTURE="$QC_ROOT/overlay/tests/fixture-ghep"
export COMPOSE_PROJECT_NAME="qc-ghep-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
out="${RUNNER_TEMP:?}/fixture-ghep-evidence"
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

export QC_GENERATED
QC_GENERATED=$(mktemp -d "$RUNNER_TEMP/fixture-ghep.XXXXXX")
unset COMPOSE_FILE COMPOSE_PROFILES DOCKER_HOST DOCKER_CONTEXT
export DOCKER_DEFAULT_PLATFORM=linux/amd64
compose() { docker compose --env-file "$QC_GENERATED/env" -f "$QC_FIXTURE/compose.yml" "$@"; }
started=false
vector_file=
cleanup() {
  local status=$?
  trap - EXIT
  if $started; then
    if ! compose down --volumes --remove-orphans >/dev/null 2>&1; then note 'FAIL compose_cleanup'; status=1; fi
  fi
  if [[ -n $vector_file ]]; then rm -f -- "$vector_file"; fi
  if ! rm -rf -- "$QC_GENERATED"; then note 'FAIL scratch_cleanup'; status=1; fi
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
step compose_config compose config --quiet
disk pull_before 10
step pull compose pull --ignore-buildable
disk pull_after 4
for target in fe gateway worker browser; do
  disk "${target}_before" 10
  step "build_$target" compose build --pull "$target"
  disk "${target}_after" 4
done

q1='Cây nhị phân tìm kiếm hoạt động như thế nào?'
q2='Cho ví dụ đi?'
check_ref gateway "$GATEWAY_SHA"
gateway_dir="$QC_ROOT/gateway/backend-go"
[[ -f $gateway_dir/go.mod && ! -L $gateway_dir && ! -L $gateway_dir/go.mod ]] || fail seed_module
[[ ! -e $gateway_dir/qcfixture_vector.go && ! -L $gateway_dir/qcfixture_vector.go ]] || fail seed_vector_path
vector_file="$gateway_dir/qcfixture_vector.go"
step seed_copy install -m 600 "$QC_FIXTURE/seed.sql" "$QC_GENERATED/seed.sql"
step vector_copy cp -- "$QC_FIXTURE/vector.go" "$vector_file"
if ! (cd -- "$gateway_dir" && GOWORK=off go run ./qcfixture_vector.go "$q1" "$q2") >> "$QC_GENERATED/seed.sql" 2>/dev/null; then
  fail seed_vector
fi
rm -f -- "$vector_file"
vector_file=
[[ $(tail -n 1 "$QC_GENERATED/seed.sql") == 'COMMIT;' ]] || fail seed_transaction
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

started=true
step start_store compose up --detach --no-build --pull never --wait --wait-timeout 90 postgres redis mailpit minio
internal=$(docker network inspect "${COMPOSE_PROJECT_NAME}_default" --format '{{.Internal}}' 2>/dev/null) || fail network_inspect
[[ $internal == true ]] || fail network_not_internal
# Chỉ migrate dùng vai chủ. APP_ENV=dev riêng cho lệnh này, tránh bootstrap GRANT CREATE của test.
pg_password=$(sed -n 's/^QC_DB_PASS=//p' "$QC_GENERATED/env")
app_password=$(sed -n 's/^QC_APP_PASS=//p' "$QC_GENERATED/env")
DATABASE_URL="postgres://postgres:${pg_password}@postgres:5432/qc?sslmode=disable" \
  APP_DB_PASSWORD="$app_password" step migrate compose run --rm --no-deps --pull never \
    -e APP_ENV=dev -e DATABASE_URL -e APP_DB_PASSWORD gateway migrate up
unset pg_password app_password
step app_role compose exec -T postgres psql -Xq -w -v ON_ERROR_STOP=1 -U postgres -d qc <<'SQL'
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
step seed_psql compose exec -T postgres psql -Xq -w -v ON_ERROR_STOP=1 -U postgres -d qc < "$QC_GENERATED/seed.sql"
# Gateway tạo bucket trước; worker cũ cần blob mới gắn consumer ep:ingest.
step start_web compose up --detach --no-build --pull never --wait --wait-timeout 90 gateway fe caddy
step start_worker compose up --detach --no-build --pull never --wait --wait-timeout 90 worker
for service in postgres redis minio mailpit gateway worker fe caddy; do
  container=$(compose ps -q "$service" 2>/dev/null) || fail "inspect_$service"
  shape=$(docker inspect "$container" --format '{{len .NetworkSettings.Networks}} {{len .HostConfig.PortBindings}}' 2>/dev/null) || fail "inspect_$service"
  [[ $shape == '1 0' ]] || fail "unsafe_network_$service"
  case $service in fe) expected=$FE_SHA;; gateway) expected=$GATEWAY_SHA;; worker) expected=$WORKER_SHA;; *) continue;; esac
  label=$(docker inspect "$container" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' 2>/dev/null) || fail "inspect_$service"
  digest=$(docker inspect "$container" --format '{{.Image}}' 2>/dev/null) || fail "inspect_$service"
  [[ $label == "$expected" && $digest =~ ^sha256:[a-f0-9]{64}$ ]] || fail "runtime_ref_$service"
  note "$service image=$digest"
done
note 'internal=true; published_ports=0; PG barrier is separate #146 evidence'

browser_rc=0
compose run --rm --no-deps --pull never browser > "$QC_GENERATED/browser.json" 2>/dev/null || browser_rc=$?
filter_rc=0
node "$QC_FIXTURE/report.mjs" "$QC_GENERATED/browser.json" > "$out/browser.txt" 2>/dev/null || filter_rc=$?
rm -f -- "$QC_GENERATED/browser.json"
cat "$out/browser.txt" # Chỉ output của allowlist, không cat/tee report Playwright gốc.
note "browser_exit=$browser_rc filter_exit=$filter_rc"

# SIGTERM theo shutdown path của app: flush audit đệm khi DB còn sống, không đếm lúc writer còn chạy.
step drain_audit compose stop --timeout 30 gateway worker
for service in gateway worker; do
  container=$(compose ps --all --quiet "$service" 2>/dev/null) || fail "drain_$service"
  state=$(docker inspect "$container" --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' 2>/dev/null) || fail "drain_$service"
  [[ $state == 'exited 0 false' ]] || fail "drain_$service"
done

# Chỉ lấy số đếm. Kiểm DECIDE toàn DB, kể cả NULL course_id; CHAT phải có hai lượt thành công mỗi lớp A.
if ! counts=$(compose exec -T postgres psql -XAtq -w -v ON_ERROR_STOP=1 -U postgres -d qc 2>/dev/null <<'SQL'
WITH tested_chat AS (
  SELECT a.course_id
  FROM llm_audit a JOIN courses c ON c.id=a.course_id
  WHERE a.task='CHAT' AND a.lane='INTERACTIVE' AND a.status='ok'
    AND c.class_code IN ('QC0A','QC1A','QC2A')
  GROUP BY a.course_id HAVING count(*) >= 2
), tested_threads AS (
  SELECT t.ai_state, t.ai_skip_reason FROM forum_threads t JOIN courses c ON c.id=t.course_id
  WHERE c.class_code IN ('QC0B','QC1B','QC2B')
)
SELECT (SELECT count(*) FROM llm_audit WHERE upper(task) IN ('DECIDE','DECISION')),
       (SELECT count(*) FROM tested_chat),
       (SELECT count(*) FROM tested_threads WHERE ai_state='SKIPPED' AND ai_skip_reason='NO_CONTEXT'),
       (SELECT count(*) FROM tested_threads),
       (SELECT count(*) FROM decision_gates WHERE gate='CHAT_ROUTING' AND enabled) +
       (SELECT count(*) FROM course_decision_gates WHERE gate='CHAT_ROUTING' AND enabled);
SQL
); then fail audit_sql; fi
[[ $counts =~ ^[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+\|[0-9]+$ ]] || fail audit_shape
read -r decisions chat_courses no_context threads enabled <<< "${counts//|/ }"
printf 'route_decisions=%s\nchat_courses_two_ok=%s\nthreads_skipped_no_context=%s\nthreads_total=%s\nrouting_enabled=%s\n' \
  "$decisions" "$chat_courses" "$no_context" "$threads" "$enabled" > "$out/audit.txt"
[[ $decisions == 0 && $enabled == 0 ]] || fail audit_routing
((browser_rc == 0 && filter_rc == 0)) || fail browser
[[ $chat_courses == 3 ]] || fail audit_chat_incomplete
[[ $no_context == 3 && $threads == 3 ]] || fail audit_threads_reason
