---
name: backfill-instagram-snapshot
description: Backfill real Instagram post URL + username into trend_snapshots for products whose "Snapshot Instagram" card is empty, via one cheap targeted Apify call. Use when the dashboard shows no IG snapshot for a product and a real Apify token with remaining quota is available.
---

# Backfill Instagram Snapshot

## Why this exists

The dashboard's Top 1/2/3 cards show a "Lihat di Instagram ↗" snapshot —
a real, clickable link to an actual Instagram post about that product,
plus the poster's handle. This comes from `trend_snapshots.sample_post_url`
/ `sample_owner_username` (added 2026-08-16). These two columns are
populated going forward by the normal `/api/cron/ingest` run, but every
row ingested before that date has them `null` — there is no fake/synthetic
placeholder shown instead, the card just doesn't render until real data
exists.

This skill fills that gap for *existing* products without re-running the
full ingest pipeline (which also re-scrapes TikTok, re-scrapes Shopee
competitor counts, re-runs Ollama extraction, and recomputes every score —
overkill and slow just to backfill a URL).

## What it does

Run `backfill.ts`. It:

1. Fetches Instagram posts for the same tracked hashtags as the real
   pipeline (`src/lib/hashtags.ts` → `CATEGORY_HASHTAGS`), reusing
   `fetchPostsForHashtag` from `src/lib/apify.ts` — same code path, same
   actor, no new scraping logic.
2. For each product missing a real snapshot, looks for a fetched post
   whose caption mentions the product name and takes its real
   `postUrl` / `ownerUsername`.
3. **Updates** (never inserts) the product's latest existing
   `instagram`-platform `trend_snapshots` row with those two fields only.
   Numeric fields (views/likes/mentions) and `opportunity_score` /
   `hype_score` are untouched — `recomputeScores()` is never called, so
   this cannot change any ranking on the dashboard.

Cost: 5 Apify actor runs (Instagram hashtag scraper only) per invocation —
no TikTok, no Shopee, no Ollama. Cheap and idempotent: safe to re-run;
products that already have `sample_post_url` are skipped unless `--force`
is passed.

## How to run

```
npx tsx --env-file=.env.local .claude/skills/backfill-instagram-snapshot/backfill.ts
```

Optionally scope to specific products (exact `products.name` match):

```
npx tsx --env-file=.env.local .claude/skills/backfill-instagram-snapshot/backfill.ts "kunyit asam" mugwort
```

Add `--force` to re-search and overwrite products that already have a
snapshot (e.g. to refresh a stale/broken link).

A product with no `instagram`-platform row at all yet (never ingested on
that platform) is reported and skipped — it needs a real
`/api/cron/ingest` run first, this skill only backfills existing rows.

## Manual fallback (already used for 2 of 3 top picks)

`products.manual_ig_post_url` / `manual_ig_owner_username` is a second,
separate source the dashboard falls back to when a product has **no**
`instagram`-platform `trend_snapshots` row at all yet (this script can only
update an existing row, never insert one — see above). It's filled by hand
via WebSearch/WebFetch, verifying a real active seller account before
writing it — never fabricated. As of 2026-08-16:

- kunyit asam (Top 1): real per-scrape row existed → backfilled directly
  via this pattern (`sample_post_url` on `trend_snapshots`).
- ginger (Top 3): no instagram row existed → `products.manual_ig_post_url`
  set to a verified real seller (`@wedangrempah_ratu`).
- mugwort (Top 2): searched under both "mugwort" and its Indonesian name
  "daun baru cina" — no Indonesian Instagram seller could be confirmed
  (hits were a Korean fashion brand and a general TCM shop that doesn't
  list it). Left empty rather than guessing; the dashboard shows an honest
  "Belum ada snapshot IG terverifikasi" placeholder for it instead of a
  fabricated link.

`page.tsx` prefers the real per-scrape `trend_snapshots` sample over the
manual product-level fallback whenever both exist, so once this script (or
a real ingest run) captures real data, it automatically takes over — no
extra step needed to "promote" it.

## Known limitations (as of 2026-08-16)

- **This Apify account is currently over its monthly usage hard limit**
  (`platform-feature-disabled: Monthly usage hard limit exceeded`, 403).
  The script will fail on the first fetch until the plan resets or is
  upgraded — this is why the dashboard's IG snapshot cards are still empty
  for now. Re-run this skill once quota is available again.
- Every historical `trend_snapshots` row has `sample_caption = null` even
  though `apify.ts` has always attempted to capture it — meaning the
  Instagram actor's caption field wasn't actually coming through before
  this session's fixes (or was consistently empty for the hashtags
  tracked). If that's still true when this skill next runs, caption-based
  product matching will find few or no matches — worth a quick check of
  the raw actor response (log `items` in `runApifyActor`) if `noMatch`
  stays high across a real run.
