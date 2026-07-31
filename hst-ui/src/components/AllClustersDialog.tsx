import { useMemo, useRef, type Ref } from "react";
import type { ClusterFacet } from "@/api";
import { partitionAllClusters, partitionClusterLabels, selectionOf } from "@/clusterSelection";
import { ClusterDialogShell } from "@/components/ClusterDialogShell";
import { ClusterTile } from "@/components/ClusterTile";
import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  items: ClusterFacet[];
  /** Param-only facets (no cluster mode). Labels absent → Filtered out. */
  activeFacets: ClusterFacet[];
  /** False until the first param-facets fetch completes (avoids false Filtered out flash). */
  activeFacetsReady?: boolean;
  draftInclude: Set<string>;
  draftExclude: Set<string>;
  appliedInclude: Set<string>;
  appliedExclude: Set<string>;
  disabled?: boolean;
  loading?: boolean;
  canApply: boolean;
  applyBlockedReason?: string | null;
  catalogError?: string | null;
  onToggle: (label: string) => void;
  onIncludeRemaining: () => void;
  onExcludeRemaining: () => void;
  onClearMarks: () => void;
  onApply: () => boolean;
  onOpenChange: (open: boolean) => void;
};

function Section({
  title,
  labels,
  byLabel,
  draftInclude,
  draftExclude,
  disabled,
  inactive,
  onToggle,
  sectionRef,
}: {
  title: string;
  labels: string[];
  byLabel: Map<string, ClusterFacet>;
  draftInclude: Set<string>;
  draftExclude: Set<string>;
  disabled?: boolean;
  inactive?: boolean;
  onToggle: (label: string) => void;
  sectionRef?: Ref<HTMLElement>;
}) {
  return (
    <section ref={sectionRef} className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">
        {title}{" "}
        <span className="font-normal text-muted-foreground">({labels.length})</span>
      </h3>
      {labels.length === 0 ? (
        <p className="text-xs text-muted-foreground">None</p>
      ) : (
        <div className="grid grid-cols-1 justify-items-center gap-4 md:grid-cols-[repeat(auto-fill,minmax(146px,146px))] md:justify-items-stretch md:justify-start md:gap-4">
          {labels.map((label) => {
            const item = byLabel.get(label);
            if (!item) return null;
            return (
              <ClusterTile
                key={label}
                item={item}
                size="responsive"
                selection={
                  inactive ? "none" : selectionOf(label, draftInclude, draftExclude)
                }
                disabled={disabled}
                inactive={inactive}
                onToggle={onToggle}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

export function AllClustersDialog({
  open,
  items,
  activeFacets,
  activeFacetsReady = true,
  draftInclude,
  draftExclude,
  appliedInclude,
  appliedExclude,
  disabled,
  loading,
  canApply,
  applyBlockedReason,
  catalogError,
  onToggle,
  onIncludeRemaining,
  onExcludeRemaining,
  onClearMarks,
  onApply,
  onOpenChange,
}: Props) {
  const catalogLabels = useMemo(() => items.map((i) => i.clusterLabel), [items]);
  const facetLabels = useMemo(
    () => activeFacets.map((i) => i.clusterLabel),
    [activeFacets]
  );

  const facetLabelSet = useMemo(() => new Set(facetLabels), [facetLabels]);

  const sections = useMemo(
    () =>
      partitionAllClusters(
        catalogLabels,
        facetLabelSet,
        appliedInclude,
        appliedExclude,
        activeFacetsReady
      ),
    [catalogLabels, facetLabelSet, appliedInclude, appliedExclude, activeFacetsReady]
  );

  const draftActiveUnmarked = useMemo(() => {
    const activeLabels = activeFacetsReady
      ? catalogLabels.filter((l) => facetLabelSet.has(l))
      : catalogLabels;
    return partitionClusterLabels(activeLabels, draftInclude, draftExclude).unmarked;
  }, [catalogLabels, facetLabelSet, activeFacetsReady, draftInclude, draftExclude]);

  const byLabel = useMemo(() => {
    const map = new Map(items.map((i) => [i.clusterLabel, i]));
    for (const facet of activeFacets) {
      map.set(facet.clusterLabel, facet);
    }
    return map;
  }, [items, activeFacets]);

  const includedRef = useRef<HTMLElement>(null);
  const excludedRef = useRef<HTMLElement>(null);

  const handleApply = () => {
    if (!canApply) return;
    const ok = onApply();
    if (!ok) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        (includedRef.current ?? excludedRef.current)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    });
  };

  const emptyBody =
    !loading && items.length === 0 ? (
      <div className="p-8 text-sm font-medium text-muted-foreground">
        {catalogError ? catalogError : "No clusters in catalog"}
      </div>
    ) : null;

  return (
    <ClusterDialogShell
      open={open}
      title="All clusters"
      description="Full catalog. Sections follow the last Apply; clicks mark tiles in place until you Apply. Clusters with no rows matching applied params appear under Filtered out (disabled)."
      disabled={disabled}
      loading={loading && items.length === 0}
      softLoading={Boolean(loading) && items.length > 0}
      canApply={canApply}
      skeletonCount={24}
      onApply={handleApply}
      onOpenChange={onOpenChange}
      footerStart={
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={disabled || loading || draftActiveUnmarked.length === 0}
              onClick={onIncludeRemaining}
            >
              Include all remaining
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={disabled || loading || draftActiveUnmarked.length === 0}
              onClick={onExcludeRemaining}
            >
              Exclude all remaining
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled || loading || (draftInclude.size === 0 && draftExclude.size === 0)}
              onClick={onClearMarks}
            >
              Clear marks
            </Button>
          </div>
          {sections.filteredOut.length > 0 ? (
            <p className="w-full text-left text-xs text-muted-foreground">
              {sections.filteredOut.length} cluster
              {sections.filteredOut.length === 1 ? "" : "s"} filtered out by applied params
            </p>
          ) : null}
          {applyBlockedReason ? (
            <p className="w-full text-left text-xs font-medium text-warning-foreground">
              {applyBlockedReason}
            </p>
          ) : null}
          {catalogError ? (
            <p className="w-full text-left text-xs font-medium text-destructive">{catalogError}</p>
          ) : null}
        </>
      }
    >
      {emptyBody ?? (
        <div className="space-y-6 p-4">
          <Section
            title="Included"
            labels={sections.included}
            byLabel={byLabel}
            draftInclude={draftInclude}
            draftExclude={draftExclude}
            disabled={disabled || loading}
            onToggle={onToggle}
            sectionRef={includedRef}
          />
          <div className="border-t" />
          <Section
            title="Excluded"
            labels={sections.excluded}
            byLabel={byLabel}
            draftInclude={draftInclude}
            draftExclude={draftExclude}
            disabled={disabled || loading}
            onToggle={onToggle}
            sectionRef={excludedRef}
          />
          <div className="border-t" />
          <Section
            title="Unmarked"
            labels={sections.unmarked}
            byLabel={byLabel}
            draftInclude={draftInclude}
            draftExclude={draftExclude}
            disabled={disabled || loading}
            onToggle={onToggle}
          />
          <div className="border-t" />
          <Section
            title="Filtered out"
            labels={sections.filteredOut}
            byLabel={byLabel}
            draftInclude={draftInclude}
            draftExclude={draftExclude}
            disabled={disabled || loading}
            inactive
            onToggle={onToggle}
          />
        </div>
      )}
    </ClusterDialogShell>
  );
}
