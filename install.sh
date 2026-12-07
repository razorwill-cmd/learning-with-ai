#!/usr/bin/env sh
# Install Learning with AI in one command:
#   curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh
#
# Options (pass after "sh -s --" when piping from curl):
#   --dir PATH    Install folder (default: ~/learning-with-ai)
#   --all         Turn on every optional extra below
#   --tts         Turn on Kokoro natural voices for Listen (~850 MB local speech image)
#   --depth       Turn on the 3D Depth Explorer for lesson pictures (~200 MB)
#   --explainer   Turn on narrated explainer videos (~750 MB)
#   --no-tts, --no-depth, --no-explainer   Leave that extra off
#   --yes, -y     Accept defaults without asking (extras stay off unless named)
#   --no-start    Clone and create .env, but don't build or start Docker yet
#   --repo URL    Git repository to clone
#   --ref REF     Branch or tag to clone
#   -h, --help    Show this message
set -eu

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
die() { printf '\nError: %s\n' "$1" >&2; exit 1; }

usage() {
  cat <<'EOF'
Install Learning with AI.

Usage:
  curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh
  curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh -s -- [options]

Options:
  --dir PATH    Install folder (default: ~/learning-with-ai)
  --all         Turn on every optional extra below
  --tts         Turn on Kokoro natural voices for Listen (~850 MB local speech image)
  --depth       Turn on the 3D Depth Explorer for lesson pictures (~200 MB)
  --explainer   Turn on narrated explainer videos (~750 MB)
  --no-tts, --no-depth, --no-explainer   Leave that extra off
  --yes, -y     Accept defaults without asking (extras stay off unless named)
  --no-start    Clone and create .env, but don't build or start Docker yet
  --repo URL    Git repository to clone
  --ref REF     Branch or tag to clone
  -h, --help    Show this message
EOF
}

expand_tilde() {
  # shellcheck disable=SC2088
  case "$1" in
    "~") printf '%s' "$HOME" ;;
    "~/"*) printf '%s/%s' "$HOME" "${1#~/}" ;;
    *) printf '%s' "$1" ;;
  esac
}

ask_yes() { # question; succeeds on yes (default no)
  printf '%s [y/N]: ' "$1" > /dev/tty
  IFS= read -r reply < /dev/tty || reply=""
  case "$reply" in [Yy]|[Yy][Ee][Ss]) return 0 ;; *) return 1 ;; esac
}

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

check_prereqs() {
  command -v git >/dev/null 2>&1 || die "git is not installed. Install git and run this again."

  if ! command -v docker >/dev/null 2>&1; then
    die "Docker is not installed. Install Docker (https://docs.docker.com/get-docker/) and run this again."
  fi

  if ! docker compose version >/dev/null 2>&1; then
    die "Docker Compose v2 is not available. Update Docker so 'docker compose' works and run this again."
  fi

  if [ -z "$NO_START" ]; then
    if ! docker info >/dev/null 2>&1; then
      die "Docker is installed but not reachable. Start Docker (or check your user is in the docker group) and run this again."
    fi
  fi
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

write_env() {
  env_src=$1
  env_dst=$2
  db_pass=$3
  jwt_sec=$4
  profiles=$5 # comma-separated, e.g. "tts,depth"; empty for none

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
      '
      BEGIN { n = split(urls, want, " "); for (i = 1; i <= n; i++) on[want[i]] = 1 }
      /^DB_PASSWORD=/ { print "DB_PASSWORD=" db; next }
      /^JWT_SECRET=/  { print "JWT_SECRET=" jwt; next }
      profiles != "" && /^# *COMPOSE_PROFILES=/ && !done { print "COMPOSE_PROFILES=" profiles; done = 1; next }
      /^# *[A-Z_]+_URL=http:\/\/[a-z]+:[0-9]+$/ { line = $0; sub(/^# */, "", line); if (line in on) { print line; next } }
      { print }
      ' "$env_src" > "$env_dst"
  )
  chmod 600 "$env_dst"
}

wait_for_setup_code() {
  dir=$1
  i=0
  code_line=""
  while [ "$i" -lt 15 ]; do
    code_line=$( (cd "$dir" && docker compose logs --no-color backend 2>/dev/null) \
      | grep 'Setup code:' | tail -n 1 || true )
    if [ -n "$code_line" ]; then
      printf '%s' "${code_line#*Setup code: }"
      return 0
    fi
    i=$((i + 1))
    sleep 1
  done
  return 1
}

