import { eq, notInArray } from "drizzle-orm";
import { db } from "@/db/client";
import { products, trendSnapshots, productScores } from "@/db/schema";
import { scoreProductFromSnapshots, rankProducts } from "@/lib/scoring";

export async function recomputeScores(): Promise<void> {
  const allProducts = await db.select().from(products);
  const now = new Date();

  const scored: { productId: number; hypeScore: number }[] = [];

  for (const product of allProducts) {
    const snapshots = await db
      .select()
      .from(trendSnapshots)
      .where(eq(trendSnapshots.productId, product.id));

    const score = scoreProductFromSnapshots(snapshots, now);
    if (score !== null) {
      scored.push({ productId: product.id, hypeScore: score });
    }
  }

  const ranked = rankProducts(scored);

  // product_scores holds latest value only — drop rows for products that no
  // longer score (e.g. their window went empty) so stale entries don't
  // linger and corrupt rank ordering.
  const keep = ranked.map((r) => r.productId);
  await db.delete(productScores).where(keep.length ? notInArray(productScores.productId, keep) : undefined);

  for (const { productId, hypeScore, rank } of ranked) {
    await db
      .insert(productScores)
      .values({ productId, hypeScore, rank, computedAt: now })
      .onConflictDoUpdate({
        target: productScores.productId,
        set: { hypeScore, rank, computedAt: now },
      });
  }
}
