# Herbal Hype Recommendation System — Design

> **Revision note:** this spec was revised after the initial approval. The
> original design required a seller to supply a list of specific products
> to track. The actual requirement is the reverse: the system should
> discover which herbal products are trending on its own, from raw social
> data, with no product list supplied up front. This revision replaces the
> per-product keyword search with a category-hashtag net + AI-based
> extraction. Nothing has been implemented yet, so this revises the spec
> in place rather than layering a v2 document on top.

> **Revision 2 note:** revised again after a `/grilling` session covering
> a recommendation/opportunity-scoring extension. Two changes ripple
> through the rest of this document:
>
> 1. **Extraction moves from Claude Haiku (paid API) to a local
>    open-source LLM (Qwen2.5-7B-Instruct via Ollama)**, driven by a hard
>    $0-total-cost requirement. This is a real capability trade-off — see
>    Extraction engine below — and it changes the trigger cadence: a
>    Vercel serverless function can't reach a model running on a laptop,
>    so the ingestion route can no longer be triggered by Vercel Cron at
>    all (not even as the documented future upgrade the original design
>    left open) unless a paid/hosted extraction path is reintroduced. v1's
>    "manual trigger" now specifically means "run `npm run dev` locally,
>    with Ollama running, and trigger from there" — not "curl a deployed
>    URL from anywhere."
> 2. **A second ranked view is added: "Berpotensi Dijual" (opportunity
>    score)**, alongside the existing pure hype/trend ranking. It combines
>    the trend signal with a new competitor-density signal (Shopee listing
>    count) via a knowledge-based multi-criteria formula — explicitly not
>    collaborative filtering or a trained ranking model (see Non-goals and
>    Recommendation & Opportunity Scoring). Four product attributes (price
>    range, disease-specific vs. general, raw vs. processed, drink vs.
>    food) are descriptive/filter fields only — they do not feed the
>    score.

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

