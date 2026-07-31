#!/usr/bin/env bash
# Build a small tarball with everything the shared-host VM needs (no images, no DB).
# Run from anywhere; writes deploy/host/hst-mpp-host-deploy.tgz
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/deploy/host/hst-mpp-host-deploy.tgz"

tar -czf "$OUT" -C "$ROOT" \
  docker-compose.prod.yml \
  deploy/nginx/hst-mpp-ui.conf \
  deploy/host/hst-mpp.testapp.ca.conf \
  deploy/host/hst-mpp.testapp.ca.http-bootstrap.conf \
  deploy/host/start-containers.sh \
  deploy/host/README.md \
  deploy/issue-cert-hst-mpp.sh \
  deploy/renew-letsencrypt.sh

echo "Wrote $OUT"
echo "Copy to VM:"
echo "  scp \"$OUT\" ubuntu@rafts-service:~/"
echo "  ssh ubuntu@rafts-service 'mkdir -p ~/hst_cluster && tar -xzf ~/hst-mpp-host-deploy.tgz -C ~/hst_cluster'"
