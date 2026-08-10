# Herbal Hype Recommendation System — Design

## Project Description

A recommendation system for herbal/jamu resellers. Instead of recommending
a remedy to a patient, it recommends *what to sell*: it tracks TikTok and
Instagram activity around herbal products (mentions, engagement, growth
over time) and surfaces which products are currently trending, so a
seller can decide what's worth stocking right now.

- **Audience:** other herbal/jamu sellers and resellers (not the end
  consumer), accessed as a shared dashboard — no per-seller accounts in v1.
- **Scope:** herbal/jamu products specifically, not general health products.
- **Data source:** TikTok and Instagram, pulled via a paid third-party
  API (Apify hashtag/keyword scraper actors) rather than a custom scraper
  or the platforms' official APIs — official APIs don't expose arbitrary
  public trend data, and a custom scraper is fragile and costly to
  maintain against anti-bot measures.

### Non-goals (v1)

- No login/per-seller accounts — single shared dashboard.
- No ML-based ranking — no labeled outcome data (e.g. actual sales tied
  to a trend score) exists yet to train or validate against.
- No auto-discovery of new hashtags/keywords — the tracked product list
  is curated manually.
- No product categories beyond herbal/jamu.

## Approach

Three approaches were considered:

- **On-demand pull (rejected):** fetch and score data live on every
  dashboard load. Simpler (no cron, no database), but "hype" means
  *rising*, not *currently high* — without stored history there's nothing
  to compare against, which undercuts the actual point of the tool. Also
  risks hitting API rate limits on every page view.
- **ML-based ranking (rejected for v1):** train a ranking model instead
  of a heuristic. Premature — there's no labeled ground truth (real sales
  or conversions) to train or evaluate against yet. Worth revisiting once
  the heuristic version has run long enough to generate that data.
- **Batch pipeline + heuristic hype score (chosen):** a scheduled job
  pulls data on a fixed cadence, appends it to history, and a heuristic
  formula scores products from that history. This is the minimum needed
  to actually detect a trend rather than a snapshot.

## Workflow Mechanism

```
Vercel Cron (daily)
        │  triggers
        ▼
Ingestion function ───keyword query──▶ Apify (third-party)
        │              ◀──raw mentions──   TikTok + Instagram
        │                 + engagement      hashtag scrapers
        │  appends
        ▼
trend_snapshots (Postgres, append-only)
        │  reads last 3 days vs. prior 3 days
        ▼
Scoring function ── computes hype_score
        │  writes (overwrites)
        ▼
product_scores (Postgres, latest value only)
        │  reads ranked list
        ▼
Next.js dashboard (seller-facing)
```

An interactive version of this diagram, with the collection and scoring
paths visually distinguished, is here:
https://claude.ai/code/artifact/484d9155-0fb3-40bc-b574-85bf46a7c8fc

**Steps:**

1. **Trigger** — Vercel Cron fires daily. Hype trends don't need
   hourly granularity, and a daily cadence keeps Apify usage (and cost)
   down.
2. **Ingestion** — a serverless function loops over the curated list of
   tracked herbal products/keywords (e.g. "kunyit asam", "madu hutan",
   "jamu kapsul") and calls the Apify actor for each, pulling recent
   mention and engagement counts from TikTok and Instagram.
3. **Raw storage** — every pull is appended to `trend_snapshots`, never
   overwritten. This history is what makes "rising" detectable.
4. **Scoring** — for each product, compares the latest snapshot window to
   the prior window and computes a single `hype_score`, then
   writes/overwrites `product_scores`.
5. **Dashboard** — reads only the pre-computed scores and history (no
   live API calls on page load), showing a ranked list and a trend
   sparkline per product.

## Components

- **Next.js app** (App Router) — dashboard pages + API routes, deployed
  on Vercel.
- **Vercel Cron** — triggers `/api/cron/ingest` on a daily schedule.
- **Ingestion module** — calls the Apify actor per tracked keyword,
  normalizes results into snapshot rows.
- **Scoring module** — a pure function, run immediately after ingestion
  writes new snapshots.
- **Neon Postgres** (via Vercel Marketplace), accessed with Drizzle ORM.

## Data Model

**`products`**
| column | notes |
|---|---|
| id | |
| name | |
| category | fixed to `herbal` in v1 |
| keywords | text[], the hashtags/search terms tracked for this product |

**`trend_snapshots`** — append-only, one row per (product, platform, date) pull
| column | notes |
|---|---|
| id | |
| product_id | FK → products |
| platform | `tiktok` \| `instagram` |
| snapshot_date | |
| mentions_count | |
| views_count | |
| likes_count | |
| comments_count | |
| pulled_at | |

**`product_scores`** — latest value only, overwritten each run
| column | notes |
|---|---|
| product_id | FK → products, PK |
| hype_score | |
| rank | |
| computed_at | |

## Scoring

For each product, comparing the last N days (proposed N=3) to the N days
before that:

```
growth_rate = (engagement_now - engagement_prev) / max(engagement_prev, floor)
hype_score  = growth_rate * log(1 + engagement_now)
rank        = sort by hype_score desc
```

- `growth_rate` rewards products that are *rising*, not just currently
  popular.
- `log(1 + engagement_now)` dampens noise from tiny sample sizes — a
  product with 2 mentions shouldn't spike to a huge score from a small
  absolute jump.
- `floor` is a minimum denominator so a product going from 0 to any
  engagement doesn't produce a divide-by-zero or an artificially infinite
  growth rate.

This is a v1 heuristic. The window size and weighting are expected to
need tuning once real data is flowing — that's normal, not a gap to close
before shipping.

A product with fewer than 2 snapshots has no `hype_score` yet; the
dashboard shows "not enough data yet" for it instead of a misleading
number.

## Error Handling

- **One keyword's API call fails or is rate-limited** — logged and
  skipped; the rest of that cron run continues. One bad keyword doesn't
  fail the whole pull.
- **The whole cron run fails** — self-heals on the next scheduled run;
  failures surface in Vercel's cron logs.
- **A product has fewer than 2 snapshots** — dashboard shows "not enough
  data yet" rather than computing a score from insufficient history.

## Testing

- The scoring function is the one piece of non-trivial logic here, so it
  gets a unit test with fixture snapshots (rising growth, falling growth,
  near-zero baseline).
- Ingestion gets a manual check against Apify with a small keyword list
  before wiring the full daily cron.
- No end-to-end test suite for v1 — not enough surface area yet to
  justify one.

## Open Questions / Future Work

- Per-seller accounts, if a paid/premium tier is introduced later.
- Auto-discovery of new trending hashtags/keywords, beyond the manually
  curated product list.
- ML-based ranking, once real sales/conversion data exists to train and
  validate against.
- Tuning the scoring window and weights based on how well `hype_score`
  actually tracks real-world demand.
