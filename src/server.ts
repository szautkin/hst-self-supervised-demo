import express, { type Request, type Response } from "express";
import { z } from "zod";
import {
  clusterSamplesDir,
  getClusterFacets,
  getClusterMenu,
  getDbHealthStats,
  getFilterCollections,
  getParamFacets,
  initDb,
  isDbReady
} from "./db.js";
import {
  buildLabeledObservationsVotable,
  enrichPublisherImageLinks,
  getLocalHstPage,
  getLocalHstPageByCluster,
  getObservationDetail,
  getOrFetchImageLinks,
  mapPublisherIds,
  resolveImageLinksBatch,
  syncAllPublishedIds,
  syncHstObservationsPage,
  type ImageLinksResponse,
  type ObservationDetailResponse,
  type ResolveLinksBatchResponse
} from "./service.js";
import type {
  ClusterMenuItem,
  FilterCollectionsResponse,
  HealthResponseBody,
  HstPageResponseBody,
  MapRequestBody,
  MapResponseBody,
  ObservationFilters,
  ParamFacetsResponse,
  ReadyResponseBody,
  SyncHstRequestBody,
  SyncHstResponseBody
} from "./types.js";
import { FUNNEL_DB_COLUMNS, hasObservationFilters, normalizeStringList } from "./observationFilters.js";
import { ADMIN_WRITES_DISABLED_MESSAGE, adminWritesDisabled } from "./prodGuards.js";

const app = express();
const port = Number(process.env.PORT ?? 8080);

if (!process.env.SAMPLE_IMAGE_BASE_URL) {
  process.env.SAMPLE_IMAGE_BASE_URL = "/cluster-samples";
}

initDb();
app.use(express.json({ limit: "1mb" }));

// Minimal request logging (method, path, status, duration) — no body/PII.
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    // eslint-disable-next-line no-console
    console.log(
      `${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`
    );
  });
  next();
});

app.use("/cluster-samples", express.static(clusterSamplesDir, { fallthrough: false, maxAge: "1d" }));

const mapBodySchema = z.object({
  publisherIds: z.array(z.string().min(1)).max(10000)
});

const syncBodySchema = z.object({
  limit: z.number().int().min(1).max(1000).optional(),
  cursor: z.string().min(1).optional()
});

/** Accept repeated query keys and/or comma-separated values → string[]. */
const multiStringQuery = z.preprocess((value) => {
  if (value == null || value === "") return undefined;
  const list = normalizeStringList(value);
  return list.length > 0 ? list : undefined;
}, z.array(z.string().min(1)).min(1).max(200).optional());

const observationFilterSchema = {
  instrument: multiStringQuery,
  filter: multiStringQuery,
  calLev: multiStringQuery,
  dataType: multiStringQuery,
  obsType: multiStringQuery,
  proposalId: z.string().min(1).optional(),
  algorithmName: z.string().min(1).optional(),
  provenanceName: z.string().min(1).optional(),
  obsId: z.string().min(1).optional(),
  publisherId: z.string().min(1).optional(),
  productId: z.string().min(1).optional(),
  targetName: z.string().min(1).optional(),
  piName: z.string().min(1).optional(),
  raMin: z.coerce.number().finite().optional(),
  raMax: z.coerce.number().finite().optional(),
  decMin: z.coerce.number().finite().optional(),
  decMax: z.coerce.number().finite().optional(),
  startDateMin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startDateMax: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  intTimeMin: z.coerce.number().finite().optional(),
  intTimeMax: z.coerce.number().finite().optional()
};

const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(100),
  cursor: z.string().min(1).optional(),
  page: z.coerce.number().int().min(1).optional(),
  ...observationFilterSchema
});

const clusterLabelsTransform = z
  .string()
  .min(1)
  .transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean))
  .refine((arr) => arr.length > 0 && arr.length <= 200, "clusterLabels must contain 1..200 values");

const clusterPageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(100),
  cursor: z.string().min(1).optional(),
  page: z.coerce.number().int().min(1).optional(),
  mode: z.enum(["include", "exclude"]),
  clusterLabels: clusterLabelsTransform,
  ...observationFilterSchema
});

const clusterFacetsQuerySchema = z
  .object({
    mode: z.enum(["include", "exclude"]).optional(),
    clusterLabels: z
      .string()
      .min(1)
      .transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean))
      .refine((arr) => arr.length > 0 && arr.length <= 200, "clusterLabels must contain 1..200 values")
      .optional(),
    ...observationFilterSchema
  })
  .superRefine((val, ctx) => {
    if (val.mode && !val.clusterLabels) {
      ctx.addIssue({
        code: "custom",
        message: "clusterLabels is required when mode is set",
        path: ["clusterLabels"]
      });
    }
    if (val.clusterLabels && !val.mode) {
      ctx.addIssue({
        code: "custom",
        message: "mode is required when clusterLabels is set",
        path: ["mode"]
      });
    }
  });

