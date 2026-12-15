# Used after creating stores and after migrate/role, before seed. Never act as a standalone entry.
dot2_mount_name() {
  local cid=$1 dest=$2 mount name source inspected consumer
  [[ ${dot2_existing_volumes+x} == x ]] || return 1
  mount=$(timeout 10s docker inspect --format '{{range .Mounts}}{{println .Type .Destination .RW .Name .Source}}{{end}}' "$cid" 2>/dev/null) || return 1
  [[ $mount =~ ^volume\ ${dest}\ true\ ([a-f0-9]{64})\ (/[a-zA-Z0-9._/-]+)$ ]] || return 1
  name=${BASH_REMATCH[1]} source=${BASH_REMATCH[2]}
  [[ $'\n'$dot2_existing_volumes$'\n' != *$'\n'"$name"$'\n'* ]] || return 1
  inspected=$(timeout 10s docker volume inspect --format '{{.Name}} {{.Driver}} {{.Scope}} {{len .Options}} {{.Mountpoint}}' "$name" 2>/dev/null) || return 1
  [[ $inspected == "$name local local 0 $source" ]] || return 1
  consumer=$(timeout 10s docker ps -aq --no-trunc --filter "volume=$name" 2>/dev/null) || return 1
  [[ $consumer == "$cid" ]] || return 1
  printf '%s\n' "$name"
}

dot2_seed() {
  local pg redis identity fresh receipt
  [[ ${QC_DOT2:-} == 1 && ${COMPOSE_PROJECT_NAME:-} == "qc-ghep-r2-${GITHUB_RUN_ID}-1" &&
     ${GITHUB_REF:-} == refs/tags/qc-dot2-11.5-r1 && ${QC_DOT2_PO_APPROVAL:-} == isolated-dot2-actions &&
     ${QC_RUN_ID:-} =~ ^[0-9a-f]{12}$ && ${QC_DOT2_CELL:-} =~ ^(ATT|SET|DUE)$ &&
     ${QC_NO_PDF_WIDTH:-} =~ ^(1440|375)$ && ${QC_DOT2_ROW:-} =~ ^[1-8]$ ]] || fail dot2_seed_scope
  pg=$(lan_id postgres) || fail dot2_pg_id
  redis=$(lan_id redis) || fail dot2_redis_id
  [[ $pg != "$redis" && $pg == "$dot2_fresh_pg" && $redis == "$dot2_fresh_redis" ]] || fail dot2_store_identity
  lan_phase stores
  for store in postgres redis; do
    local cid=$pg dest=/var/lib/postgresql volume=$dot2_pg_volume
    if [[ $store == redis ]]; then cid=$redis; dest=/data; volume=$dot2_redis_volume; fi
    identity=$(docker inspect --format '{{.Id}} {{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}} {{.State.Running}} {{.RestartCount}}' "$cid" 2>/dev/null) || fail dot2_store_identity
    [[ $identity == "$cid $COMPOSE_PROJECT_NAME $store true 0" ]] || fail dot2_store_identity
    [[ $(dot2_mount_name "$cid" "$dest") == "$volume" ]] || fail dot2_store_mount
  done
  fresh=$(timeout 10s docker exec "$redis" redis-cli -h 127.0.0.1 -n 0 --raw DBSIZE 2>/dev/null) || fail dot2_redis_fresh
  [[ $fresh == 0 ]] || fail dot2_redis_fresh
  # Only synthetic QC_LOGIN_PW already present in this exact PG. No password/DSN from runner or browser.
  receipt=$(timeout 45s docker exec --user postgres -i -e "QC_RUN_ID=$QC_RUN_ID" -e "QC_DOT2_CELL=$QC_DOT2_CELL" "$pg" \
    psql -XAtq -w -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d qc < "$QC_FIXTURE/dot2/seed.sql" 2>/dev/null) || fail dot2_seed_sql
  [[ $receipt == "DOT2_SEEDED_${QC_DOT2_CELL}" ]] || fail dot2_seed_receipt
  [[ $(lan_id postgres) == "$pg" && $(lan_id redis) == "$redis" ]] || fail dot2_store_changed
  lan_phase stores
  note "$receipt"
}
