#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || exit 64
case ${1:-} in
  pdf)
    [[ ${QC_PDF_RUNNER_APPROVED:-} == isolated-pdf-runner ]] || exit 64 ;;
  no-pdf)
    [[ ${QC_NO_PDF_APPROVED:-} == isolated-no-pdf-runner && ${GITHUB_ACTIONS:-} == true &&
      ${GITHUB_EVENT_NAME:-} == push && ${GITHUB_REF:-} == refs/tags/qc-flows-no-pdf-11.5-r1 &&
      ${RUNNER_ENVIRONMENT:-} == github-hosted && ${ImageOS:-} == ubuntu24 &&
      ${GITHUB_REPOSITORY:-} == kagamikuro1024/EduPilot-v2 && -z ${GH_TOKEN:-} ]] || exit 64 ;;
  *) exit 64 ;;
esac
export QC_LUONG_PROFILE=$1
shift
[[ ${QC_RUN_ID:-} =~ ^[a-z0-9]{8,16}$ && ${QC_PG_DB:-} == "qc_luong_${QC_RUN_ID}" ]] || exit 64
[[ ${QC_EVIDENCE:?} == /* && -d $QC_EVIDENCE && ! -L $QC_EVIDENCE && ${QC_IMAGE_LOCK:?} == /* && -f $QC_IMAGE_LOCK && ! -L $QC_IMAGE_LOCK ]] || exit 64
[[ ! ${DOCKER_HOST:-} && ! ${DOCKER_CONTEXT:-} && ! ${COMPOSE_FILE:-} && ! ${COMPOSE_PROJECT_NAME:-} && ! ${COMPOSE_PROFILES:-} && ! ${COMPOSE_ENV_FILES:-} ]] || exit 64
for k in QC_DB_PASS QC_APP_PASS QC_READ_PASS QC_PW QC_JWT_KEY QC_BLOB_ID QC_BLOB_KEY; do [[ ${!k:-} =~ ^[a-f0-9]{48}$ ]] || exit 64; done
for k in QC_APP_KEY QC_ATT_KEY; do [[ ${!k:-} =~ ^[a-zA-Z0-9+/]{43}=$ ]] || exit 64; done
# Không đọc env, DSN, Docker context hoặc credential bên ngoài biến đã chỉ định.
[[ $(docker context show 2>/dev/null) == default ]] || exit 65
[[ $(docker context inspect default --format '{{.Endpoints.docker.Host}}' 2>/dev/null) == unix:///var/run/docker.sock ]] || exit 65
export DOCKER_DEFAULT_PLATFORM=linux/amd64
export QC_FIXTURE_DIR
QC_FIXTURE_DIR=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if [[ $QC_LUONG_PROFILE == pdf ]]; then export QC_BROWSER_FIXTURE_DIR="$QC_FIXTURE_DIR"; fi
project="qc-luong-$QC_RUN_ID"
network="${project}_default"
files=(-f "$QC_FIXTURE_DIR/compose.luong.yml")
if [[ $QC_LUONG_PROFILE == pdf ]]; then files+=(-f "$QC_FIXTURE_DIR/compose.pdf.yml"); fi
compose() { docker compose --env-file /dev/null -p "$project" "${files[@]}" "$@"; }
guard() { node "$QC_FIXTURE_DIR/guard-pdf.mjs" "$1" "$QC_IMAGE_LOCK" "${QC_IMAGE_LOCK_SHA256:?}" "${2:-}"; }
evidence="$QC_EVIDENCE/$QC_LUONG_PROFILE-runner.txt"
log() { printf '%s\n' "$*" >> "$evidence"; }
step() {
  local name=$1; shift
  if "$@" >/dev/null 2>&1; then log "ok $name"; else log "failed $name"; return 65; fi
}
read_lock() { node -e 'const m=require("node:fs").readFileSync(process.argv[1],"utf8"); const v=JSON.parse(m); console.log(process.argv[2]==="goose" ? v.goose : v.images[process.argv[2]].ref);' "$QC_IMAGE_LOCK" "$1"; }
expiry=${QC_F1_EXPIRY:-0}
[[ $expiry == 0 || ($QC_LUONG_PROFILE == no-pdf && $expiry == 1) ]] || exit 65
if [[ $QC_LUONG_PROFILE == no-pdf ]]; then
  : "${QC_FE_ACCEPT_PINS:?}" "${QC_FE_ACCEPT_PINS_SHA256:?}" "${QC_NO_PDF_SCRATCH:?}" "${RUNNER_TEMP:?}"
  export QC_BROWSER_USER=pwuser
  [[ $QC_NO_PDF_SCRATCH == "${RUNNER_TEMP%/}/qc-no-pdf-"* &&
    $(realpath -e "$QC_NO_PDF_SCRATCH") == "$QC_NO_PDF_SCRATCH" &&
    ${QC_FE_APP_DIR:-} == "$QC_NO_PDF_SCRATCH/working/app" &&
    ${QC_FE_TREE:-} == "$QC_NO_PDF_SCRATCH/bundle/target/tree.json" &&
    ${QC_BROWSER_FIXTURE_DIR:-} == "$QC_NO_PDF_SCRATCH/browser-fixture" ]] || exit 65
fi
if [[ ${1:-} != teardown ]]; then
  guard manifest >> "$evidence"
  [[ ${QC_FE_APP_DIR:?} == /* && -d $QC_FE_APP_DIR && ${QC_FE_TREE:?} == /* && -f $QC_FE_TREE && ! -L $QC_FE_TREE ]] || exit 64
  guard fe-app >> "$evidence"
fi
services=(postgres redis mailpit minio gateway worker fe caddy browser)
if [[ $QC_LUONG_PROFILE == pdf ]]; then services+=(docling fake-pdf); fi
for s in "${services[@]}"; do
  case $s in fake-pdf) key=QC_NODE_IMAGE ;; *) key="QC_${s^^}_IMAGE" ;; esac
  ref=$(read_lock "$s")
  export "$key=$ref"
  if [[ ${1:-} != teardown ]]; then docker image inspect "$ref" 2>/dev/null | guard image "$s" >> "$evidence"; fi
done
if [[ ${1:-} == teardown ]]; then
  [[ $QC_LUONG_PROFILE == no-pdf ]] || exit 64
  step teardown compose down --timeout 10 --volumes
  label="label=com.docker.compose.project=$project"
  containers=$(docker ps -aq --filter "$label" 2>/dev/null)
  networks=$(docker network ls -q --filter "$label" 2>/dev/null)
  volumes=$(docker volume ls -q --filter "$label" 2>/dev/null)
  [[ -z $containers && -z $networks && -z $volumes ]] || exit 65
  exit 0
fi
compose config --format json 2>/dev/null | guard config >> "$evidence"

runtime() {
  local stage=$1 ids
  ids=$(docker ps -aq --no-trunc --filter "label=com.docker.compose.project=$project" 2>/dev/null)
  [[ -n $ids ]] || return 65
  mapfile -t containers <<< "$ids"
  for cid in "${containers[@]}"; do [[ $cid =~ ^[a-f0-9]{64}$ ]] || return 65; done
  # Chỉ truyền JSON inspect vào guard; tuyệt đối không lưu/in thô (Config.Env có mật khẩu lượt).
  docker inspect "$network" "${containers[@]}" 2>/dev/null | guard runtime "$stage" >> "$evidence"
}
psql_owner() { compose exec -T postgres psql -XAtqw -v ON_ERROR_STOP=1 -U postgres -d "$QC_PG_DB" "$@"; }
guard_db() {
  local phase=$1 db
  if [[ $phase == fresh ]]; then
    db=$(psql_owner 2>/dev/null <<'SQL'
SELECT current_database() || '|' || current_user || '|' ||
  (to_regclass('public.goose_db_version') IS NULL AND to_regclass('public.users') IS NULL
   AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('edupilot_app','qc_read')))::text;
SQL
)
    [[ $db == "$QC_PG_DB|postgres|true" ]] || return 65
  else
    db=$(psql_owner 2>/dev/null <<'SQL'
SELECT current_database() || '|' || current_user || '|' ||
  coalesce((SELECT max(version_id) FROM goose_db_version WHERE is_applied),0) || '|' ||
  (EXISTS (SELECT 1 FROM pg_roles WHERE rolname='edupilot_app' AND rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
    AND has_schema_privilege('edupilot_app','public','USAGE')
    AND NOT has_schema_privilege('edupilot_app','public','CREATE')
    AND NOT has_database_privilege('edupilot_app',current_database(),'CREATE')
    AND NOT has_table_privilege('edupilot_app','public.goose_db_version','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
    AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner='edupilot_app'::regrole))::text || '|' ||
  (SELECT count(*) FROM users) || '|' ||
  (SELECT count(*) FROM pg_roles WHERE rolname='qc_read' AND rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication));
SQL
)
    local head; head=$(read_lock goose)
    case $phase in migrated) [[ $db == "$QC_PG_DB|postgres|$head|true|0|0" ]];;
      seeded) [[ $db == "$QC_PG_DB|postgres|$head|true|$((12+4*expiry))|1" ]];;
      *) return 64;; esac
  fi
}
up() { compose up --detach --no-build --pull never --wait --wait-timeout 120 "$@"; }
seed_args=()
if [[ $QC_LUONG_PROFILE == no-pdf ]]; then seed_args=(-v no_pdf=1); fi
case ${1:-} in
  images) log 'images_and_config_ok' ;;
  bootstrap)
    # Chỉ đánh dấu quyền cleanup sau khi loại mọi tài nguyên của project cũ.
    label="label=com.docker.compose.project=$project"
    old_containers=$(docker ps -aq --filter "$label")
    old_networks=$(docker network ls -q --filter "$label")
    old_volumes=$(docker volume ls -q --filter "$label")
    named_network=$(docker network ls --format '{{.Name}}' --filter "name=^${network}$")
    [[ -z $old_containers && -z $old_networks && -z $old_volumes && -z $named_network ]] || exit 65
    if [[ $QC_LUONG_PROFILE == no-pdf ]]; then (set -o noclobber; : > "$QC_NO_PDF_SCRATCH/.bound"); fi
    step start_stores up postgres redis mailpit minio
    runtime stores
    guard_db fresh
    export DATABASE_URL="postgres://postgres:${QC_DB_PASS}@postgres:5432/${QC_PG_DB}?sslmode=disable"
    export APP_DB_PASSWORD="$QC_APP_PASS"
    step migrate compose run --rm --no-deps --pull never -e APP_ENV=dev -e DATABASE_URL -e APP_DB_PASSWORD gateway migrate up
    unset DATABASE_URL APP_DB_PASSWORD
    runtime stores
    guard_db migrated
    step seed psql_owner "${seed_args[@]}" < "$QC_FIXTURE_DIR/seed.sql"
    if [[ $expiry == 1 ]]; then
      step seed_f1_expiry compose exec -T -e QC_F1_EXPIRY=1 postgres psql -XAtqw -v ON_ERROR_STOP=1 -U postgres -d "$QC_PG_DB" < "$QC_FIXTURE_DIR/no-pdf-f1-expiry.sql"
    fi
    guard_db seeded
    log 'bootstrap_ok_stores_only'
    ;;
  extract) [[ $QC_LUONG_PROFILE == pdf ]] || exit 64; runtime stores; guard_db seeded; step start_pdf_extract up docling fake-pdf; runtime extract ;;
  convert) [[ $QC_LUONG_PROFILE == pdf ]] || exit 64; bash "$QC_FIXTURE_DIR/pdf-preflight.sh" convert ;;
  app)
    if [[ $QC_LUONG_PROFILE == pdf ]]; then runtime extract; else runtime stores; fi
    guard_db seeded
    # Gateway APP_ENV=test tạo bucket qua Blob.EnsureBucket; worker chỉ nối sau readyz gateway.
    step start_ui up gateway fe caddy
    step start_worker up worker
    runtime app
    ;;
  browser)
    [[ $QC_LUONG_PROFILE == no-pdf || ${QC_PDF_BROWSER_APPROVED:-} == isolated-pdf-browser ]] || exit 64
    runtime app
    step start_browser_hold up browser
    runtime browser
    if [[ $QC_LUONG_PROFILE == no-pdf ]]; then
      step browser_tools compose exec -T browser sh -ec '
        test "$(id -un)" = pwuser && test "$(id -u)" != 0
        test -x fixture-luong
        for file in fixture-luong/*; do test -f "$file" && test -r "$file"; done
        test "$(pnpm --version)" = 12.8.1
        test -w /tmp
        node -e '"'"'
          const {chromium}=require("@playwright/test");
          if(require("@playwright/test/package.json").version!=="1.63.0") process.exit(1);
          (async()=>{const browser=await chromium.launch(); try{const page=await browser.newPage(); await page.goto("about:blank");} finally{await browser.close();}})().catch(()=>process.exit(1));
        '"'"'
      '
    fi
    ;;
  test)
    [[ $QC_LUONG_PROFILE == no-pdf || ${QC_PDF_BROWSER_APPROVED:-} == isolated-pdf-browser ]] || exit 64
    runtime browser
    # Reporter đã lọc, không lưu stderr/trace/raw JSON.
    [[ ${2:-} == 1440 || ${2:-} == 375 ]] || exit 64
    config=playwright.config.ts
    [[ $QC_LUONG_PROFILE == pdf ]] || config=no-pdf.config.ts
    args=(-c "fixture-luong/$config" --project="$2")
    exec_env=()
    if [[ $QC_LUONG_PROFILE == no-pdf ]]; then
      lane=main
      exec_env=(-e "QC_NO_PDF_WIDTH=$2")
      expiry_tests='F1\.(verify\.expired-resend|invite\.expired|reset\.expired) '
      if [[ $expiry == 1 ]]; then
        args+=(no-pdf-f1.spec.ts --grep "$expiry_tests")
        exec_env+=(-e QC_F1_EXPIRY=1)
        lane=expiry
      else
        args+=(--grep-invert "$expiry_tests")
      fi
    fi
    test_status=0
    if [[ $QC_LUONG_PROFILE == no-pdf ]]; then
      barrier_plan=$(compose exec -T "${exec_env[@]}" browser pnpm exec playwright test "${args[@]}" --list --reporter=json 2>/dev/null |
        node "$QC_FIXTURE_DIR/archive-evidence.mjs" plan "$lane" "$2") || test_status=$?
    fi
    if ((test_status==0)); then
      if [[ $QC_LUONG_PROFILE == no-pdf && $lane == main ]]; then
        /usr/bin/python3 -IB "$QC_FIXTURE_DIR/no-pdf-db-controller.py" "$2" "$barrier_plan" "${args[@]}" --workers=1 --retries=0 >> "$QC_EVIDENCE/no-pdf-flows.jsonl" 2>/dev/null || test_status=$?
      else
        compose exec -T "${exec_env[@]}" browser pnpm exec playwright test "${args[@]}" --workers=1 --retries=0 >> "$QC_EVIDENCE/$QC_LUONG_PROFILE-flows.jsonl" 2>/dev/null || test_status=$?
      fi
    fi
    attest_status=0
    runtime browser || attest_status=$?
    if ((attest_status)); then log failed_runtime_after_test; fi
    if ((test_status)); then exit "$test_status"; fi
    exit "$attest_status"
    ;;
  attest) runtime "${2:?}" ;;
  *) exit 64 ;;
esac
