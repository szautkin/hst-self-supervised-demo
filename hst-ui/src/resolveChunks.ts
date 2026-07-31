/** Split ids into ordered chunks (used by resolve-links worker). */
export function chunkIds(ids: string[], size: number): string[][] {
  const chunkSize = Math.max(1, size);
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    out.push(ids.slice(i, i + chunkSize));
  }
  return out;
}
