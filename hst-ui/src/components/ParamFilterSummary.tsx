import { Filter, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  FUNNEL_DRAFT_KEYS,
  FUNNEL_LABEL_BY_KEY,
  type ParamDraft,
} from "@/paramDraft";
import { snapshotToParamDraft, type QuerySnapshot } from "@/queryTimeline";

type Chip = {
  id: string;
  label: string;
  remove: (draft: ParamDraft) => ParamDraft;
};

function buildChips(applied: QuerySnapshot): Chip[] {
  const draft = snapshotToParamDraft(applied);
  const chips: Chip[] = [];

  for (const key of FUNNEL_DRAFT_KEYS) {
    for (const value of draft[key]) {
      chips.push({
        id: `${key}:${value}`,
        label: `${FUNNEL_LABEL_BY_KEY[key]}: ${value}`,
        remove: (d) => ({
          ...d,
          [key]: d[key].filter((v) => v !== value),
        }),
      });
    }
  }

  const scalar: Array<[keyof ParamDraft, string]> = [
    ["proposalId", "Proposal"],
    ["obsId", "Obs ID"],
    ["productId", "Product"],
    ["publisherId", "Publisher"],
    ["targetName", "Target"],
    ["piName", "P.I."],
    ["algorithmName", "Algorithm"],
    ["provenanceName", "Provenance"],
    ["raMin", "RA ≥"],
    ["raMax", "RA ≤"],
    ["decMin", "Dec ≥"],
    ["decMax", "Dec ≤"],
    ["startDateMin", "Start ≥"],
    ["startDateMax", "Start ≤"],
    ["intTimeMin", "Int ≥"],
    ["intTimeMax", "Int ≤"],
  ];
  for (const [key, label] of scalar) {
    const value = draft[key];
    if (typeof value !== "string" || !value.trim()) continue;
    chips.push({
      id: `${key}:${value}`,
      label: `${label}: ${value}`,
      remove: (d) => ({ ...d, [key]: "" }),
    });
  }

  return chips;
}

type Props = {
  applied: QuerySnapshot;
  disabled?: boolean;
  onOpen: () => void;
  onApplyDraft: (draft: ParamDraft) => void;
  onClear: () => void;
};

export function ParamFilterSummary({
  applied,
  disabled,
  onOpen,
  onApplyDraft,
  onClear,
}: Props) {
  const chips = buildChips(applied);
  const hasParams = chips.length > 0;

  const dismiss = (chip: Chip) => {
    const draft = chip.remove(snapshotToParamDraft(applied));
    onApplyDraft(draft);
  };

  return (
    <div className="mb-4 space-y-2 border-b pb-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={onOpen} disabled={disabled}>
          <Filter />
          Filters
          {hasParams ? (
            <Badge variant="secondary" className="ml-1">
              {chips.length}
            </Badge>
          ) : null}
        </Button>
        {hasParams ? (
          <Button type="button" variant="ghost" onClick={onClear} disabled={disabled}>
            Clear params
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground">No param filters applied</span>
        )}
      </div>
      {hasParams ? (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <Badge key={chip.id} variant="secondary" className="gap-1 pr-1 font-normal">
              <span className="max-w-[220px] truncate">{chip.label}</span>
              <button
                type="button"
                className="rounded-sm p-0.5 hover:bg-muted disabled:opacity-50"
                aria-label={`Remove ${chip.label}`}
                disabled={disabled}
                onClick={() => dismiss(chip)}
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
