# Herbal Hype Recommendation System — Design

> **Revision note:** this spec was revised after the initial approval. The
> original design required a seller to supply a list of specific products
> to track. The actual requirement is the reverse: the system should
> discover which herbal products are trending on its own, from raw social
> data, with no product list supplied up front. This revision replaces the
> per-product keyword search with a category-hashtag net + AI-based
> extraction. Nothing has been implemented yet, so this revises the spec
> in place rather than layering a v2 document on top.

## Project Description

A recommendation system for herbal/jamu resellers. Instead of recommending
a remedy to a patient, it recommends *what to sell*: it watches TikTok and
Instagram activity in the herbal/jamu space, **discovers specific product
names on its own** (no seller-supplied product list), and surfaces which
of those products are currently trending, so a seller can decide what's
worth stocking right now.

- **Audience:** other herbal/jamu sellers and resellers (not the end
  consumer), accessed as a shared dashboard — no per-seller accounts in v1.
- **Scope:** herbal/jamu products specifically, not general health products.
- **Data source:** TikTok and Instagram, pulled via a paid third-party
  API (Apify hashtag/keyword scraper actors) rather than a custom scraper
  or the platforms' official APIs — official APIs don't expose arbitrary
  public trend data, and a custom scraper is fragile and costly to
  maintain against anti-bot measures.
- **Discovery, not lookup:** the system doesn't search for products it's
  told about — it casts a net over broad herbal/jamu category hashtags,
  reads what's actually being posted, and figures out the specific product
  names itself.

### Non-goals (v1)

- No login/per-seller accounts — single shared dashboard.
- No ML-based ranking — no labeled outcome data (e.g. actual sales tied
  to a trend score) exists yet to train or validate against.
- No manual moderation/approval queue for newly discovered products —
  a name that only appears once and never recurs simply never earns a
  score, which is enough of a noise filter for v1 (see Scoring).
- No product categories beyond herbal/jamu.

## Approach

Three approaches were considered for the overall pipeline shape:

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

A second decision, specific to this revision, was **how products get
into the system at all**:

- **Curated keyword list per product (original design, rejected):**
  search Apify per specific product keyword (e.g. "kunyit asam"). Simple
  and cheap, but requires the seller/client to already know every product
  worth tracking — it can only ever confirm a trend on something already
  named, never discover something new.
- **Category hashtag net + AI extraction (chosen):** pull posts from a
  small, fixed set of broad herbal/jamu category hashtags (not specific
  products), then have an LLM read the captions and extract whichever
  specific product names are actually mentioned, normalized to a
  canonical form. Products that are new today get created automatically.
  This is the only approach that satisfies "no product list supplied
  up front" — it needs a broader net (more posts pulled per day) and an
  LLM call, but both stay cheap at this scale (see Components).

### Trigger cadence (v1: manual, not automatic cron)

The ingestion route itself (`/api/cron/ingest`) doesn't know or care how
it gets triggered — it just runs one ingestion pass when called. That
makes the trigger a separate, cheap-to-change decision from the pipeline
architecture:

- **v1 (chosen): manual, two runs spaced a few days apart.** Trigger the
  route by hand (`curl` with the cron secret) roughly once, then again
  3–7 days later. Two runs are enough for the scoring window (N=3 days)
  to produce a real growth comparison — the algorithm only needs *a*
  snapshot before its 3-day cutoff and *a* snapshot at/after it, not a
  snapshot every single day. Apify usage at this cadence (a handful of
  runs total, not 30/month) is small enough to likely stay inside Apify's
  free monthly credit — see README for the cost comparison.
- **Automatic daily cron (documented upgrade path, not v1):** add Vercel
  Cron pointing at the same route on a daily schedule. This turns the
  static "run twice, get one report" tool into a continuously
  updating dashboard, at the ongoing Apify cost documented in README.
  Because the route doesn't change, upgrading later is just adding the
  cron config — not a rework of the pipeline.
