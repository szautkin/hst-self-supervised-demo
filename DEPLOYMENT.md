# Deployment Guide (v2, Docker, read-only)

**Preferred production path (baked images + private registry):** see [`DEPLOYMENT_IMAGE.md`](DEPLOYMENT_IMAGE.md).

This file covers offline data prep, volume-mounted / local compose, systemd, and shared health/smoke notes.

Production API is **read-only** (`NODE_ENV=production` disables sync/enrich POSTs).  
**No Redis** — DataLink results persist in SQLite `publisher_image_links` (including empty resolves).

---

## Pre-deploy test gate (workstation)

Do not ship if this fails:

```bash
cd /home/starry/projects/hst-cluster   # or your checkout
npm ci
npm run check
npm test

cd hst-ui && npm ci && npm run build && cd ..
```

---

## Offline data prep (workstation only)

Merge and sample enrich are **offline**. Do **not** run them on the production host.

```bash
# Python deps (project-local target)
pip3 install --target .python_deps -r scripts/requirements-merge.txt

npm run merge:db:v2
npm run vocab:collections:v2
npm run enrich:samples:v2
npm run thumbs:samples:v2
```

Expected layout:

```
data_source_v2/
  hst_cluster.sqlite
  cluster_samples/
    0.jpg
    thumbs/
      0.jpg
    ...
```

v1 (`data_source/`) remains on disk for rollback only.

---

## Copy v2 data to the host

Sync DB + samples **before** `docker compose up` (API readiness requires hydrated DB + samples on disk).

```bash
# From workstation → host (adjust user/host/path)
rsync -a --delete \
  ./data_source_v2/hst_cluster.sqlite \
  ./data_source_v2/cluster_samples/ \
  user@host:/home/starry/projects/hst-cluster/data_source_v2/
```

Optional: `docker compose stop hst-map-api` on the host while replacing the SQLite file.

On the host, confirm:

- `data_source_v2/hst_cluster.sqlite` exists
- `cluster_samples/*.jpg` (+ `thumbs/`) present

---

## Docker Compose deploy (host)

```bash
cd /home/starry/projects/hst-cluster
git pull   # or rsync app tree without clobbering data_source_v2

cd hst-ui && npm ci && npm run build && cd ..

docker compose build hst-map-api
docker compose up -d
docker compose ps   # hst-map-api should become healthy (/ready)
```

Compose mounts `./data_source_v2` → `/app/data_source_v2`. Updating DB/samples does **not** require rebuilding the image.

Env (compose):

- `NODE_ENV=production` — admin write POSTs return **403**; process fails fast if `labeled_observations` is empty at startup
- `HST_CLUSTER_DB=/app/data_source_v2/hst_cluster.sqlite`
- `HST_CLUSTER_SAMPLES_DIR=/app/data_source_v2/cluster_samples`
- `SAMPLE_IMAGE_BASE_URL=/cluster-samples`

Nginx waits for API `service_healthy` (Docker HEALTHCHECK hits `GET /ready`).

---

## Health vs readiness

| Endpoint | Role | Success |
|----------|------|---------|
| `GET /health` | Liveness | Always **200** `{ "status": "ok" }` if the process is up |
| `GET /ready` | Readiness | **200** when `labeledCount > 0`, `clusterCount > 0`, and `samplesReady: true`; else **503** |

Container HEALTHCHECK and deploy smoke use **`/ready`**.

---

## Post-deploy smoke

```bash
BASE_URL=https://hst-map-api.testapp.ca ./scripts/smoke-prod.sh
# checks /health, /ready, enrich→403, /hst-observations?limit=1
```

Or manually:

```bash
curl -sS https://hst-map-api.testapp.ca/health          # {"status":"ok"}
curl -sS https://hst-map-api.testapp.ca/ready           # 200 + samplesReady:true
curl -sS -o /dev/null -w '%{http_code}\n' -X POST \
  https://hst-map-api.testapp.ca/enrich-hst-image-links  # 403
curl -sS -o /dev/null -w '%{http_code}\n' https://hst-map-api.testapp.ca/hst-ui/
```

Manual UI: filters modal, table, thumbs, empty-state message.

---

## Read-only production surface

**Enabled:** pages, facets, detail, resolve-links (fills SQLite cache), VOTable export, static samples/UI, map-publisher-ids.

**Disabled in production** (`NODE_ENV=production` → 403; nginx also `return 403`):

- `POST /sync-hst-observations`
- `POST /sync-hst-published-ids`
- `POST /enrich-hst-image-links`

Rebuild DB/samples offline, then rsync `data_source_v2/` again.

---

## TLS / certbot

Production hostname: **`hst-mpp.testapp.ca`** (see [`DEPLOYMENT_IMAGE.md`](DEPLOYMENT_IMAGE.md)).

```bash
# first issue (after DNS → this host)
./deploy/issue-cert-hst-mpp.sh
docker compose exec nginx nginx -s reload
```

Certs under `deploy/certbot/conf/live/hst-mpp.testapp.ca/`. Renew all:

- `deploy/renew-letsencrypt.sh`
- Cron: `17 3 * * * /home/starry/projects/hst-cluster/deploy/renew-letsencrypt.sh >> .../deploy/renew-letsencrypt.log 2>&1`

Legacy `hst-map-api.testapp.ca` renewal config may still exist under `deploy/certbot/conf/renewal/`; new deploys use **hst-mpp** only.

---

## Rollback to v1

Point compose env + volume at `data_source/`:

- `HST_CLUSTER_DB=/app/data_source/hst_cluster.sqlite`
- `HST_CLUSTER_SAMPLES_DIR=/app/data_source/cluster_samples`
- volume: `./data_source:/app/data_source`

Update Dockerfile defaults if running without compose env, then `docker compose up -d --build`.

---

## Option A: systemd (alternate)

Bare-metal unit: `deploy/systemd/hst-cluster.service` (v2 paths under `/home/starry/projects/hst-cluster`). Prefer Docker Compose for the production cutover described above.

```bash
npm ci && npm run build
sudo cp deploy/systemd/hst-cluster.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now hst-cluster
curl -sS http://127.0.0.1:8080/ready
```
