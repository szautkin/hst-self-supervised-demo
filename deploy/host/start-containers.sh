#!/usr/bin/env bash
# Start API + UI sidecar on loopback (shared host; host nginx owns 80/443).
# Usage (from repo root on the VM):
#   export REGISTRY=images.canfar.net/private-test
#   export TAG=0.0.1
#   ./deploy/host/start-containers.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

: "${REGISTRY:?Set REGISTRY e.g. images.canfar.net/private-test}"
: "${TAG:?Set TAG e.g. 0.0.1}"

UI_CONF="$ROOT/deploy/nginx/hst-mpp-ui.conf"
if [[ ! -f "$UI_CONF" ]]; then
  echo "Missing $UI_CONF — copy the host deploy bundle first." >&2
  exit 1
fi

# Avoid old docker-compose --force-recreate ContainerConfig bug: rm then up.
docker rm -f hst-map-api hst-map-nginx 2>/dev/null || true

if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose -f docker-compose.prod.yml)
else
  COMPOSE=(docker-compose -f docker-compose.prod.yml)
fi

"${COMPOSE[@]}" pull
"${COMPOSE[@]}" --profile ui up -d

echo
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}' | sed -n '1p;/hst-map/p'
echo
echo "Smoke:"
echo "  curl -sS http://127.0.0.1:8080/health"
echo "  curl -sS http://127.0.0.1:8080/ready"
echo "  curl -sS -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:8088/"
