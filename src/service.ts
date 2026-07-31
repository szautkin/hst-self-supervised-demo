import { parse } from "csv-parse/sync";
import {
  db,
  getHstObservationPage,
  getHstObservationPageByCluster,
  getHstObservationPageByClusterOffset,
  getHstObservationPageByOffset,
  getImageLinksByPublisherIds,
  getLabeledObservationByPublisherId,
  getLabeledObservationsByPublisherIds,
  getObservedPublisherIds,
  getPublisherIds,
  hasCachedImageLinks,
  isHstSyncComplete,
  countHstObservationRows,
  countHstObservationRowsByCluster,
  replacePublisherImageLinks,
  resetHstObservations,
  resetPublisherImageLinks,
  setHstSyncComplete,
  upsertHstObservations
} from "./db.js";
import type {
  ClusterRecord,
  HstImageLink,
  HstObservationRecord,
  HstPageResponseBody,
  MapResponseBody,
  ObservationFilters,
  SyncHstResponseBody
} from "./types.js";

const ARGUS_SYNC_URL = "https://ws.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/argus/sync";

export function mapPublisherIds(publisherIds: string[]): MapResponseBody {
  if (publisherIds.length === 0) {
    return { countRequested: 0, countMapped: 0, items: [], notFound: [] };
  }

  const placeholders = publisherIds.map(() => "?").join(",");
  const query = `
    SELECT publisher_id, cluster_label
    FROM publisher_cluster
    WHERE publisher_id IN (${placeholders})
  `;

  const rows = db.prepare(query).all(...publisherIds) as Array<{
    publisher_id: string;
    cluster_label: string;
  }>;

  const items: ClusterRecord[] = rows.map((r) => ({
    publisherId: r.publisher_id,
    clusterLabel: r.cluster_label
  }));

  const found = new Set(items.map((i) => i.publisherId));
  const notFound = publisherIds.filter((id) => !found.has(id));

  return {
    countRequested: publisherIds.length,
    countMapped: items.length,
    items,
    notFound
  };
}

interface ArgusCsvRow {
  obsID: string;
  publisherID: string;
  observationURI: string;
  target_name: string;
  instrument_name: string;
  proposal_id: string;
  collection: string;
}

function esc(value: string): string {
  return value.replaceAll("'", "''");
}

function toObservationRecords(rows: ArgusCsvRow[]): HstObservationRecord[] {
  return rows
    .filter((r) => r.obsID && r.publisherID)
    .map((r) => ({
      obsId: r.obsID,
      publisherId: r.publisherID,
      observationUri: r.observationURI || null,
      targetName: r.target_name || null,
      instrumentName: r.instrument_name || null,
      proposalId: r.proposal_id || null,
      collection: r.collection || "HST",
      clusterLabel: null,
      filterName: null,
      productId: null,
      ra: null,
      dec: null,
      imageUrls: [],
      imageLinks: [],
      thumbnailUrl: null,
      previewUrl: null
    }));
}

