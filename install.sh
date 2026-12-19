#!/usr/bin/env sh
# Install Learning with AI in one command:
#   curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh
#
# It checks this computer first (git, Docker, your access to Docker, disk space, the port), offers to fix what is
# missing, and asks before it changes anything. Safe to run again: it carries on where it stopped.
#
# Options (pass after "sh -s --" when piping from curl):
#   --dir PATH    Install folder (default: ~/learning-with-ai)
#   --all         Turn on every optional extra below
#   --tts         Turn on Kokoro natural voices for Listen (~850 MB local speech image)
#   --depth       Turn on the 3D Depth Explorer for lesson pictures (~200 MB)
#   --explainer   Turn on narrated explainer videos (~750 MB)
#   --no-tts, --no-depth, --no-explainer   Leave that extra off
#   --updater     Set up "Update now" on the Admin page: a small service on this computer (Linux
#                 with systemd). Unattended, it stays off unless you add this
#   --no-updater  Leave "Update now" off, without asking
#   --port N      Port of the app on this computer (default: 8095)
#   --check       Only check that this computer is ready; change nothing
#   --yes, -y     Accept defaults without asking (extras stay off unless named). Never changes
#                 this computer's own setup, unless you add --setup-docker
#   --setup-docker  Install and start Docker, and allow your account to use it, without asking
#   --build       Build every part on this computer instead of downloading ready-made ones
#   --plain       Simple text: no colours, menus or animation
#   --no-start    Clone and create .env, but don't build or start Docker yet
#   --repo URL    Git repository to clone
#   --ref REF     Branch or tag to clone
#   -h, --help    Show this message
set -eu

RAW_URL=https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh

usage() {
  cat <<EOF
Install Learning with AI.

Usage:
  curl -fsSL $RAW_URL | sh
  curl -fsSL $RAW_URL | sh -s -- [options]

Options:
  --dir PATH    Install folder (default: ~/learning-with-ai)
  --all         Turn on every optional extra below
  --tts         Turn on Kokoro natural voices for Listen (~850 MB local speech image)
  --depth       Turn on the 3D Depth Explorer for lesson pictures (~200 MB)
  --explainer   Turn on narrated explainer videos (~750 MB)
  --no-tts, --no-depth, --no-explainer   Leave that extra off
  --updater     Set up "Update now" on the Admin page: a small service on this computer (Linux
                with systemd). Unattended, it stays off unless you add this
  --no-updater  Leave "Update now" off, without asking
  --port N      Port of the app on this computer (default: 8095)
  --check       Only check that this computer is ready; change nothing
  --yes, -y     Accept defaults without asking (extras stay off unless named). Never changes
                this computer's own setup, unless you add --setup-docker
  --setup-docker  Install and start Docker, and allow your account to use it, without asking
  --build       Build every part on this computer instead of downloading ready-made ones
  --plain       Simple text: no colours, menus or animation
  --no-start    Clone and create .env, but don't build or start Docker yet
  --repo URL    Git repository to clone
  --ref REF     Branch or tag to clone
  -h, --help    Show this message
EOF
}

# ---------- What you see ----------

setup_ui() {
  RICH="" UTF8="" B="" D="" A="" G="" R="" Y="" N="" TILE="" EDGE="" TRACK="" COLOURS=0
  if [ -t 1 ] && [ "${TERM:-dumb}" != dumb ] && [ -z "$PLAIN" ]; then RICH=1; fi
  case "${LC_ALL:-${LC_CTYPE:-${LANG:-}}}" in *[Uu][Tt][Ff]8*|*[Uu][Tt][Ff]-8*) [ -z "$RICH" ] || UTF8=1 ;; esac
  [ "${TERM:-}" != linux ] || UTF8="" # the bare console's font lacks most of these signs
  esc=$(printf '\033')
  if [ -n "$RICH" ] && [ -z "${NO_COLOR:-}" ]; then
    B="${esc}[1m" D="${esc}[2m" G="${esc}[32m" R="${esc}[31m" Y="${esc}[33m" N="${esc}[0m"
    # The app's own blue, as close as this terminal can show it. TILE and EDGE draw the logo.
    case "${COLORTERM:-}:${TERM:-}" in
      truecolor:*|24bit:*) COLOURS=3 A="${esc}[38;2;96;165;250m" TRACK="${esc}[38;2;71;80;95m"
        TILE="${esc}[48;2;0;113;237m${esc}[38;2;255;255;255m" EDGE="${esc}[38;2;0;113;237m" ;;
      *256*) COLOURS=2 A="${esc}[38;5;75m" TRACK="${esc}[38;5;240m" TILE="${esc}[48;5;33m${esc}[38;5;231m" EDGE="${esc}[38;5;33m" ;;
      *) COLOURS=1 A="${esc}[36m" TRACK=$D TILE="${esc}[44m${esc}[37m" EDGE="${esc}[34m" ;;
    esac
  fi
  if [ -n "$UTF8" ]; then
    OK="✓" BAD="✗" WARN="!" DOT="•" ON="━━●" OFF="●━━" POINT="❯" HERE="●" LATER="○" BAR="━" REST="━"
    H="─" V="│" TL="╭" TR="╮" BL="╰" BR="╯" ML="├" MR="┤"
  else
    OK="ok" BAD="x" WARN="!" DOT="-" ON="[x]" OFF="[ ]" POINT=">" HERE="*" LATER="." BAR="#" REST="-"
    H="-" V="|" TL="+" TR="+" BL="+" BR="+" ML="+" MR="+"
  fi
  COLS=$( (stty size < /dev/tty) 2>/dev/null | cut -d' ' -f2) || COLS=""
  case "$COLS" in ''|0|*[!0-9]*) COLS=80 ;; esac
  CARDS=""
  if [ -n "$RICH" ] && [ "$COLS" -ge 68 ]; then CARDS=1; fi
}

say() { printf '%s\n' "$*"; }
line() { printf '  %s\n' "$*"; }
good() { printf '  %s%s%s %s\n' "$G" "$OK" "$N" "$*"; }
bad() { printf '  %s%s%s %s\n' "$R" "$BAD" "$N" "$*"; }
warn() { printf '  %s%s%s %s\n' "$Y" "$WARN" "$N" "$*"; }
note() { printf '    %s%s%s\n' "$D" "$*" "$N"; }
command_line() { printf '      %s%s%s\n' "$A" "$*" "$N"; }
repeat() { # text, times
  made="" i=0
  while [ "$i" -lt "$2" ]; do made="$made$1"; i=$((i + 1)); done
  printf '%s' "$made"
}

