#!/usr/bin/env bash
# Browser checks at three screen sizes, in a separate copy of the app. No AI is billed.
cd "$(dirname "$0")/../.." || exit 1
dc() { docker compose -p "${LWA_TEST_PROJECT:-lwa-test}" -f compose.yaml -f tests/e2e/compose.test.yaml "$@"; }
trap 'dc down -v >/dev/null 2>&1' EXIT
dc up -d --build >/dev/null 2>&1 || { echo "could not start"; exit 1; }
for _ in $(seq 60); do curl -sf http://127.0.0.1:${LWA_TEST_PORT:-8091}/api >/dev/null && break; sleep 2; done
npx --no-install playwright test "$@"
