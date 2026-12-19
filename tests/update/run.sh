#!/usr/bin/env bash
# Tests scripts/update.sh and scripts/rollback.sh on a throwaway copy of the app: compose name lwa-uptest,
# port 8094, images lwa-uptest-*. Never the real app. It builds an "old" version from $OLD (before database
# migration 016), updates it to this checkout's HEAD, tries a broken release, then rolls back. The app also runs
# the optional explainer, built by hand without a version label (as the live app's extras were). Its compose.yaml
# is from $PRE_READER, before the file reader: the update adds the reader to it, and rollback takes it out again.
cd "$(dirname "$0")/../.." || exit 1
REPO=$PWD
OLD=${OLD:-68b6513}
PRE_READER=${PRE_READER:-79da511}
T=$(mktemp -d)
APP=$T/app
export BACKUP_DIR=$T/backups UPDATE_WAIT=60
PASSWORD="uptest-$RANDOM$RANDOM"
SECRET="uptest-$(head -c 24 /dev/urandom | base64 | tr -d '/+=')"
dca() { docker compose --project-directory "$APP" "$@"; }
cleanup() {
  dca down -v >/dev/null 2>&1
  docker images --format '{{.Repository}}:{{.Tag}}' | grep '^lwa-uptest-' | xargs -r docker rmi -f >/dev/null 2>&1
  rm -rf "$T"
}
trap cleanup EXIT
bad=0
ck() { local name=$1; shift; if "$@"; then echo "PASS $name"; else echo "FAIL $name"; bad=$((bad + 1)); fi; }
has() { grep -q -- "$2" <<<"$1"; }

