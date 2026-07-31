/// <reference lib="webworker" />

import type { ImageLinksItem } from "../linkTypes";
import { chunkIds } from "../resolveChunks";

export type ResolveWorkerRequest =
  | { type: "resolve"; requestId: number; publisherIds: string[]; chunkSize?: number }
  | { type: "cancel" };

export type ResolveWorkerProgress = {
  type: "progress";
  requestId: number;
  items: ImageLinksItem[];
};

export type ResolveWorkerDone = {
  type: "done";
  requestId: number;
  items: ImageLinksItem[];
};

export type ResolveWorkerError = {
  type: "error";
  requestId: number;
  message: string;
};

export type ResolveWorkerResponse =
  | ResolveWorkerProgress
  | ResolveWorkerDone
  | ResolveWorkerError;

const DEFAULT_CHUNK_SIZE = 6;

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

let abortController: AbortController | null = null;

function abortInFlight(): void {
  if (abortController) {
    abortController.abort();
    abortController = null;
  }
}

ctx.onmessage = async (event: MessageEvent<ResolveWorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === "cancel") {
    abortInFlight();
    return;
  }

  if (msg.type !== "resolve") return;

  abortInFlight();
  const controller = new AbortController();
  abortController = controller;

  const { requestId, publisherIds } = msg;
  const chunkSize = msg.chunkSize ?? DEFAULT_CHUNK_SIZE;

  try {
    if (publisherIds.length === 0) {
      if (controller.signal.aborted) return;
      const out: ResolveWorkerDone = { type: "done", requestId, items: [] };
      ctx.postMessage(out);
      return;
    }

    for (const chunk of chunkIds(publisherIds, chunkSize)) {
      if (controller.signal.aborted) return;

      try {
        const apiBase = String(import.meta.env.VITE_API_BASE ?? "/api").replace(/\/$/, "");
        const res = await fetch(`${apiBase}/hst-observations/resolve-links`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publisherIds: chunk }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!res.ok) {
          // Progress what succeeded earlier; fail-close remainder via done.
          const out: ResolveWorkerDone = { type: "done", requestId, items: [] };
          ctx.postMessage(out);
          return;
        }
        const body = (await res.json()) as { items?: ImageLinksItem[] };
        if (controller.signal.aborted) return;
        const progress: ResolveWorkerProgress = {
          type: "progress",
          requestId,
          items: body.items ?? [],
        };
        ctx.postMessage(progress);
      } catch {
        if (controller.signal.aborted) return;
        const out: ResolveWorkerDone = { type: "done", requestId, items: [] };
        ctx.postMessage(out);
        return;
      }
    }

    if (controller.signal.aborted) return;
    const out: ResolveWorkerDone = { type: "done", requestId, items: [] };
    ctx.postMessage(out);
  } finally {
    if (abortController === controller) abortController = null;
  }
};
