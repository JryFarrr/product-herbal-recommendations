# Herbal Hype Recommendation System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a v1 dashboard that tells herbal/jamu resellers which products are currently trending on TikTok/Instagram, based on a daily batch pipeline and a heuristic hype score.

**Architecture:** A Vercel Cron job runs a Next.js API route daily. It pulls engagement data per tracked keyword from Apify's TikTok/Instagram scraper actors, appends it to an append-only `trend_snapshots` table (Neon Postgres), then recomputes a heuristic `hype_score` per product and overwrites `product_scores`. A server-rendered Next.js dashboard reads only the pre-computed scores — no live API calls on page load.

**Tech Stack:** Next.js (App Router, TypeScript) on Vercel, Tailwind CSS, Neon Postgres via Drizzle ORM, Apify REST API (`run-sync-get-dataset-items`), Vitest, Vercel Cron via `vercel.ts`.

## Global Constraints

- Category scope: herbal/jamu products only (v1) — from spec Project Description.
- No login/per-seller accounts — single shared dashboard (v1) — from spec Non-goals.
- No ML-based ranking (v1) — heuristic score only — from spec Non-goals.
- No auto-discovery of hashtags/keywords — curated product list only (v1) — from spec Non-goals.
- Data source: Apify third-party scraper actors, pay-per-use — not a custom scraper, not official platform APIs — from spec Project Description.
- Cron cadence: daily — from spec Workflow Mechanism.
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
- Produces: `db` (Drizzle client, from `@/db/client`); tables `products`, `trendSnapshots`, `productScores` (from `@/db/schema`), used by every task that touches data (3, 6, 7, 9).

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
  name: text("name").notNull(),
  category: text("category").notNull().default("herbal"),
  keywords: text("keywords").array().notNull(),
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

### Task 3: Seed Tracked Products

**Files:**
- Create: `scripts/seed-products.ts`

**Interfaces:**
- Consumes: `db`, `products` (from Task 2).
- Produces: rows in the `products` table that Tasks 7 and 9 read.

- [ ] **Step 1: Write the seed script**

`scripts/seed-products.ts`:
```ts
import { db } from "../src/db/client";
import { products } from "../src/db/schema";

const SEED_PRODUCTS = [
  { name: "Kunyit Asam", keywords: ["kunyitasam", "jamukunyitasam"] },
  { name: "Madu Hutan", keywords: ["maduhutan", "maduasli"] },
  { name: "Jahe Merah", keywords: ["jahemerah", "wedangjahe"] },
  { name: "Temulawak", keywords: ["temulawak", "jamutemulawak"] },
  { name: "Beras Kencur", keywords: ["beraskencur", "jamuberaskencur"] },
  { name: "Sambiloto", keywords: ["sambiloto", "daunsambiloto"] },
  { name: "Kapsul Herbal Kunyit", keywords: ["kapsulkunyit", "herbalkunyit"] },
  { name: "Empon-Empon", keywords: ["emponempon", "jamuemponempon"] },
];

async function main() {
  await db.insert(products).values(SEED_PRODUCTS);
  console.log(`Seeded ${SEED_PRODUCTS.length} products.`);
}

main().then(() => process.exit(0));
```

- [ ] **Step 2: Run it**

```bash
npx tsx scripts/seed-products.ts
```