# A card: a frame around some rows. On a narrow or simple terminal only the rows are left.
INSIDE=60
card_edge() { # left corner, right corner
  [ -n "$CARDS" ] || return 0
  printf '  %s%s%s%s%s\n' "$TRACK" "$1" "$(repeat "$H" "$INSIDE")" "$2" "$N"
}
card_top() { card_edge "$TL" "$TR"; }
card_split() { card_edge "$ML" "$MR"; }
card_end() { card_edge "$BL" "$BR"; }
card_row() { # text as shown, how many characters of it are visible
  if [ -z "$CARDS" ]; then printf '  %s\033[K\n' "$1"; return; fi
  room=$((INSIDE - 2 - $2))
  if [ "$room" -lt 0 ]; then printf '  %s%s%s  %s\n' "$TRACK" "$V" "$N" "$1" # too long to frame
  else printf '  %s%s%s  %s%*s%s%s%s\n' "$TRACK" "$V" "$N" "$1" "$room" '' "$TRACK" "$V" "$N"; fi
}
card_gap() { [ -z "$CARDS" ] || card_row "" 0; }
fact() { # name, value, style of the value
  if [ -n "$RICH" ]; then card_row "$D$(printf '%-12s' "$1")$N${3:-}$2$N" $((12 + ${#2}))
  else printf '  %-12s%s\n' "$1" "$2"; fi
}

trail() { # the number of the step we are at: done steps are ticked, later ones are faint
  n=0
  printf '  '
  for name in Check Choose Download Start; do
    n=$((n + 1))
    if [ "$n" -gt 1 ]; then
      if [ "$n" -le "$1" ]; then printf ' %s%s%s ' "$A" "$(repeat "$BAR" 4)" "$N"; else printf ' %s%s%s ' "$TRACK" "$(repeat "$REST" 4)" "$N"; fi
    fi
    if [ "$n" -lt "$1" ]; then printf '%s%s%s %s' "$A" "$OK" "$N" "$name"
    elif [ "$n" = "$1" ]; then printf '%s%s%s%s %s%s%s' "$A" "$B" "$HERE" "$N" "$B" "$name" "$N"
    else printf '%s%s %s%s' "$D" "$LATER" "$name" "$N"; fi
  done
  printf '\n\n'
}
step() { # number, title
  printf '\n'
  [ -z "$CARDS" ] || [ -n "$CHECK" ] || trail "$1"
  printf '  %s%s%s  %sStep %s of 4%s\n\n' "$B" "$2" "$N" "$D" "$1" "$N"
}
die() { printf '\n%sError:%s %s\n' "$R" "$N" "$1" >&2; exit 1; }

banner() {
  title="${B}Learning with AI$N"
  tagline="Your own learning studio, on your own computer."
  printf '\n'
  if [ -z "$CARDS" ] || [ -z "$UTF8" ] || [ -z "$TILE" ]; then
    printf '  %s\n  %s\n' "$A$title" "$tagline"
    return
  fi
  # The app's icon: white stairs on a blue tile.
  printf '  %s▟%s          %s▙%s\n' "$EDGE" "$TILE" "$N$EDGE" "$N"
  printf '  %s         ▄  %s\n' "$TILE" "$N"
  printf '  %s       ▄▄█  %s   %s\n' "$TILE" "$N" "$title"
  printf '  %s     ▄▄█    %s   %s%s%s\n' "$TILE" "$N" "$D" "$tagline" "$N"
  printf '  %s   ▄▄█      %s\n' "$TILE" "$N"
  printf '  %s▜%s          %s▛%s\n' "$EDGE" "$TILE" "$N$EDGE" "$N"
}

# Puts the terminal back as it was, however the installer ends.
TTY_STATE="" TASK_PID="" LOG="" KEEP_LOG="" SCRATCH=""
restore_tty() {
  [ -z "$TTY_STATE" ] || stty "$TTY_STATE" < /dev/tty 2>/dev/null || true
  TTY_STATE=""
  [ -z "${RICH:-}" ] || printf '\033[?25h'
}
stop_tree() { # a process and everything it started
  for child in $(ps -A -o pid= -o ppid= 2>/dev/null | awk -v p="$1" '$2 == p { print $1 }'); do stop_tree "$child"; done
  kill "$1" 2>/dev/null || { [ -z "$SUDO" ] || $SUDO -n kill "$1" 2>/dev/null; } || true
}
on_exit() {
  restore_tty
  [ -z "$SCRATCH" ] || rm -rf "$SCRATCH"
  [ -n "$KEEP_LOG" ] || [ -z "$LOG" ] || rm -f "$LOG"
}
on_stop() {
  [ -z "$TASK_PID" ] || stop_tree "$TASK_PID"
  restore_tty
  printf '\n\n  Stopped. Nothing is lost: run the installer again and it carries on from here.\n'
  exit 130
}

ask_yes() { # question, default (y or n)
  if [ "${2:-n}" = y ]; then hint="Y/n"; else hint="y/N"; fi
  printf '  %s%s%s [%s]: ' "$B" "$1" "$N" "$hint" > /dev/tty
  IFS= read -r reply < /dev/tty || reply=""
  case "$reply" in
    [Yy]|[Yy][Ee][Ss]) return 0 ;;
    '') [ "${2:-n}" = y ] ;;
    *) return 1 ;;
  esac
}

# Shows what would be run, and asks first. Unattended, only --setup-docker says yes.
may_fix() { # question, then the commands
  question=$1
  shift
  for each in "$@"; do command_line "$each"; done
  [ -z "$CHECK" ] || return 1
  if [ -n "$INTERACTIVE" ]; then ask_yes "$question" y; else [ -n "$SETUP_DOCKER" ]; fi
}

seconds() { date +%s; }
duration() { # seconds
  if [ "$1" -lt 60 ]; then printf '%ss' "$1"; else printf '%sm %02ds' $(($1 / 60)) $(($1 % 60)); fi
}

# What this task has written to the log so far.
task_log() { tail -c "+$((LOG_FROM + 1))" "$LOG" 2>/dev/null | tr '\r' '\n' | LC_ALL=C tr -cd '\n -~'; }

# The newest thing a build or start says it is doing.
activity() {
  task_log | tail -c 20000 | sed -n -e 's/^#[0-9]* \[\([^]]*\)\] \(.*\)/\1: \2/p' -e 's/^ *Container .*-\([a-z]*\)-[0-9]* \(.*\)/\1: \2/p' \
    -e 's/^ *Image \(.* Pulling\).*/\1/p' -e 's/^\(Downloading part .*\)/\1/p' | tail -n 1 | cut -c "1-$((COLS - 8))"
}

# How far the task is, in percent, counted from what Docker reports: layers downloaded, build steps done, and
# containers created, started and healthy. 0 when it says nothing that can be counted.
percent() {
  # shellcheck disable=SC2086 # a list of names
  task_log | awk -v parts="$(set -- $WANTED; echo $#)" '
    /^Downloading part / { part++; layers = got = 0; next }
    part && /^[0-9a-f]+: (Pulling fs layer|Already exists)/ { layers++ }
    part && /^[0-9a-f]+: (Pull complete|Already exists)/ { got++ }
    /^#[0-9]+ \[.* [0-9]+\/[0-9]+\]/ {
      name = $0; sub(/^#[0-9]+ \[/, "", name); sub(/\].*/, "", name)
      count = name; sub(/.*\//, "", count); sub(/ [0-9]+\/[0-9]+$/, "", name)
      if (!(name in stage)) { stage[name] = 1; all += count }
      counted[$1] = 1
    }
    /^#[0-9]+ (DONE|CACHED)/ && counted[$1] == 1 { counted[$1] = 2; done++ }
    $1 == "Container" {
      if (!($2 in at)) { at[$2] = 0; all += 3 }
      to = $3 == "Created" ? 1 : $3 == "Started" ? 2 : ($3 == "Healthy" || $3 == "Running") ? 3 : 0
      if (to > at[$2]) { done += to - at[$2]; at[$2] = to }
    }
    END {
      if (part) { done = part - 1 + (layers ? got / layers : 0); all = parts }
      p = all ? int(100 * done / all) : 0
      if (p > 99) p = 99
      print p
    }' 2>/dev/null
}

draw_bar() { # percent, or 0 for a light that runs along it. Sets DRAWN
  wide=$((COLS < 60 ? COLS - 16 : 44))
  DRAWN="" i=0 last="" lit=$(($1 * wide / 100)) head=$((tick % (wide + 12)))
  while [ "$i" -lt "$wide" ]; do
    if [ "$1" -gt 0 ]; then on=$((i < lit)); else on=$((i <= head && i > head - 12)); fi
    if [ "$on" = 0 ]; then
      [ "$last" = off ] || DRAWN="$DRAWN$TRACK"
      DRAWN="$DRAWN$REST" last=off
    elif [ "$COLOURS" = 3 ]; then # from the app's blue to a light cyan
      DRAWN="$DRAWN${esc}[38;2;$((37 + 66 * i / wide));$((99 + 133 * i / wide));$((235 + 14 * i / wide))m$BAR" last=on
    else
      [ "$last" = on ] || DRAWN="$DRAWN$A"
      DRAWN="$DRAWN$BAR" last=on
    fi
    i=$((i + 1))
  done
  DRAWN="$DRAWN$N"
  [ "$1" = 0 ] || DRAWN="$DRAWN  $1%"
}

# Runs a long command with a live line; everything it prints goes to the log.
run_task() { # label, command...
  label=$1
  shift
  began=$(seconds)
  LOG_FROM=$(($(wc -c < "$LOG")))
  if [ -z "$RICH" ]; then
    say "  $label..."
    rc_file="$SCRATCH/rc"
    { rc=0; "$@" < /dev/null 2>&1 || rc=$?; printf '%s' "$rc" > "$rc_file"; } | tee -a "$LOG"
    rc=$(cat "$rc_file")
  else
    "$@" >> "$LOG" 2>&1 < /dev/null &
    TASK_PID=$!
    printf '\033[?25l'
    tick=0 doing="" far=0
    while kill -0 "$TASK_PID" 2>/dev/null; do
      if [ -n "$UTF8" ]; then
        case $((tick % 10)) in 0) f=⠋ ;; 1) f=⠙ ;; 2) f=⠹ ;; 3) f=⠸ ;; 4) f=⠼ ;; 5) f=⠴ ;; 6) f=⠦ ;; 7) f=⠧ ;; 8) f=⠇ ;; *) f=⠏ ;; esac
      else
        case $((tick % 4)) in 0) f="|" ;; 1) f="/" ;; 2) f="-" ;; *) f="\\" ;; esac
      fi
      if [ $((tick % 10)) = 0 ]; then
        doing=$(activity)
        now=$(percent) || now=0
        [ "${now:-0}" -le "$far" ] || far=$now # never backwards, when Docker finds more to do
      fi
      draw_bar "$far"
      # Keeps sudo from asking for the password again in the middle of a long build.
      [ -z "$FRESH_GROUPS" ] || [ $((tick % 400)) -ne 399 ] || sudo -n -v 2>/dev/null || true
      printf '\r\033[K  %s%s%s %s %s%s%s\n\033[K    %s\n\033[K    %s%s%s\033[2A' "$A" "$f" "$N" "$label" "$D" "$(duration $(($(seconds) - began)))" "$N" "$DRAWN" "$D" "$doing" "$N"
      tick=$((tick + 1))
      sleep 0.12 2>/dev/null || sleep 1
    done
    rc=0
    wait "$TASK_PID" || rc=$?
    TASK_PID=""
    printf '\r\033[J\033[?25h'
  fi
  if [ "$rc" = 0 ]; then
    good "$label $D$(duration $(($(seconds) - began)))$N"
  elif [ -n "$MAY_FAIL" ]; then
    warn "$label: $MAY_FAIL"
  else
    bad "$label"
  fi
  return "$rc"
}

