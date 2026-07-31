import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchClusterMenu, type ClusterFacet } from "@/api";
import {
  cycleSelection,
  markCounts,
  toggleMarkSelection,
  type UnmarkedPolicy,
} from "@/clusterSelection";
import {
  evaluateClusterDraft,
  nextClusterSnapshot,
  type QuerySnapshot,
} from "@/queryTimeline";

type Args = {
  applied: QuerySnapshot;
  facets: ClusterFacet[];
  /** Param-only facets (no cluster include/exclude mode) for All Clusters bulk marks. */
  paramFacets: ClusterFacet[];
  onPushClusterSnapshot: (next: QuerySnapshot) => void;
};

export function useClusterFunnel({ applied, facets, paramFacets, onPushClusterSnapshot }: Args) {
  const [draftInclude, setDraftInclude] = useState<Set<string>>(() => new Set());
  const [draftExclude, setDraftExclude] = useState<Set<string>>(() => new Set());
  const [draftUnmarkedPolicy, setDraftUnmarkedPolicy] = useState<UnmarkedPolicy>("keep");
  const [catalog, setCatalog] = useState<ClusterFacet[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [allClustersModalOpen, setAllClustersModalOpen] = useState(false);

  const draftsRef = useRef({ include: draftInclude, exclude: draftExclude });
  draftsRef.current = { include: draftInclude, exclude: draftExclude };

  useEffect(() => {
    setDraftInclude(new Set(applied.include));
    setDraftExclude(new Set(applied.exclude));
    setDraftUnmarkedPolicy(applied.unmarkedPolicy);
  }, [applied]);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(null);
    void fetchClusterMenu()
      .then((items) => {
        if (cancelled) return;
        setCatalog(items);
        setCatalogError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setCatalog([]);
        setCatalogError(err instanceof Error ? err.message : "Failed to load cluster catalog");
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const clusterDraftEval = useMemo(
    () => evaluateClusterDraft(applied, draftInclude, draftExclude, draftUnmarkedPolicy),
    [applied, draftInclude, draftExclude, draftUnmarkedPolicy]
  );

  const catalogLabelsForCounts = useMemo(
    () => (catalog.length > 0 ? catalog : facets).map((c) => c.clusterLabel),
    [catalog, facets]
  );

  const counts = useMemo(
    () => markCounts(catalogLabelsForCounts, draftInclude, draftExclude),
    [catalogLabelsForCounts, draftInclude, draftExclude]
  );

  const appliedIncludeSet = useMemo(() => new Set(applied.include), [applied.include]);
  const appliedExcludeSet = useMemo(() => new Set(applied.exclude), [applied.exclude]);

  const toggleCluster = useCallback((label: string) => {
    const next = cycleSelection(label, draftsRef.current.include, draftsRef.current.exclude);
    setDraftInclude(next.include);
    setDraftExclude(next.exclude);
  }, []);

  const includeRemaining = useCallback(() => {
    // Param-active clusters only (not cluster-mode facets — those omit applied excludes).
    const labels = paramFacets.map((c) => c.clusterLabel);
    setDraftInclude((prev) => {
      const next = new Set(prev);
      const exclude = draftsRef.current.exclude;
      for (const label of labels) {
        if (!exclude.has(label)) next.add(label);
      }
      return next;
    });
  }, [paramFacets]);

  const excludeRemaining = useCallback(() => {
    const labels = paramFacets.map((c) => c.clusterLabel);
    setDraftExclude((prev) => {
      const next = new Set(prev);
      const include = draftsRef.current.include;
      for (const label of labels) {
        if (!include.has(label) && !prev.has(label)) next.add(label);
      }
      return next;
    });
  }, [paramFacets]);

  const clearMarks = useCallback(() => {
    setDraftInclude(new Set());
    setDraftExclude(new Set());
  }, []);

  const applyClusters = useCallback((): boolean => {
    const next = nextClusterSnapshot(
      applied,
      draftInclude,
      draftExclude,
      draftUnmarkedPolicy
    );
    if (!next) return false;
    onPushClusterSnapshot(next);
    return true;
  }, [applied, draftInclude, draftExclude, draftUnmarkedPolicy, onPushClusterSnapshot]);

  /** Immediate In/Ex from table/detail — toggles against applied and pushes timeline. */
  const markCluster = useCallback(
    (label: string, kind: "include" | "exclude"): boolean => {
      const next = toggleMarkSelection(
        label,
        kind,
        new Set(applied.include),
        new Set(applied.exclude)
      );
      const snapshot = nextClusterSnapshot(
        applied,
        next.include,
        next.exclude,
        applied.unmarkedPolicy
      );
      if (!snapshot) return false;
      onPushClusterSnapshot(snapshot);
      return true;
    },
    [applied, onPushClusterSnapshot]
  );

  const resetDrafts = useCallback(() => {
    setDraftInclude(new Set());
    setDraftExclude(new Set());
    setDraftUnmarkedPolicy("keep");
  }, []);

  return {
    draftInclude,
    draftExclude,
    draftUnmarkedPolicy,
    setDraftUnmarkedPolicy,
    catalog,
    catalogLoading,
    catalogError,
    allClustersModalOpen,
    setAllClustersModalOpen,
    canApplyClusters: clusterDraftEval.canApply,
    applyBlockedReason: clusterDraftEval.reason,
    counts,
    appliedIncludeSet,
    appliedExcludeSet,
    toggleCluster,
    markCluster,
    includeRemaining,
    excludeRemaining,
    clearMarks,
    applyClusters,
    resetDrafts,
  };
}
