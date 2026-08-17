import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchPostsForHashtag } from "./apify";

describe("fetchPostsForHashtag", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps raw Apify items to RawPost", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { id: "123", text: "kunyit asem enak banget", playCount: 100, diggCount: 10, commentCount: 2 },
          { shortCode: "abc", caption: "review madu hutan", likesCount: 5, commentsCount: 1 },
        ],
      })
    );

    const result = await fetchPostsForHashtag("jamu", "tiktok");

    expect(result).toEqual([
      { postId: "123", caption: "kunyit asem enak banget", views: 100, likes: 10, comments: 2, postUrl: null, ownerUsername: null },
      { postId: "abc", caption: "review madu hutan", views: 0, likes: 5, comments: 1, postUrl: null, ownerUsername: null },
    ]);
  });

  it("captures the real post URL and owner handle when the actor returns them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            id: "123",
            caption: "jual kunyit asam",
            url: "https://www.instagram.com/p/abc123/",
            ownerUsername: "jamusehat",
          },
        ],
      })
    );

    const result = await fetchPostsForHashtag("jamu", "instagram");

    expect(result[0]).toMatchObject({
      postUrl: "https://www.instagram.com/p/abc123/",
      ownerUsername: "jamusehat",
    });
  });

  it("throws when the actor call fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: async () => "actor error",
      })
    );

    await expect(fetchPostsForHashtag("jamu", "tiktok")).rejects.toThrow("Apify actor");
  });
});
