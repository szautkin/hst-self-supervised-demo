import {
  EMPTY_IMAGE_CACHE_URL,
  hasCachedImageLinks,
  getImageLinksByPublisherIds,
  replacePublisherImageLinks,
  db
} from "../src/db.js";

describe("empty DataLink negative cache", () => {
  const pub = "ivo://test/empty-cache-publisher";

  afterEach(() => {
    db.prepare("DELETE FROM publisher_image_links WHERE publisher_id = ?").run(pub);
  });

  test("empty replace inserts sentinel and hasCachedImageLinks is true", () => {
    replacePublisherImageLinks(pub, []);
    expect(hasCachedImageLinks(pub)).toBe(true);
    const links = getImageLinksByPublisherIds([pub])[pub] ?? [];
    expect(links).toEqual([]);
    const raw = db
      .prepare("SELECT access_url FROM publisher_image_links WHERE publisher_id = ?")
      .all(pub) as Array<{ access_url: string }>;
    expect(raw).toEqual([{ access_url: EMPTY_IMAGE_CACHE_URL }]);
  });

  test("non-empty replace does not keep sentinel", () => {
    replacePublisherImageLinks(pub, []);
    replacePublisherImageLinks(pub, [
      {
        url: "https://example.test/preview.jpg",
        semantics: "#preview",
        contentType: "image/jpeg",
        description: null,
        contentLength: null
      }
    ]);
    expect(hasCachedImageLinks(pub)).toBe(true);
    const links = getImageLinksByPublisherIds([pub])[pub] ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]!.url).toContain("preview.jpg");
  });
});