(If `tsx` isn't available: `npm install -D tsx` first.)

Expected: `Seeded 8 products.`

- [ ] **Step 3: Verify**

```bash
npx drizzle-kit studio
```

Expected: 8 rows in `products`, each with a `keywords` array.

- [ ] **Step 4: Commit**

```bash
git add scripts/seed-products.ts package.json package-lock.json
git commit -m "feat: seed curated herbal product list"
```

---

### Task 4: Scoring Module (TDD)

**Files:**
- Create: `src/lib/scoring.ts`
- Test: `src/lib/scoring.test.ts`

**Interfaces:**
- Consumes: nothing (pure module, no DB).
- Produces: `computeHypeScore(nowWindow, prevWindow): number`, `scoreProductFromSnapshots(snapshots: SnapshotInput[], referenceDate: Date, windowDays?: number): number | null`, `rankProducts(scores: {productId: number; hypeScore: number}[]): {productId: number; hypeScore: number; rank: number}[]`, type `SnapshotInput` — all from `@/lib/scoring`, used by Task 6.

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

### Task 5: Apify Ingestion Client (TDD)

**Files:**
- Create: `src/lib/apify.ts`
- Test: `src/lib/apify.test.ts`

**Interfaces:**
- Consumes: nothing (calls `fetch` directly; mocked in tests).
- Produces: `fetchEngagement(keyword: string, platform: Platform): Promise<RawEngagement>`, type `Platform = "tiktok" | "instagram"`, type `RawEngagement = { mentions: number; views: number; likes: number; comments: number }` — from `@/lib/apify`, used by Task 7.

- [ ] **Step 1: Write the failing tests**

`src/lib/apify.test.ts`:
```ts
import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchEngagement } from "./apify";

describe("fetchEngagement", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("aggregates dataset items into totals", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { playCount: 100, diggCount: 10, commentCount: 2 },
          { playCount: 50, diggCount: 5, commentCount: 1 },
        ],
      })
    );

    const result = await fetchEngagement("kunyitasam", "tiktok");

    expect(result).toEqual({ mentions: 2, views: 150, likes: 15, comments: 3 });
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

    await expect(fetchEngagement("kunyitasam", "tiktok")).rejects.toThrow("Apify actor");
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

export type RawEngagement = {
  mentions: number;
  views: number;
  likes: number;
  comments: number;
};

const TIKTOK_ACTOR = process.env.APIFY_TIKTOK_ACTOR_ID ?? "clockworks/tiktok-scraper";
const INSTAGRAM_ACTOR = process.env.APIFY_INSTAGRAM_ACTOR_ID ?? "apify/instagram-hashtag-scraper";

type ApifyItem = {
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

export async function fetchEngagement(keyword: string, platform: Platform): Promise<RawEngagement> {
  const items =
    platform === "tiktok"
      ? await runApifyActor(TIKTOK_ACTOR, { hashtags: [keyword], resultsPerPage: 50 })
      : await runApifyActor(INSTAGRAM_ACTOR, { hashtags: [keyword], resultsLimit: 50 });

  return items.reduce(
    (acc, item) => ({
      mentions: acc.mentions + 1,
      views: acc.views + (item.playCount ?? item.videoViewCount ?? 0),
      likes: acc.likes + (item.diggCount ?? item.likesCount ?? 0),
      comments: acc.comments + (item.commentCount ?? item.commentsCount ?? 0),
    }),
    { mentions: 0, views: 0, likes: 0, comments: 0 }
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `apify.test.ts` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/apify.ts src/lib/apify.test.ts
git commit -m "feat: add Apify ingestion client"
```

---

### Task 6: Recompute Module

**Files:**
- Create: `src/lib/recompute.ts`

**Interfaces:**
- Consumes: `db`, `products`, `trendSnapshots`, `productScores` (Task 2); `scoreProductFromSnapshots`, `rankProducts` (Task 4).
- Produces: `recomputeScores(): Promise<void>` from `@/lib/recompute`, used by Task 7.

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

This is a thin DB-orchestration wrapper around the already-tested pure logic in Task 4; per the spec's testing section, it's covered by the manual end-to-end check in Task 10 rather than an automated test.

- [ ] **Step 2: Verify it type-checks**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/recompute.ts
git commit -m "feat: add score recomputation orchestration"
```

---

### Task 7: Cron Ingestion Route (TDD for the auth guard)

**Files:**
- Create: `src/app/api/cron/ingest/route.ts`
- Test: `src/app/api/cron/ingest/route.test.ts`

**Interfaces:**
- Consumes: `db`, `products`, `trendSnapshots` (Task 2); `fetchEngagement` (Task 5); `recomputeScores` (Task 6).
- Produces: `GET` route handler at `/api/cron/ingest`, used by Task 8's cron config.

- [ ] **Step 1: Write the failing test**

`src/app/api/cron/ingest/route.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/client", () => ({ db: { select: vi.fn(() => ({ from: vi.fn(() => []) })) } }));
vi.mock("@/lib/apify", () => ({ fetchEngagement: vi.fn() }));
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

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `route.ts` does not exist yet.

- [ ] **Step 3: Implement the route**

`src/app/api/cron/ingest/route.ts`:
```ts
import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { products, trendSnapshots } from "@/db/schema";
import { fetchEngagement, type Platform } from "@/lib/apify";
import { recomputeScores } from "@/lib/recompute";

const PLATFORMS: Platform[] = ["tiktok", "instagram"];

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const allProducts = await db.select().from(products);

  for (const product of allProducts) {
    for (const keyword of product.keywords) {
      for (const platform of PLATFORMS) {
        try {
          const engagement = await fetchEngagement(keyword, platform);
          await db.insert(trendSnapshots).values({
            productId: product.id,
            platform,
            snapshotDate: new Date(),
            mentionsCount: engagement.mentions,
            viewsCount: engagement.views,
            likesCount: engagement.likes,
            commentsCount: engagement.comments,
          });
        } catch (err) {
          console.error(
            `ingest failed for product=${product.id} keyword=${keyword} platform=${platform}`,
            err
          );
        }
      }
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
git commit -m "feat: add cron ingestion route"
```

---

### Task 8: Vercel Cron Configuration

**Files:**
- Create: `vercel.ts`

**Interfaces:**
- Consumes: the `/api/cron/ingest` route (Task 7).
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

- [ ] **Step 3: Set `CRON_SECRET` and `APIFY_TOKEN` on the Vercel project**

```bash
vercel env add CRON_SECRET production
vercel env add APIFY_TOKEN production
```

(Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` on cron-triggered requests once `CRON_SECRET` is set, matching the check in Task 7.)

- [ ] **Step 4: Commit**

```bash
git add vercel.ts package.json package-lock.json
git commit -m "feat: schedule daily ingestion via Vercel Cron"
```

---

### Task 9: Dashboard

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
            <div className="font-medium">{item.name}</div>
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

export default async function DashboardPage() {
  const rows = await db
    .select({
      productId: products.id,
      name: products.name,
      hypeScore: productScores.hypeScore,
      rank: productScores.rank,
    })
    .from(products)
    .leftJoin(productScores, eq(products.id, productScores.productId));

  const allSnapshots = await db
    .select()
    .from(trendSnapshots)
    .orderBy(asc(trendSnapshots.snapshotDate));

  const items = rows
    .map((row) => ({
      ...row,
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
git commit -m "feat: add seller-facing hype dashboard"
```

---

### Task 10: Manual End-to-End Verification

**Files:** none (verification only).

**Interfaces:** none — terminal task.

- [ ] **Step 1: Deploy a preview**

```bash
vercel deploy
```

- [ ] **Step 2: Manually trigger ingestion**

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<preview-url>/api/cron/ingest
```

Expected: `{"ok":true}`.

- [ ] **Step 3: Verify snapshots were written**

```bash
npx drizzle-kit studio
```

Expected: `trend_snapshots` has one row per (product, platform) pulled during Step 2.

- [ ] **Step 4: Verify the dashboard renders**

Open `https://<preview-url>/` in a browser.
Expected: every product shows "belum cukup data" (correct — only one snapshot exists per product so far, and the spec requires ≥2 before a score is computed).

- [ ] **Step 5: Trigger ingestion a second time and re-check**

Re-run Step 2, then reload the dashboard.
Expected: products now show a numeric score and a sparkline with 2 points, ranked highest-score-first.

- [ ] **Step 6: Promote to production (only if the user asks for it)**

```bash
vercel deploy --prod
```

---

## Self-Review Notes

- **Spec coverage:** Project scaffold (Task 1) → schema (Task 2) → seed (Task 3) → scoring (Task 4) → ingestion client (Task 5) → recompute (Task 6) → cron route (Task 7) → cron schedule (Task 8) → dashboard (Task 9) → manual verification (Task 10) covers every section of the spec: components, data model, scoring, workflow mechanism, error handling (per-keyword skip in Task 7, "not enough data yet" in Tasks 4/9), and testing (Vitest on the two logic-bearing modules, manual check for the DB-touching glue, matching the spec's own testing scope).
- **Type consistency checked:** `SnapshotInput` (Task 4) matches the shape returned by `db.select().from(trendSnapshots)` (Task 2) — same field names (`snapshotDate`, `mentionsCount`, `viewsCount`, `likesCount`, `commentsCount`) used consistently in Task 6. `fetchEngagement`'s return type `RawEngagement` (Task 5) matches the fields written into `trendSnapshots` in Task 7. `recomputeScores` (Task 6) is the exact name imported in Task 7.
- **No placeholders:** every step has runnable code or an exact command; no "TBD" or "add error handling" left unresolved.
