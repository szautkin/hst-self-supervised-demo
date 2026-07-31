import { apiUrl } from "@/apiBase";
import { effectiveClusterFilter } from "@/clusterSelection";
import { jsonFetch } from "@/jsonFetch";
import type {
  HstImageLink,
  ImageLinksItem,
  LinkResolveStatus,
  ResolveLinksBatchResp,
} from "@/linkTypes";

export type { HstImageLink, ImageLinksItem, LinkResolveStatus, ResolveLinksBatchResp };
export type ImageLinksResp = ImageLinksItem;
export { jsonFetch };

export type HstRecord = {
  obsId: string;
  publisherId: string;
  observationUri: string | null;
  targetName: string | null;
  instrumentName: string | null;
  proposalId: string | null;
  collection: string;
  clusterLabel: string | null;
  filterName?: string | null;
  productId?: string | null;
  ra?: number | null;
  dec?: number | null;
  imageUrls: string[];
  imageLinks: HstImageLink[];
  thumbnailUrl: string | null;
  previewUrl: string | null;
  fitsUrl?: string | null;
  packageUrl?: string | null;
};

export type PageResp = {
  limit: number;
  cursor: string | null;
  nextCursor: string | null;
  page: number | null;
  totalItems: number | null;
  totalPages: number | null;
  items: HstRecord[];
};

export type ClusterFacet = {
  clusterLabel: string;
  samplePublisherId: string | null;
  sampleImagePath: string;
  memberCount: number;
};

export type QueryFilters = {
  include: string[];
  exclude: string[];
  unmarkedPolicy?: "keep" | "drop";
  instrument?: string[];
  filter?: string[];
  calLev?: string[];
  dataType?: string[];
  obsType?: string[];
  proposalId?: string;
  algorithmName?: string;
  provenanceName?: string;
  obsId?: string;
  publisherId?: string;
  productId?: string;
  targetName?: string;
  piName?: string;
  raMin?: number;
  raMax?: number;
  decMin?: number;
  decMax?: number;
  startDateMin?: string;
  startDateMax?: string;
  intTimeMin?: number;
  intTimeMax?: number;
};

export type FilterCollectionValue = { value: string; count: number };

export type FilterCollectionsResp = {
  maxDistinct: number;
  builtAt: string | null;
  collections: Record<string, FilterCollectionValue[]>;
};

function toCsv(values: string[]): string {
  return [...values].sort().join(",");
}

function appendParamFilters(qs: URLSearchParams, filters: QueryFilters): void {
  const multiKeys = ["instrument", "filter", "calLev", "dataType", "obsType"] as const;
  for (const key of multiKeys) {
    const v = filters[key];
    if (Array.isArray(v) && v.length > 0) qs.set(key, v.join(","));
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
    "startDateMax",
  ] as const;
  for (const key of strKeys) {
    const v = filters[key];
    if (v) qs.set(key, v);
  }
  const numKeys = ["raMin", "raMax", "decMin", "decMax", "intTimeMin", "intTimeMax"] as const;
  for (const key of numKeys) {
    const v = filters[key];
    if (typeof v === "number" && Number.isFinite(v)) qs.set(key, String(v));
  }
}

function appendEffectiveCluster(qs: URLSearchParams, filters: QueryFilters): boolean {
  const effective = effectiveClusterFilter(
    filters.include,
    filters.exclude,
    filters.unmarkedPolicy ?? "keep"
  );
  if (effective.mode === "none") return false;
  qs.set("mode", effective.mode);
  qs.set("clusterLabels", toCsv(effective.clusterLabels));
  return true;
}

export async function fetchPage(args: {
  cursor: string | null;
  page: number | null;
  limit: number;
  filters: QueryFilters;
}): Promise<PageResp> {
  const qs = new URLSearchParams({ limit: String(args.limit) });
  if (args.page && args.page > 0) {
    qs.set("page", String(args.page));
  } else if (args.cursor) {
    qs.set("cursor", args.cursor);
  }
  appendParamFilters(qs, args.filters);

  if (appendEffectiveCluster(qs, args.filters)) {
    return jsonFetch<PageResp>(`/hst-observations/by-cluster?${qs.toString()}`);
  }

  return jsonFetch<PageResp>(`/hst-observations?${qs.toString()}`);
}

export async function postResolveLinks(
  publisherIds: string[],
  signal?: AbortSignal
): Promise<ResolveLinksBatchResp> {
  return jsonFetch<ResolveLinksBatchResp>("/hst-observations/resolve-links", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ publisherIds }),
    signal,
  });
}

export type ObservationDetailResp = {
  observation: Record<string, unknown>;
  summary: HstRecord;
  links: {
    thumbnailUrl: string | null;
    previewUrl: string | null;
    fitsUrl: string | null;
    packageUrl: string | null;
    status: LinkResolveStatus;
    message?: string;
    all: HstImageLink[];
  };
  fromCache: boolean;
};

export async function fetchObservationDetail(publisherId: string): Promise<ObservationDetailResp> {
  const qs = new URLSearchParams({ publisherId });
  return jsonFetch<ObservationDetailResp>(`/hst-observations/detail?${qs.toString()}`);
}

export async function downloadVotable(publisherIds: string[]): Promise<Blob> {
  const res = await fetch(apiUrl("/hst-observations/export-votable"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ publisherIds }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.blob();
}

export async function fetchClusterFacets(
  filters: QueryFilters,
  opts?: { ignoreClusterMode?: boolean }
): Promise<ClusterFacet[]> {
  const qs = new URLSearchParams();
  appendParamFilters(qs, filters);
  // Gallery/table use cluster mode; All Clusters Filtered out must use params only
  // so applied excludes are not mistaken for param-filtered clusters.
  if (!opts?.ignoreClusterMode) {
    appendEffectiveCluster(qs, filters);
  }
  const body = await jsonFetch<{ items: ClusterFacet[] }>(`/cluster-facets?${qs.toString()}`);
  return body.items;
}

export async function fetchClusterMenu(): Promise<ClusterFacet[]> {
  const body = await jsonFetch<{ items: ClusterFacet[] }>("/cluster-menu");
  return body.items;
}

export async function fetchFilterCollections(
  columns?: string[]
): Promise<FilterCollectionsResp> {
  const qs = new URLSearchParams();
  if (columns && columns.length > 0) qs.set("columns", columns.join(","));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return jsonFetch<FilterCollectionsResp>(`/hst-observations/filter-collections${suffix}`);
}

export type ParamFacetsResp = {
  facets: Record<string, FilterCollectionValue[]>;
};

/** Live funnel facets; pass draft param filters (no cluster mode). */
export async function fetchParamFacets(
  filters: Omit<QueryFilters, "include" | "exclude" | "unmarkedPolicy">,
  columns?: string[],
  signal?: AbortSignal
): Promise<ParamFacetsResp> {
  const qs = new URLSearchParams();
  appendParamFilters(qs, {
    include: [],
    exclude: [],
    ...filters,
  });
  if (columns && columns.length > 0) qs.set("columns", columns.join(","));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return jsonFetch<ParamFacetsResp>(`/hst-observations/param-facets${suffix}`, { signal });
}
