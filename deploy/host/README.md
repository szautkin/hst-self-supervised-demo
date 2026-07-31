# Host deploy — shared VM (images already pulled)

For `rafts-service`-style hosts where **host nginx already owns ports 80/443**.

You do **not** run the baked `hst-mpp.conf` from the nginx image on public ports. That config talks to Docker hostname `hst-map-api` and expects TLS files inside the container — that is why you saw:

```text
host not found in upstream "hst-map-api"
```

## What runs where

| Piece | Process | Address |
|-------|---------|---------|
| API | container `hst-map-api` | `127.0.0.1:8080` |
| UI files | container `hst-map-nginx` + **ui-only** conf | `127.0.0.1:8088` |
| Public TLS + routing | **host** nginx | `:80` / `:443` |

```
Internet → host nginx :443
              ├─ /api/*  → 127.0.0.1:8080  (API container)
              └─ /*      → 127.0.0.1:8088  (UI container)
```

## Files you need on the VM

Copy this bundle into `~/hst_cluster/` (not only the two images):

```text
hst_cluster/
  docker-compose.prod.yml
  deploy/
    nginx/hst-mpp-ui.conf              # override for UI container
    host/hst-mpp.testapp.ca.conf       # host nginx (HTTPS)
    host/hst-mpp.testapp.ca.http-bootstrap.conf
    host/start-containers.sh
    host/README.md
    issue-cert-hst-mpp.sh
    renew-letsencrypt.sh
```

From your laptop (repo root):

```bash
./deploy/host/pack.sh
# scp deploy/host/hst-mpp-host-deploy.tgz ubuntu@rafts-service:~/
# on VM:
mkdir -p ~/hst_cluster && tar -xzf ~/hst-mpp-host-deploy.tgz -C ~/hst_cluster
```

## Step-by-step on the VM

### 1. Start containers

```bash
cd ~/hst_cluster
export REGISTRY=images.canfar.net/private-test
export TAG=0.0.1
chmod +x deploy/host/start-containers.sh deploy/*.sh
./deploy/host/start-containers.sh
```

Expect:

- `hst-map-api` → `127.0.0.1:8080->8080`
- `hst-map-nginx` → `127.0.0.1:8088->80` (**Up**, not Restarting)

```bash
curl -sS http://127.0.0.1:8080/health
curl -sS http://127.0.0.1:8080/ready
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/
```

### 2. Host nginx — HTTP bootstrap (before cert exists)

```bash
sudo mkdir -p /var/www/certbot
sudo cp deploy/host/hst-mpp.testapp.ca.http-bootstrap.conf \
  /etc/nginx/sites-available/hst-mpp.testapp.ca.conf
sudo ln -sf /etc/nginx/sites-available/hst-mpp.testapp.ca.conf \
  /etc/nginx/sites-enabled/hst-mpp.testapp.ca.conf
sudo nginx -t && sudo systemctl reload nginx
```

If this host uses `conf.d/` instead of `sites-enabled/`:

```bash
sudo cp deploy/host/hst-mpp.testapp.ca.http-bootstrap.conf \
  /etc/nginx/conf.d/hst-mpp.testapp.ca.conf
sudo nginx -t && sudo systemctl reload nginx
```

### 3. DNS + cert

Point `hst-mpp.testapp.ca` A/AAAA at this VM, then:

```bash
# optional: export CERTBOT_EMAIL=you@example.com
./deploy/issue-cert-hst-mpp.sh
```

### 4. Switch host nginx to HTTPS

```bash
sudo cp deploy/host/hst-mpp.testapp.ca.conf \
  /etc/nginx/sites-available/hst-mpp.testapp.ca.conf
# or conf.d/ if that is what you use
sudo nginx -t && sudo systemctl reload nginx
```

### 5. Smoke

```bash
curl -sS https://hst-mpp.testapp.ca/api/health
curl -sS https://hst-mpp.testapp.ca/api/ready
curl -sS -o /dev/null -w '%{http_code}\n' https://hst-mpp.testapp.ca/
```

### Renew (cron)

```bash
# daily/weekly
~/hst_cluster/deploy/renew-letsencrypt.sh
```

## Manual container start (if compose is awkward)

```bash
export REGISTRY=images.canfar.net/private-test TAG=0.0.1
docker rm -f hst-map-api hst-map-nginx 2>/dev/null || true

docker run -d --name hst-map-api --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -e NODE_ENV=production -e PORT=8080 \
  -e HST_CLUSTER_DB=/app/data_source_v2/hst_cluster.sqlite \
  -e HST_CLUSTER_SAMPLES_DIR=/app/data_source_v2/cluster_samples \
  -e SAMPLE_IMAGE_BASE_URL=/api/cluster-samples \
  "${REGISTRY}/hst-map-api:${TAG}"

docker run -d --name hst-map-nginx --restart unless-stopped \
  -p 127.0.0.1:8088:80 \
  -v "$HOME/hst_cluster/deploy/nginx/hst-mpp-ui.conf:/etc/nginx/conf.d/default.conf:ro" \
  "${REGISTRY}/hst-map-nginx:${TAG}"
```

**Do not** run the nginx image without mounting `hst-mpp-ui.conf` — the baked config will crash looking for `hst-map-api`.
