# data_source (v1 — rollback only)

Runtime default is now **`data_source_v2/`**. This tree is kept for rollback.

To run v1 again, set:

- `HST_CLUSTER_DB=…/data_source/hst_cluster.sqlite`
- `HST_CLUSTER_SAMPLES_DIR=…/data_source/cluster_samples`

and mount `./data_source` in compose (see `DEPLOYMENT.md`).

```
data_source/
  hst_cluster.sqlite          # npm run merge:db (v1 FAISS)
  cluster_samples/            # npm run enrich:samples
```