- No login/per-seller accounts — single shared dashboard. This also rules
  out content-based/personalized recommendation ("similar to what seller
  X already stocks") in v1, since that needs a seller profile to compare
  against — see Recommendation & Opportunity Scoring.
- No *trained* ranking for "worth stocking" — no labeled outcome data
  (e.g. actual sales tied to a trend score) exists yet to train or
  validate a model against, so the opportunity score is an explicit,
  human-set formula, not something learned. This is narrower than it
  first sounds: trend *detection* itself now legitimately uses an
  unsupervised statistical technique (see Recommendation & Opportunity
  Scoring), because "is this growth statistically unusual" only needs
  history, not labels. "Is this worth stocking" needs labels either way,
  and still doesn't have them.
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

### Recommendation layer: trend-only vs. opportunity-aware (this revision)

Three shapes were considered for what "recommend" should mean:

- **Content-based/personalized filtering (rejected):** recommend products
  similar to what a specific seller already stocks. Rejected — needs
  seller accounts/profiles as a reference point to compute similarity
  against, which is an explicit non-goal.
- **Faceted filtering only (kept, but not as the primary mechanism):**
  let sellers narrow the trend list by attribute (price, category, form).
  Kept as a UI feature layered on top of the ranking, not instead of a
  second ranked signal — the actual requirement was a "worth stocking"
  signal, not just a narrower "trending" list.
- **Knowledge-based multi-criteria scoring (chosen):** a second explicit
  ranking, "Berpotensi Dijual" (opportunity), computed from a small
  number of criteria (trend signal, competitor density) combined via a
  transparent, human-weighted formula (weighted sum). This is a
  recognized category of recommender system (knowledge-based /
  utility-based, in Burke's recommender-system taxonomy) that needs no
  training data or interaction history — it encodes an explicit business
  assumption ("less competition + rising trend = more worth stocking")
  rather than learning one, and the assumption stays visible and
  adjustable rather than hidden inside model weights.

Two techniques were considered and rejected for combining criteria into
one ranking:

- **Collaborative filtering / learning-to-rank (rejected):** need
  historical interaction or labeled-outcome data (real sales/conversion)
  that doesn't exist — the same gap as the original ML-ranking rejection
  above.
- **LDA / topic modeling (rejected — also considered and rejected for
  extraction, see Extraction engine below):** finds latent themes across
  a corpus, not per-caption named entities; performs poorly on short
  social captions; has no notion of canonical-name normalization. Wrong
  tool for both product discovery and for this scoring layer.

**Competitor-density signal source.** Three sources were considered for
"how many sellers already sell this product":

- **Scrape Instagram for seller/shop accounts (rejected):** no structured
  "who sells X" data exists on Instagram — no actor returns seller
  listings the way a marketplace search does. Any Instagram-based signal
  would really be a keyword-search proxy for "who's *posting* about X",
  not "who's *selling* X" — not precise enough to justify the added
  scraping cost.
- **Proxy from existing hashtag data — distinct posting-account count
  (rejected as a competitor signal, still a legitimate different
  metric):** free, already-collected, but measures posting/buzz
  saturation, not seller/market saturation. Using it as "competitor
  count" would mislabel what it actually measures.
- **Shopee marketplace search, counting distinct seller/shop accounts per
  product (chosen):** Shopee has structured listing data per search — a
  real, if approximate, competition signal. Available via existing
  third-party Apify actors (e.g. `xtracto/shopee-search`).

**Product attributes** (price range, disease-specific vs. general, raw
vs. processed, drink vs. food; optional additions: BPOM/Halal
certification, packaging form, target segment) were considered as either
scored inputs (assuming a "better" direction per attribute) or
descriptive/filter-only fields. Scoring them was rejected — the "better"
direction is a business judgment call that varies by seller strategy
(a disease-specific niche can outsell a general-use product for some
sellers), and baking an unvalidated assumption into the score risks
misleading rather than helping. They are descriptive/filter fields only;
only the trend signal and competitor density feed the opportunity score.

### Extraction engine: paid API vs. local model (this revision)

The original design's Claude Haiku extraction cost (~$1.5/month, see
Components) was ruled unacceptable under a hard $0-total-cost
requirement introduced this revision. Alternatives considered:

- **LDA / unsupervised topic modeling (rejected):** wrong tool for entity
  extraction — see above.
- **Raw (non-fine-tuned) BERT-family model, e.g. IndoBERT (rejected):**
  encoder-only, no instruction-following or generation capability at
  all — architecturally cannot perform an open-ended "extract and
  normalize the product name" task, regardless of prompting.
- **Fine-tuned BERT-family model as a Named Entity Recognition head
  (deferred, not rejected):** the technically correct category of model
  for this task, but needs labeled training data that doesn't exist yet.
  See Open Questions for the bootstrap plan.
- **Embedding-similarity matching against a fixed known-product list
  (rejected as the primary path):** zero training needed, but bounded to
  products already known — defeats the core "no product list supplied
  up front" requirement (see Project Description).
- **Fixed keyword/fuzzy-match list (documented fallback, not chosen):**
  zero cost, zero setup, fully automatable via Vercel Cron — same
  "bounded to a known list" problem. Remains the fallback if the local
  model path proves unworkable in practice.
- **Hosted inference for an open-source model, e.g. Groq/Together/
  Replicate (rejected):** removes the Anthropic bill but reintroduces a
  *different* recurring bill (or an unreliable free tier not fit for an
  unattended production job) — doesn't satisfy the $0 requirement any
  better than staying on Claude.
- **Local open-source LLM via Ollama (chosen):** genuinely $0 recurring
  cost, confirmed to fit the available hardware (MacBook Pro, Apple M1
  Pro, 16GB unified memory — comfortably runs a quantized 7-8B
  instruction-tuned model). **Qwen2.5-7B-Instruct** chosen for its
  multilingual/Indonesian instruction-following at that size. Accepted
  trade-offs: (a) extraction quality is expected to be lower than Claude
  Haiku, particularly on spelling-variant normalization and
  distinguishing specific products from generic wellness language; (b)
  the ingestion route can no longer be triggered from Vercel — see the
  cadence note below.

### Trigger cadence (v1: manual, not automatic cron)

The ingestion route itself (`/api/cron/ingest`) doesn't know or care how
it gets triggered — it just runs one ingestion pass when called. That
makes the trigger a separate, cheap-to-change decision from the pipeline
architecture:

- **v1 (chosen): manual, two runs spaced a few days apart, run locally.**
  Run `npm run dev` with Ollama running locally, then trigger the route
  by hand (`curl` with the cron secret, against `localhost`) roughly
  once, then again 3–7 days later. Two runs are enough for the scoring
  window (N=3 days) to produce a real growth comparison — the algorithm
  only needs *a* snapshot before its 3-day cutoff and *a* snapshot
  at/after it, not a snapshot every single day. Apify usage at this
  cadence (a handful of runs total, not 30/month) is small enough to
  likely stay inside Apify's free monthly credit — see README for the
  cost comparison.
- **Automatic daily cron — not reachable in this revision.** The
  original design left this as a documented upgrade path (add Vercel
  Cron pointing at the same route). That path is closed under the
  local-Ollama extraction engine: a Vercel serverless function has no
  network path to a model running on a laptop. Reopening it requires
  reintroducing a paid or hosted extraction engine (Claude Haiku, or a
  hosted open-source model) — see Extraction engine and Open Questions.
- **One-time run only (documented, not chosen):** rejected as the
  default — a single run can never produce a `hype_score` at all (the
  formula needs a before/after comparison), so every product would
  permanently show "not enough data." Still cheaper than two runs, but
  it stops being a *hype* tool and becomes a static "what's being talked
  about right now" list.

## Workflow Mechanism

```
Manual local trigger (npm run dev + Ollama running)
        │
        ▼
Ingestion — pulls recent posts from a small FIXED set of broad
        category hashtags (#jamu, #herbal, #obatherbal,
        #jamutradisional, #ramuanherbal), both platforms, via Apify
        │
        ▼
Dedup — the same post can surface under 2+ category hashtags; drop
        repeats by platform post ID before spending an extraction call
        │
        ▼
Extraction — batches captions to a LOCAL model (Qwen2.5-7B-Instruct via
        Ollama), asking it to extract ONLY specific named herbal
        products, normalized to a canonical form (e.g. "jamu kunyit
        asem" → "kunyit asam"), and to skip generic wellness words
        ("sehat", "herbal" itself, etc.)
        │
        ▼
Resolve/create product — for each normalized name seen today: look it
        up in `products`; if never seen before, insert it (stamped
        with first_seen_at, attribute fields left null until tagged)
        │
        ▼
trend_snapshots — append mentions/engagement for (product, platform,
        date), same shape as before — just sourced from extraction
        output instead of a per-product keyword search result
        │
        ▼
Competitor scrape (NEW) — for each product, search Shopee for the
        product name, count distinct seller/shop accounts in the
        results, append to competitor_snapshots
        │
        ▼
Trend scoring (UPGRADED) — for each product, compute a z-score: how
        many standard deviations its growth rate sits from the mean
        growth rate across ALL currently-tracked products this run.
        Unsupervised — no labels, but genuinely improves as more
        products/snapshots accumulate (the population baseline gets
        more representative). Still needs ≥2 snapshots per product.
        │
        ▼
Opportunity scoring (NEW) — weighted-sum of the trend z-score +
        normalized inverse competitor count (fewer sellers = higher).
        An explicit, human-weighted formula (knowledge-based
        recommender), not learned — see Recommendation & Opportunity
        Scoring. Descriptive attributes (price range, disease-specific/
        general, raw/processed, drink/food) do NOT feed this formula.
        │
        ▼
Dashboard — two ranked views: "Lagi Nge-tren" (trend z-score only) and
        "Berpotensi Dijual" (opportunity score); filters over the
        descriptive attributes; "🆕 baru terdeteksi" badge using
        first_seen_at
```

An interactive version of the original (pre-revision) workflow diagram
is here: https://claude.ai/code/artifact/484d9155-0fb3-40bc-b574-85bf46a7c8fc
— the collection vs. scoring split it shows still holds; the collection
half is now "category hashtags → dedup → extraction (+ Shopee
competitor scrape)" and the scoring half now branches into trend
z-score + opportunity score.

