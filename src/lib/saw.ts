// SAW — Simple Additive Weighting. The classic MCDM baseline: normalize
// each criterion (benefit: value/max, cost: min/value), multiply by its
// weight, sum. Knowledge-based like TOPSIS was — explicit weights, no
// training — just a simpler, more directly-readable method.

export type Criterion = "benefit" | "cost";

export type SawAlternative = {
  productId: number;
  values: number[]; // one value per criterion, same order as weights/types
};

function normalizeBenefit(value: number, max: number): number {
  return max === 0 ? 0 : value / max;
}

function normalizeCost(value: number, min: number): number {
  // A cost criterion at exactly 0 (e.g. 0 competitors) is unbeatable —
  // special-cased to a perfect 1 rather than dividing 0/0. Otherwise
  // min/value is the standard SAW cost formula: if another alternative
  // achieves a lower (better) value than this one, this one scores below 1.
  if (value === 0) return 1;
  return min / value;
}

export function saw(alternatives: SawAlternative[], weights: number[], types: Criterion[]): { productId: number; score: number }[] {
  if (alternatives.length === 0) return [];
  const n = weights.length;

  const maxes = Array.from({ length: n }, (_, j) => Math.max(...alternatives.map((a) => a.values[j])));
  const mins = Array.from({ length: n }, (_, j) => Math.min(...alternatives.map((a) => a.values[j])));

  return alternatives.map((a) => {
    let score = 0;
    for (let j = 0; j < n; j++) {
      const normalized = types[j] === "benefit" ? normalizeBenefit(a.values[j], maxes[j]) : normalizeCost(a.values[j], mins[j]);
      score += normalized * weights[j];
    }
    return { productId: a.productId, score };
  });
}
