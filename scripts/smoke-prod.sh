#!/usr/bin/env bash
# Post-deploy smoke for read-only v2 production.
# Usage: BASE_URL=https://hst-map-api.testapp.ca ./scripts/smoke-prod.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:8080}"
BASE_URL="${BASE_URL%/}"

echo "==> GET $BASE_URL/health (liveness)"
health="$(curl -sS -w '\n%{http_code}' "$BASE_URL/health")"
health_body="$(echo "$health" | sed '$d')"
health_code="$(echo "$health" | tail -n1)"
echo "$health_body"
test "$health_code" = "200"
echo "$health_body" | grep -q '"status":"ok"\|"status": "ok"'

echo "==> GET $BASE_URL/ready (readiness)"
ready="$(curl -sS -w '\n%{http_code}' "$BASE_URL/ready")"
ready_body="$(echo "$ready" | sed '$d')"
ready_code="$(echo "$ready" | tail -n1)"
echo "$ready_body"
test "$ready_code" = "200"
echo "$ready_body" | grep -q '"ok":true\|"ok": true'
echo "$ready_body" | grep -q '"samplesReady":true\|"samplesReady": true'

echo "==> POST enrich disabled (expect 403)"
enrich_code="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/enrich-hst-image-links")"
echo "HTTP $enrich_code"
test "$enrich_code" = "403"

echo "==> GET /hst-observations?limit=1"
obs_code="$(curl -sS -o /dev/null -w '%{http_code}' "$BASE_URL/hst-observations?limit=1")"
echo "HTTP $obs_code"
test "$obs_code" = "200"

echo "OK — smoke passed against $BASE_URL"
