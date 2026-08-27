# Trending Herbal Product Recommendation System

A tool for herbal product sellers/resellers (jamu, turmeric-tamarind, honey,
etc.) to know which products people are currently buzzing about on TikTok
and Instagram — so they can make stock/sell decisions faster than their
competitors.

## How It Works

1. The system monitors posts under general herbal-category hashtags
   (#jamu, #herbal, #obatherbal, etc.) on TikTok and Instagram — **no
   need to tell it in advance which products to track**. The system
   reads the captions itself and finds the specific product names being
   talked about (using AI (Qwen 2.5-7B) to read and normalize product
   names).
2. That data is compared against the previous check — so what shows up
   isn't just "products people are talking about," but products that are
   **genuinely trending upward**. This requires at least 2 checks spaced
   a few days apart (see "Check Modes" below).
3. The result appears on a single web page as a ranked list: the most
   "hyped" products are at the top.
4. Sellers just open that page to decide which products are worth
   stocking right now.

## Check Modes

Right now the system can only be triggered manually: product-name
extraction runs through local Ollama, so the ingest endpoint can only be
called from an `npm run dev` session on a machine that has Ollama running
— it can't yet be triggered from a scheduled server like Vercel Cron.

| Mode | How it runs | Cost | Detects "trending up"? |
|---|---|---|---|
| **One-off check** | Run manually once, not repeated | Cheapest (~free, within Apify's free credit) | ❌ No — just a static list of "what's being talked about right now," not a trend |
| **Manual, 2x a few days apart (current)** | Run manually, then repeated manually 3–7 days later | ~Rp0, likely still within Apify's free credit | ✅ Yes — but only a single report; has to be re-run manually for every update |
| **Automatic daily (future upgrade)** | Vercel Cron, runs on its own every day — **not possible yet**, see note above | ~$40–52/month (see cost table) | ✅ Yes, and the dashboard keeps updating itself every day |

This revision was built using the manual 2x mode. Upgrading to automatic
daily **isn't** just "flip on one extra config" anymore — since extraction
now depends on Ollama running locally, that upgrade requires moving
extraction off local Ollama first (e.g. to a cloud API) before ingest can
be scheduled automatically on a server.

## v1 Limitations

- Focused on herbal/jamu products only, no other health categories yet.
- The page can be opened by anyone with the link (no personal
  account/login yet).
- New products are added automatically as soon as they're detected, with
  no manual approval step.

## Website Preview
![alt text](image.png)
![alt text](image-1.png)
![alt text](image-2.png)
## Technical Documents

- Design spec: [`docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md`](docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md)
- Implementation plan: [`docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md`](docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md)
