# shellcheck shell=bash disable=SC2034 # the variables here are used by the scripts that source this file
# Shared by update.sh and rollback.sh: the app folder, the images it runs, row counts, and waiting for it to answer.
# Nothing here prints a value from .env.
if [ "${BASH_VERSINFO[0]:-0}" -lt 4 ]; then
  echo "This script needs bash 4 or newer (macOS ships bash 3: install a newer one, e.g. with Homebrew)."; exit 1
fi

REPO=$(cd "$(dirname "$0")/.." && pwd)
APP_DIR=$REPO
REF=HEAD
YES=
SERVICES=(backend frontend reader)
NEW_reader= # set when the app has no reader yet (a folder from before it): this update adds it
EXTRAS=(tts depth explainer) # optional services: updated too when the app runs them
# Build choices kept from the running image: voices built for an NVIDIA card stay built for it.
KEEP_ARGS=(TORCH_INDEX DEVICE)
TABLES=(users learning_plans plan_lessons lesson_progress quiz_progress notes transcripts)
declare -A REF_ ID_ BASE_

say() { printf '%s\n' "$*"; }
step() { printf '\n%s\n' "$*"; }
stop() { printf '\nStopped: %s\nNothing was changed.\n' "$1"; exit 1; }
dca() { docker compose --project-directory "$APP_DIR" "$@"; }

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --app-dir) APP_DIR=$(cd "${2:?--app-dir needs a folder}" && pwd) || exit 1; shift 2 ;;
      --ref) REF=${2:?--ref needs a git ref}; shift 2 ;;
      --yes) YES=1; shift ;;
      -h|--help) sed -n '2,/^set /p' "$0" | sed -n 's/^# \{0,1\}//p'; exit 0 ;;
      *) say "Unknown option: $1 (see --help)"; exit 1 ;;
    esac
  done
  [ -f "$APP_DIR/compose.yaml" ] || stop "no compose.yaml in $APP_DIR"
  [ -n "$YES" ] || [ -t 0 ] || stop "add --yes to go ahead without being asked" # before any work, not after it
}

# Says what is wrong with Docker itself, which would otherwise look like an app that isn't running.
check_docker() {
  local error
  command -v docker > /dev/null || stop "the docker command was not found"
  error=$(docker version --format '{{.Server.Version}}' 2>&1 > /dev/null) && return 0
  case "$error" in
    *"permission denied"*) stop "the account $(id -un) isn't allowed to use Docker (add it to the docker group, then restart the computer)" ;;
    *) stop "Docker isn't running (${error%%$'\n'*})" ;;
  esac
}

# One update or rollback at a time per app folder. Where flock is missing (macOS), a lock folder does the same job.
LOCK_DIR=""
take_lock() {
  if command -v flock > /dev/null; then
    exec 9> "$APP_DIR/.update.lock" || stop "can't write $APP_DIR/.update.lock"
    flock -n 9 || stop "another update or rollback is already running for $APP_DIR"
  else
    mkdir "$APP_DIR/.update.lock.d" 2> /dev/null \
      || stop "another update or rollback is already running for $APP_DIR (if none is, remove the folder $APP_DIR/.update.lock.d)"
    LOCK_DIR=$APP_DIR/.update.lock.d
    trap release_lock EXIT
  fi
}
release_lock() { [ -n "$LOCK_DIR" ] && rmdir "$LOCK_DIR" 2> /dev/null; LOCK_DIR=""; }

# Runs a command in its own session, so a terminal's Ctrl+C or hang-up doesn't reach it.
detached() { if command -v setsid > /dev/null; then setsid -w "$@"; else "$@"; fi; }
# From here on every docker command runs in its own session too: the docker client stops on Ctrl+C even when this
# script ignores it, and a tag cut off half way through a switch would leave the app between versions.
# shellcheck disable=SC2329 # docker() is called by the scripts after shield_docker
shield_docker() { command -v setsid > /dev/null && docker() { setsid -w docker "$@"; }; return 0; }

# The service's own container (any state), never a one-off from 'docker compose run'.
container_of() {
  local c
  for c in $(dca ps -a -q "$1" 2>/dev/null); do
    [ "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.oneoff"}}' "$c")" = True ] && continue
    printf '%s' "$c"; return 0
  done
  return 1
}

