import { describe, it, expect, vi, afterEach } from "vitest";

const { mockParse } = vi.hoisted(() => {
  return {
    mockParse: vi.fn(),
  };
});

vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn(function(this: any) {
    this.messages = { parse: mockParse };
  }),
}));

import { extractProductMentions } from "./extraction";

describe("extractProductMentions", () => {
  afterEach(() => {
    mockParse.mockReset();
  });

  it("maps results back to input order by index, regardless of response order", async () => {
    mockParse.mockResolvedValue({
      parsed_output: {
        results: [
          { index: 1, products: ["kunyit asam", "beras kencur"] },
          { index: 0, products: [] },
        ],
      },
    });

    const result = await extractProductMentions([
      "sehat itu pilihan #herbal",
      "kunyit asem vs beras kencur, favorit kalian yang mana?",
    ]);

    expect(result).toEqual([[], ["kunyit asam", "beras kencur"]]);
  });

  it("returns an empty array for a caption with no product mentioned", async () => {
    mockParse.mockResolvedValue({
      parsed_output: { results: [{ index: 0, products: [] }] },
    });

    const result = await extractProductMentions(["promo hari ini #herbal"]);

    expect(result).toEqual([[]]);
  });

  it("returns [] immediately for empty input without calling the API", async () => {
    const result = await extractProductMentions([]);

    expect(result).toEqual([]);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("chunks input larger than CHUNK_SIZE into multiple API calls, concatenated in order", async () => {
    const captions = Array.from({ length: 85 }, (_, i) => `caption ${i}`);

    mockParse.mockImplementation(async () => ({
      parsed_output: {
        // Each chunk only knows its own local indices (0-based per chunk).
        results: [{ index: 0, products: ["produk"] }],
      },
    }));

    const result = await extractProductMentions(captions);

    // 85 captions / 40 per chunk => 3 calls (40, 40, 5)
    expect(mockParse).toHaveBeenCalledTimes(3);
    expect(result).toHaveLength(85);
    // index 0 of each chunk maps to global positions 0, 40, 80
    expect(result[0]).toEqual(["produk"]);
    expect(result[40]).toEqual(["produk"]);
    expect(result[80]).toEqual(["produk"]);
    // everything else in each chunk had no matching index -> []
    expect(result[1]).toEqual([]);
    expect(result[39]).toEqual([]);
  });

  it("treats a missing parsed_output as no results for that chunk instead of throwing", async () => {
    mockParse.mockResolvedValue({ parsed_output: null });

    const result = await extractProductMentions(["a caption", "another caption"]);

    expect(result).toEqual([[], []]);
  });
});
