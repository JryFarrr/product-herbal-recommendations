import { asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { products, productScores, trendSnapshots } from "@/db/schema";
import { RankedList } from "./ranked-list";

export const dynamic = "force-dynamic";

const NEW_BADGE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

export default async function DashboardPage() {
  const rows = await db
    .select({
      productId: products.id,
      name: products.name,
      firstSeenAt: products.firstSeenAt,
      hypeScore: productScores.hypeScore,
      rank: productScores.rank,
    })
    .from(products)
    .leftJoin(productScores, eq(products.id, productScores.productId));

  const allSnapshots = await db
    .select()
    .from(trendSnapshots)
    .orderBy(asc(trendSnapshots.snapshotDate));

  const now = Date.now();
  const items = rows
    .map((row) => ({
      ...row,
      isNew: now - row.firstSeenAt.getTime() < NEW_BADGE_WINDOW_MS,
      history: allSnapshots
        .filter((s) => s.productId === row.productId)
        .map((s) => s.viewsCount + s.likesCount + s.commentsCount),
    }))
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Produk Herbal Lagi Hype</h1>
      <RankedList items={items} />
    </main>
  );
}
