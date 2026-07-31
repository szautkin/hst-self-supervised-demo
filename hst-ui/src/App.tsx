import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, RefreshCw, X } from "lucide-react";
import {
  downloadVotable,
  fetchClusterFacets,
  fetchPage,
  type ClusterFacet,
  type HstRecord,
} from "@/api";
import { AllClustersDialog } from "@/components/AllClustersDialog";
import { ObservationDetailDialog } from "@/components/ObservationDetailDialog";
import { ObservationImageModal } from "@/components/ObservationImageModal";
import { ObservationTable } from "@/components/ObservationTable";
import {
  EMPTY_PARAM_DRAFT,
  ParamFiltersDialog,
  ParamFilterSummary,
  type ParamDraft,
} from "@/components/ParamFilters";
import { QueryTimeline } from "@/components/QueryTimeline";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  browseAllClustersLabel,
  clusterFeatureDescription,
  clusterFeatureTitle,
} from "@/brand";
import { selectionOf } from "@/clusterSelection";
import { useClusterFunnel } from "@/hooks/useClusterFunnel";
import { useResolveLinks } from "@/hooks/useResolveLinks";
import { pickObservationImage } from "@/observationImages";
import {
  applySnapshot,
  createInitialSnapshot,
  filtersFromSnapshot,
  goBack,
  goForward,
  nextParamSnapshot,
  snapshotToParamDraft,
  type QuerySnapshot,
} from "@/queryTimeline";

