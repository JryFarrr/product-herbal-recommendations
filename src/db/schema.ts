import { pgTable, serial, text, integer, real, timestamp } from "drizzle-orm/pg-core";

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  category: text("category").notNull().default("herbal"),
  firstSeenAt: timestamp("first_seen_at", { mode: "date" }).notNull().defaultNow(),
  priceRange: text("price_range"),
  specificity: text("specificity", { enum: ["general", "disease_specific"] }),
  processing: text("processing", { enum: ["raw", "processed"] }),
  form: text("form", { enum: ["drink", "food"] }),
  certification: text("certification"),
  // Which part of the plant it is — a real gap for content-based similarity
  // (rhizome-based products should read as similar to each other, not to
  // flower-based ones). Descriptive/filter only, same as the rest; never
  // feeds any score.
  plantCategory: text("plant_category", {
    enum: ["rimpang", "daun", "bunga", "akar", "kulit_batang", "biji", "madu", "campuran"],
  }),
  // What the product actually is (the plant/herb + typical benefits) —
  // extraction only produces a bare name (e.g. "rose"), which isn't
  // self-explanatory. Manually researched/tagged, same as the other
  // descriptive attributes; never feeds any score.
  description: text("description"),
  // Fallback Instagram snapshot for the dashboard's "Lihat di Instagram"
  // card, used only when this product has no real per-scrape sample yet
  // (trend_snapshots.sample_post_url — see the ingest route). Found via a
  // manual web search of a real, verified seller account, not the Apify
  // pipeline. Never feeds any score — display only, same as description.
  manualIgPostUrl: text("manual_ig_post_url"),
  manualIgOwnerUsername: text("manual_ig_owner_username"),
});

export const trendSnapshots = pgTable("trend_snapshots", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id),
  platform: text("platform", { enum: ["tiktok", "instagram"] }).notNull(),
  snapshotDate: timestamp("snapshot_date", { mode: "date" }).notNull(),
  mentionsCount: integer("mentions_count").notNull(),
  // How many of the fixed category hashtags (#jamu, #herbal, dst — see
  // src/lib/hashtags.ts, currently 5 total) this product's posts were
  // found under in this run. A demand-breadth signal distinct from
  // mentionsCount: one hashtag with 50 posts vs. five hashtags with 10
  // posts each look identical to mentionsCount but aren't the same kind
  // of reach.
  hashtagSpread: integer("hashtag_spread").notNull().default(1),
  viewsCount: integer("views_count").notNull(),
  likesCount: integer("likes_count").notNull(),
  commentsCount: integer("comments_count").notNull(),
  // One representative caption from this run's aggregated posts for this
  // product (first one seen), not "the" caption — a single snapshot row
  // already sums many posts. Shown on the dashboard as "why is this
  // trending" evidence.
  sampleCaption: text("sample_caption"),
  // Real permalink + handle for the same representative post as
  // sampleCaption — lets the dashboard show an actual clickable Instagram
  // snapshot instead of just quoted text. Both null until a real scrape
  // (via the ingest cron or the backfill-instagram-snapshot skill) finds
  // one; never fabricated.
  samplePostUrl: text("sample_post_url"),
  sampleOwnerUsername: text("sample_owner_username"),
  pulledAt: timestamp("pulled_at", { mode: "date" }).notNull().defaultNow(),
});

export const competitorSnapshots = pgTable("competitor_snapshots", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id),
  snapshotDate: timestamp("snapshot_date", { mode: "date" }).notNull(),
  sellerCount: integer("seller_count").notNull(),
  pulledAt: timestamp("pulled_at", { mode: "date" }).notNull().defaultNow(),
});

export const productScores = pgTable("product_scores", {
  productId: integer("product_id")
    .primaryKey()
    .references(() => products.id),
  hypeScore: real("hype_score").notNull(),
  rank: integer("rank").notNull(),
  opportunityScore: real("opportunity_score"),
  opportunityRank: integer("opportunity_rank"),
  // The raw TOPSIS input criteria at compute time — not just the derived
  // score. Lets the UI show a demand-vs-competition view (e.g. a BCG-style
  // quadrant chart) without re-deriving from trend_snapshots.
  hashtagSpread: integer("hashtag_spread"),
  mentionBreadth: integer("mention_breadth"),
  computedAt: timestamp("computed_at", { mode: "date" }).notNull().defaultNow(),
});
