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
