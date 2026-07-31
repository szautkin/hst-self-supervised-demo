#!/usr/bin/env bash
# Issue Let's Encrypt cert for hst-mpp.testapp.ca (HTTP-01 webroot on the HOST).
#
# Prerequisites:
#   - DNS A/AAAA for hst-mpp.testapp.ca → this VM
#   - Host nginx serving /.well-known/acme-challenge/ from /var/www/certbot
#     (install deploy/host/hst-mpp.testapp.ca.http-bootstrap.conf first)
#   - Docker available (runs certbot/certbot image)
#
# Optional: CERTBOT_EMAIL=you@example.com
set -euo pipefail

EMAIL="${CERTBOT_EMAIL:-}"
EXTRA=()
if [[ -n "$EMAIL" ]]; then
  EXTRA+=(--email "$EMAIL" --agree-tos)
else
  EXTRA+=(--register-unsafely-without-email --agree-tos)
fi

sudo mkdir -p /var/www/certbot /etc/letsencrypt

echo "Issuing cert for hst-mpp.testapp.ca (webroot /var/www/certbot)…"
sudo docker run --rm \
  -v /var/www/certbot:/var/www/certbot \
  -v /etc/letsencrypt:/etc/letsencrypt \
  certbot/certbot certonly --webroot -w /var/www/certbot \
  -d hst-mpp.testapp.ca \
  --non-interactive \
  "${EXTRA[@]}"

echo "Done. Certs: /etc/letsencrypt/live/hst-mpp.testapp.ca/"
echo "Next: install deploy/host/hst-mpp.testapp.ca.conf and: sudo nginx -t && sudo systemctl reload nginx"
