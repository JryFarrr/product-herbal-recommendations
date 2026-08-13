import { asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { products, productScores, trendSnapshots } from "@/db/schema";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

const NEW_BADGE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

export default async function DashboardPage() {
  const rows = await db
    .select({
      productId: products.id,
      name: products.name,
      firstSeenAt: products.firstSeenAt,
      priceRange: products.priceRange,
      specificity: products.specificity,
      processing: products.processing,
      form: products.form,
      hypeScore: productScores.hypeScore,
      rank: productScores.rank,
      opportunityScore: productScores.opportunityScore,
      opportunityRank: productScores.opportunityRank,
    })
    .from(products)
    .leftJoin(productScores, eq(products.id, productScores.productId));

  // ponytail: loads every snapshot row on every page view; fine at v1 scale
  // (8-20 products), revisit if this table grows large
  const allSnapshots = await db
    .select()
    .from(trendSnapshots)
    .orderBy(asc(trendSnapshots.snapshotDate));

  const now = Date.now();
  const items = rows.map((row) => ({
    ...row,
    isNew: now - row.firstSeenAt.getTime() < NEW_BADGE_WINDOW_MS,
    // One snapshot row is written per (product, platform) per run, so
    // group by date (summing across platforms) before charting — otherwise
    // the sparkline alternates TikTok/Instagram magnitudes into a sawtooth.
    history: Object.values(
      allSnapshots
        .filter((s) => s.productId === row.productId)
        .reduce<Record<string, number>>((acc, s) => {
          const k = s.snapshotDate.toISOString().slice(0, 10);
          acc[k] = (acc[k] ?? 0) + s.viewsCount + s.likesCount + s.commentsCount;
          return acc;
        }, {})
    ),
  }));

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Produk Herbal Lagi Hype</h1>
      <DashboardClient items={items} />
    </main>
  );
}
