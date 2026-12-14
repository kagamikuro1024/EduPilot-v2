# Sourced by the tag-guarded public pair/rollback runners only.
lan_id() {
  local id
  id=$(compose ps --all --quiet "$1" 2>/dev/null) || return 1
  [[ $id =~ ^[0-9a-f]{64}$ ]] || return 1
  printf '%s\n' "$id"
}

lan_assert() {
  local stage=${1//-/_} output rc=0
  shift
  output=$(python3 -B "$QC_FIXTURE/lan/inspect.py" "$@" 2>/dev/null) || rc=$?
  if ((rc == 0)) && [[ $output == OK:lan_stack ]]; then
    note "OK lan_$stage"
  elif ((rc != 0)) && [[ $output =~ ^FAIL:[a-z_0-9]+$ ]]; then
    fail "lan_${stage}_${output#FAIL:}"
  else
    fail "lan_${stage}_sentinel"
  fi
}

lan_config() {
  local error
  if error=$(compose --profile lan-helpers config --quiet 2>&1 >/dev/null); then
    note 'OK compose_config'
    return
  fi
  case "$error" in
    *"items at "*" are equal"*|*"are not unique"*|*"unique items"*) fail compose_config_duplicate ;;
    *"required variable"*|*"required variable is missing"*) fail compose_config_env ;;
    *"undefined service"*|*"invalid compose project"*) fail compose_config_graph ;;
    *"validating "*|*"yaml:"*) fail compose_config_schema ;;
    *) fail compose_config_unclassified ;;
  esac
}

lan_prepare() {
  compose --profile lan-helpers config --format json 2>/dev/null | lan_assert freeze freeze
}

lan_create_owners() {
  local role id
  step "create_$1" compose create --no-recreate --no-build --pull never "$@"
  for role; do
    id=$(lan_id "$role") || fail "lan_id_$role"
    lan_assert "pre_$role" owner "$role" "$id"
  done
}

lan_start_stores() {
  local role i output cid rc=0
  local -a ids=() roles=("$@")
  for role; do
    cid=$(lan_id "$role") || fail "lan_id_$role"
    ids+=("$cid")
  done
  compose up --detach --no-recreate --no-deps --no-build --pull never --wait --wait-timeout 90 "$@" >/dev/null 2>&1 || rc=$?
  if ((rc == 0)); then
    note 'OK start_store'
    return
  fi
  local fields='state=(created|running|paused|restarting|exited|dead|removing) running=[01] health=(none|starting|healthy|unhealthy) streak=(na|[0-9]{1,5}) exit=[0-9]{1,3} oom=[01] health_exit=(na|-1|[0-9]{1,3}) hint=(none|missing|permission|refused|other) cap_config=(ok|mismatch) cap_pid=(na|unavailable|zero|within_bound|mismatch)'
  for i in "${!roles[@]}"; do
    role=${roles[i]}
    if output=$(python3 -B "$QC_FIXTURE/lan/inspect.py" store_status "$role" "${ids[i]}" 2>/dev/null) && [[ $output =~ ^STORE\ $role\ $fields$ ]]; then
      note "$output"
    else
      note "STORE $role inspect_unavailable"
    fi
  done
  fail "start_store exit=$rc"
}

lan_phase() {
  local phase=$1 role id
  local roles=(postgres redis mailpit minio peer) args=()
  if [[ $phase != stores ]]; then roles+=(fe-rollback fe-target caddy); fi
  if [[ $phase == full-* ]]; then roles+=(gateway worker); fi
  for role in "${roles[@]}"; do
    id=$(lan_id "$role") || fail "lan_id_$role"
    args+=("$role=$id")
  done
  lan_assert "$phase" phase "$phase" "${args[@]}"
}

lan_create_shared() {
  local role=$1 owner=$2 cid parent
  step "create_$role" compose create --no-recreate --no-build --pull never "$role"
  cid=$(lan_id "$role") || fail "lan_id_$role"
  parent=$(lan_id "$owner") || fail "lan_id_$owner"
  lan_assert "pre_$role" shared "$role" "$cid" "$parent"
  lan_container=$cid lan_owner=$parent
}