show() { [ "$1" = "$2" ] || { echo "    (exit $1; the script said:)"; tail -25 <<<"$3" | sed 's/^/    | /'; }; } # on an unexpected exit code
answers() { curl -sf -o /dev/null http://127.0.0.1:8094/api; }
running_id() { docker inspect -f '{{.Image}}' "$(dca ps -q "$1")" 2>/dev/null; }
# shellcheck disable=SC2016 # expanded inside the container
counts() { dca exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -N -e "select count(*) from users; select count(*) from learning_plans; select count(*) from plan_lessons; select count(*) from notes"' | paste -sd' '; }

# A throwaway app folder like a self-hoster's running copy, but with its own name, port and images.
mkdir -p "$APP" "$BACKUP_DIR"
sed -e 's/^name: learning-with-ai$/name: lwa-uptest/' -e 's#build: ./backend#image: lwa-uptest-backend:latest#' \
    -e 's#build: ./frontend#image: lwa-uptest-frontend:latest#' -e 's#build: ./explainer#image: lwa-uptest-explainer:latest#' -e 's#127.0.0.1:8095:80#127.0.0.1:8094:80#' <(git show "$PRE_READER:compose.yaml") > "$APP/compose.yaml"
sed -i 's#image: lwa-uptest-backend:latest#image: lwa-uptest-backend#' "$APP/compose.yaml" # untagged, as compose names images it builds
cp -R db "$APP/db"
cp "$APP/compose.yaml" "$T/compose.orig"
printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\nSIGNUP=open\nCOMPOSE_PROFILES=explainer\n' "$PASSWORD" "$SECRET" > "$APP/.env"
mkdir "$T/old" && git archive "$OLD" | tar -x -C "$T/old"
if ! docker build -q -t lwa-uptest-backend:latest "$T/old/backend" >/dev/null || ! docker build -q -t lwa-uptest-frontend:latest "$T/old/frontend" >/dev/null; then echo "could not build the old version"; exit 1; fi
OLD_ID=$(docker image inspect -f '{{.Id}}' lwa-uptest-backend:latest)
docker build -q -t lwa-uptest-explainer:latest explainer >/dev/null || { echo "could not build the explainer"; exit 1; }
OLD_EX=$(docker image inspect -f '{{.Id}}' lwa-uptest-explainer:latest)

echo '--- (0) build choices are read back from an image'
# shellcheck disable=SC2016 # expanded by the image build
mkdir "$T/argimg" && printf 'FROM debian:bookworm-slim\nARG TORCH_INDEX=https://example.invalid/cpu\nARG OTHER=x\nRUN echo "$TORCH_INDEX $OTHER" > /choice\n' > "$T/argimg/Dockerfile"
docker build -q --build-arg TORCH_INDEX=https://example.invalid/cu126 --build-arg OTHER=y -t lwa-uptest-args:latest "$T/argimg" >/dev/null
kept=$(bash -c '. scripts/update-lib.sh; kept_args lwa-uptest-args:latest')
ck 'a Python voices build for the card becomes DEVICE=cuda' [ "$kept" = DEVICE=cuda ]
docker build -q -t lwa-uptest-args:latest "$T/argimg" >/dev/null
ck 'a Python voices build for the processor keeps nothing' [ -z "$(bash -c '. scripts/update-lib.sh; kept_args lwa-uptest-args:latest')" ]
# shellcheck disable=SC2016 # expanded by the image build
mkdir "$T/devimg" && printf 'FROM debian:bookworm-slim\nARG DEVICE=cpu\nRUN echo "$DEVICE" > /choice\n' > "$T/devimg/Dockerfile"
docker build -q --build-arg DEVICE=cuda -t lwa-uptest-args:latest "$T/devimg" >/dev/null
ck 'DEVICE is kept from the build' [ "$(bash -c '. scripts/update-lib.sh; kept_args lwa-uptest-args:latest')" = DEVICE=cuda ]
ck 'an image without it keeps nothing' [ -z "$(bash -c '. scripts/update-lib.sh; kept_args lwa-uptest-explainer:latest')" ]

echo '--- (a) the app is not running'
out=$(scripts/update.sh --app-dir "$APP" --yes 2>&1); code=$?
ck 'stops when the app is not running' [ "$code" = 1 ]
ck 'says to start it' has "$out" 'not running'
ck 'builds nothing then' [ -z "$(docker images -q lwa-uptest-backend:next)" ]
all=$out

dca up -d --wait >/dev/null 2>&1
for _ in $(seq 60); do answers && break; sleep 2; done
tok=$(curl -sf -H 'Content-Type: application/json' -d '{"name":"Uma","email":"uma@example.invalid","password":"throwaway12"}' http://127.0.0.1:8094/api/auth/register)
uid=$(python3 -I -c 'import json,sys; print(json.load(sys.stdin)["user"]["id"])' <<<"$tok"); tok=$(python3 -I -c 'import json,sys; print(json.load(sys.stdin)["token"])' <<<"$tok")
curl -sf -o /dev/null -H 'Content-Type: application/json' -H "Authorization: Bearer $tok" -d '{"plans":[{"topic":"t","title":"Kept Course","autoWrite":false,"modules":[{"title":"M","lessons":[{"title":"L","concepts":["c"],"contentParts":[{"type":"explanation","content":"x"}]}]}]}]}' "http://127.0.0.1:8094/api/users/$uid/import"
note=$(curl -sf -H 'Content-Type: application/json' -H "Authorization: Bearer $tok" -d '{"title":"Kept note","content":"x"}' "http://127.0.0.1:8094/api/users/$uid/notes" | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["id"])')
BEFORE=$(counts)
ck 'seeded the old app' [ "$BEFORE" = '1 1 1 1' ]

echo '--- (a2) refusals before any work'
out=$(scripts/update.sh --app-dir "$APP" 2>&1 </dev/null); code=$?
ck 'without a terminal or --yes it stops at once' [ "$code" = 1 ]
ck 'says to add --yes' has "$out" 'add --yes'
ck 'and makes no backup then' [ -z "$(find "$BACKUP_DIR" -name '*.sql.gz')" ]
dca stop db >/dev/null 2>&1
out=$(scripts/update.sh --app-dir "$APP" --yes 2>&1); code=$?; all+=$out
ck 'a failed backup stops the update' [ "$code" = 1 ]
ck 'says the backup failed' has "$out" 'backup did not complete'
ck 'and builds nothing' [ -z "$(docker images -q lwa-uptest-backend:next)" ]
dca start db >/dev/null 2>&1; dca up -d --wait >/dev/null 2>&1; for _ in $(seq 60); do answers && break; sleep 2; done
# Where flock is missing (macOS), a lock folder stops a second run instead, and goes when the run ends.
mkdir "$T/lockapp"
cat > "$T/noflock.sh" <<'SH'
command() { if [ "$1" = -v ] && [ "$2" = flock ]; then return 1; fi; builtin command "$@"; }
. "$1/scripts/update-lib.sh"; APP_DIR=$2; take_lock; sleep "$3"
SH
bash "$T/noflock.sh" "$REPO" "$T/lockapp" 4 & lpid=$!; sleep 1
out=$(bash "$T/noflock.sh" "$REPO" "$T/lockapp" 0 2>&1); code=$?
ck 'without flock a second run is refused too' [ "$code" = 1 ]
ck 'and says why' has "$out" 'already running'
wait "$lpid"
ck 'the lock goes when the run ends' [ ! -e "$T/lockapp/.update.lock.d" ]
ck 'so the next run can start' bash "$T/noflock.sh" "$REPO" "$T/lockapp" 0
# A one-off container of the old backend (docker compose run) must not be taken for the app's own.
ONEOFF=$(dca run -d --no-deps --entrypoint sleep backend 900 2>/dev/null)
# Old rollback tags, to see that only the newest few are kept.
for d in 20200101 20200102 20200103 20200104; do docker tag "$OLD_ID" "lwa-uptest-backend:before-$d-000000"; done
DB_ID=$(dca ps -q db)
mkdir -p "$BACKUP_DIR/before-update"; for n in 1 2 3 4 5 6; do echo old | gzip > "$BACKUP_DIR/before-update/db-20200101-00000$n.sql.gz"; done

echo '--- (b) update to this checkout while the app is in use, with Ctrl+C pressed during the switch'
waitfor() { local i; for ((i = 0; i < 600; i++)); do grep -q -- "$2" "$1" 2>/dev/null && return 0; sleep 0.5; done; return 1; }
setsid scripts/update.sh --app-dir "$APP" --yes > "$T/b.out" 2>&1 &
pid=$!
# Someone deletes a note while the new version builds: that is not a lost row.
waitfor "$T/b.out" '4. Building' && curl -sf -o /dev/null -X DELETE -H "Authorization: Bearer $tok" "http://127.0.0.1:8094/api/notes/$note"
# A second update while this one runs is refused.
out2=$(scripts/update.sh --app-dir "$APP" --yes 2>&1); code2=$?; all+=$out2
ck 'a second update at the same time is refused' [ "$code2" = 1 ]
ck 'says another update is running' has "$out2" 'already running'
# Ctrl+C (to the whole process group, as a terminal sends it) while it switches.
sent=no; waitfor "$T/b.out" 'Switching now' && sleep 2 && kill -INT -- "-$(ps -o pgid= -p "$pid" | tr -d ' ')" 2>/dev/null && sent=yes
wait "$pid"; code=$?; out=$(cat "$T/b.out"); all+=$out; show "$code" 0 "$out"
ck 'Ctrl+C was pressed during the switch' [ "$sent" = yes ]
BEFORE='1 1 1 0'
ck 'update succeeds' [ "$code" = 0 ]
b=$(find "$BACKUP_DIR/before-update" -name 'db-*.sql.gz' ! -name 'db-2020*' 2>/dev/null | head -1)
ck 'a backup was made' [ -n "$b" ]
ck 'the backup is complete' bash -c "gunzip -c '$b' | tail -1 | grep -q 'Dump completed'"
ck 'the database change was rehearsed' has "$out" 'Rehearsal passed'
ck 'migration 016 is reported' has "$out" '016-account-accent'
NEW_ID=$(running_id backend)
differs() { [ -n "$1" ] && [ "$1" != "$2" ]; }
ck 'the new backend runs' differs "$NEW_ID" "$OLD_ID"
ck 'it is labelled with this commit' [ "$(docker image inspect -f '{{index .Config.Labels "org.learning-with-ai.commit"}}' "$NEW_ID")" = "$(git rev-parse HEAD)" ]
NEW_EX=$(running_id explainer)
ck 'the explainer was rebuilt too' differs "$NEW_EX" "$OLD_EX"
ck 'and labelled with this commit' [ "$(docker image inspect -f '{{index .Config.Labels "org.learning-with-ai.commit"}}' "$NEW_EX")" = "$(git rev-parse HEAD)" ]
ck 'its :previous is the hand-built one' [ "$(docker image inspect -f '{{.Id}}' lwa-uptest-explainer:previous)" = "$OLD_EX" ]
ck 'it runs' [ "$(docker inspect -f '{{.State.Running}}' "$(dca ps -q explainer)")" = true ]
ck ':previous is the old version' [ "$(docker image inspect -f '{{.Id}}' lwa-uptest-backend:previous)" = "$OLD_ID" ]
ck 'no rows lost' [ "$(counts)" = "$BEFORE" ]
ck 'the app answers' answers
# The new version must take a big file without any change to the self-hoster's compose.yaml or nginx.
book=$(python3 -I tests/update/big-file.py http://127.0.0.1:8094 "$tok" 2>&1); bookcode=$?; show "$bookcode" 0 "$book"
ck 'a 95 MB book is taken and read, with the old settings files' [ "$bookcode" = 0 ]
ck 'only the newest 5 update backups are kept' [ "$(find "$BACKUP_DIR/before-update" -name 'db-*.sql.gz' | wc -l)" = 5 ]
ck "this update's backup is among them" [ -n "$(find "$BACKUP_DIR/before-update" -name 'db-*.sql.gz' ! -name 'db-2020*')" ]
ck 'only the newest 3 rollback tags are kept' [ "$(docker images --format '{{.Tag}}' lwa-uptest-backend | grep -c '^before-')" = 3 ]
ck "this update's rollback tag is among them" [ -n "$(docker images --format '{{.Tag}}' lwa-uptest-backend | grep '^before-' | grep -v '^before-2020')" ]
ck 'the database container was left alone' [ "$(dca ps -q db)" = "$DB_ID" ]
no_leftovers() { [ -z "$(docker ps -aq --filter name=lwa-rehearse)" ] && [ -z "$(docker volume ls -q --filter name=lwa-rehearse)" ]; }
ck 'no rehearsal leftovers' no_leftovers
echo '--- (f) the update adds the file reader to a folder from before it'
ck 'it says it added the reader' has "$out" 'Added the file reader to compose.yaml'
ck 'compose.yaml now has the reader' bash -c "docker compose --project-directory '$APP' config --services 2>/dev/null | grep -qx reader"
rb=$(find "$BACKUP_DIR" -maxdepth 1 -name 'compose.yaml.before-reader-*' | head -1)
ck 'the old compose.yaml is backed up' [ -n "$rb" ]
ck 'the backup is the old file exactly' cmp -s "$rb" "$T/compose.orig"
READER_ID=$(running_id reader)
reader_new() { [ -n "$READER_ID" ] && [ "$(docker image inspect -f '{{.Id}}' lwa-uptest-reader:latest 2>/dev/null)" = "$READER_ID" ]; }
ck 'the reader runs, from its new image' reader_new
upload() { # a PDF through /api/materials: its page count, or the error
  base64 -w0 "$T/two.pdf" | python3 -I -c 'import json,sys; print(json.dumps({"name":"slides.pdf","data":sys.stdin.read()}))' \
    | curl -s -H 'Content-Type: application/json' -H "Authorization: Bearer $tok" --data-binary @- http://127.0.0.1:8094/api/materials \
    | python3 -I -c 'import json,sys; d=json.load(sys.stdin); print(d.get("pages", d.get("message")))'
}
python3 -I tests/reader/slow-pdf.py "$T/two.pdf" 2
ck 'a PDF upload works through the reader' [ "$(upload)" = 2 ]
[ -n "$ONEOFF" ] && docker rm -f "$ONEOFF" >/dev/null 2>&1

echo '--- (c) a broken release switches back on its own'
# A clone whose backend exits as it starts; it carries this checkout's scripts, committed or not.
git clone -q "$REPO" "$T/broken" && cp scripts/update.sh scripts/update-lib.sh scripts/rollback.sh "$T/broken/scripts/" \
  && sed -i "1i if (process.env.PORT) { console.error('broken on purpose'); process.exit(3); } // builds, then exits at start" "$T/broken/backend/server.ts" \
  && echo '# changed on purpose' >> "$T/broken/compose.yaml" && git -C "$T/broken" add -A && git -C "$T/broken" -c user.name=t -c user.email=t@example.invalid commit -qm 'broken on purpose'
out=$("$T/broken/scripts/update.sh" --app-dir "$APP" --yes 2>&1); code=$?; all+=$out; show "$code" 2 "$out"
ck 'reports a rollback' [ "$code" = 2 ]
ck 'says it switched back' has "$out" 'switched back'
ck "shows the failed version's own log" has "$out" 'broken on purpose'
ck 'warns that compose.yaml changed' has "$out" 'compose.yaml changed'
ck 'the working version runs again' [ "$(running_id backend)" = "$NEW_ID" ]
ck 'the unchanged explainer was not rebuilt' has "$out" 'Kept explainer as it is'
ck 'and still runs the same image' [ "$(running_id explainer)" = "$NEW_EX" ]
ck ':previous still means the version before it' [ "$(docker image inspect -f '{{.Id}}' lwa-uptest-backend:previous)" = "$OLD_ID" ]
ck 'the app answers after the rollback' answers
ck 'no rows lost after the rollback' [ "$(counts)" = "$BEFORE" ]

echo '--- (d) rollback.sh goes back one version, even with the database stopped'
echo '# my own line, added after the update' >> "$APP/compose.yaml"
dca stop db >/dev/null 2>&1
out=$(scripts/rollback.sh --app-dir "$APP" --yes 2>&1); code=$?; all+=$out; show "$code" 0 "$out"
ck 'rollback succeeds' [ "$code" = 0 ]
ck 'it says what it goes back to' has "$out" 'Going back to'
ck 'the old version runs' [ "$(running_id backend)" = "$OLD_ID" ]
ck 'the explainer goes back too' [ "$(running_id explainer)" = "$OLD_EX" ]
ck 'the app answers on the old version' answers
ck 'it says the database was not changed' has "$out" 'database was not changed'
no_reader() { [ -z "$(docker ps -aq --filter label=com.docker.compose.project=lwa-uptest --filter label=com.docker.compose.service=reader)" ]; }
ck 'the reader is gone' no_reader
ck 'compose.yaml is the old one again' cmp -s "$APP/compose.yaml" "$T/compose.orig"
ck 'it says where the compose.yaml it replaced is kept' has "$out" "kept as $BACKUP_DIR/compose.yaml.with-reader-for-"
ck 'and that one has the change made after the update' grep -q '^# my own line, added after the update$' "$BACKUP_DIR"/compose.yaml.with-reader-for-*

echo '--- (d2) forward again, then a release that leaves the explainer alone'
dca up -d --wait db >/dev/null 2>&1
echo '# my own line, added while back' >> "$APP/compose.yaml"
out=$(scripts/rollback.sh --app-dir "$APP" --yes 2>&1); code=$?; all+=$out; show "$code" 0 "$out"
ck 'rollback again goes forward' [ "$(running_id backend)" = "$NEW_ID" ]
ck 'with the compose.yaml it had, changes and all' grep -q '^# my own line, added after the update$' "$APP/compose.yaml"
ck 'it says where the compose.yaml it replaced is kept' has "$out" "kept as $BACKUP_DIR/compose.yaml.before-reader-"
kept_while_back() { grep -lx '# my own line, added while back' "$BACKUP_DIR"/compose.yaml.before-reader-* | grep -q .; }
ck 'and that one has the change made while back' kept_while_back
ck 'with the explainer' [ "$(running_id explainer)" = "$NEW_EX" ]
ck 'and the reader again' [ "$(running_id reader)" = "$READER_ID" ]
ck 'and a PDF upload works again' [ "$(upload)" = 2 ]
cp "$APP/compose.yaml" "$T/compose.with-reader"
git clone -q "$REPO" "$T/good" && cp scripts/update.sh scripts/update-lib.sh scripts/rollback.sh "$T/good/scripts/" \
  && echo '// a harmless change' >> "$T/good/backend/server.ts" && git -C "$T/good" add -A \
  && git -C "$T/good" -c user.name=t -c user.email=t@example.invalid commit -qm 'harmless change'
out=$("$T/good/scripts/update.sh" --app-dir "$APP" --yes 2>&1); code=$?; all+=$out; show "$code" 0 "$out"
ck 'the release updates' [ "$code" = 0 ]
ck 'a compose.yaml that has the reader is left exactly as it was' cmp -s "$APP/compose.yaml" "$T/compose.with-reader"
rebuilt() { [ -n "$(running_id reader)" ] && [ "$(running_id reader)" != "$READER_ID" ]; }
ck 'the reader was rebuilt with it' rebuilt
ck 'the explainer is kept as it is' [ "$(running_id explainer)" = "$NEW_EX" ]
ck 'and has no :previous left to go back to' [ -z "$(docker images -q lwa-uptest-explainer:previous)" ]
out=$(scripts/rollback.sh --app-dir "$APP" --yes 2>&1); code=$?; all+=$out; show "$code" 0 "$out"
ck 'rollback goes back one release' [ "$(running_id backend)" = "$NEW_ID" ]
ck 'and leaves the explainer alone' [ "$(running_id explainer)" = "$NEW_EX" ]
ck 'the reader goes back one release too' [ "$(running_id reader)" = "$READER_ID" ]

echo '--- (f2-f4) adding the reader to other compose files'
add() { bash -c '. scripts/update-lib.sh; REF_[reader]=lwa-uptest-reader:latest; add_reader_to_compose "$1" "$2"' _ "$@"; }
mkdir -p "$T/f2" "$T/f3" "$T/f4" "$T/fb"
cp "$T/compose.with-reader" "$T/f2/compose.yaml"
out=$(add "$T/f2/compose.yaml" "$T/fb" 2>&1); code=$?
ck '(f2) a reader already there: nothing to do' [ "$code:$(grep -c already <<<"$out")" = 0:1 ]
ck '(f2) and the file is unchanged' cmp -s "$T/f2/compose.yaml" "$T/compose.with-reader"
sed 's/^  backend:$/  api:/' "$T/compose.orig" > "$T/f3/compose.yaml"; cp "$T/f3/compose.yaml" "$T/f3.before"
out=$(add "$T/f3/compose.yaml" "$T/fb" 2>&1); code=$?
ck '(f3) no backend service: it refuses' [ "$code" = 1 ]
ck '(f3) and changes nothing' cmp -s "$T/f3/compose.yaml" "$T/f3.before"
ck '(f3) and keeps no backup' [ -z "$(ls -A "$T/fb")" ]
ck '(f3) and says what to add by hand' has "$out" 'READER_URL: http://reader:8882'
cat > "$T/f4/compose.yaml" <<'YAML'
# My own app, with my own notes.
name: lwa-mine
services:
  db:
    image: mysql:8.4 # pinned on purpose
  backend:
    image: lwa-mine-backend:latest
    environment:
      - PORT=4000  # the api port
    networks:
      default: {}
      metrics: {}
  frontend:
    image: lwa-mine-frontend:latest
networks:
  metrics:  # for my own monitoring
    external: true
YAML
out=$(add "$T/f4/compose.yaml" "$T/fb" 2>&1); code=$?
f4=$(cat "$T/f4/compose.yaml")
ck '(f4) a hand-written file gets the reader' [ "$code:$(docker compose -f "$T/f4/compose.yaml" config --services 2>/dev/null | grep -cx reader)" = 0:1 ]
ck '(f4) its comments stay' [ "$(grep -cE '# (My own app, with my own notes\.|pinned on purpose|for my own monitoring|the api port)$' <<<"$f4")" = 4 ]
ck '(f4) its own network is untouched' bash -c "docker compose -f '$T/f4/compose.yaml' config --format json 2>/dev/null | python3 -I -c 'import json,sys; c=json.load(sys.stdin); n=c[\"networks\"]; b=c[\"services\"][\"backend\"]; print(\"ok\" if n[\"metrics\"].get(\"external\") and n[\"files\"].get(\"internal\") and set(b[\"networks\"]) == {\"default\", \"metrics\", \"files\"} and \"PORT=4000\" not in b[\"environment\"] and b[\"environment\"][\"READER_URL\"] == \"http://reader:8882\" and b[\"environment\"][\"PORT\"] == \"4000\" else c)' | grep -qx ok"

echo '--- (f5-f8) names already taken, and readers already there'
mkdir -p "$T/f5" "$T/f6" "$T/f7" "$T/f8" "$T/fb5"
cat > "$T/f5/compose.yaml" <<'YAML'
services:
  backend:
    image: lwa-mine-backend:latest
  share:
    image: lwa-mine-share:latest
    networks: [files]
networks:
  files:  # my own file share
    external: true
YAML
cp "$T/f5/compose.yaml" "$T/f5.before"
out=$(add "$T/f5/compose.yaml" "$T/fb5" 2>&1); code=$?
ck '(f5) a network of its own called "files": it refuses' [ "$code" = 1 ]
ck '(f5) and changes nothing' cmp -s "$T/f5/compose.yaml" "$T/f5.before"
ck '(f5) and keeps no backup' [ -z "$(ls -A "$T/fb5")" ]
ck '(f5) and says the name is taken' has "$out" 'a network called "files"'
cat > "$T/f6/compose.yaml" <<'YAML'
services:
  backend:
    image: lwa-mine-backend:latest
    environment: [PORT=4000]
  reader:  # my feed reader
    image: lwa-mine-feeds:latest
YAML
cp "$T/f6/compose.yaml" "$T/f6.before"
out=$(add "$T/f6/compose.yaml" "$T/fb5" 2>&1); code=$?
ck '(f6) a service of its own called "reader": it refuses' [ "$code" = 1 ]
not_ours() { ! grep -q 'already has the file reader' <<<"$out"; }
ck '(f6) and does not take it for the file reader' not_ours
ck '(f6) and changes nothing' cmp -s "$T/f6/compose.yaml" "$T/f6.before"
ck '(f6) and says the name is taken' has "$out" 'a service called "reader"'
cp compose.yaml "$T/f7/compose.yaml"
out=$(add "$T/f7/compose.yaml" "$T/fb5" 2>&1); code=$?
ck '(f7) the compose.yaml the app ships with has the reader' [ "$code:$(grep -c already <<<"$out")" = 0:1 ]
cat > "$T/f8/compose.yaml" <<'YAML'
services:
  backend:
    image: lwa-mine-backend:latest
    environment:
      - READER_URL=http://reader:8882
  reader:
    image: lwa-mine-reader:latest
YAML
out=$(add "$T/f8/compose.yaml" "$T/fb5" 2>&1); code=$?
ck '(f8) READER_URL in a list counts too' [ "$code:$(grep -c already <<<"$out")" = 0:1 ]

echo '--- (e) secrets'
ck 'no secret is printed' bash -c "! grep -qF -e '$PASSWORD' -e '$SECRET' <<<\"\$0\"" "$all"

echo "UPDATE FAILED $bad"
[ "$bad" = 0 ]
