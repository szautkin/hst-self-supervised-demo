<p align="center">
  <img src="hst-ui/public/logo.png" alt="HST Self-Supervised" width="120" />
</p>

# HST Self-Supervised Demo

Interactive demo of a self-supervised framework for scalable content-based search in Hubble Space Telescope archives. Browse image clusters, mark keep/drop preferences, filter observations, and open previews with DataLink-backed metadata.

**Paper:** *A Self-Supervised Framework for Scalable Content-Based Search in Astronomical Data Archives* — **Teimoorinia et al. (2026)**

| | |
| --- | --- |
| **Model / paper code** | [hossteim/HST-Self-Supervised](https://github.com/hossteim/HST-Self-Supervised) |
| **This demo** | [szautkin/hst-self-supervised-demo](https://github.com/szautkin/hst-self-supervised-demo) |
| **Live demo** | [hst-mpp.testapp.ca](https://hst-mpp.testapp.ca/) |

Lead author of the research: **H. Teimoorinia** (Teimoorinia et al., 2026).  
Demo implementation: **Serhii Zautkin**.

**Data attribution:** This demo uses observation metadata, previews, and DataLink products from HST archives via [CANFAR](https://www.canfar.net/en/) / [CADC](https://www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/).

> The authors acknowledge the use of the Canadian Advanced Network for Astronomy Research ([CANFAR](https://www.canfar.net/en/)) Science Platform operated by the Canadian Astronomy Data Centre ([CADC](https://www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/)) and the Digital Research Alliance of Canada, with support from the National Research Council of Canada (NRC), the Canadian Space Agency (CSA), CANARIE, and the Canadian Foundation for Innovation (CFI).

---

## Stack

- **API:** Node.js + TypeScript + SQLite (`data_source_v2/hst_cluster.sqlite`)
- **UI:** React + Vite + Tailwind v4 + shadcn/ui (`hst-ui/`)
- **Deploy:** Docker Compose + nginx (see `DEPLOYMENT.md`)

## Quick start

```bash
npm install
npm run check
npm run test
npm run dev                 # API on :8080

cd hst-ui && npm install && npm run dev   # UI (Vite proxies /api)
```

Build the UI into the nginx static tree:

```bash
cd hst-ui && npm run build   # → deploy/nginx/html/hst-ui
```

Database and cluster samples default to:

- `HST_CLUSTER_DB` → `data_source_v2/hst_cluster.sqlite`
- `HST_CLUSTER_SAMPLES_DIR` → `data_source_v2/cluster_samples`

Offline rebuild (when source VOTable / parquet are available):

```bash
npm run merge:db:v2
npm run enrich:samples:v2
npm run thumbs:samples:v2
npm run vocab:collections:v2
```

## What you can do in the UI

1. Browse self-supervised **image clusters** and mark styles to keep or drop.
2. Apply observation filters (instrument, filter, proposal, coordinates, dates, …).
3. Step through a **query timeline** (undo / redo filter steps).
4. Open observation cards for zoomable previews, IDs, and FITS / package links.

## API (summary)

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness |
| `GET /ready` | Readiness (DB + samples) |
| `GET /cluster-facets` | Cluster gallery + counts |
| `GET /hst-observations` | Paginated observations (+ filters) |
| `GET /hst-observations/by-cluster` | Include/exclude by cluster labels |
| `GET /hst-observations/filter-collections` | Facet vocabularies |
| `GET /openapi.json` / `GET /docs` | OpenAPI + Swagger UI |

Sync/enrich `POST` routes are **disabled in production** (`NODE_ENV=production` → 403). Rebuild data offline and deploy `data_source_v2/`.

Full contract and ops notes: [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Related

- Research model & paper repository: [HST-Self-Supervised](https://github.com/hossteim/HST-Self-Supervised)
- Citation: Teimoorinia et al. (2026), *A Self-Supervised Framework for Scalable Content-Based Search in Astronomical Data Archives*
- Archive services: [CANFAR](https://www.canfar.net/en/), [CADC](https://www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/)

© 2026 HST Self-Supervised Demo
