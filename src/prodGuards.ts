/** Production is a read-only public API — no sync/enrich writes. */
export function adminWritesDisabled(): boolean {
  return process.env.NODE_ENV === "production";
}

export const ADMIN_WRITES_DISABLED_MESSAGE =
  "Admin write endpoints are disabled in production (read-only deploy)";
