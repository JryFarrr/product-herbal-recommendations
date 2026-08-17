import { describe, it, expect } from "vitest";
import { similarityScore, findSimilarProducts, buildSimilarityGraph, type SimilarityInput } from "./similarity";

const rose: SimilarityInput = {
  productId: 1,
  name: "rose",
  description: "Teh bunga mawar kering, kaya antioksidan, dipercaya membantu redakan stres dan nyeri haid.",
  sampleCaption: null,
  form: "drink",
  specificity: "general",
  processing: "processed",
  plantCategory: "bunga",
};

const chamomile: SimilarityInput = {
  productId: 2,
  name: "chamomile",
  description: "Teh dari bunga kamomil kering, dikenal luas membantu relaksasi dan tidur lebih nyenyak.",
  sampleCaption: null,
  form: "drink",
  specificity: "general",
  processing: "processed",
  plantCategory: "bunga",
};

const dandelion: SimilarityInput = {
  productId: 3,
  name: "dandelion",
  description: "Tanaman liar yang semua bagiannya bisa dikonsumsi sebagai teh atau lalapan, kaya vitamin.",
  sampleCaption: null,
  form: "food",
  specificity: "general",
  processing: "raw",
  plantCategory: "akar",
};

const noData: SimilarityInput = {
  productId: 4,
  name: "obatherbal",
  description: null,
  sampleCaption: null,
  form: null,
  specificity: null,
  processing: null,
  plantCategory: null,
};

describe("similarityScore", () => {
  it("scores two products with identical attributes and overlapping description words higher than an unrelated pair", () => {
    const roseChamomile = similarityScore(rose, chamomile);
    const roseDandelion = similarityScore(rose, dandelion);
    expect(roseChamomile).toBeGreaterThan(roseDandelion);
  });

  it("returns 0 for two products with no attributes and no description/caption text", () => {
    expect(similarityScore(noData, { ...noData, productId: 5 })).toBe(0);
  });

  it("still gives partial credit from matching attributes even with no description overlap", () => {
    const score = similarityScore(rose, { ...dandelion, description: null, form: "drink", specificity: "general" });
    expect(score).toBeGreaterThan(0);
  });

  it("weighs a plant_category match more heavily than a generic attribute match alone", () => {
    // Same plant part (bunga), everything else different and no description overlap.
    const plantOnly = similarityScore(rose, {
      ...noData,
      productId: 6,
      plantCategory: "bunga",
    });
    // Same form only (drink), no plant_category, no description overlap.
    const formOnly = similarityScore(rose, {
      ...noData,
      productId: 7,
      form: "drink",
    });
    expect(plantOnly).toBeGreaterThan(formOnly);
  });

  it("lets overlapping caption text contribute even when descriptions don't overlap at all", () => {
    const withoutCaption = similarityScore(
      { ...rose, description: null },
      { ...noData, productId: 8, description: null }
    );
    const withMatchingCaption = similarityScore(
      { ...rose, description: null, sampleCaption: "wangi banget cocok buat santai sore" },
      { ...noData, productId: 8, description: null, sampleCaption: "wangi banget cocok buat santai sore" }
    );
    expect(withMatchingCaption).toBeGreaterThan(withoutCaption);
  });

  it("is symmetric", () => {
    expect(similarityScore(rose, chamomile)).toBeCloseTo(similarityScore(chamomile, rose));
  });
});

describe("findSimilarProducts", () => {
  it("excludes the target product itself from results", () => {
    const results = findSimilarProducts(rose, [rose, chamomile, dandelion]);
    expect(results.some((r) => r.product.productId === rose.productId)).toBe(false);
  });

  it("ranks the most similar product first", () => {
    const results = findSimilarProducts(rose, [chamomile, dandelion, noData]);
    expect(results[0].product.productId).toBe(chamomile.productId);
  });

  it("excludes products with zero similarity entirely", () => {
    const results = findSimilarProducts(rose, [noData]);
    expect(results).toHaveLength(0);
  });

  it("respects the limit", () => {
    const results = findSimilarProducts(rose, [chamomile, dandelion, { ...chamomile, productId: 9 }], 1);
    expect(results).toHaveLength(1);
  });
});

describe("buildSimilarityGraph", () => {
  it("includes every product as a node, even ones with no edges", () => {
    const graph = buildSimilarityGraph([rose, chamomile, noData]);
    expect(graph.nodes).toHaveLength(3);
  });

  it("creates an edge only when similarity meets the minimum weight", () => {
    const graph = buildSimilarityGraph([rose, chamomile, noData], 0.1);
    const hasRoseChamomileEdge = graph.edges.some(
      (e) =>
        (e.source === rose.productId && e.target === chamomile.productId) ||
        (e.source === chamomile.productId && e.target === rose.productId)
    );
    const hasRoseNoDataEdge = graph.edges.some(
      (e) =>
        (e.source === rose.productId && e.target === noData.productId) ||
        (e.source === noData.productId && e.target === rose.productId)
    );
    expect(hasRoseChamomileEdge).toBe(true);
    expect(hasRoseNoDataEdge).toBe(false);
  });

  it("never produces a duplicate or self-referencing edge", () => {
    const graph = buildSimilarityGraph([rose, chamomile, dandelion], 0);
    for (const edge of graph.edges) {
      expect(edge.source).not.toBe(edge.target);
    }
    const pairs = graph.edges.map((e) => [e.source, e.target].sort().join("-"));
    expect(new Set(pairs).size).toBe(pairs.length);
  });
});
