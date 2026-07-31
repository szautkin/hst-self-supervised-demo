import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { parse } from "csv-parse/sync";
import { fileURLToPath } from "node:url";
import type {
  FilterCollectionsResponse,
  HstImageLink,
  HstObservationRecord,
  ObservationFilters,
  ParamFacetValue,
  ParamFacetsResponse
} from "./types.js";
import {
  appendLabeledFilters,
  appendLegacyFilters,
  filtersForFunnelFacet,
  FUNNEL_DB_COLUMNS,
  normalizeFilters
} from "./observationFilters.js";

export interface SourceCsvRow {
  publisher_id: string;
  map_id: string;
  cluster_label: string;
  drz_id: string;
  png_path: string;
  row_index: string;
  fingerprint: string;
  fingerprint_dim: string;
}

export interface ClusterMenuRow {
  clusterLabel: string;
  samplePublisherId: string | null;
  sampleImagePath: string;
  memberCount: number;
}

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const csvPath = path.resolve(projectRoot, "data_source/FAISS_Model_Final_Array.csv");
const dbPath = path.resolve(
  projectRoot,
  process.env.HST_CLUSTER_DB ?? "data_source_v2/hst_cluster.sqlite"
);
export const clusterSamplesDir = path.resolve(
  projectRoot,
  process.env.HST_CLUSTER_SAMPLES_DIR ?? "data_source_v2/cluster_samples"
);

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
fs.mkdirSync(clusterSamplesDir, { recursive: true });

export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

/** Sentinel row marking a successful empty DataLink resolve (negative cache). */
export const EMPTY_IMAGE_CACHE_URL = "urn:cadc:hst-cluster:empty";
export const EMPTY_IMAGE_CACHE_SEMANTICS = "urn:cadc:hst-cluster:empty";

const LO_SELECT = `
  publisher_id,
  obs_id,
  preview AS observation_uri,
  target_name,
  instrument AS instrument_name,
  proposal_id,
  COALESCE(collection, 'HST') AS collection,
  cluster_label,
  filter AS filter_name,
  product_id,
  ra,
  dec
`;

