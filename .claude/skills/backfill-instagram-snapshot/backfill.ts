// See SKILL.md for why/when to run this. Cheap, idempotent, never touches
// scores: only UPDATEs the sample_post_url / sample_owner_username /
// sample_caption columns on an *existing* instagram trend_snapshots row.
// Products with no instagram row yet are reported and skipped — they need
// a real /api/cron/ingest run first (this never inserts a new row, since a
// fabricated all-zero engagement row would be a false "we scraped this"
// claim even though it can't move any score).
import { eq, and, desc } from "drizzle-orm";
import { db } from "../../../src/db/client";
import { products, trendSnapshots } from "../../../src/db/schema";
import { fetchPostsForHashtag } from "../../../src/lib/apify";
import { CATEGORY_HASHTAGS } from "../../../src/lib/hashtags";

const force = process.argv.includes("--force");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));

async function main() {
  const allProducts = await db.select().from(products);
  const targets = only.length > 0 ? allProducts.filter((p) => only.includes(p.name)) : allProducts;

  console.log(`Fetching Instagram posts across ${CATEGORY_HASHTAGS.length} tracked hashtags...`);
  const results = await Promise.allSettled(CATEGORY_HASHTAGS.map((h) => fetchPostsForHashtag(h, "instagram")));
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length === results.length) {
    console.error("All hashtag fetches failed — likely still rate-limited/quota-exhausted. First error:");
    console.error((failed[0] as PromiseRejectedResult).reason);
    process.exit(1);
  }
  const pool = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  console.log(`Pool: ${pool.length} posts (${failed.length} hashtag fetches failed)`);

  let updated = 0;
  let skippedHasData = 0;
  let noMatch = 0;
  let noRow = 0;

  for (const product of targets) {
    const [latestIg] = await db
      .select()
      .from(trendSnapshots)
      .where(and(eq(trendSnapshots.productId, product.id), eq(trendSnapshots.platform, "instagram")))
      .orderBy(desc(trendSnapshots.snapshotDate))
      .limit(1);

    if (!latestIg) {
      console.log(`  – ${product.name}: no instagram trend_snapshots row yet, skip (run /api/cron/ingest first)`);
      noRow += 1;
      continue;
    }
    if (latestIg.samplePostUrl && !force) {
      skippedHasData += 1;
      continue;
    }

    const nameLower = product.name.toLowerCase();
    const match = pool.find((post) => post.postUrl && post.caption.toLowerCase().includes(nameLower));
    if (!match) {
      console.log(`  – ${product.name}: no matching post in this pool`);
      noMatch += 1;
      continue;
    }

    await db
      .update(trendSnapshots)
      .set({ samplePostUrl: match.postUrl, sampleOwnerUsername: match.ownerUsername, sampleCaption: match.caption || latestIg.sampleCaption })
      .where(eq(trendSnapshots.id, latestIg.id));
    console.log(`  ✓ ${product.name}: ${match.postUrl} (@${match.ownerUsername ?? "?"})`);
    updated += 1;
  }

  console.log(`\nDone. updated=${updated} skipped(has data)=${skippedHasData} noMatch=${noMatch} noRow(needs ingest)=${noRow}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
