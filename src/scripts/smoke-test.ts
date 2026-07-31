import { initDb } from "../db.js";
import { getLocalHstPage, mapPublisherIds, syncHstObservationsPage } from "../service.js";

async function main(): Promise<void> {
  initDb();

  const sample = [
    "ivo://cadc.nrc.ca/mirror/HST?hst_10002_01_acs_wfc_f475w_j8w101/hst_10002_01_acs_wfc_f475w_j8w101-PRODUCT",
    "ivo://cadc.nrc.ca/mirror/HST?does-not-exist"
  ];

  const mapResult = mapPublisherIds(sample);
  // eslint-disable-next-line no-console
  console.log("mapPublisherIds", JSON.stringify(mapResult, null, 2));

  const syncResult = await syncHstObservationsPage(5, null);
  // eslint-disable-next-line no-console
  console.log("syncHstObservationsPage", JSON.stringify({
    fetchedCount: syncResult.fetchedCount,
    upsertedCount: syncResult.upsertedCount,
    nextCursor: syncResult.nextCursor
  }, null, 2));

  const page = getLocalHstPage(5, null);
  // eslint-disable-next-line no-console
  console.log("getLocalHstPage", JSON.stringify({ count: page.items.length, nextCursor: page.nextCursor }, null, 2));
}

void main();
