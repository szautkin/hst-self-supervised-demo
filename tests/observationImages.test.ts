import {
  observationImageCandidates,
  pickObservationImage,
  isCadcAuthImageUrl,
  imageFailReason,
  exhaustedImageFeedback,
  PROPRIETARY_DATA_MESSAGE,
} from "../hst-ui/src/observationImages";

describe("isCadcAuthImageUrl", () => {
  test("detects canfar / cadc hosts", () => {
    expect(
      isCadcAuthImageUrl(
        "https://cadc-west-01.canfar.net/raven/files/mast:HST/product/foo_thumb.jpg"
      )
    ).toBe(true);
    expect(isCadcAuthImageUrl("https://www.cadc.nrc.ca/foo.jpg")).toBe(true);
    expect(isCadcAuthImageUrl("https://example.com/preview.jpg")).toBe(false);
  });
});

describe("exhaustedImageFeedback", () => {
  test("proprietary when all CADC candidates broken", () => {
    const url =
      "https://cadc-west-01.canfar.net/raven/files/mast:HST/product/foo_thumb.jpg";
    const record = {
      previewUrl: url,
      thumbnailUrl: url,
      imageUrls: [] as string[],
      imageLinks: [],
    };
    expect(exhaustedImageFeedback(record, new Set([url]), "thumb")).toBe("proprietary");
    expect(PROPRIETARY_DATA_MESSAGE).toMatch(/login to CADC/i);
  });

  test("null while a candidate remains", () => {
    const record = {
      previewUrl: "https://cadc-west-01.canfar.net/a.jpg",
      thumbnailUrl: "https://cadc-west-01.canfar.net/b.jpg",
      imageUrls: [] as string[],
      imageLinks: [],
    };
    expect(
      exhaustedImageFeedback(record, new Set(["https://cadc-west-01.canfar.net/a.jpg"]), "preview")
    ).toBeNull();
  });
});

describe("pickObservationImage", () => {
  const base = {
    previewUrl: "preview.jpg" as string | null,
    thumbnailUrl: "thumb.jpg" as string | null,
    imageUrls: ["extra.jpg"],
    imageLinks: [] as Array<{
      url: string;
      semantics: string | null;
      contentType: string | null;
      description: string | null;
      contentLength: number | null;
    }>,
  };

  test("prefer modes and broken skip", () => {
    expect(pickObservationImage(base, { prefer: "preview" })).toBe("preview.jpg");
    expect(pickObservationImage(base, { prefer: "thumb" })).toBe("thumb.jpg");
    expect(
      pickObservationImage(base, {
        prefer: "preview",
        broken: new Set(["preview.jpg"]),
      })
    ).toBe("thumb.jpg");
    expect(imageFailReason("https://example.com/x.jpg")).toBe("unavailable");
    expect(observationImageCandidates(base, "thumb").slice(0, 2)).toEqual([
      "thumb.jpg",
      "preview.jpg",
    ]);
  });
});
