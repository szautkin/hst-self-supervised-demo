import { db, getFilterCollections, initDb } from "../src/db.js";

describe("getFilterCollections", () => {
  beforeAll(() => {
    initDb();
    db.exec(`
      DELETE FROM column_value_collections;
      DELETE FROM column_value_collection_meta;
      INSERT OR REPLACE INTO sync_state (key, value)
        VALUES ('column_value_collections_built_at', '2026-01-01T00:00:00Z');
      INSERT OR REPLACE INTO sync_state (key, value)
        VALUES ('column_value_collections_max_distinct', '10');
      INSERT INTO column_value_collection_meta
        (column_name, distinct_count, max_distinct, built_at)
        VALUES
          ('instrument', 2, 10, '2026-01-01T00:00:00Z'),
          ('cal_lev', 2, 10, '2026-01-01T00:00:00Z');
      INSERT INTO column_value_collections
        (column_name, value, value_count, sort_order)
        VALUES
          ('instrument', 'ACS/WFC', 10, 0),
          ('instrument', 'WFC3/UVIS', 5, 1),
          ('cal_lev', '2', 4, 0),
          ('cal_lev', '3', 11, 1);
    `);
  });

  afterAll(() => {
    db.exec(`
      DELETE FROM column_value_collections;
      DELETE FROM column_value_collection_meta;
      DELETE FROM sync_state WHERE key LIKE 'column_value_collections_%';
    `);
  });

  test("returns prebuilt collections", () => {
    const resp = getFilterCollections();
    expect(resp.builtAt).toBe("2026-01-01T00:00:00Z");
    expect(resp.maxDistinct).toBe(10);
    expect(resp.collections.instrument).toEqual([
      { value: "ACS/WFC", count: 10 },
      { value: "WFC3/UVIS", count: 5 }
    ]);
    expect(resp.collections.cal_lev?.map((v) => v.value)).toEqual(["2", "3"]);
  });

  test("columns query subsets collections", () => {
    const resp = getFilterCollections(["instrument"]);
    expect(Object.keys(resp.collections)).toEqual(["instrument"]);
  });
});
