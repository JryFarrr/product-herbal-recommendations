import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/hashtags", () => ({ CATEGORY_HASHTAGS: [] }));
vi.mock("@/lib/apify", () => ({ fetchPostsForHashtag: vi.fn() }));
vi.mock("@/lib/posts", () => ({ dedupePosts: vi.fn(() => []) }));
vi.mock("@/lib/extraction", () => ({ extractProductMentions: vi.fn(() => []) }));
vi.mock("@/lib/products", () => ({ resolveProductId: vi.fn() }));
vi.mock("@/lib/shopee", () => ({ countShopeeSellersForProduct: vi.fn() }));
vi.mock("@/db/client", () => ({ db: { insert: vi.fn() } }));
vi.mock("@/lib/recompute", () => ({ recomputeScores: vi.fn() }));

import { GET } from "./route";

describe("GET /api/cron/ingest", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "test-secret";
  });

  it("rejects requests without a valid CRON_SECRET", async () => {
    const request = new Request("http://localhost/api/cron/ingest");
    const response = await GET(request);
    expect(response.status).toBe(401);
  });

  it("rejects 'Bearer undefined' when CRON_SECRET is unset (fail closed, not open)", async () => {
    delete process.env.CRON_SECRET;
    const request = new Request("http://localhost/api/cron/ingest", {
      headers: { authorization: "Bearer undefined" },
    });
    const response = await GET(request);
    expect(response.status).toBe(401);
  });

  it("accepts requests with a valid CRON_SECRET", async () => {
    const request = new Request("http://localhost/api/cron/ingest", {
      headers: { authorization: "Bearer test-secret" },
    });
    const response = await GET(request);
    expect(response.status).toBe(200);
  });

  it("stores the first caption per product as sampleCaption, not the last", async () => {
    const { dedupePosts } = await import("@/lib/posts");
    const { extractProductMentions } = await import("@/lib/extraction");
    const { resolveProductId } = await import("@/lib/products");
    const { countShopeeSellersForProduct } = await import("@/lib/shopee");
    const { db } = await import("@/db/client");

    vi.mocked(dedupePosts).mockReturnValue([
      { postId: "1", caption: "kunyit asam enak banget", views: 100, likes: 10, comments: 1, postUrl: null, ownerUsername: null },
      { postId: "2", caption: "kunyit asem juara nih", views: 50, likes: 5, comments: 0, postUrl: null, ownerUsername: null },
    ]);
    vi.mocked(extractProductMentions).mockResolvedValue([["kunyit asam"], ["kunyit asam"]]);
    vi.mocked(resolveProductId).mockResolvedValue(1);
    vi.mocked(countShopeeSellersForProduct).mockResolvedValue(3);

    const values = vi.fn().mockReturnValue(Promise.resolve());
    vi.mocked(db.insert).mockReturnValue({ values } as unknown as ReturnType<typeof db.insert>);

    const request = new Request("http://localhost/api/cron/ingest", {
      headers: { authorization: "Bearer test-secret" },
    });
    await GET(request);

    const snapshotCall = values.mock.calls.find(([v]) => v.sampleCaption !== undefined);
    expect(snapshotCall?.[0].sampleCaption).toBe("kunyit asam enak banget");
  });
});
