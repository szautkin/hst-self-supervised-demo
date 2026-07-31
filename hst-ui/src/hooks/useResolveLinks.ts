import { useCallback, useEffect, useRef, useState } from "react";
import type { HstRecord } from "@/api";
import type { ImageLinksItem } from "@/linkTypes";
import {
  applyResolveWorkerMessage,
  errorLinkState,
  loadingLinkState,
  type ResolveWorkerResponse,
  type RowLinkState,
} from "@/resolveLinkState";

export type { RowLinkState };

export function mergeResolvedRows(rows: HstRecord[], items: ImageLinksItem[]): HstRecord[] {
  const byId = new Map(items.map((item) => [item.publisherId, item]));
  return rows.map((row) => {
    const item = byId.get(row.publisherId);
    if (!item) return row;
    return {
      ...row,
      imageLinks: item.imageLinks,
      imageUrls: item.imageUrls,
      thumbnailUrl: item.thumbnailUrl,
      previewUrl: item.previewUrl,
      fitsUrl: item.fitsUrl,
      packageUrl: item.packageUrl,
    };
  });
}

export function useResolveLinks(
  setRows: React.Dispatch<React.SetStateAction<HstRecord[]>>
): {
  linkState: Record<string, RowLinkState>;
  resolvingLinks: boolean;
  kick: (items: HstRecord[]) => void;
  invalidate: () => void;
} {
  const [linkState, setLinkState] = useState<Record<string, RowLinkState>>({});
  const [resolvingLinks, setResolvingLinks] = useState(false);

  const resolveGenRef = useRef(0);
  const requestedIdsRef = useRef<string[]>([]);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    const worker = new Worker(new URL("../workers/resolveLinksWorker.ts", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<ResolveWorkerResponse>) => {
      const msg = event.data;
      if (!msg) return;
      setLinkState((prev) => {
        const result = applyResolveWorkerMessage(
          prev,
          msg,
          resolveGenRef.current,
          requestedIdsRef.current
        );
        if (!result) return prev;
        setResolvingLinks(result.resolving);
        if (result.items.length > 0) {
          setRows((rows) => mergeResolvedRows(rows, result.items));
        }
        return result.linkState;
      });
    };

    worker.onerror = () => {
      const ids = requestedIdsRef.current;
      setLinkState(errorLinkState(ids, "Link resolve worker failed"));
      setResolvingLinks(false);
    };

    return () => {
      worker.postMessage({ type: "cancel" });
      worker.terminate();
      workerRef.current = null;
    };
  }, [setRows]);

  const invalidate = useCallback(() => {
    resolveGenRef.current += 1;
    workerRef.current?.postMessage({ type: "cancel" });
  }, []);

  const kick = useCallback((items: HstRecord[]) => {
    const ids = items.map((r) => r.publisherId).filter(Boolean);
    const requestId = ++resolveGenRef.current;
    requestedIdsRef.current = ids;

    workerRef.current?.postMessage({ type: "cancel" });

    if (ids.length === 0) {
      setLinkState({});
      setResolvingLinks(false);
      return;
    }

    setLinkState(loadingLinkState(ids));
    setResolvingLinks(true);

    const worker = workerRef.current;
    if (!worker) {
      setLinkState(errorLinkState(ids, "Link resolve worker unavailable"));
      setResolvingLinks(false);
      return;
    }

    worker.postMessage({
      type: "resolve",
      requestId,
      publisherIds: ids,
      chunkSize: 6,
    });
  }, []);

  return { linkState, resolvingLinks, kick, invalidate };
}
