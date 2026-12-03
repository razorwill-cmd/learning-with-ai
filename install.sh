#!/usr/bin/env sh
# Install Learning with AI in one command:
#   curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh
#
# Options (pass after "sh -s --" when piping from curl):
#   --dir PATH    Install folder (default: ~/learning-with-ai)
#   --tts         Turn on Kokoro natural voices (~2.8 GB local speech image)
#   --no-tts      Skip Kokoro natural voices (default)
#   --yes, -y     Accept defaults without asking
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
  --tts         Turn on Kokoro natural voices (~2.8 GB local speech image)
  --no-tts      Skip Kokoro natural voices (default)
  --yes, -y     Accept defaults without asking
  --no-start    Clone and create .env, but don't build or start Docker yet
  --repo URL    Git repository to clone
  --ref REF     Branch or tag to clone
  -h, --help    Show this message
EOF
}

expand_tilde() {
  case "$1" in
    "~") printf '%s' "$HOME" ;;
    # shellcheck disable=SC2088
    "~/"*) printf '%s/%s' "$HOME" "${1#~/}" ;;
    *) printf '%s' "$1" ;;
  esac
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

write_env() {
  env_src=$1
  env_dst=$2
  db_pass=$3
  jwt_sec=$4
  enable_tts=$5

  (
    umask 077
    awk \
      -v db="$db_pass" \
      -v jwt="$jwt_sec" \
      -v tts="$enable_tts" \
      '
      /^DB_PASSWORD=/ { print "DB_PASSWORD=" db; next }
      /^JWT_SECRET=/  { print "JWT_SECRET=" jwt; next }
      tts == "1" && /^# *COMPOSE_PROFILES=tts/ { print "COMPOSE_PROFILES=tts"; next }
      tts == "1" && /^# *TTS_URL=http:\/\/tts:8880/ { print "TTS_URL=http://tts:8880"; next }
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
  YES=""
  NO_START=""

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
      --tts)
        TTS=1
        TTS_SET=1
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

    if [ -z "$TTS_SET" ]; then
      printf 'Turn on Kokoro natural voices for Listen? (~2.8 GB local image, no GPU needed) [y/N]: ' > /dev/tty
      IFS= read -r answer < /dev/tty || answer=""
      case "$answer" in
        [Yy]|[Yy][Ee][Ss]) TTS=1 ;;
        *) TTS="" ;;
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

  write_env "$INSTALL_DIR/.env.example" "$INSTALL_DIR/.env" "$DB_PASSWORD" "$JWT_SECRET" "${TTS:-0}"
  say "Wrote $INSTALL_DIR/.env (permissions 600)."
  if [ -n "$TTS" ]; then
    say "Kokoro natural voices enabled."
  fi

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