- **One-time run only (documented, not chosen):** rejected as the
  default — a single run can never produce a `hype_score` at all (the
  formula needs a before/after comparison), so every product would
  permanently show "not enough data." Still cheaper than two runs, but
  it stops being a *hype* tool and becomes a static "what's being talked
  about right now" list.

## Workflow Mechanism

```
Cron/manual trigger
        │
        ▼
Ingestion — pulls recent posts from a small FIXED set of broad
        category hashtags (#jamu, #herbal, #obatherbal,
        #jamutradisional, #ramuanherbal), both platforms, via Apify
        │
        ▼
Dedup — the same post can surface under 2+ category hashtags; drop
        repeats by platform post ID before spending an LLM call on it
        │
        ▼
Extraction — batches captions to Claude (Haiku 4.5), asking it to
        extract ONLY specific named herbal products, normalized to a
        canonical form (e.g. "jamu kunyit asem" → "kunyit asam"), and
        to skip generic wellness words ("sehat", "herbal" itself, etc.)
        │
        ▼
Resolve/create product — for each normalized name seen today: look it
        up in `products`; if never seen before, insert it (stamped
        with first_seen_at)
        │
        ▼
trend_snapshots — append mentions/engagement for (product, platform,
        date), same shape as before — just sourced from extraction
        output instead of a per-product keyword search result
        │
        ▼
Scoring — UNCHANGED: growth-vs-history hype_score, still needs ≥2
        snapshots. This also keeps one-off junk extractions harmless —
        a name that only ever appears once never earns a score, so it
        never surfaces as a recommendation. No moderation queue needed.
        │
        ▼
Dashboard — mostly unchanged; adds a "🆕 baru terdeteksi" badge using
        first_seen_at, since a fresh detection is itself a signal
```

An interactive version of the original (pre-revision) workflow diagram
is here: https://claude.ai/code/artifact/484d9155-0fb3-40bc-b574-85bf46a7c8fc
— the collection vs. scoring split it shows still holds; the collection
half is now "category hashtags → dedup → extraction" instead of
"per-product keyword search."

**Steps:**

1. **Trigger** — v1 runs on manual trigger (two runs, spaced a few days
   apart — see Trigger cadence above); Vercel Cron on a daily schedule is
   a documented upgrade, not required for v1.
2. **Ingestion** — a serverless function pulls recent posts for each of
   a small, fixed list of category hashtags (not product names), across
   both platforms, via the Apify actors.
3. **Dedup** — posts are deduplicated by platform post ID before
   extraction, since the same post can appear under multiple category
   hashtags.
4. **Extraction** — captions are batched to Claude Haiku 4.5 with a
   structured-output request: extract specific herbal product names
   mentioned, normalized to a canonical form.
5. **Resolve/create product** — each normalized name is looked up in
   `products`; new names are inserted automatically, no approval step.
6. **Raw storage** — engagement for each (product, platform, date) is
   appended to `trend_snapshots`, never overwritten.
7. **Scoring** — for each product, compares the latest snapshot window to
   the prior window and computes a single `hype_score`.
8. **Dashboard** — reads only the pre-computed scores and history (no
   live API or LLM calls on page load), showing a ranked list, a trend
   sparkline, and a "new" badge for recently first-seen products.

## Components

- **Next.js app** (App Router) — dashboard pages + API routes, deployed
  on Vercel.
- **Trigger** — `/api/cron/ingest`, called manually (v1) or by Vercel
  Cron on a daily schedule (upgrade path — see Trigger cadence above).
- **Ingestion module** — calls the Apify actor per category hashtag,
  normalizes results, dedupes by post ID.
