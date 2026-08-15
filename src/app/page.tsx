import { asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { competitorSnapshots, productScores, products, trendSnapshots } from "@/db/schema";
import { CalendarIcon } from "./ui";
import { TopNav } from "./top-nav";
import { AlgorithmExplainer } from "./algorithm-explainer";
import { TopPicks } from "./top-picks";
import { TrendChart, type TrendSeries } from "./trend-chart";
import { OpportunityTable } from "./opportunity-table";

export const dynamic = "force-dynamic";

const NEW_BADGE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const CHECK_WINDOW_MAX_DAYS = 7;
const TREND_COLORS = ["var(--green)", "var(--gold)", "var(--terracotta)"];

// Isolates the impure Date read for the eslint react-hooks/purity rule —
// this is a Server Component re-fetched per request (force-dynamic), not a
// client component the compiler needs to memoize, so "now" is meant to
// differ on every render.
function currentTimestamp(): number {
  return Date.now();
}

export default async function DashboardPage() {
  // ponytail: loads every snapshot row on every page view; fine at v1 scale
  // (8-20 products), revisit if these tables grow large. Independent
  // queries, run concurrently instead of stacking round-trip latency.
  const [rows, allSnapshots, allCompetitorSnapshots] = await Promise.all([
    db
      .select({
        productId: products.id,
        name: products.name,
        firstSeenAt: products.firstSeenAt,
        priceRange: products.priceRange,
        specificity: products.specificity,
        processing: products.processing,
        form: products.form,
        hypeScore: productScores.hypeScore,
        opportunityScore: productScores.opportunityScore,
        opportunityRank: productScores.opportunityRank,
        computedAt: productScores.computedAt,
      })
      .from(products)
      .leftJoin(productScores, eq(products.id, productScores.productId)),
    db.select().from(trendSnapshots).orderBy(asc(trendSnapshots.snapshotDate)),
    db.select().from(competitorSnapshots).orderBy(asc(competitorSnapshots.snapshotDate)),
  ]);

  const latestSellerCount = new Map<number, number>();
  for (const row of allCompetitorSnapshots) {
    latestSellerCount.set(row.productId, row.sellerCount); // rows are asc by date, so the last write per product is the latest
  }

  const latestCaption = new Map<number, string>();
  for (const row of allSnapshots) {
    if (row.sampleCaption) latestCaption.set(row.productId, row.sampleCaption); // same ordering trick
  }

  const now = currentTimestamp();
  const items = rows.map((row) => {
    const history = Object.entries(
      allSnapshots
        .filter((s) => s.productId === row.productId)
        .reduce<Record<string, number>>((acc, s) => {
          // One snapshot row per (product, platform) per run — group by date
          // (summing across platforms) so the chart doesn't sawtooth between
          // TikTok/Instagram magnitudes.
          const k = s.snapshotDate.toISOString().slice(0, 10);
          acc[k] = (acc[k] ?? 0) + s.viewsCount + s.likesCount + s.commentsCount;
          return acc;
        }, {})
    ).map(([date, value]) => ({ date, value }));

    return {
      ...row,
      isNew: now - row.firstSeenAt.getTime() < NEW_BADGE_WINDOW_MS,
      sellerCount: latestSellerCount.get(row.productId) ?? null,
      sampleCaption: latestCaption.get(row.productId) ?? null,
      history,
    };
  });

  const topPicks = items
    .filter((i) => i.opportunityRank !== null)
    .sort((a, b) => a.opportunityRank! - b.opportunityRank!)
    .slice(0, 3);

  const trendSeries: TrendSeries[] = topPicks.map((p, i) => ({
    productId: p.productId,
    name: p.name,
    color: TREND_COLORS[i % TREND_COLORS.length],
    points: p.history,
  }));

  const example = topPicks[0]
    ? {
        name: topPicks[0].name,
        hypeScore: topPicks[0].hypeScore,
        sellerCount: topPicks[0].sellerCount,
        opportunityScore: topPicks[0].opportunityScore,
        opportunityRank: topPicks[0].opportunityRank,
      }
    : null;

  const lastComputedAt = items.reduce<Date | null>(
    (max, i) => (i.computedAt && (!max || i.computedAt > max) ? i.computedAt : max),
    null
  );
  const daysSince = lastComputedAt ? Math.floor((now - lastComputedAt.getTime()) / (1000 * 60 * 60 * 24)) : null;
  const overdue = daysSince !== null && daysSince > CHECK_WINDOW_MAX_DAYS;

  return (
    <main className="mx-auto max-w-[1400px] px-6 py-8 lg:px-10">
      <TopNav overdue={overdue} />

      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-semibold text-ink">Rekomendasi Penjualan Produk Herbal</h1>
          <p className="text-ink-secondary mt-1 max-w-xl text-[14px]">
            Pantau produk yang lagi ramai dibicarakan & seberapa ketat kompetisinya — sebelum yang lain mulai stok
            duluan.
          </p>
        </div>
        <span className="text-ink-secondary inline-flex items-center gap-1.5 text-[13px]">
          <CalendarIcon className="h-4 w-4" />
          Diperbarui:{" "}
          {lastComputedAt ? lastComputedAt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "belum pernah"}
        </span>
      </div>

      <div id="ringkasan" className="scroll-mt-24 mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <AlgorithmExplainer example={example} />
        </div>
        <div className="flex flex-col gap-6 lg:col-span-5">
          <TopPicks items={topPicks} />
          <TrendChart series={trendSeries} />
        </div>
      </div>

      <div id="produk" className="scroll-mt-24 mt-6">
        <OpportunityTable items={items} />
      </div>
    </main>
  );
}