# Why a download, build or start failed, in plain words.
explain_failure() {
  tail_text=$(tail -n 60 "$LOG")
  if printf '%s' "$tail_text" | grep -qi 'no space left on device'; then
    line "This computer's disk is full. See what is left, and clear Docker's leftovers from earlier builds:"
    command_line "df -h"
    command_line "docker builder prune"
  elif printf '%s' "$tail_text" | grep -qi 'toomanyrequests\|rate limit'; then
    line "Docker's download site limits how much you can fetch. Wait an hour, or sign in with a free account:"
    command_line "docker login"
  elif printf '%s' "$tail_text" | grep -qi 'already allocated\|address already in use'; then
    line "Port $PORT was taken by another program. Run the installer again with another port, for example:"
    command_line "$RERUN --port 8096"
  elif printf '%s' "$tail_text" | grep -qi 'could not resolve\|temporary failure\|timed\{0,1\} \{0,1\}out\|connection refused\|connection reset\|network is unreachable\|failed to do request\|ENOTFOUND\|EAI_AGAIN'; then
    line "A download failed. Check the internet connection (and a VPN or proxy, if you use one), then try again."
  elif printf '%s' "$tail_text" | grep -qi 'unhealthy\|exited ('; then
    line "The app was built but didn't start properly. Its own log says why:"
    command_line "cd \"$INSTALL_DIR\" && docker compose logs --tail 40"
  else
    line "The last lines above say what went wrong. Trying again often helps."
  fi
}

log_tail() { tail -n 12 "$LOG" | tr -d '\r' | cut -c "1-$COLS" | sed 's/^/    | /'; }

# Runs a step, and on failure explains it and offers another try.
must() { # label, command...
  until run_task "$@"; do
    say ""
    log_tail
    say ""
    explain_failure
    say ""
    KEEP_LOG=1
    note "The full log: $LOG"
    if [ -n "$INTERACTIVE" ] && ask_yes "Try again?" y; then say ""; continue; fi
    line "Run this to carry on later. What is done already is kept:"
    command_line "$RERUN"
    exit 1
  done
  KEEP_LOG=""
}

# ---------- This computer ----------

has() { command -v "$1" > /dev/null 2>&1; }

# Docker, as this account. Right after joining the docker group this login doesn't know it yet; going through sudo
# as yourself picks it up, so you don't have to sign out halfway.
dk() {
  if [ -n "$FRESH_GROUPS" ]; then
    sudo -H -u "$ME" env BUILDKIT_PROGRESS=plain COMPOSE_PROJECT_NAME="$PROJECT" docker "$@"
  else
    BUILDKIT_PROGRESS=plain COMPOSE_PROJECT_NAME="$PROJECT" docker "$@"
  fi
}
compose() { dk compose --project-directory "$INSTALL_DIR" "$@"; }

get_sudo() { # asks for the password now, rather than in the middle of something
  [ -n "$SUDO" ] || return 0
  sudo -n true 2>/dev/null && return 0
  [ -n "$INTERACTIVE" ] || { note "sudo needs your password for this: run the installer without --yes."; return 1; }
  note "Your password is needed for this (it goes to sudo, not to the installer)."
  # shellcheck disable=SC2024 # sudo itself asks for the password there
  sudo -v < /dev/tty
}
can_be_admin() { [ "$(id -u)" = 0 ] || [ -n "$SUDO" ]; }
in_docker_group() { id -nG "$ME" 2>/dev/null | tr ' ' '\n' | grep -qx docker; }

docker_state() { # sets STATE to ok, missing, denied or down
  if ! has docker; then STATE=missing; return; fi
  if docker_error=$(dk version --format '{{.Server.Version}}' 2>&1 > /dev/null); then STATE=ok; return; fi
  case "$docker_error" in *"permission denied"*) STATE=denied ;; *) STATE=down ;; esac
}

name_system() {
  OS=$(uname -s)
  WSL=""
  case "$OS" in
    Darwin) SYSTEM="macOS $(sw_vers -productVersion 2>/dev/null || true)" ;;
    Linux)
      # shellcheck disable=SC1091
      SYSTEM=$( (. /etc/os-release && printf '%s' "${PRETTY_NAME:-$NAME}") 2>/dev/null || printf 'Linux')
      if grep -qi microsoft /proc/version 2>/dev/null; then WSL=1 SYSTEM="$SYSTEM on Windows"; fi
      ;;
    MINGW*|MSYS*|CYGWIN*) die "On Windows, run this inside WSL: https://learn.microsoft.com/windows/wsl/install" ;;
    *) SYSTEM=$OS ;;
  esac
}

install_packages() { # the right names for this system's package manager
  if has pacman; then $SUDO pacman -S --needed --noconfirm "$@"
  elif has apt-get; then $SUDO apt-get update -q && $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -q "$@"
  elif has dnf; then $SUDO dnf install -y "$@"
  elif has yum; then $SUDO yum install -y "$@"
  elif has zypper; then $SUDO zypper --non-interactive install "$@"
  elif has apk; then $SUDO apk add "$@"
  else return 1; fi
}
packages_command() { # the same, to show
  as=${SUDO:+$SUDO }
  if has pacman; then printf '%spacman -S --needed %s' "$as" "$*"
  elif has apt-get; then printf '%sapt-get install %s' "$as" "$*"
  elif has dnf; then printf '%sdnf install %s' "$as" "$*"
  elif has yum; then printf '%syum install %s' "$as" "$*"
  elif has zypper; then printf '%szypper install %s' "$as" "$*"
  elif has apk; then printf '%sapk add %s' "$as" "$*"
  fi
}

# Stops with what to do, or under --check notes it and goes on.
blocked() {
  PROBLEMS=$((PROBLEMS + 1))
  [ -z "$CHECK" ] || return 0
  say ""
  line "Then run this again. It carries on from here:"
  command_line "$RERUN"
  exit 1
}

