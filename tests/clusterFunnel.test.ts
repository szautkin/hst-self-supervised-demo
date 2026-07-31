import {
  effectiveClusterFilter,
  includeClean,
  markCounts,
  partitionAllClusters,
  partitionClusterLabels,
  selectionOf,
  setSelection,
  toggleMarkSelection,
} from "../hst-ui/src/clusterSelection";
import {
  createInitialSnapshot,
  draftsDifferFromApplied,
  evaluateClusterDraft,
  nextClusterSnapshot,
  noteForClusters,
} from "../hst-ui/src/queryTimeline";

describe("selectionOf precedence", () => {
  test("exclude wins over include", () => {
    expect(selectionOf("a", new Set(["a"]), new Set(["a"]))).toBe("exclude");
  });
});

describe("setSelection", () => {
  test("include clears exclude for the label", () => {
    const next = setSelection("2", "include", new Set(["1"]), new Set(["2"]));
    expect([...next.include].sort()).toEqual(["1", "2"]);
    expect([...next.exclude]).toEqual([]);
  });

  test("exclude clears include for the label", () => {
    const next = setSelection("1", "exclude", new Set(["1", "2"]), new Set());
    expect([...next.include]).toEqual(["2"]);
    expect([...next.exclude]).toEqual(["1"]);
  });

  test("none clears both", () => {
    const next = setSelection("1", "none", new Set(["1"]), new Set(["1"]));
    expect([...next.include]).toEqual([]);
    expect([...next.exclude]).toEqual([]);
  });
});

describe("toggleMarkSelection", () => {
  test("In toggles include ↔ none", () => {
    const a = toggleMarkSelection("1", "include", new Set(), new Set());
    expect(selectionOf("1", a.include, a.exclude)).toBe("include");
    const b = toggleMarkSelection("1", "include", a.include, a.exclude);
    expect(selectionOf("1", b.include, b.exclude)).toBe("none");
  });

  test("Ex toggles exclude ↔ none", () => {
    const a = toggleMarkSelection("1", "exclude", new Set(), new Set());
    expect(selectionOf("1", a.include, a.exclude)).toBe("exclude");
    const b = toggleMarkSelection("1", "exclude", a.include, a.exclude);
    expect(selectionOf("1", b.include, b.exclude)).toBe("none");
  });

  test("In while excluded switches to include", () => {
    const next = toggleMarkSelection("1", "include", new Set(), new Set(["1"]));
    expect(selectionOf("1", next.include, next.exclude)).toBe("include");
  });

  test("Ex while included switches to exclude", () => {
    const next = toggleMarkSelection("1", "exclude", new Set(["1"]), new Set());
    expect(selectionOf("1", next.include, next.exclude)).toBe("exclude");
  });
});

describe("includeClean", () => {
  test("strips excluded from include", () => {
    expect(includeClean(["1", "2", "3"], new Set(["2"]))).toEqual(["1", "3"]);
  });
});

describe("partitionClusterLabels", () => {
  test("sections Included → Excluded → Unmarked", () => {
    const labels = ["1", "2", "3", "4"];
    const parts = partitionClusterLabels(labels, new Set(["1", "2"]), new Set(["2", "3"]));
    expect(parts.included).toEqual(["1"]);
    expect(parts.excluded).toEqual(["2", "3"]);
    expect(parts.unmarked).toEqual(["4"]);
  });

  test("section membership ignores draft until caller passes applied sets", () => {
    const labels = ["1", "2", "3"];
    const appliedInclude = new Set<string>();
    const appliedExclude = new Set<string>();
    const draftInclude = new Set(["1", "2"]);
    const draftExclude = new Set(["3"]);
    const display = partitionClusterLabels(labels, appliedInclude, appliedExclude);
    expect(display.unmarked).toEqual(["1", "2", "3"]);
    expect(display.included).toEqual([]);
    expect(selectionOf("1", draftInclude, draftExclude)).toBe("include");
    expect(selectionOf("3", draftInclude, draftExclude)).toBe("exclude");
  });
});

describe("partitionAllClusters", () => {
  test("moves non-facet labels to filteredOut before mark partition", () => {
    const catalog = ["1", "2", "3", "4"];
    const facets = ["1", "2", "4"];
    const parts = partitionAllClusters(
      catalog,
      facets,
      new Set(["1", "3"]),
      new Set(["2"])
    );
    expect(parts.filteredOut).toEqual(["3"]);
    expect(parts.included).toEqual(["1"]);
    expect(parts.excluded).toEqual(["2"]);
    expect(parts.unmarked).toEqual(["4"]);
  });

  test("applied-include cluster absent from facets lands in filteredOut", () => {
    const parts = partitionAllClusters(
      ["10", "20", "30"],
      ["10", "20"],
      new Set(["30"]),
      new Set()
    );
    expect(parts.filteredOut).toEqual(["30"]);
    expect(parts.included).toEqual([]);
    expect(parts.unmarked).toEqual(["10", "20"]);
  });

  test("empty facets when ready → entire catalog filtered out", () => {
    const parts = partitionAllClusters(["1", "2"], [], new Set(["1"]), new Set(["2"]), true);
    expect(parts.filteredOut).toEqual(["1", "2"]);
    expect(parts.included).toEqual([]);
    expect(parts.excluded).toEqual([]);
    expect(parts.unmarked).toEqual([]);
  });

  test("facets not ready → no filtered out", () => {
    const parts = partitionAllClusters(["1", "2"], [], new Set(["1"]), new Set(), false);
    expect(parts.filteredOut).toEqual([]);
    expect(parts.included).toEqual(["1"]);
    expect(parts.unmarked).toEqual(["2"]);
  });

  test("applied exclude stays in Excluded even when absent from cluster-mode facets", () => {
    // Regression: gallery facets omit excluded labels under mode=exclude.
    // Filtered out must use param-only facets, so exclude marks still partition.
    const catalog = ["10", "20", "24", "40"];
    const paramOnlyFacets = ["10", "20", "24", "40"]; // params match all
    const clusterModeFacets = ["10", "20", "40"]; // wrongly omit excluded "24"
    const appliedInclude = new Set(["40"]);
    const appliedExclude = new Set(["24"]);

    const wrong = partitionAllClusters(
      catalog,
      clusterModeFacets,
      appliedInclude,
      appliedExclude,
      true
    );
    expect(wrong.filteredOut).toContain("24");
    expect(wrong.excluded).toEqual([]);

    const right = partitionAllClusters(
      catalog,
      paramOnlyFacets,
      appliedInclude,
      appliedExclude,
      true
    );
    expect(right.excluded).toEqual(["24"]);
    expect(right.included).toEqual(["40"]);
    expect(right.filteredOut).toEqual([]);
  });
});

