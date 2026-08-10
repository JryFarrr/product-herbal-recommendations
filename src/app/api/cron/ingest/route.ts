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
