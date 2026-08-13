const W_TREND = 0.6;
const W_COMPETITION = 0.4;

function competitorSignal(sellerCount: number): number {
  return 1 / Math.max(sellerCount, 1);
}

function normalizer(values: number[]): (v: number) => number {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  return (v: number) => (range === 0 ? 0.5 : (v - min) / range);
}

export function computeOpportunityScores(
  trendScores: { productId: number; hypeScore: number }[],
  competitorData: { productId: number; sellerCount: number }[]
): { productId: number; opportunityScore: number }[] {
  const competitorMap = new Map(competitorData.map((c) => [c.productId, c.sellerCount]));
  const eligible = trendScores.filter((t) => competitorMap.has(t.productId));
  if (eligible.length === 0) return [];

  const trendNormalize = normalizer(eligible.map((t) => t.hypeScore));
  const signals = eligible.map((t) => competitorSignal(competitorMap.get(t.productId)!));
  const competitionNormalize = normalizer(signals);

  return eligible.map((t) => {
    const signal = competitorSignal(competitorMap.get(t.productId)!);
    return {
      productId: t.productId,
      opportunityScore:
        W_TREND * trendNormalize(t.hypeScore) + W_COMPETITION * competitionNormalize(signal),
    };
  });
}

export function rankOpportunities(
  scores: { productId: number; opportunityScore: number }[]
): { productId: number; opportunityScore: number; opportunityRank: number }[] {
  return [...scores]
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .map((s, i) => ({ ...s, opportunityRank: i + 1 }));
}