# The image each service's container was made from: its name:tag and its id. With "running", the containers must
# also be up; without, a stopped or restarting container still counts (rollback needs that).
read_images() {
  local s cid r
  for s in "${SERVICES[@]}"; do
    if ! cid=$(container_of "$s"); then
      [ "$s" = reader ] && [ -n "${BASE_[backend]:-}" ] || return 1
      # The file reader came in a later version: it is new here, named like the backend's image.
      NEW_reader=1; BASE_[reader]=${BASE_[backend]%-backend}-reader; REF_[reader]=${BASE_[reader]}:latest; ID_[reader]=
      continue
    fi
    if [ "${1:-}" = running ] && [ "$(docker inspect -f '{{.State.Running}}' "$cid")" != true ]; then return 1; fi
    r=$(docker inspect -f '{{.Config.Image}}' "$cid")
    [[ $r == *@sha256:* ]] && stop "$s runs an image pinned by digest ($r); this script updates tagged images only"
    [[ ${r##*/} == *:* ]] || r=$r:latest
    REF_[$s]=$r; BASE_[$s]=${r%:*}
    ID_[$s]=$(docker inspect -f '{{.Image}}' "$cid")
  done
}

# Adds each optional extra the app has a container for to SERVICES (with "running": only those that are up).
add_extras() {
  local e cid
  for e in "${EXTRAS[@]}"; do
    cid=$(container_of "$e") || continue
    if [ "${1:-}" = running ] && [ "$(docker inspect -f '{{.State.Running}}' "$cid")" != true ]; then continue; fi
    SERVICES+=("$e")
  done
}
is_extra() { local e; for e in "${EXTRAS[@]}"; do [ "$e" = "$1" ] && return 0; done; return 1; }

# The KEEP_ARGS an image was built with, as NAME=value lines (read from its build history). An old voices image's
# TORCH_INDEX becomes DEVICE=cuda when it was for the card, and nothing otherwise.
kept_args() {
  local a v
  for a in "${KEEP_ARGS[@]}"; do
    v=$(docker history --no-trunc --format '{{.CreatedBy}}' "$1" 2>/dev/null | grep -E '^(RUN )?\|[0-9]+ ' \
      | grep -oE "(^| )$a=[^ ]+" | head -1 | sed 's/^ //')
    # The Python voices service chose the card with a CUDA wheel index; the Rust one is DEVICE=cuda.
    case $v in TORCH_INDEX=*/cu*) v=DEVICE=cuda ;; TORCH_INDEX=*) v= ;; esac
    [ -n "$v" ] && printf '%s\n' "$v"
  done | sort -u
  return 0
}

app_url() {
  local p; p=$(dca port frontend 80 2>/dev/null | head -1)
  [ -n "$p" ] && printf 'http://%s' "${p/0.0.0.0/127.0.0.1}"
}
wait_for_app() { # url seconds: a real deadline, however slow each try is
  local end=$((SECONDS + ${2:-180}))
  while [ "$SECONDS" -lt "$end" ]; do curl -sf -o /dev/null --max-time 5 "$1/api" && return 0; sleep 1; done
  return 1
}

# shellcheck disable=SC2016 # $MYSQL_PASSWORD is expanded inside the db container
sql() { dca exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -N -e "$0"' "$1" 2>/dev/null; }
count_rows() { local t; for t in "${TABLES[@]}"; do printf '%s=%s ' "$t" "$(sql "SELECT COUNT(*) FROM $t" || echo -)"; done; }

confirm() {
  [ -n "$YES" ] && return 0
  local a; read -r -p "$1 [y/N] " a
  [[ $a == [yY]* ]] || stop "you said no"
}

backup_restore_hint() { # [backup file]: this update's, or else the newest one
  local f=${1:-}
  # shellcheck disable=SC2012 # backup names are always db-DATE.sql.gz
  [ -n "$f" ] || f=$(ls -1t "${BACKUP_DIR:-$HOME/learning-with-ai-backups}"/before-update/db-*.sql.gz 2>/dev/null | head -1)
  [ -n "$f" ] || return 0
  local q_f q_app; q_f=$(printf '%q' "$f"); q_app=$(printf '%q' "$APP_DIR")
  say "If you need the data exactly as it was before the update, restore that backup (this replaces everything"
  say "saved since then):"
  # shellcheck disable=SC2016 # shown to the reader as it should be typed
  say "  gunzip -c $q_f | docker compose --project-directory $q_app exec -T db sh -c 'MYSQL_PWD=\"\$MYSQL_PASSWORD\" mysql --max_allowed_packet=128M -h127.0.0.1 -ulearning learning_ai_db'"
}

# --- The file reader, added to app folders from before it ---
# A throwaway yq (YAML-aware, keeps comments), pinned by digest.
YQ_IMAGE=mikefarah/yq@sha256:7834187596ad56fd5a81436114e0b0b9dd54c91bb43946d1f7145b2be5f9c3d2
# shellcheck disable=SC2016 # yq's own syntax
READER_EDIT='.services.reader = {"image": strenv(IMG), "restart": "unless-stopped", "networks": ["files"], "init": true,
    "read_only": true, "cap_drop": ["ALL"], "security_opt": ["no-new-privileges:true"], "mem_limit": "1536m"}
  | .services.reader.networks style="flow" | .services.reader.cap_drop style="flow" | .services.reader.security_opt style="flow"
  | .networks.files = {"internal": true}
  | .services.backend.networks |= (if . == null then ["default", "files"] elif tag == "!!seq" then . + ["files"] else . + {"files": {}} end)
  | .services.backend.environment |= (if tag == "!!seq" then . + ["READER_URL=http://reader:8882"] else . + {"READER_URL": "http://reader:8882"} end)'

reader_by_hand() {
  say "The file reader could not be added to $1 on its own. Add this by hand, then run the update again:"
  say "  services:"
  say "    reader:"
  say "      image: ${REF_[reader]}"
  say "      restart: unless-stopped"
  say "      networks: [files]"
  say "      init: true"
  say "      read_only: true"
  say "      cap_drop: [ALL]"
  say "      security_opt: [\"no-new-privileges:true\"]"
  say "      mem_limit: 1536m"
  say "    backend:  # added to what it has"
  say "      environment:"
  say "        READER_URL: http://reader:8882"
  say "      networks: [default, files]  # and the networks it is on already"
  say "  networks:"
  say "    files:"
  say "      internal: true"
}

# FILE WHAT [MORE]: the file reader needs that name, and the app's own compose.yaml uses it. Nothing is changed.
reader_name_taken() {
  say "The file reader could not be added to $1: it already has $2 of its own, and the file reader needs that name."
  say "Rename yours, then run the update again.${3:+ $3}"
}

# FILE BACKUP_DIR [PROJECT_DIR]: adds the reader service (image REF_[reader]), its internal "files" network, and that
# network and READER_URL on the backend. Checked with docker compose (in PROJECT_DIR, default FILE's folder) before
# it replaces FILE; the old file is kept as BACKUP_DIR/compose.yaml.before-reader-<time>. 0: added, or already there.
# 1: nothing changed, and what to do by hand is printed (also when FILE has its own "reader" service or "files"
# network: those are never changed).
add_reader_to_compose() {
  local f=$1 dir=$2 pd=${3:-$(dirname "$1")} has new stamp
  # A reader service counts as the file reader only with READER_URL on the backend (as every compose.yaml that has
  # the file reader does): another service of that name is someone's own. So is a "files" network already there.
  # shellcheck disable=SC2016 # yq's own syntax
  has=$(docker run --rm -i "$YQ_IMAGE" eval '[(.services | has("reader")), (.services | has("backend")),
      ((.networks // {}) | has("files")),
      (.services.backend.environment | if tag == "!!map" then has("READER_URL")
        elif tag == "!!seq" then any_c(tag == "!!str" and test("^READER_URL(=|$)")) else false end)] | join(" ")' - < "$f" 2>/dev/null)
  case $has in
    "true true "*" true") say "compose.yaml already has the file reader."; return 0 ;;
    "true "*) reader_name_taken "$f" 'a service called "reader"' \
      "If yours is the file reader, add READER_URL: http://reader:8882 to the backend's environment instead."; return 1 ;;
    "false true true "*) reader_name_taken "$f" 'a network called "files"'; return 1 ;;
    "false true false "*) ;;
    *) reader_by_hand "$f"; return 1 ;;
  esac
  new=$f.reader-new
  if cp -p "$f" "$new" && docker run --rm -i -e IMG="${REF_[reader]}" "$YQ_IMAGE" eval "$READER_EDIT" - < "$f" > "$new" 2>/dev/null \
    && docker compose --project-directory "$pd" -f "$new" config -q > /dev/null 2>&1; then
    stamp=$(date +%Y%m%d-%H%M%S)
    if mkdir -p "$dir" && cp -p "$f" "$dir/compose.yaml.before-reader-$stamp" && mv "$new" "$f"; then
      say "Added the file reader to compose.yaml (the old one is kept as $dir/compose.yaml.before-reader-$stamp)."
      return 0
    fi
  fi
  rm -f "$new"
  reader_by_hand "$f"; return 1
}
