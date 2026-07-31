import { apiUrl } from "@/apiBase";

export async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), init);
  if (!res.ok) throw new Error(await res.text());
  return (await res.json()) as T;
}