lan_get_exit() {
  local role=$1 cid=$2 parent=$3 status rc=0
  status=$(python3 -B "$QC_FIXTURE/lan/inspect.py" exited "$role" "$cid" "$parent" 2>/dev/null) || rc=$?
  if ((rc != 0)) && [[ $status =~ ^FAIL:[a-z_0-9]+$ ]]; then
    fail "lan_exit_${role//-/_}_${status#FAIL:}"
  fi
  ((rc == 0)) && [[ $status =~ ^EXIT:([0-9]{1,3})$ ]] || fail "lan_exit_sentinel_${role//-/_}"
  lan_exit=${BASH_REMATCH[1]}
}

lan_run_helper() {
  local role=$1 owner=$2 deadline=$3 cid parent
  lan_create_shared "$role" "$owner"
  cid=$lan_container parent=$lan_owner
  step "start_$role" docker start "$cid"
  if ! timeout "$deadline" docker wait "$cid" >/dev/null 2>&1; then
    step "stop_$role" docker stop --time 1 "$cid"
    fail "lan_timeout_$role"
  fi
  lan_get_exit "$role" "$cid" "$parent"
  if [[ $role == route-init ]]; then
    case $lan_exit in
      0) ;;
      10) fail lan_init_cap_eff ;; 11) fail lan_init_cap_prm ;; 12) fail lan_init_cap_bnd ;; 13) fail lan_init_nnp ;;
      14) fail lan_init_default_read ;; 15) fail lan_init_default_present ;; 16) fail lan_init_default_add ;;
      *) fail lan_init_exit ;;
    esac
  else
    [[ $lan_exit == 0 ]] || fail "lan_$role"
  fi
  step "remove_$role" docker rm -v "$cid"
}

lan_select_fe() {
  local side=$1 path="$QC_GENERATED/control/target"
  [[ ! -e $path && ! -L $path ]] || fail control_target_stale
  case $side in
    rollback) ;;
    target)
      (set -o noclobber; : > "$path.tmp") &&
        chmod 0644 "$path.tmp" &&
        mv -- "$path.tmp" "$path" || fail control_target_publish
      ;;
    *) fail control_side ;;
  esac
}

lan_check_control() {
  local side=$1 id result rc=0
  id=$(lan_id caddy) || fail lan_id_caddy
  result=$(docker exec -i "$id" /bin/sh -s -- "$side" \
    < "$QC_FIXTURE/lan/check-control.sh" 2>/dev/null) || rc=$?
  case "$rc:$result" in
    "0:OK:$side") note "OK lan_control_$side" ;;
    10:) fail lan_control_identity ;;
    11:) fail lan_control_directory ;;
    12:) fail lan_control_target_shape ;;
    13:) fail lan_control_target_read ;;
    14:) fail lan_control_rollback_absence ;;
    15:) fail lan_control_pause_stale ;;
    *) fail lan_control_sentinel ;;
  esac
}

lan_filter_marker() {
  node "$QC_FIXTURE/lan/report-network.mjs" "$1" > "$2" || return 1
  awk '
    NR==1 {if ($0!="default_v4=true default_v6=false") bad=1; next}
    {
      i=(NR-2)%5+1
      if ($1!=(NR<7 ? "chromium-390" : "webkit-375") || $2!=phase[i] || $3!=nav[i] || $4!=on[i] || $5!=off[i]) bad=1
    }
    BEGIN {
      split("BASE OFF1 ON1 OFF2 ON2",phase)
      split("navigator=true navigator=false navigator=true navigator=false navigator=true",nav)
      split("online=0 online=0 online=1 online=1 online=2",on)
      split("offline=0 offline=1 offline=1 offline=2 offline=2",off)
    }
    END {exit (bad || NR!=11)}
  ' "$2"
}

