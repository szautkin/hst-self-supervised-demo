import type { ImageLinksItem, LinkResolveStatus } from "./linkTypes";

export type RowLinkState = {
  status: LinkResolveStatus | "loading";
  message?: string;
};

export type ResolveWorkerProgressMsg = {
  type: "progress";
  requestId: number;
  items: ImageLinksItem[];
};

export type ResolveWorkerDoneMsg = {
  type: "done";
  requestId: number;
  items: ImageLinksItem[];
};

export type ResolveWorkerErrorMsg = {
  type: "error";
  requestId: number;
  message: string;
};

export type ResolveWorkerResponse =
  | ResolveWorkerProgressMsg
  | ResolveWorkerDoneMsg
  | ResolveWorkerErrorMsg;

export type ApplyResolveResult = {
  linkState: Record<string, RowLinkState>;
  /** Publisher ids that received a successful item (for merging into rows). */
  items: ImageLinksItem[];
  resolving: boolean;
};

function applyItemStatus(
  next: Record<string, RowLinkState>,
  item: ImageLinksItem
): void {
  next[item.publisherId] = {
    status: item.status,
    ...(item.message ? { message: item.message } : {}),
  };
}

/**
 * Pure merge of a worker response into linkState.
 * Stale requestIds are ignored.
 * - progress: merge returned items only; leave others loading; resolving stays true
 * - done: fail-close any still-loading / missing requested ids; resolving false
 * - error: mark all requested ids as error
 */
export function applyResolveWorkerMessage(
  prev: Record<string, RowLinkState>,
  msg: ResolveWorkerResponse,
  currentRequestId: number,
  requestedIds: string[]
): ApplyResolveResult | null {
  if (msg.requestId !== currentRequestId) return null;

  if (msg.type === "error") {
    const next: Record<string, RowLinkState> = { ...prev };
    for (const id of requestedIds) {
      next[id] = { status: "error", message: msg.message };
    }
    return { linkState: next, items: [], resolving: false };
  }

  if (msg.type === "progress") {
    const next: Record<string, RowLinkState> = { ...prev };
    for (const item of msg.items) {
      applyItemStatus(next, item);
    }
    return { linkState: next, items: msg.items, resolving: true };
  }

  // done: merge any final items, then fail-close still-loading / missing
  const byId = new Map(msg.items.map((item) => [item.publisherId, item]));
  const next: Record<string, RowLinkState> = { ...prev };
  for (const id of requestedIds) {
    const item = byId.get(id);
    if (item) {
      applyItemStatus(next, item);
      continue;
    }
    const cur = next[id];
    if (!cur || cur.status === "loading") {
      next[id] = { status: "error", message: "Missing from resolve response" };
    }
  }
  return { linkState: next, items: msg.items, resolving: false };
}

export function loadingLinkState(ids: string[]): Record<string, RowLinkState> {
  const loadingState: Record<string, RowLinkState> = {};
  for (const id of ids) loadingState[id] = { status: "loading" };
  return loadingState;
}

export function errorLinkState(
  ids: string[],
  message: string
): Record<string, RowLinkState> {
  const state: Record<string, RowLinkState> = {};
  for (const id of ids) state[id] = { status: "error", message };
  return state;
}
