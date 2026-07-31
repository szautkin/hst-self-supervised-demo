import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import {
  fetchParamFacets,
  type FilterCollectionValue,
} from "@/api";
import { MultiSelectFilter } from "@/components/MultiSelectFilter";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  EMPTY_PARAM_DRAFT,
  FUNNEL_DB_COLUMN_BY_KEY,
  FUNNEL_DRAFT_KEYS,
  FUNNEL_LABEL_BY_KEY,
  type FunnelDraftKey,
  type ParamDraft,
  sortedUnique,
} from "@/paramDraft";
import { pruneInvalidFunnelSelections } from "@/paramFunnel";
import { paramDraftToParts, snapshotToParamDraft, type QuerySnapshot } from "@/queryTimeline";

type Props = {
  open: boolean;
  applied: QuerySnapshot;
  disabled?: boolean;
  canApply: boolean;
  draft: ParamDraft;
  onDraftChange: (next: ParamDraft) => void;
  onOpenChange: (open: boolean) => void;
  onApply: () => void;
};

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function draftToFacetFilters(draft: ParamDraft) {
  return paramDraftToParts(draft);
}

export function ParamFiltersDialog({
  open,
  applied,
  disabled,
  canApply,
  draft,
  onDraftChange,
  onOpenChange,
  onApply,
}: Props) {
  const [facets, setFacets] = useState<Record<string, FilterCollectionValue[]>>({});
  const [facetsLoading, setFacetsLoading] = useState(false);
  const [facetsError, setFacetsError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  const facetKey = useMemo(
    () => JSON.stringify(draftToFacetFilters(draft)),
    [draft]
  );

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      onDraftChangeRef.current(snapshotToParamDraft(applied));
    }
    wasOpenRef.current = open;
  }, [open, applied]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setFacetsLoading(true);
      setFacetsError(null);
      void (async () => {
        try {
          const currentDraft = draftRef.current;
          const resp = await fetchParamFacets(
            draftToFacetFilters(currentDraft),
            FUNNEL_DRAFT_KEYS.map((k) => FUNNEL_DB_COLUMN_BY_KEY[k]),
            controller.signal
          );
          if (controller.signal.aborted) return;
          setFacets(resp.facets);
          const byKey: Partial<Record<FunnelDraftKey, FilterCollectionValue[]>> = {};
          for (const key of FUNNEL_DRAFT_KEYS) {
            byKey[key] = resp.facets[FUNNEL_DB_COLUMN_BY_KEY[key]] ?? [];
          }
          const pruned = pruneInvalidFunnelSelections(currentDraft, byKey);
          const changed = FUNNEL_DRAFT_KEYS.some(
            (k) =>
              sortedUnique(pruned[k]).join("\0") !==
              sortedUnique(currentDraft[k]).join("\0")
          );
          if (changed) onDraftChangeRef.current(pruned);
        } catch (err) {
          if (controller.signal.aborted) return;
          setFacetsError(err instanceof Error ? err.message : "Failed to load facets");
        } finally {
          if (!controller.signal.aborted) setFacetsLoading(false);
        }
      })();
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, facetKey]);

  const optionsByKey = useMemo(() => {
    const out: Record<FunnelDraftKey, FilterCollectionValue[]> = {
      instrument: [],
      filter: [],
      calLev: [],
      dataType: [],
      obsType: [],
    };
    for (const key of FUNNEL_DRAFT_KEYS) {
      out[key] = facets[FUNNEL_DB_COLUMN_BY_KEY[key]] ?? [];
    }
    return out;
  }, [facets]);

  const setScalar = (key: keyof ParamDraft, value: string) => {
    onDraftChange({ ...draft, [key]: value });
  };

  const setFunnel = (key: FunnelDraftKey, values: string[]) => {
    onDraftChange({ ...draft, [key]: sortedUnique(values) });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex flex-col gap-0 overflow-hidden bg-card p-0 panel-safe rounded-xl",
          "left-2 right-2 top-2 bottom-2 h-auto max-h-[calc(100dvh-1rem)] w-auto max-w-none translate-x-0 translate-y-0",
          "md:left-1/2 md:right-auto md:top-1/2 md:bottom-auto md:h-auto md:max-h-[90vh] md:w-[min(920px,95vw)] md:max-w-[920px] md:-translate-x-1/2 md:-translate-y-1/2"
        )}
        aria-describedby={undefined}
      >
        <DialogHeader className="shrink-0 border-b px-4 py-4 text-left sm:px-6">
          <DialogTitle>Observation filters</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">Funnel</h3>
              {facetsLoading ? (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  Updating options…
                </span>
              ) : null}
            </div>
            {facetsError ? (
              <p className="text-sm font-semibold text-warning-foreground">{facetsError}</p>
            ) : null}
            <div className="flex flex-wrap items-end gap-3">
              {FUNNEL_DRAFT_KEYS.map((key) => (
                <MultiSelectFilter
                  key={key}
                  label={FUNNEL_LABEL_BY_KEY[key]}
                  values={draft[key]}
                  options={optionsByKey[key]}
                  disabled={disabled}
                  loading={facetsLoading}
                  onChange={(next) => setFunnel(key, next)}
                />
              ))}
            </div>
          </section>

          <section className="space-y-3 border-t pt-4">
            <h3 className="text-sm font-semibold text-foreground">Advanced</h3>
            <div className="flex flex-wrap items-end gap-3">
              <Field id="proposalId" label="Proposal ID">
                <Input
                  id="proposalId"
                  value={draft.proposalId}
                  disabled={disabled}
                  placeholder="e.g. 10002"
                  className="min-w-[140px]"
                  onChange={(e) => setScalar("proposalId", e.target.value)}
                />
              </Field>
              <Field id="obsId" label="Obs ID">
                <Input
                  id="obsId"
                  value={draft.obsId}
                  disabled={disabled}
                  className="min-w-[160px]"
                  onChange={(e) => setScalar("obsId", e.target.value)}
                />
              </Field>
              <Field id="productId" label="Product ID">
                <Input
                  id="productId"
                  value={draft.productId}
                  disabled={disabled}
                  className="min-w-[160px]"
                  onChange={(e) => setScalar("productId", e.target.value)}
                />
              </Field>
              <Field id="publisherId" label="Publisher ID">
                <Input
                  id="publisherId"
                  value={draft.publisherId}
                  disabled={disabled}
                  className="min-w-[200px]"
                  onChange={(e) => setScalar("publisherId", e.target.value)}
                />
              </Field>
              <Field id="targetName" label="Target">
                <Input
                  id="targetName"
                  value={draft.targetName}
                  disabled={disabled}
                  placeholder="contains…"
                  className="min-w-[140px]"
                  onChange={(e) => setScalar("targetName", e.target.value)}
                />
              </Field>
              <Field id="piName" label="P.I.">
                <Input
                  id="piName"
                  value={draft.piName}
                  disabled={disabled}
                  placeholder="contains…"
                  className="min-w-[140px]"
                  onChange={(e) => setScalar("piName", e.target.value)}
                />
              </Field>
              <Field id="algorithmName" label="Algorithm">
                <Input
                  id="algorithmName"
                  value={draft.algorithmName}
                  disabled={disabled}
                  className="min-w-[140px]"
                  onChange={(e) => setScalar("algorithmName", e.target.value)}
                />
              </Field>
              <Field id="provenanceName" label="Provenance">
                <Input
                  id="provenanceName"
                  value={draft.provenanceName}
                  disabled={disabled}
                  className="min-w-[140px]"
                  onChange={(e) => setScalar("provenanceName", e.target.value)}
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <Field id="raMin" label="RA min">
                <Input
                  id="raMin"
                  type="number"
                  step="any"
                  value={draft.raMin}
                  disabled={disabled}
                  className="w-[110px]"
                  onChange={(e) => setScalar("raMin", e.target.value)}
                />
              </Field>
              <Field id="raMax" label="RA max">
                <Input
                  id="raMax"
                  type="number"
                  step="any"
                  value={draft.raMax}
                  disabled={disabled}
                  className="w-[110px]"
                  onChange={(e) => setScalar("raMax", e.target.value)}
                />
              </Field>
              <Field id="decMin" label="Dec min">
                <Input
                  id="decMin"
                  type="number"
                  step="any"
                  value={draft.decMin}
                  disabled={disabled}
                  className="w-[110px]"
                  onChange={(e) => setScalar("decMin", e.target.value)}
                />
              </Field>
              <Field id="decMax" label="Dec max">
                <Input
                  id="decMax"
                  type="number"
                  step="any"
                  value={draft.decMax}
                  disabled={disabled}
                  className="w-[110px]"
                  onChange={(e) => setScalar("decMax", e.target.value)}
                />
              </Field>
              <Field id="startDateMin" label="Start ≥">
                <Input
                  id="startDateMin"
                  type="date"
                  value={draft.startDateMin}
                  disabled={disabled}
                  onChange={(e) => setScalar("startDateMin", e.target.value)}
                />
              </Field>
              <Field id="startDateMax" label="Start ≤">
                <Input
                  id="startDateMax"
                  type="date"
                  value={draft.startDateMax}
                  disabled={disabled}
                  onChange={(e) => setScalar("startDateMax", e.target.value)}
                />
              </Field>
              <Field id="intTimeMin" label="Int. time min (s)">
                <Input
                  id="intTimeMin"
                  type="number"
                  step="any"
                  value={draft.intTimeMin}
                  disabled={disabled}
                  className="w-[120px]"
                  onChange={(e) => setScalar("intTimeMin", e.target.value)}
                />
              </Field>
              <Field id="intTimeMax" label="Int. time max (s)">
                <Input
                  id="intTimeMax"
                  type="number"
                  step="any"
                  value={draft.intTimeMax}
                  disabled={disabled}
                  className="w-[120px]"
                  onChange={(e) => setScalar("intTimeMax", e.target.value)}
                />
              </Field>
            </div>
          </section>
        </div>

        <DialogFooter className="shrink-0 flex-col gap-2 border-t px-4 py-4 sm:flex-row sm:justify-between sm:px-6">
          <Button
            type="button"
            variant="ghost"
            className="min-h-10 w-full sm:w-auto"
            disabled={disabled}
            onClick={() => onDraftChange({ ...EMPTY_PARAM_DRAFT })}
          >
            Clear draft
          </Button>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button
              type="button"
              variant="outline"
              className="min-h-10 flex-1 sm:flex-none"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="min-h-10 flex-1 sm:flex-none"
              disabled={disabled || !canApply}
              onClick={() => {
                onApply();
                onOpenChange(false);
              }}
            >
              Apply params
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