check_git() {
  if has git; then good "Git"; return; fi
  bad "Git isn't installed"
  note "It downloads the app and its updates."
  if [ "$OS" = Darwin ]; then
    command_line "xcode-select --install"
    blocked
    return
  fi
  how=$(packages_command git)
  if [ -n "$how" ] && can_be_admin && may_fix "Install Git now?" "$how" && get_sudo && run_task "Installing Git" install_packages git && has git; then return; fi
  [ -n "$how" ] || note "Install it from https://git-scm.com/downloads"
  blocked
}

docker_from_script() { # Docker's own installer, for Debian, Ubuntu, Fedora and their relatives
  has curl || has wget || install_packages ca-certificates curl || return 1
  if has curl; then curl -fsSL https://get.docker.com -o "$SCRATCH/get-docker.sh"
  else wget -qO "$SCRATCH/get-docker.sh" https://get.docker.com; fi || return 1
  $SUDO sh "$SCRATCH/get-docker.sh"
}
install_docker() {
  if has pacman; then install_packages docker docker-compose docker-buildx
  elif has apk; then install_packages docker docker-cli-compose docker-cli-buildx
  elif has zypper; then install_packages docker docker-compose docker-buildx
  else docker_from_script; fi
}

start_docker() {
  if [ "$OS" = Darwin ]; then open -a Docker
  elif has systemctl && [ -d /run/systemd/system ]; then $SUDO systemctl enable --now docker
  elif has rc-service; then $SUDO rc-update add docker default; $SUDO rc-service docker start
  elif has service; then $SUDO service docker start
  else echo "No service manager was found to start Docker with."; return 1; fi || return 1
  tries=0
  while [ "$tries" -lt 60 ]; do # Docker Desktop takes a while
    docker_state
    case "$STATE" in ok|denied) return 0 ;; esac
    tries=$((tries + 1))
    sleep 2
  done
  return 1
}

check_docker() {
  docker_state
  if [ "$STATE" = missing ]; then
    bad "Docker isn't installed"
    note "Docker runs the app in its own space, apart from the rest of your computer."
    if [ "$OS" = Darwin ] || [ -n "$WSL" ]; then
      line "Install Docker Desktop, open it once, and wait until it says it is running:"
      command_line "https://docs.docker.com/get-started/get-docker/"
      [ -z "$WSL" ] || note "In its settings, turn on WSL integration for this Linux."
    elif can_be_admin && { has pacman || has apk || has zypper || has apt-get || has dnf || has yum; }; then
      if has pacman; then how=$(packages_command docker docker-compose docker-buildx)
      elif has apk; then how=$(packages_command docker docker-cli-compose docker-cli-buildx)
      elif has zypper; then how=$(packages_command docker docker-compose docker-buildx)
      else how="curl -fsSL https://get.docker.com | ${SUDO:+$SUDO }sh"; fi
      if may_fix "Install Docker now?" "$how" && get_sudo; then
        if run_task "Installing Docker" install_docker; then docker_state
        else
          log_tail
          if has pacman; then note "If packages weren't found, update the system first: sudo pacman -Syu"; fi
        fi
      fi
    else
      line "Install it, then come back:"
      command_line "https://docs.docker.com/engine/install/"
    fi
    if [ "$STATE" = missing ]; then blocked; return; fi
  fi
  good "Docker is installed"
  [ -z "$NO_START" ] || return 0

  if [ "$STATE" = down ]; then
    bad "Docker isn't running"
    if [ "$OS" = Darwin ]; then how="open -a Docker"
    elif has systemctl && [ -d /run/systemd/system ]; then how="${SUDO:+$SUDO }systemctl enable --now docker"
    elif has rc-service; then how="${SUDO:+$SUDO }rc-service docker start"
    else how="${SUDO:+$SUDO }service docker start"; fi
    if [ -n "$WSL" ]; then line "Open Docker Desktop on Windows, and wait until it says it is running."
    elif { [ "$OS" = Darwin ] || can_be_admin; } && may_fix "Start it now, and whenever this computer starts?" "$how" \
      && { [ "$OS" = Darwin ] || get_sudo; }; then
      run_task "Starting Docker" start_docker || log_tail
      docker_state
    fi
    if [ "$STATE" = down ]; then blocked; return; fi
  fi
  good "Docker is running"

  if [ "$STATE" = denied ]; then
    if ! in_docker_group; then
      bad "Your account ($ME) isn't allowed to use Docker"
      note "Joining the docker group fixes it. Only do this for an account you trust: access to"
      note "Docker is as powerful as administrator access."
      if can_be_admin && may_fix "Add $ME to the docker group now?" "${SUDO:+$SUDO }usermod -aG docker $ME" && get_sudo; then
        getent group docker > /dev/null 2>&1 || $SUDO groupadd docker || true
        if has usermod; then $SUDO usermod -aG docker "$ME" || true; else $SUDO addgroup "$ME" docker || true; fi
      fi
      if ! in_docker_group; then blocked; return; fi
    fi
    # In the group by now, but this login began before that.
    if [ -z "$CHECK" ] && has sudo && get_sudo; then
      FRESH_GROUPS=1
      docker_state
    fi
    if [ "$STATE" != ok ]; then
      bad "Your account joined the docker group, but this login is older than that"
      line "Restart the computer (or sign out and in again) so it takes effect."
      blocked
      return
    fi
    SIGN_OUT=1
  fi
  good "Your account may use Docker"
}

check_compose() {
  if dk compose version > /dev/null 2>&1 && dk buildx version > /dev/null 2>&1; then good "Docker Compose"; return; fi
  bad "Docker's Compose and Buildx parts are missing or too old"
  note "They build the app and start its parts together."
  if [ "$OS" = Darwin ] || [ -n "$WSL" ]; then
    line "Update Docker Desktop."
  elif can_be_admin; then
    if has pacman || has zypper; then set -- docker-compose docker-buildx
    elif has apk; then set -- docker-cli-compose docker-cli-buildx
    elif has apt-get && ! apt-cache show docker-compose-plugin > /dev/null 2>&1; then set -- docker-compose-v2 docker-buildx
    else set -- docker-compose-plugin docker-buildx-plugin; fi
    how=$(packages_command "$@")
    if [ -n "$how" ] && may_fix "Install them now?" "$how" && get_sudo && run_task "Installing Compose and Buildx" install_packages "$@" \
      && dk compose version > /dev/null 2>&1 && dk buildx version > /dev/null 2>&1; then return; fi
  fi
  blocked
}

# Containers are named after the app, not the folder: a second copy would take over the first one's.
check_other_install() {
  home=$(dk ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Label "com.docker.compose.project.working_dir"}}' 2>/dev/null | head -n 1) || home=""
  [ -n "$home" ] || return 0
  if [ -n "$(dk ps --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=backend" -q 2>/dev/null)" ]; then
    good "Learning with AI is already installed and running"
    note "From: $home"
    [ -z "$CHECK" ] || return 0
    say ""
    line "To update it, use Update now on the Admin page, or run:"
    if [ -x "$home/scripts/update.sh" ]; then command_line "cd \"$home\" && git pull && scripts/update.sh"
    else command_line "scripts/update.sh --app-dir \"$home\"   (in the folder with the app's code)"; fi
    exit 0
  fi
  if [ -f "$home/compose.yaml" ] && [ -f "$home/.env" ]; then
    warn "An install in $home hasn't finished, or is stopped"
    [ -z "$CHECK" ] || return 0
    if [ -n "$DIR_SET" ] && [ "$home" != "$(expand_tilde "$INSTALL_DIR")" ]; then
      line "Two copies can't run side by side: they would share the same containers and data."
      line "Leave out --dir to carry on with that one."
      exit 1
    fi
    INSTALL_DIR=$home DIR_SET=1
    note "Carrying on with that one."
  fi
}

