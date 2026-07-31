import type { ObservationFilters } from "./types.js";
import { isoDateToMjd } from "./astroTime.js";

/** Funnel multi-select fields (priority order for cascading facets). */
export const FUNNEL_FILTER_COLUMNS: Array<{ key: keyof ObservationFilters; column: string }> = [
  { key: "instrument", column: "instrument" },
  { key: "filter", column: "filter" },
  { key: "calLev", column: "cal_lev" },
  { key: "dataType", column: "data_type" },
  { key: "obsType", column: "obs_type" }
];

export const FUNNEL_DB_COLUMNS = FUNNEL_FILTER_COLUMNS.map((f) => f.column);

/** Allowlisted labeled_observations columns for scalar exact equality filters. */
export const SCALAR_EXACT_FILTER_COLUMNS: Record<string, string> = {
  algorithmName: "algorithm_name",
  provenanceName: "provenance_name",
  proposalId: "proposal_id",
  obsId: "obs_id",
  publisherId: "publisher_id",
  productId: "product_id"
};

function trimStr(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const t = value.trim();
  return t.length > 0 ? t : undefined;
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/** Normalize string | string[] | comma-separated into a deduped non-empty string[]. */
export function normalizeStringList(value: unknown): string[] {
  const raw: string[] = [];
  if (typeof value === "string") {
    raw.push(...value.split(","));
  } else if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === "string") raw.push(...item.split(","));
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw) {
    const t = part.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

export function normalizeFilters(filters?: ObservationFilters): ObservationFilters {
  const out: ObservationFilters = {};
  if (!filters) return out;

  for (const { key } of FUNNEL_FILTER_COLUMNS) {
    const list = normalizeStringList(filters[key]);
    if (list.length > 0) (out as Record<string, string[]>)[key] = list;
  }

  for (const key of Object.keys(SCALAR_EXACT_FILTER_COLUMNS) as Array<keyof ObservationFilters>) {
    const v = trimStr(filters[key] as string | undefined);
    if (v) (out as Record<string, string>)[key] = v;
  }

  const targetName = trimStr(filters.targetName);
  if (targetName) out.targetName = targetName;
  const piName = trimStr(filters.piName);
  if (piName) out.piName = piName;

  const raMin = toFiniteNumber(filters.raMin);
  const raMax = toFiniteNumber(filters.raMax);
  const decMin = toFiniteNumber(filters.decMin);
  const decMax = toFiniteNumber(filters.decMax);
  const intTimeMin = toFiniteNumber(filters.intTimeMin);
  const intTimeMax = toFiniteNumber(filters.intTimeMax);
  if (raMin != null) out.raMin = raMin;
  if (raMax != null) out.raMax = raMax;
  if (decMin != null) out.decMin = decMin;
  if (decMax != null) out.decMax = decMax;
  if (intTimeMin != null) out.intTimeMin = intTimeMin;
  if (intTimeMax != null) out.intTimeMax = intTimeMax;

  const startDateMin = trimStr(filters.startDateMin);
  const startDateMax = trimStr(filters.startDateMax);
  if (startDateMin && isoDateToMjd(startDateMin) != null) out.startDateMin = startDateMin;
  if (startDateMax && isoDateToMjd(startDateMax) != null) out.startDateMax = startDateMax;

  return out;
}

export function hasObservationFilters(filters?: ObservationFilters): boolean {
  return Object.keys(normalizeFilters(filters)).length > 0;
}

/**
 * Filters for faceting column `facetColumn`: all non-funnel filters plus
 * funnel selections strictly above that column in funnel priority.
 */
export function filtersForFunnelFacet(
  filters: ObservationFilters | undefined,
  facetColumn: string
): ObservationFilters {
  const f = normalizeFilters(filters);
  const idx = FUNNEL_DB_COLUMNS.indexOf(facetColumn);
  if (idx < 0) {
    // Unknown column: apply everything except nothing special
    return f;
  }
  const out: ObservationFilters = { ...f };
  for (let i = idx; i < FUNNEL_FILTER_COLUMNS.length; i++) {
    delete out[FUNNEL_FILTER_COLUMNS[i]!.key];
  }
  return out;
}

function pushInClause(
  clauses: string[],
  args: Array<string | number>,
  columnSql: string,
  values: string[]
): void {
  if (values.length === 0) return;
  if (values.length === 1) {
    clauses.push(`${columnSql} = ?`);
    args.push(values[0]!);
    return;
  }
  const placeholders = values.map(() => "?").join(",");
  clauses.push(`${columnSql} IN (${placeholders})`);
  args.push(...values);
}

/**
 * Append AND clauses for labeled_observations.
 * @param prefix table alias with dot, e.g. "lo.", or "" for unqualified.
 */
export function appendLabeledFilters(
  clauses: string[],
  args: Array<string | number>,
  filters?: ObservationFilters,
  prefix = ""
): void {
  const f = normalizeFilters(filters);
  const col = (name: string) => `${prefix}${name}`;

  for (const { key, column } of FUNNEL_FILTER_COLUMNS) {
    const values = f[key] as string[] | undefined;
    if (values?.length) pushInClause(clauses, args, col(column), values);
  }

  for (const [filterKey, column] of Object.entries(SCALAR_EXACT_FILTER_COLUMNS)) {
    const value = (f as Record<string, string | undefined>)[filterKey];
    if (!value) continue;
    clauses.push(`${col(column)} = ?`);
    args.push(value);
  }

  if (f.targetName) {
    clauses.push(`LOWER(${col("target_name")}) LIKE ?`);
    args.push(`%${f.targetName.toLowerCase()}%`);
  }
  if (f.piName) {
    clauses.push(`LOWER(${col("pi_name")}) LIKE ?`);
    args.push(`%${f.piName.toLowerCase()}%`);
  }

  if (f.raMin != null) {
    clauses.push(`${col("ra")} >= ?`);
    args.push(f.raMin);
  }
  if (f.raMax != null) {
    clauses.push(`${col("ra")} <= ?`);
    args.push(f.raMax);
  }
  if (f.decMin != null) {
    clauses.push(`${col("dec")} >= ?`);
    args.push(f.decMin);
  }
  if (f.decMax != null) {
    clauses.push(`${col("dec")} <= ?`);
    args.push(f.decMax);
  }
  if (f.intTimeMin != null) {
    clauses.push(`${col("int_time")} >= ?`);
    args.push(f.intTimeMin);
  }
  if (f.intTimeMax != null) {
    clauses.push(`${col("int_time")} <= ?`);
    args.push(f.intTimeMax);
  }

  if (f.startDateMin) {
    const mjd = isoDateToMjd(f.startDateMin);
    if (mjd != null) {
      clauses.push(`${col("start_date")} >= ?`);
      args.push(mjd);
    }
  }
  if (f.startDateMax) {
    const mjd = isoDateToMjd(f.startDateMax);
    if (mjd != null) {
      clauses.push(`${col("start_date")} < ?`);
      args.push(mjd + 1);
    }
  }
}

export function appendLegacyFilters(
  clauses: string[],
  args: Array<string | number>,
  filters?: ObservationFilters
): void {
  const f = normalizeFilters(filters);
  if (f.instrument?.length) {
    pushInClause(clauses, args, "r.instrument_name", f.instrument);
  }
  if (f.proposalId) {
    clauses.push("r.proposal_id = ?");
    args.push(f.proposalId);
  }
  if (f.obsId) {
    clauses.push("r.obs_id = ?");
    args.push(f.obsId);
  }
  if (f.publisherId) {
    clauses.push("r.publisher_id = ?");
    args.push(f.publisherId);
  }
  if (f.targetName) {
    clauses.push("LOWER(r.target_name) LIKE ?");
    args.push(`%${f.targetName.toLowerCase()}%`);
  }
}
