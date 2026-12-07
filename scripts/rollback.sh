#!/usr/bin/env bash
# Goes back to the version that ran before the last update (the images tagged :previous), and checks the app
# answers. Run it again to go forward again. The database is not changed.
#
#   scripts/rollback.sh                    in the folder you installed from GitHub
#   scripts/rollback.sh --app-dir DIR      the app runs from another folder
#   scripts/rollback.sh --yes              don't ask first
set -uo pipefail
# shellcheck source=scripts/update-lib.sh
. "$(dirname "$0")/update-lib.sh"
parse_args "$@"
take_lock
add_extras
read_images || stop "the app has never run from $APP_DIR, so there is nothing to go back from"
declare -A PREV_
GOING=() same=1
for s in "${SERVICES[@]}"; do
  if ! PREV_[$s]=$(docker image inspect -f '{{.Id}}' "${BASE_[$s]}:previous" 2>/dev/null); then
    is_extra "$s" && continue # the last update didn't change it
    stop "no previous version is kept for $s (there has been no update yet)"
  fi
  GOING+=("$s"); [ "${PREV_[$s]}" = "${ID_[$s]}" ] || same=
done
SERVICES=("${GOING[@]}")
[ -n "$same" ] && stop "the previous version is the one already running"
# Which versions these are: the commit an update labelled them with (hand-made builds have none), and when built.
describe() {
  local l c; l=$(docker image inspect -f '{{index .Config.Labels "org.learning-with-ai.commit"}}' "$1" 2>/dev/null)
  c=$(docker image inspect -f '{{.Created}}' "$1" 2>/dev/null | cut -c1-16 | tr T ' ')
  if [ -n "$l" ]; then printf 'version %s, built %s UTC' "${l:0:7}" "$c"; else printf 'a build without a version label, built %s UTC' "$c"; fi
}
say "Running now:   $(describe "${ID_[backend]}")"
say "Going back to: $(describe "${PREV_[backend]}")"
confirm "Go back to that version now?"
# The switch below leaves the database alone (--no-deps), so a stopped one is started first, as it is.
dca up -d --no-recreate --wait db > /dev/null 2>&1 || stop "the database is not running and did not start. Look at: docker compose --project-directory $APP_DIR logs db"
trap '' INT HUP TERM # don't stop half way
shield_docker
tagged=()
for s in "${SERVICES[@]}"; do
  if ! docker tag "${ID_[$s]}" "${BASE_[$s]}:previous" || ! docker tag "${PREV_[$s]}" "${REF_[$s]}"; then
    for r in "${tagged[@]}"; do
      docker tag "${PREV_[$r]}" "${BASE_[$r]}:previous" > /dev/null 2>&1 || true
      docker tag "${ID_[$r]}" "${REF_[$r]}" > /dev/null 2>&1 || true
    done
    stop "failed to retag image for $s"
  fi
  tagged+=("$s")
done
detached docker compose --project-directory "$APP_DIR" up -d --no-deps "${SERVICES[@]}" > /dev/null 2>&1 || true
URL=$(app_url)
if [ -n "$URL" ] && wait_for_app "$URL" 180; then
  say "Back on the previous version, and the app answers. The version you left is now :previous (run this again to"
  say "return to it). The database was not changed."
  backup_restore_hint
  exit 0
fi
say "The previous version did not answer. Look at: docker compose --project-directory $APP_DIR logs backend"
exit 3
