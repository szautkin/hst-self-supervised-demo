import type { HstRecord } from "./api";

export type ImagePrefer = "preview" | "thumb";

export const PROPRIETARY_DATA_MESSAGE =
  "Proprietary data, please login to CADC.";

type PickOpts = {
  prefer?: ImagePrefer;
  broken?: Set<string> | ReadonlySet<string>;
};

function isUsable(
  url: string | null | undefined,
  broken?: Set<string> | ReadonlySet<string>
): url is string {
  return Boolean(url && (!broken || !broken.has(url)));
}

/** CADC / CANFAR archive hosts that often return 403 for proprietary products. */
export function isCadcAuthImageUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (
      host.endsWith("canfar.net") ||
      host.endsWith("cadc.nrc.ca") ||
      host.includes("cadc")
    ) {
      return true;
    }
  } catch {
    /* fall through */
  }
  return /canfar\.net|cadc\.nrc\.ca|mast:HST/i.test(url);
}

export function imageFailReason(url: string): "proprietary" | "unavailable" {
  return isCadcAuthImageUrl(url) ? "proprietary" : "unavailable";
}

/** Ordered image URL candidates for an observation. */
export function observationImageCandidates(
  record: Pick<HstRecord, "previewUrl" | "thumbnailUrl" | "imageUrls" | "imageLinks">,
  prefer: ImagePrefer = "preview"
): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const push = (url: string | null | undefined) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  };

  if (prefer === "thumb") {
    push(record.thumbnailUrl);
    push(record.previewUrl);
  } else {
    push(record.previewUrl);
    push(record.thumbnailUrl);
  }

  for (const link of record.imageLinks ?? []) {
    const ct = link.contentType?.toLowerCase() ?? "";
    if (ct.startsWith("image/") || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(link.url)) {
      push(link.url);
    }
  }
  for (const url of record.imageUrls ?? []) push(url);
  return urls;
}

/** After candidates are exhausted, prefer proprietary message for CADC URLs. */
export function exhaustedImageFeedback(
  record: Pick<HstRecord, "previewUrl" | "thumbnailUrl" | "imageUrls" | "imageLinks">,
  broken: Set<string> | ReadonlySet<string>,
  prefer: ImagePrefer = "preview"
): "proprietary" | "unavailable" | null {
  const candidates = observationImageCandidates(record, prefer);
  if (candidates.length === 0) return null;
  const anyLeft = candidates.some((url) => !broken.has(url));
  if (anyLeft) return null;
  if (candidates.some(isCadcAuthImageUrl)) return "proprietary";
  return "unavailable";
}

export function pickObservationImage(
  record: Pick<HstRecord, "previewUrl" | "thumbnailUrl" | "imageUrls" | "imageLinks">,
  opts: PickOpts = {}
): string | null {
  const prefer = opts.prefer ?? "preview";
  const candidates = observationImageCandidates(record, prefer);
  for (const url of candidates) {
    if (isUsable(url, opts.broken)) return url;
  }
  return null;
}
