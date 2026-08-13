import { describe, it, expect } from "vitest";
import { computeOpportunityScores, rankOpportunities } from "./opportunity";

describe("computeOpportunityScores", () => {
  it("returns an empty array when no product has both trend and competitor data", () => {
    const result = computeOpportunityScores(
      [{ productId: 1, hypeScore: 1.0 }],
      [{ productId: 2, sellerCount: 3 }]
    );
    expect(result).toEqual([]);
  });

  it("only scores products present in both inputs", () => {
    const result = computeOpportunityScores(
      [
        { productId: 1, hypeScore: 1.0 },
        { productId: 2, hypeScore: 2.0 },
      ],
      [{ productId: 1, sellerCount: 5 }]
    );
    expect(result).toHaveLength(1);
    expect(result[0].productId).toBe(1);
  });

  it("scores a product with high trend and low competition above one with low trend and high competition", () => {
    const result = computeOpportunityScores(
      [
        { productId: 1, hypeScore: 2.0 },
        { productId: 2, hypeScore: -1.0 },
      ],
      [
        { productId: 1, sellerCount: 2 },
        { productId: 2, sellerCount: 50 },
      ]
    );
    const first = result.find((r) => r.productId === 1)!;
    const second = result.find((r) => r.productId === 2)!;
    expect(first.opportunityScore).toBeGreaterThan(second.opportunityScore);
  });

  it("weighs trend more heavily than competition per W_TREND/W_COMPETITION (0.6/0.4)", () => {
    // Product A: high trend, bad competition (many sellers)
    // Product B: barely-positive trend, great competition (almost no sellers)
    // With trend weighted more (0.6) than competition (0.4), A should win.
    // If the weights were swapped (or competition were weighted more), B would win instead —
    // this test would catch that regression, unlike the "dominates on both axes" test above.
    const result = computeOpportunityScores(
      [
        { productId: 1, hypeScore: 3.0 },
        { productId: 2, hypeScore: 0.1 },
      ],
      [
        { productId: 1, sellerCount: 100 },
        { productId: 2, sellerCount: 1 },
      ]
    );
    const a = result.find((r) => r.productId === 1)!;
    const b = result.find((r) => r.productId === 2)!;
    expect(a.opportunityScore).toBeGreaterThan(b.opportunityScore);
  });

  it("does not divide by zero when every eligible product has identical scores", () => {
    const result = computeOpportunityScores(
      [
        { productId: 1, hypeScore: 1.0 },
        { productId: 2, hypeScore: 1.0 },
      ],
      [
        { productId: 1, sellerCount: 10 },
        { productId: 2, sellerCount: 10 },
      ]
    );
    for (const r of result) {
      expect(Number.isFinite(r.opportunityScore)).toBe(true);
    }
  });
});

describe("rankOpportunities", () => {
  it("ranks by opportunityScore descending", () => {
    const ranked = rankOpportunities([
      { productId: 1, opportunityScore: 0.3 },
      { productId: 2, opportunityScore: 0.9 },
      { productId: 3, opportunityScore: 0.1 },
    ]);
    expect(ranked.map((r) => r.productId)).toEqual([2, 1, 3]);
    expect(ranked.map((r) => r.opportunityRank)).toEqual([1, 2, 3]);
  });
});
