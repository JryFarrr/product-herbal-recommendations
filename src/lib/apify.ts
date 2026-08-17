export type Platform = "tiktok" | "instagram";

export type RawPost = {
  postId: string;
  caption: string;
  views: number;
  likes: number;
  comments: number;
  // Real permalink + handle, straight from the actor response — never
  // fabricated. Null when the actor variant in use doesn't return them.
  postUrl: string | null;
  ownerUsername: string | null;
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
  // Instagram (apify/instagram-hashtag-scraper)
  url?: string;
  ownerUsername?: string;
  // TikTok (clockworks/tiktok-scraper)
  webVideoUrl?: string;
  authorMeta?: { name?: string };
};

async function runApifyActor(actorId: string, input: Record<string, unknown>): Promise<ApifyItem[]> {
  const token = process.env.APIFY_TOKEN;
  // Apify's REST path takes one segment per actor ID — "owner/name" (the
  // human-readable form shown in the Apify console) must become "owner~name"
  // or the literal "/" splits it into an extra path segment and 404s.
  const pathSafeActorId = actorId.replace("/", "~");
  const url = `https://api.apify.com/v2/acts/${pathSafeActorId}/run-sync-get-dataset-items?token=${token}`;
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
      postUrl: item.url ?? item.webVideoUrl ?? null,
      ownerUsername: item.ownerUsername ?? item.authorMeta?.name ?? null,
    }))
    .filter((post) => post.postId !== "");
}
