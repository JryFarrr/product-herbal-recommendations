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
});
