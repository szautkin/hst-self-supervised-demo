import { mjdToIsoDate } from "./mjd";

export function formatEmpty(value: unknown): string {
  if (value == null || value === "") return "—";
  return String(value);
}

/** Decimal degrees → sexagesimal hours for RA. */
export function formatRa(raDeg: number | null | undefined): string {
  if (raDeg == null || !Number.isFinite(raDeg)) return "—";
  let hours = (raDeg / 15) % 24;
  if (hours < 0) hours += 24;
  const h = Math.floor(hours);
  const minFloat = (hours - h) * 60;
  const m = Math.floor(minFloat);
  const s = (minFloat - m) * 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

/** Decimal degrees → ±DD:MM:SS for Dec. */
export function formatDec(decDeg: number | null | undefined): string {
  if (decDeg == null || !Number.isFinite(decDeg)) return "—";
  const sign = decDeg < 0 ? "-" : "+";
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const minFloat = (abs - d) * 60;
  const m = Math.floor(minFloat);
  const s = (minFloat - m) * 60;
  return `${sign}${String(d).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s.toFixed(0).padStart(2, "0")}`;
}

export function formatRaDec(
  ra: number | null | undefined,
  dec: number | null | undefined
): string {
  if (ra == null && dec == null) return "—";
  return `${formatRa(ra)} / ${formatDec(dec)}`;
}

export function formatMjdDate(mjd: number | null | undefined): string {
  if (mjd == null || !Number.isFinite(Number(mjd))) return "—";
  return mjdToIsoDate(Number(mjd));
}

export function formatIntTime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(Number(seconds))) return "—";
  const n = Number(seconds);
  if (n >= 3600) return `${(n / 3600).toFixed(n % 3600 === 0 ? 0 : 2)} h`;
  if (n >= 60) return `${(n / 60).toFixed(n % 60 === 0 ? 0 : 1)} min`;
  return `${n} s`;
}

export function formatYesNo(value: unknown): string {
  if (value == null || value === "") return "—";
  if (value === true || value === 1 || value === "1") return "Yes";
  if (value === false || value === 0 || value === "0") return "No";
  return String(value);
}

/** Format a detail-dialog meta value by column key. */
export function formatObservationField(key: string, value: unknown): string {
  if (value == null || value === "") return "—";
  switch (key) {
    case "ra":
      return formatRa(Number(value));
    case "dec":
      return formatDec(Number(value));
    case "start_date":
    case "end_date":
      return formatMjdDate(Number(value));
    case "int_time":
      return formatIntTime(Number(value));
    case "moving_target":
    case "target_standard":
      return formatYesNo(value);
    default:
      return String(value);
  }
}

/** Map DB collection column → ObservationFilters / ParamDraft camelCase key. */
export const COLLECTION_PARAM_KEYS: Record<string, string> = {
  instrument: "instrument",
  filter: "filter",
  cal_lev: "calLev",
  data_type: "dataType",
  obs_type: "obsType",
  algorithm_name: "algorithmName",
  provenance_name: "provenanceName",
};

export const COLLECTION_LABELS: Record<string, string> = {
  instrument: "Instrument",
  filter: "Filter",
  cal_lev: "Cal. Lev.",
  data_type: "Data Type",
  obs_type: "Obs. Type",
  algorithm_name: "Algorithm",
  provenance_name: "Provenance",
};

export function collectionColumnToParamKey(column: string): string | null {
  return COLLECTION_PARAM_KEYS[column] ?? null;
}

export function collectionColumnLabel(column: string): string {
  return COLLECTION_LABELS[column] ?? column;
}
