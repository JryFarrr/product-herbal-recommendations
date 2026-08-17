import { eq, notInArray } from "drizzle-orm";
import { db } from "@/db/client";
import { products, trendSnapshots, competitorSnapshots, productScores } from "@/db/schema";
import {
  growthRateFromSnapshots,
  mentionBreadthFromSnapshots,
  hashtagSpreadFromSnapshots,
  viewsFromSnapshots,
  likesFromSnapshots,
  computeTrendScores,
  rankProducts,
} from "@/lib/scoring";
import { computeOpportunityScores, rankOpportunities, type DemandData } from "@/lib/opportunity";

export async function recomputeScores(): Promise<void> {
  const allProducts = await db.select().from(products);
  const now = new Date();

  const growthRates: { productId: number; growthRate: number }[] = [];
  const demandData: DemandData[] = [];
  for (const product of allProducts) {
    const snapshots = await db
      .select()
      .from(trendSnapshots)
      .where(eq(trendSnapshots.productId, product.id));

    const growthRate = growthRateFromSnapshots(snapshots, now);
    if (growthRate !== null) {
      growthRates.push({ productId: product.id, growthRate });
    }

    // All four are windowed identically (same recent-window cutoff), so
    // they're always simultaneously present or simultaneously null —
    // checking all four is defensive, not four independent chances to fail.
    const views = viewsFromSnapshots(snapshots, now);
    const likes = likesFromSnapshots(snapshots, now);
    const mentionBreadth = mentionBreadthFromSnapshots(snapshots, now);
    const hashtagSpread = hashtagSpreadFromSnapshots(snapshots, now);
    if (views !== null && likes !== null && mentionBreadth !== null && hashtagSpread !== null) {
      demandData.push({ productId: product.id, views, likes, hashtagSpread, mentionBreadth });
    }
  }

  const trendScores = computeTrendScores(growthRates);
  const ranked = rankProducts(trendScores);

  const competitorRows = await db.select().from(competitorSnapshots);
  const latestByProduct = new Map<number, { sellerCount: number; snapshotDate: Date }>();
  for (const row of competitorRows) {
    const existing = latestByProduct.get(row.productId);
    if (!existing || row.snapshotDate > existing.snapshotDate) {
      latestByProduct.set(row.productId, { sellerCount: row.sellerCount, snapshotDate: row.snapshotDate });
    }
  }
  const competitorData = [...latestByProduct.entries()].map(([productId, v]) => ({
    productId,
    sellerCount: v.sellerCount,
  }));

  const opportunityScores = computeOpportunityScores(demandData, competitorData);
  const opportunityRanked = rankOpportunities(opportunityScores);
  const opportunityByProduct = new Map(opportunityRanked.map((o) => [o.productId, o]));
  const demandByProduct = new Map(demandData.map((d) => [d.productId, d]));

  const keep = ranked.map((r) => r.productId);
  await db.delete(productScores).where(keep.length ? notInArray(productScores.productId, keep) : undefined);

  for (const { productId, hypeScore, rank } of ranked) {
    const opportunity = opportunityByProduct.get(productId);
    const demand = demandByProduct.get(productId);
    const values = {
      productId,
      hypeScore,
      rank,
      opportunityScore: opportunity?.opportunityScore ?? null,
      opportunityRank: opportunity?.opportunityRank ?? null,
      hashtagSpread: demand?.hashtagSpread ?? null,
      mentionBreadth: demand?.mentionBreadth ?? null,
      computedAt: now,
    };
    await db
      .insert(productScores)
      .values(values)
      .onConflictDoUpdate({
        target: productScores.productId,
        set: values,
      });
  }
}
