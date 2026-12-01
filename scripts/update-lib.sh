# shellcheck shell=bash disable=SC2034 # the variables here are used by the scripts that source this file
# Shared by update.sh and rollback.sh: the app folder, the images it runs, row counts, and waiting for it to answer.
# Nothing here prints a value from .env.

REPO=$(cd "$(dirname "$0")/.." && pwd)
APP_DIR=$REPO
REF=HEAD
YES=
SERVICES=(backend frontend)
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
}

# The image each service's container was made from: its name:tag and its id. With "running", the containers must
# also be up; without, a stopped or restarting container still counts (rollback needs that).
read_images() {
  local s cid r
  for s in "${SERVICES[@]}"; do
    cid=$(dca ps -a -q "$s" 2>/dev/null | head -1)
    [ -n "$cid" ] || return 1
    if [ "${1:-}" = running ] && [ "$(docker inspect -f '{{.State.Running}}' "$cid")" != true ]; then return 1; fi
    r=$(docker inspect -f '{{.Config.Image}}' "$cid")
    [[ ${r##*/} == *:* ]] || r=$r:latest
    REF_[$s]=$r; BASE_[$s]=${r%:*}
    ID_[$s]=$(docker inspect -f '{{.Image}}' "$cid")
  done
}

app_url() {
  local p; p=$(dca port frontend 80 2>/dev/null | head -1)
  [ -n "$p" ] && printf 'http://%s' "${p/0.0.0.0/127.0.0.1}"
}
wait_for_app() { # url seconds
  local i
  for ((i = 0; i < ${2:-180}; i++)); do curl -sf -o /dev/null --max-time 5 "$1/api" && return 0; sleep 1; done
  return 1
}

# shellcheck disable=SC2016 # $MYSQL_PASSWORD is expanded inside the db container
sql() { dca exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -N -e "$0"' "$1" 2>/dev/null; }
count_rows() { local t; for t in "${TABLES[@]}"; do printf '%s=%s ' "$t" "$(sql "SELECT COUNT(*) FROM $t" || echo -)"; done; }

confirm() {
  [ -n "$YES" ] && return 0
  [ -t 0 ] || stop "add --yes to go ahead without being asked"
  local a; read -r -p "$1 [y/N] " a
  [[ $a == [yY]* ]] || stop "you said no"
}

backup_restore_hint() {
  local f
  # shellcheck disable=SC2012 # backup names are always db-DATE-before-update.sql.gz
  f=$(ls -1t "${BACKUP_DIR:-$HOME/learning-with-ai-backups}"/db-*-before-update.sql.gz 2>/dev/null | head -1)
  [ -n "$f" ] || return 0
  say "If you need the data exactly as it was before the update, restore that backup (this replaces everything"
  say "saved since then):"
  # shellcheck disable=SC2016 # shown to the reader as it should be typed
  say "  gunzip -c $f | docker compose --project-directory $APP_DIR exec -T db sh -c 'MYSQL_PWD=\"\$MYSQL_PASSWORD\" mysql -h127.0.0.1 -ulearning learning_ai_db'"
}
