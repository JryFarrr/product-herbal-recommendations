import { eq } from "drizzle-orm";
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
