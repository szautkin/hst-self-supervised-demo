import { apiUrl } from "./apiBase";

export type ClusterSelection = "none" | "include" | "exclude";

export type UnmarkedPolicy = "keep" | "drop";

export function selectionOf(
  label: string,
  draftInclude: Set<string>,
  draftExclude: Set<string>
): ClusterSelection {
  if (draftExclude.has(label)) return "exclude";
  if (draftInclude.has(label)) return "include";
  return "none";
}

/** Include labels that are not also excluded. */
export function includeClean(
  include: Iterable<string>,
  exclude: Iterable<string> | Set<string>
): string[] {
  const excludeSet = exclude instanceof Set ? exclude : new Set(exclude);
  return [...include].filter((l) => !excludeSet.has(l));
}

/** Set absolute mark for a label (exclude and include are mutually exclusive). */
export function setSelection(
  label: string,
  kind: ClusterSelection,
  draftInclude: Set<string>,
  draftExclude: Set<string>
): { include: Set<string>; exclude: Set<string> } {
  const include = new Set(draftInclude);
  const exclude = new Set(draftExclude);

  if (kind === "include") {
    include.add(label);
    exclude.delete(label);
  } else if (kind === "exclude") {
    exclude.add(label);
    include.delete(label);
  } else {
    include.delete(label);
    exclude.delete(label);
  }

  return { include, exclude };
}

/**
 * Toggle-pair for In/Ex buttons:
 * - In when included → none; otherwise → include
 * - Ex when excluded → none; otherwise → exclude
 */
export function toggleMarkSelection(
  label: string,
  kind: "include" | "exclude",
  draftInclude: Set<string>,
  draftExclude: Set<string>
): { include: Set<string>; exclude: Set<string> } {
  const current = selectionOf(label, draftInclude, draftExclude);
  if (kind === "include") {
    return setSelection(
      label,
      current === "include" ? "none" : "include",
      draftInclude,
      draftExclude
    );
  }
  return setSelection(
    label,
    current === "exclude" ? "none" : "exclude",
    draftInclude,
    draftExclude
  );
}

/** Cycle none → include → exclude → none. Exclude wins if both somehow set. */
export function cycleSelection(
  label: string,
  draftInclude: Set<string>,
  draftExclude: Set<string>
): { include: Set<string>; exclude: Set<string> } {
  const current = selectionOf(label, draftInclude, draftExclude);

  if (current === "none") {
    return setSelection(label, "include", draftInclude, draftExclude);
  }
  if (current === "include") {
    return setSelection(label, "exclude", draftInclude, draftExclude);
  }
  return setSelection(label, "none", draftInclude, draftExclude);
}

/**
 * Resolve a cluster gallery thumb URL for the SPA.
 * API may return `/cluster-samples/thumbs/N.jpg` (no /api) or `/api/cluster-samples/...`
 * when SAMPLE_IMAGE_BASE_URL already includes the public prefix — avoid double-prefixing.
 */
export function thumbUrlForCluster(label: string, sampleImagePath?: string | null): string {
  if (sampleImagePath && /^https?:\/\//i.test(sampleImagePath)) return sampleImagePath;

  const raw =
    sampleImagePath?.includes("/thumbs/")
      ? sampleImagePath
      : `/cluster-samples/thumbs/${label}.jpg`;

  if (raw.startsWith("/api/") || raw === "/api") return raw;
  return apiUrl(raw.startsWith("/") ? raw : `/${raw}`);
}

export type ClusterSection = {
  included: string[];
  excluded: string[];
  unmarked: string[];
};

export type AllClustersPartition = ClusterSection & {
  filteredOut: string[];
};

/** Partition catalog labels by draft marks (exclude wins). */
export function partitionClusterLabels(
  catalogLabels: string[],
  draftInclude: Set<string>,
  draftExclude: Set<string>
): ClusterSection {
  const included: string[] = [];
  const excluded: string[] = [];
  const unmarked: string[] = [];
  for (const label of catalogLabels) {
    const sel = selectionOf(label, draftInclude, draftExclude);
    if (sel === "exclude") excluded.push(label);
    else if (sel === "include") included.push(label);
    else unmarked.push(label);
  }
  return { included, excluded, unmarked };
}

/**
 * Split full catalog by current facet set (param filters), then partition the
 * active set by applied include/exclude marks.
 *
 * When `facetsReady` is false (facets not loaded yet), the whole catalog stays
 * active and Filtered out is empty — avoids a false “all filtered” flash.
 */
export function partitionAllClusters(
  catalogLabels: string[],
  facetLabels: Iterable<string>,
  appliedInclude: Set<string>,
  appliedExclude: Set<string>,
  facetsReady = true
): AllClustersPartition {
  if (!facetsReady) {
    const parts = partitionClusterLabels(catalogLabels, appliedInclude, appliedExclude);
    return { ...parts, filteredOut: [] };
  }

  const facetSet = facetLabels instanceof Set ? facetLabels : new Set(facetLabels);
  const active: string[] = [];
  const filteredOut: string[] = [];
  for (const label of catalogLabels) {
    if (facetSet.has(label)) active.push(label);
    else filteredOut.push(label);
  }
  const parts = partitionClusterLabels(active, appliedInclude, appliedExclude);
  return {
    included: parts.included,
    excluded: parts.excluded,
    unmarked: parts.unmarked,
    filteredOut,
  };
}

export type EffectiveClusterFilter =
  | { mode: "none" }
  | { mode: "include"; clusterLabels: string[] }
  | { mode: "exclude"; clusterLabels: string[] };

/**
 * Collapse include/exclude + unmarked policy into existing API modes.
 * Precedence: exclude > include > unmarked.
 */
export function effectiveClusterFilter(
  include: string[],
  exclude: string[],
  policy: UnmarkedPolicy
): EffectiveClusterFilter {
  const cleaned = includeClean(include, exclude);

  if (policy === "keep") {
    if (exclude.length === 0) return { mode: "none" };
    return { mode: "exclude", clusterLabels: [...exclude].sort() };
  }

  if (cleaned.length === 0) {
    return { mode: "include", clusterLabels: [] };
  }
  return { mode: "include", clusterLabels: [...cleaned].sort() };
}

/** Counts for labels present in the catalog only (out-of-catalog pins ignored). */
export function markCounts(
  catalogLabels: string[],
  draftInclude: Set<string>,
  draftExclude: Set<string>
): { included: number; excluded: number; unmarked: number } {
  const parts = partitionClusterLabels(catalogLabels, draftInclude, draftExclude);
  return {
    included: parts.included.length,
    excluded: parts.excluded.length,
    unmarked: parts.unmarked.length,
  };
}