export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS labeled_observations (
      cluster_label TEXT NOT NULL,
      preview TEXT,
      collection TEXT,
      proposal_project TEXT,
      obs_id TEXT,
      product_id TEXT,
      ra REAL,
      dec REAL,
      target_name TEXT,
      start_date REAL,
      int_time REAL,
      instrument TEXT,
      filter TEXT,
      cal_lev INTEGER,
      obs_type TEXT,
      proposal_id TEXT,
      pi_name TEXT,
      min_wavelength REAL,
      max_wavelength REAL,
      data_release TEXT,
      field_of_view REAL,
      shape TEXT,
      pixel_scale REAL,
      resolving_power REAL,
      end_date REAL,
      data_type TEXT,
      moving_target INTEGER,
      provenance_name TEXT,
      provenance_keywords TEXT,
      intent TEXT,
      target_type TEXT,
      target_standard INTEGER,
      target_keywords TEXT,
      meta_release TEXT,
      sequence_number INTEGER,
      algorithm_name TEXT,
      proposal_title TEXT,
      proposal_keywords TEXT,
      iq REAL,
      instrument_keywords TEXT,
      tau REAL,
      molecule TEXT,
      transition TEXT,
      band TEXT,
      prov_reference TEXT,
      prov_version TEXT,
      prov_project TEXT,
      prov_producer TEXT,
      prov_run_id TEXT,
      prov_last_executed TEXT,
      prov_inputs TEXT,
      rest_frame_energy REAL,
      quality TEXT,
      plane_id TEXT,
      downloadable TEXT,
      publisher_id TEXT PRIMARY KEY
    );
    CREATE INDEX IF NOT EXISTS idx_lo_cluster_label ON labeled_observations(cluster_label);
    CREATE INDEX IF NOT EXISTS idx_lo_cluster_publisher ON labeled_observations(cluster_label, publisher_id);
    CREATE INDEX IF NOT EXISTS idx_lo_obs_id ON labeled_observations(obs_id);
    CREATE INDEX IF NOT EXISTS idx_lo_instrument ON labeled_observations(instrument);
    CREATE INDEX IF NOT EXISTS idx_lo_proposal_id ON labeled_observations(proposal_id);
    CREATE INDEX IF NOT EXISTS idx_lo_filter ON labeled_observations(filter);

    CREATE TABLE IF NOT EXISTS column_value_collection_meta (
      column_name TEXT PRIMARY KEY,
      distinct_count INTEGER NOT NULL,
      max_distinct INTEGER NOT NULL,
      built_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS column_value_collections (
      column_name TEXT NOT NULL,
      value TEXT NOT NULL,
      value_count INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (column_name, value)
    );
    CREATE INDEX IF NOT EXISTS idx_cvc_column
      ON column_value_collections(column_name, sort_order);

    CREATE TABLE IF NOT EXISTS cluster_menu (
      cluster_label TEXT PRIMARY KEY,
      sample_publisher_id TEXT,
      sample_image_path TEXT NOT NULL DEFAULT '',
      member_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS cluster_publisher_ids (
      cluster_label TEXT NOT NULL,
      publisher_id TEXT NOT NULL,
      PRIMARY KEY (cluster_label, publisher_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cpi_publisher ON cluster_publisher_ids(publisher_id);

    CREATE TABLE IF NOT EXISTS publisher_cluster (
      publisher_id TEXT PRIMARY KEY,
      cluster_label TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cluster_label ON publisher_cluster(cluster_label);

    CREATE TABLE IF NOT EXISTS hst_observation_rows (
      publisher_id TEXT PRIMARY KEY,
      obs_id TEXT NOT NULL,
      observation_uri TEXT,
      target_name TEXT,
      instrument_name TEXT,
      proposal_id TEXT,
      collection TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_hst_rows_obs_id ON hst_observation_rows(obs_id);

    CREATE TABLE IF NOT EXISTS sync_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS publisher_image_links (
      publisher_id TEXT NOT NULL,
      access_url TEXT NOT NULL,
      semantics TEXT,
      content_type TEXT,
      description TEXT,
      content_length INTEGER,
      PRIMARY KEY (publisher_id, access_url)
    );
    CREATE INDEX IF NOT EXISTS idx_img_links_publisher ON publisher_image_links(publisher_id);
  `);

  const labeledCount = db.prepare("SELECT COUNT(*) as c FROM labeled_observations").get() as {
    c: number;
  };
  if (labeledCount.c > 0) {
    // Merged DB already populated; ensure publisher_cluster shim is present.
    const pcCount = db.prepare("SELECT COUNT(*) as c FROM publisher_cluster").get() as { c: number };
    if (pcCount.c === 0) {
      db.prepare(
        `INSERT OR IGNORE INTO publisher_cluster (publisher_id, cluster_label)
         SELECT publisher_id, cluster_label FROM labeled_observations`
      ).run();
    }
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `No labeled_observations in ${dbPath}. Run offline merge:db:v2 / enrich:samples:v2 and mount data_source_v2 before starting.`
    );
  }

  const rowCount = db.prepare("SELECT COUNT(*) as c FROM publisher_cluster").get() as { c: number };
  if (rowCount.c > 0) {
    return;
  }

  if (!fs.existsSync(csvPath)) {
    return;
  }

  const rawCsv = fs.readFileSync(csvPath, "utf8");
  const rows = parse(rawCsv, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true
  }) as SourceCsvRow[];

  const insert = db.prepare(
    `INSERT OR REPLACE INTO publisher_cluster (publisher_id, cluster_label) VALUES (?, ?)`
  );

  const tx = db.transaction((data: SourceCsvRow[]) => {
    for (const row of data) {
      if (!row.publisher_id || !row.cluster_label) continue;
      insert.run(row.publisher_id, row.cluster_label);
    }
  });

  tx(rows);
}

function useLabeledObservations(): boolean {
  const row = db.prepare("SELECT COUNT(*) AS c FROM labeled_observations").get() as { c: number };
  return row.c > 0;
}

export function upsertHstObservations(items: HstObservationRecord[]): number {
  if (useLabeledObservations()) {
    const lookup = db.prepare(
      "SELECT cluster_label FROM publisher_cluster WHERE publisher_id = ?"
    );
    const insert = db.prepare(`
      INSERT INTO labeled_observations (
        publisher_id, obs_id, preview, target_name, instrument, proposal_id, collection, cluster_label
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(publisher_id) DO UPDATE SET
        obs_id=excluded.obs_id,
        preview=excluded.preview,
        target_name=excluded.target_name,
        instrument=excluded.instrument,
        proposal_id=excluded.proposal_id,
        collection=excluded.collection,
        cluster_label=COALESCE(excluded.cluster_label, labeled_observations.cluster_label)
    `);
    const insertCpi = db.prepare(
      `INSERT OR IGNORE INTO cluster_publisher_ids (cluster_label, publisher_id) VALUES (?, ?)`
    );

    const tx = db.transaction((rows: HstObservationRecord[]) => {
      for (const row of rows) {
        const found = lookup.get(row.publisherId) as { cluster_label?: string } | undefined;
        const label = found?.cluster_label ?? row.clusterLabel ?? "";
        if (!label) continue;
        insert.run(
          row.publisherId,
          row.obsId,
          row.observationUri,
          row.targetName,
          row.instrumentName,
          row.proposalId,
          row.collection,
          label
        );
        insertCpi.run(label, row.publisherId);
      }
    });
    tx(items);
    return items.length;
  }

  const insert = db.prepare(`
    INSERT OR REPLACE INTO hst_observation_rows (
      publisher_id, obs_id, observation_uri, target_name, instrument_name, proposal_id, collection
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction((rows: HstObservationRecord[]) => {
    for (const row of rows) {
      insert.run(
        row.publisherId,
        row.obsId,
        row.observationUri,
        row.targetName,
        row.instrumentName,
        row.proposalId,
        row.collection
      );
    }
  });

  tx(items);
  return items.length;
}

export function resetHstObservations(): void {
  if (useLabeledObservations()) {
    // Keep FAISS-labeled catalog; ARGUS full sync should not wipe merge results.
    return;
  }
  db.prepare("DELETE FROM hst_observation_rows").run();
}

export function resetPublisherImageLinks(): void {
  db.prepare("DELETE FROM publisher_image_links").run();
}

export function replacePublisherImageLinks(publisherId: string, imageLinks: HstImageLink[]): void {
  const del = db.prepare("DELETE FROM publisher_image_links WHERE publisher_id = ?");
  const ins = db.prepare(`
    INSERT OR REPLACE INTO publisher_image_links
      (publisher_id, access_url, semantics, content_type, description, content_length)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction((rows: HstImageLink[]) => {
    del.run(publisherId);
    if (rows.length === 0) {
      // Persist empty resolve so we do not re-hit DataLink on every page load.
      ins.run(publisherId, EMPTY_IMAGE_CACHE_URL, EMPTY_IMAGE_CACHE_SEMANTICS, null, null, null);
      return;
    }
    for (const row of rows) {
      if (!row.url || row.url === EMPTY_IMAGE_CACHE_URL) continue;
      ins.run(
        publisherId,
        row.url,
        row.semantics,
        row.contentType,
        row.description,
        row.contentLength
      );
    }
  });

  tx(imageLinks);
}

/** True if this publisher was already resolved (including empty sentinel). */
export function hasCachedImageLinks(publisherId: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS ok FROM publisher_image_links WHERE publisher_id = ? LIMIT 1`)
    .get(publisherId) as { ok?: number } | undefined;
  return Boolean(row?.ok);
}

export function getLabeledObservationByPublisherId(
  publisherId: string
): Record<string, unknown> | null {
  const row = db
    .prepare("SELECT * FROM labeled_observations WHERE publisher_id = ?")
    .get(publisherId) as Record<string, unknown> | undefined;
  return row ?? null;
}

export function getLabeledObservationsByPublisherIds(
  publisherIds: string[]
): Array<Record<string, unknown>> {
  if (publisherIds.length === 0) return [];
  const placeholders = publisherIds.map(() => "?").join(",");
  return db
    .prepare(
      `SELECT * FROM labeled_observations
       WHERE publisher_id IN (${placeholders})
       ORDER BY publisher_id ASC`
    )
    .all(...publisherIds) as Array<Record<string, unknown>>;
}

export function getImageLinksByPublisherIds(publisherIds: string[]): Record<string, HstImageLink[]> {
  if (publisherIds.length === 0) return {};

  const placeholders = publisherIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `
      SELECT publisher_id, access_url, semantics, content_type, description, content_length
      FROM publisher_image_links
      WHERE publisher_id IN (${placeholders})
      ORDER BY publisher_id ASC, access_url ASC
    `
    )
    .all(...publisherIds) as Array<{
    publisher_id: string;
    access_url: string;
    semantics: string | null;
    content_type: string | null;
    description: string | null;
    content_length: number | null;
  }>;

  const result: Record<string, HstImageLink[]> = {};
  for (const row of rows) {
    if (row.access_url === EMPTY_IMAGE_CACHE_URL) {
      // Ensure key exists so callers know the publisher was resolved empty.
      if (!(row.publisher_id in result)) result[row.publisher_id] = [];
      continue;
    }
    const current = result[row.publisher_id] ?? [];
    current.push({
      url: row.access_url,
      semantics: row.semantics,
      contentType: row.content_type,
      description: row.description,
      contentLength: row.content_length
    });
    result[row.publisher_id] = current;
  }

  return result;
}

export function getPublisherIds(): string[] {
  const rows = db
    .prepare("SELECT publisher_id FROM publisher_cluster ORDER BY publisher_id ASC")
    .all() as Array<{ publisher_id: string }>;
  return rows.map((r) => r.publisher_id);
}

export function getObservedPublisherIds(): string[] {
  if (useLabeledObservations()) {
    const rows = db
      .prepare("SELECT publisher_id FROM labeled_observations ORDER BY publisher_id ASC")
      .all() as Array<{ publisher_id: string }>;
    return rows.map((r) => r.publisher_id);
  }
  const rows = db
    .prepare("SELECT publisher_id FROM hst_observation_rows ORDER BY publisher_id ASC")
    .all() as Array<{ publisher_id: string }>;
  return rows.map((r) => r.publisher_id);
}

export function getPublisherIdsByCluster(clusterLabel: string): string[] {
  const rows = db
    .prepare(
      `SELECT publisher_id FROM cluster_publisher_ids
       WHERE cluster_label = ? ORDER BY publisher_id ASC`
    )
    .all(clusterLabel) as Array<{ publisher_id: string }>;
  return rows.map((r) => r.publisher_id);
}

function resolveSampleImagePath(pathOrUrl: string, clusterLabel?: string): string {
  const base = process.env.SAMPLE_IMAGE_BASE_URL || "/cluster-samples";
  const baseNorm = base.replace(/\/$/, "");

  // Prefer generated gallery thumbs when present on disk.
  if (clusterLabel) {
    const thumbFile = path.join(clusterSamplesDir, "thumbs", `${clusterLabel}.jpg`);
    if (fs.existsSync(thumbFile)) {
      return `${baseNorm}/thumbs/${clusterLabel}.jpg`;
    }
  }

  if (!pathOrUrl) {
    if (clusterLabel) return `${baseNorm}/${clusterLabel}.jpg`;
    return "";
  }
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${baseNorm}/${pathOrUrl.replace(/^\//, "")}`;
}

export function getClusterMenu(): ClusterMenuRow[] {
  const rows = db
    .prepare(
      `SELECT cluster_label, sample_publisher_id, sample_image_path, member_count
       FROM cluster_menu ORDER BY cluster_label ASC`
    )
    .all() as Array<{
    cluster_label: string;
    sample_publisher_id: string | null;
    sample_image_path: string;
    member_count: number;
  }>;

  return rows.map((r) => ({
    clusterLabel: r.cluster_label,
    samplePublisherId: r.sample_publisher_id,
    sampleImagePath: resolveSampleImagePath(r.sample_image_path ?? "", r.cluster_label),
    memberCount: r.member_count
  }));
}

export function getClusterFacets(
  mode?: "include" | "exclude",
  clusterLabels: string[] = [],
  filters?: ObservationFilters
): ClusterMenuRow[] {
  if (mode && clusterLabels.length === 0) return [];

  if (useLabeledObservations()) {
    const clauses: string[] = [];
    const args: Array<string | number> = [];

    if (mode && clusterLabels.length > 0) {
      const placeholders = clusterLabels.map(() => "?").join(",");
      const cmp = mode === "include" ? "IN" : "NOT IN";
      clauses.push(`lo.cluster_label ${cmp} (${placeholders})`);
      args.push(...clusterLabels);
    }

    const f = normalizeFilters(filters);
    appendLabeledFilters(clauses, args, f, "lo.");

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT
           lo.cluster_label AS cluster_label,
           COUNT(*) AS member_count,
           cm.sample_publisher_id AS sample_publisher_id,
           cm.sample_image_path AS sample_image_path
         FROM labeled_observations lo
         LEFT JOIN cluster_menu cm ON cm.cluster_label = lo.cluster_label
         ${where}
         GROUP BY lo.cluster_label
         ORDER BY lo.cluster_label ASC`
      )
      .all(...args) as Array<{
      cluster_label: string;
      member_count: number;
      sample_publisher_id: string | null;
      sample_image_path: string | null;
    }>;

    return rows.map((r) => ({
      clusterLabel: r.cluster_label,
      samplePublisherId: r.sample_publisher_id,
      sampleImagePath: resolveSampleImagePath(r.sample_image_path ?? "", r.cluster_label),
      memberCount: r.member_count
    }));
  }

  const clauses: string[] = [];
  const args: Array<string | number> = [];
  if (mode && clusterLabels.length > 0) {
    const placeholders = clusterLabels.map(() => "?").join(",");
    const cmp = mode === "include" ? "IN" : "NOT IN";
    clauses.push(`pc.cluster_label ${cmp} (${placeholders})`);
    args.push(...clusterLabels);
  }
  appendLegacyFilters(clauses, args, filters);
  clauses.push("pc.cluster_label IS NOT NULL");
  const where = `WHERE ${clauses.join(" AND ")}`;
  const rows = db
    .prepare(
      `SELECT
         pc.cluster_label AS cluster_label,
         COUNT(*) AS member_count,
         NULL AS sample_publisher_id,
         NULL AS sample_image_path
       FROM hst_observation_rows r
       LEFT JOIN publisher_cluster pc ON pc.publisher_id = r.publisher_id
       ${where}
       GROUP BY pc.cluster_label
       ORDER BY pc.cluster_label ASC`
    )
    .all(...args) as Array<{
    cluster_label: string;
    member_count: number;
    sample_publisher_id: string | null;
    sample_image_path: string | null;
  }>;

  return rows.map((r) => ({
    clusterLabel: r.cluster_label,
    samplePublisherId: r.sample_publisher_id,
    sampleImagePath: resolveSampleImagePath(r.sample_image_path ?? "", r.cluster_label),
    memberCount: r.member_count
  }));
}

export function getDbHealthStats(): {
  labeledCount: number;
  clusterCount: number;
  samplesReady: boolean;
} {
  const labeled = db.prepare("SELECT COUNT(*) AS c FROM labeled_observations").get() as {
    c: number;
  };
  const clusters = db.prepare("SELECT COUNT(*) AS c FROM cluster_menu").get() as { c: number };
  const withPath = db
    .prepare(
      `SELECT COUNT(*) AS c FROM cluster_menu
       WHERE sample_image_path IS NOT NULL AND TRIM(sample_image_path) != ''`
    )
    .get() as { c: number };

  let samplesOnDisk = 0;
  if (fs.existsSync(clusterSamplesDir)) {
    samplesOnDisk = fs
      .readdirSync(clusterSamplesDir)
      .filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).length;
  }

  const samplesReady =
    clusters.c > 0 && withPath.c === clusters.c && samplesOnDisk >= clusters.c;

  return {
    labeledCount: labeled.c,
    clusterCount: clusters.c,
    samplesReady
  };
}

/** True when the process may take public traffic. */
export function isDbReady(stats: {
  labeledCount: number;
  clusterCount: number;
  samplesReady: boolean;
}): boolean {
  return stats.labeledCount > 0 && stats.clusterCount > 0 && stats.samplesReady;
}

export function setHstSyncComplete(isComplete: boolean): void {
  db.prepare("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('hst_sync_complete', ?)").run(
    isComplete ? "1" : "0"
  );
}

export function isHstSyncComplete(): boolean {
  const row = db
    .prepare("SELECT value FROM sync_state WHERE key='hst_sync_complete'")
    .get() as { value?: string } | undefined;

  if (row?.value === "1") return true;

  if (useLabeledObservations()) {
    const counts = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM labeled_observations) AS hst_count,
          (SELECT COUNT(*) FROM publisher_cluster) AS map_count`
      )
      .get() as { hst_count: number; map_count: number };
    return counts.map_count > 0 && counts.hst_count > 0;
  }

  const counts = db
    .prepare(
      "SELECT (SELECT COUNT(*) FROM hst_observation_rows) AS hst_count, (SELECT COUNT(*) FROM publisher_cluster) AS map_count"
    )
    .get() as { hst_count: number; map_count: number };

  return counts.map_count > 0 && counts.hst_count >= counts.map_count;
}

function mapObservationRows(
  rows: Array<Record<string, string | number | null>>
): HstObservationRecord[] {
  return rows.map((r) => ({
    obsId: String(r.obs_id ?? ""),
    publisherId: String(r.publisher_id),
    observationUri: (r.observation_uri as string | null) ?? null,
    targetName: (r.target_name as string | null) ?? null,
    instrumentName: (r.instrument_name as string | null) ?? null,
    proposalId: (r.proposal_id as string | null) ?? null,
    collection: String(r.collection ?? "HST"),
    clusterLabel: (r.cluster_label as string | null) ?? null,
    filterName: (r.filter_name as string | null) ?? null,
    productId: (r.product_id as string | null) ?? null,
    ra: r.ra == null || r.ra === "" ? null : Number(r.ra),
    dec: r.dec == null || r.dec === "" ? null : Number(r.dec),
    imageUrls: [],
    imageLinks: [],
    thumbnailUrl: null,
    previewUrl: null
  }));
}

const PARAM_FACET_COLUMN_ALLOWLIST = new Set([
  ...FUNNEL_DB_COLUMNS,
  "algorithm_name",
  "provenance_name"
]);

/**
 * Live DISTINCT/count facets for filter funnel columns.
 * When faceting column C, applies non-funnel filters + funnel selections
 * strictly above C in funnel priority (instrument → filter → cal_lev → …).
 */
export function getParamFacets(
  filters?: ObservationFilters,
  columns: string[] = [...FUNNEL_DB_COLUMNS]
): ParamFacetsResponse {
  const requested = columns
    .map((c) => c.trim())
    .filter((c) => c && PARAM_FACET_COLUMN_ALLOWLIST.has(c));
  const cols = requested.length > 0 ? requested : [...FUNNEL_DB_COLUMNS];
  const facets: Record<string, ParamFacetValue[]> = {};

  if (!useLabeledObservations()) {
    for (const column of cols) facets[column] = [];
    return { facets };
  }

  for (const column of cols) {
    const scoped = filtersForFunnelFacet(filters, column);
    const clauses: string[] = [`${column} IS NOT NULL`, `TRIM(${column}) != ''`];
    const args: Array<string | number> = [];
    appendLabeledFilters(clauses, args, scoped);
    const where = `WHERE ${clauses.join(" AND ")}`;
    const rows = db
      .prepare(
        `SELECT ${column} AS value, COUNT(*) AS count
         FROM labeled_observations
         ${where}
         GROUP BY ${column}
         ORDER BY count DESC, value ASC`
      )
      .all(...args) as Array<{ value: string; count: number }>;
    facets[column] = rows.map((r) => ({
      value: String(r.value),
      count: Number(r.count) || 0
    }));
  }

  return { facets };
}

export function getFilterCollections(columnFilter?: string[]): FilterCollectionsResponse {
  const builtRow = db
    .prepare("SELECT value FROM sync_state WHERE key='column_value_collections_built_at'")
    .get() as { value?: string } | undefined;
  const maxRow = db
    .prepare("SELECT value FROM sync_state WHERE key='column_value_collections_max_distinct'")
    .get() as { value?: string } | undefined;

  const metaExists = db
    .prepare(
      `SELECT 1 AS ok FROM sqlite_master
       WHERE type='table' AND name='column_value_collections'`
    )
    .get() as { ok?: number } | undefined;

  const collections: FilterCollectionsResponse["collections"] = {};
  if (!metaExists) {
    return {
      maxDistinct: Number(maxRow?.value ?? 10) || 10,
      builtAt: builtRow?.value ?? null,
      collections
    };
  }

  let metaSql = `SELECT column_name FROM column_value_collection_meta ORDER BY column_name ASC`;
  const metaArgs: string[] = [];
  if (columnFilter && columnFilter.length > 0) {
    const placeholders = columnFilter.map(() => "?").join(",");
    metaSql = `SELECT column_name FROM column_value_collection_meta
               WHERE column_name IN (${placeholders})
               ORDER BY column_name ASC`;
    metaArgs.push(...columnFilter);
  }

  const columns = (
    db.prepare(metaSql).all(...metaArgs) as Array<{ column_name: string }>
  ).map((r) => r.column_name);

  const valueStmt = db.prepare(
    `SELECT value, value_count AS count
     FROM column_value_collections
     WHERE column_name = ?
     ORDER BY sort_order ASC`
  );

  for (const column of columns) {
    collections[column] = (
      valueStmt.all(column) as Array<{ value: string; count: number }>
    ).map((r) => ({ value: r.value, count: r.count }));
  }

  return {
    maxDistinct: Number(maxRow?.value ?? 10) || 10,
    builtAt: builtRow?.value ?? null,
    collections
  };
}

const LEGACY_SELECT = `
  r.publisher_id, r.obs_id, r.observation_uri, r.target_name, r.instrument_name,
  r.proposal_id, r.collection, pc.cluster_label,
  NULL AS filter_name, NULL AS product_id, NULL AS ra, NULL AS dec
`;

export function getHstObservationPage(
  limit: number,
  cursor: string | null,
  filters?: ObservationFilters
): HstObservationRecord[] {
  if (useLabeledObservations()) {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    if (cursor) {
      clauses.push("publisher_id > ?");
      args.push(cursor);
    }
    appendLabeledFilters(clauses, args, filters);
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    args.push(limit);
    const rows = db
      .prepare(
        `SELECT ${LO_SELECT} FROM labeled_observations ${where}
         ORDER BY publisher_id ASC LIMIT ?`
      )
      .all(...args) as Array<Record<string, string | number | null>>;
    return mapObservationRows(rows);
  }

  const clauses: string[] = [];
  const args: Array<string | number> = [];
  if (cursor) {
    clauses.push("r.publisher_id > ?");
    args.push(cursor);
  }
  appendLegacyFilters(clauses, args, filters);
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  args.push(limit);
  const rows = db
    .prepare(
      `SELECT ${LEGACY_SELECT}
       FROM hst_observation_rows r
       LEFT JOIN publisher_cluster pc ON pc.publisher_id = r.publisher_id
       ${where}
       ORDER BY r.publisher_id ASC
       LIMIT ?`
    )
    .all(...args) as Array<Record<string, string | number | null>>;
  return mapObservationRows(rows);
}

export function getHstObservationPageByOffset(
  limit: number,
  offset: number,
  filters?: ObservationFilters
): HstObservationRecord[] {
  if (useLabeledObservations()) {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    appendLabeledFilters(clauses, args, filters);
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    args.push(limit, offset);
    const rows = db
      .prepare(
        `SELECT ${LO_SELECT} FROM labeled_observations ${where}
         ORDER BY publisher_id ASC LIMIT ? OFFSET ?`
      )
      .all(...args) as Array<Record<string, string | number | null>>;
    return mapObservationRows(rows);
  }

  const clauses: string[] = [];
  const args: Array<string | number> = [];
  appendLegacyFilters(clauses, args, filters);
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  args.push(limit, offset);
  const rows = db
    .prepare(
      `SELECT ${LEGACY_SELECT}
       FROM hst_observation_rows r
       LEFT JOIN publisher_cluster pc ON pc.publisher_id = r.publisher_id
       ${where}
       ORDER BY r.publisher_id ASC
       LIMIT ? OFFSET ?`
    )
    .all(...args) as Array<Record<string, string | number | null>>;
  return mapObservationRows(rows);
}

export function countHstObservationRows(filters?: ObservationFilters): number {
  if (useLabeledObservations()) {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    appendLabeledFilters(clauses, args, filters);
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const row = db
      .prepare(`SELECT COUNT(*) AS c FROM labeled_observations ${where}`)
      .get(...args) as { c: number };
    return row.c;
  }

  const clauses: string[] = [];
  const args: Array<string | number> = [];
  appendLegacyFilters(clauses, args, filters);
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const row = db
    .prepare(`SELECT COUNT(*) AS c FROM hst_observation_rows r ${where}`)
    .get(...args) as { c: number };
  return row.c;
}

export function getHstObservationPageByCluster(
  limit: number,
  cursor: string | null,
  mode: "include" | "exclude",
  clusterLabels: string[],
  filters?: ObservationFilters
): HstObservationRecord[] {
  if (clusterLabels.length === 0) return [];

  const placeholders = clusterLabels.map(() => "?").join(",");
  const cmp = mode === "include" ? "IN" : "NOT IN";

  if (useLabeledObservations()) {
    const clauses: string[] = [`cluster_label ${cmp} (${placeholders})`];
    const args: Array<string | number> = [...clusterLabels];
    if (cursor) {
      clauses.unshift("publisher_id > ?");
      args.unshift(cursor);
    }
    appendLabeledFilters(clauses, args, filters);
    args.push(limit);
    return mapObservationRows(
      db
        .prepare(
          `SELECT ${LO_SELECT} FROM labeled_observations
           WHERE ${clauses.join(" AND ")}
           ORDER BY publisher_id ASC LIMIT ?`
        )
        .all(...args) as Array<Record<string, string | number | null>>
    );
  }

  const clauses: string[] = [`pc.cluster_label ${cmp} (${placeholders})`];
  const args: Array<string | number> = [...clusterLabels];
  if (cursor) {
    clauses.unshift("r.publisher_id > ?");
    args.unshift(cursor);
  }
  appendLegacyFilters(clauses, args, filters);
  args.push(limit);
  const rows = db
    .prepare(
      `SELECT ${LEGACY_SELECT}
       FROM hst_observation_rows r
       LEFT JOIN publisher_cluster pc ON pc.publisher_id = r.publisher_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY r.publisher_id ASC
       LIMIT ?`
    )
    .all(...args) as Array<Record<string, string | number | null>>;
  return mapObservationRows(rows);
}

export function getHstObservationPageByClusterOffset(
  limit: number,
  offset: number,
  mode: "include" | "exclude",
  clusterLabels: string[],
  filters?: ObservationFilters
): HstObservationRecord[] {
  if (clusterLabels.length === 0) return [];

  const placeholders = clusterLabels.map(() => "?").join(",");
  const cmp = mode === "include" ? "IN" : "NOT IN";

  if (useLabeledObservations()) {
    const clauses: string[] = [`cluster_label ${cmp} (${placeholders})`];
    const args: Array<string | number> = [...clusterLabels];
    appendLabeledFilters(clauses, args, filters);
    args.push(limit, offset);
    return mapObservationRows(
      db
        .prepare(
          `SELECT ${LO_SELECT} FROM labeled_observations
           WHERE ${clauses.join(" AND ")}
           ORDER BY publisher_id ASC LIMIT ? OFFSET ?`
        )
        .all(...args) as Array<Record<string, string | number | null>>
    );
  }

  const clauses: string[] = [`pc.cluster_label ${cmp} (${placeholders})`];
  const args: Array<string | number> = [...clusterLabels];
  appendLegacyFilters(clauses, args, filters);
  args.push(limit, offset);
  const rows = db
    .prepare(
      `SELECT ${LEGACY_SELECT}
       FROM hst_observation_rows r
       LEFT JOIN publisher_cluster pc ON pc.publisher_id = r.publisher_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY r.publisher_id ASC
       LIMIT ? OFFSET ?`
    )
    .all(...args) as Array<Record<string, string | number | null>>;
  return mapObservationRows(rows);
}

export function countHstObservationRowsByCluster(
  mode: "include" | "exclude",
  clusterLabels: string[],
  filters?: ObservationFilters
): number {
  if (clusterLabels.length === 0) return 0;
  const placeholders = clusterLabels.map(() => "?").join(",");
  const cmp = mode === "include" ? "IN" : "NOT IN";

  if (useLabeledObservations()) {
    const clauses: string[] = [`cluster_label ${cmp} (${placeholders})`];
    const args: Array<string | number> = [...clusterLabels];
    appendLabeledFilters(clauses, args, filters);
    const row = db
      .prepare(
        `SELECT COUNT(*) AS c FROM labeled_observations
         WHERE ${clauses.join(" AND ")}`
      )
      .get(...args) as { c: number };
    return row.c;
  }

  const clauses: string[] = [`pc.cluster_label ${cmp} (${placeholders})`];
  const args: Array<string | number> = [...clusterLabels];
  appendLegacyFilters(clauses, args, filters);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM hst_observation_rows r
       LEFT JOIN publisher_cluster pc ON pc.publisher_id = r.publisher_id
       WHERE ${clauses.join(" AND ")}`
    )
    .get(...args) as { c: number };

  return row.c;
}
