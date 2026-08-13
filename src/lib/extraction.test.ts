import { describe, it, expect, vi, afterEach } from "vitest";
import { extractProductMentions } from "./extraction";

describe("extractProductMentions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps results back to input order by index, regardless of response order", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          message: {
            content: JSON.stringify({
              results: [
                { index: 1, products: ["kunyit asam", "beras kencur"] },
                { index: 0, products: [] },
              ],
            }),
          },
        }),
      })
    );

    const result = await extractProductMentions([
      "sehat itu pilihan #herbal",
      "kunyit asem vs beras kencur, favorit kalian yang mana?",
    ]);

    expect(result).toEqual([[], ["kunyit asam", "beras kencur"]]);
  });

  it("returns an empty array for a caption with no product mentioned", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          message: { content: JSON.stringify({ results: [{ index: 0, products: [] }] }) },
        }),
      })
    );

    const result = await extractProductMentions(["promo hari ini #herbal"]);

    expect(result).toEqual([[]]);
  });

  it("returns [] immediately for empty input without calling the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractProductMentions([]);

    expect(result).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats missing message content as no results for that chunk instead of throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    );

    const result = await extractProductMentions(["a caption", "another caption"]);

    expect(result).toEqual([[], []]);
  });

  it("treats a non-JSON response as no results for that chunk instead of throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ message: { content: "this is not json" } }),
      })
    );

    const result = await extractProductMentions(["a caption"]);

    expect(result).toEqual([[]]);
  });

  it("chunks input larger than CHUNK_SIZE into multiple API calls", async () => {
    const captions = Array.from({ length: 85 }, (_, i) => `caption ${i}`);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        message: { content: JSON.stringify({ results: [{ index: 0, products: ["produk"] }] }) },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractProductMentions(captions);

    // 85 captions / 40 per chunk => 3 calls (40, 40, 5)
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result).toHaveLength(85);
    expect(result[0]).toEqual(["produk"]);
    expect(result[40]).toEqual(["produk"]);
    expect(result[80]).toEqual(["produk"]);
    expect(result[1]).toEqual([]);
  });

  it("throws when the Ollama request itself fails (connection/HTTP error)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "model error" })
    );

    await expect(extractProductMentions(["a caption"])).rejects.toThrow("Ollama request");
  });
});
