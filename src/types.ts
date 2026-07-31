export interface ClusterRecord {
  publisherId: string;
  clusterLabel: string;
}

export interface MapRequestBody {
  publisherIds: string[];
}

export interface MapResponseBody {
  countRequested: number;
  countMapped: number;
  items: ClusterRecord[];
  notFound: string[];
}

export interface HstImageLink {
  url: string;
  semantics: string | null;
  contentType: string | null;
  description: string | null;
  contentLength: number | null;
}

export interface HstObservationRecord {
  obsId: string;
  publisherId: string;
  observationUri: string | null;
  targetName: string | null;
  instrumentName: string | null;
  proposalId: string | null;
  collection: string;
  clusterLabel: string | null;
  filterName: string | null;
  productId: string | null;
  ra: number | null;
  dec: number | null;
  imageUrls: string[];
  imageLinks: HstImageLink[];
  thumbnailUrl: string | null;
  previewUrl: string | null;
  fitsUrl?: string | null;
  packageUrl?: string | null;
}

export interface ObservationFilters {
  /** Funnel multi-select (OR within field). */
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
}

export interface ParamFacetValue {
  value: string;
  count: number;
}

export interface ParamFacetsResponse {
  facets: Record<string, ParamFacetValue[]>;
}

export interface FilterCollectionValue {
  value: string;
  count: number;
}

export interface FilterCollectionsResponse {
  maxDistinct: number;
  builtAt: string | null;
  collections: Record<string, FilterCollectionValue[]>;
}

/** Liveness — process is up (does not require DB hydration). */
export interface HealthResponseBody {
  status: "ok";
}

/** Readiness — safe to take traffic. */
export interface ReadyResponseBody {
  ok: boolean;
  labeledCount: number;
  clusterCount: number;
  samplesReady: boolean;
}

export interface SyncHstRequestBody {
  limit?: number;
  cursor?: string;
}

export interface SyncHstResponseBody {
  fetchedCount: number;
  upsertedCount: number;
  nextCursor: string | null;
  items: HstObservationRecord[];
}

export interface HstPageResponseBody {
  limit: number;
  cursor: string | null;
  nextCursor: string | null;
  page: number | null;
  totalItems: number | null;
  totalPages: number | null;
  items: HstObservationRecord[];
}

export interface ClusterMenuItem {
  clusterLabel: string;
  samplePublisherId: string | null;
  sampleImagePath: string;
  memberCount: number;
}
