# Recommendation & Opportunity Scoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the Revision 2 changes to the herbal hype recommendation system: swap Claude Haiku extraction for a local Ollama model (Qwen2.5-7B-Instruct), add Shopee competitor-density scraping, upgrade trend scoring from a fixed heuristic to a population-relative z-score, add a knowledge-based "opportunity score" combining trend + competitor density, and surface both as separate ranked dashboard views with descriptive-attribute filters.

**Architecture:** The existing ingestion pipeline (Apify hashtag scrape → dedupe → extract → resolve/create product → append snapshot → recompute scores) stays structurally the same, but the extraction step now calls a local Ollama server instead of the Anthropic API, a new competitor-scrape step runs after ingestion per discovered product, and the recompute step now produces two ranked outputs (`hype_score`/`rank` for pure trend, `opportunity_score`/`opportunity_rank` for trend + competitor density) instead of one. Because extraction now depends on a locally-running model, the ingestion route can only be triggered from a local `npm run dev` session, not a deployed Vercel Cron.

**Tech Stack:** Next.js (App Router, TypeScript) on Vercel (dashboard-read-only deploy), Neon Postgres via Drizzle ORM, Apify REST API (existing pattern, extended to a Shopee-search actor), Ollama local HTTP API (`/api/chat`, JSON mode) with `qwen2.5:7b`, Vitest.

## Global Constraints

- Extraction model: local Ollama, `qwen2.5:7b` (Qwen2.5-7B-Instruct) by default, overridable via `OLLAMA_MODEL` env var; host defaults to `http://localhost:11434`, overridable via `OLLAMA_HOST` — from spec Extraction engine.
- Extraction batching: unchanged, `CHUNK_SIZE = 40` captions per call — from existing `src/lib/extraction.ts`.
- Trend scoring window: unchanged, N=3 days — from spec Scoring.
- Trend growth-rate floor: unchanged, `GROWTH_FLOOR = 10` — from existing `src/lib/scoring.ts`.
- Z-score stddev floor: `STDDEV_EPSILON = 0.01` (spec names this "epsilon" without a value; this plan fixes it) — from spec Scoring.
- Opportunity score weights: `W_TREND = 0.6`, `W_COMPETITION = 0.4` — from spec Scoring, "start at 0.6/0.4".
- Competitor source: Shopee only, via Apify actor `xtracto/shopee-search` (or `APIFY_SHOPEE_ACTOR_ID` override) — from spec Approach (Competitor-density signal source), Instagram explicitly rejected.
- Descriptive attributes (`price_range`, `specificity`, `processing`, `form`) are filter/display fields only — they must never appear in the opportunity-score formula — from spec Non-goals and Scoring.
- A product needs ≥2 trend snapshots for `hype_score`, and both a `hype_score` and ≥1 competitor snapshot for `opportunity_score` — from spec Scoring.
- No per-seller accounts, no personalized/content-based recommendation — from spec Non-goals (unchanged from v1).
- No Vercel Cron trigger path in this revision — ingestion is manual-local only — from spec Trigger cadence.

---

### Task 1: Schema Migration for Revision 2

**Files:**
- Modify: `src/db/schema.ts`
- Create: new Drizzle migration (via `drizzle-kit generate`)

**Interfaces:**
- Consumes: existing `products`, `trendSnapshots`, `productScores` tables (from Task 1 of the original plan).
- Produces: 5 new nullable columns on `products` (`priceRange`, `specificity`, `processing`, `form`, `certification`); new table `competitorSnapshots`; 2 new nullable columns on `productScores` (`opportunityScore`, `opportunityRank`) — used by every later task in this plan.

- [ ] **Step 1: Update the schema**

Modify `src/db/schema.ts` to match exactly:

```ts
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
```

- [ ] **Step 2: Generate the migration**

```bash
npx drizzle-kit generate
```

Expected: a new SQL file appears under `drizzle/`, adding the 5 `products` columns, the `competitor_snapshots` table, and the 2 `product_scores` columns.

- [ ] **Step 3: Apply the migration**

Requires a live `DATABASE_URL` (see `.env.local`):

```bash
npx drizzle-kit migrate
```

Expected: applies with no errors.

- [ ] **Step 4: Verify the schema change**

```bash
npx drizzle-kit studio
```

Expected: `products` has the 5 new nullable columns, `competitor_snapshots` exists and is empty, `product_scores` has the 2 new nullable columns. Stop the studio process once confirmed.

- [ ] **Step 5: Commit**

```bash
git add src/db/schema.ts drizzle
git commit -m "feat: add competitor_snapshots table and opportunity/attribute columns"
```

---

### Task 2: Trend Scoring Upgrade — Population Z-Score (TDD)

**Files:**
- Modify: `src/lib/scoring.ts`
- Modify: `src/lib/scoring.test.ts`

**Interfaces:**
- Consumes: nothing (pure module, no DB) — unchanged from original.
- Produces: `computeGrowthRate(nowWindow, prevWindow): number`, `growthRateFromSnapshots(snapshots: SnapshotInput[], referenceDate: Date, windowDays?: number): number | null`, `computeTrendScores(growthRates: {productId: number; growthRate: number}[]): {productId: number; hypeScore: number}[]`, `rankProducts(scores: {productId: number; hypeScore: number}[]): {productId: number; hypeScore: number; rank: number}[]` (unchanged), type `SnapshotInput` (unchanged) — all from `@/lib/scoring`, used by Task 6. **Breaking change from the original module:** `computeHypeScore` and `scoreProductFromSnapshots` are removed/renamed — Task 6 is the only other task that imports this module, so there are no other call sites to update.

- [ ] **Step 1: Write the failing tests**

Replace the contents of `src/lib/scoring.test.ts` with:

