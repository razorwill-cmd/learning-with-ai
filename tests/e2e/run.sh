#!/usr/bin/env bash
# Full click-through in a separate copy of the app. Your real app is not touched and no AI is billed.
# Browser: Google Chrome by default; set CHROME to use another Chromium, e.g. CHROME=brave-browser tests/e2e/run.sh
cd "$(dirname "$0")/../.." || exit 1
command -v "${CHROME:-google-chrome-stable}" >/dev/null || { echo "no browser: ${CHROME:-google-chrome-stable} not found (set CHROME to a Chromium)"; exit 1; }
# Throwaway secrets for the test copy (never your real .env values).
export COMPOSE_PROFILES=  # never the real speech service (a .env may ask for it): the test copy has a fake one
export DB_PASSWORD="${DB_PASSWORD:-test-$RANDOM$RANDOM}" JWT_SECRET="${JWT_SECRET:-test-$(head -c 24 /dev/urandom | base64)}"
dc() { docker compose -p "${LWA_TEST_PROJECT:-lwa-test}" -f compose.yaml -f tests/e2e/compose.test.yaml "$@"; }
prof=$(mktemp -d); trap 'dc down -v >/dev/null 2>&1; rm -rf "$prof"' EXIT
LWA_TEST_SIGNUP=invite LWA_TEST_SAMPLE=on dc up -d --build >/dev/null 2>&1 || { echo "could not start"; exit 1; }  # starts as a new invite-only site
for _ in $(seq 60); do curl -sf "http://127.0.0.1:${LWA_TEST_PORT:-8091}/api" >/dev/null && break; sleep 2; done
# The empty copy prints a one-time setup code in the backend log; its owner signs up with it to become admin.
code() { dc logs backend 2>/dev/null | sed -n 's/.*Setup code: \([A-Z0-9-]*\).*/\1/p' | tail -1; }
base=http://127.0.0.1:${LWA_TEST_PORT:-8091}
demote() {  # shellcheck disable=SC2016 # expanded inside the container
  dc exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -e "UPDATE users SET isAdmin = 0"'; }
up() { for _ in $(seq 30); do curl -sf "$base/api" >/dev/null && break; sleep 1; done; }
echo 'SECURITY'; SETUP_CODE=$(code) BASE=$base python3 -I tests/e2e/invite-only.py | tee "$prof/sec"
# Then open sign-up (the rest of the tests need it), with no admin again: a new container prints a new code.
demote; dc up -d --no-deps backend >/dev/null 2>&1; up
SETUP_CODE=$(code) BASE=$base python3 -I tests/e2e/setup.py | tee -a "$prof/sec"
# The restart also clears the sign-up rate limit (10 per 15 minutes) before the security checks.
python3 -I tests/e2e/restart.py docker compose -p "${LWA_TEST_PROJECT:-lwa-test}" -f compose.yaml -f tests/e2e/compose.test.yaml restart backend | tee -a "$prof/sec"
up; { [ "$(dc logs backend 2>/dev/null | grep -c 'Setup code:')" = 1 ] && echo 'PASS no code printed once there is an admin' || echo 'FAIL no code printed once there is an admin'; } | tee -a "$prof/sec"
DC=(docker compose -p "${LWA_TEST_PROJECT:-lwa-test}" -f compose.yaml -f tests/e2e/compose.test.yaml)
python3 -I tests/e2e/people-search.py "${DC[@]}" | tee -a "$prof/sec"
python3 -I tests/e2e/inbox.py "${DC[@]}" | tee -a "$prof/sec"
python3 -I tests/e2e/podcasts.py "${DC[@]}" | tee -a "$prof/sec"
python3 -I tests/e2e/imports.py "${DC[@]}" | tee -a "$prof/sec"
python3 -I tests/e2e/quick-review.py "${DC[@]}" | tee -a "$prof/sec"
dc restart backend >/dev/null 2>&1; up  # clears the sign-up count (10 per 15 minutes) before new-features and security.py sign up more
BASE=$base python3 -I tests/e2e/new-features.py | tee -a "$prof/sec"
dc restart backend >/dev/null 2>&1; up  # new-features uses most of the sign-up count; branding-logo and security.py share a fresh one
python3 -I tests/e2e/branding-logo.py "${DC[@]}" | tee -a "$prof/sec"
BASE=$base python3 -I tests/security.py | grep -v '^PASS' | tee -a "$prof/sec"
# Back to "no admin yet", so the click-through can set the site up through the pages. The restart prints a new code.
demote; dc restart backend >/dev/null 2>&1; up
echo 'CLICK-THROUGH'
if [ -n "$CHROME" ]; then  # any Chromium; read over DevTools (--dump-dom hangs in Brave)
  timeout 600 python3 -I tests/e2e/dump.py "$CHROME" "http://localhost:${LWA_TEST_PORT:-8091}/driver.html?setup=$(code)" --window-size=1720,1300 2>/dev/null
else
  timeout 600 google-chrome-stable --headless=new --disable-gpu --user-data-dir="$prof" --window-size=1720,1300 --dump-dom "http://localhost:${LWA_TEST_PORT:-8091}/driver.html?setup=$(code)" 2>/dev/null
fi | sed -n '/<pre id="r">/,/<\/pre>/p' | sed 's/<[^>]*>//g' | tee "$prof/out"
grep -q '^INVITE-ONLY FAILED 0' "$prof/sec" && grep -q '^SETUP FAILED 0' "$prof/sec" && grep -q '^NEW-FEATURES FAILED 0' "$prof/sec" && grep -q '^FAILED 0' "$prof/sec" && ! grep -q '^FAIL ' "$prof/sec" && grep -q '^PASS job survives' "$prof/sec" && grep -q '^PEOPLE-SEARCH FAILED 0' "$prof/sec" && grep -q '^PODCASTS FAILED 0' "$prof/sec" && grep -q '^IMPORTS FAILED 0' "$prof/sec" && grep -q '^QUICK-REVIEW FAILED 0' "$prof/sec" && grep -q '^DONE' "$prof/out" && ! grep -qE '^(FAIL|ERRORS|CRASH)' "$prof/out"
