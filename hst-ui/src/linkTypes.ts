export type HstImageLink = {
  url: string;
  semantics: string | null;
  contentType: string | null;
  description: string | null;
  contentLength: number | null;
};

export type LinkResolveStatus = "ready" | "empty" | "error";

export type ImageLinksItem = {
  publisherId: string;
  status: LinkResolveStatus;
  message?: string;
  imageLinks: HstImageLink[];
  imageUrls: string[];
  thumbnailUrl: string | null;
  previewUrl: string | null;
  fitsUrl: string | null;
  packageUrl: string | null;
  fromCache: boolean;
};

export type ResolveLinksBatchResp = {
  items: ImageLinksItem[];
};