function filtersFromQuery(q: Record<string, unknown>): ObservationFilters | undefined {
  const filters: ObservationFilters = {};
  const multiKeys = ["instrument", "filter", "calLev", "dataType", "obsType"] as const;
  for (const key of multiKeys) {
    const v = q[key];
    if (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string")) {
      filters[key] = v as string[];
    }
  }
  const strKeys = [
    "proposalId",
    "algorithmName",
    "provenanceName",
    "obsId",
    "publisherId",
    "productId",
    "targetName",
    "piName",
    "startDateMin",
    "startDateMax"
  ] as const;
  for (const key of strKeys) {
    const v = q[key];
    if (typeof v === "string" && v.length > 0) {
      filters[key] = v;
    }
  }
  const numKeys = ["raMin", "raMax", "decMin", "decMax", "intTimeMin", "intTimeMax"] as const;
  for (const key of numKeys) {
    const v = q[key];
    if (typeof v === "number" && Number.isFinite(v)) {
      filters[key] = v;
    }
  }
  return hasObservationFilters(filters) ? filters : undefined;
}

const syncAllBodySchema = z.object({
  chunkSize: z.number().int().min(1).max(500).default(100)
});

const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "HST Cluster API",
    version: "1.0.0",
    description: "HST observation + cluster label + image link API"
  },
  servers: [{ url: "https://hst-map-api.testapp.ca" }],
  paths: {
    "/health": {
      get: {
        summary: "Liveness — process is up",
        responses: { "200": { description: "status ok" } }
      }
    },
    "/ready": {
      get: {
        summary: "Readiness — DB hydrated and samples on disk",
        responses: {
          "200": { description: "ok, labeledCount, clusterCount, samplesReady" },
          "503": { description: "not ready" }
        }
      }
    },
    "/cluster-menu": {
      get: { summary: "Cluster gallery stubs (label, member count, sample image path)", responses: { "200": { description: "Menu items" } } }
    },
    "/cluster-facets": {
      get: {
        summary: "Working-set cluster facets (distinct labels + counts + sample paths)",
        parameters: [
          { name: "mode", in: "query", schema: { type: "string", enum: ["include", "exclude"] } },
          { name: "clusterLabels", in: "query", schema: { type: "string", example: "26,61" } },
          { name: "instrument", in: "query", schema: { type: "string" } },
          { name: "proposalId", in: "query", schema: { type: "string" } },
          { name: "filter", in: "query", schema: { type: "string" } }
        ],
        responses: { "200": { description: "Facet items" } }
      }
    },
    "/cluster-samples/{file}": {
      get: { summary: "Static cluster sample thumbnails", responses: { "200": { description: "Image" } } }
    },
    "/map-publisher-ids": {
      post: {
        summary: "Map publisher IDs to cluster labels",
        requestBody: { required: true },
        responses: { "200": { description: "Mapped" } }
      }
    },
    "/sync-hst-published-ids": {
      post: { summary: "Backfill HST rows for all mapped publisher IDs", responses: { "200": { description: "Sync summary" } } }
    },
    "/enrich-hst-image-links": {
      post: { summary: "Resolve and store DataLink image URLs", responses: { "200": { description: "Enrichment summary" } } }
    },
    "/hst-observations/filter-collections": {
      get: {
        summary: "Prebuilt low-cardinality column value collections for filter dropdowns",
        parameters: [
          { name: "columns", in: "query", schema: { type: "string", example: "instrument,cal_lev" } }
        ],
        responses: { "200": { description: "Collections map" } }
      }
    },
    "/hst-observations/param-facets": {
      get: {
        summary: "Live funnel param facets (DISTINCT/count with upstream-only funnel filters)",
        parameters: [
          { name: "columns", in: "query", schema: { type: "string", example: "instrument,filter,cal_lev" } },
          { name: "instrument", in: "query", schema: { type: "string" } },
          { name: "filter", in: "query", schema: { type: "string" } }
        ],
        responses: { "200": { description: "Facets map" } }
      }
    },
    "/hst-observations": {
      get: {
        summary: "Paginated HST rows",
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer", default: 100 } },
          { name: "cursor", in: "query", schema: { type: "string", nullable: true } },
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, nullable: true } },
          { name: "instrument", in: "query", schema: { type: "string" } },
          { name: "proposalId", in: "query", schema: { type: "string" } },
          { name: "filter", in: "query", schema: { type: "string" } }
        ],
        responses: { "200": { description: "Page response" } }
      }
    },
    "/hst-observations/image-links": {
      get: {
        summary: "Cache-first DataLink links for one publisherId (UI hover prefetch)",
        parameters: [
          { name: "publisherId", in: "query", required: true, schema: { type: "string" } }
        ],
        responses: { "200": { description: "Links + status ready|empty|error" } }
      }
    },
    "/hst-observations/resolve-links": {
      post: {
        summary: "Batch resolve DataLink for publisherIds (page-load; concurrency-capped)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  publisherIds: { type: "array", items: { type: "string" }, maxItems: 500 }
                },
                required: ["publisherIds"]
              }
            }
          }
        },
        responses: { "200": { description: "All items with status ready|empty|error" } }
      }
    },
    "/hst-observations/detail": {
      get: {
        summary: "Full labeled observation + DataLink links",
        parameters: [
          { name: "publisherId", in: "query", required: true, schema: { type: "string" } }
        ],
        responses: { "200": { description: "Observation detail" }, "404": { description: "Not found" } }
      }
    },
    "/hst-observations/export-votable": {
      post: {
        summary: "Export selected labeled_observations as VOTable",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  publisherIds: { type: "array", items: { type: "string" }, maxItems: 500 }
                },
                required: ["publisherIds"]
              }
            }
          }
        },
        responses: { "200": { description: "VOTable XML attachment" } }
      }
    },
    "/hst-observations/by-cluster": {
      get: {
        summary: "Paginated HST rows with include/exclude cluster filters",
        parameters: [
          { name: "mode", in: "query", required: true, schema: { type: "string", enum: ["include", "exclude"] } },
          { name: "clusterLabels", in: "query", required: true, schema: { type: "string", example: "26,61" } },
          { name: "limit", in: "query", schema: { type: "integer", default: 100 } },
          { name: "cursor", in: "query", schema: { type: "string", nullable: true } },
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, nullable: true } },
          { name: "instrument", in: "query", schema: { type: "string" } },
          { name: "proposalId", in: "query", schema: { type: "string" } },
          { name: "filter", in: "query", schema: { type: "string" } }
        ],
        responses: { "200": { description: "Filtered page response" } }
      }
    }
  }
};

