#!/usr/bin/env bash
# Build (and optionally push) baked API + nginx images.
#   export REGISTRY=registry.example.com/myproject
#   export TAG=$(git rev-parse --short HEAD)
#   ./scripts/build-push.sh          # build only
#   ./scripts/build-push.sh --push   # build + push (needs docker login)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

REGISTRY="${REGISTRY:-hst-mpp}"
TAG="${TAG:-$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M)}"
PUSH=0
if [[ "${1:-}" == "--push" ]]; then
  PUSH=1
fi

API_IMAGE="${REGISTRY}/hst-map-api:${TAG}"
NGINX_IMAGE="${REGISTRY}/hst-map-nginx:${TAG}"

echo "==> Preflight"
test -f data_source_v2/hst_cluster.sqlite
test -d data_source_v2/cluster_samples

echo "==> npm check + test"
npm ci
npm run check
npm test

echo "==> UI build (base=/ VITE_API_BASE=/api)"
cd hst-ui
npm ci
npm run build
cd "$ROOT"
test -f deploy/nginx/html/hst-ui/index.html

echo "==> docker build $API_IMAGE"
docker build -t "$API_IMAGE" -f Dockerfile .

echo "==> docker build $NGINX_IMAGE"
docker build -t "$NGINX_IMAGE" -f Dockerfile.nginx .

echo "Built:"
echo "  $API_IMAGE"
echo "  $NGINX_IMAGE"

if [[ "$PUSH" -eq 1 ]]; then
  echo "==> docker push"
  docker push "$API_IMAGE"
  docker push "$NGINX_IMAGE"
  echo "Pushed to registry."
else
  echo "Skip push (pass --push after docker login)."
fi

echo "Host:"
echo "  export REGISTRY=$REGISTRY TAG=$TAG"
echo "  docker compose -f docker-compose.prod.yml pull && up -d"