port_busy() { # port
  if has ss; then ss -ltn 2>/dev/null | awk '{ print $4 }' | grep -q "[:.]$1\$"
  elif has lsof; then lsof -nP -iTCP:"$1" -sTCP:LISTEN > /dev/null 2>&1
  elif has netstat; then netstat -an 2>/dev/null | grep -i listen | awk '{ print $4 }' | grep -q "[:.]$1\$"
  else return 1; fi
}
check_port() {
  [ -z "$home" ] || [ -n "$PORT_SET" ] || return 0 # this app's own port
  if ! port_busy "$PORT"; then good "Port $PORT is free"; return; fi
  free=$((PORT + 1))
  while port_busy "$free"; do free=$((free + 1)); done
  if [ -n "$PORT_SET" ] || { [ -z "$INTERACTIVE" ] && [ -z "$CHECK" ]; }; then
    bad "Port $PORT is used by another program"
    line "Choose another one:"
    command_line "$RERUN --port $free"
    blocked
    return
  fi
  warn "Port $PORT is used by another program"
  [ -z "$CHECK" ] || { note "The installer will offer port $free instead."; return; }
  if ask_yes "Use port $free for Learning with AI instead?" y; then PORT=$free; good "Port $PORT it is"; return; fi
  blocked
}

check_room() { # disk and memory: a warning, never a wall
  where=$INSTALL_DIR
  while [ ! -d "$where" ]; do where=$(dirname "$where"); done
  free_gb=$(df -Pk "$where" 2>/dev/null | awk 'NR == 2 { printf "%d", $4 / 1048576 }') || free_gb=""
  if [ -n "$free_gb" ]; then
    if [ "$free_gb" -lt 12 ]; then warn "Only $free_gb GB of disk space is free"; note "12 GB or more is comfortable: building needs room for a while."
    else good "$free_gb GB of disk space free"; fi
  fi
  memory=""
  if [ -r /proc/meminfo ]; then memory=$(awk '/^MemTotal:/ { printf "%d", ($2 + 524288) / 1048576 }' /proc/meminfo)
  elif has sysctl; then memory=$(sysctl -n hw.memsize 2>/dev/null | awk '{ printf "%d", $1 / 1073741824 }') || memory=""; fi
  if [ -n "$memory" ] && [ "$memory" -gt 0 ]; then
    if [ "$memory" -lt 4 ]; then warn "$memory GB of memory"; note "4 GB or more is comfortable. With less, leave the optional extras off."
    else good "$memory GB of memory"; fi
  fi
}

# ---------- Your choices ----------

expand_tilde() {
  # shellcheck disable=SC2088
  case "$1" in
    "~") printf '%s' "$HOME" ;;
    "~/"*) printf '%s/%s' "$HOME" "${1#~/}" ;;
    *) printf '%s' "$1" ;;
  esac
}

# Optional extras: each is a compose profile plus the URL the backend uses to reach it.
EXTRAS="tts depth explainer"
extra_url() {
  case "$1" in
    tts) printf 'TTS_URL=http://tts:8880' ;;
    depth) printf 'DEPTH_URL=http://depth:8881' ;;
    explainer) printf 'EXPLAINER_URL=http://explainer:8882' ;;
  esac
}


extra_label() {
  case "$1" in
    tts) printf 'Natural voices for Listen' ;;
    depth) printf '3D Depth Explorer for lesson pictures' ;;
    explainer) printf 'Narrated explainer videos' ;;
  esac
}
extra_name() { case "$1" in tts) printf 'Natural voices' ;; depth) printf '3D depth' ;; explainer) printf 'Explainer videos' ;; esac; }
extra_about() {
  case "$1" in
    tts) printf 'Lessons read aloud, in 32 English voices' ;;
    depth) printf 'Lesson pictures you can look around in' ;;
    explainer) printf 'Short videos that explain a lesson, with a voice' ;;
  esac
}
extra_size() { case "$1" in tts) printf '850 MB' ;; depth) printf '200 MB' ;; explainer) printf '750 MB' ;; esac; }
is_on() { case ",$PICKED," in *",$1,"*) return 0 ;; *) return 1 ;; esac; }
toggle() { # keeps the order of EXTRAS
  new=""
  for e in $EXTRAS; do
    if { [ "$e" = "$1" ] && ! is_on "$e"; } || { [ "$e" != "$1" ] && is_on "$e"; }; then new="${new:+$new,}$e"; fi
  done
  PICKED=$new
}

read_key() { # sets KEY to up, down, space, enter, 1-9, a or other
  byte=$(dd bs=1 count=1 2>/dev/null < /dev/tty | od -An -tx1 | tr -d ' \n')
  if [ "$byte" = 1b ]; then # an arrow is three bytes
    stty min 0 time 1 < /dev/tty
    byte=$(dd bs=1 count=1 2>/dev/null < /dev/tty | od -An -tx1 | tr -d ' \n')
    case "$byte" in 5b|4f) byte=1b$(dd bs=1 count=1 2>/dev/null < /dev/tty | od -An -tx1 | tr -d ' \n') ;; *) byte=esc ;; esac
    stty min 1 time 0 < /dev/tty
  fi
  case "$byte" in
    1b41|6b) KEY=up ;;
    1b42|6a) KEY=down ;;
    20) KEY=space ;;
    0a|0d|'') KEY=enter ;;
    3[1-9]) KEY=${byte#3} ;;
    61) KEY=a ;;
    *) KEY=other ;;
  esac
}

menu_extras() { # OPEN: the extras still to choose
  count=$# at=1
  TTY_STATE=$(stty -g < /dev/tty)
  stty -icanon -echo min 1 time 0 < /dev/tty
  printf '\033[?25l'
  while :; do
    n=0 total=0 chosen=0
    printf '\r'
    card_top
    for e in "$@"; do
      n=$((n + 1)) size=$(extra_size "$e") title=$(extra_label "$e")
      if is_on "$e"; then mark="$G$ON$N" chosen=$((chosen + 1)) total=$((total + ${size% MB})); else mark="$TRACK$OFF$N"; fi
      if [ "$n" = "$at" ]; then p="$A$POINT$N" shown="$B$title$N"; else p=" " shown=$title; fi
      card_row "$p $mark  $shown$(printf '%*s' $((48 - ${#title} - ${#size})) '')$D$size$N" 55
      about=$(extra_about "$e")
      [ -z "$CARDS" ] || card_row "       $D$about$N" $((7 + ${#about}))
    done
    card_split
    if [ "$total" -ge 1000 ]; then size="$((total / 1000)).$((total % 1000 / 100)) GB"; else size="$total MB"; fi
    foot="$chosen of $count on"
    card_row "$D$foot$(printf '%*s' $((49 - ${#foot} - ${#size})) '')about $size$N" 55
    card_end
    printf '\033[K  %sArrows move   Space turns on or off   A all or none   Enter goes on%s\n' "$D" "$N"
    read_key
    case "$KEY" in
      up) at=$((at > 1 ? at - 1 : count)) ;;
      down) at=$((at < count ? at + 1 : 1)) ;;
      space) n=0; for e in "$@"; do n=$((n + 1)); [ "$n" != "$at" ] || toggle "$e"; done ;;
      [1-9]) n=0; for e in "$@"; do n=$((n + 1)); if [ "$n" = "$KEY" ]; then at=$n; toggle "$e"; fi; done ;;
      a) all=1; for e in "$@"; do is_on "$e" || all=""; done
         for e in "$@"; do if [ -n "$all" ] || ! is_on "$e"; then toggle "$e"; fi; done ;;
      enter) break ;;
    esac
    if [ -n "$CARDS" ]; then printf '\033[%dA' $((count * 2 + 5)); else printf '\033[%dA' $((count + 2)); fi
  done
  restore_tty
}

text_extras() { # the same choice as plain questions
  for e in "$@"; do line "$DOT $(extra_label "$e") (about $(extra_size "$e"))"; done
  if ask_yes "Turn on all of these?" y; then return; fi
  for e in "$@"; do ask_yes "$(extra_label "$e")?" n || toggle "$e"; done
}

folder_problem() { # why this folder can't be used; empty when it can
  if [ -e "$INSTALL_DIR" ] && [ ! -d "$INSTALL_DIR" ]; then printf 'is a file, not a folder'
  elif [ -f "$INSTALL_DIR/compose.yaml" ] && [ -f "$INSTALL_DIR/install.sh" ]; then return 0 # carry on with it
  elif [ -n "$(ls -A "$INSTALL_DIR" 2>/dev/null || true)" ]; then printf 'already exists and is not empty'; fi
}

