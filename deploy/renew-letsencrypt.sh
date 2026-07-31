#!/usr/bin/env bash
# Renew Let's Encrypt certs on the HOST and reload host nginx.
set -euo pipefail

sudo docker run --rm \
  -v /var/www/certbot:/var/www/certbot \
  -v /etc/letsencrypt:/etc/letsencrypt \
  certbot/certbot renew --webroot -w /var/www/certbot --quiet

sudo nginx -t
sudo systemctl reload nginx
echo "Renew + nginx reload OK"
