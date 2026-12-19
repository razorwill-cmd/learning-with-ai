#!/usr/bin/env bash
# Updates the running app to the version checked out here, safely:
#   backup -> row counts -> build (the app keeps running) -> rehearse database changes on a throwaway copy ->
#   switch (the running version is kept as :previous) -> verify -> switches back on its own if the new version
#   isn't healthy. The optional extras the app runs (voices, depth, explainer) are rebuilt too, unless their folder
#   is unchanged; voices built for an NVIDIA card stay built for it. An app folder from before the file reader gets
#   it added to its compose.yaml when switching (the old file is kept beside the backups; rollback puts it back).
#
#   git pull && scripts/update.sh            the usual way, in the folder you installed from GitHub
#   scripts/update.sh --app-dir DIR          the app runs from another folder (its compose.yaml and .env)
#   scripts/update.sh --ref main             deploy a branch, tag or commit instead of what is checked out
#   scripts/update.sh --yes                  don't ask before switching
#
# Backups go to $BACKUP_DIR (default ~/learning-with-ai-backups). Exit codes: 0 updated, 1 stopped before
# switching (nothing changed), 2 the new version failed and the old one runs again, 3 switching back failed too.
set -uo pipefail
# shellcheck source=scripts/update-lib.sh
. "$(dirname "$0")/update-lib.sh"
parse_args "$@"
take_lock
BACKUP_DIR=${BACKUP_DIR:-$HOME/learning-with-ai-backups}
TMP=$(mktemp -d)
REHEARSAL=""
# shellcheck disable=SC2329 # run by the trap below
cleanup() { # the rehearsal is removed with its own compose files, never whatever is in the current folder
  [ -n "$REHEARSAL" ] && docker compose -p "$REHEARSAL" --project-directory "$SRC" -f "$SRC/compose.yaml" -f "$TMP/rehearse.yaml" down -v >/dev/null 2>&1
  rm -rf "$TMP"
  release_lock
}
trap cleanup EXIT

step "1. Checking the app in $APP_DIR"
check_docker
add_extras running
read_images running || stop "the app is not running there. Start it first: docker compose --project-directory $APP_DIR up -d"
URL=$(app_url) || stop "can't find the app's address (is the frontend's port published?)"
wait_for_app "$URL" 10 || stop "the app doesn't answer at $URL"
SHA=$(git -C "$REPO" rev-parse --verify --quiet "$REF^{commit}") || stop "no such version here: $REF"
OLD=$(docker image inspect -f '{{index .Config.Labels "org.learning-with-ai.commit"}}' "${ID_[backend]}" 2>/dev/null)
say "Running: ${OLD:0:7}${OLD:+ }(${REF_[backend]}). New: ${SHA:0:7} ($REF)."
[ "$OLD" = "$SHA" ] && { say "Already running this version. Nothing to do."; exit 0; }
if [ -n "$NEW_reader" ]; then
  # Tried on a copy first, so a compose.yaml it can't change stops the update here, before any work.
  git -C "$REPO" cat-file -e "$SHA:reader/Dockerfile" 2>/dev/null || stop "this version has no file reader, but the app needs one"
  mkdir "$TMP/reader-check" && cp "$APP_DIR/compose.yaml" "$TMP/reader-check/compose.yaml"
  add_reader_to_compose "$TMP/reader-check/compose.yaml" "$TMP/reader-check" "$APP_DIR" > "$TMP/reader-check.log" 2>&1 \
    || { cat "$TMP/reader-check.log"; stop "compose.yaml needs the file reader added by hand (see above)"; }
  say "This version adds the file reader, a new service: it is added to compose.yaml when switching."
fi
jobs=$(sql "SELECT COUNT(*) FROM ai_jobs WHERE status IN ('queued','running')" || echo 0)
[ "${jobs:-0}" -gt 0 ] 2>/dev/null && say "$jobs AI job(s) running: the switch lets them finish first (up to about 2 minutes)."