async function runArgusQuery(adql: string): Promise<ArgusCsvRow[]> {
  const params = new URLSearchParams({
    REQUEST: "doQuery",
    LANG: "ADQL",
    FORMAT: "csv",
    QUERY: adql
  });

  const res = await fetch(`${ARGUS_SYNC_URL}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`ARGUS query failed: HTTP ${res.status}`);
  }

  const csv = await res.text();
  return parse(csv, { columns: true, skip_empty_lines: true }) as ArgusCsvRow[];
}

const DATALINK_URL = "https://ws.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/caom2ops/datalink";
const PACKAGE_URL_BASE = "https://ws.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/caom2ops/pkg";
const DATALINK_TIMEOUT_MS = 15_000;

function decodeXmlText(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .trim();
}

function extractTdValues(trXml: string): string[] {
  // Normalize self-closing cells (e.g., <TD/>) to preserve column offsets.
  const normalized = trXml.replaceAll(/<TD\s*\/>/g, "<TD></TD>");
  const values = Array.from(normalized.matchAll(/<TD[^>]*>([\s\S]*?)<\/TD>/g));
  return values.map((m) => decodeXmlText(m[1] ?? ""));
}

function isImageRow(accessUrl: string, contentType: string | null): boolean {
  if (contentType?.toLowerCase().startsWith("image/")) return true;
  return /\.(png|jpg|jpeg|webp|gif)(\?|$)/i.test(accessUrl);
}

function isImageLink(link: HstImageLink): boolean {
  return isImageRow(link.url, link.contentType);
}

function isFitsLink(link: HstImageLink): boolean {
  const sem = (link.semantics ?? "").toLowerCase();
  const ct = (link.contentType ?? "").toLowerCase();
  if (sem === "#this") return true;
  if (ct.includes("fits")) return true;
  return /\.fits(\.gz)?(\?|$)/i.test(link.url);
}

function isPackageLink(link: HstImageLink): boolean {
  const sem = (link.semantics ?? "").toLowerCase();
  if (sem.includes("package") || sem === "#pkg" || sem.includes("pkg")) return true;
  return /\/pkg\?/i.test(link.url);
}

export function packageUrlForPublisher(publisherId: string): string {
  return `${PACKAGE_URL_BASE}?ID=${encodeURIComponent(publisherId)}`;
}

export type ClassifiedDatalinkLinks = {
  thumbnailUrl: string | null;
  previewUrl: string | null;
  fitsUrl: string | null;
  packageUrl: string;
  imageLinks: HstImageLink[];
  imageUrls: string[];
};

export function classifyDatalinkLinks(
  publisherId: string,
  links: HstImageLink[]
): ClassifiedDatalinkLinks {
  const images = links.filter(isImageLink);
  const thumbnailUrl = images.find((link) => link.semantics === "#thumbnail")?.url ?? null;
  const previewUrl =
    images.find((link) => link.semantics === "#preview")?.url ?? images[0]?.url ?? null;
  const fitsUrl = links.find(isFitsLink)?.url ?? null;
  const packageUrl = links.find(isPackageLink)?.url ?? packageUrlForPublisher(publisherId);

  return {
    thumbnailUrl,
    previewUrl,
    fitsUrl,
    packageUrl,
    imageLinks: links,
    imageUrls: images.map((link) => link.url)
  };
}

/** Parse full DataLink VOTable (images + FITS/#this/package), no image-only filter. */
async function fetchDatalinkAllLinks(publisherId: string): Promise<HstImageLink[]> {
  const params = new URLSearchParams({ ID: publisherId });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DATALINK_TIMEOUT_MS);

  let res: globalThis.Response;
  try {
    res = await fetch(`${DATALINK_URL}?${params.toString()}`, { signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`DataLink timeout for ${publisherId}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new Error(`DataLink HTTP ${res.status}`);
  }

  const xml = await res.text();
  const rowMatches = Array.from(xml.matchAll(/<TR>([\s\S]*?)<\/TR>/g));
  const links: HstImageLink[] = [];

  for (const row of rowMatches) {
    const cells = extractTdValues(row[1] ?? "");
    const accessUrl = cells[1] || null;
    if (!accessUrl) continue;

    const semantics = cells[4] || null;
    const description = cells[6] || null;
    const contentType = cells[7] || null;
    const lengthStr = cells[8] || null;

    links.push({
      url: accessUrl,
      semantics,
      description,
      contentType,
      contentLength: lengthStr ? Number(lengthStr) : null
    });
  }

  const uniq = new Map<string, HstImageLink>();
  for (const link of links) {
    if (!uniq.has(link.url)) uniq.set(link.url, link);
  }
  return Array.from(uniq.values());
}

function attachImageFields(items: HstObservationRecord[]): HstObservationRecord[] {
  const ids = Array.from(new Set(items.map((item) => item.publisherId)));
  const imageMap = getImageLinksByPublisherIds(ids);

  return items.map((item) => {
    const classified = classifyDatalinkLinks(item.publisherId, imageMap[item.publisherId] ?? []);
    return {
      ...item,
      imageLinks: classified.imageLinks,
      imageUrls: classified.imageUrls,
      thumbnailUrl: classified.thumbnailUrl,
      previewUrl: classified.previewUrl,
      fitsUrl: classified.fitsUrl,
      packageUrl: classified.packageUrl
    };
  });
}

