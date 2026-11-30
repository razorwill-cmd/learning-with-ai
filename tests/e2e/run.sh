#!/usr/bin/env bash
# Full click-through in a separate copy of the app. Your real app is not touched and no AI is billed.
# Browser: Google Chrome by default; set CHROME to use another Chromium, e.g. CHROME=brave-browser tests/e2e/run.sh
cd "$(dirname "$0")/../.." || exit 1
# Throwaway secrets for the test copy (never your real .env values).
export DB_PASSWORD="${DB_PASSWORD:-test-$RANDOM$RANDOM}" JWT_SECRET="${JWT_SECRET:-test-$(head -c 24 /dev/urandom | base64)}"
dc() { docker compose -p "${LWA_TEST_PROJECT:-lwa-test}" -f compose.yaml -f tests/e2e/compose.test.yaml "$@"; }
prof=$(mktemp -d); trap 'dc down -v >/dev/null 2>&1; rm -rf "$prof"' EXIT
dc up -d --build >/dev/null 2>&1 || { echo "could not start"; exit 1; }
for _ in $(seq 60); do curl -sf http://127.0.0.1:${LWA_TEST_PORT:-8091}/api >/dev/null && break; sleep 2; done
echo 'SECURITY'; BASE=http://127.0.0.1:${LWA_TEST_PORT:-8091} python3 -I tests/security.py | grep -v '^PASS' | tee "$prof/sec"
python3 -I tests/e2e/restart.py docker compose -p "${LWA_TEST_PROJECT:-lwa-test}" -f compose.yaml -f tests/e2e/compose.test.yaml restart backend | tee -a "$prof/sec"
for _ in $(seq 30); do curl -sf http://127.0.0.1:${LWA_TEST_PORT:-8091}/api >/dev/null && break; sleep 1; done
echo 'CLICK-THROUGH'
if [ -n "$CHROME" ]; then  # any Chromium; read over DevTools (--dump-dom hangs in Brave)
  timeout 400 python3 -I tests/e2e/dump.py "$CHROME" http://localhost:${LWA_TEST_PORT:-8091}/driver.html --window-size=1720,1300 2>/dev/null
else
  timeout 400 google-chrome-stable --headless=new --disable-gpu --user-data-dir="$prof" --window-size=1720,1300 --dump-dom http://localhost:${LWA_TEST_PORT:-8091}/driver.html 2>/dev/null
fi | sed -n '/<pre id="r">/,/<\/pre>/p' | sed 's/<[^>]*>//g' | tee "$prof/out"
grep -q '^FAILED 0' "$prof/sec" && grep -q '^PASS job survives' "$prof/sec" && grep -q '^DONE' "$prof/out" && ! grep -qE '^(FAIL|ERRORS|CRASH)' "$prof/out"
