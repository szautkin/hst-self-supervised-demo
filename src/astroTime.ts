/** MJD / ISO helpers for observation date filters and display. */

/** Unix epoch in Modified Julian Date. */
export const MJD_UNIX_EPOCH = 40587;

export function mjdToUnixMs(mjd: number): number {
  return (mjd - MJD_UNIX_EPOCH) * 86_400_000;
}

export function unixMsToMjd(ms: number): number {
  return ms / 86_400_000 + MJD_UNIX_EPOCH;
}

/** Parse YYYY-MM-DD (UTC midnight) to MJD. Returns null if invalid. */
export function isoDateToMjd(isoDate: string): number | null {
  const trimmed = isoDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const ms = Date.parse(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(ms)) return null;
  return unixMsToMjd(ms);
}

/** Format MJD as YYYY-MM-DD (UTC). */
export function mjdToIsoDate(mjd: number): string {
  const d = new Date(mjdToUnixMs(mjd));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
