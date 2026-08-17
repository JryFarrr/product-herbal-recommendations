import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { competitorSnapshots, productScores, products, trendSnapshots } from "@/db/schema";
import { CalendarIcon } from "./ui";
import { AlgorithmExplainer } from "./algorithm-explainer";
import { TopPicks } from "./top-picks";
import { OpportunityTable } from "./opportunity-table";
import { BcgMatrix, classifyBcg, QUADRANT_LABEL, QUADRANT_REASON } from "./bcg-matrix";
import { findSimilarProducts } from "@/lib/similarity";
import { ChatWidget } from "./chat-widget";

export const dynamic = "force-dynamic";

const NEW_BADGE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

// Isolates the impure Date read for the eslint react-hooks/purity rule —
// this is a Server Component re-fetched per request (force-dynamic), not a
// client component the compiler needs to memoize, so "now" is meant to
// differ on every render.
function currentTimestamp(): number {
  return Date.now();
}

export default async function DashboardPage() {
  // ponytail: loads every row on every page view; fine at v1 scale
  // (small, hand-curated catalog). Independent queries, run concurrently.
  const [rows, allCompetitorSnapshots, allSnapshots] = await Promise.all([
    db
      .select({
        productId: products.id,
        name: products.name,
        firstSeenAt: products.firstSeenAt,
        priceRange: products.priceRange,
        specificity: products.specificity,
        processing: products.processing,
        form: products.form,
        plantCategory: products.plantCategory,
        description: products.description,
        hypeScore: productScores.hypeScore,
        opportunityScore: productScores.opportunityScore,
        opportunityRank: productScores.opportunityRank,
        hashtagSpread: productScores.hashtagSpread,
        mentionBreadth: productScores.mentionBreadth,
        computedAt: productScores.computedAt,
      })
      .from(products)
      .leftJoin(productScores, eq(products.id, productScores.productId)),
    db.select().from(competitorSnapshots),
    db.select().from(trendSnapshots),
  ]);

  const latestSellerCount = new Map<number, number>();
  for (const row of allCompetitorSnapshots) {
    latestSellerCount.set(row.productId, row.sellerCount);
  }

  const latestCaption = new Map<number, string>();
  for (const row of allSnapshots) {
    if (row.sampleCaption) latestCaption.set(row.productId, row.sampleCaption);
  }

  const now = currentTimestamp();
  const items = rows.map((row) => ({
    ...row,
    isNew: now - row.firstSeenAt.getTime() < NEW_BADGE_WINDOW_MS,
    sellerCount: latestSellerCount.get(row.productId) ?? null,
    sampleCaption: latestCaption.get(row.productId) ?? null,
  }));

  const quadrantByProduct = new Map(classifyBcg(items).map((c) => [c.productId, c.quadrant]));

  const topPicks = items
    .filter((i) => i.opportunityRank !== null)
    .sort((a, b) => a.opportunityRank! - b.opportunityRank!)
    .slice(0, 6)
    .map((p) => ({
      ...p,
      // Content-based filtering — separate from the opportunity formula,
      // uses each product's own attributes/description to find neighbors.
      similar: findSimilarProducts(p, items, 2).map((r) => r.product.name),
      quadrant: quadrantByProduct.get(p.productId) ?? null,
    }));

  // The worked-example panel stays at 3 regardless of how many top-pick
  // cards are shown — it's illustrative, not meant to list everything.
  const examples = topPicks.slice(0, 3).map((p) => ({
    name: p.name,
    sellerCount: p.sellerCount,
    opportunityScore: p.opportunityScore,
    opportunityRank: p.opportunityRank,
    quadrantLabel: p.quadrant ? QUADRANT_LABEL[p.quadrant] : null,
    quadrantReason: p.quadrant ? QUADRANT_REASON[p.quadrant] : null,
  }));

  const lastComputedAt = items.reduce<Date | null>(
    (max, i) => (i.computedAt && (!max || i.computedAt > max) ? i.computedAt : max),
    null
  );

  return (
    <main className="mx-auto max-w-[1400px] px-6 py-6 lg:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-[24px] font-semibold text-ink">Rekomendasi Penjualan Produk Herbal</h1>
        <span className="text-ink-secondary inline-flex items-center gap-1.5 text-[13px]">
          <CalendarIcon className="h-4 w-4" />
          Diperbarui:{" "}
          {lastComputedAt ? lastComputedAt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "belum pernah"}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <BcgMatrix items={items} highlightIds={topPicks.map((p) => p.productId)} />
        </div>
        <div className="lg:col-span-5">
          <TopPicks items={topPicks} />
        </div>
      </div>

      <div className="mt-4">
        <AlgorithmExplainer examples={examples} />
      </div>

      <div className="mt-4">
        <OpportunityTable items={items} />
      </div>

      <ChatWidget />
    </main>
  );
}
