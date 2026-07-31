# data_source_v2 (runtime volume — current default)

Mount this directory into the API container at `/app/data_source_v2`.

```
data_source_v2/
  hst_cluster.sqlite          # npm run merge:db:v2 (+ vocab:collections:v2)
  cluster_samples/            # npm run enrich:samples:v2
    thumbs/                   # npm run thumbs:samples:v2
  merge_report.log
  enrich_samples.log
```

After `npm run merge:db:v2`, run `npm run vocab:collections:v2` to rebuild
`column_value_collections` (dropdown vocab, ≤10 distinct values per column).

Env:

- `HST_CLUSTER_DB` → `…/hst_cluster.sqlite`
- `HST_CLUSTER_SAMPLES_DIR` → `…/cluster_samples`
- `SAMPLE_IMAGE_BASE_URL` → `/cluster-samples` (unchanged public URL)

v1 data remains under `../data_source/` for rollback (point env + compose volume back).
