#!/usr/bin/env bash
# Checks what release.sh does, and in which order, with stand-ins for docker, curl, systemctl, flock and sleep.
# Run: bash deploy/release.test.sh
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
mkdir "$dir/bin"
cp "$here/release.sh" "$dir/"

cat > "$dir/bin/stand-in" <<'STUB'
#!/usr/bin/env bash
name=$(basename "$0")
case "$name $*" in
  "docker compose ps "*) printf 'ghcr.io/me/game:%s\n' new previous; exit ;;
  "docker images "*) [ "${!#}" = ghcr.io/me/game ] && printf 'ghcr.io/me/game:%s\n' new previous older oldest; exit ;;
  docker* | systemctl*) echo "$name $*" >> "$DIR/calls" ;;
esac
case " $BROKEN " in *" $name "*) exit 1 ;; esac
STUB
chmod +x "$dir/bin/stand-in"
for name in docker curl systemctl flock sleep; do ln -s stand-in "$dir/bin/$name"; done

# check <name> <live port> <broken commands> <arguments> <exit code> <port after it> <calls>
check() {
  : > "$dir/calls"
  echo "to 127.0.0.1:$2" > "$dir/upstream"
  code=0
  # shellcheck disable=SC2086
  DIR=$dir BROKEN=$3 UPSTREAM=$dir/upstream PATH="$dir/bin:$PATH" bash "$dir/release.sh" $4 > "$dir/output" 2>&1 || code=$?
  got="$code $(cat "$dir/upstream") $(paste -sd'|' "$dir/calls")"
  want="$5 to 127.0.0.1:$6 $7"
  [ "$got" = "$want" ] || { printf 'FAILED: %s\nwant: %s\ngot:  %s\n' "$1" "$want" "$got"; cat "$dir/output"; exit 1; }
  echo "ok: $1"
}

up='docker compose up -d --no-deps'
stop='docker compose stop'
logs='docker compose logs --tail=100'
reload='systemctl reload caddy'
clean='docker rmi ghcr.io/me/game:older ghcr.io/me/game:oldest'

check "blue is live: green takes over, then blue stops" 3001 "" "" 0 3002 "$up app-green|$reload|$stop -t 30 app-blue|$clean"
[ "$(cat "$dir/active")" = app-green ] || { echo "FAILED: the timers do not follow the switch"; exit 1; }
check "green is live: blue takes over, then green stops" 3002 "" "" 0 3001 "$up app-blue|$reload|$stop -t 30 app-green|$clean"
check "a version that does not answer never gets the traffic" 3001 curl "" 1 3001 "$up app-green|$logs app-green|$stop app-green"
check "Caddy refuses the switch: the old version stays" 3001 systemctl "" 1 3001 "$up app-green|$reload|$reload|$logs app-green|$stop app-green"
check "rollback starts the stopped container, not a new one" 3002 "" --rollback 0 3001 "docker compose start app-blue|$reload|$stop -t 30 app-green|$clean"
check "a second release at the same time is refused" 3001 flock "" 1 3001 ""
check "a wrong argument changes nothing" 3001 "" --rolback 1 3001 ""