function App() {
  const [history, setHistory] = useState<QuerySnapshot[]>(() => [createInitialSnapshot()]);
  const [index, setIndex] = useState(0);
  const applied = history[index]!;

  const [paramDraft, setParamDraft] = useState<ParamDraft>(() => ({ ...EMPTY_PARAM_DRAFT }));
  const [filtersModalOpen, setFiltersModalOpen] = useState(false);

  const [facets, setFacets] = useState<ClusterFacet[]>([]);
  const [paramFacets, setParamFacets] = useState<ClusterFacet[]>([]);
  const [facetsReady, setFacetsReady] = useState(false);
  const [rows, setRows] = useState<HstRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(100);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [totalItems, setTotalItems] = useState<number | null>(null);
  const [detailPublisherId, setDetailPublisherId] = useState<string | null>(null);
  const [hoverPreview, setHoverPreview] = useState<HstRecord | null>(null);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);

  const { linkState, resolvingLinks, kick: kickResolveLinks, invalidate: invalidateResolve } =
    useResolveLinks(setRows);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const pushSnapshot = useCallback(
    (next: QuerySnapshot) => {
      const result = applySnapshot(history, index, next);
      setHistory(result.history);
      setIndex(result.index);
      setPage(1);
    },
    [history, index]
  );

  const funnel = useClusterFunnel({
    applied,
    facets,
    paramFacets,
    onPushClusterSnapshot: pushSnapshot,
  });

  const {
    draftInclude,
    draftExclude,
    draftUnmarkedPolicy,
    setDraftUnmarkedPolicy,
    catalog,
    catalogLoading,
    catalogError,
    allClustersModalOpen,
    setAllClustersModalOpen,
    canApplyClusters,
    applyBlockedReason,
    appliedIncludeSet,
    appliedExcludeSet,
    toggleCluster,
    markCluster,
    includeRemaining,
    excludeRemaining,
    clearMarks,
    applyClusters,
    resetDrafts,
  } = funnel;

  const hoverPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const filters = useMemo(() => filtersFromSnapshot(applied), [applied]);

  const canApplyParams = useMemo(() => {
    return nextParamSnapshot(applied, paramDraft) != null;
  }, [applied, paramDraft]);

  const loadData = useCallback(
    async (pageNum: number) => {
      setLoading(true);
      setError(null);
      invalidateResolve();
      try {
        const [pageResp, facetItems, paramFacetItems] = await Promise.all([
          fetchPage({
            cursor: null,
            page: pageNum,
            limit,
            filters,
          }),
          fetchClusterFacets(filters),
          fetchClusterFacets(filters, { ignoreClusterMode: true }),
        ]);
        setRows(pageResp.items);
        setFacets(facetItems);
        setParamFacets(paramFacetItems);
        setFacetsReady(true);
        setPage(pageResp.page ?? pageNum);
        setTotalPages(pageResp.totalPages);
        setTotalItems(pageResp.totalItems);
        setSelectedIds(new Set());
        if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
        kickResolveLinks(pageResp.items);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Load failed";
        setError(message);
      } finally {
        setLoading(false);
      }
    },
    [filters, kickResolveLinks, invalidateResolve, limit]
  );

  useEffect(() => {
    void loadData(1);
  }, [loadData]);

  useEffect(() => {
    setParamDraft(snapshotToParamDraft(applied));
  }, [applied]);

  const applyParams = useCallback(() => {
    const next = nextParamSnapshot(applied, paramDraft);
    if (!next) return;
    pushSnapshot(next);
  }, [applied, paramDraft, pushSnapshot]);

  const applyParamDraft = useCallback(
    (draft: ParamDraft) => {
      setParamDraft(draft);
      const next = nextParamSnapshot(applied, draft);
      if (next) pushSnapshot(next);
    },
    [applied, pushSnapshot]
  );

  const clearParams = useCallback(() => {
    setParamDraft({ ...EMPTY_PARAM_DRAFT });
    const next = nextParamSnapshot(applied, EMPTY_PARAM_DRAFT);
    if (next) pushSnapshot(next);
  }, [applied, pushSnapshot]);

  const resetAll = () => {
    setHistory([createInitialSnapshot()]);
    setIndex(0);
    setPage(1);
    resetDrafts();
    setParamDraft({ ...EMPTY_PARAM_DRAFT });
  };

  const markBroken = useCallback((url: string | null | undefined) => {
    if (!url) return;
    setBrokenImages((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const clearHoverPreviewTimer = useCallback(() => {
    if (hoverPreviewTimerRef.current) {
      clearTimeout(hoverPreviewTimerRef.current);
      hoverPreviewTimerRef.current = null;
    }
  }, []);

  const onThumbMouseEnter = useCallback(
    (record: HstRecord) => {
      const url = pickObservationImage(record, { prefer: "preview", broken: brokenImages });
      if (!url) return;
      clearHoverPreviewTimer();
      hoverPreviewTimerRef.current = setTimeout(() => {
        setHoverPreview(record);
      }, 200);
    },
    [brokenImages, clearHoverPreviewTimer]
  );

  const onThumbClick = useCallback(
    (record: HstRecord) => {
      const url = pickObservationImage(record, { prefer: "preview", broken: brokenImages });
      if (!url) return;
      clearHoverPreviewTimer();
      setHoverPreview(record);
    },
    [brokenImages, clearHoverPreviewTimer]
  );

  const onThumbMouseLeave = useCallback(() => {
    clearHoverPreviewTimer();
  }, [clearHoverPreviewTimer]);

  useEffect(() => {
    return () => clearHoverPreviewTimer();
  }, [clearHoverPreviewTimer]);

  const toggleSelected = useCallback((publisherId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(publisherId);
      else next.delete(publisherId);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const exportSelection = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setExporting(true);
    try {
      const blob = await downloadVotable([...selectedIds]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hst-selection.vot";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "VOTable export failed");
    } finally {
      setExporting(false);
    }
  }, [selectedIds]);

  const detailSeed = useMemo(
    () => rows.find((r) => r.publisherId === detailPublisherId) ?? null,
    [rows, detailPublisherId]
  );

  const safeTotalPages = typeof totalPages === "number" ? totalPages : null;
  const safeTotalItems = typeof totalItems === "number" ? totalItems : null;

  const goToPage = (p: number) => {
    setPage(p);
    void loadData(p);
  };

  return (
    <div className="page-wash flex min-h-screen flex-col text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-7xl flex-1 p-3 sm:p-4 lg:p-5">
      <Card className="border-border/80 bg-card/90 shadow-md">
        <CardContent className="p-3 sm:p-4">
          <section className="relative mb-5 overflow-hidden rounded-xl border-2 border-primary/35 bg-gradient-to-br from-primary/10 via-card to-accent/15 p-4 shadow-md ring-1 ring-primary/15 sm:p-5">
            <div
              className="pointer-events-none absolute -right-8 -top-10 size-36 rounded-full bg-primary/15 blur-2xl"
              aria-hidden
            />
            <div
              className="pointer-events-none absolute -bottom-12 -left-6 size-40 rounded-full bg-accent/20 blur-2xl"
              aria-hidden
            />
            <div className="relative max-w-2xl">
              <h2 className="m-0 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {clusterFeatureTitle}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                {clusterFeatureDescription}
              </p>
            </div>
            <div className="relative mt-4 flex flex-col items-center gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex w-full min-w-0 flex-col items-center gap-2 sm:w-auto sm:items-start">
                <Button
                  size="lg"
                  className="min-h-11 w-full max-w-xs shadow-sm sm:w-auto sm:max-w-none sm:min-w-[220px]"
                  onClick={() => setAllClustersModalOpen(true)}
                  disabled={catalogLoading && catalog.length === 0 && !catalogError}
                >
                  {catalogLoading && catalog.length === 0 ? (
                    <Loader2 className="animate-spin" />
                  ) : null}
                  {browseAllClustersLabel}
                </Button>
                {catalogError ? (
                  <span
                    className="max-w-xs text-center text-xs font-medium text-destructive sm:text-left"
                    title={catalogError}
                  >
                    Catalog: {catalogError}
                  </span>
                ) : null}
              </div>
              <div className="inline-flex items-center gap-1 rounded-md border border-border bg-card/90 px-1 py-0.5 text-sm shadow-sm">
                <span className="px-1.5 text-muted-foreground">Unmarked</span>
                <Button
                  type="button"
                  size="sm"
                  variant={draftUnmarkedPolicy === "keep" ? "default" : "ghost"}
                  className="h-7"
                  onClick={() => setDraftUnmarkedPolicy("keep")}
                >
                  Keep
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={draftUnmarkedPolicy === "drop" ? "default" : "ghost"}
                  className="h-7"
                  onClick={() => setDraftUnmarkedPolicy("drop")}
                >
                  Drop
                </Button>
              </div>
            </div>
          </section>

          <AllClustersDialog
            open={allClustersModalOpen}
            items={catalog}
            activeFacets={paramFacets}
            activeFacetsReady={facetsReady}
            draftInclude={draftInclude}
            draftExclude={draftExclude}
            appliedInclude={appliedIncludeSet}
            appliedExclude={appliedExcludeSet}
            disabled={loading}
            loading={catalogLoading}
            canApply={canApplyClusters}
            applyBlockedReason={applyBlockedReason}
            catalogError={catalogError}
            onToggle={toggleCluster}
            onIncludeRemaining={includeRemaining}
            onExcludeRemaining={excludeRemaining}
            onClearMarks={clearMarks}
            onApply={applyClusters}
            onOpenChange={setAllClustersModalOpen}
          />

          <ParamFilterSummary
            applied={applied}
            disabled={loading}
            onOpen={() => setFiltersModalOpen(true)}
            onApplyDraft={applyParamDraft}
            onClear={clearParams}
          />
          <ParamFiltersDialog
            open={filtersModalOpen}
            applied={applied}
            disabled={loading}
            canApply={canApplyParams}
            draft={paramDraft}
            onDraftChange={setParamDraft}
            onOpenChange={setFiltersModalOpen}
            onApply={applyParams}
          />

          <QueryTimeline
            history={history}
            index={index}
            disabled={loading}
            onBack={() => setIndex((i) => goBack(i))}
            onForward={() => setIndex((i) => goForward(history.length, i))}
            onJump={setIndex}
          />

          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            <Button variant="outline" onClick={() => void loadData(page)} disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {loading ? "Loading…" : "Refresh"}
            </Button>

            <Button variant="outline" onClick={resetAll} disabled={loading || history.length <= 1}>
              Reset all
            </Button>

            <label className="inline-flex items-center gap-2 text-sm text-foreground">
              Page size
              <select
                className="h-9 rounded-md border border-input bg-background px-2"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
              >
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={250}>250</option>
                <option value={500}>500</option>
              </select>
            </label>

            {resolvingLinks ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Resolving links…
              </span>
            ) : null}

            <div className="w-full text-sm font-bold text-foreground sm:ml-auto sm:w-auto">
              Clusters: {facets.length} · Rows: {rows.length}
              {safeTotalItems !== null ? ` / ${safeTotalItems}` : ""} · Page {page}
              {safeTotalPages !== null ? ` of ${safeTotalPages}` : ""}
            </div>
          </div>

          {selectedIds.size > 0 ? (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-secondary/80 px-3 py-2 text-sm">
              <span className="font-semibold text-foreground">{selectedIds.size} selected</span>
              <Button variant="ghost" size="sm" onClick={clearSelection}>
                Clear
              </Button>
              <Button size="sm" onClick={() => void exportSelection()} disabled={exporting}>
                {exporting ? <Loader2 className="animate-spin" /> : <Download />}
                Download VOTable
              </Button>
            </div>
          ) : null}

          <div className="mb-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Include</span>
              {appliedIncludeSet.size === 0 ? (
                <Badge variant="success">none</Badge>
              ) : (
                [...appliedIncludeSet].sort().map((label) => (
                  <Badge
                    key={`inc-${label}`}
                    variant="success"
                    className="gap-1 pr-1"
                  >
                    <span className="font-mono">{label}</span>
                    <button
                      type="button"
                      className="inline-flex size-4 items-center justify-center rounded-sm hover:bg-foreground/10"
                      aria-label={`Remove include ${label}`}
                      onClick={() => markCluster(label, "include")}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Exclude</span>
              {appliedExcludeSet.size === 0 ? (
                <Badge variant="danger">none</Badge>
              ) : (
                [...appliedExcludeSet].sort().map((label) => (
                  <Badge
                    key={`exc-${label}`}
                    variant="danger"
                    className="gap-1 pr-1"
                  >
                    <span className="font-mono">{label}</span>
                    <button
                      type="button"
                      className="inline-flex size-4 items-center justify-center rounded-sm hover:bg-foreground/10"
                      aria-label={`Remove exclude ${label}`}
                      onClick={() => markCluster(label, "exclude")}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">
                applied: {applied.note}
                {applied.instrument?.length ? ` · ${applied.instrument.join(",")}` : ""}
                {applied.proposalId ? ` · prop ${applied.proposalId}` : ""}
                {applied.filter?.length ? ` · ${applied.filter.join(",")}` : ""}
              </Badge>
            </div>
          </div>

          {error ? (
            <div className="mb-3 font-semibold whitespace-pre-wrap text-destructive">{error}</div>
          ) : null}

          <ObservationTable
            rows={rows}
            linkState={linkState}
            selectedIds={selectedIds}
            brokenImages={brokenImages}
            loading={loading}
            resolvingLinks={resolvingLinks}
            scrollParentRef={tableScrollRef}
            appliedInclude={appliedIncludeSet}
            appliedExclude={appliedExcludeSet}
            onToggleSelected={toggleSelected}
            onMarkBroken={markBroken}
            onThumbMouseEnter={onThumbMouseEnter}
            onThumbMouseLeave={onThumbMouseLeave}
            onThumbClick={onThumbClick}
            onRowClick={setDetailPublisherId}
            onMarkCluster={markCluster}
          />

          <div className="mt-3 flex items-center justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => goToPage(page - 1)}
              disabled={loading || page <= 1}
            >
              Prev
            </Button>
            <div className="inline-flex flex-wrap items-center gap-1.5">
              {(function renderPageButtons() {
                if (!safeTotalPages || safeTotalPages <= 1) {
                  return (
                    <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-md bg-primary px-2 text-sm font-bold text-primary-foreground">
                      1
                    </span>
                  );
                }

                const windowSize = 2;
                const pages = new Set<number>([1, safeTotalPages]);
                for (let p = page - windowSize; p <= page + windowSize; p += 1) {
                  if (p >= 1 && p <= safeTotalPages) pages.add(p);
                }

                const sorted = Array.from(pages).sort((a, b) => a - b);
                const nodes: ReactNode[] = [];
                let prev: number | null = null;

                for (const p of sorted) {
                  if (prev !== null && p - prev > 1) {
                    nodes.push(
                      <span
                        key={`ellipsis-${prev}-${p}`}
                        className="px-1 font-bold text-muted-foreground"
                      >
                        …
                      </span>
                    );
                  }

                  nodes.push(
                    <button
                      key={p}
                      type="button"
                      className={
                        p === page
                          ? "inline-flex h-8 min-w-8 items-center justify-center rounded-md bg-primary px-2 text-sm font-bold text-primary-foreground"
                          : "inline-flex h-8 min-w-8 items-center justify-center rounded-md border bg-background px-2 text-sm font-bold"
                      }
                      onClick={() => goToPage(p)}
                      disabled={loading || p === page}
                    >
                      {p}
                    </button>
                  );
                  prev = p;
                }

                return nodes;
              })()}
            </div>
            <Button
              variant="outline"
              onClick={() => goToPage(page + 1)}
              disabled={loading || Boolean(safeTotalPages && page >= safeTotalPages)}
            >
              Next
            </Button>
          </div>
        </CardContent>
      </Card>

      {hoverPreview ? (
        <ObservationImageModal
          record={hoverPreview}
          onClose={() => setHoverPreview(null)}
          onBroken={markBroken}
          brokenImages={brokenImages}
          clusterSelection={
            hoverPreview.clusterLabel
              ? selectionOf(
                  hoverPreview.clusterLabel,
                  appliedIncludeSet,
                  appliedExcludeSet
                )
              : "none"
          }
          onMarkCluster={markCluster}
        />
      ) : null}

      {detailPublisherId ? (
        <ObservationDetailDialog
          publisherId={detailPublisherId}
          seed={detailSeed}
          onClose={() => setDetailPublisherId(null)}
          brokenImages={brokenImages}
          onBroken={markBroken}
          clusterSelection={
            detailSeed?.clusterLabel
              ? selectionOf(
                  detailSeed.clusterLabel,
                  appliedIncludeSet,
                  appliedExcludeSet
                )
              : "none"
          }
          onMarkCluster={markCluster}
        />
      ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}

export default App;
