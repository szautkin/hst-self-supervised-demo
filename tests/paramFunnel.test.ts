import { pruneInvalidFunnelSelections } from "../hst-ui/src/paramFunnel";
import { EMPTY_PARAM_DRAFT } from "../hst-ui/src/paramDraft";

describe("pruneInvalidFunnelSelections", () => {
  test("drops downstream values missing from facets", () => {
    const draft = {
      ...EMPTY_PARAM_DRAFT,
      instrument: ["ACS/WFC"],
      filter: ["F435W", "GONE"],
      calLev: ["3"],
    };
    const next = pruneInvalidFunnelSelections(draft, {
      instrument: [{ value: "ACS/WFC", count: 10 }],
      filter: [{ value: "F435W", count: 5 }],
      calLev: [{ value: "2", count: 1 }],
    });
    expect(next.filter).toEqual(["F435W"]);
    expect(next.calLev).toEqual([]);
    expect(next.instrument).toEqual(["ACS/WFC"]);
  });
});