export async function syncHstObservationsPage(limit: number, cursor: string | null): Promise<SyncHstResponseBody> {
  const whereCursor = cursor ? ` AND P.publisherID > '${esc(cursor)}'` : "";
  const adql = `
SELECT TOP ${limit}
  O.obsID,
  P.publisherID,
  O.observationURI,
  O.target_name,
  O.instrument_name,
  O.proposal_id,
  O.collection
FROM caom2.Observation O
JOIN caom2.Plane P ON O.obsID = P.obsID
WHERE O.collection='HST' AND P.publisherID IS NOT NULL${whereCursor}
ORDER BY P.publisherID
`.trim();

  const rows = await runArgusQuery(adql);
  const items: HstObservationRecord[] = toObservationRecords(rows);

  const upsertedCount = upsertHstObservations(items);
  const nextCursor = items.at(-1)?.publisherId ?? null;

  return {
    fetchedCount: items.length,
    upsertedCount,
    nextCursor,
    items
  };
}

export async function syncAllPublishedIds(chunkSize: number): Promise<{ chunks: number; fetched: number; upserted: number }> {
  const ids = getPublisherIds();
  resetHstObservations();
  setHstSyncComplete(false);

  let chunks = 0;
  let fetched = 0;
  let upserted = 0;

  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    if (chunk.length === 0) continue;

    const inList = chunk.map((id) => `'${esc(id)}'`).join(",");
    const adql = `
SELECT
  O.obsID,
  P.publisherID,
  O.observationURI,
  O.target_name,
  O.instrument_name,
  O.proposal_id,
  O.collection
FROM caom2.Observation O
JOIN caom2.Plane P ON O.obsID = P.obsID
WHERE O.collection='HST' AND P.publisherID IN (${inList})
ORDER BY P.publisherID
`.trim();

    const rows = await runArgusQuery(adql);
    const items = toObservationRecords(rows);
    fetched += items.length;
    upserted += upsertHstObservations(items);
    chunks += 1;
  }

  setHstSyncComplete(true);
  return { chunks, fetched, upserted };
}

export type ImageLinksStatus = "ready" | "empty" | "error";

export type ImageLinksResponse = {
  publisherId: string;
  status: ImageLinksStatus;
  message?: string;
  imageLinks: HstImageLink[];
  imageUrls: string[];
  thumbnailUrl: string | null;
  previewUrl: string | null;
  fitsUrl: string | null;
  packageUrl: string | null;
  fromCache: boolean;
};

function summarizeImageLinks(
  publisherId: string,
  imageLinks: HstImageLink[],
  fromCache: boolean
): ImageLinksResponse {
  const classified = classifyDatalinkLinks(publisherId, imageLinks);
  const hasPreview = Boolean(classified.thumbnailUrl || classified.previewUrl);

  const base: ImageLinksResponse = {
    publisherId,
    status: hasPreview ? "ready" : "empty",
    imageLinks: classified.imageLinks,
    imageUrls: classified.imageUrls,
    thumbnailUrl: classified.thumbnailUrl,
    previewUrl: classified.previewUrl,
    fitsUrl: classified.fitsUrl,
    packageUrl: classified.packageUrl,
    fromCache
  };
  if (!hasPreview) base.message = "No preview image";
  return base;
}

function errorImageLinksResponse(publisherId: string, message: string): ImageLinksResponse {
  return {
    publisherId,
    status: "error",
    message,
    imageLinks: [],
    imageUrls: [],
    thumbnailUrl: null,
    previewUrl: null,
    fitsUrl: null,
    packageUrl: packageUrlForPublisher(publisherId),
    fromCache: false
  };
}

const inflightImageFetches = new Map<string, Promise<ImageLinksResponse>>();

/** Process-wide DataLink concurrency (not per-request). */
const GLOBAL_DATALINK_CONCURRENCY = 6;
let datalinkActive = 0;
const datalinkWaiters: Array<() => void> = [];