```ts
import { describe, it, expect } from "vitest";
import { computeGrowthRate, growthRateFromSnapshots, computeTrendScores, rankProducts } from "./scoring";

describe("computeGrowthRate", () => {
  it("scores rising engagement positively", () => {
    const now = { mentions: 10, views: 900, likes: 90, comments: 10 };
    const prev = { mentions: 5, views: 300, likes: 30, comments: 5 };
    expect(computeGrowthRate(now, prev)).toBeGreaterThan(0);
  });

  it("scores falling engagement negatively", () => {
    const now = { mentions: 2, views: 100, likes: 10, comments: 2 };
    const prev = { mentions: 10, views: 900, likes: 90, comments: 10 };
    expect(computeGrowthRate(now, prev)).toBeLessThan(0);
  });

  it("does not divide by zero when prev engagement is zero", () => {
    const now = { mentions: 1, views: 20, likes: 2, comments: 0 };
    const prev = { mentions: 0, views: 0, likes: 0, comments: 0 };
    const rate = computeGrowthRate(now, prev);
    expect(Number.isFinite(rate)).toBe(true);
  });
});

describe("growthRateFromSnapshots", () => {
  const day = (n: number) => new Date(`2026-08-${String(n).padStart(2, "0")}T00:00:00Z`);

  it("returns null with fewer than 2 snapshots", () => {
    const snapshots = [
      { snapshotDate: day(10), mentionsCount: 1, viewsCount: 10, likesCount: 1, commentsCount: 0 },
    ];
    expect(growthRateFromSnapshots(snapshots, day(11))).toBeNull();
  });

  it("computes a growth rate using a 3-day window split", () => {
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 1, viewsCount: 50, likesCount: 5, commentsCount: 1 },
      { snapshotDate: day(9), mentionsCount: 5, viewsCount: 500, likesCount: 50, commentsCount: 10 },
    ];
    const rate = growthRateFromSnapshots(snapshots, day(11), 3);
    expect(rate).not.toBeNull();
    expect(rate).toBeGreaterThan(0);
  });
});

describe("computeTrendScores", () => {
  it("returns an empty array for empty input", () => {
    expect(computeTrendScores([])).toEqual([]);
  });

  it("scores products relative to the population mean/stddev", () => {
    const scores = computeTrendScores([
      { productId: 1, growthRate: 1.0 },
      { productId: 2, growthRate: 2.0 },
      { productId: 3, growthRate: 3.0 },
    ]);
    // productId 2's growthRate equals the population mean -> z-score ~0
    const middle = scores.find((s) => s.productId === 2)!;
    expect(middle.hypeScore).toBeCloseTo(0, 5);
    // productId 3 grew fastest -> highest z-score
    const fastest = scores.find((s) => s.productId === 3)!;
    expect(fastest.hypeScore).toBeGreaterThan(middle.hypeScore);
  });

  it("does not divide by zero when every growth rate is identical", () => {
    const scores = computeTrendScores([
      { productId: 1, growthRate: 0.5 },
      { productId: 2, growthRate: 0.5 },
    ]);
    for (const s of scores) {
      expect(Number.isFinite(s.hypeScore)).toBe(true);
    }
  });
});

describe("rankProducts", () => {
  it("ranks by hypeScore descending", () => {
    const ranked = rankProducts([
      { productId: 1, hypeScore: 0.5 },
      { productId: 2, hypeScore: 2.1 },
      { productId: 3, hypeScore: -0.3 },
    ]);
    expect(ranked.map((r) => r.productId)).toEqual([2, 1, 3]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `computeGrowthRate`, `growthRateFromSnapshots`, `computeTrendScores` don't exist yet.

- [ ] **Step 3: Implement the upgraded scoring module**

Replace the contents of `src/lib/scoring.ts` with:

```ts
export type EngagementWindow = {
  mentions: number;
  views: number;
  likes: number;
  comments: number;
};

export type SnapshotInput = {
  snapshotDate: Date;
  mentionsCount: number;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
};

const GROWTH_FLOOR = 10;
const STDDEV_EPSILON = 0.01;

function engagementTotal(w: EngagementWindow): number {
  return w.views + w.likes + w.comments;
}

export function computeGrowthRate(nowWindow: EngagementWindow, prevWindow: EngagementWindow): number {
  const now = engagementTotal(nowWindow);
  const prev = engagementTotal(prevWindow);
  return (now - prev) / Math.max(prev, GROWTH_FLOOR);
}

function sumWindow(rows: SnapshotInput[]): EngagementWindow {
  return rows.reduce(
    (acc, r) => ({
      mentions: acc.mentions + r.mentionsCount,
      views: acc.views + r.viewsCount,
      likes: acc.likes + r.likesCount,
      comments: acc.comments + r.commentsCount,
    }),
    { mentions: 0, views: 0, likes: 0, comments: 0 }
  );
}

export function growthRateFromSnapshots(
  snapshots: SnapshotInput[],
  referenceDate: Date,
  windowDays = 3
): number | null {
  if (snapshots.length < 2) return null;

  const cutoff = new Date(referenceDate);
  cutoff.setDate(cutoff.getDate() - windowDays);

  const nowWindow = snapshots.filter((s) => s.snapshotDate >= cutoff);
  const prevWindow = snapshots.filter((s) => s.snapshotDate < cutoff);
  if (nowWindow.length === 0 || prevWindow.length === 0) return null;

  return computeGrowthRate(sumWindow(nowWindow), sumWindow(prevWindow));
}

