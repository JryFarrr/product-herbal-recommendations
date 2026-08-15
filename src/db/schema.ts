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
});

export const trendSnapshots = pgTable("trend_snapshots", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id),
  platform: text("platform", { enum: ["tiktok", "instagram"] }).notNull(),
  snapshotDate: timestamp("snapshot_date", { mode: "date" }).notNull(),
  mentionsCount: integer("mentions_count").notNull(),
  viewsCount: integer("views_count").notNull(),
  likesCount: integer("likes_count").notNull(),
  commentsCount: integer("comments_count").notNull(),
  // One representative caption from this run's aggregated posts for this
  // product (first one seen), not "the" caption — a single snapshot row
  // already sums many posts. Shown on the dashboard as "why is this
  // trending" evidence.
  sampleCaption: text("sample_caption"),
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
  computedAt: timestamp("computed_at", { mode: "date" }).notNull().defaultNow(),
});
