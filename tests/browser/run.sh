#!/usr/bin/env bash
# Browser checks at three screen sizes, in a separate copy of the app. No AI is billed.
# Uses Playwright on this computer if it is installed; otherwise runs it inside Microsoft's Playwright image,
# so only Docker is needed (the image is about 3.7 GB on disk, downloaded once).
cd "$(dirname "$0")/../.." || exit 1
IMAGE=mcr.microsoft.com/playwright:v1.65.1-noble # keep in step with @playwright/test in package.json
# Throwaway secrets for the test copy (never your real .env values).
export DB_PASSWORD="${DB_PASSWORD:-test-$RANDOM$RANDOM}" JWT_SECRET="${JWT_SECRET:-test-$(head -c 24 /dev/urandom | base64)}"
export LWA_TEST_PORT="${LWA_TEST_PORT:-8091}" LWA_TEST_KEY="${LWA_TEST_KEY:-sk-ant-test-000000000000000000000000}"
dc() { docker compose -p "${LWA_TEST_PROJECT:-lwa-test}" -f compose.yaml -f tests/e2e/compose.test.yaml "$@"; }
trap 'dc down -v >/dev/null 2>&1' EXIT
dc up -d --build >/dev/null 2>&1 || { echo "could not start"; exit 1; }
up() { for _ in $(seq 60); do curl -sf "http://127.0.0.1:$LWA_TEST_PORT/api" >/dev/null && return; sleep 2; done; }
up
# An admin (signed up with the one-time setup code the empty copy prints) and a learner, made once for every spec
# and screen size: sign-ups are limited to 10 per 15 minutes. Throwaway, like the copy.
code=$(dc logs backend 2>/dev/null | sed -n 's/.*Setup code: \([A-Z0-9-]*\).*/\1/p' | tail -1)
export LWA_ADMIN_EMAIL="pw-admin-$RANDOM$RANDOM@example.invalid" LWA_ADMIN_PASSWORD="Pw-admin-$RANDOM$RANDOM!x"
export LWA_LEARNER_EMAIL="pw-learner-$RANDOM$RANDOM@example.invalid" LWA_LEARNER_PASSWORD="Pw-learner-$RANDOM$RANDOM!x"
signup() { curl -sf -o /dev/null -H 'Content-Type: application/json' -d "{\"name\":\"$1\",\"email\":\"$2\",\"password\":\"$3\",\"setupCode\":\"${4:-}\"}" "http://127.0.0.1:$LWA_TEST_PORT/api/auth/register"; }
if ! { signup 'Test Admin' "$LWA_ADMIN_EMAIL" "$LWA_ADMIN_PASSWORD" "$code" && signup 'Test Learner' "$LWA_LEARNER_EMAIL" "$LWA_LEARNER_PASSWORD"; }; then
  echo "could not sign up the test admin and learner"; exit 1
fi
# Sign-ups and sign-ins are limited (10 per 15 minutes) and every spec signs in again at each screen size, so each
# size runs on its own after a restart, which clears the counts (as in tests/e2e/run.sh).
if command -v npx >/dev/null && npx --no-install playwright --version >/dev/null 2>&1; then
  pw() { npx --no-install playwright test "$@"; }
else
  inside() { docker run --rm --network host --ipc=host -u "$(id -u):$(id -g)" -e HOME=/tmp -e LWA_TEST_PORT -e PW_CHANNEL=chromium -e LWA_ADMIN_EMAIL -e LWA_ADMIN_PASSWORD -e LWA_LEARNER_EMAIL -e LWA_LEARNER_PASSWORD -v "$PWD":/app -w /app "$IMAGE" "$@"; }
  [ -d node_modules/@playwright/test ] || inside npm ci --no-audit --no-fund >/dev/null || { echo "could not install the test tools"; exit 1; }
  pw() { inside npx --no-install playwright test "$@"; }
fi
# Each size keeps its own results (a run clears its output folder), and Ctrl+C stops them all. Asked for a size
# with --project, it runs just as asked.
trap 'exit 130' INT
sizes="desktop laptop phone" # the projects in playwright.config.mjs
case " $* " in *" --project"*) sizes=asked ;; esac
failed=0
for size in $sizes; do
  dc restart backend >/dev/null 2>&1; up
  if [ "$size" = asked ]; then pw "$@" || failed=1; else pw --project "$size" --output "test-results/$size" "$@" || failed=1; fi
done
exit "$failed"
