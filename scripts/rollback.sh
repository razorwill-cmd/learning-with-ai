#!/usr/bin/env bash
# Goes back to the version that ran before the last update (the images tagged :previous), and checks the app
# answers. Run it again to go forward again. The database is not changed. Going back from the version that added the
# file reader takes it out again (and its compose.yaml lines); going forward again puts it back. Either way, the
# compose.yaml it replaces is kept in the backups folder, with any changes made to it.
#
#   scripts/rollback.sh                    in the folder you installed from GitHub
#   scripts/rollback.sh --app-dir DIR      the app runs from another folder
#   scripts/rollback.sh --yes              don't ask first
set -uo pipefail
# shellcheck source=scripts/update-lib.sh
. "$(dirname "$0")/update-lib.sh"
parse_args "$@"
take_lock
check_docker
add_extras
read_images || stop "the app has never run from $APP_DIR, so there is nothing to go back from"
BACKUP_DIR=${BACKUP_DIR:-$HOME/learning-with-ai-backups}
declare -A PREV_
GOING=() same=1 READER_OUT="" READER_IN=""
for s in "${SERVICES[@]}"; do
  if [ "$s" = reader ]; then
    if [ -n "$NEW_reader" ]; then # no reader now: back to it if the version we go to had one (saved below)
      f=$BACKUP_DIR/compose.yaml.with-reader-for-${PREV_[backend]#sha256:}
      [ -n "${PREV_[backend]:-}" ] && [ -f "$f" ] && docker image inspect "${REF_[reader]}" > /dev/null 2>&1 && READER_IN=$f
      continue
    fi
    if ! docker image inspect "${BASE_[reader]}:previous" > /dev/null 2>&1; then
      # No reader before the last update: it added the reader. Leave it, with the compose.yaml from before it.
      # shellcheck disable=SC2012 # the names are always compose.yaml.before-reader-DATE
      READER_OUT=$(ls -1t "$BACKUP_DIR"/compose.yaml.before-reader-* 2>/dev/null | head -1)
      continue
    fi
  fi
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
[ -n "$READER_OUT" ] && say "This takes the file reader out too: compose.yaml goes back to the one from before it (yours is kept)."
[ -n "$READER_IN" ] && say "This puts the file reader back too, with the compose.yaml it had (yours is kept)."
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
KEPT=""
if [ -n "$READER_OUT" ]; then
  KEPT=$BACKUP_DIR/compose.yaml.with-reader-for-${ID_[backend]#sha256:} # for going forward again
  KEPT_SINCE="since the update; it comes back if you run this again"
  cp "$APP_DIR/compose.yaml" "$KEPT"
  cid=$(container_of reader) && docker rm -f "$cid" > /dev/null 2>&1
  cp "$READER_OUT" "$APP_DIR/compose.yaml"
elif [ -n "$READER_IN" ]; then
  # For going back again, changes and all: the newest of these is the one used (copied, so it is the newest).
  KEPT=$BACKUP_DIR/compose.yaml.before-reader-$(date +%Y%m%d-%H%M%S)
  KEPT_SINCE="since going back"
  cp "$APP_DIR/compose.yaml" "$KEPT"
  cp "$READER_IN" "$APP_DIR/compose.yaml"
  SERVICES+=(reader)
fi
detached docker compose --project-directory "$APP_DIR" up -d --no-deps "${SERVICES[@]}" > /dev/null 2>&1 || true
URL=$(app_url)
if [ -n "$URL" ] && wait_for_app "$URL" 180; then
  say "Back on the previous version, and the app answers. The version you left is now :previous (run this again to"
  say "return to it). The database was not changed."
  [ -n "$READER_OUT" ] && say "The file reader is taken out again: that version doesn't use it, and compose.yaml is as it was before it."
  [ -n "$READER_IN" ] && say "The file reader is back too, with the compose.yaml it had."
  [ -n "$KEPT" ] && say "The compose.yaml you had (with any changes made to it $KEPT_SINCE) is kept as $KEPT."
  backup_restore_hint
  exit 0
fi
say "The previous version did not answer. Look at: docker compose --project-directory $APP_DIR logs backend"
[ -n "$KEPT" ] && say "The compose.yaml you had (with any changes made to it $KEPT_SINCE) is kept as $KEPT."
exit 3
