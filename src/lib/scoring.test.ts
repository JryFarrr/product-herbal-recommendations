import { describe, it, expect } from "vitest";
import { computeHypeScore, scoreProductFromSnapshots, rankProducts } from "./scoring";

describe("computeHypeScore", () => {
  it("scores rising engagement positively", () => {
    const now = { mentions: 10, views: 900, likes: 90, comments: 10 };
    const prev = { mentions: 5, views: 300, likes: 30, comments: 5 };
    expect(computeHypeScore(now, prev)).toBeGreaterThan(0);
  });

  it("scores falling engagement negatively", () => {
    const now = { mentions: 2, views: 100, likes: 10, comments: 2 };
    const prev = { mentions: 10, views: 900, likes: 90, comments: 10 };
    expect(computeHypeScore(now, prev)).toBeLessThan(0);
  });

  it("does not divide by zero when prev engagement is zero", () => {
    const now = { mentions: 1, views: 20, likes: 2, comments: 0 };
    const prev = { mentions: 0, views: 0, likes: 0, comments: 0 };
    const score = computeHypeScore(now, prev);
    expect(Number.isFinite(score)).toBe(true);
  });
});

describe("scoreProductFromSnapshots", () => {
  const day = (n: number) => new Date(`2026-08-${String(n).padStart(2, "0")}T00:00:00Z`);

  it("returns null with fewer than 2 snapshots", () => {
    const snapshots = [
      { snapshotDate: day(10), mentionsCount: 1, viewsCount: 10, likesCount: 1, commentsCount: 0 },
    ];
    expect(scoreProductFromSnapshots(snapshots, day(11))).toBeNull();
  });

  it("scores using a 3-day window split", () => {
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 1, viewsCount: 50, likesCount: 5, commentsCount: 1 },
      { snapshotDate: day(9), mentionsCount: 5, viewsCount: 500, likesCount: 50, commentsCount: 10 },
    ];
    const score = scoreProductFromSnapshots(snapshots, day(11), 3);
    expect(score).not.toBeNull();
    expect(score).toBeGreaterThan(0);
  });
});

describe("rankProducts", () => {
  it("ranks by hypeScore descending", () => {
    const ranked = rankProducts([
      { productId: 1, hypeScore: 0.5 },
      { productId: 2, hypeScore: 2.1 },
      { productId: 3, hypeScore: -0.3 },
    ]);
    expect(ranked.map((r) => r.productId)).toEqual([2, 1, 3]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3]);
  });
});
