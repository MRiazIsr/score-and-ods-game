#!/usr/bin/env bash
# Blue-green release. Starts a version on the free place (app-blue or app-green), checks it, points Caddy
# at it and stops the old version. If a step before the switch fails, the old version stays live.
#
#   ./release.sh             the version IMAGE_TAG of .env
#   ./release.sh --rollback  the container that the last release stopped, with its own image and settings
set -euo pipefail
cd "$(dirname "$0")"

# Imported by /etc/caddy/pickthescore.caddy. This file is the record of which place is live.
UPSTREAM="${UPSTREAM:-/etc/caddy/pickthescore-upstream}"

case "${1:-}" in
  "") start=(up -d --no-deps) ;;
  --rollback) start=(start) ;;
  *) echo "Usage: $0 [--rollback]"; exit 1 ;;
esac

exec 9> .release.lock
flock -n 9 || { echo "Another release is running."; exit 1; }

before=$(cat "$UPSTREAM")
case "$before" in
  *:3001) old=app-blue new=app-green port=3002 ;;
  *) old=app-green new=app-blue port=3001 ;;
esac

give_up() {
  docker compose logs --tail=100 "$new"
  docker compose stop "$new"
  echo "$1 The old version stays live."
  exit 1
}

# The second address reads the database, so a broken Prisma client is noticed here and not by players.
answers() {
  curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$port/api/health" &&
    curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$port/api/auth/check-availability?username=release_check"
}

echo "Starting $new."
docker compose "${start[@]}" "$new"
tries=0
until answers 2> /dev/null; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || give_up "$new does not answer."
  sleep 2
done

echo "to 127.0.0.1:$port" > "$UPSTREAM"
if ! systemctl reload caddy; then
  echo "$before" > "$UPSTREAM"
  systemctl reload caddy || true
  give_up "Caddy did not accept the switch."
fi
echo "$new" > active # the timers run their scripts in this container
echo "$new is live."

# Requests that already run on the old version get 30 seconds to finish.
docker compose stop -t 30 "$old"

# Delete the images of the app that neither place uses. The server is shared, so no `docker image prune`.
used=$(docker compose ps -a --format '{{.Image}}' app-blue app-green)
: "${used:?no containers of the app}"
docker images --format '{{.Repository}}:{{.Tag}}' "${used%%:*}" | grep -vxF "$used" | xargs -r docker rmi || true
