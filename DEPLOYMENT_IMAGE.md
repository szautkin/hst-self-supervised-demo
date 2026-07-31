# Deployment Guide — baked images + private registry

Preferred production path for **`hst-mpp.testapp.ca`**: build images that include the v2 DB, samples, and UI; push to a **private registry**; on the host only **login → pull → compose up**.

For local/dev volume mounts and offline merge steps, see [`DEPLOYMENT.md`](DEPLOYMENT.md).

**No Redis.** DataLink cache lives in SQLite inside the API image (`publisher_image_links`).  
**Read-only in production:** sync/enrich POSTs return 403 (Express + nginx).

---

## Public URL layout

| What | URL |
|------|-----|
| UI (SPA) | `https://hst-mpp.testapp.ca/` |
| API | `https://hst-mpp.testapp.ca/api/…` |
| Samples | `https://hst-mpp.testapp.ca/api/cluster-samples/…` |
| Liveness | `https://hst-mpp.testapp.ca/api/health` |
| Readiness | `https://hst-mpp.testapp.ca/api/ready` |

Single hostname. nginx serves the UI at `/` and proxies `/api/` to the Node container (strip the `/api` prefix so Express routes stay `/health`, `/hst-observations`, …).

### DNS (only this name)

| Type | Name | Value |
|------|------|--------|
| **A** | `hst-mpp.testapp.ca` | VM public IPv4 |
| **AAAA** (optional) | `hst-mpp.testapp.ca` | VM public IPv6 |

No separate API hostname. No `www` unless you add it later.

TLS cert must cover **`hst-mpp.testapp.ca`** (Let's Encrypt HTTP-01 on that name).

### Issue / renew certs

1. Point DNS at the VM and ensure port **80** reaches nginx (ACME webroot).
2. Bring stack up so HTTP `server_name hst-mpp.testapp.ca` serves `/.well-known/acme-challenge/` (HTTPS may fail until the cert exists — use HTTP-only bootstrap if needed).
3. Issue:

```bash
# optional: CERTBOT_EMAIL=you@example.com
./deploy/issue-cert-hst-mpp.sh
docker compose exec nginx nginx -s reload
```

4. Renew (cron): [`deploy/renew-letsencrypt.sh`](deploy/renew-letsencrypt.sh) renews all certs in `deploy/certbot/conf`, including `hst-mpp.testapp.ca`.

Nginx configs:

- Shared host: [`deploy/nginx/default.conf`](deploy/nginx/default.conf) (HST blocks for `hst-mpp.testapp.ca`)
- Image / HST-only: [`deploy/nginx/hst-mpp.conf`](deploy/nginx/hst-mpp.conf)

---

## What gets baked

| Image | Contents |
|-------|----------|
| `${REGISTRY}/hst-map-api:${TAG}` | Node API + `data_source_v2/` (sqlite + samples) |
| `${REGISTRY}/hst-map-nginx:${TAG}` | nginx (HST-only conf) + static UI at site root |

**Not baked (host volumes only):** Let's Encrypt under `deploy/certbot/conf` and `www`.

---

## App / nginx wiring (required for `/api`)

When implementing images:

1. **Vite** — `base: "/"` (UI at domain root, not `/hst-ui/`).
2. **UI API prefix** — all fetches and the resolve-links worker use `/api/…` in production (e.g. `VITE_API_BASE=/api` or a small `apiBase` helper). Dev proxy can map `/api` → `http://127.0.0.1:8080`.
3. **Sample URLs** — `SAMPLE_IMAGE_BASE_URL=/api/cluster-samples` in the API container so gallery paths match the public URL.
4. **nginx** (concept):

```nginx
server {
  server_name hst-mpp.testapp.ca;
  # listen 443 ssl; certs for hst-mpp.testapp.ca

  location /api/ {
    proxy_pass http://hst-map-api:8080/;   # strip /api
    proxy_http_version 1.1;
    proxy_read_timeout 120s;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  # block admin writes at edge (paths as seen after strip → still posted as /api/enrich-...)
  location = /api/enrich-hst-image-links { return 403; }
  location = /api/sync-hst-observations { return 403; }
  location = /api/sync-hst-published-ids { return 403; }

  location / {
    root /usr/share/nginx/html;
    try_files $uri $uri/ /index.html;
  }
}
```

Express stays mounted at `/` inside the container; only the public URL is under `/api`.

---

## Prerequisites (workstation)

1. Offline data ready:

```bash
npm run merge:db:v2
npm run vocab:collections:v2
npm run enrich:samples:v2
npm run thumbs:samples:v2
```

2. Layout present:

```
data_source_v2/
  hst_cluster.sqlite
  cluster_samples/
    *.jpg
    thumbs/
```

3. Docker logged into the private registry:

```bash
export REGISTRY=registry.example.com/myproject
export TAG=$(git rev-parse --short HEAD)

docker login registry.example.com
```

---

## Build and push

```bash
./scripts/build-push.sh
```

Manual equivalent:

```bash
npm ci && npm run check && npm test
cd hst-ui && npm ci && npm run build && cd ..

docker build -t "${REGISTRY}/hst-map-api:${TAG}" -f Dockerfile .
docker build -t "${REGISTRY}/hst-map-nginx:${TAG}" -f Dockerfile.nginx .

docker push "${REGISTRY}/hst-map-api:${TAG}"
docker push "${REGISTRY}/hst-map-nginx:${TAG}"
```

---

## Host run (pull only)

**Shared VM** (host nginx already on 80/443 — e.g. `rafts-service`): follow **[`deploy/host/README.md`](deploy/host/README.md)**. Pack with `./deploy/host/pack.sh`, copy the tarball, start API+UI on loopback, wire host nginx + certbot.

**Dedicated VM** (this stack owns 80/443):

```bash
export REGISTRY=registry.example.com/myproject
export TAG=<released-tag>

docker login registry.example.com
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml --profile with-nginx up -d
```

No rsync of `data_source_v2` onto the host.

---

## Smoke

```bash
BASE_URL=https://hst-mpp.testapp.ca/api ./scripts/smoke-prod.sh

curl -sS -o /dev/null -w '%{http_code}\n' https://hst-mpp.testapp.ca/
# expect 200 (UI)
```

---

## Rollback

```bash
export TAG=<previous-known-good-tag>
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

---

## Related

- [`DEPLOYMENT.md`](DEPLOYMENT.md) — offline merge, volume/local compose, systemd
- [`scripts/smoke-prod.sh`](scripts/smoke-prod.sh) — use `BASE_URL=…/api`
