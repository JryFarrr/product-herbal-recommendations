# Herbal Hype Recommendation System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a v1 dashboard that automatically discovers which herbal/jamu products are trending on TikTok/Instagram — no seller-supplied product list — and ranks them by a heuristic hype score.

**Architecture:** A Next.js API route, triggered manually for v1 (two runs spaced a few days apart — see Task 12; automatic Vercel Cron is an optional later upgrade, Task 10), pulls posts from a fixed set of broad herbal/jamu category hashtags via Apify (not per-product keywords), dedupes them, sends the captions to Claude Haiku 4.5 to extract and normalize specific product names, creates new products automatically on first detection, appends engagement to an append-only `trend_snapshots` table (Neon Postgres), and recomputes a heuristic `hype_score` per product. A server-rendered Next.js dashboard reads only the pre-computed scores — no live API or LLM calls on page load.

**Tech Stack:** Next.js (App Router, TypeScript) on Vercel, Tailwind CSS, Neon Postgres via Drizzle ORM, Apify REST API (`run-sync-get-dataset-items`), Anthropic API (`@anthropic-ai/sdk`, Claude Haiku 4.5, structured outputs via Zod), Vitest, Vercel Cron via `vercel.ts`.

## Global Constraints

- Category scope: herbal/jamu products only (v1) — from spec Project Description.
- No login/per-seller accounts — single shared dashboard (v1) — from spec Non-goals.
- No ML-based ranking (v1) — heuristic score only — from spec Non-goals.
- No manual moderation/approval queue for newly discovered products — a name that never recurs never earns a score — from spec Non-goals / Error Handling.
- Products are discovered from a fixed category-hashtag net, never from a seller-supplied keyword list — from spec Approach.
- Category hashtags: `jamu`, `herbal`, `obatherbal`, `jamutradisional`, `ramuanherbal` — from spec Workflow Mechanism.
- Data source: Apify third-party scraper actors, pay-per-use — from spec Project Description.
- Extraction model: Claude Haiku 4.5 via the Anthropic API, chosen to minimize cost — from spec Components.
- Trigger cadence: v1 runs `/api/cron/ingest` manually (two runs spaced
  a few days apart) — daily Vercel Cron is a documented, easy upgrade
  (Task 10) but not required for v1 — from spec Trigger cadence.
- Scoring window: last 3 days vs. prior 3 days (N=3) — from spec Scoring.
- `trend_snapshots` is append-only; `product_scores` holds latest value only, overwritten each run — from spec Data Model.
- A product needs ≥2 snapshots before it gets a score; otherwise the dashboard shows "not enough data yet" — from spec Scoring / Error Handling.

---

### Task 1: Project Scaffold