**Steps:**

1. **Trigger** — manual, run locally (`npm run dev` + Ollama running),
   two runs spaced a few days apart — see Trigger cadence above.
   Automatic Vercel Cron is not reachable under the local extraction
   engine (see Extraction engine).
2. **Ingestion** — pulls recent posts for each of a small, fixed list of
   category hashtags (not product names), across both platforms, via the
   Apify actors.
3. **Dedup** — posts are deduplicated by platform post ID before
   extraction, since the same post can appear under multiple category
   hashtags.
4. **Extraction** — captions are batched to a local Qwen2.5-7B-Instruct
   model (via Ollama's JSON-mode API) to extract specific herbal product
   names mentioned, normalized to a canonical form.
5. **Resolve/create product** — each normalized name is looked up in
   `products`; new names are inserted automatically, no approval step;
   descriptive attribute fields start null and are tagged manually later
   (see Data Model).
6. **Raw storage** — engagement for each (product, platform, date) is
   appended to `trend_snapshots`, never overwritten.
7. **Competitor scrape** — for each product, Shopee is searched by
   product name and the distinct seller/shop count is appended to
   `competitor_snapshots`.
8. **Trend scoring** — for each product, a z-score compares its growth
   rate to the population of all currently-tracked products' growth
   rates this run.
9. **Opportunity scoring** — trend z-score and normalized inverse
   competitor count are combined via a weighted-sum formula.
10. **Dashboard** — reads only pre-computed scores and history (no live
    API or model calls on page load); shows both ranked views, a trend
    sparkline per product, filters over descriptive attributes, and a
    "new" badge for recently first-seen products.

## Components

- **Next.js app** (App Router) — dashboard pages + API routes, run
  locally for ingestion (see Trigger cadence), dashboard-only pages can
  still deploy to Vercel free tier since they only read from the
  database.
- **Trigger** — `/api/cron/ingest`, called manually from a local
  `npm run dev` session. No Vercel Cron path in this revision — see
  Extraction engine.
- **Ingestion module** — calls the Apify actor per category hashtag,
  normalizes results, dedupes by post ID.
- **Extraction module** — calls a **local Qwen2.5-7B-Instruct model via
  Ollama** (JSON-mode structured output) to extract and normalize
  product names from a batch of captions. Chosen to satisfy a hard
  $0-total-cost requirement — see Extraction engine above for the full
  set of alternatives considered and why each was rejected. Accepted
  quality trade-off vs. the original Claude Haiku design: weaker
  spelling-variant normalization and generic-term filtering, expected to
  need more periodic review of extraction output (see Open Questions).

  A pure-code alternative (matching secondary hashtags that co-occur
  with the category hashtags, no LLM call) was considered and rejected:
  it can't normalize spelling/naming variants of the same product
  (`#jahemerah` vs `#wedangjahe` would become two separate products), it
  misses products mentioned only in caption text rather than as a
  hashtag, and it's more prone to miscounting generic promotional
  hashtags as products. The LLM call cost has been replaced by the
  local-model trade-off described in Extraction engine above.
- **Competitor module (NEW)** — calls a Shopee-search Apify actor
  (e.g. `xtracto/shopee-search`) per product name, counts distinct
  seller/shop accounts in the results, appends to
  `competitor_snapshots`. Same skip-and-continue error handling as the
  hashtag ingestion calls.
- **Trend scoring module (UPGRADED)** — pure function, run after
  ingestion writes new snapshots. Replaces the fixed growth-rate formula
  with a population-relative z-score (see Scoring).
- **Opportunity scoring module (NEW)** — pure function combining trend
  z-score and normalized competitor count into `opportunity_score`, via
  an explicit weighted-sum formula (see Scoring).
- **Neon Postgres** (via Vercel Marketplace), accessed with Drizzle ORM.

## Data Model

**`products`**
| column | notes |
|---|---|
| id | |
| name | canonical name, as normalized by the extraction step |
| category | fixed to `herbal` in v1 |
| first_seen_at | timestamp of first detection — powers the "🆕 new" badge |
| price_range | nullable, descriptive/filter only — manually tagged, does not feed any score |
| specificity | nullable, `general` \| `disease_specific`, descriptive/filter only |
| processing | nullable, `raw` \| `processed`, descriptive/filter only |
| form | nullable, `drink` \| `food`, descriptive/filter only |
| certification | nullable, optional (e.g. `bpom`, `halal`), descriptive/filter only |

(The `keywords` column from the original design is dropped — products
are no longer manually seeded with search terms; they're discovered.
The five new columns are all nullable and populated by manual tagging,
not by extraction — see Workflow Mechanism step 5 and Open Questions.)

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

**`competitor_snapshots`** (NEW) — append-only, one row per (product, date) Shopee pull
| column | notes |
|---|---|
| id | |
| product_id | FK → products |
| snapshot_date | |
| seller_count | distinct Shopee seller/shop accounts found for this product name |
| pulled_at | |

**`product_scores`** — latest value only, overwritten each run
| column | notes |
|---|---|
| product_id | FK → products, PK |
| hype_score | population-relative z-score, replaces the fixed growth-rate formula — see Scoring |
| rank | rank by `hype_score` desc — powers the "Lagi Nge-tren" view |
| opportunity_score | NEW — weighted-sum of `hype_score` and normalized inverse `seller_count` |
| opportunity_rank | NEW — rank by `opportunity_score` desc — powers the "Berpotensi Dijual" view |
| computed_at | |

## Scoring

**Trend score (upgraded from a fixed growth-rate formula to a
population-relative z-score).** For each product, still comparing the
last N days (N=3) to the N days before that, but the growth rate is now
scored *relative to every other currently-tracked product's growth rate
this run*, not against a fixed formula:

```
growth_rate(p)   = (engagement_now(p) - engagement_prev(p)) / max(engagement_prev(p), floor)
mean, stddev     = mean and standard deviation of growth_rate across ALL
                    products with ≥2 snapshots this run
hype_score(p)    = (growth_rate(p) - mean) / max(stddev, epsilon)
rank             = sort by hype_score desc
```

- This is unsupervised, not learned from labels — but it genuinely
  improves as more products/snapshots accumulate: the population
  `mean`/`stddev` baseline gets more representative over time, so what
  counts as "statistically unusual growth" gets better calibrated. See
  Recommendation & Opportunity Scoring.
- `floor` and `epsilon` are minimum denominators, same purpose as the
  original design's `floor` — avoid divide-by-zero / artificially
  infinite scores for products going from 0 engagement or with a
  single-product population.
- A product needs ≥2 snapshots to have a `growth_rate` at all, same as
  before.

**Opportunity score (NEW).** A knowledge-based, explicitly-weighted
combination of trend and competitor density — not learned, not
collaborative filtering:

```
competitor_signal(p) = 1 / max(seller_count(p), 1)          # normalized: fewer sellers = higher
opportunity_score(p) = w_trend * normalize(hype_score(p))
                      + w_competition * normalize(competitor_signal(p))
opportunity_rank     = sort by opportunity_score desc
```

- `w_trend`/`w_competition` start at 0.6/0.4 (see Recommendation &
  Opportunity Scoring for why these are explicit and adjustable, not
  learned) — exposed as a tunable constant, not hardcoded silently.
- `normalize()` puts both signals on a comparable 0-1 scale before
  weighting (e.g. min-max over the current run's tracked products) —
  without this, raw z-scores and raw inverse-seller-counts aren't on
  compatible scales.
- Descriptive attributes (price range, specificity, processing, form,
  certification) do **not** appear in this formula — see Non-goals and
  Recommendation & Opportunity Scoring for why.
- A product needs both a `hype_score` (≥2 trend snapshots) and at least
  one `competitor_snapshots` row to get an `opportunity_score`; missing
  either, the dashboard shows "belum cukup data" for that view same as
  the existing trend-score rule.

A product with fewer than 2 snapshots has no `hype_score` yet; the
dashboard shows "not enough data yet" for it instead of a misleading
number. In this revision, this rule does double duty: it's also what
keeps a one-off bad extraction harmless — a name the local model only
ever extracts once never earns a score and never surfaces as a
recommendation.

## Error Handling

- **One category hashtag's API call fails or is rate-limited** — logged
  and skipped; the rest of that run continues.
- **The extraction call fails** — logged and skipped for that batch;
  today's posts from that batch simply don't contribute a snapshot, and
  the next manual run picks back up. No partial/garbled product names
  get written.
- **Ollama isn't running, or the local model isn't pulled (NEW)** — since
  ingestion only runs locally now (see Trigger cadence), this fails loud
  and immediate against `localhost`, not silently in a cloud cron log —
  the person running it sees the connection error directly in their own
  terminal.
- **The Shopee competitor scrape fails for a product (NEW)** — logged and
  skipped for that product this run, same skip-and-continue pattern as a
  hashtag failure; that product's `opportunity_score` stays stale/absent
  until a later run succeeds.
- **A whole local run fails** — no cloud cron to self-heal on; the person
  running it re-runs manually. No silent failure mode since there's
  no unattended schedule in this revision.
- **A product has fewer than 2 trend snapshots** — dashboard shows "not
  enough data yet" for the trend view rather than computing a score from
  insufficient history. A product with a trend score but no competitor
  snapshot shows the same for the opportunity view specifically.
- **The local model extracts a junk or non-product name** — no separate
  moderation step; if the name doesn't recur, it never earns a score and
  never surfaces. The extraction prompt still explicitly instructs the
  model to extract only specific named herbal products, not generic
  wellness terms — but see Extraction engine for the accepted quality
  trade-off vs. Claude Haiku on this specific instruction.

## Testing

- The trend z-score and opportunity-score functions are the pieces of
  non-trivial logic here, so they get unit tests with fixture snapshots
  (rising growth, falling growth, near-zero baseline, single-product
  population, missing competitor data).
- The extraction module gets a unit test with fixture captions (mocked
  model response), checking normalization and that generic terms are
  excluded — same shape as before, just pointed at the local model's
  response format instead of Claude's.
- Ingestion is verified with a manual check against Apify and a locally
  running Ollama — for v1 this manual trigger *is* the operating mode
  (two runs, spaced apart), not just a pre-deploy sanity check.
- No end-to-end test suite for v1 — not enough surface area yet to
  justify one.

## Open Questions / Future Work

- Per-seller accounts, if a paid/premium tier is introduced later — would
  also unlock content-based/personalized recommendation (see
  Recommendation & Opportunity Scoring).
- A *trained* opportunity ranking, once real sales/conversion data exists
  to validate against — the current formula's weights (`w_trend`/
  `w_competition`) are a starting guess, not validated against outcomes.
- Bootstrap plan for a fine-tuned local NER model: keep every real
  extraction result (caption + extracted product name) as a labeled
  example; once enough real examples accumulate, fine-tune a small
  BERT-family model (e.g. IndoBERT) as a cheaper/faster replacement for
  the Ollama LLM call, keeping the local model only for cases the NER
  model is unsure about.
- Reconsider the local-only extraction engine if the $0-cost constraint
  is ever relaxed — reintroducing Claude Haiku (or a hosted model) would
  also reopen the automatic-Vercel-Cron upgrade path this revision
  closes.
- Tuning the opportunity formula's weights and the z-score window based
  on how well the ranking actually tracks real-world demand.
- Tuning the category hashtag list itself — if it's too narrow, real
  trends get missed; too broad, ingestion/extraction cost/time rises.
- Name-normalization edge cases the local model gets wrong (e.g. two
  genuinely different products merged under one canonical name, or one
  product split into two) — expected to need more frequent review than
  the original Claude Haiku design, given the accepted quality
  trade-off.
- Manual attribute-tagging workflow — v1 leaves this as direct
  DB edits (`drizzle-kit studio`); a lightweight admin form is a natural
  upgrade if tagging volume grows.
- Shopee actor reliability/selection — `xtracto/shopee-search` was
  identified as available at spec time; not yet load-tested at this
  project's actual ingestion volume.
