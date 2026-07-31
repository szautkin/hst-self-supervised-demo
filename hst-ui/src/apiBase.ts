/** Public API prefix (nginx strips /api → Express root). Empty only if you opt out. */
const viteEnv =
  typeof import.meta !== "undefined"
    ? (import.meta as ImportMeta & { env?: { VITE_API_BASE?: string } }).env
    : undefined;
export const API_BASE = String(viteEnv?.VITE_API_BASE ?? "/api").replace(/\/$/, "");

export function apiUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE}${p}`;
}