async function withGlobalDatalinkSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (datalinkActive >= GLOBAL_DATALINK_CONCURRENCY) {
    await new Promise<void>((resolve) => {
      datalinkWaiters.push(resolve);
    });
  }
  datalinkActive += 1;
  try {
    return await fn();
  } finally {
    datalinkActive -= 1;
    const next = datalinkWaiters.shift();
    if (next) next();
  }
}

/** Cache-first DataLink resolve for one publisher (empty results are cached). */
export async function getOrFetchImageLinks(publisherId: string): Promise<ImageLinksResponse> {
  if (hasCachedImageLinks(publisherId)) {
    const cached = getImageLinksByPublisherIds([publisherId])[publisherId] ?? [];
    return summarizeImageLinks(publisherId, cached, true);
  }

  const existing = inflightImageFetches.get(publisherId);
  if (existing) return existing;

  const pending = (async () => {
    try {
      const links = await withGlobalDatalinkSlot(() => fetchDatalinkAllLinks(publisherId));
      replacePublisherImageLinks(publisherId, links);
      return summarizeImageLinks(publisherId, links, false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "DataLink error";
      return errorImageLinksResponse(publisherId, message);
    }
  })().finally(() => {
    inflightImageFetches.delete(publisherId);
  });

  inflightImageFetches.set(publisherId, pending);
  return pending;
}

const DEFAULT_RESOLVE_CONCURRENCY = 6;

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index] as T, index);
    }
  }

  const poolSize = Math.max(1, Math.min(concurrency, items.length || 1));
  await Promise.all(Array.from({ length: poolSize }, () => worker()));
  return results;
}

export type ResolveLinksBatchResponse = {
  items: ImageLinksResponse[];
};

/** Resolve DataLink for many publishers (cache-first, concurrency-capped). Deliver-all. */
export async function resolveImageLinksBatch(
  publisherIds: string[],
  concurrency: number = DEFAULT_RESOLVE_CONCURRENCY
): Promise<ResolveLinksBatchResponse> {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of publisherIds) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    ids.push(trimmed);
  }

  const items = await mapPool(ids, concurrency, (publisherId) => getOrFetchImageLinks(publisherId));
  return { items };
}

export type ObservationDetailResponse = {
  observation: Record<string, unknown>;
  summary: HstObservationRecord;
  links: {
    thumbnailUrl: string | null;
    previewUrl: string | null;
    fitsUrl: string | null;
    packageUrl: string | null;
    status: ImageLinksStatus;
    message?: string;
    all: HstImageLink[];
  };
  fromCache: boolean;
};

function summaryFromLabeledRow(row: Record<string, unknown>): HstObservationRecord {
  return {
    obsId: String(row.obs_id ?? ""),
    publisherId: String(row.publisher_id ?? ""),
    observationUri: (row.preview as string | null) ?? null,
    targetName: (row.target_name as string | null) ?? null,
    instrumentName: (row.instrument as string | null) ?? null,
    proposalId: (row.proposal_id as string | null) ?? null,
    collection: String(row.collection ?? "HST"),
    clusterLabel: (row.cluster_label as string | null) ?? null,
    filterName: (row.filter as string | null) ?? null,
    productId: (row.product_id as string | null) ?? null,
    ra: row.ra == null || row.ra === "" ? null : Number(row.ra),
    dec: row.dec == null || row.dec === "" ? null : Number(row.dec),
    imageUrls: [],
    imageLinks: [],
    thumbnailUrl: null,
    previewUrl: null,
    fitsUrl: null,
    packageUrl: null
  };
}

