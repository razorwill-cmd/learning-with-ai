#!/usr/bin/env bash
# Start or stop an isolated public demo of Learning with AI with a free Cloudflare Tunnel.
# Usage: scripts/demo.sh [start|stop|url]
set -euo pipefail
cd "$(dirname "$0")/.."

cmd="${1:-start}"
EPHEMERAL_DB_PW="${DEMO_DB_PASSWORD:-$(openssl rand -hex 24 2>/dev/null || head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')}"
EPHEMERAL_JWT="${DEMO_JWT_SECRET:-$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}"
dc() {
  COMPOSE_PROFILES='' \
  DB_PASSWORD="$EPHEMERAL_DB_PW" \
  JWT_SECRET="$EPHEMERAL_JWT" \
  docker compose -p lwa-demo -f compose.yaml -f compose.demo.yaml "$@"
}

find_url() {
  dc logs tunnel 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -n 1 || true
}

case "$cmd" in
  start)
    echo "Starting isolated Learning with AI demo + Cloudflare Tunnel..."
    dc up -d --build
    ready=0
    for _ in $(seq 60); do
      if curl -sf "http://127.0.0.1:${LWA_DEMO_PORT:-8096}/api" >/dev/null 2>&1; then
        ready=1
        break
      fi
      sleep 2
    done
    if [ "$ready" -ne 1 ]; then
      echo "Demo backend did not become ready in time." >&2
      exit 1
    fi
    url=""
    for _ in $(seq 30); do
      url="$(find_url)"
      [ -n "$url" ] && break
      sleep 1
    done
    echo ""
    echo "Local demo:  http://127.0.0.1:${LWA_DEMO_PORT:-8096}"
    if [ -n "$url" ]; then
      echo "Public URL:  $url"
    else
      echo "Tunnel still starting — run 'scripts/demo.sh url' in a few seconds."
    fi
    echo "Stop anytime with: scripts/demo.sh stop"
    ;;
  url)
    url="$(find_url)"
    if [ -n "$url" ]; then
      echo "$url"
    else
      echo "No active tunnel URL found. Is the demo running? (scripts/demo.sh start)" >&2
      exit 1
    fi
    ;;
  stop)
    dc down -v
    echo "Demo stopped and ephemeral database removed."
    ;;
  *)
    echo "Usage: scripts/demo.sh [start|stop|url]" >&2
    exit 1
    ;;
esac