main() {
  INSTALL_DIR=${INSTALL_DIR:-$HOME/learning-with-ai}
  REPO_URL=${REPO_URL:-https://github.com/razorwill-cmd/learning-with-ai.git}
  REPO_REF=${REPO_REF:-}
  DIR_SET=""
  TTS=""
  TTS_SET=""
  DEPTH=""
  DEPTH_SET=""
  EXPLAINER=""
  EXPLAINER_SET=""
  YES=""
  NO_START=""
  ALL=""

  while [ $# -gt 0 ]; do
    case "$1" in
      --dir)
        [ $# -ge 2 ] || die "--dir needs a folder path"
        INSTALL_DIR=$2
        DIR_SET=1
        shift 2
        ;;
      --dir=*)
        INSTALL_DIR=${1#--dir=}
        DIR_SET=1
        shift
        ;;
      --all)
        # Only extras not already chosen with a --no-... option.
        [ -n "$TTS_SET" ] || TTS=1
        [ -n "$DEPTH_SET" ] || DEPTH=1
        [ -n "$EXPLAINER_SET" ] || EXPLAINER=1
        ALL=1
        shift
        ;;
      --tts)
        TTS=1
        TTS_SET=1
        shift
        ;;
      --depth)
        DEPTH=1
        DEPTH_SET=1
        shift
        ;;
      --no-depth)
        DEPTH=""
        DEPTH_SET=1
        shift
        ;;
      --explainer)
        EXPLAINER=1
        EXPLAINER_SET=1
        shift
        ;;
      --no-explainer)
        EXPLAINER=""
        EXPLAINER_SET=1
        shift
        ;;
      --no-tts)
        TTS=""
        TTS_SET=1
        shift
        ;;
      --yes|-y)
        YES=1
        shift
        ;;
      --no-start)
        NO_START=1
        shift
        ;;
      --repo)
        [ $# -ge 2 ] || die "--repo needs a URL"
        REPO_URL=$2
        shift 2
        ;;
      --ref)
        [ $# -ge 2 ] || die "--ref needs a branch or tag"
        REPO_REF=$2
        shift 2
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        die "unknown option: $1 (run with --help to see options)"
        ;;
    esac
  done

  say "Learning with AI installer"

  step "Checking prerequisites"
  check_prereqs
  say "git and Docker Compose look ready."

  # Ask quick questions when a terminal is attached and --yes wasn't passed.
  INTERACTIVE=""
  if [ -z "$YES" ] && (exec < /dev/tty) 2>/dev/null; then
    INTERACTIVE=1
  fi

  if [ -n "$INTERACTIVE" ]; then
    if [ -z "$DIR_SET" ]; then
      printf '\nInstall folder [%s]: ' "$INSTALL_DIR" > /dev/tty
      IFS= read -r answer < /dev/tty || answer=""
      if [ -n "$answer" ]; then
        INSTALL_DIR=$answer
      fi
    fi

    # Extras not settled by an option: offer them all at once, then one by one if declined.
    if [ -z "$ALL" ] && { [ -z "$TTS_SET" ] || [ -z "$DEPTH_SET" ] || [ -z "$EXPLAINER_SET" ]; }; then
      say "" > /dev/tty
      say "Optional extras (all run on this computer, no GPU needed):" > /dev/tty
      [ -n "$TTS_SET" ] || say "  - Natural voices for Listen (Kokoro, ~850 MB)" > /dev/tty
      [ -n "$DEPTH_SET" ] || say "  - 3D Depth Explorer for lesson pictures (~200 MB)" > /dev/tty
      [ -n "$EXPLAINER_SET" ] || say "  - Narrated explainer videos (~750 MB)" > /dev/tty
      printf 'Turn on all of these? [Y/n]: ' > /dev/tty
      IFS= read -r answer < /dev/tty || answer=""
      case "$answer" in
        [Nn]|[Nn][Oo])
          [ -n "$TTS_SET" ] || { ask_yes 'Natural voices for Listen? (~850 MB)' && TTS=1 || TTS=""; }
          [ -n "$DEPTH_SET" ] || { ask_yes '3D Depth Explorer for lesson pictures? (~200 MB)' && DEPTH=1 || DEPTH=""; }
          [ -n "$EXPLAINER_SET" ] || { ask_yes 'Narrated explainer videos? (~750 MB)' && EXPLAINER=1 || EXPLAINER=""; }
          ;;
        *)
          [ -n "$TTS_SET" ] || TTS=1
          [ -n "$DEPTH_SET" ] || DEPTH=1
          [ -n "$EXPLAINER_SET" ] || EXPLAINER=1
          ;;
      esac
    fi
  fi

  INSTALL_DIR=$(expand_tilde "$INSTALL_DIR")

  if [ -e "$INSTALL_DIR" ]; then
    if [ -f "$INSTALL_DIR/compose.yaml" ]; then
      die "$INSTALL_DIR already looks like a Learning with AI install. To update it, run:
  cd \"$INSTALL_DIR\" && git pull && scripts/update.sh
