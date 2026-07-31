import { adminWritesDisabled, ADMIN_WRITES_DISABLED_MESSAGE } from "../src/prodGuards.js";
import { isDbReady } from "../src/db.js";

describe("prodGuards", () => {
  const prev = process.env.NODE_ENV;

  afterEach(() => {
    if (prev === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prev;
  });

  test("adminWritesDisabled in production", () => {
    process.env.NODE_ENV = "production";
    expect(adminWritesDisabled()).toBe(true);
    expect(ADMIN_WRITES_DISABLED_MESSAGE).toMatch(/disabled in production/i);
  });

  test("adminWritesDisabled off outside production", () => {
    process.env.NODE_ENV = "test";
    expect(adminWritesDisabled()).toBe(false);
    process.env.NODE_ENV = "development";
    expect(adminWritesDisabled()).toBe(false);
  });
});

describe("isDbReady", () => {
  test("requires labeled, clusters, and samplesReady", () => {
    expect(
      isDbReady({ labeledCount: 10, clusterCount: 2, samplesReady: true })
    ).toBe(true);
    expect(
      isDbReady({ labeledCount: 0, clusterCount: 2, samplesReady: true })
    ).toBe(false);
    expect(
      isDbReady({ labeledCount: 10, clusterCount: 0, samplesReady: true })
    ).toBe(false);
    expect(
      isDbReady({ labeledCount: 10, clusterCount: 2, samplesReady: false })
    ).toBe(false);
  });
});
