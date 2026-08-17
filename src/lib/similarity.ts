// Content-based filtering: recommends products similar to a given product
// using the product's own features (attributes + description text) — no
// interaction/purchase history needed, unlike collaborative filtering.
// Explainable by construction: every point of similarity is a real,
// inspectable match, not a learned embedding.

export type SimilarityInput = {
  productId: number;
  name: string;
  description: string | null;
  sampleCaption: string | null;
  form: string | null;
  specificity: string | null;
  processing: string | null;
  plantCategory: string | null;
};

const STOPWORDS = new Set([
  "dan",
  "yang",
  "untuk",
  "dari",
  "atau",
  "juga",
  "ini",
  "itu",
  "dengan",
  "biasa",
  "dipercaya",
  "bantu",
  "membantu",
  "jaga",
  "jadi",
  "lebih",
  "tanpa",
  "walau",
  "masih",
  "sebagai",
]);

// plant_category gets more weight than the other categorical attributes —
// two rhizome products are more meaningfully alike than two products that
// just happen to both be "drink" form. Weights sum to 1.0 (not required
// mathematically, since this only ranks candidates, but keeps "100%
// match on everything" a clean mental model).
const PLANT_CATEGORY_WEIGHT = 0.25;
const FORM_WEIGHT = 0.15;
const SPECIFICITY_WEIGHT = 0.1;
const PROCESSING_WEIGHT = 0.1;
const DESCRIPTION_WEIGHT = 0.4;

// Real scraped caption text joins the researched description as content to
// compare — more genuine signal about what a product actually is, still
// zero training involved, just more words in the same Jaccard comparison.
function contentText(input: Pick<SimilarityInput, "description" | "sampleCaption">): string | null {
  const parts = [input.description, input.sampleCaption].filter((s): s is string => Boolean(s));
  return parts.length === 0 ? null : parts.join(" ");
}

function significantWords(text: string | null): Set<string> {
  if (!text) return new Set();
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3 && !STOPWORDS.has(w))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const word of a) if (b.has(word)) intersection += 1;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function similarityScore(a: SimilarityInput, b: SimilarityInput): number {
  let attributeScore = 0;
  if (a.plantCategory && a.plantCategory === b.plantCategory) attributeScore += PLANT_CATEGORY_WEIGHT;
  if (a.form && a.form === b.form) attributeScore += FORM_WEIGHT;
  if (a.specificity && a.specificity === b.specificity) attributeScore += SPECIFICITY_WEIGHT;
  if (a.processing && a.processing === b.processing) attributeScore += PROCESSING_WEIGHT;

  const descriptionScore = jaccard(significantWords(contentText(a)), significantWords(contentText(b))) * DESCRIPTION_WEIGHT;

  return attributeScore + descriptionScore;
}

export function findSimilarProducts(
  target: SimilarityInput,
  candidates: SimilarityInput[],
  limit = 3
): { product: SimilarityInput; score: number }[] {
  return candidates
    .filter((c) => c.productId !== target.productId)
    .map((c) => ({ product: c, score: similarityScore(target, c) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export type SimilarityGraph = {
  nodes: SimilarityInput[];
  edges: { source: number; target: number; weight: number }[];
};

/**
 * The full graph structure (every pairwise edge above minWeight), for
 * rendering as an actual graph — distinct from findSimilarProducts, which
 * only returns each node's own top-N neighbors for a "produk serupa" list.
 */
export function buildSimilarityGraph(products: SimilarityInput[], minWeight = 0.1): SimilarityGraph {
  const edges: SimilarityGraph["edges"] = [];
  for (let i = 0; i < products.length; i++) {
    for (let j = i + 1; j < products.length; j++) {
      const weight = similarityScore(products[i], products[j]);
      if (weight >= minWeight) {
        edges.push({ source: products[i].productId, target: products[j].productId, weight });
      }
    }
  }
  return { nodes: products, edges };
}
