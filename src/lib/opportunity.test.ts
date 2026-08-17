import { describe, it, expect } from "vitest";
import { computeOpportunityScores, rankOpportunities, type DemandData } from "./opportunity";

const demand = (productId: number, views: number, likes: number, hashtagSpread: number, mentionBreadth: number): DemandData => ({
  productId,
  views,
  likes,
  hashtagSpread,
  mentionBreadth,
});

describe("computeOpportunityScores", () => {
  it("returns an empty array when no product has competitor data", () => {
    const result = computeOpportunityScores([demand(1, 100, 10, 2, 5)], [{ productId: 2, sellerCount: 3 }]);
    expect(result).toEqual([]);
  });

  it("only scores products present in both demand and competitor data", () => {
    const result = computeOpportunityScores(
      [demand(1, 100, 10, 2, 5), demand(2, 200, 20, 3, 8)],
      [{ productId: 1, sellerCount: 5 }]
    );
    expect(result).toHaveLength(1);
    expect(result[0].productId).toBe(1);
  });

  it("scores a product strong on all 5 criteria above one weak on all 5", () => {
    const result = computeOpportunityScores(
      [demand(1, 1000, 100, 5, 40), demand(2, 50, 5, 1, 2)],
      [
        { productId: 1, sellerCount: 2 },
        { productId: 2, sellerCount: 50 },
      ]
    );
    const strong = result.find((r) => r.productId === 1)!;
    const weak = result.find((r) => r.productId === 2)!;
    expect(strong.opportunityScore).toBeGreaterThan(weak.opportunityScore);
  });

  it("weighs all 5 criteria equally — a single-criterion advantage isn't enough to overturn 4 disadvantages", () => {
    // Product A wins big on views only; product B wins on the other 4
    // criteria. With equal 0.2 weights, B should come out ahead overall.
    const result = computeOpportunityScores(
      [demand(1, 1000, 1, 1, 1), demand(2, 1, 100, 5, 40)],
      [
        { productId: 1, sellerCount: 50 },
        { productId: 2, sellerCount: 1 },
      ]
    );
    const a = result.find((r) => r.productId === 1)!;
    const b = result.find((r) => r.productId === 2)!;
    expect(b.opportunityScore).toBeGreaterThan(a.opportunityScore);
  });

  it("does not divide by zero when every eligible product has identical scores", () => {
    const result = computeOpportunityScores(
      [demand(1, 10, 10, 2, 2), demand(2, 10, 10, 2, 2)],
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