describe("markCounts", () => {
  test("uses catalog labels only; ignores out-of-catalog pins", () => {
    const catalog = ["1", "2", "3"];
    const draftInclude = new Set(["1", "ghost"]);
    const draftExclude = new Set(["2", "other"]);
    expect(markCounts(catalog, draftInclude, draftExclude)).toEqual({
      included: 1,
      excluded: 1,
      unmarked: 1,
    });
  });
});

describe("effectiveClusterFilter", () => {
  test("keep with no excludes → none", () => {
    expect(effectiveClusterFilter(["1"], [], "keep")).toEqual({ mode: "none" });
  });

  test("keep with excludes → exclude mode (includes are pins only)", () => {
    expect(effectiveClusterFilter(["1", "2"], ["3"], "keep")).toEqual({
      mode: "exclude",
      clusterLabels: ["3"],
    });
  });

  test("drop → include minus exclude", () => {
    expect(effectiveClusterFilter(["1", "2", "3"], ["2"], "drop")).toEqual({
      mode: "include",
      clusterLabels: ["1", "3"],
    });
  });

  test("drop with empty include → empty include mode", () => {
    expect(effectiveClusterFilter([], ["1"], "drop")).toEqual({
      mode: "include",
      clusterLabels: [],
    });
  });
});

describe("evaluateClusterDraft", () => {
  test("clean draft → not dirty, cannot apply", () => {
    const applied = createInitialSnapshot();
    const ev = evaluateClusterDraft(applied, new Set(), new Set(), "keep");
    expect(ev).toEqual({ dirty: false, canApply: false, reason: null });
  });

  test("policy-only dirty under drop with no includes → blocked", () => {
    const applied = createInitialSnapshot();
    const ev = evaluateClusterDraft(applied, new Set(), new Set(), "drop");
    expect(ev.dirty).toBe(true);
    expect(ev.canApply).toBe(false);
    expect(ev.reason).toMatch(/Drop mode/);
  });

  test("keep with excludes is applyable", () => {
    const applied = createInitialSnapshot();
    const ev = evaluateClusterDraft(applied, new Set(), new Set(["3"]), "keep");
    expect(ev.canApply).toBe(true);
    expect(ev.reason).toBeNull();
  });

  test("drop with includes is applyable", () => {
    const applied = createInitialSnapshot();
    const ev = evaluateClusterDraft(applied, new Set(["1"]), new Set(), "drop");
    expect(ev.canApply).toBe(true);
  });
});

describe("nextClusterSnapshot", () => {
  test("persists policy and marks; notes include policy", () => {
    const applied = createInitialSnapshot();
    const next = nextClusterSnapshot(applied, new Set(["1"]), new Set(["2"]), "drop");
    expect(next).not.toBeNull();
    expect(next!.include).toEqual(["1"]);
    expect(next!.exclude).toEqual(["2"]);
    expect(next!.unmarkedPolicy).toBe("drop");
    expect(next!.note).toBe(noteForClusters(["1"], ["2"], "drop"));
    expect(next!.note).toContain("drop");
  });

  test("policy-only change is applyable", () => {
    const applied = createInitialSnapshot();
    expect(nextClusterSnapshot(applied, new Set(), new Set(), "drop")).toBeNull();
    expect(
      nextClusterSnapshot({ ...applied, exclude: ["9"] }, new Set(), new Set(["9"]), "drop")
    ).toBeNull();
    const keepToDrop = nextClusterSnapshot(applied, new Set(["1"]), new Set(), "drop");
    expect(keepToDrop?.unmarkedPolicy).toBe("drop");
  });

  test("no-op when marks and policy unchanged", () => {
    const applied = {
      ...createInitialSnapshot(),
      include: ["1"],
      exclude: ["2"],
      unmarkedPolicy: "keep" as const,
    };
    expect(nextClusterSnapshot(applied, new Set(["1"]), new Set(["2"]), "keep")).toBeNull();
  });

  test("draftsDifferFromApplied detects policy delta", () => {
    const applied = createInitialSnapshot();
    expect(draftsDifferFromApplied(applied, new Set(), new Set(), "drop")).toBe(true);
    expect(draftsDifferFromApplied(applied, new Set(), new Set(), "keep")).toBe(false);
  });
});
