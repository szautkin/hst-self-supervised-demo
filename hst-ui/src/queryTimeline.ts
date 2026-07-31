import { includeClean, type UnmarkedPolicy } from "./clusterSelection";
import type { ParamDraft } from "./paramDraft";
import {
  EMPTY_PARAM_DRAFT,
  FUNNEL_DRAFT_KEYS,
  listsEqual,
  sortedUnique,
  type FunnelDraftKey,
} from "./paramDraft";

export type QuerySnapshot = {
  id: string;
  note: string;
  include: string[];
  exclude: string[];
  unmarkedPolicy: UnmarkedPolicy;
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

export type ClusterDraftEvaluation = {
  dirty: boolean;
  canApply: boolean;
  reason: string | null;
};

let nextId = 1;

const OPTIONAL_MULTI_KEYS = FUNNEL_DRAFT_KEYS;

const OPTIONAL_STRING_KEYS = [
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

const OPTIONAL_NUMBER_KEYS = [
  "raMin",
  "raMax",
  "decMin",
  "decMax",
  "intTimeMin",
  "intTimeMax",
] as const;

export function createInitialSnapshot(): QuerySnapshot {
  return {
    id: "0",
    note: "all",
    include: [],
    exclude: [],
    unmarkedPolicy: "keep",
  };
}

function copyParamFields(
  target: QuerySnapshot,
  parts: Partial<QuerySnapshot>
): void {
  for (const key of OPTIONAL_MULTI_KEYS) {
    const v = parts[key];
    if (Array.isArray(v) && v.length > 0) target[key] = sortedUnique(v);
  }
  for (const key of OPTIONAL_STRING_KEYS) {
    const v = parts[key];
    if (typeof v === "string" && v.length > 0) target[key] = v;
  }
  for (const key of OPTIONAL_NUMBER_KEYS) {
    const v = parts[key];
    if (typeof v === "number" && Number.isFinite(v)) target[key] = v;
  }
}

export function snapshotFromParts(
  note: string,
  parts: Omit<QuerySnapshot, "id" | "note">
): QuerySnapshot {
  const id = String(nextId++);
  const snap: QuerySnapshot = {
    id,
    note,
    include: [...parts.include],
    exclude: [...parts.exclude],
    unmarkedPolicy: parts.unmarkedPolicy,
  };
  copyParamFields(snap, parts);
  return snap;
}

export function applySnapshot(
  history: QuerySnapshot[],
  index: number,
  next: QuerySnapshot
): { history: QuerySnapshot[]; index: number } {
  const truncated = history.slice(0, index + 1);
  return {
    history: [...truncated, next],
    index: truncated.length,
  };
}

export function goBack(index: number): number {
  return Math.max(0, index - 1);
}

export function goForward(historyLength: number, index: number): number {
  return Math.min(historyLength - 1, index + 1);
}

export function uniqueSorted(values: Iterable<string>): string[] {
  return Array.from(new Set(values)).sort();
}

export function noteForClusters(
  include: string[],
  exclude: string[],
  policy: UnmarkedPolicy
): string {
  const bits: string[] = [policy];
  if (include.length > 0) bits.push(`include ${include.join(",")}`);
  if (exclude.length > 0) bits.push(`exclude ${exclude.join(",")}`);
  if (include.length === 0 && exclude.length === 0) bits.push("clusters");
  return bits.join(" · ");
}

export function noteForParams(parts: Partial<QuerySnapshot>): string {
  const bits: string[] = [];
  for (const key of OPTIONAL_MULTI_KEYS) {
    const v = parts[key];
    if (v?.length) bits.push(`${key}=${sortedUnique(v).join(",")}`);
  }
  for (const key of OPTIONAL_STRING_KEYS) {
    const v = parts[key];
    if (v) bits.push(`${key}=${v}`);
  }
  for (const key of OPTIONAL_NUMBER_KEYS) {
    const v = parts[key];
    if (typeof v === "number") bits.push(`${key}=${v}`);
  }
  return bits.length > 0 ? bits.join(" · ") : "params";
}

export function draftsDifferFromApplied(
  applied: QuerySnapshot,
  draftInclude: Set<string>,
  draftExclude: Set<string>,
  draftPolicy: UnmarkedPolicy
): boolean {
  const include = uniqueSorted(draftInclude);
  const exclude = uniqueSorted(draftExclude);
  return (
    include.join(",") !== applied.include.join(",") ||
    exclude.join(",") !== applied.exclude.join(",") ||
    draftPolicy !== applied.unmarkedPolicy
  );
}

/** Single Apply predicate: dirty + drop-mode empty-include block. */
export function evaluateClusterDraft(
  applied: QuerySnapshot,
  draftInclude: Set<string>,
  draftExclude: Set<string>,
  draftPolicy: UnmarkedPolicy
): ClusterDraftEvaluation {
  const dirty = draftsDifferFromApplied(applied, draftInclude, draftExclude, draftPolicy);
  const dropEmpty =
    draftPolicy === "drop" && includeClean(draftInclude, draftExclude).length === 0;
  const reason =
    dirty && dropEmpty ? "Drop mode needs at least one included cluster." : null;
  return {
    dirty,
    canApply: dirty && !dropEmpty,
    reason,
  };
}

function paramsFromApplied(applied: QuerySnapshot): Partial<QuerySnapshot> {
  const out: Partial<QuerySnapshot> = {};
  copyParamFields(out as QuerySnapshot, applied);
  return out;
}

/** Merge draft cluster selection + policy into a new funnel step. */
export function nextClusterSnapshot(
  applied: QuerySnapshot,
  draftInclude: Set<string>,
  draftExclude: Set<string>,
  draftPolicy: UnmarkedPolicy
): QuerySnapshot | null {
  const evalResult = evaluateClusterDraft(applied, draftInclude, draftExclude, draftPolicy);
  if (!evalResult.canApply) return null;

  const include = uniqueSorted(draftInclude);
  const exclude = uniqueSorted(draftExclude);

  return snapshotFromParts(noteForClusters(include, exclude, draftPolicy), {
    include,
    exclude,
    unmarkedPolicy: draftPolicy,
    ...paramsFromApplied(applied),
  });
}

function parseOptionalNumber(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

export function paramDraftToParts(draft: ParamDraft): Partial<QuerySnapshot> {
  const parts: Partial<QuerySnapshot> = {};
  for (const key of FUNNEL_DRAFT_KEYS) {
    const list = sortedUnique(draft[key]);
    if (list.length > 0) parts[key] = list;
  }
  const strMap: Array<[keyof ParamDraft, (typeof OPTIONAL_STRING_KEYS)[number]]> = [
    ["proposalId", "proposalId"],
    ["algorithmName", "algorithmName"],
    ["provenanceName", "provenanceName"],
    ["obsId", "obsId"],
    ["publisherId", "publisherId"],
    ["productId", "productId"],
    ["targetName", "targetName"],
    ["piName", "piName"],
    ["startDateMin", "startDateMin"],
    ["startDateMax", "startDateMax"],
  ];
  for (const [draftKey, snapKey] of strMap) {
    const v = (draft[draftKey] as string).trim();
    if (v) parts[snapKey] = v;
  }
  const numMap: Array<[keyof ParamDraft, (typeof OPTIONAL_NUMBER_KEYS)[number]]> = [
    ["raMin", "raMin"],
    ["raMax", "raMax"],
    ["decMin", "decMin"],
    ["decMax", "decMax"],
    ["intTimeMin", "intTimeMin"],
    ["intTimeMax", "intTimeMax"],
  ];
  for (const [draftKey, snapKey] of numMap) {
    const n = parseOptionalNumber(draft[draftKey] as string);
    if (n != null) parts[snapKey] = n;
  }
  return parts;
}

export function snapshotToParamDraft(snap: QuerySnapshot): ParamDraft {
  const multi = (key: FunnelDraftKey): string[] =>
    Array.isArray(snap[key]) ? sortedUnique(snap[key]!) : [];
  return {
    ...EMPTY_PARAM_DRAFT,
    instrument: multi("instrument"),
    filter: multi("filter"),
    calLev: multi("calLev"),
    dataType: multi("dataType"),
    obsType: multi("obsType"),
    proposalId: snap.proposalId ?? "",
    algorithmName: snap.algorithmName ?? "",
    provenanceName: snap.provenanceName ?? "",
    obsId: snap.obsId ?? "",
    publisherId: snap.publisherId ?? "",
    productId: snap.productId ?? "",
    targetName: snap.targetName ?? "",
    piName: snap.piName ?? "",
    raMin: snap.raMin != null ? String(snap.raMin) : "",
    raMax: snap.raMax != null ? String(snap.raMax) : "",
    decMin: snap.decMin != null ? String(snap.decMin) : "",
    decMax: snap.decMax != null ? String(snap.decMax) : "",
    startDateMin: snap.startDateMin ?? "",
    startDateMax: snap.startDateMax ?? "",
    intTimeMin: snap.intTimeMin != null ? String(snap.intTimeMin) : "",
    intTimeMax: snap.intTimeMax != null ? String(snap.intTimeMax) : "",
  };
}

function paramsEqual(a: Partial<QuerySnapshot>, b: Partial<QuerySnapshot>): boolean {
  for (const key of OPTIONAL_MULTI_KEYS) {
    if (!listsEqual(a[key], b[key])) return false;
  }
  for (const key of OPTIONAL_STRING_KEYS) {
    if ((a[key] ?? undefined) !== (b[key] ?? undefined)) return false;
  }
  for (const key of OPTIONAL_NUMBER_KEYS) {
    if ((a[key] ?? undefined) !== (b[key] ?? undefined)) return false;
  }
  return true;
}

export function nextParamSnapshot(
  applied: QuerySnapshot,
  draft: ParamDraft
): QuerySnapshot | null {
  const parts = paramDraftToParts(draft);
  const appliedParts = paramsFromApplied(applied);
  if (paramsEqual(parts, appliedParts)) return null;

  return snapshotFromParts(noteForParams(parts), {
    include: applied.include,
    exclude: applied.exclude,
    unmarkedPolicy: applied.unmarkedPolicy,
    ...parts,
  });
}

export function filtersFromSnapshot(snap: QuerySnapshot) {
  return {
    include: snap.include,
    exclude: snap.exclude,
    unmarkedPolicy: snap.unmarkedPolicy,
    ...paramsFromApplied(snap),
  };
}