# ---------- Secrets and settings ----------

random_hex_64() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import secrets; print(secrets.token_hex(32))'
  elif [ -r /dev/urandom ]; then
    LC_ALL=C od -An -tx1 -N32 /dev/urandom | tr -d ' \n'
    printf '\n'
  else
    die "need openssl, python3, or /dev/urandom to generate secrets"
  fi
}

write_env() {
  env_src=$1
  env_dst=$2
  db_pass=$3
  jwt_sec=$4
  profiles=$5 # comma-separated, e.g. "tts,depth"; empty for none
  port=$6

  urls=""
  for extra in $EXTRAS; do
    case ",$profiles," in
      *",$extra,"*) urls="$urls $(extra_url "$extra")" ;;
    esac
  done

  (
    umask 077
    awk \
      -v db="$db_pass" \
      -v jwt="$jwt_sec" \
      -v profiles="$profiles" \
      -v urls="$urls" \
      -v port="$port" \
      '
      BEGIN { n = split(urls, want, " "); for (i = 1; i <= n; i++) on[want[i]] = 1 }
      /^DB_PASSWORD=/ { print "DB_PASSWORD=" db; next }
      /^JWT_SECRET=/  { print "JWT_SECRET=" jwt; next }
      port != 8095 && /^# *APP_PORT=/ { print "APP_PORT=" port; next }
      profiles != "" && /^# *COMPOSE_PROFILES=/ && !done { print "COMPOSE_PROFILES=" profiles; done = 1; next }
      /^# *[A-Z_]+_URL=http:\/\/[a-z]+:[0-9]+$/ { line = $0; sub(/^# */, "", line); if (line in on) { print line; next } }
      { print }
      ' "$env_src" > "$env_dst"
  )
  chmod 600 "$env_dst"
}

# ---------- The app's parts ----------

# GitHub builds these from every version on the main branch and every release (.github/workflows/publish.yml).
READY_MADE="backend frontend reader"
# The extras that are too. Not the voices: their licences don't allow handing out the built program (see publish.yml).
READY_EXTRAS="depth explainer"

# Where this copy's ready-made images are: next to the GitHub repository it was cloned from, and nowhere else.
image_source() {
  [ -e "$INSTALL_DIR/.git" ] || return 1
  from=$(git -C "$INSTALL_DIR" config --get remote.origin.url) || return 1
  from=$(printf '%s' "$from" | sed -n 's#^https://github\.com/\([A-Za-z0-9-]*\)/learning-with-ai\(\.git\)\{0,1\}/\{0,1\}$#\1#p' | tr '[:upper:]' '[:lower:]')
  [ -n "$from" ] && printf 'ghcr.io/%s/learning-with-ai' "$from"
}

