import { shareText } from "./copy";

const envSiteUrl =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_SITE_URL
    ? String(import.meta.env.VITE_SITE_URL)
    : "";

/** Canonical public site URL (override with VITE_SITE_URL). */
export const SITE_URL = (envSiteUrl || "https://hst-mpp.testapp.ca/").replace(/\/?$/, "/");

export const paperModelGithubUrl = "https://github.com/hossteim/HST-Self-Supervised";
export const demoGithubUrl = "https://github.com/szautkin/hst-self-supervised-demo";

/** Canadian Astronomy Data Centre / CANFAR services used for HST archive access. */
export const canfarUrl = "https://www.canfar.net/en/";
export const cadcUrl = "https://www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/";

export const ogImageUrl = `${SITE_URL}og-image.png`;
export const logoPublicPath = "/logo.png";

export function twitterShareUrl(url: string = SITE_URL, text: string = shareText): string {
  const params = new URLSearchParams({ url, text });
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

export function linkedInShareUrl(url: string = SITE_URL): string {
  const params = new URLSearchParams({ url });
  return `https://www.linkedin.com/sharing/view/share-offsite/?${params.toString()}`;
}
