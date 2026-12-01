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
read_images || stop "the app has never run from $APP_DIR, so there is nothing to go back from"
declare -A PREV_
for s in "${SERVICES[@]}"; do
  PREV_[$s]=$(docker image inspect -f '{{.Id}}' "${BASE_[$s]}:previous" 2>/dev/null) || stop "no previous version is kept for $s (there has been no update yet)"
done
[ "${PREV_[backend]}" = "${ID_[backend]}" ] && [ "${PREV_[frontend]}" = "${ID_[frontend]}" ] && stop "the previous version is the one already running"
confirm "Go back to the previous version now?"
for s in "${SERVICES[@]}"; do
  docker tag "${ID_[$s]}" "${BASE_[$s]}:previous" && docker tag "${PREV_[$s]}" "${REF_[$s]}"
done
dca up -d > /dev/null 2>&1
URL=$(app_url)
if [ -n "$URL" ] && wait_for_app "$URL" 180; then
  say "Back on the previous version, and the app answers. The version you left is now :previous (run this again to"
  say "return to it). The database was not changed."
  backup_restore_hint
  exit 0
fi
say "The previous version did not answer. Look at: docker compose --project-directory $APP_DIR logs backend"
exit 3
