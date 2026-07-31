import { isoDateToMjd, mjdToIsoDate, unixMsToMjd, mjdToUnixMs } from "../src/astroTime.js";
import {
  appendLabeledFilters,
  filtersForFunnelFacet,
  hasObservationFilters,
  normalizeFilters,
  normalizeStringList
} from "../src/observationFilters.js";

describe("astroTime", () => {
  test("round-trips unix ms via MJD", () => {
    const ms = Date.parse("2000-01-01T00:00:00.000Z");
    const mjd = unixMsToMjd(ms);
    expect(Math.abs(mjdToUnixMs(mjd) - ms)).toBeLessThan(1e-6);
  });

  test("isoDateToMjd parses UTC midnight", () => {
    const mjd = isoDateToMjd("1858-11-17");
    expect(mjd).not.toBeNull();
    expect(mjd!).toBeCloseTo(0, 5);
    expect(mjdToIsoDate(mjd!)).toBe("1858-11-17");
  });
});

describe("observationFilters", () => {
  test("normalizeStringList handles comma and arrays", () => {
    expect(normalizeStringList("ACS/WFC, WFC3/UVIS")).toEqual(["ACS/WFC", "WFC3/UVIS"]);
    expect(normalizeStringList(["F435W", "F606W,F814W"])).toEqual(["F435W", "F606W", "F814W"]);
  });

  test("normalize trims multi funnel fields and drops empties", () => {
    expect(
      normalizeFilters({
        instrument: ["  ACS/WFC ", ""],
        proposalId: " ",
        filter: ["F814W"]
      })
    ).toEqual({ instrument: ["ACS/WFC"], filter: ["F814W"] });
  });

  test("normalize accepts comma-separated funnel strings via list helper path", () => {
    expect(normalizeFilters({ instrument: "ACS/WFC,WFC3/UVIS" as unknown as string[] })).toEqual({
      instrument: ["ACS/WFC", "WFC3/UVIS"]
    });
  });

  test("appendLabeledFilters builds IN for multi and range clauses", () => {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    appendLabeledFilters(
      clauses,
      args,
      {
        instrument: ["ACS/WFC", "WFC3/UVIS"],
        calLev: ["3"],
        dataType: ["image"],
        targetName: "NGC",
        raMin: 10,
        raMax: 20,
        startDateMin: "2000-01-01",
        startDateMax: "2000-01-02"
      },
      "lo."
    );

    expect(clauses).toEqual(
      expect.arrayContaining([
        "lo.instrument IN (?,?)",
        "lo.cal_lev = ?",
        "lo.data_type = ?",
        "LOWER(lo.target_name) LIKE ?",
        "lo.ra >= ?",
        "lo.ra <= ?",
        "lo.start_date >= ?",
        "lo.start_date < ?"
      ])
    );
    expect(args).toContain("ACS/WFC");
    expect(args).toContain("WFC3/UVIS");
    expect(args).toContain("3");
    expect(args).toContain("image");
    expect(args).toContain("%ngc%");
  });

  test("filtersForFunnelFacet keeps only upstream funnel fields", () => {
    const scoped = filtersForFunnelFacet(
      {
        instrument: ["ACS/WFC"],
        filter: ["F435W"],
        calLev: ["3"],
        proposalId: "10002"
      },
      "filter"
    );
    expect(scoped.instrument).toEqual(["ACS/WFC"]);
    expect(scoped.proposalId).toBe("10002");
    expect(scoped.filter).toBeUndefined();
    expect(scoped.calLev).toBeUndefined();
  });

  test("hasObservationFilters", () => {
    expect(hasObservationFilters({})).toBe(false);
    expect(hasObservationFilters({ instrument: ["ACS/WFC"] })).toBe(true);
  });
});
