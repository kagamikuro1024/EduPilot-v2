# Used after creating stores and after migrate/role, before seed. Never act as a standalone entry.
asg1_mount_name() {
  local cid=$1 dest=$2 mount name source inspected consumer
  [[ ${asg1_existing_volumes+x} == x ]] || return 1
  mount=$(timeout 10s docker inspect --format '{{range .Mounts}}{{println .Type .Destination .RW .Name .Source}}{{end}}' "$cid" 2>/dev/null) || return 1
  [[ $mount =~ ^volume\ ${dest}\ true\ ([a-f0-9]{64})\ (/[a-zA-Z0-9._/-]+)$ ]] || return 1
  name=${BASH_REMATCH[1]} source=${BASH_REMATCH[2]}
  [[ $'\n'$asg1_existing_volumes$'\n' != *$'\n'"$name"$'\n'* ]] || return 1
  inspected=$(timeout 10s docker volume inspect --format '{{.Name}} {{.Driver}} {{.Scope}} {{len .Options}} {{.Mountpoint}}' "$name" 2>/dev/null) || return 1
  [[ $inspected == "$name local local 0 $source" ]] || return 1
  consumer=$(timeout 10s docker ps -aq --no-trunc --filter "volume=$name" 2>/dev/null) || return 1
  [[ $consumer == "$cid" ]] || return 1
  printf '%s\n' "$name"
}

asg1_seed() {
  local pg redis identity fresh receipt
  [[ ${QC_ASG1:-} == 1 && ${COMPOSE_PROJECT_NAME:-} == "qc-ghep-r2-${GITHUB_RUN_ID}-1" &&
     ${GITHUB_REF:-} == refs/tags/qc-asg1-11.5-r1 && ${QC_ASG1_PO_APPROVAL:-} == isolated-asg1-actions &&
     ${QC_RUN_ID:-} =~ ^[0-9a-f]{12}$ && ${QC_ASG1_CELL:-} == DUE &&
     ${QC_NO_PDF_WIDTH:-} =~ ^(1440|375)$ && ${QC_ASG_NONCE:-} =~ ^[0-9a-f]{32}$ ]] || fail asg1_seed_scope
  pg=$(lan_id postgres) || fail asg1_pg_id
  redis=$(lan_id redis) || fail asg1_redis_id
  [[ $pg != "$redis" && $pg == "$asg1_fresh_pg" && $redis == "$asg1_fresh_redis" ]] || fail asg1_store_identity
  lan_phase stores
  for store in postgres redis; do
    local cid=$pg dest=/var/lib/postgresql volume=$asg1_pg_volume
    if [[ $store == redis ]]; then cid=$redis; dest=/data; volume=$asg1_redis_volume; fi
    identity=$(docker inspect --format '{{.Id}} {{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}} {{.State.Running}} {{.RestartCount}}' "$cid" 2>/dev/null) || fail asg1_store_identity
    [[ $identity == "$cid $COMPOSE_PROJECT_NAME $store true 0" ]] || fail asg1_store_identity
    [[ $(asg1_mount_name "$cid" "$dest") == "$volume" ]] || fail asg1_store_mount
  done
  fresh=$(timeout 10s docker exec "$redis" redis-cli -h 127.0.0.1 -n 0 --raw DBSIZE 2>/dev/null) || fail asg1_redis_fresh
  [[ $fresh == 0 ]] || fail asg1_redis_fresh
  # Only synthetic QC_LOGIN_PW already present in this exact PG. No password/DSN from runner or browser.
  receipt=$(timeout 45s docker exec --user postgres -i -e "QC_RUN_ID=$QC_RUN_ID" -e "QC_DOT2_CELL=$QC_ASG1_CELL" "$pg" \
    psql -XAtq -w -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d qc < "$QC_FIXTURE/asg1/seed.sql" 2>/dev/null) || fail asg1_seed_sql
  [[ $receipt == "DOT2_SEEDED_${QC_ASG1_CELL}" ]] || fail asg1_seed_receipt
  [[ $(lan_id postgres) == "$pg" && $(lan_id redis) == "$redis" ]] || fail asg1_store_changed
  lan_phase stores
  note "$receipt"
}
