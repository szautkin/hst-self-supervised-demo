import { getParamFacets } from "../src/db.js";

describe("getParamFacets", () => {
  test("returns funnel columns and shrinks filter list when instrument set", () => {
    const all = getParamFacets(undefined, ["instrument", "filter"]);
    expect(all.facets.instrument?.length).toBeGreaterThan(0);
    expect(all.facets.filter?.length).toBeGreaterThan(0);

    const topInstrument = all.facets.instrument![0]!.value;
    const scoped = getParamFacets({ instrument: [topInstrument] }, ["instrument", "filter"]);
    expect(scoped.facets.filter!.length).toBeGreaterThan(0);
    expect(scoped.facets.filter!.length).toBeLessThanOrEqual(all.facets.filter!.length);
    // Faceting instrument ignores instrument filter (upstream-only rule)
    expect(scoped.facets.instrument!.some((x) => x.value === topInstrument)).toBe(true);
  });
});
