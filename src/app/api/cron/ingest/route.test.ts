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
});
