import { saw } from "@/lib/saw";

// Equal weights across all 5 criteria — 0.2 each.
const WEIGHT = 0.2;

export type DemandData = {
  productId: number;
  views: number;
  likes: number;
  hashtagSpread: number;
  mentionBreadth: number;
};

export function computeOpportunityScores(
  demandData: DemandData[],
  competitorData: { productId: number; sellerCount: number }[]
): { productId: number; opportunityScore: number }[] {
  const competitorMap = new Map(competitorData.map((c) => [c.productId, c.sellerCount]));
  const eligible = demandData.filter((d) => competitorMap.has(d.productId));
  if (eligible.length === 0) return [];

  const alternatives = eligible.map((d) => ({
    productId: d.productId,
    values: [d.views, d.likes, d.hashtagSpread, d.mentionBreadth, competitorMap.get(d.productId)!],
  }));

  const ranked = saw(
    alternatives,
    [WEIGHT, WEIGHT, WEIGHT, WEIGHT, WEIGHT],
    ["benefit", "benefit", "benefit", "benefit", "cost"]
  );

  return ranked.map((r) => ({ productId: r.productId, opportunityScore: r.score }));
}

export function rankOpportunities(
  scores: { productId: number; opportunityScore: number }[]
): { productId: number; opportunityScore: number; opportunityRank: number }[] {
  return [...scores]
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .map((s, i) => ({ ...s, opportunityRank: i + 1 }));
}
