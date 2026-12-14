# Executed by docker exec inside the pinned Caddy, not by the host runner.
set -eu
side=$1
root=/fixture/control
awk '
  FNR==NR {
    if ($1=="Name:" && $2=="caddy") caddy=1
    if ($1=="Uid:" || $1=="Gid:" || $1=="Groups:") ids[$1]=$0
  }
  $1=="Uid:" || $1=="Gid:" || $1=="Groups:" {
    if (FNR!=NR && $0==ids[$1]) same++
  }
  /^Cap(Inh|Prm|Eff|Bnd|Amb):/ {if ($2 !~ /^0+$/) bad=1; caps++}
  /^NoNewPrivs:/ {if ($2!=1) bad=1; nnp++}
  END {exit !(caddy && same==3 && caps==10 && nnp==2 && !bad)}
' /proc/1/status "/proc/$$/status" || exit 10
[ ! -L "$root" ] && [ -d "$root" ] && [ -x "$root" ] &&
  [ "$(stat -c %a "$root")" = 755 ] || exit 11
[ ! -e "$root/pause-mark" ] && [ ! -L "$root/pause-mark" ] || exit 15
case $side in
  target)
    [ ! -L "$root/target" ] && [ -f "$root/target" ] &&
      [ "$(stat -c '%a:%s' "$root/target")" = 644:0 ] || exit 12
    # Caddy's default fs.FS wrapper hides StatFS and GlobFS; matching opens the file.
    cat "$root/target" >/dev/null || exit 13
    ;;
  rollback) [ ! -e "$root/target" ] && [ ! -L "$root/target" ] || exit 14 ;;
  *) exit 16 ;;
esac
printf 'OK:%s\n' "$side"
