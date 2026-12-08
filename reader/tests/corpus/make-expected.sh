#!/bin/sh
# What today's backend readers extract from each corpus file (unpdf 2.1.0 / mammoth 1.13.0, as in backend/package.json),
# into $1/expected/<file>.json, plus how long unpdf took. Run after fetch.sh and make-synthetic.sh.
set -eu
dir=$(cd "${1:?usage: make-expected.sh DIR}" && pwd); here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$dir/expected"
docker run --rm -v "$dir:/c" -v "$here/make-expected.mjs:/w/make-expected.mjs:ro" -w /w node:22-bookworm-slim sh -c \
  'npm init -y >/dev/null && npm install -s unpdf@2.1.0 mammoth@1.13.0 >/dev/null 2>&1 && node make-expected.mjs /c && chown -R '"$(id -u):$(id -g)"' /c/expected'