**Files:**
- Create: entire Next.js project (`package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, Tailwind config) via `create-next-app`

**Interfaces:**
- Produces: a Next.js App Router project rooted at `src/`, import alias `@/*` → `./src/*`, importable by every later task.

- [ ] **Step 1: Scaffold the app**

```bash
npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --turbopack --import-alias "@/*" --use-npm --yes
```

- [ ] **Step 2: Verify the production build passes**

Run: `npm run build`
Expected: build completes with no errors.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js app"
```

---

### Task 2: Database Schema & Client

**Files:**
- Create: `src/db/schema.ts`
- Create: `src/db/client.ts`
- Create: `drizzle.config.ts`
- Create: `.env.example`

**Interfaces:**
- Consumes: nothing (first data-layer task).
- Produces: `db` (Drizzle client, from `@/db/client`); tables `products`, `trendSnapshots`, `productScores` (from `@/db/schema`), used by every task that touches data (5, 7, 8, 9, 11).

- [ ] **Step 1: Install dependencies**

```bash
npm install drizzle-orm @neondatabase/serverless
npm install -D drizzle-kit
```

- [ ] **Step 2: Write the schema**

`src/db/schema.ts`:
```ts
import { pgTable, serial, text, integer, real, timestamp } from "drizzle-orm/pg-core";

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  category: text("category").notNull().default("herbal"),
  firstSeenAt: timestamp("first_seen_at", { mode: "date" }).notNull().defaultNow(),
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

export const productScores = pgTable("product_scores", {
  productId: integer("product_id")
    .primaryKey()
    .references(() => products.id),
  hypeScore: real("hype_score").notNull(),
  rank: integer("rank").notNull(),
  computedAt: timestamp("computed_at", { mode: "date" }).notNull().defaultNow(),
});
```

- [ ] **Step 3: Write the client**

`src/db/client.ts`:
```ts
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "./schema";

const sql = neon(process.env.DATABASE_URL!);
export const db = drizzle(sql, { schema });
```

- [ ] **Step 4: Write the Drizzle config**

`drizzle.config.ts`:
```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

- [ ] **Step 5: Write `.env.example`**

```
DATABASE_URL=
APIFY_TOKEN=
ANTHROPIC_API_KEY=
CRON_SECRET=
```

- [ ] **Step 6: Provision a Neon database and set `DATABASE_URL`**

Via Vercel Marketplace (requires an authenticated `vercel` CLI session — run `vercel link` first if the project isn't linked yet):

```bash
vercel integration add neon
vercel env pull .env.local
```

Confirm `.env.local` now has a real `DATABASE_URL`.

- [ ] **Step 7: Generate and apply the migration**

```bash
npx drizzle-kit generate
npx drizzle-kit migrate
```

Expected: a new SQL file appears under `drizzle/`, and it applies with no errors.

- [ ] **Step 8: Verify the tables exist**

```bash
npx drizzle-kit studio
```

Expected: `products`, `trend_snapshots`, and `product_scores` are visible and empty. Stop the studio process once confirmed.

- [ ] **Step 9: Commit**

```bash
git add src/db drizzle.config.ts .env.example drizzle
git commit -m "feat: add database schema and client"
```

---

### Task 3: Category Hashtag List

**Files:**
- Create: `src/lib/hashtags.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `CATEGORY_HASHTAGS: string[]` from `@/lib/hashtags`, used by Task 9.

- [ ] **Step 1: Write the hashtag list**

`src/lib/hashtags.ts`:
```ts
export const CATEGORY_HASHTAGS = [
  "jamu",
  "herbal",
  "obatherbal",
  "jamutradisional",
  "ramuanherbal",
];
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/hashtags.ts
git commit -m "feat: add category hashtag net"
```

---

### Task 4: Scoring Module (TDD)

**Files:**
- Create: `src/lib/scoring.ts`
- Test: `src/lib/scoring.test.ts`

**Interfaces:**
- Consumes: nothing (pure module, no DB).
- Produces: `computeHypeScore(nowWindow, prevWindow): number`, `scoreProductFromSnapshots(snapshots: SnapshotInput[], referenceDate: Date, windowDays?: number): number | null`, `rankProducts(scores: {productId: number; hypeScore: number}[]): {productId: number; hypeScore: number; rank: number}[]`, type `SnapshotInput` — all from `@/lib/scoring`, used by Task 8.

- [ ] **Step 1: Install Vitest**

```bash
npm install -D vitest
```

Add to `package.json` scripts: `"test": "vitest run"`.

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node" },
});
```

- [ ] **Step 2: Write the failing tests**

`src/lib/scoring.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { computeHypeScore, scoreProductFromSnapshots, rankProducts } from "./scoring";

describe("computeHypeScore", () => {
  it("scores rising engagement positively", () => {
    const now = { mentions: 10, views: 900, likes: 90, comments: 10 };
    const prev = { mentions: 5, views: 300, likes: 30, comments: 5 };
    expect(computeHypeScore(now, prev)).toBeGreaterThan(0);
  });

  it("scores falling engagement negatively", () => {
    const now = { mentions: 2, views: 100, likes: 10, comments: 2 };
    const prev = { mentions: 10, views: 900, likes: 90, comments: 10 };
    expect(computeHypeScore(now, prev)).toBeLessThan(0);
  });

  it("does not divide by zero when prev engagement is zero", () => {
    const now = { mentions: 1, views: 20, likes: 2, comments: 0 };
    const prev = { mentions: 0, views: 0, likes: 0, comments: 0 };
    const score = computeHypeScore(now, prev);
    expect(Number.isFinite(score)).toBe(true);
  });
});

describe("scoreProductFromSnapshots", () => {
  const day = (n: number) => new Date(`2026-08-${String(n).padStart(2, "0")}T00:00:00Z`);

  it("returns null with fewer than 2 snapshots", () => {
    const snapshots = [
      { snapshotDate: day(10), mentionsCount: 1, viewsCount: 10, likesCount: 1, commentsCount: 0 },
    ];
    expect(scoreProductFromSnapshots(snapshots, day(11))).toBeNull();
  });

  it("scores using a 3-day window split", () => {
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 1, viewsCount: 50, likesCount: 5, commentsCount: 1 },
      { snapshotDate: day(9), mentionsCount: 5, viewsCount: 500, likesCount: 50, commentsCount: 10 },
    ];
    const score = scoreProductFromSnapshots(snapshots, day(11), 3);
    expect(score).not.toBeNull();
    expect(score).toBeGreaterThan(0);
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

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `scoring.ts` does not exist yet.

- [ ] **Step 4: Implement the scoring module**

`src/lib/scoring.ts`:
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

function engagementTotal(w: EngagementWindow): number {
  return w.views + w.likes + w.comments;
}

export function computeHypeScore(nowWindow: EngagementWindow, prevWindow: EngagementWindow): number {
  const now = engagementTotal(nowWindow);
  const prev = engagementTotal(prevWindow);
  const growthRate = (now - prev) / Math.max(prev, GROWTH_FLOOR);
  return growthRate * Math.log(1 + now);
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

export function scoreProductFromSnapshots(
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

  return computeHypeScore(sumWindow(nowWindow), sumWindow(prevWindow));
}

export function rankProducts(
  scores: { productId: number; hypeScore: number }[]
): { productId: number; hypeScore: number; rank: number }[] {
  return [...scores]
    .sort((a, b) => b.hypeScore - a.hypeScore)
    .map((s, i) => ({ ...s, rank: i + 1 }));
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: all `scoring.test.ts` tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/scoring.ts src/lib/scoring.test.ts vitest.config.ts package.json package-lock.json
git commit -m "feat: add heuristic hype scoring module"
```

---

### Task 5: Apify Ingestion Client + Post Dedup (TDD)

**Files:**
- Create: `src/lib/apify.ts`
- Test: `src/lib/apify.test.ts`
- Create: `src/lib/posts.ts`
- Test: `src/lib/posts.test.ts`

**Interfaces:**
- Consumes: nothing (calls `fetch` directly; mocked in tests).
- Produces: `fetchPostsForHashtag(hashtag: string, platform: Platform): Promise<RawPost[]>`, type `Platform = "tiktok" | "instagram"`, type `RawPost = { postId: string; caption: string; views: number; likes: number; comments: number }` — from `@/lib/apify`; `dedupePosts(posts: RawPost[]): RawPost[]` — from `@/lib/posts`. Used by Task 9.

- [ ] **Step 1: Write the failing Apify client test**

`src/lib/apify.test.ts`:
```ts
import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchPostsForHashtag } from "./apify";

describe("fetchPostsForHashtag", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps raw Apify items to RawPost", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { id: "123", text: "kunyit asem enak banget", playCount: 100, diggCount: 10, commentCount: 2 },
          { shortCode: "abc", caption: "review madu hutan", likesCount: 5, commentsCount: 1 },
        ],
      })
    );

    const result = await fetchPostsForHashtag("jamu", "tiktok");

    expect(result).toEqual([
      { postId: "123", caption: "kunyit asem enak banget", views: 100, likes: 10, comments: 2 },
      { postId: "abc", caption: "review madu hutan", views: 0, likes: 5, comments: 1 },
    ]);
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

    await expect(fetchPostsForHashtag("jamu", "tiktok")).rejects.toThrow("Apify actor");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `apify.ts` does not exist yet.

- [ ] **Step 3: Implement the Apify client**

`src/lib/apify.ts`:
```ts
export type Platform = "tiktok" | "instagram";

export type RawPost = {
  postId: string;
  caption: string;
  views: number;
  likes: number;
  comments: number;
};

const TIKTOK_ACTOR = process.env.APIFY_TIKTOK_ACTOR_ID ?? "clockworks/tiktok-scraper";
const INSTAGRAM_ACTOR = process.env.APIFY_INSTAGRAM_ACTOR_ID ?? "apify/instagram-hashtag-scraper";

type ApifyItem = {
  id?: string;
  shortCode?: string;
  text?: string;
  caption?: string;
  playCount?: number;
  videoViewCount?: number;
  diggCount?: number;
  likesCount?: number;
  commentCount?: number;
  commentsCount?: number;
};

async function runApifyActor(actorId: string, input: Record<string, unknown>): Promise<ApifyItem[]> {
  const token = process.env.APIFY_TOKEN;
  const url = `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${token}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`Apify actor ${actorId} failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

export async function fetchPostsForHashtag(hashtag: string, platform: Platform): Promise<RawPost[]> {
  const items =
    platform === "tiktok"
      ? await runApifyActor(TIKTOK_ACTOR, { hashtags: [hashtag], resultsPerPage: 30 })
      : await runApifyActor(INSTAGRAM_ACTOR, { hashtags: [hashtag], resultsLimit: 30 });

  return items
    .map((item) => ({
      postId: String(item.id ?? item.shortCode ?? ""),
      caption: item.text ?? item.caption ?? "",
      views: item.playCount ?? item.videoViewCount ?? 0,
      likes: item.diggCount ?? item.likesCount ?? 0,
      comments: item.commentCount ?? item.commentsCount ?? 0,
    }))
    .filter((post) => post.postId !== "");
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `apify.test.ts` tests PASS.

- [ ] **Step 5: Write the failing dedup test**

`src/lib/posts.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { dedupePosts } from "./posts";
import type { RawPost } from "./apify";

describe("dedupePosts", () => {
  it("keeps only the first occurrence of each postId", () => {
    const posts: RawPost[] = [
      { postId: "1", caption: "a", views: 10, likes: 1, comments: 0 },
      { postId: "2", caption: "b", views: 20, likes: 2, comments: 0 },
      { postId: "1", caption: "a (seen again under another hashtag)", views: 10, likes: 1, comments: 0 },
    ];

    const result = dedupePosts(posts);

    expect(result).toEqual([
      { postId: "1", caption: "a", views: 10, likes: 1, comments: 0 },
      { postId: "2", caption: "b", views: 20, likes: 2, comments: 0 },
    ]);
  });
});
```

- [ ] **Step 6: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `posts.ts` does not exist yet.

- [ ] **Step 7: Implement dedup**

`src/lib/posts.ts`:
```ts
import type { RawPost } from "./apify";

export function dedupePosts(posts: RawPost[]): RawPost[] {
  const seen = new Set<string>();
  const result: RawPost[] = [];
  for (const post of posts) {
    if (seen.has(post.postId)) continue;
    seen.add(post.postId);
    result.push(post);
  }
  return result;
}
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `npm test`
Expected: all `posts.test.ts` tests PASS.

- [ ] **Step 9: Commit**

```bash
git add src/lib/apify.ts src/lib/apify.test.ts src/lib/posts.ts src/lib/posts.test.ts
git commit -m "feat: add Apify ingestion client and post dedup"
```

---

### Task 6: Extraction Module (TDD)

**Files:**
- Create: `src/lib/extraction.ts`
- Test: `src/lib/extraction.test.ts`

**Interfaces:**
- Consumes: nothing directly (calls the Anthropic API; mocked in tests).
- Produces: `extractProductMentions(captions: string[]): Promise<string[][]>` from `@/lib/extraction` — result is parallel to the input array (`result[i]` is the list of normalized product names mentioned in `captions[i]`). Used by Task 9.

- [ ] **Step 1: Install dependencies**

```bash
npm install @anthropic-ai/sdk zod
```

- [ ] **Step 2: Write the failing tests**

`src/lib/extraction.test.ts`:
```ts
import { describe, it, expect, vi, afterEach } from "vitest";

const mockParse = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: { parse: mockParse },
  })),
}));

import { extractProductMentions } from "./extraction";

describe("extractProductMentions", () => {
  afterEach(() => {
    mockParse.mockReset();
  });

  it("maps results back to input order by index, regardless of response order", async () => {
    mockParse.mockResolvedValue({
      parsed_output: {
        results: [
          { index: 1, products: ["kunyit asam", "beras kencur"] },
          { index: 0, products: [] },
        ],
      },
    });

    const result = await extractProductMentions([
      "sehat itu pilihan #herbal",
      "kunyit asem vs beras kencur, favorit kalian yang mana?",
    ]);

    expect(result).toEqual([[], ["kunyit asam", "beras kencur"]]);
  });

  it("returns an empty array for a caption with no product mentioned", async () => {
    mockParse.mockResolvedValue({
      parsed_output: { results: [{ index: 0, products: [] }] },
    });

    const result = await extractProductMentions(["promo hari ini #herbal"]);

    expect(result).toEqual([[]]);
  });

  it("returns [] immediately for empty input without calling the API", async () => {
    const result = await extractProductMentions([]);

    expect(result).toEqual([]);
    expect(mockParse).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `extraction.ts` does not exist yet.

- [ ] **Step 4: Implement the extraction module**

`src/lib/extraction.ts`:
```ts
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const client = new Anthropic();

const ExtractionSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().describe("0-based index matching the input caption list"),
      products: z
        .array(z.string())
        .describe(
          "Specific herbal/jamu product names mentioned in this caption, normalized to a canonical Indonesian form (e.g. 'kunyit asem' -> 'kunyit asam'). Empty array if no specific product is named."
        ),
    })
  ),
});

const EXTRACTION_PROMPT = `You are extracting specific herbal/jamu product names from Indonesian TikTok/Instagram captions.

Rules:
- Only extract SPECIFIC named herbal products (e.g. "kunyit asam", "madu hutan", "temulawak", "jahe merah", "sarang semut", "beras kencur").
- Do NOT extract generic wellness words ("sehat", "herbal", "jamu" on its own, "obat alami") or promotional words ("diskon", "promo").
- Normalize spelling/naming variants to one canonical Indonesian name (e.g. "kunyit asem", "jamu kunyit asam" both become "kunyit asam").
- A caption can mention zero, one, or multiple products.
- Return exactly one result per input caption, in any order, using the given index to match it back.`;

// Note: effort is intentionally omitted — output_config.effort is not
// supported on Haiku 4.5 and returns a 400 if set.
export async function extractProductMentions(captions: string[]): Promise<string[][]> {
  if (captions.length === 0) return [];

  const numbered = captions.map((c, i) => `${i}. ${c}`).join("\n");

  const response = await client.messages.parse({
    model: "claude-haiku-4-5",
    max_tokens: 2048,
    output_config: { format: zodOutputFormat(ExtractionSchema) },
    messages: [{ role: "user", content: `${EXTRACTION_PROMPT}\n\nCaptions:\n${numbered}` }],
  });

  const byIndex = new Map(response.parsed_output!.results.map((r) => [r.index, r.products]));
  return captions.map((_, i) => byIndex.get(i) ?? []);
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: all `extraction.test.ts` tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/extraction.ts src/lib/extraction.test.ts package.json package-lock.json
git commit -m "feat: add Claude-based product name extraction"
```

---

### Task 7: Product Resolution Module

**Files:**
- Create: `src/lib/products.ts`

**Interfaces:**
- Consumes: `db`, `products` (Task 2).
- Produces: `resolveProductId(name: string): Promise<number>` from `@/lib/products`, used by Task 9.

- [ ] **Step 1: Implement product resolution**

`src/lib/products.ts`:
```ts
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { products } from "@/db/schema";

export async function resolveProductId(name: string): Promise<number> {
  const existing = await db.select().from(products).where(eq(products.name, name)).limit(1);
  if (existing.length > 0) return existing[0].id;

  const inserted = await db
    .insert(products)
    .values({ name, category: "herbal", firstSeenAt: new Date() })
    .returning({ id: products.id });
  return inserted[0].id;
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/products.ts
git commit -m "feat: add product resolve-or-create"
```

---

### Task 8: Recompute Module

**Files:**
- Create: `src/lib/recompute.ts`

**Interfaces:**
- Consumes: `db`, `products`, `trendSnapshots`, `productScores` (Task 2); `scoreProductFromSnapshots`, `rankProducts` (Task 4).
- Produces: `recomputeScores(): Promise<void>` from `@/lib/recompute`, used by Task 9.

- [ ] **Step 1: Implement recompute**

`src/lib/recompute.ts`:
```ts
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
```

This is a thin DB-orchestration wrapper around the already-tested pure logic in Task 4; per the spec's testing section, it's covered by the manual end-to-end check in Task 12 rather than an automated test.

- [ ] **Step 2: Verify it type-checks**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/recompute.ts
git commit -m "feat: add score recomputation orchestration"
```

---

### Task 9: Cron Ingestion Route (TDD for the auth guard)

**Files:**
- Create: `src/app/api/cron/ingest/route.ts`
- Test: `src/app/api/cron/ingest/route.test.ts`

**Interfaces:**
- Consumes: `db`, `trendSnapshots` (Task 2); `CATEGORY_HASHTAGS` (Task 3); `fetchPostsForHashtag`, `Platform`, `RawPost` (Task 5); `dedupePosts` (Task 5); `extractProductMentions` (Task 6); `resolveProductId` (Task 7); `recomputeScores` (Task 8).
- Produces: `GET` route handler at `/api/cron/ingest`, used by Task 10's cron config.

- [ ] **Step 1: Write the failing test**

`src/app/api/cron/ingest/route.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/hashtags", () => ({ CATEGORY_HASHTAGS: [] }));
vi.mock("@/lib/apify", () => ({ fetchPostsForHashtag: vi.fn() }));
vi.mock("@/lib/posts", () => ({ dedupePosts: vi.fn(() => []) }));
vi.mock("@/lib/extraction", () => ({ extractProductMentions: vi.fn(() => []) }));
vi.mock("@/lib/products", () => ({ resolveProductId: vi.fn() }));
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

  it("accepts requests with a valid CRON_SECRET", async () => {
    const request = new Request("http://localhost/api/cron/ingest", {
      headers: { authorization: "Bearer test-secret" },
    });
    const response = await GET(request);
    expect(response.status).toBe(200);
  });
});
```

With `CATEGORY_HASHTAGS` mocked to `[]`, the loop body never runs, so this test exercises only the auth guard and the happy-path response shape — matching the spec's testing section, which covers the full ingestion loop with the manual check in Task 12, not an automated test.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `route.ts` does not exist yet.

- [ ] **Step 3: Implement the route**

`src/app/api/cron/ingest/route.ts`:
```ts
import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { trendSnapshots } from "@/db/schema";
import { CATEGORY_HASHTAGS } from "@/lib/hashtags";
import { fetchPostsForHashtag, type Platform, type RawPost } from "@/lib/apify";
import { dedupePosts } from "@/lib/posts";
import { extractProductMentions } from "@/lib/extraction";
import { resolveProductId } from "@/lib/products";
import { recomputeScores } from "@/lib/recompute";

const PLATFORMS: Platform[] = ["tiktok", "instagram"];

type Aggregate = { mentions: number; views: number; likes: number; comments: number };

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  for (const platform of PLATFORMS) {
    const allPosts: RawPost[] = [];
    for (const hashtag of CATEGORY_HASHTAGS) {
      try {
        allPosts.push(...(await fetchPostsForHashtag(hashtag, platform)));
      } catch (err) {
        console.error(`ingest failed for hashtag=${hashtag} platform=${platform}`, err);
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
git commit -m "feat: add cron ingestion route with auto-discovery pipeline"
```

---

### Task 10: Vercel Cron Configuration (optional — skip for v1 launch)

**Not required to finish v1.** v1 runs on manual triggers (Task 12).
Come back to this task only when moving from "run it by hand every few
days" to "runs automatically every day" — see spec Trigger cadence.
Tasks 11 and 12 do not depend on this task.

**Files:**
- Create: `vercel.ts`

**Interfaces:**
- Consumes: the `/api/cron/ingest` route (Task 9).
- Produces: a deployed daily cron trigger. No code interface for later tasks.

- [ ] **Step 1: Install `@vercel/config`**

```bash
npm install @vercel/config
```

- [ ] **Step 2: Write the cron config**

`vercel.ts`:
```ts
import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "nextjs",
  crons: [{ path: "/api/cron/ingest", schedule: "0 2 * * *" }],
};
```

- [ ] **Step 3: Commit**

```bash
git add vercel.ts package.json package-lock.json
git commit -m "feat: schedule daily ingestion via Vercel Cron"
```

---

### Task 11: Dashboard

**Files:**
- Create: `src/app/ranked-list.tsx`
- Modify: `src/app/page.tsx` (replace the scaffolded default page)

**Interfaces:**
- Consumes: `db`, `products`, `productScores`, `trendSnapshots` (Task 2).
- Produces: the seller-facing dashboard. Terminal — no later task depends on it.

- [ ] **Step 1: Write the ranked list + sparkline component**

`src/app/ranked-list.tsx`:
```tsx
type Item = {
  productId: number;
  name: string;
  hypeScore: number | null;
  rank: number | null;
  history: number[];
  isNew: boolean;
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

export function RankedList({ items }: { items: Item[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item) => (
        <li
          key={item.productId}
          className="flex items-center justify-between rounded border border-gray-200 p-4"
        >
          <div>
            <div className="font-medium">
              {item.name}
              {item.isNew && <span className="ml-2 text-xs text-amber-600">🆕 baru terdeteksi</span>}
            </div>
            {item.hypeScore === null ? (
              <div className="text-sm text-gray-400">belum cukup data</div>
            ) : (
              <div className="text-sm text-gray-500">skor: {item.hypeScore.toFixed(2)}</div>
            )}
          </div>
          <Sparkline values={item.history} />
        </li>
      ))}
    </ol>
  );
}
```

- [ ] **Step 2: Write the dashboard page**

`src/app/page.tsx`:
```tsx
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
```

- [ ] **Step 3: Verify the build passes**

Run: `npm run build`
Expected: build completes with no errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/page.tsx src/app/ranked-list.tsx
git commit -m "feat: add seller-facing hype dashboard with new-product badge"
```

---

### Task 12: Manual End-to-End Verification (this is how v1 actually runs)

For v1, this isn't just a pre-launch sanity check — running Steps 3 and
6 by hand, a few days apart, *is* the product's operating procedure
until Task 10 (daily cron) is turned on.

**Files:** none (verification only).

**Interfaces:** none — terminal task.

- [ ] **Step 1: Set secrets on the Vercel project**

```bash
vercel env add CRON_SECRET production
vercel env add APIFY_TOKEN production
vercel env add ANTHROPIC_API_KEY production
```

`ANTHROPIC_API_KEY` is a separate Anthropic API key from
console.anthropic.com — not tied to any Claude.ai Pro/Max subscription.
Needed regardless of whether Task 10 (cron) is ever added, since the
route pulls from these on every manual trigger too.

- [ ] **Step 2: Deploy a preview**

```bash
vercel deploy
```

- [ ] **Step 3: Manually trigger ingestion (run 1)**

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<preview-url>/api/cron/ingest
```

Expected: `{"ok":true}`.

- [ ] **Step 4: Verify products were discovered and snapshots written**

```bash
npx drizzle-kit studio
```

Expected: `products` has rows with names not seeded anywhere in the code — proof the discovery step actually worked — and `trend_snapshots` has matching rows.

- [ ] **Step 5: Verify the dashboard renders**

Open `https://<preview-url>/` in a browser.
Expected: discovered products show "belum cukup data" and a "🆕 baru terdeteksi" badge (correct — only one snapshot exists per product so far, and the spec requires ≥2 before a score is computed).

- [ ] **Step 6: Wait a few days, then trigger ingestion again (run 2)**

Wait roughly 3–7 days (the scoring window is N=3 days — running run 2
too soon after run 1 means both snapshots land in the same window and
no score is produced), then re-run Step 3, then reload the dashboard.
Expected: products with ≥2 snapshots now show a numeric score and a sparkline, ranked highest-score-first; the "new" badge disappears after 2 days per `NEW_BADGE_WINDOW_MS`.

- [ ] **Step 7: Promote to production (only if the user asks for it)**

```bash
vercel deploy --prod
```

---

## Self-Review Notes

- **Spec coverage:** scaffold (1) → schema (2) → hashtag net (3) → scoring (4) → Apify client + dedup (5) → extraction (6) → product resolution (7) → recompute (8) → cron route (9) → cron schedule (10, optional/deferred) → dashboard (11) → manual verification (12, the actual v1 operating procedure) covers every section of the revised spec: discovery via category hashtags (not a seller-supplied list), dedup, Claude-based extraction and normalization, auto-promotion of new products (no approval queue), scoring, error handling (per-hashtag and per-extraction-call skip-and-continue, "not enough data yet"), manual two-run trigger cadence with daily cron as a documented upgrade, and testing (Vitest on every pure/mockable module, manual check for DB-touching glue — matching the spec's own testing scope).
- **Type consistency checked:** `RawPost` (Task 5) is produced by `fetchPostsForHashtag` and consumed by `dedupePosts` and the route (Task 9) with the same shape throughout. `extractProductMentions`'s return type (`string[][]`, parallel to its input) is consumed correctly in Task 9 via `mentionsByProduct[i]` indexed against `uniquePosts`. `resolveProductId`'s signature (Task 7) matches its call site in Task 9. `SnapshotInput` (Task 4) matches the shape of rows selected from `trendSnapshots` (Task 2) and is used consistently in Task 8.
- **No placeholders:** every step has runnable code or an exact command; no "TBD" or "add error handling" left unresolved. The Haiku 4.5 `effort`-unsupported gotcha is called out inline in Task 6 rather than silently guessed.