# Downloads each part that was made from exactly the code in the install folder, and names it as a build here would,
# so Compose, updates and rollbacks see no difference. The parts it got are listed in $SCRATCH/ready.
download_parts() {
  source=$(image_source) && commit=$(git -C "$INSTALL_DIR" rev-parse HEAD) || return 1
  for part in $WANTED; do
    [ -f "$INSTALL_DIR/$part/Dockerfile" ] || continue
    if [ -n "$(git -C "$INSTALL_DIR" status --porcelain -- "$part")" ]; then echo "$part was changed here: it will be built."; continue; fi
    echo "Downloading part $part"
    image=$source-$part:sha-$(printf '%s' "$commit" | cut -c 1-7)
    dk pull "$image" || continue
    made_from=$(dk image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image") || made_from=""
    if [ "$made_from" = "$commit" ]; then
      dk tag "$image" "$PROJECT-$part:latest" && printf '%s\n' "$part" >> "$SCRATCH/ready"
    else echo "$image was made from another version ($made_from): $part will be built."; fi
    dk rmi "$image" || true # only this name of it
  done
  [ -s "$SCRATCH/ready" ]
}

get_parts() { # downloads what it can, and builds the rest
  : > "$SCRATCH/ready"
  WANTED=$READY_MADE
  for part in $READY_EXTRAS; do ! is_on "$part" || WANTED="$WANTED $part"; done
  if [ -z "$BUILD" ] && image_source > /dev/null; then
    MAY_FAIL="no ready-made parts for this version, so they are built here instead"
    run_task "Downloading the app" download_parts || true
    MAY_FAIL=""
  fi
  if [ ! -s "$SCRATCH/ready" ]; then must "Building the app" compose build; return; fi
  left=""
  for part in $(compose config --services); do
    grep -qx "$part" "$SCRATCH/ready" || [ ! -f "$INSTALL_DIR/$part/Dockerfile" ] || left="$left $part"
  done
  [ -n "$left" ] || return 0
  # shellcheck disable=SC2086 # a list of names
  must "Building the rest:$left" compose build $left
}

# ---------- "Update now" on the Admin page ----------

# The app can't update itself from inside its containers: scripts/updater.py does it, as a service of this account.
# It listens only on Docker's own bridge, which other computers can't reach. docs/MANUAL.md (9.2) has the same by hand.
UNIT=lwa-updater.service

updater_possible() { # sets BRIDGE. Otherwise WHY_NOT says what is missing
  WHY_NOT="it needs Linux with systemd"
  [ "$OS" = Linux ] && has systemctl && [ -d /run/systemd/system ] || return 1
  WHY_NOT="this account's own services can't be reached from this login"
  systemctl --user show-environment > /dev/null 2>&1 || return 1
  WHY_NOT="it needs Python 3"
  has python3 || return 1
  WHY_NOT="the install folder's name has a sign in it that systemd can't use"
  case "$INSTALL_DIR" in *[\"\'\\%\$]*|*"
"*) return 1 ;; esac
  WHY_NOT="another copy of the app has it already ($UNIT)"
  unit_file=$HOME/.config/systemd/user/$UNIT
  [ ! -e "$unit_file" ] || grep -qF "\"$INSTALL_DIR/scripts/updater.py\"" "$unit_file" || return 1
  WHY_NOT="Docker's bridge isn't on this computer (as with Docker Desktop)"
  BRIDGE=$(dk network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null) && [ -n "$BRIDGE" ] || return 1
  python3 -c 'import socket, sys; socket.socket().bind((sys.argv[1], 0))' "$BRIDGE" 2>/dev/null
}

choose_updater() { # sets UPDATER to on or empty
  wanted=$UPDATER UPDATER=""
  [ "$wanted" != off ] || return 0
  if [ -z "$wanted" ] && [ -z "$INTERACTIVE" ]; then return 0; fi
  if ! updater_possible; then
    [ -z "$wanted" ] || warn "Update now can't be set up here: $WHY_NOT."
    return 0
  fi
  if [ -n "$wanted" ]; then UPDATER=on; return 0; fi
  say ""
  line "The app can have an Update now button, on its Admin page. It needs a small service on"
  line "this computer, which downloads and runs the newest version when an administrator of"
  line "the app asks for it. Other computers can't reach the service."
  if ask_yes "Set it up?" y; then UPDATER=on; fi
}

install_updater() {
  config=$HOME/.config
  updater_token=$(random_hex_64)
  [ ${#updater_token} -eq 64 ] || return 1
  mkdir -p "$config/systemd/user" "$config/learning-with-ai" || return 1
  # Not the app's .env: what a service gets from there would win over later changes to the file, in every update.
  (umask 077; printf 'UPDATE_WEBHOOK_TOKEN=%s\n' "$updater_token" > "$config/learning-with-ai/updater.env") || return 1
  chmod 600 "$config/learning-with-ai/updater.env" || return 1
  cat > "$config/systemd/user/$UNIT" <<EOF || return 1
[Unit]
Description=Learning with AI updater
# Docker's bridge may not be there yet when the computer starts: keep trying.
StartLimitIntervalSec=0

[Service]
EnvironmentFile=%h/.config/learning-with-ai/updater.env
Environment=UPDATER_BIND=$BRIDGE UPDATER_PORT=$updater_port
ExecStart="$(command -v python3)" "$INSTALL_DIR/scripts/updater.py"
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload && systemctl --user enable "$UNIT" && systemctl --user restart "$UNIT" || return 1
  sleep 1
  systemctl --user is-active "$UNIT" || { journalctl --user -u "$UNIT" -n 10 --no-pager || true; return 1; }
  (umask 077; printf '\n# "Update now" on the Admin page (%s)\nUPDATE_WEBHOOK_URL=http://%s:%s/update\nUPDATE_WEBHOOK_TOKEN=%s\n' \
    "$UNIT" "$BRIDGE" "$updater_port" "$updater_token" >> "$INSTALL_DIR/.env")
}

# The app works without it, so nothing here stops the install.
setup_updater() {
  [ -n "$UPDATER" ] || return 0
  UPDATER=""
  if [ ! -f "$INSTALL_DIR/scripts/updater.py" ]; then warn "Update now is left off: this version of the app doesn't have it."; return 0; fi
  if ! git -C "$INSTALL_DIR" symbolic-ref -q HEAD > /dev/null; then
    warn "Update now is left off: you chose one fixed version, which has nothing newer to download."
    return 0
  fi
  systemctl --user stop "$UNIT" > /dev/null 2>&1 || true # one left by an attempt that didn't finish
  updater_port=9099
  while port_busy "$updater_port"; do updater_port=$((updater_port + 1)); done
  MAY_FAIL="it didn't start, so the button is left off (the manual, 9.2, says how to set it up)"
  if run_task "Setting up Update now" install_updater; then UPDATER=on; fi
  MAY_FAIL=""
  if [ -z "$UPDATER" ]; then systemctl --user disable --now "$UNIT" > /dev/null 2>&1 || true; return 0; fi
  # Without this, the account's services stop when it signs out, and don't start with the computer.
  if [ "$(loginctl show-user "$ME" -p Linger --value 2>/dev/null)" != yes ] \
    && ! loginctl --no-ask-password enable-linger > /dev/null 2>&1 \
    && ! { can_be_admin && get_sudo && $SUDO loginctl enable-linger "$ME"; }; then
    warn "Update now only works while you are signed in. To have it always on:"
    command_line "sudo loginctl enable-linger $ME"
  fi
}

check_updater() { # once the app runs: can it reach the service, and may the service use Docker?
  [ -n "$UPDATER" ] || return 0
  # shellcheck disable=SC2016 # JavaScript
  if ! compose exec -T backend node -e 'fetch(new URL("status", process.env.UPDATE_WEBHOOK_URL), { headers: { Authorization: `Bearer ${process.env.UPDATE_WEBHOOK_TOKEN}` }, signal: AbortSignal.timeout(5000) })
    .then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' >> "$LOG" 2>&1 < /dev/null; then
    warn "The app can't reach the service for Update now. A firewall on this computer may block it."
    note "With ufw, this lets only Docker's containers through:"
    command_line "sudo ufw allow proto tcp from 172.16.0.0/12 to $BRIDGE port $updater_port"
  elif systemd-run --user --quiet --wait --collect docker version > /dev/null 2>&1; then good "Update now is ready, on the Admin page"
  else
    warn "Update now works after you restart this computer"
    note "Your account's services started before it was allowed to use Docker."
  fi
}

# ---------- Ready ----------

find_setup_code() {
  i=0
  while [ "$i" -lt 15 ]; do
    code=$(compose logs --no-color backend 2>/dev/null | grep 'Setup code:' | tail -n 1) || code=""
    if [ -n "$code" ]; then printf '%s' "${code#*Setup code: }" | tr -d '\r'; return 0; fi
    i=$((i + 1))
    sleep 1
  done
  return 1
}

open_browser() {
  if [ "$OS" = Darwin ]; then open "$1"
  elif has wslview; then wslview "$1"
  else xdg-open "$1"; fi > /dev/null 2>&1 < /dev/null &
}
can_open_browser() {
  [ -z "${SSH_CONNECTION:-}" ] || return 1
  [ "$OS" = Darwin ] || has wslview || { has xdg-open && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; }
}

finished() {
  url="http://localhost:$PORT"
  code=$(find_setup_code) || code=""
  say ""
  card_top
  took="ready in $(duration $(($(seconds) - STARTED)))"
  if [ -n "$RICH" ]; then card_row "$G$B$OK Learning with AI is running$N$(printf '%*s' $((26 - ${#took})) '')$D$took$N" 55
  else line "Learning with AI is running, $took"; fi
  card_split
  fact Open "$url" "$A$B"
  [ -z "$code" ] || fact "Setup code" "$code" "$B"
  card_end
  if [ -n "$code" ]; then
    say ""
    line "${A}1$N  Open the address and choose Sign Up."
    line "${A}2$N  Enter the setup code. It makes you the administrator."
    line "${A}3$N  The app then helps you connect an AI provider."
  else
    say ""
    line "If nobody has signed up yet, this shows the code for the first administrator:"
    command_line "cd \"$INSTALL_DIR\" && docker compose logs backend | grep \"Setup code\""
  fi
  say ""
  note "Installed in $INSTALL_DIR"
  note "Keep a safe copy of the .env file in there: the app's backups leave it out."
  if [ -n "$UPDATER" ]; then note "To update later: Update now, on the app's Admin page. Or run this in that folder:"
  else note "To update later, run this in that folder:"; fi
  note "git pull && scripts/update.sh"
  if [ -n "${SSH_CONNECTION:-}" ]; then
    say ""
    line "You are connected from another computer. To open the app there, run this on it first:"
    command_line "ssh -L $PORT:localhost:$PORT $ME@$(uname -n)"
  fi
  if [ -n "$SIGN_OUT" ]; then
    say ""
    warn "Restart this computer when it suits you. Until then, docker commands in your own"
    line "  terminal may still say \"permission denied\". The app itself keeps running."
  fi
  say ""
  if [ -n "$INTERACTIVE" ] && can_open_browser && ask_yes "Open it in your browser now?" y; then open_browser "$url"; fi
}

main() {
  INSTALL_DIR=${INSTALL_DIR:-$HOME/learning-with-ai}
  REPO_URL=${REPO_URL:-https://github.com/razorwill-cmd/learning-with-ai.git}
  REPO_REF=${REPO_REF:-}
  PROJECT=${COMPOSE_PROJECT_NAME:-learning-with-ai} # the name in compose.yaml
  PORT=8095 PORT_SET="" DIR_SET="" PICKED="" SETTLED="" ALL=""
  YES="" NO_START="" CHECK="" PLAIN="" SETUP_DOCKER="" BUILD="" MAY_FAIL="" WANTED="" UPDATER=""
  FRESH_GROUPS="" SIGN_OUT="" PROBLEMS=0 home=""
  if [ -f "$0" ]; then RERUN="sh $0"; else RERUN="curl -fsSL $RAW_URL | sh -s --"; fi

  settle() { case ",$SETTLED," in *",$1,"*) ;; *) SETTLED="$SETTLED,$1" ;; esac; }
  turn() { # extra, on or off
    if is_on "$1"; then [ "$2" = on ] || toggle "$1"; else [ "$2" = off ] || toggle "$1"; fi
    settle "$1"
  }
  while [ $# -gt 0 ]; do
    case "$1" in
      --dir) [ $# -ge 2 ] || die "--dir needs a folder path"; INSTALL_DIR=$2 DIR_SET=1; shift ;;
      --dir=*) INSTALL_DIR=${1#--dir=} DIR_SET=1 ;;
      --port) [ $# -ge 2 ] || die "--port needs a number"; PORT=$2 PORT_SET=1; shift ;;
      --port=*) PORT=${1#--port=} PORT_SET=1 ;;
      --all) ALL=1 ;;
      --tts|--depth|--explainer) turn "${1#--}" on ;;
      --no-tts|--no-depth|--no-explainer) turn "${1#--no-}" off ;;
      --updater) UPDATER=on ;;
      --no-updater) UPDATER=off ;;
      --yes|-y) YES=1 ;;
      --check) CHECK=1 ;;
      --setup-docker) SETUP_DOCKER=1 ;;
      --build) BUILD=1 ;;
      --plain) PLAIN=1 ;;
      --no-start) NO_START=1 ;;
      --repo) [ $# -ge 2 ] || die "--repo needs a URL"; REPO_URL=$2; shift ;;
      --ref) [ $# -ge 2 ] || die "--ref needs a branch or tag"; REPO_REF=$2; shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "unknown option: $1 (run with --help to see options)" ;;
    esac
    shift
  done
  case "$PORT" in ''|*[!0-9]*) die "--port needs a number" ;; esac
  if [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then die "--port needs a number from 1 to 65535"; fi
  open_extras="" # the ones still to ask about; --all settles those no option turned off
  for e in $EXTRAS; do
    case ",$SETTLED," in *",$e,"*) continue ;; esac
    if [ -n "$ALL" ]; then turn "$e" on; else open_extras="$open_extras $e"; fi
  done

  SUDO=""
  ME=$(id -un)
  if [ "$(id -u)" != 0 ] && has sudo; then SUDO=sudo; fi
  INTERACTIVE=""
  if [ -z "$YES" ] && [ -z "$CHECK" ] && (exec < /dev/tty) 2>/dev/null; then INTERACTIVE=1; fi
  setup_ui
  trap on_exit EXIT
  trap on_stop INT TERM HUP
  SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/learning-with-ai.XXXXXX")
  LOG=$(mktemp "${TMPDIR:-/tmp}/learning-with-ai-install.XXXXXX")

  banner
  INSTALL_DIR=$(expand_tilde "$INSTALL_DIR")

  step 1 "Checking this computer"
  name_system
  good "$SYSTEM ($(uname -m))"
  check_git
  check_docker
  if [ "$STATE" = ok ] || [ -n "$NO_START" ]; then check_compose; fi
  if [ "$STATE" = ok ] && [ -z "$NO_START" ]; then check_other_install; fi
  if [ -z "$NO_START" ]; then
    [ "$STATE" = denied ] || check_port # without access to Docker, it can't tell whether the port is this app's own
    check_room
  fi
  if [ -n "$CHECK" ]; then
    say ""
    if [ "$PROBLEMS" = 0 ]; then line "This computer is ready for Learning with AI."; exit 0; fi
    line "$PROBLEMS thing(s) to fix first. The installer can help with them: $RERUN"
    exit 1
  fi

  step 2 "Your choices"
  if [ -n "$INTERACTIVE" ] && [ -z "$DIR_SET" ]; then
    while :; do
      printf '  %sInstall folder%s [%s]: ' "$B" "$N" "$INSTALL_DIR" > /dev/tty
      IFS= read -r answer < /dev/tty || answer=""
      asked=$INSTALL_DIR
      [ -z "$answer" ] || INSTALL_DIR=$(expand_tilde "$answer")
      problem=$(folder_problem)
      [ -n "$problem" ] || break
      warn "$INSTALL_DIR $problem. Choose another one."
      INSTALL_DIR=$asked
      if [ -n "$(folder_problem)" ]; then INSTALL_DIR=$asked-app; fi
    done
  fi
  case "$INSTALL_DIR" in /*) ;; *) INSTALL_DIR=$(pwd)/$INSTALL_DIR ;; esac
  problem=$(folder_problem)
  [ -z "$problem" ] || die "$INSTALL_DIR $problem. Pick another folder with --dir."

  RESUME=""
  if [ -f "$INSTALL_DIR/compose.yaml" ]; then
    RESUME=1
    good "Carrying on with the install in $INSTALL_DIR"
  fi
  if [ -f "$INSTALL_DIR/.env" ]; then # chosen last time; never written over
    PICKED=$(sed -n 's/^COMPOSE_PROFILES=//p' "$INSTALL_DIR/.env" | tail -n 1)
    saved=$(sed -n 's/^APP_PORT=//p' "$INSTALL_DIR/.env" | tail -n 1)
    PORT=${saved:-8095}
  else
    # The database keeps the password it was made with: new settings can't open an old one.
    if [ "$STATE" = ok ] && [ -z "$NO_START" ] && dk volume inspect "${PROJECT}_db-data" > /dev/null 2>&1; then
      bad "There is data from an earlier install, but its settings are missing"
      line "To keep the data, put that install's .env file here, then run this again:"
      command_line "$INSTALL_DIR/.env"
      line "To start fresh instead, delete the old data. This can't be undone:"
      command_line "docker volume rm ${PROJECT}_db-data"
      [ -z "$home" ] || note "Its stopped containers have to go first: docker compose -p $PROJECT down"
      exit 1
    fi
    if [ -n "$INTERACTIVE" ] && [ -n "$open_extras" ]; then
      say ""
      line "Optional extras. They run on this computer and don't need a graphics card."
      for e in $open_extras; do is_on "$e" || toggle "$e"; done
      # shellcheck disable=SC2086 # a list of names
      if [ -n "$RICH" ]; then menu_extras $open_extras; else text_extras $open_extras; fi
    fi
  fi

  if [ -n "$NO_START" ]; then
    [ "$UPDATER" != on ] || warn "Update now is set up when the app starts: run this again without --no-start."
    UPDATER=""
  elif grep -qs '^UPDATE_WEBHOOK_URL=.' "$INSTALL_DIR/.env"; then UPDATER="" # set up already
  else choose_updater; fi

  names=""
  for e in $EXTRAS; do if is_on "$e"; then names="${names:+$names, }$(extra_name "$e")"; fi; done
  say ""
  card_top
  fact Folder "$INSTALL_DIR"
  fact Address "http://localhost:$PORT" "$A"
  fact Extras "${names:-none (the README says how to add them)}"
  [ -z "$UPDATER" ] || fact Updates "Update now, on the Admin page"
  card_end
  if [ -n "$INTERACTIVE" ]; then
    say ""
    ask_yes "Install now?" y || { line "Nothing was installed."; exit 0; }
  fi

  STARTED=$(seconds)
  step 3 "Downloading and setting up"
  if [ -z "$RESUME" ]; then
    if [ -n "$REPO_REF" ]; then must "Downloading Learning with AI" git clone --branch "$REPO_REF" "$REPO_URL" "$INSTALL_DIR"
    else must "Downloading Learning with AI" git clone "$REPO_URL" "$INSTALL_DIR"; fi
  fi
  if [ ! -f "$INSTALL_DIR/.env" ]; then
    [ -f "$INSTALL_DIR/.env.example" ] || die "missing .env.example in $INSTALL_DIR"
    DB_PASSWORD=$(random_hex_64)
    JWT_SECRET=$(random_hex_64)
    [ ${#DB_PASSWORD} -eq 64 ] || die "failed to generate DB_PASSWORD"
    [ ${#JWT_SECRET} -eq 64 ] || die "failed to generate JWT_SECRET"
    write_env "$INSTALL_DIR/.env.example" "$INSTALL_DIR/.env" "$DB_PASSWORD" "$JWT_SECRET" "$PICKED" "$PORT"
    good "Made new passwords for this install (in .env, readable only by you)"
  else
    good "Kept the settings in .env"
  fi

  if [ -n "$NO_START" ]; then
    step 4 "Ready to start"
    line "Start the app whenever you like:"
    command_line "cd \"$INSTALL_DIR\" && docker compose up -d --build --wait"
    line "Then open http://localhost:$PORT and read your one-time setup code with:"
    command_line "cd \"$INSTALL_DIR\" && docker compose logs backend | grep \"Setup code\" | tail -n 1"
    exit 0
  fi

  step 4 "Getting the app and starting it"
  if [ -n "$BUILD" ]; then
    note "Every part is built on this computer, which takes a while the first time."
    note "You can leave it running."
  elif is_on tts; then
    note "The voices are built on this computer, which takes a while the first time."
    note "You can leave it running."
  else note "This takes a few minutes the first time. You can leave it running."; fi
  say ""
  get_parts
  setup_updater
  must "Starting the app" compose up -d --wait
  check_updater
  finished
}

main "$@"
