import {
  FUNNEL_DRAFT_KEYS,
  type FunnelDraftKey,
  type ParamDraft,
  sortedUnique,
} from "./paramDraft";

type FacetOption = { value: string; count: number };

/**
 * After facets refresh, drop selections that are no longer available in facets.
 */
export function pruneInvalidFunnelSelections(
  draft: ParamDraft,
  facetsByKey: Partial<Record<FunnelDraftKey, FacetOption[]>>
): ParamDraft {
  const next: ParamDraft = {
    ...draft,
    instrument: [...draft.instrument],
    filter: [...draft.filter],
    calLev: [...draft.calLev],
    dataType: [...draft.dataType],
    obsType: [...draft.obsType],
  };

  for (const key of FUNNEL_DRAFT_KEYS) {
    const options = facetsByKey[key];
    if (!options) continue;
    const allowed = new Set(options.map((o) => o.value));
    next[key] = sortedUnique(next[key].filter((v) => allowed.has(v)));
  }
  return next;
}

/** Index of the highest funnel field that differs between prev and next (or -1). */
export function funnelChangeIndex(prev: ParamDraft, next: ParamDraft): number {
  for (let i = 0; i < FUNNEL_DRAFT_KEYS.length; i++) {
    const key = FUNNEL_DRAFT_KEYS[i]!;
    const a = sortedUnique(prev[key]).join("\0");
    const b = sortedUnique(next[key]).join("\0");
    if (a !== b) return i;
  }
  return -1;
}
