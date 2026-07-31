/** MJD helpers mirrored from server `src/astroTime.ts` for UI display. */

export const MJD_UNIX_EPOCH = 40587;

export function mjdToUnixMs(mjd: number): number {
  return (mjd - MJD_UNIX_EPOCH) * 86_400_000;
}

export function mjdToIsoDate(mjd: number): string {
  const d = new Date(mjdToUnixMs(mjd));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