export function computeTrendScores(
  growthRates: { productId: number; growthRate: number }[]
): { productId: number; hypeScore: number }[] {
  if (growthRates.length === 0) return [];

  const values = growthRates.map((g) => g.growthRate);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  const stddev = Math.sqrt(variance);

  return growthRates.map((g) => ({
    productId: g.productId,
    hypeScore: (g.growthRate - mean) / Math.max(stddev, STDDEV_EPSILON),
  }));
}

export function rankProducts(
  scores: { productId: number; hypeScore: number }[]
): { productId: number; hypeScore: number; rank: number }[] {
  return [...scores]
    .sort((a, b) => b.hypeScore - a.hypeScore)
    .map((s, i) => ({ ...s, rank: i + 1 }));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `scoring.test.ts` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scoring.ts src/lib/scoring.test.ts
git commit -m "feat: upgrade trend scoring to a population-relative z-score"
```

---

### Task 3: Opportunity Scoring Module (TDD)

**Files:**
- Create: `src/lib/opportunity.ts`
- Test: `src/lib/opportunity.test.ts`

**Interfaces:**
- Consumes: nothing directly (pure module) — but its input shapes match `computeTrendScores`'s output (Task 2) and the `sellerCount` data Task 4/6 will read from `competitor_snapshots`.
- Produces: `computeOpportunityScores(trendScores: {productId: number; hypeScore: number}[], competitorData: {productId: number; sellerCount: number}[]): {productId: number; opportunityScore: number}[]`, `rankOpportunities(scores: {productId: number; opportunityScore: number}[]): {productId: number; opportunityScore: number; opportunityRank: number}[]` — from `@/lib/opportunity`, used by Task 6.

- [ ] **Step 1: Write the failing tests**

`src/lib/opportunity.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { computeOpportunityScores, rankOpportunities } from "./opportunity";

describe("computeOpportunityScores", () => {
  it("returns an empty array when no product has both trend and competitor data", () => {
    const result = computeOpportunityScores(
      [{ productId: 1, hypeScore: 1.0 }],
      [{ productId: 2, sellerCount: 3 }]
    );
    expect(result).toEqual([]);
  });

  it("only scores products present in both inputs", () => {
    const result = computeOpportunityScores(
      [
        { productId: 1, hypeScore: 1.0 },
        { productId: 2, hypeScore: 2.0 },
      ],
      [{ productId: 1, sellerCount: 5 }]
    );
    expect(result).toHaveLength(1);
    expect(result[0].productId).toBe(1);
  });

  it("scores a product with high trend and low competition above one with low trend and high competition", () => {
    const result = computeOpportunityScores(
      [
        { productId: 1, hypeScore: 2.0 },
        { productId: 2, hypeScore: -1.0 },
      ],
      [
        { productId: 1, sellerCount: 2 },
        { productId: 2, sellerCount: 50 },
      ]
    );
    const first = result.find((r) => r.productId === 1)!;
    const second = result.find((r) => r.productId === 2)!;
    expect(first.opportunityScore).toBeGreaterThan(second.opportunityScore);
  });

  it("does not divide by zero when every eligible product has identical scores", () => {
    const result = computeOpportunityScores(
      [
        { productId: 1, hypeScore: 1.0 },
        { productId: 2, hypeScore: 1.0 },
      ],
      [
        { productId: 1, sellerCount: 10 },
        { productId: 2, sellerCount: 10 },
      ]
    );
    for (const r of result) {
      expect(Number.isFinite(r.opportunityScore)).toBe(true);
    }
  });
});

describe("rankOpportunities", () => {
  it("ranks by opportunityScore descending", () => {
    const ranked = rankOpportunities([
      { productId: 1, opportunityScore: 0.3 },
      { productId: 2, opportunityScore: 0.9 },
      { productId: 3, opportunityScore: 0.1 },
    ]);
    expect(ranked.map((r) => r.productId)).toEqual([2, 1, 3]);
    expect(ranked.map((r) => r.opportunityRank)).toEqual([1, 2, 3]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `opportunity.ts` does not exist yet.

- [ ] **Step 3: Implement the opportunity scoring module**

`src/lib/opportunity.ts`:

```ts
const W_TREND = 0.6;
const W_COMPETITION = 0.4;

function competitorSignal(sellerCount: number): number {
  return 1 / Math.max(sellerCount, 1);
}

function normalizer(values: number[]): (v: number) => number {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  return (v: number) => (range === 0 ? 0.5 : (v - min) / range);
}

export function computeOpportunityScores(
  trendScores: { productId: number; hypeScore: number }[],
  competitorData: { productId: number; sellerCount: number }[]
): { productId: number; opportunityScore: number }[] {
  const competitorMap = new Map(competitorData.map((c) => [c.productId, c.sellerCount]));
  const eligible = trendScores.filter((t) => competitorMap.has(t.productId));
  if (eligible.length === 0) return [];

  const trendNormalize = normalizer(eligible.map((t) => t.hypeScore));
  const signals = eligible.map((t) => competitorSignal(competitorMap.get(t.productId)!));
  const competitionNormalize = normalizer(signals);

  return eligible.map((t) => {
    const signal = competitorSignal(competitorMap.get(t.productId)!);
    return {
      productId: t.productId,
      opportunityScore:
        W_TREND * trendNormalize(t.hypeScore) + W_COMPETITION * competitionNormalize(signal),
    };
  });
}

export function rankOpportunities(
  scores: { productId: number; opportunityScore: number }[]
): { productId: number; opportunityScore: number; opportunityRank: number }[] {
  return [...scores]
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .map((s, i) => ({ ...s, opportunityRank: i + 1 }));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `opportunity.test.ts` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/opportunity.ts src/lib/opportunity.test.ts
git commit -m "feat: add knowledge-based opportunity scoring module"
```

---

### Task 4: Shopee Competitor Module (TDD)

**Files:**
- Create: `src/lib/shopee.ts`
- Test: `src/lib/shopee.test.ts`

**Interfaces:**
- Consumes: nothing (calls `fetch` directly; mocked in tests) — follows the same `runApifyActor`-style pattern as `src/lib/apify.ts`.
- Produces: `countShopeeSellersForProduct(productName: string): Promise<number>` — from `@/lib/shopee`, used by Task 7.

- [ ] **Step 1: Write the failing tests**

`src/lib/shopee.test.ts`:

```ts
import { describe, it, expect, vi, afterEach } from "vitest";
import { countShopeeSellersForProduct } from "./shopee";

describe("countShopeeSellersForProduct", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("counts distinct seller/shop accounts across returned listings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { itemId: "1", shopId: "shop-a", name: "Kunyit Asam 250ml" },
          { itemId: "2", shopId: "shop-b", name: "Kunyit Asam Segar" },
          { itemId: "3", shopId: "shop-a", name: "Kunyit Asam Botolan" },
        ],
      })
    );

    const count = await countShopeeSellersForProduct("kunyit asam");

    expect(count).toBe(2);
  });

  it("returns 0 when no listings are found", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => [] })
    );

    const count = await countShopeeSellersForProduct("produk yang tidak ada");

    expect(count).toBe(0);
  });

  it("throws when the actor call fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: async () => "actor error",
      })
    );

    await expect(countShopeeSellersForProduct("kunyit asam")).rejects.toThrow("Shopee actor");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `shopee.ts` does not exist yet.

- [ ] **Step 3: Implement the Shopee competitor module**

`src/lib/shopee.ts`:

```ts
const SHOPEE_ACTOR = process.env.APIFY_SHOPEE_ACTOR_ID ?? "xtracto~shopee-search";

// Field names are a best-effort guess at this actor's dataset shape,
// defended with fallbacks the same way src/lib/apify.ts handles
// actor-to-actor field variance. Verify against real output during
// Task 9's manual check and adjust the fallback chain if the actor
// returns different field names.
type ShopeeSearchItem = {
  shopId?: string | number;
  shop_id?: string | number;
  sellerId?: string | number;
};

async function runShopeeActor(actorId: string, input: Record<string, unknown>): Promise<ShopeeSearchItem[]> {
  const token = process.env.APIFY_TOKEN;
  const url = `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${token}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`Shopee actor ${actorId} failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

export async function countShopeeSellersForProduct(productName: string): Promise<number> {
  const items = await runShopeeActor(SHOPEE_ACTOR, { keyword: productName, limit: 40 });

  const shopIds = new Set(
    items
      .map((item) => item.shopId ?? item.shop_id ?? item.sellerId)
      .filter((id): id is string | number => id !== undefined)
      .map(String)
  );

  return shopIds.size;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `shopee.test.ts` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/shopee.ts src/lib/shopee.test.ts
git commit -m "feat: add Shopee competitor-density module"
```

---

### Task 5: Extraction Module — Swap Claude Haiku for Local Ollama (TDD)

**Files:**
- Modify: `src/lib/extraction.ts`
- Modify: `src/lib/extraction.test.ts`

**Interfaces:**
- Consumes: nothing directly (calls the local Ollama HTTP API; mocked in tests).
- Produces: `extractProductMentions(captions: string[]): Promise<string[][]>` from `@/lib/extraction` — same signature as before, result parallel to input array — used by Task 7. Callers do not need to change.

- [ ] **Step 1: Write the failing tests**

Replace the contents of `src/lib/extraction.test.ts` with:

```ts
import { describe, it, expect, vi, afterEach } from "vitest";
import { extractProductMentions } from "./extraction";

describe("extractProductMentions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps results back to input order by index, regardless of response order", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          message: {
            content: JSON.stringify({
              results: [
                { index: 1, products: ["kunyit asam", "beras kencur"] },
                { index: 0, products: [] },
              ],
            }),
          },
        }),
      })
    );

    const result = await extractProductMentions([
      "sehat itu pilihan #herbal",
      "kunyit asem vs beras kencur, favorit kalian yang mana?",
    ]);

    expect(result).toEqual([[], ["kunyit asam", "beras kencur"]]);
  });

  it("returns an empty array for a caption with no product mentioned", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          message: { content: JSON.stringify({ results: [{ index: 0, products: [] }] }) },
        }),
      })
    );

    const result = await extractProductMentions(["promo hari ini #herbal"]);

    expect(result).toEqual([[]]);
  });

  it("returns [] immediately for empty input without calling the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractProductMentions([]);

    expect(result).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats missing message content as no results for that chunk instead of throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    );

    const result = await extractProductMentions(["a caption", "another caption"]);

    expect(result).toEqual([[], []]);
  });

  it("treats a non-JSON response as no results for that chunk instead of throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ message: { content: "this is not json" } }),
      })
    );

    const result = await extractProductMentions(["a caption"]);

    expect(result).toEqual([[]]);
  });

  it("chunks input larger than CHUNK_SIZE into multiple API calls", async () => {
    const captions = Array.from({ length: 85 }, (_, i) => `caption ${i}`);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        message: { content: JSON.stringify({ results: [{ index: 0, products: ["produk"] }] }) },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractProductMentions(captions);

    // 85 captions / 40 per chunk => 3 calls (40, 40, 5)
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result).toHaveLength(85);
    expect(result[0]).toEqual(["produk"]);
    expect(result[40]).toEqual(["produk"]);
    expect(result[80]).toEqual(["produk"]);
    expect(result[1]).toEqual([]);
  });

  it("throws when the Ollama request itself fails (connection/HTTP error)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "model error" })
    );

    await expect(extractProductMentions(["a caption"])).rejects.toThrow("Ollama request");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — the mocked `fetch` shape doesn't match the current Anthropic-SDK-based implementation.