Or pick another folder with --dir."
    fi
    if [ -n "$(ls -A "$INSTALL_DIR" 2>/dev/null || true)" ]; then
      die "$INSTALL_DIR already exists and is not empty. Pick another folder with --dir."
    fi
  fi

  step "Downloading Learning with AI to $INSTALL_DIR"
  if [ -n "$REPO_REF" ]; then
    git clone --branch "$REPO_REF" "$REPO_URL" "$INSTALL_DIR"
  else
    git clone "$REPO_URL" "$INSTALL_DIR"
  fi

  step "Creating .env with generated secrets"
  [ -f "$INSTALL_DIR/.env.example" ] || die "missing .env.example in $INSTALL_DIR"
  DB_PASSWORD=$(random_hex_64)
  JWT_SECRET=$(random_hex_64)
  [ ${#DB_PASSWORD} -eq 64 ] || die "failed to generate DB_PASSWORD"
  [ ${#JWT_SECRET} -eq 64 ] || die "failed to generate JWT_SECRET"

  PROFILES=""
  [ -z "$TTS" ] || PROFILES="${PROFILES:+$PROFILES,}tts"
  [ -z "$DEPTH" ] || PROFILES="${PROFILES:+$PROFILES,}depth"
  [ -z "$EXPLAINER" ] || PROFILES="${PROFILES:+$PROFILES,}explainer"
  write_env "$INSTALL_DIR/.env.example" "$INSTALL_DIR/.env" "$DB_PASSWORD" "$JWT_SECRET" "$PROFILES"
  say "Wrote $INSTALL_DIR/.env (permissions 600)."
  [ -z "$TTS" ] || say "Natural voices for Listen: on"
  [ -z "$DEPTH" ] || say "3D Depth Explorer: on"
  [ -z "$EXPLAINER" ] || say "Narrated explainer videos: on"
  [ -n "$PROFILES" ] || say "Optional extras: off (turn them on later in .env; see the README)."

  if [ -n "$NO_START" ]; then
    step "Ready to start"
    say "Start the app whenever you're ready:"
    say "  cd \"$INSTALL_DIR\" && docker compose up -d --build --wait"
    say ""
    say "Then open http://localhost:8095 and read your one-time setup code with:"
    say "  cd \"$INSTALL_DIR\" && docker compose logs backend | grep \"Setup code\" | tail -n 1"
    exit 0
  fi

  step "Building and starting Learning with AI (this takes a few minutes the first time)"
  (cd "$INSTALL_DIR" && docker compose up -d --build --wait)

  step "Learning with AI is running!"
  say "Open:    http://localhost:8095"
  if SETUP_CODE=$(wait_for_setup_code "$INSTALL_DIR"); then
    say "Code:    $SETUP_CODE"
    say ""
    say "Choose 'Create account' in the app and enter that code to become the admin."
    say "You'll be guided through adding your Claude API key once you sign in."
  else
    say ""
    say "Read your one-time admin setup code with:"
    say "  cd \"$INSTALL_DIR\" && docker compose logs backend | grep \"Setup code\" | tail -n 1"
  fi

  say ""
  say "Installed in: $INSTALL_DIR"
  say "Keep a safe copy of $INSTALL_DIR/.env (it isn't included in backups)."
  say "To update later: cd \"$INSTALL_DIR\" && git pull && scripts/update.sh"
}

main "$@"
