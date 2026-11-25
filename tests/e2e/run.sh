#!/usr/bin/env bash
# Full click-through in a separate copy of the app. Your real app is not touched and no AI is billed.
cd "$(dirname "$0")/../.."
dc() { docker compose -p lwa-test -f compose.yaml -f tests/e2e/compose.test.yaml "$@"; }
prof=$(mktemp -d); trap 'dc down -v >/dev/null 2>&1; rm -rf "$prof"' EXIT
dc up -d --build >/dev/null 2>&1 || { echo "could not start"; exit 1; }
for i in $(seq 60); do curl -sf http://127.0.0.1:8091/api >/dev/null && break; sleep 2; done
timeout 240 google-chrome-stable --headless=new --disable-gpu --user-data-dir="$prof" --window-size=1600,1000 --virtual-time-budget=600000 --dump-dom http://localhost:8091/driver.html 2>/dev/null | sed -n '/<pre id="r">/,/<\/pre>/p' | sed 's/<[^>]*>//g' | tee "$prof/out"
grep -q '^DONE' "$prof/out" && ! grep -qE '^(FAIL|ERRORS|CRASH)' "$prof/out"
