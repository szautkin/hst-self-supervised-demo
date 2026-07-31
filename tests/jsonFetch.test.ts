import { jsonFetch } from "../hst-ui/src/jsonFetch";

describe("jsonFetch", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test("returns JSON on ok", async () => {
    global.fetch = (async () =>
      ({
        ok: true,
        json: async () => ({ hello: "world" }),
      }) as Response) as typeof fetch;
    await expect(jsonFetch<{ hello: string }>("/x")).resolves.toEqual({ hello: "world" });
  });

  test("throws body text on non-ok", async () => {
    global.fetch = (async () =>
      ({
        ok: false,
        text: async () => "nope",
      }) as Response) as typeof fetch;
    await expect(jsonFetch("/x")).rejects.toThrow("nope");
  });
});
