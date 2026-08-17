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

type Aggregate = {
  mentions: number;
  views: number;
  likes: number;
  comments: number;
  sampleCaption: string | null;
  samplePostUrl: string | null;
  sampleOwnerUsername: string | null;
  hashtags: Set<string>;
};

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const discoveredProducts = new Map<string, number>();
  let platformsFailed = 0;
  let competitorOk = 0;
  let competitorFailed = 0;

  for (const platform of PLATFORMS) {
    const allPosts: RawPost[] = [];
    // Which category hashtag(s) each post was found under — lost after
    // dedup merges posts across hashtag searches, so tracked separately
    // here by postId rather than threading it through RawPost itself.
    const postHashtags = new Map<string, Set<string>>();
    const results = await Promise.allSettled(
      CATEGORY_HASHTAGS.map((hashtag) => fetchPostsForHashtag(hashtag, platform))
    );
    for (const [i, result] of results.entries()) {
      if (result.status === "fulfilled") {
        for (const post of result.value) {
          const set = postHashtags.get(post.postId) ?? new Set<string>();
          set.add(CATEGORY_HASHTAGS[i]);
          postHashtags.set(post.postId, set);
        }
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
      platformsFailed += 1;
      continue;
    }

    const aggregates = new Map<string, Aggregate>();
    uniquePosts.forEach((post, i) => {
      for (const productName of mentionsByProduct[i]) {
        const existing =
          aggregates.get(productName) ??
          {
            mentions: 0,
            views: 0,
            likes: 0,
            comments: 0,
            sampleCaption: null,
            samplePostUrl: null,
            sampleOwnerUsername: null,
            hashtags: new Set<string>(),
          };
        existing.mentions += 1;
        existing.views += post.views;
        existing.likes += post.likes;
        existing.comments += post.comments;
        // ||= not ??=: src/lib/apify.ts defaults a missing caption to "",
        // not null — an empty string would otherwise permanently lock out a
        // real caption from a later post in the same run.
        existing.sampleCaption ||= post.caption;
        existing.samplePostUrl ||= post.postUrl;
        existing.sampleOwnerUsername ||= post.ownerUsername;
        for (const h of postHashtags.get(post.postId) ?? []) existing.hashtags.add(h);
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
        hashtagSpread: agg.hashtags.size,
        viewsCount: agg.views,
        likesCount: agg.likes,
        commentsCount: agg.comments,
        sampleCaption: agg.sampleCaption,
        samplePostUrl: agg.samplePostUrl,
        sampleOwnerUsername: agg.sampleOwnerUsername,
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
      competitorOk += 1;
    } catch (err) {
      console.error(`competitor scrape failed for product=${productName}`, err);
      competitorFailed += 1;
    }
  }

  await recomputeScores();

  if (platformsFailed === PLATFORMS.length) {
    return NextResponse.json(
      { ok: false, error: "all platforms failed extraction", platformsFailed },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    products: discoveredProducts.size,
    platformsFailed,
    competitorOk,
    competitorFailed,
  });
}
