#!/usr/bin/env bash
# Hot-reload dev server for the front end. Vite runs in a node:22 container with frontend/ mounted, so a saved file
# shows in the browser at once, with no build. Calls to /api go to a copy of the app that is already running.
#
#   scripts/dev.sh                     API from the test copy on 127.0.0.1:8093 (its throwaway data)
#   LWA_DEV_API=http://127.0.0.1:8095 scripts/dev.sh
#                                      API from another copy, here the real one: changes made in the page are real
#   LWA_DEV_PORT=5174 scripts/dev.sh   serve on another port (default 5173)
#
# Open http://127.0.0.1:5173 and sign in there. Ctrl+C stops it. Packages go in frontend/node_modules (ignored by git)
# and are installed again only when package-lock.json changes.
# Written in shell, not Rust: all it does is start a container.
set -euo pipefail
cd "$(dirname "$0")/../frontend"
api=${LWA_DEV_API:-http://127.0.0.1:8093}
port=${LWA_DEV_PORT:-5173}

curl -sf -o /dev/null "$api/api" || { echo "Nothing answers at $api: start a copy of the app first." >&2; exit 1; }

tty=(); [ -t 0 ] && tty=(-it)
run() { docker run --rm --init "${tty[@]}" --user "$(id -u):$(id -g)" -e HOME=/tmp --network host -v "$PWD":/app -w /app "$@"; }

want=$(sha256sum package-lock.json | cut -d' ' -f1)
if [ "$(cat node_modules/.dev-stamp 2>/dev/null)" != "$want" ]; then
  echo "Installing packages (first run, or package-lock.json changed)..."
  run node:22 npm ci --no-audit --no-fund
  echo "$want" > node_modules/.dev-stamp
fi

echo "Dev server: http://127.0.0.1:$port  (API from $api)"
run -e LWA_DEV_API="$api" node:22 npx vite --port "$port"