lan_marker_startup() {
  # Forward only closed enums, never Docker/Node messages or assert dumps.
  awk '
    BEGIN {
      passes[1]="marker_boot=shell"; passes[2]="marker_http=200"; passes[3]="marker_runtime=OK"
      passes[4]="marker_boot=probe"; passes[5]="marker_import=ok"; passes[6]="marker_launch=chromium_ok"; passes[7]="marker_launch=webkit_ok"
    }
    /^(marker_boot=(shell|probe)|marker_http=200|marker_runtime=OK|marker_import=ok|marker_launch=(chromium|webkit)_ok)$/ {
      print; if ($0 != passes[++i]) bad=1; next
    }
    /^marker_runtime=(proc|caps|nnp|uid|gid|cwd|fixture_read|tmp_(stat|bytes|inodes|write)|resolver(_read)?|expected_sha|signals_(read|value|write)|http_([2-5]xx|status|sha_(missing|multiple|malformed|opposite|other)|body|timeout|tls|connect))$/ ||
    /^marker_import=(missing|failed)$/ || /^marker_launch=(chromium|webkit)_failed$/ { print; bad=1; next }
    /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND/ { missing=1 }
    /EACCES|[Pp]ermission denied/ { permission=1 }
    END {
      if (missing) print "marker_startup=module_error"
      if (permission) print "marker_startup=permission_error"
      if (i != 7) print "marker_startup=incomplete"
      exit (bad || i != 7 || missing || permission)
    }
  ' "$1"
}

lan_marker() {
  local key=$1 cid parent attach_rc=0 stop_rc=0 filter_rc=0 diag_rc=0 state_rc=0
  local raw="$QC_GENERATED/marker.raw" evidence startup state
  evidence="$out/$key-network.txt"
  lan_create_shared browser-marker caddy
  cid=$lan_container parent=$lan_owner
  (ulimit -f 8192; timeout 130s docker start -a "$cid") > "$raw" 2>&1 || attach_rc=$?
  if ((attach_rc != 0)); then docker stop --time 1 "$cid" >/dev/null 2>&1 || stop_rc=$?; fi
  startup=$(lan_marker_startup "$raw" 2>/dev/null) || diag_rc=$?
  if [[ -n $startup ]]; then note "$startup"; fi
  lan_filter_marker "$raw" "$evidence" 2>/dev/null || filter_rc=$?
  rm -f -- "$raw"
  if state=$(docker inspect --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}} {{if .State.Error}}true{{else}}false{{end}} {{len .Config.Entrypoint}} {{eq .Config.WorkingDir "/app/frontend"}} {{if eq (len .Config.Cmd) 3}}{{and (eq (index .Config.Cmd 0) "/bin/sh") (eq (index .Config.Cmd 1) "-ec")}}{{else}}false{{end}}' "$cid" 2>/dev/null) &&
    [[ $state =~ ^(created|running|paused|restarting|exited|dead|removing)\ ([0-9]{1,3})\ (true|false)\ (true|false)\ ([0-9]{1,2})\ (true|false)\ (true|false)$ ]]; then
    note "MARKER $key state=${BASH_REMATCH[1]} exit=${BASH_REMATCH[2]} oom=${BASH_REMATCH[3]} daemon_error=${BASH_REMATCH[4]} entrypoint_args=${BASH_REMATCH[5]} cwd_ok=${BASH_REMATCH[6]} cmd_shell=${BASH_REMATCH[7]}"
    [[ $state =~ ^exited\ 0\ false\ false\ [0-9]{1,2}\ true\ true$ ]] || state_rc=1
  else
    note "MARKER $key state_unavailable"
    state_rc=1
  fi
  note "MARKER $key attach=$attach_rc stop=$stop_rc startup=$diag_rc filter=$filter_rc state_check=$state_rc"
  ((stop_rc == 0)) || fail "lan_marker_stop_$key"
  lan_phase full-after
  lan_get_exit browser-marker "$cid" "$parent"
  ((attach_rc == 0 && lan_exit == 0 && filter_rc == 0 && diag_rc == 0 && state_rc == 0)) || fail "lan_marker_$key"
  step "remove_marker_$key" docker rm -v "$cid"
  note "OK lan_marker_$key"
}

lan_reset() {
  rm -f -- "$QC_GENERATED"/lan-state/{postgres,redis,mailpit,minio,peer,gateway,worker,fe-target,fe-rollback,caddy}
}

lan_check_peer() {
  local id body
  id=$(lan_id caddy) || fail lan_id_caddy
  body=$(docker exec "$id" wget -q -T 3 -O - http://172.29.250.3:8080/marker 2>/dev/null) || fail lan_peer_http
  [[ $body == QC_LAN_PEER ]] || fail lan_peer_marker
}
