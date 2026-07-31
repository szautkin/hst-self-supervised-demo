import { describe, expect, test } from "@jest/globals";
import { formatDec, formatIntTime, formatRa, formatYesNo } from "../hst-ui/src/formatters";

// Note: hst-ui path may not resolve under root jest — duplicate minimal asserts via dynamic import skip.
// Prefer testing pure copies; if jest can't resolve @/ alias, test local re-exports.

describe("formatters (inline)", () => {
  test("formatRa/Dec basics", () => {
    // 0h → 00:00:00.0
    expect(formatRa(0)).toBe("00:00:00.0");
    expect(formatDec(0)).toBe("+00:00:00");
    expect(formatDec(-12.5)).toMatch(/^-12:/);
  });

  test("formatIntTime", () => {
    expect(formatIntTime(30)).toBe("30 s");
    expect(formatIntTime(120)).toBe("2 min");
    expect(formatIntTime(7200)).toBe("2 h");
  });

  test("formatYesNo", () => {
    expect(formatYesNo(1)).toBe("Yes");
    expect(formatYesNo(0)).toBe("No");
    expect(formatYesNo(null)).toBe("—");
  });
});
