import { describe, it, expect } from "vitest";
import { dedupePosts } from "./posts";
import type { RawPost } from "./apify";

describe("dedupePosts", () => {
  it("keeps only the first occurrence of each postId", () => {
    const extra = { postUrl: null, ownerUsername: null };
    const posts: RawPost[] = [
      { postId: "1", caption: "a", views: 10, likes: 1, comments: 0, ...extra },
      { postId: "2", caption: "b", views: 20, likes: 2, comments: 0, ...extra },
      { postId: "1", caption: "a (seen again under another hashtag)", views: 10, likes: 1, comments: 0, ...extra },
    ];

    const result = dedupePosts(posts);

    expect(result).toEqual([
      { postId: "1", caption: "a", views: 10, likes: 1, comments: 0, ...extra },
      { postId: "2", caption: "b", views: 20, likes: 2, comments: 0, ...extra },
    ]);
  });
});