- **Extraction module** — calls Claude Haiku 4.5 via the Anthropic API
  (structured output) to extract and normalize product names from a
  batch of captions. Haiku was chosen over a larger model to minimize
  cost — this is a repetitive extraction task (normalize product names,
  skip generic terms), not one that needs deep reasoning. Estimated cost
  at this volume: ~$1.5/month, billed separately from any Claude.ai
  subscription (the Messages API is billed per-token via its own API
  key, regardless of a Pro/Max plan).

  A pure-code alternative (matching secondary hashtags that co-occur
  with the category hashtags, no LLM call) was considered and rejected:
  it can't normalize spelling/naming variants of the same product
  (`#jahemerah` vs `#wedangjahe` would become two separate products), it
  misses products mentioned only in caption text rather than as a
  hashtag, and it's more prone to miscounting generic promotional
  hashtags as products. The LLM call costs about $1.5/month more than
  the free alternative — small relative to what it fixes.
- **Scoring module** — a pure function, run immediately after ingestion
  writes new snapshots. Unchanged from the original design.
- **Neon Postgres** (via Vercel Marketplace), accessed with Drizzle ORM.

## Data Model

**`products`**
| column | notes |
|---|---|
| id | |
| name | canonical name, as normalized by the extraction step |
| category | fixed to `herbal` in v1 |
| first_seen_at | timestamp of first detection — powers the "🆕 new" badge |

(The `keywords` column from the original design is dropped — products
are no longer manually seeded with search terms; they're discovered.)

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

Unchanged from the original design. For each product, comparing the last
N days (proposed N=3) to the N days before that:

```
growth_rate = (engagement_now - engagement_prev) / max(engagement_prev, floor)
hype_score  = growth_rate * log(1 + engagement_now)
rank        = sort by hype_score desc
```

- `growth_rate` rewards products that are *rising*, not just currently
  popular.
- `log(1 + engagement_now)` dampens noise from tiny sample sizes.
- `floor` is a minimum denominator so a product going from 0 to any
  engagement doesn't produce a divide-by-zero or an artificially infinite
  growth rate.

A product with fewer than 2 snapshots has no `hype_score` yet; the
dashboard shows "not enough data yet" for it instead of a misleading
number. In this revision, this rule does double duty: it's also what
keeps a one-off bad extraction harmless — a name the LLM only ever
extracts once never earns a score and never surfaces as a
recommendation.

## Error Handling

- **One category hashtag's API call fails or is rate-limited** — logged
  and skipped; the rest of that cron run continues.
- **The extraction call fails** — logged and skipped for that batch;
  today's posts from that batch simply don't contribute a snapshot, and
  tomorrow's run picks back up. No partial/garbled product names get
  written.
- **The whole cron run fails** — self-heals on the next scheduled run;
  failures surface in Vercel's cron logs.
- **A product has fewer than 2 snapshots** — dashboard shows "not enough
  data yet" rather than computing a score from insufficient history.
- **The LLM extracts a junk or non-product name** — no separate
  moderation step; if the name doesn't recur, it never earns a score and
  never surfaces. The extraction prompt also explicitly instructs the
  model to extract only specific named herbal products, not generic
  wellness terms.

## Testing

- The scoring function is the one piece of non-trivial logic here, so it
  gets a unit test with fixture snapshots (rising growth, falling growth,
  near-zero baseline).
- The extraction module gets a unit test with fixture captions
  (mocked API response), checking normalization and that generic terms
  are excluded.
- Ingestion is verified with a manual check against Apify — for v1 this
  manual trigger *is* the operating mode (two runs, spaced apart), not
  just a pre-cron sanity check.
- No end-to-end test suite for v1 — not enough surface area yet to
  justify one.

## Open Questions / Future Work

- Per-seller accounts, if a paid/premium tier is introduced later.
- ML-based ranking, once real sales/conversion data exists to train and
  validate against.
- Tuning the scoring window and weights based on how well `hype_score`
  actually tracks real-world demand.
- Tuning the category hashtag list itself — if it's too narrow, real
  trends get missed; too broad, ingestion/extraction cost rises.
- Name-normalization edge cases the LLM gets wrong (e.g. two genuinely
  different products merged under one canonical name, or one product
  split into two) — expected to need periodic review once real data
  accumulates.
