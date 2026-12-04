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
for _ in $(seq 60); do curl -sf "http://127.0.0.1:$LWA_TEST_PORT/api" >/dev/null && break; sleep 2; done
if command -v npx >/dev/null && npx --no-install playwright --version >/dev/null 2>&1; then
  npx --no-install playwright test "$@"
else
  inside() { docker run --rm --network host --ipc=host -u "$(id -u):$(id -g)" -e HOME=/tmp -e LWA_TEST_PORT -e PW_CHANNEL=chromium -v "$PWD":/app -w /app "$IMAGE" "$@"; }
  [ -d node_modules/@playwright/test ] || inside npm ci --no-audit --no-fund >/dev/null || { echo "could not install the test tools"; exit 1; }
  inside npx --no-install playwright test "$@"
fi
