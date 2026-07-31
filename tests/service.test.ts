import fs from "fs";
import http from "http";
import path from "path";
import express from "express";
import { fileURLToPath } from "url";
import {
  clusterSamplesDir,
  db,
  getClusterFacets,
  getClusterMenu,
  getDbHealthStats,
  initDb,
  setHstSyncComplete
} from "../src/db.js";
import { getLocalHstPage, getLocalHstPageByCluster, mapPublisherIds } from "../src/service.js";

const fixturesSamplesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixtures/cluster_samples"
);

describe("hst-cluster service", () => {
  beforeAll(() => {
    initDb();

    // Mirror fixture sample thumbs into the runtime static directory used by health checks.
    fs.mkdirSync(clusterSamplesDir, { recursive: true });
    if (fs.existsSync(fixturesSamplesDir)) {
      for (const name of fs.readdirSync(fixturesSamplesDir)) {
        fs.copyFileSync(path.join(fixturesSamplesDir, name), path.join(clusterSamplesDir, name));
      }
    }
  });

  test("maps publisher ids to cluster labels", () => {
    const result = mapPublisherIds([
      "ivo://cadc.nrc.ca/mirror/HST?fixture_a/PRODUCT",
      "ivo://cadc.nrc.ca/mirror/HST?does-not-exist"
    ]);

    expect(result.countRequested).toBe(2);
    expect(result.countMapped).toBeGreaterThanOrEqual(1);
    expect(result.items[0]?.clusterLabel).toBeDefined();
    expect(result.notFound).toContain("ivo://cadc.nrc.ca/mirror/HST?does-not-exist");
  });

  test("cluster menu resolves sample image URLs under /cluster-samples", () => {
    const menu = getClusterMenu();
    expect(menu.length).toBeGreaterThan(0);
    expect(menu.every((m) => m.sampleImagePath.startsWith("/cluster-samples/"))).toBe(true);
    expect(menu.every((m) => m.sampleImagePath.endsWith(".jpg"))).toBe(true);
    expect(menu.every((m) => m.memberCount > 0)).toBe(true);
    expect(menu.every((m) => Boolean(m.samplePublisherId))).toBe(true);
  });

  test("cluster facets return working-set labels and shrink with include/exclude", () => {
    const all = getClusterFacets();
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((m) => m.memberCount > 0)).toBe(true);
    expect(all.every((m) => m.sampleImagePath.startsWith("/cluster-samples/"))).toBe(true);

    const label = all[0]!.clusterLabel;
    const included = getClusterFacets("include", [label]);
    expect(included.length).toBe(1);
    expect(included[0]?.clusterLabel).toBe(label);

    if (all.length > 1) {
      const excluded = getClusterFacets("exclude", [label]);
      expect(excluded.length).toBe(all.length - 1);
      expect(excluded.every((m) => m.clusterLabel !== label)).toBe(true);
    }

    const empty = getClusterFacets("include", []);
    expect(empty).toEqual([]);
  });

  test("health stats report labeled/cluster counts and samplesReady", () => {
    const stats = getDbHealthStats();
    expect(stats.labeledCount).toBeGreaterThan(0);
    expect(stats.clusterCount).toBeGreaterThan(0);
    expect(stats.samplesReady).toBe(true);
  });

  test("serves cluster sample files over HTTP static mount", async () => {
    const menu = getClusterMenu();
    const fileName = path.basename(menu[0]!.sampleImagePath);
    const app = express();
    app.use("/cluster-samples", express.static(clusterSamplesDir, { fallthrough: false }));
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };

    try {
      const res = await fetch(`http://127.0.0.1:${port}/cluster-samples/${fileName}`);
      expect(res.status).toBe(200);
      expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });

  test("returns available rows non-blocking even when sync flag is false", () => {
    setHstSyncComplete(false);
    const page = getLocalHstPage(10, null);
    expect(Array.isArray(page.items)).toBe(true);
  });

  test("supports numeric page mode with totals", () => {
    const page1 = getLocalHstPage(2, null, 1);
    const page2 = getLocalHstPage(2, null, 2);

    expect(page1.page).toBe(1);
    expect(page1.totalItems).not.toBeNull();
    expect(page1.totalPages).not.toBeNull();
    expect(page1.items.length).toBeGreaterThan(0);
    expect(page1.items.length).toBeLessThanOrEqual(2);

    if ((page1.totalPages ?? 0) >= 2 && page2.items.length > 0 && page1.items.length > 0) {
      expect(page2.items[0]?.publisherId).not.toEqual(page1.items[0]?.publisherId);
    }
  });

  test("supports numeric page mode for cluster filtered endpoint", () => {
    const seed = getLocalHstPage(1, null, 1);
    const label = seed.items[0]?.clusterLabel;
    expect(label).toBeTruthy();

    const filtered = getLocalHstPageByCluster(20, null, "include", [String(label)], 1);
    expect(filtered.page).toBe(1);
    expect(filtered.totalItems).not.toBeNull();
    expect(filtered.totalPages).not.toBeNull();
    expect(filtered.items.every((x) => x.clusterLabel === label)).toBe(true);
  });

  test("observation filters by instrument / proposalId / filter", () => {
    const seed = getLocalHstPage(50, null, 1);
    const sample = seed.items.find((x) => x.instrumentName || x.proposalId || x.filterName);
    expect(sample).toBeTruthy();

    if (sample?.instrumentName) {
      const byInst = getLocalHstPage(50, null, 1, { instrument: [sample.instrumentName] });
      expect(byInst.totalItems).toBeGreaterThan(0);
      expect(byInst.items.every((x) => x.instrumentName === sample.instrumentName)).toBe(true);
    }

    if (sample?.proposalId) {
      const byProp = getLocalHstPage(50, null, 1, { proposalId: sample.proposalId });
      expect(byProp.totalItems).toBeGreaterThan(0);
      expect(byProp.items.every((x) => x.proposalId === sample.proposalId)).toBe(true);
    }

    if (sample?.filterName) {
      const byFilter = getLocalHstPage(50, null, 1, { filter: [sample.filterName] });
      expect(byFilter.totalItems).toBeGreaterThan(0);
      expect(byFilter.items.every((x) => x.filterName === sample.filterName)).toBe(true);
    }

    const label = sample?.clusterLabel;
    if (label && sample?.instrumentName) {
      const combined = getLocalHstPageByCluster(
        50,
        null,
        "include",
        [String(label)],
        1,
        { instrument: [sample.instrumentName] }
      );
      expect(combined.items.every((x) => x.clusterLabel === label)).toBe(true);
      expect(combined.items.every((x) => x.instrumentName === sample.instrumentName)).toBe(true);
    }
  });

  test("observation rows expose filter/ra/dec/productId fields", () => {
    const page = getLocalHstPage(5, null, 1);
    expect(page.items.length).toBeGreaterThan(0);
    for (const item of page.items) {
      expect("filterName" in item).toBe(true);
      expect("productId" in item).toBe(true);
      expect("ra" in item).toBe(true);
      expect("dec" in item).toBe(true);
    }
  });

  test("cursor mode supports forward pagination without totals", () => {
    const first = getLocalHstPage(2, null);
    expect(first.page).toBeNull();
    expect(first.totalPages).toBeNull();
    expect(first.items.length).toBeGreaterThan(0);

    if (first.nextCursor && first.items.length === 2) {
      const second = getLocalHstPage(2, first.nextCursor);
      expect(second.items.length).toBeGreaterThan(0);
      expect(second.items[0]?.publisherId).not.toEqual(first.items[0]?.publisherId);
    }
  });

  test("cursor mode + cluster include respects page size changes", () => {
    const seed = getLocalHstPage(1, null, 1);
    const label = seed.items[0]?.clusterLabel;
    expect(label).toBeTruthy();

    const small = getLocalHstPageByCluster(3, null, "include", [String(label)]);
    expect(small.page).toBeNull();
    expect(small.items.length).toBeLessThanOrEqual(3);

    const large = getLocalHstPageByCluster(10, null, "include", [String(label)]);
    expect(large.page).toBeNull();
    expect(large.items.length).toBeLessThanOrEqual(10);
  });

  test("composite cluster_publisher index exists", () => {
    const rows = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name='idx_lo_cluster_publisher'`)
      .all() as Array<{ name: string }>;
    expect(rows.length).toBe(1);
  });
});
