export type ParamDraft = {
  instrument: string[];
  filter: string[];
  calLev: string[];
  dataType: string[];
  obsType: string[];
  proposalId: string;
  algorithmName: string;
  provenanceName: string;
  obsId: string;
  publisherId: string;
  productId: string;
  targetName: string;
  piName: string;
  raMin: string;
  raMax: string;
  decMin: string;
  decMax: string;
  startDateMin: string;
  startDateMax: string;
  intTimeMin: string;
  intTimeMax: string;
};

export const EMPTY_PARAM_DRAFT: ParamDraft = {
  instrument: [],
  filter: [],
  calLev: [],
  dataType: [],
  obsType: [],
  proposalId: "",
  algorithmName: "",
  provenanceName: "",
  obsId: "",
  publisherId: "",
  productId: "",
  targetName: "",
  piName: "",
  raMin: "",
  raMax: "",
  decMin: "",
  decMax: "",
  startDateMin: "",
  startDateMax: "",
  intTimeMin: "",
  intTimeMax: "",
};

export const FUNNEL_DRAFT_KEYS = [
  "instrument",
  "filter",
  "calLev",
  "dataType",
  "obsType",
] as const;

export type FunnelDraftKey = (typeof FUNNEL_DRAFT_KEYS)[number];

export const FUNNEL_DB_COLUMN_BY_KEY: Record<FunnelDraftKey, string> = {
  instrument: "instrument",
  filter: "filter",
  calLev: "cal_lev",
  dataType: "data_type",
  obsType: "obs_type",
};

export const FUNNEL_LABEL_BY_KEY: Record<FunnelDraftKey, string> = {
  instrument: "Instrument",
  filter: "Filter",
  calLev: "Cal. Lev.",
  dataType: "Data Type",
  obsType: "Obs. Type",
};

export function sortedUnique(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean))).sort();
}

export function listsEqual(a: string[] | undefined, b: string[] | undefined): boolean {
  const aa = sortedUnique(a ?? []);
  const bb = sortedUnique(b ?? []);
  if (aa.length !== bb.length) return false;
  return aa.every((v, i) => v === bb[i]);
}
