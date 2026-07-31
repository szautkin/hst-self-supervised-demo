import { applyResolveWorkerMessage, loadingLinkState } from "../hst-ui/src/resolveLinkState";
import type { ImageLinksItem } from "../hst-ui/src/linkTypes";
import { chunkIds } from "../hst-ui/src/resolveChunks";

function readyItem(publisherId: string, previewUrl = "x"): ImageLinksItem {
  return {
    publisherId,
    status: "ready",
    imageLinks: [],
    imageUrls: [],
    thumbnailUrl: null,
    previewUrl,
    fitsUrl: null,
    packageUrl: null,
    fromCache: true,
  };
}

describe("chunkIds", () => {
  test("splits into chunks of 6 preserving order", () => {
    const ids = Array.from({ length: 14 }, (_, i) => `id-${i}`);
    expect(chunkIds(ids, 6)).toEqual([
      ids.slice(0, 6),
      ids.slice(6, 12),
      ids.slice(12, 14),
    ]);
  });
});

describe("applyResolveWorkerMessage", () => {
  test("ignores stale requestId", () => {
    const prev = loadingLinkState(["a"]);
    const result = applyResolveWorkerMessage(
      prev,
      { type: "done", requestId: 1, items: [] },
      2,
      ["a"]
    );
    expect(result).toBeNull();
  });

  test("ignores stale progress requestId", () => {
    const prev = loadingLinkState(["a"]);
    const result = applyResolveWorkerMessage(
      prev,
      { type: "progress", requestId: 1, items: [readyItem("a")] },
      2,
      ["a"]
    );
    expect(result).toBeNull();
  });

  test("progress updates subset; others stay loading; resolving true", () => {
    const prev = loadingLinkState(["a", "b", "c"]);
    const result = applyResolveWorkerMessage(
      prev,
      { type: "progress", requestId: 1, items: [readyItem("a")] },
      1,
      ["a", "b", "c"]
    );
    expect(result).not.toBeNull();
    expect(result!.linkState.a?.status).toBe("ready");
    expect(result!.linkState.b?.status).toBe("loading");
    expect(result!.linkState.c?.status).toBe("loading");
    expect(result!.resolving).toBe(true);
    expect(result!.items).toHaveLength(1);
  });

  test("second progress merges more ids", () => {
    const prev = loadingLinkState(["a", "b", "c"]);
    const first = applyResolveWorkerMessage(
      prev,
      { type: "progress", requestId: 1, items: [readyItem("a")] },
      1,
      ["a", "b", "c"]
    )!;
    const second = applyResolveWorkerMessage(
      first.linkState,
      { type: "progress", requestId: 1, items: [readyItem("b"), readyItem("c")] },
      1,
      ["a", "b", "c"]
    )!;
    expect(second.linkState.a?.status).toBe("ready");
    expect(second.linkState.b?.status).toBe("ready");
    expect(second.linkState.c?.status).toBe("ready");
    expect(second.resolving).toBe(true);
    expect(second.items).toHaveLength(2);
  });

  test("done fail-closes remaining loading ids; resolving false", () => {
    const prev = loadingLinkState(["a", "b", "c"]);
    const afterProgress = applyResolveWorkerMessage(
      prev,
      { type: "progress", requestId: 1, items: [readyItem("a")] },
      1,
      ["a", "b", "c"]
    )!;
    const done = applyResolveWorkerMessage(
      afterProgress.linkState,
      { type: "done", requestId: 1, items: [] },
      1,
      ["a", "b", "c"]
    )!;
    expect(done.linkState.a?.status).toBe("ready");
    expect(done.linkState.b?.status).toBe("error");
    expect(done.linkState.c?.status).toBe("error");
    expect(done.resolving).toBe(false);
  });

  test("done merges items; omitted ids become error", () => {
    const prev = loadingLinkState(["a", "b"]);
    const result = applyResolveWorkerMessage(
      prev,
      {
        type: "done",
        requestId: 1,
        items: [readyItem("a")],
      },
      1,
      ["a", "b"]
    );
    expect(result).not.toBeNull();
    expect(result!.linkState.a?.status).toBe("ready");
    expect(result!.linkState.b?.status).toBe("error");
    expect(result!.resolving).toBe(false);
    expect(result!.items).toHaveLength(1);
  });

  test("error marks all requested ids", () => {
    const prev = loadingLinkState(["a", "b"]);
    const result = applyResolveWorkerMessage(
      prev,
      { type: "error", requestId: 3, message: "boom" },
      3,
      ["a", "b"]
    );
    expect(result!.linkState.a).toEqual({ status: "error", message: "boom" });
    expect(result!.linkState.b).toEqual({ status: "error", message: "boom" });
  });
});