export async function getObservationDetail(publisherId: string): Promise<ObservationDetailResponse | null> {
  const observation = getLabeledObservationByPublisherId(publisherId);
  if (!observation) return null;

  const linksResp = await getOrFetchImageLinks(publisherId);
  const summary: HstObservationRecord = {
    ...summaryFromLabeledRow(observation),
    imageLinks: linksResp.imageLinks,
    imageUrls: linksResp.imageUrls,
    thumbnailUrl: linksResp.thumbnailUrl,
    previewUrl: linksResp.previewUrl,
    fitsUrl: linksResp.fitsUrl,
    packageUrl: linksResp.packageUrl
  };

  return {
    observation,
    summary,
    links: {
      thumbnailUrl: linksResp.thumbnailUrl,
      previewUrl: linksResp.previewUrl,
      fitsUrl: linksResp.fitsUrl,
      packageUrl: linksResp.packageUrl,
      status: linksResp.status,
      ...(linksResp.message ? { message: linksResp.message } : {}),
      all: linksResp.imageLinks
    },
    fromCache: linksResp.fromCache
  };
}

/** VOTable field labels matching offline merge schema (+ cluster_label). */
const VOTABLE_EXPORT_FIELDS: Array<{ name: string; label: string }> = [
  { name: "cluster_label", label: "cluster_label" },
  { name: "preview", label: "Preview" },
  { name: "collection", label: "Collection" },
  { name: "proposal_project", label: "Proposal Project" },
  { name: "obs_id", label: "Obs. ID" },
  { name: "product_id", label: "Product ID" },
  { name: "ra", label: "RA (J2000.0)" },
  { name: "dec", label: "Dec. (J2000.0)" },
  { name: "target_name", label: "Target Name" },
  { name: "start_date", label: "Start Date" },
  { name: "int_time", label: "Int. Time" },
  { name: "instrument", label: "Instrument" },
  { name: "filter", label: "Filter" },
  { name: "cal_lev", label: "Cal. Lev." },
  { name: "obs_type", label: "Obs. Type" },
  { name: "proposal_id", label: "Proposal ID" },
  { name: "pi_name", label: "P.I. Name" },
  { name: "min_wavelength", label: "Min. Wavelength" },
  { name: "max_wavelength", label: "Max. Wavelength" },
  { name: "data_release", label: "Data Release" },
  { name: "field_of_view", label: "Field of View" },
  { name: "shape", label: "Shape" },
  { name: "pixel_scale", label: "Pixel Scale" },
  { name: "resolving_power", label: "Resolving Power" },
  { name: "end_date", label: "End Date" },
  { name: "data_type", label: "Data Type" },
  { name: "moving_target", label: "Moving Target" },
  { name: "provenance_name", label: "Provenance Name" },
  { name: "provenance_keywords", label: "Provenance Keywords" },
  { name: "intent", label: "Intent" },
  { name: "target_type", label: "Target Type" },
  { name: "target_standard", label: "Target Standard" },
  { name: "target_keywords", label: "Target Keywords" },
  { name: "meta_release", label: "Meta Release" },
  { name: "sequence_number", label: "Sequence Number" },
  { name: "algorithm_name", label: "Algorithm Name" },
  { name: "proposal_title", label: "Proposal Title" },
  { name: "proposal_keywords", label: "Proposal Keywords" },
  { name: "iq", label: "IQ" },
  { name: "instrument_keywords", label: "Instrument Keywords" },
  { name: "tau", label: "Tau" },
  { name: "molecule", label: "Molecule" },
  { name: "transition", label: "Transition" },
  { name: "band", label: "Band" },
  { name: "prov_reference", label: "Prov. Reference" },
  { name: "prov_version", label: "Prov. Version" },
  { name: "prov_project", label: "Prov. Project" },
  { name: "prov_producer", label: "Prov. Producer" },
  { name: "prov_run_id", label: "Prov. Run ID" },
  { name: "prov_last_executed", label: "Prov. Last Executed" },
  { name: "prov_inputs", label: "Prov. Inputs" },
  { name: "rest_frame_energy", label: "Rest-frame Energy" },
  { name: "quality", label: "Quality" },
  { name: "plane_id", label: "planeID" },
  { name: "downloadable", label: "DOWNLOADABLE" },
  { name: "publisher_id", label: "Publisher ID" }
];

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildLabeledObservationsVotable(publisherIds: string[]): string {
  const rows = getLabeledObservationsByPublisherIds(publisherIds);
  const fieldsXml = VOTABLE_EXPORT_FIELDS.map(
    (f) => `    <FIELD name="${escapeXml(f.name)}" ID="${escapeXml(f.name)}" datatype="char" arraysize="*"><DESCRIPTION>${escapeXml(f.label)}</DESCRIPTION></FIELD>`
  ).join("\n");

  const dataRows = rows
    .map((row) => {
      const cells = VOTABLE_EXPORT_FIELDS.map((f) => {
        const raw = row[f.name];
        if (raw == null) return "      <TD/>";
        return `      <TD>${escapeXml(String(raw))}</TD>`;
      }).join("\n");
      return `    <TR>\n${cells}\n    </TR>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<VOTABLE version="1.3" xmlns="http://www.ivoa.net/xml/VOTable/v1.3">
  <RESOURCE type="results">
    <TABLE name="hst_selection" nrows="${rows.length}">
${fieldsXml}
      <DATA>
        <TABLEDATA>
${dataRows}
        </TABLEDATA>
      </DATA>
    </TABLE>
  </RESOURCE>
</VOTABLE>
`;
}

export async function enrichPublisherImageLinks(chunkSize: number): Promise<{
  chunks: number;
  attempted: number;
  updated: number;
  failed: number;
}> {
  const observedIds = getObservedPublisherIds();
  const ids = observedIds.length > 0 ? observedIds : getPublisherIds();
  resetPublisherImageLinks();

  let chunks = 0;
  let attempted = 0;
  let updated = 0;
  let failed = 0;

  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const results = await Promise.allSettled(
      chunk.map(async (publisherId) => {
        const links = await fetchDatalinkAllLinks(publisherId);
        replacePublisherImageLinks(publisherId, links);
        return links.length;
      })
    );

    for (const result of results) {
      attempted += 1;
      if (result.status === "fulfilled") {
        updated += 1;
      } else {
        failed += 1;
      }
    }

    chunks += 1;
  }

  return { chunks, attempted, updated, failed };
}

export function getLocalHstPage(
  limit: number,
  cursor: string | null,
  page: number | null = null,
  filters?: ObservationFilters
): HstPageResponseBody {
  // Non-blocking: return available rows even if sync state flag is not set.
  // This prevents hard UI failures after container/image refreshes.
  isHstSyncComplete();

  if (page && page > 0) {
    const totalItems = countHstObservationRows(filters);
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    const items = attachImageFields(getHstObservationPageByOffset(limit, offset, filters));
    const nextCursor = items.at(-1)?.publisherId ?? null;
    return {
      limit,
      cursor: null,
      nextCursor,
      page: safePage,
      totalItems,
      totalPages,
      items
    };
  }

  const items = attachImageFields(getHstObservationPage(limit, cursor, filters));
  const nextCursor = items.at(-1)?.publisherId ?? null;
  return {
    limit,
    cursor,
    nextCursor,
    page: null,
    totalItems: null,
    totalPages: null,
    items
  };
}

export function getLocalHstPageByCluster(
  limit: number,
  cursor: string | null,
  mode: "include" | "exclude",
  clusterLabels: string[],
  page: number | null = null,
  filters?: ObservationFilters
): HstPageResponseBody {
  isHstSyncComplete();

  if (page && page > 0) {
    const totalItems = countHstObservationRowsByCluster(mode, clusterLabels, filters);
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    const items = attachImageFields(
      getHstObservationPageByClusterOffset(limit, offset, mode, clusterLabels, filters)
    );
    const nextCursor = items.at(-1)?.publisherId ?? null;

    return {
      limit,
      cursor: null,
      nextCursor,
      page: safePage,
      totalItems,
      totalPages,
      items
    };
  }

  const items = attachImageFields(
    getHstObservationPageByCluster(limit, cursor, mode, clusterLabels, filters)
  );
  const nextCursor = items.at(-1)?.publisherId ?? null;
  return {
    limit,
    cursor,
    nextCursor,
    page: null,
    totalItems: null,
    totalPages: null,
    items
  };
}