step "2. Backing up the database"
# Their own folder: scripts/backup.sh keeps only its newest 14 and would delete these (and these would push out its own).
mkdir -p "$BACKUP_DIR/before-update"
BACKUP="$BACKUP_DIR/before-update/db-$(date +%Y%m%d-%H%M%S).sql.gz"
# shellcheck disable=SC2016 # $MYSQL_PASSWORD is expanded inside the db container
(umask 077; dca exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -h127.0.0.1 -ulearning --single-transaction --no-tablespaces --hex-blob --max_allowed_packet=128M learning_ai_db' | gzip > "$BACKUP.part")
gunzip -c "$BACKUP.part" 2>/dev/null | tail -1 | grep 'Dump completed' >/dev/null || { rm -f "$BACKUP.part"; stop "the backup did not complete"; }
mv "$BACKUP.part" "$BACKUP"
say "Saved $BACKUP"
# Keep the newest 5 (the names sort by date).
printf '%s\n' "$BACKUP_DIR"/before-update/db-*.sql.gz | sort -r | tail -n +6 | while IFS= read -r f; do rm -f -- "$f"; done

step "3. Counting rows"
BEFORE=$(count_rows)
say "$BEFORE"

step "4. Building ${SHA:0:7} (the app keeps running)"
SRC=$TMP/src
mkdir "$SRC"

git -C "$REPO" archive "$SHA" | tar -x -C "$SRC" || stop "could not export $REF"
BUILT=() UNCHANGED=()
for s in "${SERVICES[@]}"; do
  # An optional extra whose folder didn't change since the version it runs is left as it is.
  c=$(docker image inspect -f '{{index .Config.Labels "org.learning-with-ai.commit"}}' "${ID_[$s]}" 2>/dev/null)
  if is_extra "$s" && [ -n "$c" ] && git -C "$REPO" cat-file -e "$c^{commit}" 2>/dev/null && git -C "$REPO" diff --quiet "$c" "$SHA" -- "$s"; then
    UNCHANGED+=("$s"); say "Kept $s as it is (unchanged since ${c:0:7})"; continue
  fi
  mapfile -t args < <(kept_args "${ID_[$s]}")
  say "Building $s..."
  docker build ${args[@]+"${args[@]/#/--build-arg=}"} --build-arg "APP_COMMIT=$SHA" --label "org.learning-with-ai.commit=$SHA" \
    -t "${BASE_[$s]}:next" "$SRC/$s" > "$TMP/build-$s.log" 2>&1 \
    || { tail -20 "$TMP/build-$s.log"; stop "the new $s did not build"; }
  BUILT+=("$s"); say "Built ${BASE_[$s]}:next${args[0]:+ (kept: ${args[*]})}"
done
SERVICES=("${BUILT[@]}") # from here on: the services that switch

# Settings the app folder doesn't get from this script: say so when they changed.
if [ -n "$OLD" ] && git -C "$REPO" cat-file -e "$OLD^{commit}" 2>/dev/null && ! git -C "$REPO" diff --quiet "$OLD" "$SHA" -- compose.yaml .env.example; then
  say "Note: compose.yaml changed in this version (or .env.example did). Apart from adding the file reader, this script"
  say "doesn't change the app folder's own compose.yaml or .env: compare them with the new ones in $REPO after the update."
fi

step "5. Rehearsing database changes"
if [ -n "$OLD" ] && git -C "$REPO" cat-file -e "$OLD^{commit}" 2>/dev/null && git -C "$REPO" diff --quiet "$OLD" "$SHA" -- backend/services/migrations.ts db/; then
  say "No database changes since the running version: nothing to rehearse."
else
  [ -n "$OLD" ] || say "The running version isn't labelled, so this rehearses to be safe."
  # A rehearsal must never share a container or volume with the real app: refuse fixed names.
  grep -qE '^[[:space:]]+container_name:|^[[:space:]]{4,}name:' "$SRC/compose.yaml" && stop "compose.yaml gives a container or volume a fixed name, so a rehearsal could touch the real one"
  REHEARSAL=lwa-rehearse-$$
  cat > "$TMP/rehearse.yaml" <<YAML
services:
  db:
    restart: "no"
    tmpfs: ["/var/lib/mysql"]
    volumes: !override
      - ./db:/docker-entrypoint-initdb.d:ro,z
  backend:
    image: ${BASE_[backend]}:next
    restart: "no"
    environment: { ANTHROPIC_API_KEY: "", ANTHROPIC_BASE_URL: "http://127.0.0.1:9" }
  reader:
    image: ${BASE_[reader]}:next
    restart: "no"
YAML
  # Throwaway secrets, made once: different values on a later call would make Compose rebuild the database empty.
  R_DB="rehearse-$RANDOM$RANDOM"; R_JWT="rehearse-$(head -c 24 /dev/urandom | base64)"
  rc() { DB_PASSWORD=$R_DB JWT_SECRET=$R_JWT docker compose -p "$REHEARSAL" --project-directory "$SRC" -f "$SRC/compose.yaml" -f "$TMP/rehearse.yaml" "$@"; }
  # shellcheck disable=SC2016 # expanded inside the container
  rsql() { rc exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -N -e "$0"' "$1" 2>/dev/null; }
  rcount() { local t; for t in "${TABLES[@]}"; do printf '%s=%s ' "$t" "$(rsql "SELECT COUNT(*) FROM $t" || echo -)"; done; }
  started() { rc logs --no-log-prefix backend 2>/dev/null | grep -c 'is listening'; }
  wait_started() { local i; for ((i = 0; i < 120; i++)); do [ "$(started)" -ge "$1" ] && return 0; sleep 1; done; return 1; }
  rc up -d --wait db > "$TMP/rehearse.log" 2>&1 || { tail -15 "$TMP/rehearse.log"; stop "the rehearsal database did not start"; }
  # shellcheck disable=SC2016 # expanded inside the container
  gunzip -c "$BACKUP" | rc exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql --max_allowed_packet=128M -h127.0.0.1 -ulearning learning_ai_db' 2>> "$TMP/rehearse.log" || { tail -15 "$TMP/rehearse.log"; stop "the backup could not be loaded into the rehearsal copy"; }
  restored=$(rcount)
  rc up -d --no-build backend >> "$TMP/rehearse.log" 2>&1
  wait_started 1 || { rc logs --no-log-prefix --tail 20 backend; stop "the new version did not start on a copy of your data"; }
  applied=$(rc logs --no-log-prefix backend 2>/dev/null | grep -c 'Database migration')
  [ "$(rcount)" = "$restored" ] || stop "the rehearsal changed row counts ($restored -> $(rcount))"
  rc restart backend >> "$TMP/rehearse.log" 2>&1
  wait_started 2 || { rc logs --no-log-prefix --tail 20 backend; stop "the new version did not start again after a restart on the copy"; }
  [ "$(rc logs --no-log-prefix backend 2>/dev/null | grep -c 'Database migration')" = "$applied" ] || stop "a database change ran again after a restart"
  changes=$(rc logs --no-log-prefix backend 2>/dev/null | sed -n 's/.*Database migration \(.*\) applied.*/\1/p' | paste -sd, - | sed 's/,/, /g')
  rc down -v > /dev/null 2>&1; REHEARSAL=""
  say "Rehearsal passed: ${changes:-no database changes needed}. No rows lost, nothing repeated after a restart."
fi

step "6. Switching to ${SHA:0:7}"
confirm "Switch the app to ${SHA:0:7} now?"
# From here on an interrupt (Ctrl+C, a dropped SSH session) must not stop half way: this script ignores it, and
# docker compose runs in its own session so the terminal's signals don't reach it.
trap '' INT HUP TERM
shield_docker
say "Switching now. Please don't interrupt: running AI jobs get up to about 2 minutes to finish, then the new"
say "version is checked (up to ${UPDATE_WAIT:-180} seconds)."
# Counted again now, just before the switch: people kept using the app during the build, and a note deleted
# meanwhile is not a lost row.
BASELINE=$(count_rows)
STAMP=$(date +%Y%m%d-%H%M%S)
SINCE=$(date -u +%Y-%m-%dT%H:%M:%SZ)
declare -A PREV_ NEXT_
WHY=""
READER_BACKUP=""
if [ -n "$NEW_reader" ]; then
  added=$(add_reader_to_compose "$APP_DIR/compose.yaml" "$BACKUP_DIR") || { say "$added"; stop "compose.yaml needs the file reader added by hand (see above)"; }
  say "$added"
  # shellcheck disable=SC2012 # the names are always compose.yaml.before-reader-DATE
  [[ $added == Added* ]] && READER_BACKUP=$(ls -1t "$BACKUP_DIR"/compose.yaml.before-reader-* | head -1)
fi
for s in "${SERVICES[@]}"; do
  if [ "$s" = reader ] && [ -n "$NEW_reader" ]; then # nothing to keep as :previous
    NEXT_[$s]=$(docker image inspect -f '{{.Id}}' "${BASE_[$s]}:next")
    docker tag "${BASE_[$s]}:next" "${REF_[$s]}" || WHY="the new $s could not be tagged"
    continue
  fi
  PREV_[$s]=$(docker image inspect -f '{{.Id}}' "${BASE_[$s]}:previous" 2>/dev/null || true)
  NEXT_[$s]=$(docker image inspect -f '{{.Id}}' "${BASE_[$s]}:next")
  docker tag "${ID_[$s]}" "${BASE_[$s]}:previous" && docker tag "${ID_[$s]}" "${BASE_[$s]}:before-$STAMP" \
    && docker tag "${BASE_[$s]}:next" "${REF_[$s]}" || WHY="the new $s could not be tagged"
done
# Only the app's own services: a database setting changed in compose.yaml is never applied as a side effect.
[ -z "$WHY" ] && { detached docker compose --project-directory "$APP_DIR" up -d --no-deps "${SERVICES[@]}" > "$TMP/up.log" 2>&1 || WHY="docker compose could not start it"; }

step "7. Checking the new version"
verify() {
  [ -z "$WHY" ] || return 1
  wait_for_app "$URL" "${UPDATE_WAIT:-180}" || { WHY="it did not answer at $URL"; return 1; }
  local s cid r1 r2
  for s in "${SERVICES[@]}"; do # really the new version, not the old one still answering
    cid=$(container_of "$s")
    [ "$(docker inspect -f '{{.Image}}' "$cid" 2>/dev/null)" = "${NEXT_[$s]}" ] || { WHY="the $s is not running the new version"; return 1; }
  done
  cid=$(container_of backend)
  r1=$(docker inspect -f '{{.RestartCount}}' "$cid" 2>/dev/null); sleep 8; r2=$(docker inspect -f '{{.RestartCount}}' "$cid" 2>/dev/null)
  [ "$(docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null)" = true ] && [ "$r1" = "$r2" ] || { WHY="its backend keeps restarting"; return 1; }
  for s in "${SERVICES[@]}"; do
    is_extra "$s" || [ "$s" = reader ] || continue
    cid=$(container_of "$s")
    [ "$(docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null)" = true ] || { WHY="the new $s stopped"; return 1; }
  done
  local t b a after; after=$(count_rows)
  [[ $BASELINE =~ =[0-9] ]] || { WHY="no table could be counted"; return 1; } # a database that can't be read is not 'nothing lost'
  for t in "${TABLES[@]}"; do
    b=$(grep -o "$t=[^ ]*" <<<"$BASELINE" | cut -d= -f2); a=$(grep -o "$t=[^ ]*" <<<"$after" | cut -d= -f2)
    if [ "$b" != - ] && { [ "$a" = - ] || [ "$a" -lt "$b" ]; }; then WHY="rows are missing from $t ($b before, $a now)"; return 1; fi
  done
  wait_for_app "$URL" 10 || { WHY="it stopped answering"; return 1; }
  curl -sf -o /dev/null --max-time 10 "$URL/" || { WHY="its pages don't load"; return 1; }
}
if verify; then
  for s in "${SERVICES[@]}"; do
    docker rmi "${BASE_[$s]}:next" > /dev/null 2>&1
    # Rollback tags from earlier updates: keep the newest 3.
    docker images --format '{{.Tag}}' "${BASE_[$s]}" | grep '^before-' | sort -r | tail -n +4 | while read -r t; do docker rmi "${BASE_[$s]}:$t" > /dev/null 2>&1; done
  done
  # An extra this update left alone has nothing to go back to: rollback.sh must not change it.
  for s in ${UNCHANGED[@]+"${UNCHANGED[@]}"}; do docker rmi "${BASE_[$s]}:previous" > /dev/null 2>&1; done
  ran=$(dca logs --no-log-prefix --since "$SINCE" backend 2>/dev/null | sed -n 's/.*Database migration \(.*\) applied.*/\1/p' | paste -sd, - | sed 's/,/, /g')
  say "Database changes applied: ${ran:-none}."
  say "Row counts: $(count_rows)"
  say ""
  say "Updated to ${SHA:0:7}. The version that was running is kept as :previous (scripts/rollback.sh goes back to it)."
  say "Backup: $BACKUP"
  exit 0
fi

say "The new version is not healthy: $WHY. Switching back."
[ -s "$TMP/up.log" ] && { say "docker compose said:"; tail -15 "$TMP/up.log" | sed 's/^/  | /'; }
# Kept before switching back: recreating the backend container deletes the failed one and its log.
FAILED_LOG=$(dca logs --no-log-prefix --since "$SINCE" --tail 15 backend 2>/dev/null)
FAILED_RAN=$(sed -n 's/.*Database migration \(.*\) applied.*/\1/p' <<<"$FAILED_LOG" | paste -sd, - | sed 's/,/, /g')
BACK=()
for s in "${SERVICES[@]}"; do
  if [ "$s" = reader ] && [ -n "$NEW_reader" ]; then # it wasn't there before: take it out again
    cid=$(container_of reader) && docker rm -f "$cid" > /dev/null 2>&1
    docker rmi "${REF_[reader]}" > /dev/null 2>&1
    [ -n "$READER_BACKUP" ] && cp "$READER_BACKUP" "$APP_DIR/compose.yaml" && say "compose.yaml is as it was again (without the reader)."
    continue
  fi
  BACK+=("$s")
  docker tag "${ID_[$s]}" "${REF_[$s]}"
  if [ -n "${PREV_[$s]}" ]; then docker tag "${PREV_[$s]}" "${BASE_[$s]}:previous"; else docker rmi "${BASE_[$s]}:previous" > /dev/null 2>&1; fi
done
detached docker compose --project-directory "$APP_DIR" up -d --no-deps "${BACK[@]}" > "$TMP/back.log" 2>&1
if wait_for_app "$URL" 180; then
  say ""
  say "The update failed ($WHY), so it switched back to the version that was running${OLD:+ (${OLD:0:7})}. The app"
  say "answers again. The database was left as it is: database changes the new version made are kept (${FAILED_RAN:-none}),"
  say "and the version that runs now works with them. Backup from just before: $BACKUP"
  say "The failed version's last log lines:"
  while IFS= read -r line; do say "  | $line"; done <<<"$FAILED_LOG"
  exit 2
fi
say ""
say "URGENT: switching back also failed. The app may be down. Look at: docker compose --project-directory $APP_DIR logs backend"
[ -s "$TMP/back.log" ] && { say "docker compose said:"; tail -15 "$TMP/back.log" | sed 's/^/  | /'; }
backup_restore_hint "$BACKUP"
exit 3