- [ ] **Step 3: Implement the Ollama-based extraction module**

Replace the contents of `src/lib/extraction.ts` with:

```ts
import { z } from "zod";

const OLLAMA_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";

const ExtractionSchema = z.object({
  results: z.array(
    z.object({
      index: z.number(),
      products: z.array(z.string()),
    })
  ),
});

const EXTRACTION_PROMPT = `You are extracting specific herbal/jamu product names from Indonesian TikTok/Instagram captions.

Rules:
- Only extract SPECIFIC named herbal products (e.g. "kunyit asam", "madu hutan", "temulawak", "jahe merah", "sarang semut", "beras kencur").
- Do NOT extract generic wellness words ("sehat", "herbal" on its own, "obat alami") or promotional words ("diskon", "promo").
- Normalize spelling/naming variants to one canonical Indonesian name (e.g. "kunyit asem", "jamu kunyit asam" both become "kunyit asam").
- A caption can mention zero, one, or multiple products.
- Return exactly one result per input caption, in any order, using the given index to match it back.
- Respond with ONLY a JSON object of the exact shape {"results": [{"index": number, "products": string[]}, ...]} — no other text.`;

const CHUNK_SIZE = 40;

export async function extractProductMentions(captions: string[]): Promise<string[][]> {
  if (captions.length === 0) return [];

  const results: string[][] = [];
  for (let i = 0; i < captions.length; i += CHUNK_SIZE) {
    results.push(...(await extractChunk(captions.slice(i, i + CHUNK_SIZE))));
  }
  return results;
}

async function extractChunk(captions: string[]): Promise<string[][]> {
  const numbered = captions.map((c, i) => `${i}. ${c}`).join("\n");

  const res = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: [{ role: "user", content: `${EXTRACTION_PROMPT}\n\nCaptions:\n${numbered}` }],
      format: "json",
      stream: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  const content: string | undefined = data.message?.content;
  if (!content) {
    console.warn("extractChunk: missing message content, treating chunk as no results");
    return captions.map(() => []);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    console.warn("extractChunk: model did not return valid JSON, treating chunk as no results");
    return captions.map(() => []);
  }

  const validated = ExtractionSchema.safeParse(parsed);
  if (!validated.success) {
    console.warn("extractChunk: JSON did not match expected schema, treating chunk as no results");
    return captions.map(() => []);
  }

  const byIndex = new Map(validated.data.results.map((r) => [r.index, r.products]));
  return captions.map((_, i) => byIndex.get(i) ?? []);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `extraction.test.ts` tests PASS.

- [ ] **Step 5: Remove the now-unused Anthropic dependency (optional cleanup)**

`@anthropic-ai/sdk` is no longer imported anywhere. Check with:

```bash
grep -rl "@anthropic-ai/sdk" src/
```

Expected: no matches. If clean, remove the dependency:

```bash
npm uninstall @anthropic-ai/sdk
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/extraction.ts src/lib/extraction.test.ts package.json package-lock.json
git commit -m "feat: swap Claude Haiku extraction for local Ollama (qwen2.5:7b)"
```

---

### Task 6: Recompute Orchestration Update

**Files:**
- Modify: `src/lib/recompute.ts`

**Interfaces:**
- Consumes: `db`, `products`, `trendSnapshots`, `competitorSnapshots`, `productScores` (Task 1); `growthRateFromSnapshots`, `computeTrendScores`, `rankProducts` (Task 2); `computeOpportunityScores`, `rankOpportunities` (Task 3).
- Produces: `recomputeScores(): Promise<void>` from `@/lib/recompute` — same signature as before, used by Task 7.

- [ ] **Step 1: Implement the updated recompute function**

Replace the contents of `src/lib/recompute.ts` with:

```ts
import { eq, notInArray } from "drizzle-orm";
import { db } from "@/db/client";
import { products, trendSnapshots, competitorSnapshots, productScores } from "@/db/schema";
import { growthRateFromSnapshots, computeTrendScores, rankProducts } from "@/lib/scoring";
import { computeOpportunityScores, rankOpportunities } from "@/lib/opportunity";