app.get("/openapi.json", (_req: Request, res: Response) => {
  res.json(openApiSpec);
});

app.get("/docs", (_req: Request, res: Response) => {
  res.type("html").send(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>HST API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: '/openapi.json',
        dom_id: '#swagger-ui'
      });
    </script>
  </body>
</html>`);
});

app.get("/health", (_req: Request, res: Response<HealthResponseBody>) => {
  res.status(200).json({ status: "ok" });
});

app.get("/ready", (_req: Request, res: Response<ReadyResponseBody>) => {
  const stats = getDbHealthStats();
  const ok = isDbReady(stats);
  res.status(ok ? 200 : 503).json({
    ok,
    labeledCount: stats.labeledCount,
    clusterCount: stats.clusterCount,
    samplesReady: stats.samplesReady
  });
});

app.get("/cluster-menu", (_req: Request, res: Response<{ items: ClusterMenuItem[] }>) => {
  const items = getClusterMenu();
  return res.json({ items });
});

app.get("/cluster-facets", (req: Request, res: Response<{ items: ClusterMenuItem[] } | { error: string }>) => {
  const parsed = clusterFacetsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.message });
  }

  const items = getClusterFacets(
    parsed.data.mode,
    parsed.data.clusterLabels ?? [],
    filtersFromQuery(parsed.data)
  );
  return res.json({ items });
});

app.get(
  "/hst-observations/filter-collections",
  (req: Request, res: Response<FilterCollectionsResponse | { error: string }>) => {
    const columnsRaw = typeof req.query.columns === "string" ? req.query.columns : "";
    const columns = columnsRaw
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
    return res.json(getFilterCollections(columns.length > 0 ? columns : undefined));
  }
);

const paramFacetsQuerySchema = z.object({
  columns: z.string().optional(),
  ...observationFilterSchema
});

app.get(
  "/hst-observations/param-facets",
  (req: Request, res: Response<ParamFacetsResponse | { error: string }>) => {
    const parsed = paramFacetsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }
    const columnsRaw = parsed.data.columns ?? "";
    const columns = columnsRaw
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
    const facets = getParamFacets(
      filtersFromQuery(parsed.data),
      columns.length > 0 ? columns : [...FUNNEL_DB_COLUMNS]
    );
    return res.json(facets);
  }
);

app.post(
  "/map-publisher-ids",
  (req: Request<unknown, MapResponseBody, MapRequestBody>, res: Response<MapResponseBody | { error: string }>) => {
    const parsed = mapBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    const result = mapPublisherIds(parsed.data.publisherIds);
    return res.json(result);
  }
);

app.post(
  "/sync-hst-observations",
  async (
    req: Request<unknown, SyncHstResponseBody, SyncHstRequestBody>,
    res: Response<SyncHstResponseBody | { error: string }>
  ) => {
    if (adminWritesDisabled()) {
      return res.status(403).json({ error: ADMIN_WRITES_DISABLED_MESSAGE });
    }
    const parsed = syncBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const result = await syncHstObservationsPage(parsed.data.limit ?? 200, parsed.data.cursor ?? null);
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown sync error";
      return res.status(500).json({ error: message });
    }
  }
);

app.post(
  "/sync-hst-published-ids",
  async (req: Request, res: Response<{ chunks: number; fetched: number; upserted: number } | { error: string }>) => {
    if (adminWritesDisabled()) {
      return res.status(403).json({ error: ADMIN_WRITES_DISABLED_MESSAGE });
    }
    const parsed = syncAllBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const result = await syncAllPublishedIds(parsed.data.chunkSize);
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown sync-all error";
      return res.status(500).json({ error: message });
    }
  }
);

app.post(
  "/enrich-hst-image-links",
  async (
    req: Request,
    res: Response<{ chunks: number; attempted: number; updated: number; failed: number } | { error: string }>
  ) => {
    if (adminWritesDisabled()) {
      return res.status(403).json({ error: ADMIN_WRITES_DISABLED_MESSAGE });
    }
    const parsed = syncAllBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const result = await enrichPublisherImageLinks(parsed.data.chunkSize);
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown enrich error";
      return res.status(500).json({ error: message });
    }
  }
);

const imageLinksQuerySchema = z.object({
  publisherId: z.string().min(1)
});

app.get(
  "/hst-observations/image-links",
  async (req: Request, res: Response<ImageLinksResponse | { error: string }>) => {
    const parsed = imageLinksQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    const result = await getOrFetchImageLinks(parsed.data.publisherId);
    return res.json(result);
  }
);

const resolveLinksBodySchema = z.object({
  publisherIds: z.array(z.string().min(1)).min(1).max(500)
});

app.post(
  "/hst-observations/resolve-links",
  async (req: Request, res: Response<ResolveLinksBatchResponse | { error: string }>) => {
    const parsed = resolveLinksBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const result = await resolveImageLinksBatch(parsed.data.publisherIds);
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown resolve error";
      return res.status(500).json({ error: message });
    }
  }
);

app.get(
  "/hst-observations/detail",
  async (req: Request, res: Response<ObservationDetailResponse | { error: string }>) => {
    const parsed = imageLinksQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const result = await getObservationDetail(parsed.data.publisherId);
      if (!result) {
        return res.status(404).json({ error: "Observation not found" });
      }
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown detail error";
      return res.status(500).json({ error: message });
    }
  }
);

const exportVotableBodySchema = z.object({
  publisherIds: z.array(z.string().min(1)).min(1).max(500)
});

app.post(
  "/hst-observations/export-votable",
  (req: Request, res: Response) => {
    const parsed = exportVotableBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const xml = buildLabeledObservationsVotable(parsed.data.publisherIds);
      res.setHeader("Content-Type", "application/x-votable+xml; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="hst-selection.vot"');
      return res.status(200).send(xml);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown export error";
      return res.status(500).json({ error: message });
    }
  }
);

app.get(
  "/hst-observations",
  (req: Request, res: Response<HstPageResponseBody | { error: string }>) => {
    const parsed = pageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const result = getLocalHstPage(
        parsed.data.limit,
        parsed.data.cursor ?? null,
        parsed.data.page ?? null,
        filtersFromQuery(parsed.data)
      );
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown page error";
      return res.status(409).json({ error: message });
    }
  }
);

app.get(
  "/hst-observations/by-cluster",
  (req: Request, res: Response<HstPageResponseBody | { error: string }>) => {
    const parsed = clusterPageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message });
    }

    try {
      const result = getLocalHstPageByCluster(
        parsed.data.limit,
        parsed.data.cursor ?? null,
        parsed.data.mode,
        parsed.data.clusterLabels,
        parsed.data.page ?? null,
        filtersFromQuery(parsed.data)
      );
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown cluster page error";
      return res.status(409).json({ error: message });
    }
  }
);

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`hst-cluster service listening on :${port}`);
});