export async function recomputeScores(): Promise<void> {
  const allProducts = await db.select().from(products);
  const now = new Date();

  const growthRates: { productId: number; growthRate: number }[] = [];
  for (const product of allProducts) {
    const snapshots = await db
      .select()
      .from(trendSnapshots)
      .where(eq(trendSnapshots.productId, product.id));

    const growthRate = growthRateFromSnapshots(snapshots, now);
    if (growthRate !== null) {
      growthRates.push({ productId: product.id, growthRate });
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

  const opportunityScores = computeOpportunityScores(trendScores, competitorData);
  const opportunityRanked = rankOpportunities(opportunityScores);
  const opportunityByProduct = new Map(opportunityRanked.map((o) => [o.productId, o]));

  const keep = ranked.map((r) => r.productId);
  await db.delete(productScores).where(keep.length ? notInArray(productScores.productId, keep) : undefined);

  for (const { productId, hypeScore, rank } of ranked) {
    const opportunity = opportunityByProduct.get(productId);
    const values = {
      productId,
      hypeScore,
      rank,
      opportunityScore: opportunity?.opportunityScore ?? null,
      opportunityRank: opportunity?.opportunityRank ?? null,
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
```

This is a thin DB-orchestration wrapper around the already-tested pure logic in Tasks 2 and 3; per the spec's testing section, it's covered by the manual end-to-end check in Task 9 rather than an automated test — matching how the original plan treated this same module.

- [ ] **Step 2: Verify it type-checks**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/recompute.ts
git commit -m "feat: compute opportunity score alongside trend score in recompute"
```

---

### Task 7: Ingest Route Update — Local Extraction + Competitor Scrape

**Files:**
- Modify: `src/app/api/cron/ingest/route.ts`
- Modify: `src/app/api/cron/ingest/route.test.ts`

**Interfaces:**
- Consumes: `db`, `trendSnapshots`, `competitorSnapshots` (Task 1); `CATEGORY_HASHTAGS` (existing); `fetchPostsForHashtag`, `Platform`, `RawPost` (existing); `dedupePosts` (existing); `extractProductMentions` (Task 5); `resolveProductId` (existing); `countShopeeSellersForProduct` (Task 4); `recomputeScores` (Task 6).
- Produces: `GET` route handler at `/api/cron/ingest`, same auth contract as before — used by Task 9's manual verification.

- [ ] **Step 1: Update the route test**

Modify `src/app/api/cron/ingest/route.test.ts` to add a mock for the new Shopee module — the file should read:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/hashtags", () => ({ CATEGORY_HASHTAGS: [] }));
vi.mock("@/lib/apify", () => ({ fetchPostsForHashtag: vi.fn() }));
vi.mock("@/lib/posts", () => ({ dedupePosts: vi.fn(() => []) }));
vi.mock("@/lib/extraction", () => ({ extractProductMentions: vi.fn(() => []) }));
vi.mock("@/lib/products", () => ({ resolveProductId: vi.fn() }));
vi.mock("@/lib/shopee", () => ({ countShopeeSellersForProduct: vi.fn() }));
vi.mock("@/db/client", () => ({ db: { insert: vi.fn() } }));
vi.mock("@/lib/recompute", () => ({ recomputeScores: vi.fn() }));

import { GET } from "./route";

describe("GET /api/cron/ingest", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "test-secret";
  });

  it("rejects requests without a valid CRON_SECRET", async () => {
    const request = new Request("http://localhost/api/cron/ingest");
    const response = await GET(request);
    expect(response.status).toBe(401);
  });

  it("rejects 'Bearer undefined' when CRON_SECRET is unset (fail closed, not open)", async () => {
    delete process.env.CRON_SECRET;
    const request = new Request("http://localhost/api/cron/ingest", {
      headers: { authorization: "Bearer undefined" },
    });
    const response = await GET(request);
    expect(response.status).toBe(401);
  });

  it("accepts requests with a valid CRON_SECRET", async () => {
    const request = new Request("http://localhost/api/cron/ingest", {
      headers: { authorization: "Bearer test-secret" },
    });
    const response = await GET(request);
    expect(response.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `route.ts` doesn't import `@/lib/shopee` yet, and the mock is unused (not a failure by itself, but confirms the baseline before the route change).

- [ ] **Step 3: Implement the route**

Replace the contents of `src/app/api/cron/ingest/route.ts` with:

```ts
import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { trendSnapshots, competitorSnapshots } from "@/db/schema";
import { CATEGORY_HASHTAGS } from "@/lib/hashtags";
import { fetchPostsForHashtag, type Platform, type RawPost } from "@/lib/apify";
import { dedupePosts } from "@/lib/posts";
import { extractProductMentions } from "@/lib/extraction";
import { resolveProductId } from "@/lib/products";
import { countShopeeSellersForProduct } from "@/lib/shopee";
import { recomputeScores } from "@/lib/recompute";

export const maxDuration = 300;

const PLATFORMS: Platform[] = ["tiktok", "instagram"];

type Aggregate = { mentions: number; views: number; likes: number; comments: number };

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const discoveredProducts = new Map<string, number>();

  for (const platform of PLATFORMS) {
    const allPosts: RawPost[] = [];
    const results = await Promise.allSettled(
      CATEGORY_HASHTAGS.map((hashtag) => fetchPostsForHashtag(hashtag, platform))
    );
    for (const [i, result] of results.entries()) {
      if (result.status === "fulfilled") {
        allPosts.push(...result.value);
      } else {
        console.error(`ingest failed for hashtag=${CATEGORY_HASHTAGS[i]} platform=${platform}`, result.reason);
      }
    }

    const uniquePosts = dedupePosts(allPosts);
    if (uniquePosts.length === 0) continue;

    let mentionsByProduct: string[][];
    try {
      mentionsByProduct = await extractProductMentions(uniquePosts.map((p) => p.caption));
    } catch (err) {
      console.error(`extraction failed for platform=${platform}`, err);
      continue;
    }

    const aggregates = new Map<string, Aggregate>();
    uniquePosts.forEach((post, i) => {
      for (const productName of mentionsByProduct[i]) {
        const existing = aggregates.get(productName) ?? { mentions: 0, views: 0, likes: 0, comments: 0 };
        existing.mentions += 1;
        existing.views += post.views;
        existing.likes += post.likes;
        existing.comments += post.comments;
        aggregates.set(productName, existing);
      }
    });

    for (const [productName, agg] of aggregates) {
      const productId = await resolveProductId(productName);
      discoveredProducts.set(productName, productId);
      await db.insert(trendSnapshots).values({
        productId,
        platform,
        snapshotDate: new Date(),
        mentionsCount: agg.mentions,
        viewsCount: agg.views,
        likesCount: agg.likes,
        commentsCount: agg.comments,
      });
    }
  }

  for (const [productName, productId] of discoveredProducts) {
    try {
      const sellerCount = await countShopeeSellersForProduct(productName);
      await db.insert(competitorSnapshots).values({
        productId,
        snapshotDate: new Date(),
        sellerCount,
      });
    } catch (err) {
      console.error(`competitor scrape failed for product=${productName}`, err);
    }
  }

  await recomputeScores();

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `route.test.ts` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/cron/ingest
git commit -m "feat: run Shopee competitor scrape after ingestion, use local extraction"
```

---

### Task 8: Dashboard — Opportunity View and Attribute Filters

**Files:**
- Modify: `src/app/ranked-list.tsx`
- Modify: `src/app/page.tsx`
- Create: `src/app/product-filters.tsx`
- Create: `src/app/dashboard-client.tsx`

**Interfaces:**
- Consumes: `db`, `products`, `productScores`, `trendSnapshots` (Task 1).
- Produces: the updated seller-facing dashboard with two ranked views and attribute filters. Terminal — no later task depends on it.

- [ ] **Step 1: Update the ranked-list component to support both score variants**

Replace the contents of `src/app/ranked-list.tsx` with:

```tsx
type Item = {
  productId: number;
  name: string;
  hypeScore: number | null;
  rank: number | null;
  opportunityScore: number | null;
  opportunityRank: number | null;
  history: number[];
  isNew: boolean;
  priceRange: string | null;
  specificity: string | null;
  processing: string | null;
  form: string | null;
};

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${20 - ((v - min) / range) * 20}`)
    .join(" ");

  return (
    <svg viewBox="0 0 100 20" className="h-6 w-24 text-emerald-600" preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function RankedList({ items, variant }: { items: Item[]; variant: "trend" | "opportunity" }) {
  const sorted = [...items].sort((a, b) => {
    const ra = (variant === "trend" ? a.rank : a.opportunityRank) ?? Infinity;
    const rb = (variant === "trend" ? b.rank : b.opportunityRank) ?? Infinity;
    return ra === rb ? 0 : ra - rb;
  });

  return (
    <ol className="flex flex-col gap-3">
      {sorted.map((item) => {
        const score = variant === "trend" ? item.hypeScore : item.opportunityScore;
        return (
          <li
            key={item.productId}
            className="flex items-center justify-between rounded border border-gray-200 p-4"
          >
            <div>
              <div className="font-medium">
                {item.name}
                {item.isNew && <span className="ml-2 text-xs text-amber-600">🆕 baru terdeteksi</span>}
              </div>
              {score === null ? (
                <div className="text-sm text-gray-400">belum cukup data</div>
              ) : (
                <div className="text-sm text-gray-500">skor: {score.toFixed(2)}</div>
              )}
            </div>
            <Sparkline values={item.history} />
          </li>
        );
      })}
    </ol>
  );
}

export type { Item as RankedListItem };
```

- [ ] **Step 2: Write the client-side attribute filter component**

`src/app/product-filters.tsx` — a presentational component only; the filter *state* lives in `DashboardClient` (Step 3) since both `RankedList` variants need to react to the same filters:

```tsx
"use client";

import type { RankedListItem } from "./ranked-list";

export type Filters = {
  priceRange: string | null;
  specificity: string | null;
  processing: string | null;
  form: string | null;
};

function uniqueValues(items: RankedListItem[], key: keyof Filters): string[] {
  const values = new Set(items.map((i) => i[key]).filter((v): v is string => v !== null));
  return [...values].sort();
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: string[];
  onChange: (v: string | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-gray-500">{label}</span>
      <select
        className="rounded border border-gray-300 p-1"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
      >
        <option value="">Semua</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ProductFilters({
  items,
  filters,
  onChange,
}: {
  items: RankedListItem[];
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  return (
    <div className="mb-6 flex flex-wrap gap-4">
      <FilterSelect
        label="Range harga"
        value={filters.priceRange}
        options={uniqueValues(items, "priceRange")}
        onChange={(v) => onChange({ ...filters, priceRange: v })}
      />
      <FilterSelect
        label="Spesifikasi"
        value={filters.specificity}
        options={uniqueValues(items, "specificity")}
        onChange={(v) => onChange({ ...filters, specificity: v })}
      />
      <FilterSelect
        label="Pengolahan"
        value={filters.processing}
        options={uniqueValues(items, "processing")}
        onChange={(v) => onChange({ ...filters, processing: v })}
      />
      <FilterSelect
        label="Bentuk"
        value={filters.form}
        options={uniqueValues(items, "form")}
        onChange={(v) => onChange({ ...filters, form: v })}
      />
    </div>
  );
}
```

- [ ] **Step 3: Wire the filter state into a client wrapper**

The filter needs client-side state (`useState`), but the page itself is a server component reading from the database — split the interactive part into its own client component that receives the already-fetched items as props.

`src/app/dashboard-client.tsx`:

```tsx
"use client";

import { useState } from "react";
import { RankedList, type RankedListItem } from "./ranked-list";
import { ProductFilters, type Filters } from "./product-filters";

const EMPTY_FILTERS: Filters = { priceRange: null, specificity: null, processing: null, form: null };

export function DashboardClient({ items }: { items: RankedListItem[] }) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  const filtered = items.filter(
    (item) =>
      (filters.priceRange === null || item.priceRange === filters.priceRange) &&
      (filters.specificity === null || item.specificity === filters.specificity) &&
      (filters.processing === null || item.processing === filters.processing) &&
      (filters.form === null || item.form === filters.form)
  );

  return (
    <>
      <ProductFilters items={items} filters={filters} onChange={setFilters} />

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold">Lagi Nge-tren</h2>
        <RankedList items={filtered} variant="trend" />
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold">Berpotensi Dijual</h2>
        <RankedList items={filtered} variant="opportunity" />
      </section>
    </>
  );
}
```

- [ ] **Step 4: Update the dashboard page to fetch and pass the new fields**

Replace the contents of `src/app/page.tsx` with:

```tsx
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
```

- [ ] **Step 5: Verify the build passes**

Run: `npx tsc --noEmit`
Expected: no errors. (`npm run build` needs a live `DATABASE_URL` to fully verify — covered in Task 9.)

- [ ] **Step 6: Commit**

```bash
git add src/app/page.tsx src/app/ranked-list.tsx src/app/product-filters.tsx src/app/dashboard-client.tsx
git commit -m "feat: add opportunity-score dashboard view and attribute filters"
```

---

### Task 9: Manual End-to-End Verification (local-only, this is how it actually runs now)

**Files:** none (verification only).

**Interfaces:** none — terminal task.

- [ ] **Step 1: Install and start Ollama, pull the model**

```bash
brew install ollama   # or the platform-appropriate install method
ollama serve &         # if not already running as a background service
ollama pull qwen2.5:7b
```

Expected: `ollama list` shows `qwen2.5:7b`.

- [ ] **Step 2: Confirm the local model responds to a JSON-mode request**

```bash
curl http://localhost:11434/api/chat -d '{
  "model": "qwen2.5:7b",
  "messages": [{"role": "user", "content": "Reply with the JSON object {\"ok\": true}"}],
  "format": "json",
  "stream": false
}'
```

Expected: a response whose `message.content` field parses as JSON.

- [ ] **Step 3: Verify the Shopee actor's real response shape**

```bash
curl -X POST "https://api.apify.com/v2/acts/xtracto~shopee-search/run-sync-get-dataset-items?token=$APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"keyword": "kunyit asam", "limit": 10}'
```

Expected: a JSON array of listing items. Inspect the field that identifies the seller/shop (per Task 4's comment, it may not be `shopId`/`shop_id`/`sellerId`) — if the real field name differs, update the fallback chain in `src/lib/shopee.ts` and its test fixtures to match, then re-run `npm test`.

- [ ] **Step 4: Apply the Task 1 migration if not already applied**

```bash
npx drizzle-kit migrate
```

- [ ] **Step 5: Start the app locally**

```bash
npm run dev
```

- [ ] **Step 6: Trigger ingestion (run 1)**

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/ingest
```

Expected: `{"ok":true}`. Watch the terminal running `npm run dev` — this is where Ollama connection errors or extraction warnings surface directly (per spec Error Handling).

- [ ] **Step 7: Verify products, snapshots, and competitor data were written**

```bash
npx drizzle-kit studio
```

Expected: `products` has newly discovered rows; `trend_snapshots` has matching rows; `competitor_snapshots` has one row per discovered product with a `seller_count`.

- [ ] **Step 8: Verify the dashboard renders both views**

Open `http://localhost:3000/` in a browser.
Expected: both "Lagi Nge-tren" and "Berpotensi Dijual" sections render; discovered products show "belum cukup data" in both (only one trend snapshot exists so far) and a "🆕 baru terdeteksi" badge; the 4 filter dropdowns render but have no effect yet (all `priceRange`/`specificity`/`processing`/`form` fields are still null — see Step 10).

- [ ] **Step 9: Wait a few days, then trigger ingestion again (run 2)**

Wait roughly 3–7 days (same reasoning as the original plan's Task 12 — the scoring window is N=3 days), then re-run Step 6, then reload the dashboard.
Expected: "Lagi Nge-tren" now shows a numeric trend score and sparkline for products with ≥2 snapshots, ranked by z-score. "Berpotensi Dijual" shows a numeric opportunity score for products that also have a competitor snapshot, ranked by opportunity score — these two orderings can differ (e.g. a high-trend, high-competition product outranks a low-trend, low-competition one on the trend view but not the opportunity view).

- [ ] **Step 10: Manually tag descriptive attributes for a few products**

```bash
npx drizzle-kit studio
```

In the `products` table, set `price_range`, `specificity`, `processing`, and/or `form` on a few rows directly. Reload the dashboard — the filter dropdowns should now list the tagged values, and selecting one should narrow both ranked lists to matching products.

---

## Self-Review Notes

- **Spec coverage:** schema (1) → trend z-score (2) → opportunity formula (3) → Shopee competitor module (4) → local Ollama extraction (5) → recompute orchestration (6) → ingest route (7) → dashboard (8) → manual verification (9) covers every section of the Revision 2 spec: extraction engine swap with its accepted quality trade-off, Shopee-only competitor signal (Instagram explicitly rejected), unsupervised population z-score trend scoring, knowledge-based (not learned) opportunity scoring with fixed 0.6/0.4 weights, descriptive-attribute filter fields that never enter the score formula, the closed Vercel Cron path, and error handling for a locally-running Ollama dependency.
- **Type consistency checked:** `growthRateFromSnapshots`'s return type (`number | null`, Task 2) feeds directly into the `growthRates` array `computeTrendScores` (Task 2) expects. `computeTrendScores`'s output shape (`{productId, hypeScore}[]`) matches what `computeOpportunityScores` (Task 3) and `rankProducts` (Task 2) both consume. `computeOpportunityScores`'s output feeds `rankOpportunities` (Task 3), and both feed `recomputeScores`'s (Task 6) DB writes, which match the Task 1 schema's new nullable `opportunityScore`/`opportunityRank` columns. `countShopeeSellersForProduct`'s signature (Task 4) matches its call site in the ingest route (Task 7). `RankedListItem`'s shape (Task 8) matches exactly what `page.tsx`'s query (Task 8) produces.
- **No placeholders:** every step has runnable code or an exact command. The one genuinely unverifiable fact at plan-writing time — the real Shopee actor's field names — is called out explicitly as a defended-with-fallbacks guess (matching the existing `apify.ts` pattern) with a concrete verification step (Task 9, Step 3) and instructions for what to change if it's wrong, rather than left as a silent assumption.
